import { api, sessionStore } from './api';

export type Membership = {
  company_id: string;
  company_name: string;
  tenant_id: string;
  role_id: string;
  role_name: string;
  source: 'membership' | 'tenant_admin' | 'platform_admin';
  permissions: string[];
};
export type Me = {
  user: { id: string; email: string; display_name: string; locale: string; platform_admin: boolean; professional_registration: string | null };
  two_factor: { enabled: boolean; required: boolean };
  memberships: Membership[];
  /** Accounts the person administers, also when they have no company yet. */
  tenants: { id: string; kind: 'company' | 'consultancy'; name: string }[];
};
export type SessionResponse = Me & { csrf: string; expires_in: number };

export type Role = { id: string; name: string; permissions: string[]; is_system: boolean };
export type PermissionInfo = { key: string; module: string; label: string; description: string };
export type CompanyUser = {
  user_id: string;
  email: string;
  display_name: string;
  status: 'invited' | 'active' | 'disabled';
  role_id: string;
  role_name: string;
  two_factor: boolean;
  last_login_at: string | null;
  created_at: string;
};

export const authApi = {
  login: async (body: { email: string; password: string; totp_code?: string; recovery_code?: string }) => {
    const res = await api<SessionResponse>('/v1/auth/login', { method: 'POST', body: { ...body, client: 'browser' }, retry: false });
    sessionStore.csrf = res.csrf;
    sessionStore.userId = res.user.id;
    return res;
  },
  /** Trades the refresh cookie for a new session. Null when nobody is signed in. */
  restore: async (): Promise<SessionResponse | null> => {
    try {
      const res = await api<SessionResponse>('/v1/auth/refresh', { method: 'POST', body: {}, retry: false });
      sessionStore.csrf = res.csrf;
      sessionStore.userId = res.user.id;
      return res;
    } catch {
      return null;
    }
  },
  logout: async () => {
    await api<void>('/v1/auth/logout', { method: 'POST', body: {}, retry: false }).catch(() => undefined);
    sessionStore.csrf = '';
    sessionStore.companyId = '';
    sessionStore.userId = '';
  },
  me: () => api<Me>('/v1/me'),
  forgotPassword: (email: string) => api<void>('/v1/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token: string, password: string) => api<void>('/v1/auth/reset-password', { method: 'POST', body: { token, password } }),
  twoFactorSetup: () => api<{ secret: string; otpauth_uri: string }>('/v1/auth/2fa/setup', { method: 'POST', body: {} }),
  twoFactorEnable: (code: string) => api<{ recovery_codes: string[] }>('/v1/auth/2fa/enable', { method: 'POST', body: { code } }),
  twoFactorDisable: (password: string, code: string) => api<void>('/v1/auth/2fa/disable', { method: 'POST', body: { password, code } }),
};

export const usersApi = {
  list: (companyId: string) => api<CompanyUser[]>(`/v1/companies/${companyId}/users`),
  invite: (companyId: string, body: { email: string; display_name: string; role_id: string }) => api<{ user_id: string; invited: boolean }>(`/v1/companies/${companyId}/users`, { method: 'POST', body }),
  changeRole: (userId: string, companyId: string, roleId: string) => api<unknown>(`/v1/memberships/${userId}/${companyId}`, { method: 'PATCH', body: { role_id: roleId } }),
  roles: () => api<Role[]>('/v1/roles'),
  permissions: () => api<PermissionInfo[]>('/v1/permissions'),
  createRole: (body: { name: string; permissions: string[] }) => api<Role>('/v1/roles', { method: 'POST', body }),
  updateRole: (id: string, body: { name?: string; permissions?: string[] }) => api<Role>(`/v1/roles/${id}`, { method: 'PATCH', body }),
  deleteRole: (id: string) => api<void>(`/v1/roles/${id}`, { method: 'DELETE' }),
};

export type Account = {
  id: string;
  kind: 'company' | 'consultancy';
  name: string;
  country: string;
  status: 'active' | 'suspended';
  created_at: string;
  companies: number;
  admins: { user_id: string; email: string; display_name: string; status: string }[];
};
export type NewAccount = {
  kind: 'company' | 'consultancy';
  name: string;
  admin_email: string;
  admin_name: string;
  company?: { legal_name: string; tax_id: string };
};
export const accountsApi = {
  list: () => api<Account[]>('/v1/accounts'),
  create: (body: NewAccount) => api<{ id: string; admin: { email: string; invited: boolean } }>('/v1/accounts', { method: 'POST', body }),
};
