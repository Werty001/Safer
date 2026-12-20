import { Injectable, NotFoundException, OnApplicationBootstrap } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import type { RequestContext } from '../request-context';
import type { ApplyPackDto, ControlDto, CreateHazardDto, UpdateControlDto, UpdateHazardDto } from './library.dto';
import { GAS_DISTRIBUTION } from './gas-distribution.pack';

const HAZARD_COLUMNS = `h.id, h.code, h.category_code, c.name_es AS category_name, h.name_es, h.description_es, h.typical_consequences_es, h.updated_at, h.archived_at`;

@Injectable()
export class LibraryService implements OnApplicationBootstrap {
  constructor(private readonly db: DbService) {}

  /** Loads the built-in packs when they are missing. Never overwrites what the platform edited. */
  async onApplicationBootstrap() {
    await this.seed();
  }

  async seed() {
    const pack = GAS_DISTRIBUTION;
    await this.db.transaction(async (tx) => {
      // Several API processes can start together: one loads the packs, the others wait for it.
      await tx.query('SELECT pg_advisory_xact_lock(72011001)');
      await tx.query('INSERT INTO industries (code, name_es, draft) VALUES ($1, $2, true) ON CONFLICT (code) DO NOTHING', [pack.industry.code, pack.industry.name]);
      const ids = new Map<string, string>();
      for (const h of pack.hazards) {
        const ins = await tx.query(
          `INSERT INTO hazards (company_id, category_code, code, name_es, description_es, typical_consequences_es)
           VALUES (NULL, $1, $2, $3, $4, $5) ON CONFLICT (code) WHERE company_id IS NULL DO NOTHING RETURNING id`,
          [h.category, h.code, h.name, h.description, h.consequences],
        );
        if (ins.rows[0]) {
          ids.set(h.code, ins.rows[0].id);
          for (const c of h.controls) {
            await tx.query('INSERT INTO control_templates (hazard_id, hierarchy, description_es, ppe_item_type_code, course_code) VALUES ($1, $2, $3, $4, $5)', [ins.rows[0].id, c.h, c.text, c.ppe ?? null, c.course ?? null]);
          }
        } else {
          const { rows } = await tx.query('SELECT id FROM hazards WHERE code = $1 AND company_id IS NULL', [h.code]);
          ids.set(h.code, rows[0].id);
        }
      }
      for (const r of pack.roles) {
        // Never update an existing role: that would take a row lock that waits for (and can deadlock with) companies applying the pack.
        const role = await tx.query(
          `INSERT INTO industry_pack_roles (industry_code, code, name_es, description_es) VALUES ($1, $2, $3, $4)
           ON CONFLICT (industry_code, code) DO NOTHING RETURNING id`,
          [pack.industry.code, r.code, r.name, r.description],
        );
        if (!role.rows[0]) continue;
        for (const link of r.hazards) {
          await tx.query('INSERT INTO industry_pack_role_hazards (pack_role_id, hazard_id, default_probability, default_severity) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [role.rows[0].id, ids.get(link.code), link.p, link.s]);
        }
      }
    });
  }

  // ---- Reads (any signed-in person) ----

  industries() {
    return this.db.query('SELECT code, name_es, draft FROM industries ORDER BY name_es').then((r) => r.rows);
  }

  categories() {
    return this.db.query('SELECT code, name_es FROM hazard_categories ORDER BY name_es').then((r) => r.rows);
  }

  async hazards(category?: string, q?: string) {
    const { rows } = await this.db.query(
      `SELECT ${HAZARD_COLUMNS} FROM hazards h JOIN hazard_categories c ON c.code = h.category_code
       WHERE h.company_id IS NULL AND h.archived_at IS NULL AND ($1::text IS NULL OR h.category_code = $1)
         AND ($2::text IS NULL OR h.name_es ILIKE '%' || $2 || '%' OR h.code ILIKE '%' || $2 || '%')
       ORDER BY h.name_es`,
      [category ?? null, q ?? null],
    );
    return rows;
  }

  async hazard(id: string) {
    const { rows } = await this.db.query(`SELECT ${HAZARD_COLUMNS} FROM hazards h JOIN hazard_categories c ON c.code = h.category_code WHERE h.id = $1 AND h.company_id IS NULL`, [id]);
    if (!rows[0]) throw new NotFoundException();
    const controls = await this.db.query('SELECT id, hierarchy, description_es, ppe_item_type_code, course_code FROM control_templates WHERE hazard_id = $1 ORDER BY id', [id]);
    return { ...rows[0], controls: controls.rows };
  }

  async pack(industry: string) {
    const ind = await this.db.query('SELECT code, name_es, draft FROM industries WHERE code = $1', [industry]);
    if (!ind.rows[0]) throw new AppError('PACK_NOT_FOUND', 404);
    const roles = await this.db.query('SELECT id, code, name_es, description_es FROM industry_pack_roles WHERE industry_code = $1 ORDER BY name_es', [industry]);
    const links = await this.db.query(
      `SELECT l.pack_role_id, h.id AS hazard_id, h.code, h.name_es, l.default_probability, l.default_severity,
              (SELECT count(*)::int FROM control_templates t WHERE t.hazard_id = h.id) AS controls
       FROM industry_pack_role_hazards l JOIN hazards h ON h.id = l.hazard_id
       JOIN industry_pack_roles r ON r.id = l.pack_role_id WHERE r.industry_code = $1 ORDER BY h.name_es`,
      [industry],
    );
    return { ...ind.rows[0], roles: roles.rows.map((r) => ({ ...r, hazards: links.rows.filter((l) => l.pack_role_id === r.id).map(({ pack_role_id: _p, ...l }) => l) })) };
  }

  // ---- Platform administrator edits ----

  async createHazard(dto: CreateHazardDto) {
    await this.checkCategory(dto.category_code);
    return this.db.transaction(async (tx) => {
      const dup = await tx.query('SELECT 1 FROM hazards WHERE code = $1 AND company_id IS NULL', [dto.code]);
      if (dup.rows[0]) throw new AppError('HAZARD_CODE_DUPLICATE', 409);
      const { rows } = await tx.query(
        'INSERT INTO hazards (category_code, code, name_es, description_es, typical_consequences_es) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [dto.category_code, dto.code, dto.name_es, dto.description_es ?? '', dto.typical_consequences_es ?? ''],
      );
      for (const c of dto.controls ?? []) await this.insertControl(tx, rows[0].id, c);
      return { id: rows[0].id };
    }).then(({ id }) => this.hazard(id));
  }

  async updateHazard(id: string, dto: UpdateHazardDto) {
    if (dto.category_code) await this.checkCategory(dto.category_code);
    const { rowCount } = await this.db.query(
      `UPDATE hazards SET category_code = COALESCE($2, category_code), name_es = COALESCE($3, name_es), description_es = COALESCE($4, description_es),
         typical_consequences_es = COALESCE($5, typical_consequences_es),
         archived_at = CASE WHEN $6::boolean IS NULL THEN archived_at WHEN $6 THEN COALESCE(archived_at, now()) ELSE NULL END, updated_at = now()
       WHERE id = $1 AND company_id IS NULL`,
      [id, dto.category_code ?? null, dto.name_es ?? null, dto.description_es ?? null, dto.typical_consequences_es ?? null, dto.archived ?? null],
    );
    if (!rowCount) throw new NotFoundException();
    return this.hazard(id);
  }

  async addControl(hazardId: string, dto: ControlDto) {
    await this.db.transaction(async (tx) => {
      const { rowCount } = await tx.query('UPDATE hazards SET updated_at = now() WHERE id = $1 AND company_id IS NULL', [hazardId]);
      if (!rowCount) throw new NotFoundException();
      await this.insertControl(tx, hazardId, dto);
    });
    return this.hazard(hazardId);
  }

  async updateControl(id: string, dto: UpdateControlDto) {
    const { rows } = await this.db.query(
      `UPDATE control_templates SET hierarchy = COALESCE($2, hierarchy), description_es = COALESCE($3, description_es),
         ppe_item_type_code = COALESCE($4, ppe_item_type_code), course_code = COALESCE($5, course_code)
       WHERE id = $1 AND company_id IS NULL RETURNING hazard_id`,
      [id, dto.hierarchy ?? null, dto.description_es ?? null, dto.ppe_item_type_code ?? null, dto.course_code ?? null],
    );
    if (!rows[0]) throw new NotFoundException();
    await this.db.query('UPDATE hazards SET updated_at = now() WHERE id = $1', [rows[0].hazard_id]);
    return this.hazard(rows[0].hazard_id);
  }

  private insertControl(tx: PoolClient, hazardId: string, c: ControlDto) {
    return tx.query('INSERT INTO control_templates (hazard_id, hierarchy, description_es, ppe_item_type_code, course_code) VALUES ($1, $2, $3, $4, $5)', [hazardId, c.hierarchy, c.description_es, c.ppe_item_type_code ?? null, c.course_code ?? null]);
  }

  private async checkCategory(code: string) {
    const { rows } = await this.db.query('SELECT 1 FROM hazard_categories WHERE code = $1', [code]);
    if (!rows[0]) throw new AppError('HAZARD_CATEGORY_INVALID', 400);
  }

  // ---- Company side ----

  private scoped<T>(ctx: RequestContext, companyId: string, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId || ctx.companyId !== companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, fn);
  }

