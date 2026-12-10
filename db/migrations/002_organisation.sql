-- SF-002: multi-company data model. Soft delete only (archived_at): HSE records must stay provable.

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('company', 'consultancy')),
  name text NOT NULL,
  tax_id text,
  country char(2) NOT NULL DEFAULT 'AR',
  locale text NOT NULL DEFAULT 'es-AR',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  legal_name text NOT NULL,
  tax_id text NOT NULL,
  industry_code text,             -- FK to industries arrives with SF-009
  country char(2) NOT NULL DEFAULT 'AR',
  risk_method_id uuid,            -- FK arrives with SF-010
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (tenant_id, tax_id)
);
CREATE INDEX companies_tenant_idx ON companies (tenant_id);

-- A tenant of kind 'company' has exactly one company.
CREATE OR REPLACE FUNCTION enforce_single_company_tenant() RETURNS trigger AS $$
BEGIN
  IF (SELECT kind FROM tenants WHERE id = NEW.tenant_id) = 'company'
     AND EXISTS (SELECT 1 FROM companies WHERE tenant_id = NEW.tenant_id AND id <> NEW.id) THEN
    RAISE EXCEPTION 'a tenant of kind company has exactly one company' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER companies_single_company_tenant BEFORE INSERT OR UPDATE OF tenant_id ON companies
  FOR EACH ROW EXECUTE FUNCTION enforce_single_company_tenant();

CREATE TABLE sites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  name text NOT NULL,
  code text,
  address text,
  location geography(Point, 4326),
  boundary geography(Polygon, 4326),
  kind text NOT NULL DEFAULT 'fixed' CHECK (kind IN ('fixed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX sites_company_idx ON sites (company_id);
CREATE INDEX sites_location_idx ON sites USING gist (location);

CREATE TABLE areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Denormalised from the site so row-level security can filter without a join.
  company_id uuid NOT NULL REFERENCES companies (id),
  site_id uuid NOT NULL REFERENCES sites (id),
  parent_area_id uuid REFERENCES areas (id),
  name text NOT NULL,
  code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX areas_site_idx ON areas (site_id);
CREATE INDEX areas_company_idx ON areas (company_id);

CREATE TABLE field_works (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  site_id uuid REFERENCES sites (id),
  name text NOT NULL,
  code text,
  description text,
  work_type text,
  address text,
  location geography(Point, 4326),
  boundary geography(Polygon, 4326),
  start_date date NOT NULL,
  planned_end_date date NOT NULL,
  actual_end_date date,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'suspended', 'closed')),
  contractor_company_id uuid,     -- FK arrives with SF-005
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (planned_end_date >= start_date),
  CHECK (actual_end_date IS NULL OR status = 'closed')
);
CREATE INDEX field_works_company_idx ON field_works (company_id);
CREATE INDEX field_works_location_idx ON field_works USING gist (location);

-- Row-level security. The API runs every request in a transaction that does SET LOCAL ROLE safer_app and sets
-- app.tenant_id and app.company_id. A row is visible when it belongs to the current company, or to a company of the
-- current tenant (consultancy users switch between their companies). With no setting, nothing is visible.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'safer_app') THEN
    CREATE ROLE safer_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION app_company_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.company_id', true), '')::uuid $$;
CREATE OR REPLACE FUNCTION app_tenant_id() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

-- SECURITY DEFINER so the policy does not recurse into the companies policy.
CREATE OR REPLACE FUNCTION company_in_current_tenant(cid uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
  $$ SELECT EXISTS (SELECT 1 FROM companies c WHERE c.id = cid AND c.tenant_id = app_tenant_id()) $$;

ALTER TABLE companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_works ENABLE ROW LEVEL SECURITY;

CREATE POLICY companies_isolation ON companies
  USING (id = app_company_id() OR tenant_id = app_tenant_id())
  WITH CHECK (id = app_company_id() OR tenant_id = app_tenant_id());
CREATE POLICY sites_isolation ON sites
  USING (company_id = app_company_id() OR company_in_current_tenant(company_id))
  WITH CHECK (company_id = app_company_id() OR company_in_current_tenant(company_id));
CREATE POLICY areas_isolation ON areas
  USING (company_id = app_company_id() OR company_in_current_tenant(company_id))
  WITH CHECK (company_id = app_company_id() OR company_in_current_tenant(company_id));
CREATE POLICY field_works_isolation ON field_works
  USING (company_id = app_company_id() OR company_in_current_tenant(company_id))
  WITH CHECK (company_id = app_company_id() OR company_in_current_tenant(company_id));

GRANT USAGE ON SCHEMA public TO safer_app;
GRANT SELECT, INSERT, UPDATE ON companies, sites, areas, field_works TO safer_app;  -- no DELETE: archive only
GRANT SELECT ON tenants TO safer_app;
GRANT EXECUTE ON FUNCTION app_company_id(), app_tenant_id(), company_in_current_tenant(uuid) TO safer_app;
