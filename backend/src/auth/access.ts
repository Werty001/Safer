import type { Queryable } from '../db.service';
import { ALL_PERMISSIONS, HSE_MANAGER } from '../permissions';

/** Days an HSE manager may work without a second factor, counted from the day the role was given. */
export const TWO_FACTOR_GRACE_DAYS = 7;

export type MembershipSource = 'membership' | 'tenant_admin' | 'platform_admin';

export type Access = {
  companyId: string;
  companyName: string;
  tenantId: string;
  roleId: string;
  roleName: string;
  permissions: string[];
  source: MembershipSource;
  /** When the role was given; the second-factor grace period counts from here. */
  since: Date;
  contractorCompanyId: string | null;
};

export const TENANT_ADMIN_ROLE = { id: 'tenant_admin', name: 'Administrador de la cuenta' };
export const PLATFORM_ADMIN_ROLE = { id: 'platform_admin', name: 'Administrador de plataforma' };

const adminAccess = (row: any, source: MembershipSource): Access => ({
  companyId: row.company_id,
  companyName: row.company_name,
  tenantId: row.tenant_id,
  roleId: source === 'platform_admin' ? PLATFORM_ADMIN_ROLE.id : TENANT_ADMIN_ROLE.id,
  roleName: source === 'platform_admin' ? PLATFORM_ADMIN_ROLE.name : TENANT_ADMIN_ROLE.name,
  permissions: [...ALL_PERMISSIONS],
  source,
  since: row.since,
  contractorCompanyId: null,
});

/**
 * Every company the user can act in, with the permissions they have there: their memberships, every company of the
 * tenants they administer, and (platform administrators) every company. Archived companies are left out.
 */
export async function listAccess(db: Queryable, user: { id: string; platform_admin: boolean }): Promise<Access[]> {
  const out = new Map<string, Access>();
  if (user.platform_admin) {
    const { rows } = await db.query(
      'SELECT id AS company_id, legal_name AS company_name, tenant_id, created_at AS since FROM companies WHERE archived_at IS NULL ORDER BY legal_name LIMIT 1000',
    );
    for (const r of rows) out.set(r.company_id, adminAccess(r, 'platform_admin'));
    return [...out.values()];
  }
  const admin = await db.query(
    `SELECT c.id AS company_id, c.legal_name AS company_name, c.tenant_id, ta.created_at AS since
     FROM tenant_admins ta JOIN companies c ON c.tenant_id = ta.tenant_id AND c.archived_at IS NULL
     WHERE ta.user_id = $1 ORDER BY c.legal_name`,
    [user.id],
  );
  for (const r of admin.rows) out.set(r.company_id, adminAccess(r, 'tenant_admin'));
  const members = await db.query(
    `SELECT c.id AS company_id, c.legal_name AS company_name, c.tenant_id, r.id AS role_id, r.name AS role_name, r.permissions, m.created_at AS since, m.contractor_company_id
     FROM memberships m JOIN companies c ON c.id = m.company_id AND c.archived_at IS NULL JOIN roles r ON r.id = m.role_id
     WHERE m.user_id = $1 ORDER BY c.legal_name`,
    [user.id],
  );
  for (const r of members.rows) {
    if (out.has(r.company_id)) continue; // an administrator keeps the broader access
    out.set(r.company_id, {
      companyId: r.company_id,
      companyName: r.company_name,
      tenantId: r.tenant_id,
      roleId: r.role_id,
      roleName: r.role_name,
      permissions: r.permissions,
      source: 'membership',
      since: r.since,
      contractorCompanyId: r.contractor_company_id,
    });
  }
  return [...out.values()];
}

/** The access of one user in one company, or null when they have none (the caller answers 404). */
export async function accessIn(db: Queryable, user: { id: string; platform_admin: boolean }, companyId: string): Promise<Access | null> {
  const company = await db.query('SELECT id AS company_id, legal_name AS company_name, tenant_id, created_at AS since FROM companies WHERE id = $1 AND archived_at IS NULL', [companyId]);
  const c = company.rows[0];
  if (!c) return null;
  if (user.platform_admin) return adminAccess(c, 'platform_admin');
  const admin = await db.query('SELECT created_at FROM tenant_admins WHERE user_id = $1 AND tenant_id = $2', [user.id, c.tenant_id]);
  if (admin.rows[0]) return adminAccess({ ...c, since: admin.rows[0].created_at }, 'tenant_admin');
  const member = await db.query(
    'SELECT r.id AS role_id, r.name AS role_name, r.permissions, m.created_at AS since, m.contractor_company_id FROM memberships m JOIN roles r ON r.id = m.role_id WHERE m.user_id = $1 AND m.company_id = $2',
    [user.id, companyId],
  );
  const m = member.rows[0];
  if (!m) return null;
  return { companyId, companyName: c.company_name, tenantId: c.tenant_id, roleId: m.role_id, roleName: m.role_name, permissions: m.permissions, source: 'membership', since: m.since, contractorCompanyId: m.contractor_company_id };
}

/** The tenant a tenant-level request acts for: the requested one when the user administers it, or their only one. */
export async function tenantFor(db: Queryable, user: { id: string; platform_admin: boolean }, requested: string | null): Promise<string | null> {
  if (requested) {
    if (user.platform_admin) {
      const t = await db.query('SELECT id FROM tenants WHERE id = $1', [requested]);
      return t.rows[0]?.id ?? null;
    }
    const t = await db.query('SELECT tenant_id FROM tenant_admins WHERE user_id = $1 AND tenant_id = $2', [user.id, requested]);
    return t.rows[0]?.tenant_id ?? null;
  }
  if (user.platform_admin) return null;
  const t = await db.query('SELECT tenant_id FROM tenant_admins WHERE user_id = $1', [user.id]);
  return t.rows.length === 1 ? t.rows[0].tenant_id : null;
}

/** Does this access need a second factor that the user has not set up in time? */
export function twoFactorMissing(user: { platform_admin: boolean; totp_enabled_at: Date | null }, access: Pick<Access, 'roleId' | 'since'> | null, now = new Date()): boolean {
  if (user.totp_enabled_at) return false;
  if (user.platform_admin) return true;
  if (access?.roleId !== HSE_MANAGER) return false;
  return now.getTime() - access.since.getTime() > TWO_FACTOR_GRACE_DAYS * 86_400_000;
}

/** Roles that exact the second factor, for the "required" flag of /me. */
export const twoFactorRequiredFor = (user: { platform_admin: boolean }, accesses: Access[]) => user.platform_admin || accesses.some((a) => a.roleId === HSE_MANAGER);
