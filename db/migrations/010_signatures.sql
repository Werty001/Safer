-- SF-017: electronic signatures (Ley 25.506 "firma electrónica"). Append-only: a signature is never changed or deleted.
-- It stores a hash of the exact data that was signed, so a later change to that data is detected.

ALTER TABLE users ADD COLUMN professional_registration text;   -- matrícula of HSE professionals, shown next to their signature

CREATE TABLE signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  subject_type text,                                   -- what was signed, e.g. ppe_issuance
  subject_id uuid,
  signer_type text NOT NULL CHECK (signer_type IN ('employee', 'user', 'external')),
  signer_employee_id uuid REFERENCES employees (id),
  signer_user_id uuid REFERENCES users (id),
  signer_name text NOT NULL,
  signer_national_id text,
  signer_professional_reg text,
  method text NOT NULL CHECK (method IN ('drawn', 'pin', 'drawn_pin', 'firma_digital')),
  image_evidence_file_id uuid REFERENCES evidence_files (id),   -- PNG of the stroke
  stroke_data jsonb,                                   -- points with timestamps
  signed_payload_sha256 bytea NOT NULL,                -- hash of the exact data being signed
  statement_es text NOT NULL,                          -- the sentence the signer saw
  device_id text,
  app_version text,
  client_signed_at timestamptz NOT NULL,
  signed_at timestamptz NOT NULL DEFAULT now(),
  geo geography(Point, 4326),
  geo_accuracy_m real,
  ip text,
  provider_ref text,                                   -- for a firma digital provider later
  CHECK (signer_type <> 'employee' OR signer_employee_id IS NOT NULL),
  CHECK (signer_type <> 'user' OR signer_user_id IS NOT NULL)
);
CREATE INDEX signatures_subject_idx ON signatures (company_id, subject_type, subject_id);
CREATE TRIGGER signatures_no_change BEFORE UPDATE OR DELETE ON signatures FOR EACH ROW EXECUTE FUNCTION forbid_change();
ALTER TABLE signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON signatures USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
GRANT SELECT, INSERT ON signatures TO safer_app;