  companyHazards(ctx: RequestContext, companyId: string) {
    return this.scoped(ctx, companyId, async (tx) => {
      const { rows } = await tx.query(
        `SELECT ${HAZARD_COLUMNS}, h.source_hazard_id,
                (g.id IS NOT NULL AND g.updated_at > COALESCE(h.synced_at, h.created_at)) AS update_pending,
                (SELECT count(*)::int FROM control_templates t WHERE t.hazard_id = h.id) AS controls
         FROM hazards h JOIN hazard_categories c ON c.code = h.category_code
         LEFT JOIN hazards g ON g.id = h.source_hazard_id AND g.company_id IS NULL
         WHERE h.company_id = $1 AND h.archived_at IS NULL ORDER BY h.name_es`,
        [companyId],
      );
      return rows;
    });
  }

  companyRiskProfiles(ctx: RequestContext, companyId: string) {
    return this.scoped(ctx, companyId, async (tx) => {
      const { rows } = await tx.query(
        `SELECT p.id, p.code, p.name_es, p.description_es, p.source_pack_role_id,
                (SELECT count(*)::int FROM risk_profile_hazards l WHERE l.risk_profile_id = p.id) AS hazards
         FROM risk_profiles p WHERE p.company_id = $1 AND p.archived_at IS NULL ORDER BY p.name_es`,
        [companyId],
      );
      return rows;
    });
  }

