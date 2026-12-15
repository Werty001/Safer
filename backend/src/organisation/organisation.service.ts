import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { RequestContext } from '../request-context';
import { plannedEndIsValid, todayInBuenosAires } from './dates';
import { parseBbox } from './geo';
import { CloseFieldWorkDto, CreateAreaDto, CreateCompanyDto, CreateFieldWorkDto, CreateSiteDto, FieldWorkQuery, UpdateCompanyDto, UpdateFieldWorkDto, UpdateSiteDto } from './dto';

const SITE_COLUMNS = `id, company_id, name, code, address, ST_AsGeoJSON(location::geometry)::json AS location,
  ST_AsGeoJSON(boundary::geometry)::json AS boundary, kind, created_at, archived_at`;
const FIELD_WORK_COLUMNS = `id, company_id, site_id, name, code, description, work_type, address,
  ST_AsGeoJSON(location::geometry)::json AS location, ST_AsGeoJSON(boundary::geometry)::json AS boundary,
  start_date::text AS start_date, planned_end_date::text AS planned_end_date, actual_end_date::text AS actual_end_date,
  status, contractor_company_id, created_at, archived_at`;
const COMPANY_COLUMNS = 'id, tenant_id, legal_name, tax_id, industry_code, country, risk_method_id, created_at, archived_at';

const GEO_FIELDS = new Set(['location', 'boundary']);
const geomSql = (n: number) => `ST_SetSRID(ST_GeomFromGeoJSON($${n}::text), 4326)::geography`;
/** Like geomSql, for a parameter that may be null (no geometry given). */
const geomOrNull = (n: number) => `CASE WHEN $${n}::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($${n}::text), 4326)::geography END`;

/** Builds `SET col = $n, ...` for the keys present in `dto`. Geometry keys go through ST_GeomFromGeoJSON. */
function buildSet(dto: Record<string, unknown>, allowed: string[], firstParam: number): { sql: string; values: unknown[] } {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const key of allowed) {
    if (!(key in dto) || dto[key] === undefined) continue;
    const value = dto[key];
    values.push(GEO_FIELDS.has(key) && value !== null ? JSON.stringify(value) : value);
    const n = firstParam + values.length - 1;
    sets.push(`${key} = ${GEO_FIELDS.has(key) && value !== null ? geomSql(n) : `$${n}`}`);
  }
  return { sql: sets.join(', '), values };
}

export type AreaNode = { id: string; parent_area_id: string | null; children: AreaNode[]; [key: string]: unknown };

