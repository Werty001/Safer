import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { ERRORS } from '../i18n/es-AR';
import { contractorScope } from '../contractors/contractors.service';
import { registerRecordEntity } from '../ledger/entities';
import { LedgerService } from '../ledger/ledger.service';
import type { RequestContext } from '../request-context';
import { isValidCuil, normaliseCuil } from './cuil';
import { parseCsv } from './csv';
import type { AddWorkplaceDto, AssignRiskProfileDto, CreateEmployeeDto, EmployeeQuery, UpdateEmployeeDto } from './employees.dto';

// Assignments are provable records; only people who manage risks read their raw history (a contractor administrator cannot).
registerRecordEntity('employee_assignment', 'risks.manage');

const TODAY = "(now() AT TIME ZONE 'America/Argentina/Buenos_Aires')::date";
const DATE_COLS = (c: string) => `to_char(e.${c}, 'YYYY-MM-DD') AS ${c}`;
const EMPLOYEE_SELECT = `
  e.id, e.company_id, e.contractor_company_id, e.first_name, e.last_name, e.national_id, e.cuil, e.employee_number,
  ${DATE_COLS('birth_date')}, ${DATE_COLS('hire_date')}, e.job_title, e.email, e.phone, e.status, ${DATE_COLS('termination_date')},
  e.created_at, e.archived_at, cc.legal_name AS contractor_name, cc.status AS contractor_status,
  (e.status <> 'terminated' AND (cc.id IS NULL OR cc.status = 'approved')) AS enabled,
  COALESCE((SELECT json_agg(p.risk_profile_id ORDER BY p.assigned_from) FROM employee_risk_profiles p
            WHERE p.employee_id = e.id AND p.assigned_from <= ${TODAY} AND (p.assigned_to IS NULL OR p.assigned_to >= ${TODAY})), '[]'::json) AS risk_profile_ids`;
const FROM = 'FROM employees e LEFT JOIN contractor_companies cc ON cc.id = e.contractor_company_id';

type ImportError = { row: number; field: string; code: string; message: string };

