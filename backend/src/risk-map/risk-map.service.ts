import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { LedgerService } from '../ledger/ledger.service';
import { registerRecordEntity } from '../ledger/entities';
import type { RequestContext } from '../request-context';
import { currentMethod } from '../risk-methods/risk-methods.service';
import { scoreWith } from '../risk-methods/risk-scoring';
import type { MethodDefinition } from '../risk-methods/risk-scoring';
import type {
  AssessmentsQuery,
  CreateAssessmentControlDto,
  CreateAssessmentDto,
  CreateRiskProfileDto,
  ProfileHazardDto,
  RiskMapQuery,
  UpdateAssessmentControlDto,
  UpdateAssessmentDto,
  UpdateRiskProfileDto,
} from './risk-map.dto';

registerRecordEntity('risk_assessment', 'risks.view');

const SCOPE_TABLES: Record<string, string> = { risk_profile: 'risk_profiles', site: 'sites', area: 'areas', field_work: 'field_works' };

const SELECT_ASSESSMENT = `
  SELECT a.id, a.scope_type, a.scope_id, a.hazard_id, h.name_es AS hazard_name, h.category_code, a.activity_es,
         a.risk_method_id, a.risk_method_version, v.definition,
         a.factors, a.score::float AS score, a.level_key,
         a.residual_factors, a.residual_score::float AS residual_score, a.residual_level_key,
         a.status, a.version, a.supersedes_id, a.approved_by, a.approved_at,
         to_char(a.review_due, 'YYYY-MM-DD') AS review_due,
         (a.status = 'approved' AND a.review_due < current_date) AS review_overdue,
         CASE a.scope_type
           WHEN 'risk_profile' THEN (SELECT name_es FROM risk_profiles WHERE id = a.scope_id)
           WHEN 'site' THEN (SELECT name FROM sites WHERE id = a.scope_id)
           WHEN 'area' THEN (SELECT name FROM areas WHERE id = a.scope_id)
           ELSE (SELECT name FROM field_works WHERE id = a.scope_id) END AS scope_name,
         COALESCE((SELECT json_object_agg(hierarchy, n) FROM (SELECT hierarchy, count(*)::int AS n FROM controls c WHERE c.risk_assessment_id = a.id GROUP BY hierarchy) x), '{}'::json) AS controls_by_hierarchy,
         (SELECT count(*)::int FROM controls c WHERE c.risk_assessment_id = a.id) AS controls_count,
         (SELECT count(*)::int FROM controls c WHERE c.risk_assessment_id = a.id AND c.status = 'in_place') AS controls_in_place
  FROM risk_assessments a
  JOIN hazards h ON h.id = a.hazard_id
  JOIN risk_method_versions v ON v.method_id = a.risk_method_id AND v.version = a.risk_method_version`;

const CONTROL_COLUMNS = `id, risk_assessment_id, hierarchy, description_es, ppe_item_type_id, course_id, requires_permit_type, verification_es, status, owner_user_id, to_char(due_date, 'YYYY-MM-DD') AS due_date`;

type Level = { key: string; label_es: string; color: string; action_es: string; rank: number };

