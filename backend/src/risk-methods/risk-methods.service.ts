import { BadRequestException, Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import type { RequestContext } from '../request-context';
import type { CreateRiskMethodDto, ScoreDto, UpdateRiskMethodDto } from './risk-methods.dto';
import { BUILT_IN_METHODS, scoreRange, scoreWith, validateDefinition } from './risk-scoring';
import type { MethodDefinition } from './risk-scoring';

const DEFAULT_CODE = 'matrix_5x5';

export type MethodVersion = { id: string; version: number; definition: MethodDefinition };

/** The method a company scores with: its choice, or the built-in 5x5 matrix. Used by assessments (SF-011). */
export async function currentMethod(tx: PoolClient, companyId: string): Promise<MethodVersion> {
  const { rows } = await tx.query(
    `SELECT m.id, v.version, v.definition FROM risk_methods m
       JOIN risk_method_versions v ON v.method_id = m.id AND v.version = (SELECT max(version) FROM risk_method_versions WHERE method_id = m.id)
      WHERE m.id = COALESCE((SELECT risk_method_id FROM companies WHERE id = $1), (SELECT id FROM risk_methods WHERE code = $2 AND company_id IS NULL))`,
    [companyId, DEFAULT_CODE],
  );
  if (!rows[0]) throw new AppError('RISK_METHOD_NOT_FOUND', 404);
  return rows[0];
}

@Injectable()
export class RiskMethodsService implements OnApplicationBootstrap {
  constructor(private readonly db: DbService) {}

  /** Loads the built-in methods when they are missing. */
  async onApplicationBootstrap() {
    await this.db.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(72011002)');
      for (const m of BUILT_IN_METHODS) {
        const ins = await tx.query('INSERT INTO risk_methods (code, name_es) VALUES ($1, $2) ON CONFLICT (code) WHERE company_id IS NULL DO NOTHING RETURNING id', [m.code, m.name_es]);
        if (ins.rows[0]) await tx.query('INSERT INTO risk_method_versions (method_id, version, definition) VALUES ($1, 1, $2)', [ins.rows[0].id, JSON.stringify(m.definition)]);
      }
    });
  }

  private scoped<T>(ctx: RequestContext, fn: (tx: PoolClient, companyId: string) => Promise<T>): Promise<T> {
    if (!ctx.companyId) throw new NotFoundException();
    const companyId = ctx.companyId;
    return this.db.withContext({ tenantId: ctx.tenantId, companyId }, (tx) => fn(tx, companyId));
  }

  list(ctx: RequestContext) {
    return this.scoped(ctx, async (tx, companyId) => {
      const current = await currentMethod(tx, companyId);
      const { rows } = await tx.query(
        `SELECT m.id, m.code, m.name_es, (m.company_id IS NULL) AS built_in, v.version, v.definition
         FROM risk_methods m JOIN risk_method_versions v ON v.method_id = m.id AND v.version = (SELECT max(version) FROM risk_method_versions WHERE method_id = m.id)
         WHERE (m.company_id IS NULL OR m.company_id = $1) AND m.archived_at IS NULL ORDER BY (m.company_id IS NULL) DESC, m.name_es`,
        [companyId],
      );
      return rows.map((r) => ({ ...r, current: r.id === current.id, score_range: scoreRange(r.definition) }));
    });
  }

  create(ctx: RequestContext, dto: CreateRiskMethodDto) {
    return this.scoped(ctx, async (tx, companyId) => {
      let definition: unknown = dto.definition;
      if (dto.copy_from) {
        const src = await tx.query(
          `SELECT v.definition FROM risk_methods m JOIN risk_method_versions v ON v.method_id = m.id
           WHERE m.id = $1 AND (m.company_id IS NULL OR m.company_id = $2) ORDER BY v.version DESC LIMIT 1`,
          [dto.copy_from, companyId],
        );
        if (!src.rows[0]) throw new AppError('RISK_METHOD_NOT_FOUND', 404);
        definition = src.rows[0].definition;
      }
      if (!definition) throw new BadRequestException();
      const valid = validateDefinition(definition);
      const code = `custom_${randomBytes(4).toString('hex')}`;
      const { rows } = await tx.query('INSERT INTO risk_methods (company_id, code, name_es) VALUES ($1, $2, $3) RETURNING id', [companyId, code, dto.name_es]);
      await tx.query('INSERT INTO risk_method_versions (method_id, version, company_id, definition) VALUES ($1, 1, $2, $3)', [rows[0].id, companyId, JSON.stringify(valid)]);
      return { id: rows[0].id, code, name_es: dto.name_es, version: 1, definition: valid };
    });
  }

  /** An edit never touches the stored versions: it adds a new one. */
  update(ctx: RequestContext, id: string, dto: UpdateRiskMethodDto) {
    return this.scoped(ctx, async (tx, companyId) => {
      const m = await tx.query('SELECT id, company_id FROM risk_methods WHERE id = $1 AND (company_id IS NULL OR company_id = $2)', [id, companyId]);
      if (!m.rows[0]) throw new AppError('RISK_METHOD_NOT_FOUND', 404);
      if (m.rows[0].company_id === null) throw new AppError('RISK_METHOD_BUILTIN', 409);
      await tx.query('SELECT 1 FROM risk_methods WHERE id = $1 FOR UPDATE', [id]);
      const valid = validateDefinition(dto.definition);
      const { rows } = await tx.query('SELECT max(version)::int AS v FROM risk_method_versions WHERE method_id = $1', [id]);
      const version = rows[0].v + 1;
      await tx.query('INSERT INTO risk_method_versions (method_id, version, company_id, definition) VALUES ($1, $2, $3, $4)', [id, version, companyId, JSON.stringify(valid)]);
      if (dto.name_es) await tx.query('UPDATE risk_methods SET name_es = $2 WHERE id = $1', [id, dto.name_es]);
      return { id, version, definition: valid };
    });
  }

  async setCompanyMethod(ctx: RequestContext, companyId: string, methodId: string) {
    if (!ctx.companyId || ctx.companyId !== companyId) throw new NotFoundException();
    const visible = await this.scoped(ctx, async (tx) => (await tx.query('SELECT 1 FROM risk_methods WHERE id = $1 AND archived_at IS NULL', [methodId])).rowCount);
    if (!visible) throw new AppError('RISK_METHOD_NOT_FOUND', 404);
    await this.db.query('UPDATE companies SET risk_method_id = $2 WHERE id = $1', [companyId, methodId]);
    return { risk_method_id: methodId };
  }

  /** Previews a score for forms. Without a version it uses the latest. */
  score(ctx: RequestContext, id: string, dto: ScoreDto) {
    return this.scoped(ctx, async (tx, companyId) => {
      const { rows } = await tx.query(
        `SELECT v.version, v.definition FROM risk_methods m JOIN risk_method_versions v ON v.method_id = m.id
         WHERE m.id = $1 AND (m.company_id IS NULL OR m.company_id = $2) AND ($3::int IS NULL OR v.version = $3) ORDER BY v.version DESC LIMIT 1`,
        [id, companyId, dto.version ?? null],
      );
      if (!rows[0]) throw new AppError('RISK_METHOD_NOT_FOUND', 404);
      const { score, level } = scoreWith(rows[0].definition, dto.factors);
      return { method_id: id, version: rows[0].version, score, level };
    });
  }
}