  /** Copies a pack into the company. Running it again creates nothing that exists. `dry_run` only counts. */
  applyPack(ctx: RequestContext, companyId: string, dto: ApplyPackDto) {
    return this.scoped(ctx, companyId, async (tx) => {
      const ind = await tx.query('SELECT 1 FROM industries WHERE code = $1', [dto.industry_code]);
      if (!ind.rows[0]) throw new AppError('PACK_NOT_FOUND', 404);
      const roles = await tx.query('SELECT id, code, name_es, description_es FROM industry_pack_roles WHERE industry_code = $1 ORDER BY name_es', [dto.industry_code]);
      const result = { dry_run: !!dto.dry_run, risk_profiles: 0, hazards: 0, controls: 0, links: 0 };
      const hazardCopy = new Map<string, string>();
      const copyHazard = async (globalId: string): Promise<string | null> => {
        if (hazardCopy.has(globalId)) return hazardCopy.get(globalId)!;
        const existing = await tx.query('SELECT id FROM hazards WHERE company_id = $1 AND source_hazard_id = $2', [companyId, globalId]);
        if (existing.rows[0]) {
          hazardCopy.set(globalId, existing.rows[0].id);
          return existing.rows[0].id;
        }
        result.hazards++;
        const controls = await tx.query('SELECT id FROM control_templates WHERE hazard_id = $1', [globalId]);
        result.controls += controls.rowCount ?? 0;
        if (dto.dry_run) {
          hazardCopy.set(globalId, '');
          return null;
        }
        const ins = await tx.query(
          `INSERT INTO hazards (company_id, source_hazard_id, category_code, code, name_es, description_es, typical_consequences_es, synced_at)
           SELECT $1, g.id, g.category_code, g.code, g.name_es, g.description_es, g.typical_consequences_es, g.updated_at FROM hazards g WHERE g.id = $2 RETURNING id`,
          [companyId, globalId],
        );
        await tx.query(
          `INSERT INTO control_templates (company_id, hazard_id, source_control_id, hierarchy, description_es, ppe_item_type_code, course_code)
           SELECT $1, $2, t.id, t.hierarchy, t.description_es, t.ppe_item_type_code, t.course_code FROM control_templates t WHERE t.hazard_id = $3`,
          [companyId, ins.rows[0].id, globalId],
        );
        hazardCopy.set(globalId, ins.rows[0].id);
        return ins.rows[0].id;
      };
      for (const role of roles.rows) {
        const prof = await tx.query('SELECT id FROM risk_profiles WHERE company_id = $1 AND source_pack_role_id = $2', [companyId, role.id]);
        let profileId: string | null = prof.rows[0]?.id ?? null;
        if (!profileId) {
          result.risk_profiles++;
          if (!dto.dry_run) {
            const created = await tx.query(
              `INSERT INTO risk_profiles (company_id, code, name_es, description_es, source_pack_role_id) VALUES ($1, $2, $3, $4, $5)
               ON CONFLICT (company_id, code) DO NOTHING RETURNING id`,
              [companyId, role.code, role.name_es, role.description_es, role.id],
            );
            profileId = created.rows[0]?.id ?? null;
          }
        }
        const links = await tx.query('SELECT hazard_id, default_probability, default_severity FROM industry_pack_role_hazards WHERE pack_role_id = $1', [role.id]);
        for (const l of links.rows) {
          const copyId = await copyHazard(l.hazard_id);
          if (!profileId) {
            if (dto.dry_run) result.links++;
            continue;
          }
          if (!copyId) continue;
          const linked = await tx.query(
            'INSERT INTO risk_profile_hazards (risk_profile_id, hazard_id, company_id, default_probability, default_severity) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
            [profileId, copyId, companyId, l.default_probability, l.default_severity],
          );
          result.links += linked.rowCount ?? 0;
        }
      }
      return result;
    });
  }

