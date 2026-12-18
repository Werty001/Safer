-- SF-009: hazard library, industry packs and company copies; risk profiles (SF-011 extends them).
-- Global rows (company_id IS NULL) are written by the platform with the owner connection. Companies read them and own their copies.

CREATE TABLE industries (
  code text PRIMARY KEY,
  name_es text NOT NULL,
  draft boolean NOT NULL DEFAULT true   -- true until the product owner approves the pack
);

CREATE TABLE hazard_categories (
  code text PRIMARY KEY,
  name_es text NOT NULL
);
INSERT INTO hazard_categories (code, name_es) VALUES
  ('physical', 'Físico'), ('chemical', 'Químico'), ('biological', 'Biológico'), ('ergonomic', 'Ergonómico'),
  ('psychosocial', 'Psicosocial'), ('mechanical', 'Mecánico'), ('electrical', 'Eléctrico'),
  ('fire_explosion', 'Incendio y explosión'), ('traffic', 'Tránsito'), ('environmental', 'Ambiental');

CREATE TABLE hazards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies (id),            -- null = global library
  source_hazard_id uuid REFERENCES hazards (id),        -- the library hazard a company copy came from
  category_code text NOT NULL REFERENCES hazard_categories (code),
  code text NOT NULL,
  name_es text NOT NULL,
  description_es text NOT NULL DEFAULT '',
  typical_consequences_es text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),        -- bumped when the hazard or one of its controls changes
  synced_at timestamptz,                                -- copies: the library updated_at they last took
  archived_at timestamptz
);
CREATE UNIQUE INDEX hazards_global_code ON hazards (code) WHERE company_id IS NULL;
CREATE UNIQUE INDEX hazards_company_code ON hazards (company_id, code) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX hazards_company_source ON hazards (company_id, source_hazard_id) WHERE company_id IS NOT NULL AND source_hazard_id IS NOT NULL;

CREATE TABLE control_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid REFERENCES companies (id),
  hazard_id uuid NOT NULL REFERENCES hazards (id),
  source_control_id uuid REFERENCES control_templates (id),
  hierarchy text NOT NULL CHECK (hierarchy IN ('elimination', 'substitution', 'engineering', 'administrative', 'ppe')),
  description_es text NOT NULL,
  ppe_item_type_code text,   -- SF-014
  course_code text           -- SF-013
);
CREATE INDEX control_templates_hazard_idx ON control_templates (hazard_id);
CREATE UNIQUE INDEX control_templates_company_source ON control_templates (company_id, source_control_id) WHERE company_id IS NOT NULL AND source_control_id IS NOT NULL;

CREATE TABLE industry_pack_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  industry_code text NOT NULL REFERENCES industries (code),
  code text NOT NULL,
  name_es text NOT NULL,
  description_es text NOT NULL DEFAULT '',
  UNIQUE (industry_code, code)
);

CREATE TABLE industry_pack_role_hazards (
  pack_role_id uuid NOT NULL REFERENCES industry_pack_roles (id),
  hazard_id uuid NOT NULL REFERENCES hazards (id),
  default_probability int CHECK (default_probability BETWEEN 1 AND 5),
  default_severity int CHECK (default_severity BETWEEN 1 AND 5),
  PRIMARY KEY (pack_role_id, hazard_id)
);

-- Risk profiles (roles): created by applying a pack or by hand. SF-011 adds assessments and controls on top.
CREATE TABLE risk_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  code text NOT NULL,
  name_es text NOT NULL,
  description_es text NOT NULL DEFAULT '',
  source_pack_role_id uuid REFERENCES industry_pack_roles (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (company_id, code)
);
CREATE UNIQUE INDEX risk_profiles_company_source ON risk_profiles (company_id, source_pack_role_id) WHERE source_pack_role_id IS NOT NULL;

CREATE TABLE risk_profile_hazards (
  risk_profile_id uuid NOT NULL REFERENCES risk_profiles (id),
  hazard_id uuid NOT NULL REFERENCES hazards (id),
  company_id uuid NOT NULL REFERENCES companies (id),
  default_probability int CHECK (default_probability BETWEEN 1 AND 5),
  default_severity int CHECK (default_severity BETWEEN 1 AND 5),
  PRIMARY KEY (risk_profile_id, hazard_id)
);

-- Library tables are global and read-only for companies.
GRANT SELECT ON industries, hazard_categories, industry_pack_roles, industry_pack_role_hazards TO safer_app;

ALTER TABLE hazards ENABLE ROW LEVEL SECURITY;
CREATE POLICY hazards_read ON hazards FOR SELECT USING (company_id IS NULL OR company_id = app_company_id());
CREATE POLICY hazards_insert ON hazards FOR INSERT WITH CHECK (company_id = app_company_id());
CREATE POLICY hazards_update ON hazards FOR UPDATE USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
ALTER TABLE control_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY controls_read ON control_templates FOR SELECT USING (company_id IS NULL OR company_id = app_company_id());
CREATE POLICY controls_insert ON control_templates FOR INSERT WITH CHECK (company_id = app_company_id());
CREATE POLICY controls_update ON control_templates FOR UPDATE USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
ALTER TABLE risk_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON risk_profiles USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
ALTER TABLE risk_profile_hazards ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON risk_profile_hazards USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

GRANT SELECT, INSERT, UPDATE ON hazards, control_templates, risk_profiles TO safer_app;   -- no DELETE: archive only
GRANT SELECT, INSERT, UPDATE ON risk_profile_hazards TO safer_app;
