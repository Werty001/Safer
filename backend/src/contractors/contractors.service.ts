import { Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { AuthService } from '../auth/auth.service';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { registerRecordEntity } from '../ledger/entities';
import { LedgerService } from '../ledger/ledger.service';
import type { RequestContext } from '../request-context';
import type { ApproveContractorDto, BlockContractorDto, CreateContractorDto, InviteContractorAdminDto, UpdateContractorDto } from './contractors.dto';

registerRecordEntity('contractor', 'contractors.manage');

const NONE = '00000000-0000-0000-0000-000000000000';
const COLUMNS = `id, company_id, legal_name, tax_id, contact_email, art_insurer, art_policy_number, to_char(art_policy_valid_until, 'YYYY-MM-DD') AS art_policy_valid_until,
  status, created_at, archived_at,
  CASE WHEN art_policy_valid_until IS NULL THEN 'missing' WHEN art_policy_valid_until < current_date THEN 'expired' ELSE 'valid' END AS art_status`;

/** The contractor a person is limited to: a contractor administrator sees only their own company, never the host's list. */
export const contractorScope = (ctx: RequestContext): string | null => (ctx.roleId === 'contractor_admin' ? (ctx.contractorCompanyId ?? NONE) : ctx.contractorCompanyId);

const businessFields = (row: Record<string, unknown>) => ({
  legal_name: row.legal_name,
  tax_id: row.tax_id,
  contact_email: row.contact_email,
  art_insurer: row.art_insurer,
  art_policy_number: row.art_policy_number,
  art_policy_valid_until: row.art_policy_valid_until,
  status: row.status,
});

@Injectable()
export class ContractorsService {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly auth: AuthService,
  ) {}

  private scoped<T>(ctx: RequestContext, companyId: string, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId || ctx.companyId !== companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, fn);
  }

  private async load(tx: PoolClient, ctx: RequestContext, id: string, lock = false) {
    const { rows } = await tx.query(
      `SELECT ${COLUMNS} FROM contractor_companies WHERE id = $1 AND company_id = $2 AND ($3::uuid IS NULL OR id = $3) ${lock ? 'FOR UPDATE' : ''}`,
      [id, ctx.companyId, contractorScope(ctx)],
    );
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  list(ctx: RequestContext, companyId: string, includeArchived: boolean) {
    return this.scoped(ctx, companyId, async (tx) => {
      const { rows } = await tx.query(
        `SELECT ${COLUMNS} FROM contractor_companies WHERE company_id = $1 AND ($2::uuid IS NULL OR id = $2) ${includeArchived ? '' : 'AND archived_at IS NULL'} ORDER BY legal_name`,
        [companyId, contractorScope(ctx)],
      );
      return rows;
    });
  }

  get(ctx: RequestContext, id: string) {
    return this.scoped(ctx, ctx.companyId ?? NONE, (tx) => this.load(tx, ctx, id));
  }

  create(ctx: RequestContext, companyId: string, dto: CreateContractorDto) {
    return this.scoped(ctx, companyId, async (tx) => {
      try {
        const { rows } = await tx.query(
          `INSERT INTO contractor_companies (company_id, legal_name, tax_id, contact_email, art_insurer, art_policy_number, art_policy_valid_until)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [companyId, dto.legal_name.trim(), dto.tax_id.trim(), dto.contact_email ?? null, dto.art_insurer ?? null, dto.art_policy_number ?? null, dto.art_policy_valid_until ?? null],
        );
        const created = await this.load(tx, ctx, rows[0].id);
        await this.ledger.append(tx, { companyId, entity: 'contractor', entityId: created.id, action: 'create', payload: businessFields(created), actor: { type: 'user', userId: ctx.userId } });
        return created;
      } catch (e) {
        throw this.mapError(e);
      }
    });
  }

  update(ctx: RequestContext, id: string, dto: UpdateContractorDto) {
    return this.scoped(ctx, ctx.companyId ?? NONE, async (tx) => {
      await this.load(tx, ctx, id, true);
      const sets: string[] = [];
      const values: unknown[] = [id];
      for (const [key, value] of Object.entries(dto)) {
        if (value === undefined) continue;
        values.push(typeof value === 'string' ? value.trim() : value);
        sets.push(`${key} = $${values.length}`);
      }
      if (sets.length === 0) return this.load(tx, ctx, id);
      try {
        await tx.query(`UPDATE contractor_companies SET ${sets.join(', ')} WHERE id = $1`, values);
      } catch (e) {
        throw this.mapError(e);
      }
      return this.load(tx, ctx, id);
    });
  }

  approve(ctx: RequestContext, id: string, dto: ApproveContractorDto) {
    return this.decide(ctx, id, 'approved', dto.reason?.trim() || 'Aprobado');
  }

  block(ctx: RequestContext, id: string, dto: BlockContractorDto) {
    if (!dto.reason?.trim()) throw new AppError('REASON_REQUIRED', 400);
    return this.decide(ctx, id, 'blocked', dto.reason.trim());
  }

  private decide(ctx: RequestContext, id: string, status: 'approved' | 'blocked', reason: string) {
    return this.scoped(ctx, ctx.companyId ?? NONE, async (tx) => {
      const current = await this.load(tx, ctx, id, true);
      if (current.status === status) throw new AppError('CONTRACTOR_STATUS_UNCHANGED', 409);
      await tx.query('UPDATE contractor_companies SET status = $2 WHERE id = $1', [id, status]);
      const after = await this.load(tx, ctx, id);
      await this.ledger.append(tx, { companyId: ctx.companyId!, entity: 'contractor', entityId: id, action: 'update', payload: businessFields(after), reason, actor: { type: 'user', userId: ctx.userId } });
      return after;
    });
  }

  /** Invites the person who manages the contractor's own people. They get the `contractor_admin` role in the host company, tied to this contractor. */
  async inviteAdmin(ctx: RequestContext, id: string, dto: InviteContractorAdminDto) {
    const contractor = await this.scoped(ctx, ctx.companyId ?? NONE, (tx) => this.load(tx, ctx, id));
    const host = (await this.db.query('SELECT legal_name FROM companies WHERE id = $1', [ctx.companyId])).rows[0];
    const email = dto.email.trim().toLowerCase();
    const user = await this.db.transaction(async (client) => {
      let u = (await client.query('SELECT id, email, display_name, status FROM users WHERE email = $1 FOR UPDATE', [email])).rows[0];
      if (!u) u = (await client.query("INSERT INTO users (email, display_name, status) VALUES ($1, $2, 'invited') RETURNING id, email, display_name, status", [email, dto.display_name.trim()])).rows[0];
      const existing = await client.query('SELECT 1 FROM memberships WHERE user_id = $1 AND company_id = $2', [u.id, ctx.companyId]);
      if (existing.rowCount) throw new AppError('MEMBERSHIP_EXISTS', 409);
      await client.query("INSERT INTO memberships (user_id, company_id, role_id, contractor_company_id) VALUES ($1, $2, 'contractor_admin', $3)", [u.id, ctx.companyId, contractor.id]);
      if (u.status === 'invited') await this.auth.sendInvite(client, u, host.legal_name);
      await client.query('INSERT INTO identity_events (actor_user_id, company_id, action, subject_user_id, before, after) VALUES ($1, $2, $3, $4, NULL, $5)', [
        ctx.userId,
        ctx.companyId,
        'membership.created',
        u.id,
        JSON.stringify({ role_id: 'contractor_admin', contractor_company_id: contractor.id }),
      ]);
      return u;
    });
    return { user_id: user.id, email: user.email, display_name: user.display_name, contractor_id: contractor.id, invited: user.status === 'invited' };
  }

  private mapError(e: unknown): unknown {
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505' && err.constraint === 'contractor_companies_company_id_tax_id_key') return new AppError('CONTRACTOR_TAX_ID_DUPLICATE', 409);
    return e;
  }
}