  /** What changed in the library since the company took its copy of a hazard. */
  updateDiff(ctx: RequestContext, companyId: string, hazardId: string) {
    return this.scoped(ctx, companyId, async (tx) => {
      const mine = await tx.query('SELECT id, source_hazard_id, name_es, description_es, typical_consequences_es, category_code FROM hazards WHERE id = $1 AND company_id = $2', [hazardId, companyId]);
      if (!mine.rows[0]?.source_hazard_id) throw new NotFoundException();
      const lib = await tx.query('SELECT id, name_es, description_es, typical_consequences_es, category_code FROM hazards WHERE id = $1 AND company_id IS NULL', [mine.rows[0].source_hazard_id]);
      if (!lib.rows[0]) throw new NotFoundException();
      const fields = ['name_es', 'description_es', 'typical_consequences_es', 'category_code'] as const;
      const changes = fields.filter((f) => mine.rows[0][f] !== lib.rows[0][f]).map((f) => ({ field: f, current: mine.rows[0][f], library: lib.rows[0][f] }));
      const newControls = await tx.query(
        `SELECT t.id, t.hierarchy, t.description_es FROM control_templates t WHERE t.hazard_id = $1
           AND NOT EXISTS (SELECT 1 FROM control_templates m WHERE m.company_id = $2 AND m.source_control_id = t.id)`,
        [lib.rows[0].id, companyId],
      );
      return { hazard_id: hazardId, changes, new_controls: newControls.rows };
    });
  }

  acceptUpdate(ctx: RequestContext, companyId: string, hazardId: string) {
    return this.scoped(ctx, companyId, async (tx) => {
      const mine = await tx.query('SELECT source_hazard_id FROM hazards WHERE id = $1 AND company_id = $2 FOR UPDATE', [hazardId, companyId]);
      if (!mine.rows[0]?.source_hazard_id) throw new NotFoundException();
      const source = mine.rows[0].source_hazard_id as string;
      await tx.query(
        `UPDATE hazards h SET category_code = g.category_code, name_es = g.name_es, description_es = g.description_es,
           typical_consequences_es = g.typical_consequences_es, synced_at = g.updated_at, updated_at = now()
         FROM hazards g WHERE g.id = $2 AND h.id = $1`,
        [hazardId, source],
      );
      await tx.query(
        `UPDATE control_templates m SET hierarchy = t.hierarchy, description_es = t.description_es, ppe_item_type_code = t.ppe_item_type_code, course_code = t.course_code
         FROM control_templates t WHERE m.company_id = $1 AND m.hazard_id = $2 AND m.source_control_id = t.id`,
        [companyId, hazardId],
      );
      await tx.query(
        `INSERT INTO control_templates (company_id, hazard_id, source_control_id, hierarchy, description_es, ppe_item_type_code, course_code)
         SELECT $1, $2, t.id, t.hierarchy, t.description_es, t.ppe_item_type_code, t.course_code FROM control_templates t
         WHERE t.hazard_id = $3 AND NOT EXISTS (SELECT 1 FROM control_templates m WHERE m.company_id = $1 AND m.source_control_id = t.id)`,
        [companyId, hazardId, source],
      );
      return { ok: true };
    });
  }
}
