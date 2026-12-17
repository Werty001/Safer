import { Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { isPermission } from '../permissions';
import type { RequestContext } from '../request-context';
import { AuthService } from './auth.service';
import type { ChangeRoleDto, CreateRoleDto, InviteUserDto, UpdateRoleDto } from './users.dto';

const PLATFORM_ADMIN = 'platform_admin';

@Injectable()
export class UsersService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
  ) {}

  /** A company-scoped route names the company in its path and in X-Company-Id; they must agree. */
  private company(ctx: RequestContext, companyId: string): string {
    if (!ctx.companyId || ctx.companyId !== companyId) throw new NotFoundException();
    return ctx.companyId;
  }

  private async event(actor: string, companyId: string, action: string, subject: string | null, before: unknown, after: unknown) {
    await this.db.query('INSERT INTO identity_events (actor_user_id, company_id, action, subject_user_id, before, after) VALUES ($1, $2, $3, $4, $5, $6)', [
      actor,
      companyId,
      action,
      subject,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after),
    ]);
  }

  /** A role may be given when it is a system role or one of this tenant's. Only platform administrators hand out `platform_admin`. */
  private async assignableRole(ctx: RequestContext, roleId: string) {
    const { rows } = await this.db.query('SELECT id, name, permissions FROM roles WHERE id = $1 AND (tenant_id IS NULL OR tenant_id = $2)', [roleId, ctx.tenantId]);
    if (!rows[0]) throw new AppError('ROLE_INVALID', 400);
    // Contractor administrators belong to one contractor company: they are invited from the contractor (SF-005).
    if (roleId === 'contractor_admin') throw new AppError('ROLE_NOT_ASSIGNABLE', 403);
    if (roleId === PLATFORM_ADMIN && !ctx.platformAdmin) throw new AppError('ROLE_NOT_ASSIGNABLE', 403);
    return rows[0];
  }

  // ---- users of a company ------------------------------------------------------------------------------

  async list(ctx: RequestContext, companyId: string) {
    const id = this.company(ctx, companyId);
    const { rows } = await this.db.query(
      `SELECT u.id AS user_id, u.email, u.display_name, u.status, u.last_login_at, (u.totp_enabled_at IS NOT NULL) AS two_factor,
              m.role_id, r.name AS role_name, m.created_at
       FROM memberships m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = m.role_id
       WHERE m.company_id = $1 ORDER BY lower(u.display_name), u.email`,
      [id],
    );
    return rows;
  }

  async invite(ctx: RequestContext, companyId: string, dto: InviteUserDto) {
    const id = this.company(ctx, companyId);
    const role = await this.assignableRole(ctx, dto.role_id);
    const email = dto.email.trim().toLowerCase();
    const company = (await this.db.query('SELECT legal_name FROM companies WHERE id = $1', [id])).rows[0];

    const user = await this.db.transaction(async (client) => {
      let u = (await client.query('SELECT id, email, display_name, status FROM users WHERE email = $1 FOR UPDATE', [email])).rows[0];
      if (!u) {
        u = (
          await client.query("INSERT INTO users (email, display_name, national_id, phone, status) VALUES ($1, $2, $3, $4, 'invited') RETURNING id, email, display_name, status", [
            email,
            dto.display_name.trim(),
            dto.national_id ?? null,
            dto.phone ?? null,
          ])
        ).rows[0];
      }
      const existing = await client.query('SELECT 1 FROM memberships WHERE user_id = $1 AND company_id = $2', [u.id, id]);
      if (existing.rowCount) throw new AppError('MEMBERSHIP_EXISTS', 409);
      await client.query('INSERT INTO memberships (user_id, company_id, role_id) VALUES ($1, $2, $3)', [u.id, id, role.id]);
      if (u.status === 'invited') await this.auth.sendInvite(client, u, company.legal_name);
      return u;
    });
    await this.event(ctx.userId, id, 'membership.created', user.id, null, { role_id: role.id });
    return { user_id: user.id, email: user.email, display_name: user.display_name, role_id: role.id, role_name: role.name, invited: user.status === 'invited' };
  }

  async changeRole(ctx: RequestContext, companyId: string, userId: string, dto: ChangeRoleDto) {
    const id = this.company(ctx, companyId);
    const role = await this.assignableRole(ctx, dto.role_id);
    const current = (await this.db.query('SELECT role_id FROM memberships WHERE user_id = $1 AND company_id = $2', [userId, id])).rows[0];
    if (!current) throw new NotFoundException();
    // Nobody removes their own access: another administrator does it.
    if (userId === ctx.userId) throw new AppError('FORBIDDEN', 403);
    await this.db.query('UPDATE memberships SET role_id = $3 WHERE user_id = $1 AND company_id = $2', [userId, id, role.id]);
    await this.event(ctx.userId, id, 'membership.role_changed', userId, { role_id: current.role_id }, { role_id: role.id });
    return { user_id: userId, company_id: id, role_id: role.id, role_name: role.name };
  }

  // ---- roles -------------------------------------------------------------------------------------------

  async listRoles(ctx: RequestContext) {
    const { rows } = await this.db.query('SELECT id, name, permissions, is_system FROM roles WHERE tenant_id IS NULL OR tenant_id = $1 ORDER BY is_system DESC, lower(name)', [ctx.tenantId]);
    return rows;
  }

  /** A role may hold only permissions the person editing it holds, so editing roles is not a way up. */
  private checkPermissions(ctx: RequestContext, permissions: string[]): string[] {
    const unique = [...new Set(permissions)];
    if (unique.length === 0 || !unique.every(isPermission)) throw new AppError('ROLE_PERMISSIONS_INVALID', 400);
    if (!unique.every((p) => ctx.permissions.has(p))) throw new AppError('ROLE_PERMISSION_ESCALATION', 403);
    return unique;
  }

  async createRole(ctx: RequestContext, dto: CreateRoleDto) {
    const permissions = this.checkPermissions(ctx, dto.permissions);
    const name = dto.name.trim();
    await this.assertNameFree(ctx.tenantId, name, null);
    const id = `r_${randomBytes(6).toString('hex')}`;
    const { rows } = await this.db.query('INSERT INTO roles (id, tenant_id, name, permissions, is_system) VALUES ($1, $2, $3, $4, false) RETURNING id, name, permissions, is_system', [id, ctx.tenantId, name, permissions]);
    if (ctx.companyId) await this.event(ctx.userId, ctx.companyId, 'role.created', null, null, rows[0]);
    return rows[0];
  }

  private async ownRole(ctx: RequestContext, roleId: string) {
    const { rows } = await this.db.query('SELECT id, tenant_id, name, permissions, is_system FROM roles WHERE id = $1', [roleId]);
    const role = rows[0];
    if (!role || (role.tenant_id !== null && role.tenant_id !== ctx.tenantId)) throw new NotFoundException();
    if (role.is_system) throw new AppError('ROLE_IS_SYSTEM', 403);
    return role;
  }

  private async assertNameFree(tenantId: string, name: string, exceptId: string | null) {
    const dup = await this.db.query('SELECT 1 FROM roles WHERE (tenant_id IS NULL OR tenant_id = $1) AND lower(name) = lower($2) AND id IS DISTINCT FROM $3', [tenantId, name, exceptId]);
    if (dup.rowCount) throw new AppError('ROLE_NAME_DUPLICATE', 409);
  }

  async updateRole(ctx: RequestContext, roleId: string, dto: UpdateRoleDto) {
    const role = await this.ownRole(ctx, roleId);
    const permissions = dto.permissions ? this.checkPermissions(ctx, dto.permissions) : role.permissions;
    const name = dto.name ? dto.name.trim() : role.name;
    if (name !== role.name) await this.assertNameFree(ctx.tenantId, name, roleId);
    const { rows } = await this.db.query('UPDATE roles SET name = $2, permissions = $3 WHERE id = $1 RETURNING id, name, permissions, is_system', [roleId, name, permissions]);
    if (ctx.companyId) await this.event(ctx.userId, ctx.companyId, 'role.updated', null, { name: role.name, permissions: role.permissions }, { name, permissions });
    return rows[0];
  }

  async deleteRole(ctx: RequestContext, roleId: string) {
    const role = await this.ownRole(ctx, roleId);
    const used = await this.db.query('SELECT 1 FROM memberships WHERE role_id = $1 LIMIT 1', [roleId]);
    if (used.rowCount) throw new AppError('ROLE_IN_USE', 409);
    await this.db.query('DELETE FROM roles WHERE id = $1', [roleId]);
    if (ctx.companyId) await this.event(ctx.userId, ctx.companyId, 'role.deleted', null, { name: role.name, permissions: role.permissions }, null);
  }
}
