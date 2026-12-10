-- SF-003: identity. Users are global (one login can belong to several companies); a membership gives a user a role in a
-- company; a tenant admin reaches every company of a tenant (consultancies). These tables are NOT row-level secured and
-- safer_app has no grant on them: only the auth layer (owner connection) reads them, always filtering by company or user.
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email citext NOT NULL UNIQUE,
  password_hash text,
  display_name text NOT NULL,
  national_id text,
  phone text,
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'disabled')),
  locale text NOT NULL DEFAULT 'es-AR',
  platform_admin boolean NOT NULL DEFAULT false,
  totp_secret_enc text,
  totp_enabled_at timestamptz,
  totp_last_step bigint,
  recovery_codes_hash text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  password_changed_at timestamptz,
  CONSTRAINT users_email_lower CHECK (email::text = lower(email::text))
);

CREATE TABLE roles (
  id text PRIMARY KEY,
  tenant_id uuid REFERENCES tenants(id),
  name text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}',
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT roles_system_has_no_tenant CHECK (is_system = (tenant_id IS NULL))
);
CREATE INDEX roles_tenant_idx ON roles (tenant_id);

CREATE TABLE memberships (
  user_id uuid NOT NULL REFERENCES users(id),
  company_id uuid NOT NULL REFERENCES companies(id),
  role_id text NOT NULL REFERENCES roles(id),
  employee_id uuid,
  contractor_company_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
CREATE INDEX memberships_company_idx ON memberships (company_id);

CREATE TABLE tenant_admins (
  user_id uuid NOT NULL REFERENCES users(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tenant_id)
);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  family_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('browser', 'app')),
  csrf text,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);

-- One-time links: invitation (72 h) and password reset (1 h). Only the hash of the token is stored.
CREATE TABLE auth_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('invite', 'reset')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_links_user_idx ON auth_links (user_id);

-- Role changes and invitations; SF-004 folds this into the tamper-proof audit log.
CREATE TABLE identity_events (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_user_id uuid REFERENCES users(id),
  company_id uuid REFERENCES companies(id),
  action text NOT NULL,
  subject_user_id uuid REFERENCES users(id),
  before jsonb,
  after jsonb
);

INSERT INTO roles (id, tenant_id, name, permissions, is_system) VALUES
  ('platform_admin', NULL, 'Administrador de plataforma', ARRAY['org.view', 'org.manage', 'users.view', 'users.manage', 'roles.manage', 'risks.view', 'risks.manage', 'employees.view', 'employees.manage', 'training.view', 'training.manage', 'training.deliver', 'ppe.view', 'ppe.manage', 'ppe.issue', 'tools.view', 'tools.manage', 'audits.view', 'audits.run', 'audits.manage', 'actions.view', 'actions.manage', 'documents.view', 'documents.issue', 'legal.view', 'legal.manage', 'dashboards.view', 'audit_log.view', 'contractors.view', 'contractors.manage', 'self.view', 'self.sign']::text[], true),
  ('hse_manager', NULL, 'Responsable HSE', ARRAY['org.view', 'org.manage', 'users.view', 'users.manage', 'roles.manage', 'risks.view', 'risks.manage', 'employees.view', 'employees.manage', 'training.view', 'training.manage', 'training.deliver', 'ppe.view', 'ppe.manage', 'ppe.issue', 'tools.view', 'tools.manage', 'audits.view', 'audits.run', 'audits.manage', 'actions.view', 'actions.manage', 'documents.view', 'documents.issue', 'legal.view', 'legal.manage', 'dashboards.view', 'audit_log.view', 'contractors.view', 'contractors.manage', 'self.view', 'self.sign']::text[], true),
  ('auditor', NULL, 'Auditor', ARRAY['org.view', 'risks.view', 'employees.view', 'ppe.view', 'tools.view', 'training.view', 'documents.view', 'legal.view', 'dashboards.view', 'audits.view', 'audits.run', 'actions.view', 'self.view', 'self.sign']::text[], true),
  ('supervisor', NULL, 'Supervisor', ARRAY['org.view', 'risks.view', 'employees.view', 'training.view', 'training.deliver', 'ppe.view', 'ppe.issue', 'tools.view', 'audits.view', 'actions.view', 'actions.manage', 'documents.view', 'self.view', 'self.sign']::text[], true),
  ('worker', NULL, 'Trabajador', ARRAY['self.view', 'self.sign']::text[], true),
  ('contractor_admin', NULL, 'Administrador contratista', ARRAY['contractors.view', 'employees.view', 'employees.manage', 'self.view', 'self.sign']::text[], true),
  ('viewer', NULL, 'Consulta', ARRAY['org.view', 'users.view', 'risks.view', 'employees.view', 'training.view', 'ppe.view', 'tools.view', 'audits.view', 'actions.view', 'documents.view', 'legal.view', 'dashboards.view', 'contractors.view', 'self.view']::text[], true);
