import { Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { CreateAccountDto } from './accounts.dto';

/** Accounts (tenants): the company or consultancy that buys Safer. Only platform administrators create or list them. */
@Injectable()
export class AccountsService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
  ) {}

  async list() {
    const { rows } = await this.db.query(
      `SELECT t.id, t.kind, t.name, t.country, t.status, t.created_at,
              (SELECT count(*) FROM companies c WHERE c.tenant_id = t.id AND c.archived_at IS NULL)::int AS companies,
              COALESCE((SELECT json_agg(json_build_object('user_id', u.id, 'email', u.email, 'display_name', u.display_name, 'status', u.status) ORDER BY u.display_name)
                        FROM tenant_admins ta JOIN users u ON u.id = ta.user_id WHERE ta.tenant_id = t.id), '[]'::json) AS admins
       FROM tenants t ORDER BY t.created_at DESC LIMIT 500`,
    );
    return rows;
  }

  async create(actorId: string, dto: CreateAccountDto) {
    const email = dto.admin_email.trim().toLowerCase();
    const result = await this.db.transaction(async (client) => {
      const tenant = (
        await client.query("INSERT INTO tenants (kind, name, tax_id, country) VALUES ($1, $2, $3, COALESCE($4, 'AR')) RETURNING id, kind, name, country, status, created_at", [
          dto.kind,
          dto.name.trim(),
          dto.company?.tax_id ?? null,
          dto.country ?? null,
        ])
      ).rows[0];
      let companyId: string | null = null;
      if (dto.kind === 'company') {
        if (!dto.company) throw new AppError('VALIDATION_ERROR', 400);
        companyId = (
          await client.query("INSERT INTO companies (tenant_id, legal_name, tax_id, industry_code, country) VALUES ($1, $2, $3, $4, COALESCE($5, 'AR')) RETURNING id", [
            tenant.id,
            dto.company.legal_name.trim(),
            dto.company.tax_id.trim(),
            dto.company.industry_code ?? null,
            dto.country ?? null,
          ])
        ).rows[0].id;
      }
      let admin = (await client.query('SELECT id, email, display_name, status FROM users WHERE email = $1 FOR UPDATE', [email])).rows[0];
      if (!admin) {
        admin = (await client.query("INSERT INTO users (email, display_name, status) VALUES ($1, $2, 'invited') RETURNING id, email, display_name, status", [email, dto.admin_name.trim()])).rows[0];
      }
      await client.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [admin.id, tenant.id]);
      if (admin.status === 'invited') await this.auth.sendInvite(client, admin, dto.company?.legal_name ?? dto.name);
      await client.query('INSERT INTO identity_events (actor_user_id, company_id, action, subject_user_id, before, after) VALUES ($1, $2, $3, $4, NULL, $5)', [
        actorId,
        companyId,
        'account.created',
        admin.id,
        JSON.stringify({ tenant_id: tenant.id, kind: dto.kind }),
      ]);
      return { ...tenant, company_id: companyId, admin: { user_id: admin.id, email: admin.email, display_name: admin.display_name, invited: admin.status === 'invited' } };
    });
    return result;
  }
}