/** The level with its colour, and its position from 0 (lowest) to 1 (highest) in the method that scored it. */
function levelOf(def: MethodDefinition, key: string | null): Level | null {
  if (!key) return null;
  const i = def.levels.findIndex((l) => l.key === key);
  if (i < 0) return null;
  const l = def.levels[i];
  return { key: l.key, label_es: l.label_es, color: l.color, action_es: l.action_es, rank: def.levels.length > 1 ? i / (def.levels.length - 1) : 0 };
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function present(row: Row): Row & { level: Level | null; residual_level: Level | null } {
  const { definition, ...rest } = row;
  const def = definition as MethodDefinition;
  return { ...rest, level: levelOf(def, row.level_key), residual_level: levelOf(def, row.residual_level_key) };
}

function addMonths(months: number): string {
  const d = new Date();
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class RiskMapService {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
  ) {}

  private scoped<T>(ctx: RequestContext, companyId: string, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId || ctx.companyId !== companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId }, fn);
  }

  /** Same, for routes addressed by the id of a record: the company comes from the request. */
  private inCompany<T>(ctx: RequestContext, fn: (tx: PoolClient, companyId: string) => Promise<T>): Promise<T> {
    if (!ctx.companyId) throw new NotFoundException();
    const companyId = ctx.companyId;
    return this.db.withContext({ tenantId: ctx.tenantId, companyId }, (tx) => fn(tx, companyId));
  }

  // ---- Risk profiles ----

  createProfile(ctx: RequestContext, companyId: string, dto: CreateRiskProfileDto) {
    return this.scoped(ctx, companyId, async (tx) => {
      const taken = await tx.query('SELECT 1 FROM risk_profiles WHERE company_id = $1 AND code = $2', [companyId, dto.code]);
      if (taken.rows[0]) throw new AppError('RISK_PROFILE_CODE_TAKEN', 409);
      const { rows } = await tx.query(
        `INSERT INTO risk_profiles (company_id, code, name_es, description_es) VALUES ($1, $2, $3, $4)
         RETURNING id, code, name_es, description_es, source_pack_role_id, archived_at`,
        [companyId, dto.code, dto.name_es, dto.description_es ?? ''],
      );
      return rows[0];
    });
  }

  updateProfile(ctx: RequestContext, id: string, dto: UpdateRiskProfileDto) {
    return this.inCompany(ctx, async (tx, companyId) => {
      const found = await tx.query('SELECT id FROM risk_profiles WHERE id = $1 AND company_id = $2 FOR UPDATE', [id, companyId]);
      if (!found.rows[0]) throw new AppError('RISK_PROFILE_NOT_FOUND', 404);
      const { rows } = await tx.query(
        `UPDATE risk_profiles SET name_es = COALESCE($2, name_es), description_es = COALESCE($3, description_es),
           archived_at = CASE WHEN $4::boolean IS NULL THEN archived_at WHEN $4 THEN COALESCE(archived_at, now()) ELSE NULL END
         WHERE id = $1 RETURNING id, code, name_es, description_es, source_pack_role_id, archived_at`,
        [id, dto.name_es ?? null, dto.description_es ?? null, dto.archived ?? null],
      );
      return rows[0];
    });
  }

  /** The profile with its hazards, the people holding it today, and the PPE types and courses its approved controls ask for. */
  profile(ctx: RequestContext, id: string) {
    return this.inCompany(ctx, async (tx, companyId) => {
      const p = await tx.query('SELECT id, code, name_es, description_es, source_pack_role_id, archived_at FROM risk_profiles WHERE id = $1 AND company_id = $2', [id, companyId]);
      if (!p.rows[0]) throw new AppError('RISK_PROFILE_NOT_FOUND', 404);
      const hazards = await tx.query(
        `SELECT l.hazard_id, h.name_es, h.category_code, l.default_probability, l.default_severity
         FROM risk_profile_hazards l JOIN hazards h ON h.id = l.hazard_id WHERE l.risk_profile_id = $1 ORDER BY h.name_es`,
        [id],
      );
      const employees = await tx.query(
        `SELECT e.id, e.first_name, e.last_name, e.job_title
         FROM employee_risk_profiles r JOIN employees e ON e.id = r.employee_id
         WHERE r.risk_profile_id = $1 AND r.assigned_from <= current_date AND (r.assigned_to IS NULL OR r.assigned_to >= current_date) AND e.archived_at IS NULL
         ORDER BY e.last_name, e.first_name`,
        [id],
      );
      const links = await tx.query(
        `SELECT array_remove(array_agg(DISTINCT c.ppe_item_type_id), NULL) AS ppe_item_type_ids, array_remove(array_agg(DISTINCT c.course_id), NULL) AS course_ids
         FROM controls c JOIN risk_assessments a ON a.id = c.risk_assessment_id
         WHERE a.scope_type = 'risk_profile' AND a.scope_id = $1 AND a.status = 'approved'`,
        [id],
      );
      return { ...p.rows[0], hazards: hazards.rows, employees: employees.rows, ppe_item_type_ids: links.rows[0].ppe_item_type_ids ?? [], course_ids: links.rows[0].course_ids ?? [] };
    });
  }

  addProfileHazard(ctx: RequestContext, id: string, dto: ProfileHazardDto) {
    return this.inCompany(ctx, async (tx, companyId) => {
      const p = await tx.query('SELECT 1 FROM risk_profiles WHERE id = $1 AND company_id = $2', [id, companyId]);
      if (!p.rows[0]) throw new AppError('RISK_PROFILE_NOT_FOUND', 404);
      await this.checkHazard(tx, companyId, dto.hazard_id);
      await tx.query(
        `INSERT INTO risk_profile_hazards (risk_profile_id, hazard_id, company_id, default_probability, default_severity) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (risk_profile_id, hazard_id) DO UPDATE SET default_probability = EXCLUDED.default_probability, default_severity = EXCLUDED.default_severity`,
        [id, dto.hazard_id, companyId, dto.default_probability ?? null, dto.default_severity ?? null],
      );
      return { ok: true };
    });
  }

  // ---- Assessments ----

  private async checkScope(tx: PoolClient, companyId: string, type: string, id: string) {
    const table = SCOPE_TABLES[type];
    const { rows } = await tx.query(`SELECT 1 FROM ${table} WHERE id = $1 AND company_id = $2 AND archived_at IS NULL`, [id, companyId]);
    if (!rows[0]) throw new AppError('RISK_SCOPE_NOT_FOUND', 404);
  }

  private async checkHazard(tx: PoolClient, companyId: string, id: string) {
    const { rows } = await tx.query('SELECT 1 FROM hazards WHERE id = $1 AND company_id = $2 AND archived_at IS NULL', [id, companyId]);
    if (!rows[0]) throw new AppError('RISK_HAZARD_NOT_FOUND', 404);
  }

  /** Scores come only from here: the factor values the client sends are checked against the company's method. */
  private async score(tx: PoolClient, companyId: string, factors: Record<string, unknown>, residual: Record<string, unknown> | null | undefined) {
    const method = await currentMethod(tx, companyId);
    const inherent = scoreWith(method.definition, factors);
    const res = residual ? scoreWith(method.definition, residual) : null;
    return {
      risk_method_id: method.id,
      risk_method_version: method.version,
      factors,
      score: inherent.score,
      level_key: inherent.level.key,
      residual_factors: res ? residual : null,
      residual_score: res ? res.score : null,
      residual_level_key: res ? res.level.key : null,
    };
  }

  private async snapshot(tx: PoolClient, id: string) {
    const { rows } = await tx.query(
      `SELECT to_jsonb(a) || jsonb_build_object('controls', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.created_at, c.id) FROM controls c WHERE c.risk_assessment_id = a.id), '[]'::jsonb)) AS j
       FROM risk_assessments a WHERE a.id = $1`,
      [id],
    );
    return rows[0].j;
  }

  async createAssessment(ctx: RequestContext, companyId: string, dto: CreateAssessmentDto) {
    return this.scoped(ctx, companyId, async (tx) => {
      await this.checkScope(tx, companyId, dto.scope_type, dto.scope_id);
      await this.checkHazard(tx, companyId, dto.hazard_id);
      const s = await this.score(tx, companyId, dto.factors, dto.residual_factors);
      const { rows } = await tx.query(
        `INSERT INTO risk_assessments (company_id, scope_type, scope_id, hazard_id, activity_es, risk_method_id, risk_method_version, factors, score, level_key,
           residual_factors, residual_score, residual_level_key, review_due, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id`,
        [companyId, dto.scope_type, dto.scope_id, dto.hazard_id, dto.activity_es ?? '', s.risk_method_id, s.risk_method_version, JSON.stringify(s.factors), s.score, s.level_key,
          s.residual_factors ? JSON.stringify(s.residual_factors) : null, s.residual_score, s.residual_level_key, dto.review_due ?? null, ctx.userId],
      );
      return this.load(tx, rows[0].id);
    });
  }

  private async load(tx: PoolClient, id: string, lock = false) {
    const { rows } = await tx.query(`${SELECT_ASSESSMENT} WHERE a.id = $1 ${lock ? 'FOR UPDATE OF a' : ''}`, [id]);
    if (!rows[0]) throw new AppError('RISK_ASSESSMENT_NOT_FOUND', 404);
    const controls = await tx.query(`SELECT ${CONTROL_COLUMNS} FROM controls WHERE risk_assessment_id = $1 ORDER BY created_at, id`, [id]);
    return { ...present(rows[0]), controls: controls.rows };
  }

  assessment(ctx: RequestContext, id: string) {
    return this.inCompany(ctx, (tx) => this.load(tx, id));
  }

  /** Filters: the scope, the level (residual when there is one, else inherent), the status (superseded versions only when asked) and the hazard. */
  listAssessments(ctx: RequestContext, companyId: string, q: AssessmentsQuery) {
    return this.scoped(ctx, companyId, async (tx) => (await this.query(tx, companyId, q, false)).map(present));
  }

  private async query(tx: PoolClient, companyId: string, q: AssessmentsQuery, withChildren: boolean): Promise<Row[]> {
    const where = ['a.company_id = $1'];
    const params: unknown[] = [companyId];
    const add = (sql: string, v: unknown) => {
      params.push(v);
      where.push(sql.replace('?', `$${params.length}`));
    };
    if (q.scope_type && q.scope_id) {
      if (withChildren && q.scope_type === 'site') {
        params.push(q.scope_id);
        where.push(`((a.scope_type = 'site' AND a.scope_id = $${params.length}) OR (a.scope_type = 'area' AND a.scope_id IN (SELECT id FROM areas WHERE site_id = $${params.length})))`);
      } else {
        add('a.scope_type = ?', q.scope_type);
        add('a.scope_id = ?', q.scope_id);
      }
    } else if (q.scope_type) add('a.scope_type = ?', q.scope_type);
    if (q.hazard_id) add('a.hazard_id = ?', q.hazard_id);
    if (q.level) add('COALESCE(a.residual_level_key, a.level_key) = ?', q.level);
    if (q.status) add('a.status = ?', q.status);
    else where.push("a.status <> 'superseded'");
    const { rows } = await tx.query(`${SELECT_ASSESSMENT} WHERE ${where.join(' AND ')} ORDER BY a.score DESC, h.name_es, a.created_at`, params);
    return rows;
  }

  /**
   * A draft is edited in place. An approved assessment is never touched: the edit becomes a new draft version
   * (with a copy of the controls) that supersedes the old one when it is approved.
   */
  updateAssessment(ctx: RequestContext, id: string, dto: UpdateAssessmentDto) {
    return this.inCompany(ctx, async (tx, companyId) => {
      const cur = await tx.query("SELECT *, to_char(review_due, 'YYYY-MM-DD') AS review_due_s FROM risk_assessments WHERE id = $1 AND company_id = $2 FOR UPDATE", [id, companyId]);
      const a = cur.rows[0];
      if (!a) throw new AppError('RISK_ASSESSMENT_NOT_FOUND', 404);
      if (a.status === 'superseded') throw new AppError('RISK_ASSESSMENT_SUPERSEDED', 409);
      const factors = dto.factors ?? a.factors;
      const residual = dto.residual_factors === undefined ? a.residual_factors : dto.residual_factors;
      const s = await this.score(tx, companyId, factors, residual);
      const activity = dto.activity_es ?? a.activity_es;
      const reviewDue = dto.review_due ?? a.review_due_s;
      if (a.status === 'draft') {
        await tx.query(
          `UPDATE risk_assessments SET activity_es = $2, risk_method_id = $3, risk_method_version = $4, factors = $5, score = $6, level_key = $7,
             residual_factors = $8, residual_score = $9, residual_level_key = $10, review_due = $11 WHERE id = $1`,
          [id, activity, s.risk_method_id, s.risk_method_version, JSON.stringify(s.factors), s.score, s.level_key,
            s.residual_factors ? JSON.stringify(s.residual_factors) : null, s.residual_score, s.residual_level_key, reviewDue],
        );
        return this.load(tx, id);
      }
      const open = await tx.query("SELECT id FROM risk_assessments WHERE supersedes_id = $1 AND status = 'draft'", [id]);
      if (open.rows[0]) throw new AppError('RISK_ASSESSMENT_DRAFT_EXISTS', 409, {});
      const ins = await tx.query(
        `INSERT INTO risk_assessments (company_id, scope_type, scope_id, hazard_id, activity_es, risk_method_id, risk_method_version, factors, score, level_key,
           residual_factors, residual_score, residual_level_key, review_due, version, supersedes_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id`,
        [companyId, a.scope_type, a.scope_id, a.hazard_id, activity, s.risk_method_id, s.risk_method_version, JSON.stringify(s.factors), s.score, s.level_key,
          s.residual_factors ? JSON.stringify(s.residual_factors) : null, s.residual_score, s.residual_level_key, reviewDue, a.version + 1, id, ctx.userId],
      );
      await tx.query(
        `INSERT INTO controls (company_id, risk_assessment_id, hierarchy, description_es, ppe_item_type_id, course_id, requires_permit_type, verification_es, status, owner_user_id, due_date)
         SELECT company_id, $2, hierarchy, description_es, ppe_item_type_id, course_id, requires_permit_type, verification_es, status, owner_user_id, due_date
         FROM controls WHERE risk_assessment_id = $1`,
        [id, ins.rows[0].id],
      );
      return this.load(tx, ins.rows[0].id);
    });
  }

  approve(ctx: RequestContext, id: string) {
    return this.inCompany(ctx, async (tx, companyId) => {
      const cur = await tx.query('SELECT id, status, supersedes_id, review_due FROM risk_assessments WHERE id = $1 AND company_id = $2 FOR UPDATE', [id, companyId]);
      const a = cur.rows[0];
      if (!a) throw new AppError('RISK_ASSESSMENT_NOT_FOUND', 404);
      if (a.status !== 'draft') throw new AppError('RISK_ASSESSMENT_NOT_DRAFT', 409);
      if (a.supersedes_id) {
        await tx.query("UPDATE risk_assessments SET status = 'superseded' WHERE id = $1", [a.supersedes_id]);
        await this.ledger.append(tx, {
          companyId,
          entity: 'risk_assessment',
          entityId: a.supersedes_id,
          action: 'update',
          payload: await this.snapshot(tx, a.supersedes_id),
          reason: 'Reemplazada por una versión nueva',
          actor: { type: 'user', userId: ctx.userId },
        });
      }
      await tx.query(
        `UPDATE risk_assessments SET status = 'approved', approved_by = $2, approved_at = now(), review_due = COALESCE(review_due, $3::date) WHERE id = $1`,
        [id, ctx.userId, addMonths(12)],
      );
      await this.ledger.append(tx, {
        companyId,
        entity: 'risk_assessment',
        entityId: id,
        action: 'create',
        payload: await this.snapshot(tx, id),
        actor: { type: 'user', userId: ctx.userId },
      });
      return this.load(tx, id);
    });
  }

  // ---- Controls ----

  async addControl(ctx: RequestContext, assessmentId: string, dto: CreateAssessmentControlDto) {
    return this.inCompany(ctx, async (tx, companyId) => {
      await this.editableDraft(tx, companyId, assessmentId);
      const { rows } = await tx.query(
        `INSERT INTO controls (company_id, risk_assessment_id, hierarchy, description_es, ppe_item_type_id, course_id, requires_permit_type, verification_es, status, owner_user_id, due_date)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, 'planned'), $10, $11) RETURNING ${CONTROL_COLUMNS}`,
        [companyId, assessmentId, dto.hierarchy, dto.description_es, dto.ppe_item_type_id ?? null, dto.course_id ?? null, dto.requires_permit_type ?? null,
          dto.verification_es ?? '', dto.status ?? null, dto.owner_user_id ?? null, dto.due_date ?? null],
      );
      return rows[0];
    });
  }

  private async editableDraft(tx: PoolClient, companyId: string, id: string) {
    const { rows } = await tx.query('SELECT status FROM risk_assessments WHERE id = $1 AND company_id = $2 FOR UPDATE', [id, companyId]);
    if (!rows[0]) throw new AppError('RISK_ASSESSMENT_NOT_FOUND', 404);
    if (rows[0].status === 'superseded') throw new AppError('RISK_ASSESSMENT_SUPERSEDED', 409);
    if (rows[0].status === 'approved') throw new AppError('RISK_ASSESSMENT_APPROVED', 409);
  }

  /** On an approved assessment only the follow-up of a control (status, owner, due date, how to verify it) can change. */
  updateControl(ctx: RequestContext, id: string, dto: UpdateAssessmentControlDto) {
    return this.inCompany(ctx, async (tx, companyId) => {
      const cur = await tx.query('SELECT c.risk_assessment_id, a.status FROM controls c JOIN risk_assessments a ON a.id = c.risk_assessment_id WHERE c.id = $1 AND c.company_id = $2 FOR UPDATE OF c, a', [id, companyId]);
      const c = cur.rows[0];
      if (!c) throw new AppError('RISK_CONTROL_NOT_FOUND', 404);
      if (c.status === 'superseded') throw new AppError('RISK_ASSESSMENT_SUPERSEDED', 409);
      const content = ['hierarchy', 'description_es', 'ppe_item_type_id', 'course_id', 'requires_permit_type'] as const;
      if (c.status === 'approved' && content.some((k) => dto[k] !== undefined)) throw new AppError('RISK_ASSESSMENT_APPROVED', 409);
      const sets: string[] = [];
      const params: unknown[] = [id];
      for (const k of [...content, 'verification_es', 'status', 'owner_user_id', 'due_date'] as const) {
        if (dto[k] === undefined) continue;
        params.push(dto[k]);
        sets.push(`${k} = $${params.length}`);
      }
      if (sets.length) await tx.query(`UPDATE controls SET ${sets.join(', ')} WHERE id = $1`, params);
      if (c.status === 'approved' && sets.length) {
        await this.ledger.append(tx, {
          companyId,
          entity: 'risk_assessment',
          entityId: c.risk_assessment_id,
          action: 'update',
          payload: await this.snapshot(tx, c.risk_assessment_id),
          reason: 'Seguimiento de un control',
          actor: { type: 'user', userId: ctx.userId },
        });
      }
      const { rows } = await tx.query(`SELECT ${CONTROL_COLUMNS} FROM controls WHERE id = $1`, [id]);
      return rows[0];
    });
  }

  // ---- The map ----

  /** Assessments of one place or profile with level counts, and the matrix cells when the method has two factors. */
  map(ctx: RequestContext, companyId: string, q: RiskMapQuery) {
    return this.scoped(ctx, companyId, async (tx) => {
      const rows = await this.query(tx, companyId, q, true);
      const items = rows.map(present);
      const method = await currentMethod(tx, companyId);
      const order = method.definition.levels.map((l) => l.key);
      const tally = (pick: (r: ReturnType<typeof present>) => Level | null) => {
        const counts = new Map<string, { key: string; label_es: string; color: string; count: number }>();
        for (const r of items) {
          const l = pick(r);
          if (!l) continue;
          const e = counts.get(l.key) ?? { key: l.key, label_es: l.label_es, color: l.color, count: 0 };
          e.count += 1;
          counts.set(l.key, e);
        }
        return [...counts.values()].sort((a, b) => (order.indexOf(a.key) + 1 || 99) - (order.indexOf(b.key) + 1 || 99));
      };
      const factors = method.definition.factors;
      const cells = (source: 'factors' | 'residual_factors') => {
        if (factors.length !== 2) return [];
        const map = new Map<string, { x: number; y: number; count: number }>();
        for (const r of items.filter((i) => i.risk_method_id === method.id && i[source])) {
          const x = Number(i(r[source], factors[0].key));
          const y = Number(i(r[source], factors[1].key));
          const k = `${x}-${y}`;
          const e = map.get(k) ?? { x, y, count: 0 };
          e.count += 1;
          map.set(k, e);
        }
        return [...map.values()];
      };
      return {
        total: items.length,
        overdue: items.filter((r) => r.review_overdue).length,
        inherent: tally((r) => r.level),
        residual: tally((r) => r.residual_level ?? r.level),
        heatmap: factors.length === 2 ? { x: factors[0], y: factors[1], inherent: cells('factors'), residual: cells('residual_factors') } : null,
        assessments: items,
      };
    });
  }

  /** Each site (with its areas) and field work with its worst residual level, to colour the map. */
  places(ctx: RequestContext, companyId: string) {
    return this.scoped(ctx, companyId, async (tx) => {
      const sites = await tx.query('SELECT id, name, code, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng FROM sites WHERE company_id = $1 AND archived_at IS NULL ORDER BY name', [companyId]);
      const works = await tx.query(
        "SELECT id, name, code, status, ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng FROM field_works WHERE company_id = $1 AND archived_at IS NULL AND status <> 'closed' ORDER BY name",
        [companyId],
      );
      const { rows } = await tx.query(
        `${SELECT_ASSESSMENT} WHERE a.company_id = $1 AND a.status <> 'superseded' AND a.scope_type IN ('site', 'area', 'field_work')`,
        [companyId],
      );
      const areaSite = new Map<string, string>((await tx.query('SELECT id, site_id FROM areas WHERE company_id = $1', [companyId])).rows.map((r) => [r.id, r.site_id]));
      const worst = new Map<string, { level: Level; count: number; overdue: number }>();
      for (const r of rows.map(present)) {
        const key = r.scope_type === 'area' ? areaSite.get(r.scope_id) : r.scope_id;
        if (!key) continue;
        const lvl = (r.residual_level ?? r.level) as Level | null;
        const cur = worst.get(key) ?? { level: lvl as Level, count: 0, overdue: 0 };
        if (lvl && (!cur.level || lvl.rank > cur.level.rank)) cur.level = lvl;
        cur.count += 1;
        if (r.review_overdue) cur.overdue += 1;
        worst.set(key, cur);
      }
      const decorate = (r: Row) => ({ ...r, worst_level: worst.get(r.id)?.level ?? null, assessments: worst.get(r.id)?.count ?? 0, overdue: worst.get(r.id)?.overdue ?? 0 });
      return { sites: sites.rows.map(decorate), field_works: works.rows.map(decorate) };
    });
  }
}

/** Reads one factor from the stored factor values. */
function i(factors: unknown, key: string): unknown {
  return (factors as Record<string, unknown>)[key];
}
