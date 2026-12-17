-- SF-008: employees (own and contractor workers), their risk-profile assignments and workplaces.
-- Assignments are history: never deleted, ending one sets assigned_to / "to". Soft delete only (archived_at).

CREATE TABLE employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  contractor_company_id uuid REFERENCES contractor_companies (id),
  first_name text NOT NULL,
  last_name text NOT NULL,
  national_id text,
  cuil text NOT NULL CHECK (cuil ~ '^[0-9]{11}$'),
  employee_number text,
  birth_date date,
  hire_date date,
  job_title text,
  email text,
  phone text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'leave', 'terminated')),
  termination_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CHECK (status = 'terminated' OR termination_date IS NULL),
  UNIQUE (company_id, cuil)
);
CREATE INDEX employees_company_idx ON employees (company_id);
CREATE INDEX employees_contractor_idx ON employees (contractor_company_id) WHERE contractor_company_id IS NOT NULL;

-- risk_profile_id gets its foreign key when risk profiles exist (SF-011).
CREATE TABLE employee_risk_profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  company_id uuid NOT NULL REFERENCES companies (id),
  employee_id uuid NOT NULL REFERENCES employees (id),
  risk_profile_id uuid NOT NULL,
  assigned_from date NOT NULL,
  assigned_to date,
  assigned_by uuid REFERENCES users (id),
  PRIMARY KEY (employee_id, risk_profile_id, assigned_from),
  CHECK (assigned_to IS NULL OR assigned_to >= assigned_from)
);
CREATE INDEX employee_risk_profiles_company_idx ON employee_risk_profiles (company_id);

CREATE TABLE employee_workplaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  employee_id uuid NOT NULL REFERENCES employees (id),
  site_id uuid REFERENCES sites (id),
  field_work_id uuid REFERENCES field_works (id),
  "from" date NOT NULL,
  "to" date,
  CHECK ((site_id IS NULL) <> (field_work_id IS NULL)),
  CHECK ("to" IS NULL OR "to" >= "from")
);
CREATE INDEX employee_workplaces_company_idx ON employee_workplaces (company_id);
CREATE INDEX employee_workplaces_employee_idx ON employee_workplaces (employee_id);

ALTER TABLE memberships ADD CONSTRAINT memberships_employee_fk FOREIGN KEY (employee_id) REFERENCES employees (id);

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_risk_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee_workplaces ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON employees USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
CREATE POLICY company_scope ON employee_risk_profiles USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
CREATE POLICY company_scope ON employee_workplaces USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
GRANT SELECT, INSERT, UPDATE ON employees, employee_risk_profiles, employee_workplaces TO safer_app;  -- no DELETE
