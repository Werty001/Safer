-- SF-011: risk assessments per place / profile / field work, and their controls.
-- Scores are computed by the API from the method version the assessment used; they never change afterwards.
-- An approved assessment is never edited: a new version replaces it and the old one is marked superseded.

CREATE TABLE risk_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  scope_type text NOT NULL CHECK (scope_type IN ('risk_profile', 'site', 'area', 'field_work')),
  scope_id uuid NOT NULL,                      -- checked by the API against the scope table
  hazard_id uuid NOT NULL REFERENCES hazards (id),
  activity_es text NOT NULL DEFAULT '',
  risk_method_id uuid NOT NULL REFERENCES risk_methods (id),
  risk_method_version int NOT NULL,
  factors jsonb NOT NULL,
  score numeric NOT NULL,
  level_key text NOT NULL,
  residual_factors jsonb,
  residual_score numeric,
  residual_level_key text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'superseded')),
  version int NOT NULL DEFAULT 1,
  supersedes_id uuid REFERENCES risk_assessments (id),
  approved_by uuid REFERENCES users (id),
  approved_at timestamptz,
  review_due date,
  created_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((residual_factors IS NULL) = (residual_score IS NULL) AND (residual_score IS NULL) = (residual_level_key IS NULL)),
  CHECK (status <> 'approved' OR approved_at IS NOT NULL)
);
CREATE INDEX risk_assessments_company_idx ON risk_assessments (company_id);
CREATE INDEX risk_assessments_scope_idx ON risk_assessments (company_id, scope_type, scope_id) WHERE status <> 'superseded';
CREATE INDEX risk_assessments_hazard_idx ON risk_assessments (hazard_id);

CREATE TABLE controls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  risk_assessment_id uuid NOT NULL REFERENCES risk_assessments (id),
  hierarchy text NOT NULL CHECK (hierarchy IN ('elimination', 'substitution', 'engineering', 'administrative', 'ppe')),
  description_es text NOT NULL,
  ppe_item_type_id uuid,                       -- foreign key arrives with SF-014
  course_id uuid,                              -- foreign key arrives with SF-013
  requires_permit_type text,                   -- phase 2
  verification_es text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'in_place')),
  owner_user_id uuid REFERENCES users (id),
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX controls_assessment_idx ON controls (risk_assessment_id);
CREATE INDEX controls_company_idx ON controls (company_id);

-- Risk profiles exist now: employees can point at them.
ALTER TABLE employee_risk_profiles ADD CONSTRAINT employee_risk_profiles_profile_fk FOREIGN KEY (risk_profile_id) REFERENCES risk_profiles (id);

ALTER TABLE risk_assessments ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON risk_assessments USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
ALTER TABLE controls ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON controls USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

GRANT SELECT, INSERT, UPDATE ON risk_assessments, controls TO safer_app;   -- no DELETE: a draft is replaced by a new version, an approved one is superseded