const strip = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const DATE_AR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** `2026-03-01` or `01/03/2026` to `2026-03-01`; null when it is not a real date. */
function parseDate(value: string): string | null {
  let iso = value.trim();
  const ar = DATE_AR.exec(iso);
  if (ar) iso = `${ar[3]}-${ar[2].padStart(2, '0')}-${ar[1].padStart(2, '0')}`;
  if (!DATE_ISO.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : iso;
}

@Injectable()
export class EmployeesService {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
  ) {}

  private scoped<T>(ctx: RequestContext, companyId: string, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId || ctx.companyId !== companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, fn);
  }

  private inCompany<T>(ctx: RequestContext, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, fn);
  }

  /** The employee, or 404: another company's, another contractor's, or (for a contractor administrator) a host employee. */
  private async load(tx: PoolClient, ctx: RequestContext, id: string, lock = false) {
    const { rows } = await tx.query(
      `SELECT ${EMPLOYEE_SELECT} ${FROM} WHERE e.id = $1 AND e.company_id = $2 AND ($3::uuid IS NULL OR e.contractor_company_id = $3) ${lock ? 'FOR UPDATE OF e' : ''}`,
      [id, ctx.companyId, contractorScope(ctx)],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  /** The contractor a new employee belongs to: the administrator's own, whatever the request says; otherwise the one asked for, in this company. */
  private async contractorFor(tx: PoolClient, ctx: RequestContext, requested?: string | null): Promise<string | null> {
    const scope = contractorScope(ctx);
    if (scope) return scope;
    if (!requested) return null;
    const { rows } = await tx.query('SELECT id FROM contractor_companies WHERE id = $1 AND company_id = $2', [requested, ctx.companyId]);
    if (!rows[0]) throw new AppError('CONTRACTOR_NOT_FOUND', 400);
    return rows[0].id;
  }

  async list(ctx: RequestContext, companyId: string, q: EmployeeQuery) {
    return this.scoped(ctx, companyId, async (tx) => {
      const params: unknown[] = [companyId, contractorScope(ctx)];
      const where = ['e.company_id = $1', '($2::uuid IS NULL OR e.contractor_company_id = $2)', 'e.archived_at IS NULL'];
      const add = (sql: string, value: unknown) => {
        params.push(value);
        where.push(sql.replace(/\?/g, `$${params.length}`));
      };
      if (!q.status || q.status === 'active_and_leave') where.push("e.status <> 'terminated'");
      else if (q.status !== 'all') add('e.status = ?', q.status);
      if (q.q) {
        params.push(`%${q.q.replace(/[\\%_]/g, '\\$&')}%`);
        const n = `$${params.length}`;
        where.push(`(e.first_name || ' ' || e.last_name ILIKE ${n} OR e.last_name || ' ' || e.first_name ILIKE ${n} OR e.cuil LIKE ${n} OR e.employee_number ILIKE ${n} OR e.national_id LIKE ${n})`);
      }
      if (q.contractor_company_id) add('e.contractor_company_id = ?', q.contractor_company_id);
      if (q.own_only === 'true') where.push('e.contractor_company_id IS NULL');
      if (q.risk_profile_id) {
        add(`EXISTS (SELECT 1 FROM employee_risk_profiles p WHERE p.employee_id = e.id AND p.risk_profile_id = ? AND p.assigned_from <= ${TODAY} AND (p.assigned_to IS NULL OR p.assigned_to >= ${TODAY}))`, q.risk_profile_id);
      }
      if (q.site_id) add(`EXISTS (SELECT 1 FROM employee_workplaces w WHERE w.employee_id = e.id AND w.site_id = ? AND w."from" <= ${TODAY} AND (w."to" IS NULL OR w."to" >= ${TODAY}))`, q.site_id);
      if (q.field_work_id) add(`EXISTS (SELECT 1 FROM employee_workplaces w WHERE w.employee_id = e.id AND w.field_work_id = ? AND w."from" <= ${TODAY} AND (w."to" IS NULL OR w."to" >= ${TODAY}))`, q.field_work_id);
      const limit = q.limit ?? 50;
      const offset = q.offset ?? 0;
      const total = (await tx.query(`SELECT count(*)::int AS n ${FROM} WHERE ${where.join(' AND ')}`, params)).rows[0].n;
      const { rows } = await tx.query(`SELECT ${EMPLOYEE_SELECT} ${FROM} WHERE ${where.join(' AND ')} ORDER BY lower(e.last_name), lower(e.first_name), e.id LIMIT ${limit} OFFSET ${offset}`, params);
      return { items: rows, total, limit, offset };
    });
  }

  get(ctx: RequestContext, id: string) {
    return this.inCompany(ctx, async (tx) => {
      const employee = await this.load(tx, ctx, id);
      const profiles = await tx.query(
        `SELECT id, risk_profile_id, to_char(assigned_from, 'YYYY-MM-DD') AS assigned_from, to_char(assigned_to, 'YYYY-MM-DD') AS assigned_to, assigned_by,
                (assigned_from <= ${TODAY} AND (assigned_to IS NULL OR assigned_to >= ${TODAY})) AS active
         FROM employee_risk_profiles WHERE employee_id = $1 ORDER BY assigned_from DESC, id`,
        [id],
      );
      const workplaces = await tx.query(
        `SELECT w.id, w.site_id, s.name AS site_name, w.field_work_id, f.name AS field_work_name, to_char(w."from", 'YYYY-MM-DD') AS "from", to_char(w."to", 'YYYY-MM-DD') AS "to",
                (w."from" <= ${TODAY} AND (w."to" IS NULL OR w."to" >= ${TODAY})) AS active
         FROM employee_workplaces w LEFT JOIN sites s ON s.id = w.site_id LEFT JOIN field_works f ON f.id = w.field_work_id
         WHERE w.employee_id = $1 ORDER BY w."from" DESC, w.id`,
        [id],
      );
      return { ...employee, risk_profiles: profiles.rows, workplaces: workplaces.rows };
    });
  }

  create(ctx: RequestContext, companyId: string, dto: CreateEmployeeDto) {
    return this.scoped(ctx, companyId, async (tx) => {
      const cuil = normaliseCuil(dto.cuil);
      if (!isValidCuil(cuil)) throw new AppError('CUIL_INVALID', 400);
      const contractor = await this.contractorFor(tx, ctx, dto.contractor_company_id);
      try {
        const { rows } = await tx.query(
          `INSERT INTO employees (company_id, contractor_company_id, first_name, last_name, national_id, cuil, employee_number, birth_date, hire_date, job_title, email, phone)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
          [companyId, contractor, dto.first_name, dto.last_name, dto.national_id ?? null, cuil, dto.employee_number ?? null, dto.birth_date ?? null, dto.hire_date ?? null, dto.job_title ?? null, dto.email ?? null, dto.phone ?? null],
        );
        return await this.load(tx, ctx, rows[0].id);
      } catch (e) {
        throw this.mapError(e);
      }
    });
  }

  update(ctx: RequestContext, id: string, dto: UpdateEmployeeDto) {
    return this.inCompany(ctx, async (tx) => {
      const current = await this.load(tx, ctx, id, true);
      if (current.status === 'terminated') throw new AppError('EMPLOYEE_TERMINATED', 409);
      const sets: string[] = [];
      const values: unknown[] = [id];
      for (const [key, raw] of Object.entries(dto)) {
        if (raw === undefined) continue;
        let value: unknown = raw;
        if (key === 'cuil') {
          value = normaliseCuil(String(raw));
          if (!isValidCuil(String(value))) throw new AppError('CUIL_INVALID', 400);
        }
        values.push(value);
        sets.push(`${key} = $${values.length}`);
      }
      if (sets.length === 0) return current;
      try {
        await tx.query(`UPDATE employees SET ${sets.join(', ')} WHERE id = $1`, values);
      } catch (e) {
        throw this.mapError(e);
      }
      return this.load(tx, ctx, id);
    });
  }

  assignRiskProfile(ctx: RequestContext, id: string, dto: AssignRiskProfileDto) {
    return this.inCompany(ctx, async (tx) => {
      const employee = await this.load(tx, ctx, id, true);
      if (employee.status === 'terminated') throw new AppError('EMPLOYEE_TERMINATED', 409);
      const overlap = await tx.query('SELECT 1 FROM employee_risk_profiles WHERE employee_id = $1 AND risk_profile_id = $2 AND (assigned_to IS NULL OR assigned_to >= $3::date)', [id, dto.risk_profile_id, dto.from]);
      if (overlap.rowCount) throw new AppError('ASSIGNMENT_OVERLAP', 409);
      const { rows } = await tx.query(
        `INSERT INTO employee_risk_profiles (company_id, employee_id, risk_profile_id, assigned_from, assigned_by) VALUES ($1, $2, $3, $4, $5)
         RETURNING id, risk_profile_id, to_char(assigned_from, 'YYYY-MM-DD') AS assigned_from, to_char(assigned_to, 'YYYY-MM-DD') AS assigned_to`,
        [ctx.companyId, id, dto.risk_profile_id, dto.from, ctx.userId],
      );
      await this.ledger.append(tx, {
        companyId: ctx.companyId!,
        entity: 'employee_assignment',
        entityId: rows[0].id,
        action: 'create',
        payload: { kind: 'risk_profile', employee_id: id, risk_profile_id: dto.risk_profile_id, from: dto.from },
        actor: { type: 'user', userId: ctx.userId },
      });
      return rows[0];
    });
  }

  endRiskProfile(ctx: RequestContext, id: string, riskProfileId: string, to: string) {
    return this.inCompany(ctx, async (tx) => {
      await this.load(tx, ctx, id, true);
      const open = (await tx.query('SELECT id, assigned_from FROM employee_risk_profiles WHERE employee_id = $1 AND risk_profile_id = $2 AND assigned_to IS NULL FOR UPDATE', [id, riskProfileId])).rows[0];
      if (!open) throw new NotFoundException();
      try {
        await tx.query('UPDATE employee_risk_profiles SET assigned_to = $2 WHERE id = $1', [open.id, to]);
      } catch (e) {
        throw this.mapError(e);
      }
      await this.ledger.append(tx, {
        companyId: ctx.companyId!,
        entity: 'employee_assignment',
        entityId: open.id,
        action: 'update',
        payload: { kind: 'risk_profile', employee_id: id, risk_profile_id: riskProfileId, to },
        reason: 'Fin de la asignación',
        actor: { type: 'user', userId: ctx.userId },
      });
      return { id: open.id, risk_profile_id: riskProfileId, assigned_to: to };
    });
  }

  addWorkplace(ctx: RequestContext, id: string, dto: AddWorkplaceDto) {
    return this.inCompany(ctx, async (tx) => {
      const employee = await this.load(tx, ctx, id, true);
      if (employee.status === 'terminated') throw new AppError('EMPLOYEE_TERMINATED', 409);
      if (Boolean(dto.site_id) === Boolean(dto.field_work_id)) throw new AppError('WORKPLACE_TARGET_INVALID', 400);
      const target = dto.site_id
        ? await tx.query('SELECT id FROM sites WHERE id = $1 AND company_id = $2 AND archived_at IS NULL', [dto.site_id, ctx.companyId])
        : await tx.query('SELECT id FROM field_works WHERE id = $1 AND company_id = $2 AND archived_at IS NULL', [dto.field_work_id, ctx.companyId]);
      if (!target.rows[0]) throw new AppError('WORKPLACE_TARGET_INVALID', 400);
      let row;
      try {
        row = (
          await tx.query(
            `INSERT INTO employee_workplaces (company_id, employee_id, site_id, field_work_id, "from", "to") VALUES ($1, $2, $3, $4, $5, $6)
             RETURNING id, site_id, field_work_id, to_char("from", 'YYYY-MM-DD') AS "from", to_char("to", 'YYYY-MM-DD') AS "to"`,
            [ctx.companyId, id, dto.site_id ?? null, dto.field_work_id ?? null, dto.from, dto.to ?? null],
          )
        ).rows[0];
      } catch (e) {
        throw this.mapError(e);
      }
      await this.ledger.append(tx, {
        companyId: ctx.companyId!,
        entity: 'employee_assignment',
        entityId: row.id,
        action: 'create',
        payload: { kind: 'workplace', employee_id: id, site_id: dto.site_id ?? null, field_work_id: dto.field_work_id ?? null, from: dto.from, to: dto.to ?? null },
        actor: { type: 'user', userId: ctx.userId },
      });
      return row;
    });
  }

  /** Ends the employment: from the termination date the person no longer counts, and every open assignment ends with it. */
  terminate(ctx: RequestContext, id: string, terminationDate?: string) {
    return this.inCompany(ctx, async (tx) => {
      const employee = await this.load(tx, ctx, id, true);
      if (employee.status === 'terminated') throw new AppError('EMPLOYEE_TERMINATED', 409);
      const date = terminationDate ?? (await tx.query(`SELECT to_char(${TODAY}, 'YYYY-MM-DD') AS d`)).rows[0].d;
      await tx.query("UPDATE employees SET status = 'terminated', termination_date = $2 WHERE id = $1", [id, date]);
      const open = await tx.query(
        'UPDATE employee_risk_profiles SET assigned_to = GREATEST($2::date, assigned_from) WHERE employee_id = $1 AND assigned_to IS NULL RETURNING id, risk_profile_id',
        [id, date],
      );
      for (const row of open.rows) {
        await this.ledger.append(tx, {
          companyId: ctx.companyId!,
          entity: 'employee_assignment',
          entityId: row.id,
          action: 'update',
          payload: { kind: 'risk_profile', employee_id: id, risk_profile_id: row.risk_profile_id, to: date },
          reason: 'Baja del empleado',
          actor: { type: 'user', userId: ctx.userId },
        });
      }
      const workplaces = await tx.query('UPDATE employee_workplaces SET "to" = GREATEST($2::date, "from") WHERE employee_id = $1 AND "to" IS NULL RETURNING id, site_id, field_work_id', [id, date]);
      for (const row of workplaces.rows) {
        await this.ledger.append(tx, {
          companyId: ctx.companyId!,
          entity: 'employee_assignment',
          entityId: row.id,
          action: 'update',
          payload: { kind: 'workplace', employee_id: id, site_id: row.site_id, field_work_id: row.field_work_id, to: date },
          reason: 'Baja del empleado',
          actor: { type: 'user', userId: ctx.userId },
        });
      }
      return this.load(tx, ctx, id);
    });
  }

  // ---- import ------------------------------------------------------------------------------------------

  /**
   * CSV with the columns cuil, dni, nombre, apellido, legajo, puesto, fecha_ingreso, email, telefono, perfiles.
   * `dry-run` only reports; `commit` writes every row in one transaction, or nothing when any row has an error.
   * Rows are matched by CUIL: an existing employee of the same scope is updated, otherwise one is created.
   */
  importCsv(ctx: RequestContext, companyId: string, text: string, mode: 'dry-run' | 'commit') {
    return this.scoped(ctx, companyId, async (tx) => {
      const rows = parseCsv(text);
      if (rows.length < 2) throw new AppError('IMPORT_FILE_INVALID', 400);
      if (rows.length - 1 > 5000) throw new AppError('IMPORT_TOO_MANY_ROWS', 400);
      const header = rows[0].map(strip);
      const col = (name: string) => header.indexOf(name);
      const missing = ['cuil', 'nombre', 'apellido'].filter((c) => col(c) < 0);
      if (missing.length) throw new AppError('IMPORT_COLUMNS_MISSING', 400);
      const get = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '');

      const scope = contractorScope(ctx);
      const existing = new Map<string, { id: string; contractor_company_id: string | null }>();
      for (const e of (await tx.query('SELECT id, cuil, contractor_company_id FROM employees WHERE company_id = $1', [companyId])).rows) existing.set(e.cuil, e);

      const errors: ImportError[] = [];
      const err = (row: number, field: string, code: keyof typeof ERRORS) => errors.push({ row, field, code, message: ERRORS[code] });
      const seen = new Set<string>();
      const valid: { cuil: string; dni: string | null; first: string; last: string; number: string | null; job: string | null; hire: string | null; email: string | null; phone: string | null; existingId: string | null }[] = [];
      let profilesIgnored = 0;

      rows.slice(1).forEach((r, i) => {
        const line = i + 2;
        const before = errors.length;
        const cuil = normaliseCuil(get(r, 'cuil'));
        if (!isValidCuil(cuil)) err(line, 'cuil', 'CUIL_INVALID');
        else if (seen.has(cuil)) err(line, 'cuil', 'IMPORT_CUIL_DUPLICATE_IN_FILE');
        seen.add(cuil);
        if (!get(r, 'nombre') || !get(r, 'apellido')) err(line, !get(r, 'nombre') ? 'nombre' : 'apellido', 'IMPORT_NAME_REQUIRED');
        const dni = get(r, 'dni').replace(/[.\s]/g, '');
        if (dni && !/^[0-9]{6,9}$/.test(dni)) err(line, 'dni', 'IMPORT_DNI_INVALID');
        const hireRaw = get(r, 'fecha_ingreso');
        const hire = hireRaw ? parseDate(hireRaw) : null;
        if (hireRaw && !hire) err(line, 'fecha_ingreso', 'IMPORT_DATE_INVALID');
        const email = get(r, 'email');
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) err(line, 'email', 'IMPORT_EMAIL_INVALID');
        const found = existing.get(cuil);
        if (found && (scope ? found.contractor_company_id !== scope : false)) err(line, 'cuil', 'IMPORT_CUIL_OTHER_SCOPE');
        if (get(r, 'perfiles')) profilesIgnored++;
        if (errors.length === before) {
          valid.push({ cuil, dni: dni || null, first: get(r, 'nombre'), last: get(r, 'apellido'), number: get(r, 'legajo') || null, job: get(r, 'puesto') || null, hire, email: email || null, phone: get(r, 'telefono') || null, existingId: found?.id ?? null });
        }
      });

      const summary = { mode, rows: rows.length - 1, to_create: valid.filter((v) => !v.existingId).length, to_update: valid.filter((v) => v.existingId).length, errors, profiles_ignored: profilesIgnored, committed: false };
      if (mode === 'dry-run' || errors.length > 0) return summary;

      const contractor = scope; // a host import creates own workers; contractor workers are loaded by the contractor itself
      for (const v of valid) {
        if (v.existingId) {
          await tx.query(
            `UPDATE employees SET first_name = $2, last_name = $3, national_id = COALESCE($4, national_id), employee_number = COALESCE($5, employee_number),
                    job_title = COALESCE($6, job_title), hire_date = COALESCE($7::date, hire_date), email = COALESCE($8, email), phone = COALESCE($9, phone)
             WHERE id = $1`,
            [v.existingId, v.first, v.last, v.dni, v.number, v.job, v.hire, v.email, v.phone],
          );
        } else {
          await tx.query(
            `INSERT INTO employees (company_id, contractor_company_id, first_name, last_name, national_id, cuil, employee_number, job_title, hire_date, email, phone)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [companyId, contractor, v.first, v.last, v.dni, v.cuil, v.number, v.job, v.hire, v.email, v.phone],
          );
        }
      }
      return { ...summary, committed: true };
    });
  }

  private mapError(e: unknown): unknown {
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505' && err.constraint === 'employees_company_id_cuil_key') return new AppError('EMPLOYEE_CUIL_DUPLICATE', 409);
    if (err.code === '23514') return new AppError('DATES_INVALID', 400);
    return e;
  }
}
