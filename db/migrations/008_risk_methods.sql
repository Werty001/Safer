-- SF-010: configurable risk assessment methods. Built-in methods have company_id NULL and are loaded by the API at start.
-- Every edit adds a version; assessments (SF-011) keep the method id and version they used, so old scores never change.

CREATE TABLE risk_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies (id),   -- null = built-in
  code text NOT NULL,
  name_es text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE UNIQUE INDEX risk_methods_builtin_code ON risk_methods (code) WHERE company_id IS NULL;
CREATE UNIQUE INDEX risk_methods_company_code ON risk_methods (company_id, code) WHERE company_id IS NOT NULL;

CREATE TABLE risk_method_versions (
  method_id uuid NOT NULL REFERENCES risk_methods (id),
  version int NOT NULL,
  company_id uuid REFERENCES companies (id),
  definition jsonb NOT NULL,                   -- { factors, formula, levels }, validated by the API
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (method_id, version)
);

ALTER TABLE companies ADD CONSTRAINT companies_risk_method_fk FOREIGN KEY (risk_method_id) REFERENCES risk_methods (id);   -- null = the built-in 5x5 matrix

GRANT SELECT ON risk_methods, risk_method_versions TO safer_app;
ALTER TABLE risk_methods ENABLE ROW LEVEL SECURITY;
CREATE POLICY methods_read ON risk_methods FOR SELECT USING (company_id IS NULL OR company_id = app_company_id());
CREATE POLICY methods_insert ON risk_methods FOR INSERT WITH CHECK (company_id = app_company_id());
CREATE POLICY methods_update ON risk_methods FOR UPDATE USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
ALTER TABLE risk_method_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY versions_read ON risk_method_versions FOR SELECT USING (company_id IS NULL OR company_id = app_company_id());
CREATE POLICY versions_insert ON risk_method_versions FOR INSERT WITH CHECK (company_id = app_company_id());
GRANT INSERT, UPDATE ON risk_methods TO safer_app;   -- no DELETE: archive only
GRANT INSERT ON risk_method_versions TO safer_app;   -- versions are never changed