/** Nests a flat list of areas by `parent_area_id`. An area whose parent is missing becomes a root. */
export function nestAreas(rows: any[]): AreaNode[] {
  const nodes = new Map<string, AreaNode>(rows.map((r): [string, AreaNode] => [r.id as string, { ...r, children: [] } as AreaNode]));
  const roots: AreaNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parent_area_id ? nodes.get(node.parent_area_id) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

/** Someone who is not a tenant administrator sees only the company they act in. */
const ownOnly = (ctx: RequestContext): string | null => (ctx.tenantWide ? null : ctx.companyId);

@Injectable()
export class OrganisationService {
  private readonly logger = new Logger('Organisation');

  constructor(private readonly db: DbService) {}

  /**
   * Runs `fn` with row-level security for the caller. Company routes need the acting company (X-Company-Id), and
   * it must belong to the caller's tenant: this is checked explicitly, so isolation never depends on the guard alone.
   */
  private async scoped<T>(ctx: RequestContext, companyId: string | undefined, fn: (c: PoolClient, companyId: string) => Promise<T>): Promise<T> {
    if (!ctx.companyId) throw new AppError('COMPANY_REQUIRED', 400);
    if (companyId !== undefined && companyId !== ctx.companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, async (c) => {
      const own = await c.query('SELECT 1 FROM companies WHERE id = $1 AND tenant_id = $2', [ctx.companyId, ctx.tenantId]);
      if (!own.rowCount) throw new NotFoundException();
      return fn(c, ctx.companyId as string);
    });
  }

  // Companies ---------------------------------------------------------------------------------------------------

  listCompanies(ctx: RequestContext, includeArchived = false) {
    return this.db.withContext({ tenantId: ctx.tenantId }, async (c) => {
      const { rows } = await c.query(
        `SELECT ${COMPANY_COLUMNS} FROM companies WHERE tenant_id = $1 AND ($2::uuid IS NULL OR id = $2) ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY legal_name`,
        [ctx.tenantId, ownOnly(ctx)],
      );
      return rows;
    });
  }

  async getCompany(ctx: RequestContext, id: string) {
    return this.db.withContext({ tenantId: ctx.tenantId }, async (c) => {
      return this.getCompanyIn(c, ctx, id);
    });
  }

  async createCompany(ctx: RequestContext, dto: CreateCompanyDto) {
    return this.db.withContext({ tenantId: ctx.tenantId }, async (c) => {
      try {
        const { rows } = await c.query(
          `INSERT INTO companies (tenant_id, legal_name, tax_id, industry_code, country) VALUES ($1, $2, $3, $4, COALESCE($5, 'AR'))
           RETURNING ${COMPANY_COLUMNS}`,
          [ctx.tenantId, dto.legal_name, dto.tax_id, dto.industry_code ?? null, dto.country ?? null],
        );
        return rows[0];
      } catch (e) {
        throw this.mapDbError(e);
      }
    });
  }

  async updateCompany(ctx: RequestContext, id: string, dto: UpdateCompanyDto) {
    return this.db.withContext({ tenantId: ctx.tenantId }, async (c) => {
      const set = buildSet(dto as unknown as Record<string, unknown>, ['legal_name', 'tax_id', 'industry_code', 'country'], 3);
      if (!set.sql) return this.getCompanyIn(c, ctx, id);
      try {
        await this.getCompanyIn(c, ctx, id); // a person who is not a tenant administrator can only change their own company
        const { rows } = await c.query(`UPDATE companies SET ${set.sql} WHERE id = $1 AND tenant_id = $2 RETURNING ${COMPANY_COLUMNS}`, [id, ctx.tenantId, ...set.values]);
        if (!rows[0]) throw new NotFoundException();
        return rows[0];
      } catch (e) {
        throw this.mapDbError(e);
      }
    });
  }

  private async getCompanyIn(c: PoolClient, ctx: RequestContext, id: string) {
    const { rows } = await c.query(`SELECT ${COMPANY_COLUMNS} FROM companies WHERE id = $1 AND tenant_id = $2 AND ($3::uuid IS NULL OR id = $3)`, [id, ctx.tenantId, ownOnly(ctx)]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  /** Whether the caller's tenant may create companies: consultancies, or a platform admin. */
  async canCreateCompany(ctx: RequestContext): Promise<boolean> {
    if (ctx.platformAdmin) return true;
    if (!ctx.tenantWide) return false;
    const { rows } = await this.db.query('SELECT kind FROM tenants WHERE id = $1', [ctx.tenantId]);
    return rows[0]?.kind === 'consultancy';
  }

  // Sites -------------------------------------------------------------------------------------------------------

  listSites(ctx: RequestContext, companyId: string, includeArchived: boolean) {
    return this.scoped(ctx, companyId, async (c, cid) => {
      const { rows } = await c.query(
        `SELECT ${SITE_COLUMNS} FROM sites WHERE company_id = $1 ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY name`,
        [cid],
      );
      return rows;
    });
  }

  createSite(ctx: RequestContext, companyId: string, dto: CreateSiteDto) {
    return this.scoped(ctx, companyId, async (c, cid) => {
      const { rows } = await c.query(
        `INSERT INTO sites (company_id, name, code, address, location, boundary)
         VALUES ($1, $2, $3, $4, ${geomOrNull(5)}, ${geomOrNull(6)})
         RETURNING ${SITE_COLUMNS}`,
        [cid, dto.name, dto.code ?? null, dto.address ?? null, dto.location ? JSON.stringify(dto.location) : null, dto.boundary ? JSON.stringify(dto.boundary) : null],
      );
      return rows[0];
    });
  }

  getSite(ctx: RequestContext, id: string) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      const { rows } = await c.query(`SELECT ${SITE_COLUMNS} FROM sites WHERE id = $1 AND company_id = $2`, [id, cid]);
      if (!rows[0]) throw new NotFoundException();
      return rows[0];
    });
  }

  updateSite(ctx: RequestContext, id: string, dto: UpdateSiteDto) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      const set = buildSet(dto as unknown as Record<string, unknown>, ['name', 'code', 'address', 'location', 'boundary'], 3);
      if (!set.sql) return this.getSiteIn(c, id, cid);
      const { rows } = await c.query(`UPDATE sites SET ${set.sql} WHERE id = $1 AND company_id = $2 AND archived_at IS NULL RETURNING ${SITE_COLUMNS}`, [id, cid, ...set.values]);
      if (!rows[0]) throw new NotFoundException();
      return rows[0];
    });
  }

  private async getSiteIn(c: PoolClient, id: string, cid: string) {
    const { rows } = await c.query(`SELECT ${SITE_COLUMNS} FROM sites WHERE id = $1 AND company_id = $2`, [id, cid]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  archiveSite(ctx: RequestContext, id: string) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      const { rowCount } = await c.query('UPDATE sites SET archived_at = COALESCE(archived_at, now()) WHERE id = $1 AND company_id = $2', [id, cid]);
      if (!rowCount) throw new NotFoundException();
    });
  }

  // Areas -------------------------------------------------------------------------------------------------------

  listAreas(ctx: RequestContext, siteId: string, includeArchived: boolean) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      await this.getSiteIn(c, siteId, cid);
      const { rows } = await c.query(
        `SELECT id, site_id, parent_area_id, name, code, created_at, archived_at FROM areas
         WHERE site_id = $1 AND company_id = $2 ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY name`,
        [siteId, cid],
      );
      return nestAreas(rows);
    });
  }

  createArea(ctx: RequestContext, siteId: string, dto: CreateAreaDto) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      await this.getSiteIn(c, siteId, cid);
      if (dto.parent_area_id) {
        const parent = await c.query('SELECT 1 FROM areas WHERE id = $1 AND site_id = $2 AND company_id = $3 AND archived_at IS NULL', [dto.parent_area_id, siteId, cid]);
        if (!parent.rowCount) throw new AppError('PARENT_AREA_INVALID', 400);
      }
      const { rows } = await c.query(
        `INSERT INTO areas (company_id, site_id, parent_area_id, name, code) VALUES ($1, $2, $3, $4, $5)
         RETURNING id, site_id, parent_area_id, name, code, created_at, archived_at`,
        [cid, siteId, dto.parent_area_id ?? null, dto.name, dto.code ?? null],
      );
      return { ...rows[0], children: [] };
    });
  }

  // Field works -------------------------------------------------------------------------------------------------

  listFieldWorks(ctx: RequestContext, companyId: string, q: FieldWorkQuery) {
    return this.scoped(ctx, companyId, async (c, cid) => {
      const where = ['company_id = $1'];
      const params: unknown[] = [cid];
      const add = (sql: string, value: unknown) => {
        params.push(value);
        where.push(sql.replace('?', `$${params.length}`));
      };
      if (!q.include_archived) where.push('archived_at IS NULL');
      if (q.status) add('status = ?', q.status);
      if (q.site_id) add('site_id = ?', q.site_id);
      if (q.active_on) {
        params.push(q.active_on);
        const n = params.length;
        where.push(`start_date <= $${n}::date AND COALESCE(actual_end_date, planned_end_date) >= $${n}::date`);
      }
      if (q.bbox !== undefined) {
        const box = parseBbox(q.bbox);
        if (!box) throw new AppError('VALIDATION_ERROR', 400);
        params.push(...box);
        const n = params.length;
        where.push(`location IS NOT NULL AND ST_Intersects(location::geometry, ST_MakeEnvelope($${n - 3}, $${n - 2}, $${n - 1}, $${n}, 4326))`);
      }
      const { rows } = await c.query(`SELECT ${FIELD_WORK_COLUMNS} FROM field_works WHERE ${where.join(' AND ')} ORDER BY start_date DESC, name`, params);
      return rows;
    });
  }

  createFieldWork(ctx: RequestContext, companyId: string, dto: CreateFieldWorkDto) {
    return this.scoped(ctx, companyId, async (c, cid) => {
      if (!plannedEndIsValid(dto.start_date, dto.planned_end_date)) throw new AppError('FIELD_WORK_DATES_INVALID', 400);
      if (dto.site_id) await this.assertSite(c, dto.site_id, cid);
      const { rows } = await c.query(
        `INSERT INTO field_works (company_id, site_id, name, code, description, work_type, address, location, boundary, start_date, planned_end_date, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, ${geomOrNull(8)}, ${geomOrNull(9)}, $10, $11, $12)
         RETURNING ${FIELD_WORK_COLUMNS}`,
        [cid, dto.site_id ?? null, dto.name, dto.code ?? null, dto.description ?? null, dto.work_type ?? null, dto.address ?? null,
          dto.location ? JSON.stringify(dto.location) : null, dto.boundary ? JSON.stringify(dto.boundary) : null, dto.start_date, dto.planned_end_date, dto.status ?? 'planned'],
      );
      return rows[0];
    });
  }

  private async assertSite(c: PoolClient, siteId: string, cid: string) {
    const site = await c.query('SELECT 1 FROM sites WHERE id = $1 AND company_id = $2 AND archived_at IS NULL', [siteId, cid]);
    if (!site.rowCount) throw new AppError('SITE_INVALID', 400);
  }

  getFieldWork(ctx: RequestContext, id: string) {
    return this.scoped(ctx, undefined, (c, cid) => this.getFieldWorkIn(c, id, cid));
  }

  private async getFieldWorkIn(c: PoolClient, id: string, cid: string, lock = false) {
    const { rows } = await c.query(`SELECT ${FIELD_WORK_COLUMNS} FROM field_works WHERE id = $1 AND company_id = $2 ${lock ? 'FOR UPDATE' : ''}`, [id, cid]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  updateFieldWork(ctx: RequestContext, id: string, dto: UpdateFieldWorkDto) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      const current = await this.getFieldWorkIn(c, id, cid, true);
      const given = Object.entries(dto).filter(([, v]) => v !== undefined).map(([k]) => k);
      const reopening = given.length === 1 && dto.status === 'active' && current.status === 'closed';
      if (current.status === 'closed' && !reopening) throw new AppError('FIELD_WORK_CLOSED', 409);
      const start = dto.start_date ?? current.start_date;
      const plannedEnd = dto.planned_end_date ?? current.planned_end_date;
      if (!plannedEndIsValid(start, plannedEnd)) throw new AppError('FIELD_WORK_DATES_INVALID', 400);
      if (dto.site_id) await this.assertSite(c, dto.site_id, cid);
      const body: Record<string, unknown> = Object.assign({}, dto as unknown as Record<string, unknown>);
      if (reopening) {
        body.actual_end_date = null;
        // SF-004 will record this in the audit log with before and after. Until then it is logged.
        this.logger.warn(JSON.stringify({ event: 'field_work_reopened', fieldWorkId: id, companyId: cid, previousEnd: current.actual_end_date }));
      }
      const set = buildSet(body, ['name', 'code', 'description', 'work_type', 'address', 'site_id', 'location', 'boundary', 'start_date', 'planned_end_date', 'status', 'actual_end_date'], 3);
      if (!set.sql) return current;
      const { rows } = await c.query(`UPDATE field_works SET ${set.sql} WHERE id = $1 AND company_id = $2 RETURNING ${FIELD_WORK_COLUMNS}`, [id, cid, ...set.values]);
      return rows[0];
    });
  }

  closeFieldWork(ctx: RequestContext, id: string, dto: CloseFieldWorkDto) {
    return this.scoped(ctx, undefined, async (c, cid) => {
      const current = await this.getFieldWorkIn(c, id, cid, true);
      if (current.status === 'closed') throw new AppError('FIELD_WORK_ALREADY_CLOSED', 409);
      const end = dto.actual_end_date ?? todayInBuenosAires();
      if (end < current.start_date) throw new AppError('FIELD_WORK_END_BEFORE_START', 400);
      const { rows } = await c.query(
        `UPDATE field_works SET status = 'closed', actual_end_date = $3 WHERE id = $1 AND company_id = $2 RETURNING ${FIELD_WORK_COLUMNS}`,
        [id, cid, end],
      );
      return rows[0];
    });
  }

  private mapDbError(e: unknown): unknown {
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505' && err.constraint === 'companies_tenant_id_tax_id_key') return new AppError('COMPANY_TAX_ID_DUPLICATE', 409);
    if (err.code === '23514') return new AppError('TENANT_SINGLE_COMPANY', 409);
    return e;
  }
}
