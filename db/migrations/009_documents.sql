-- SF-016: issued documents (PDFs rendered from live records). The PDF is stored as evidence (write-once); this table
-- links it to a subject, a version and a public verification code. Rows are never deleted. Only a void changes a row.

CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),
  kind text NOT NULL,                                 -- res_299, training_certificate, ...
  subject_type text NOT NULL,
  subject_id uuid NOT NULL,
  version int NOT NULL CHECK (version >= 1),
  title text NOT NULL,
  public_subject text NOT NULL,                       -- what the public page may show, already masked
  sha256 bytea NOT NULL,                              -- of the PDF file
  evidence_file_id uuid NOT NULL REFERENCES evidence_files (id),
  verification_code text NOT NULL UNIQUE CHECK (verification_code ~ '^[2-9A-HJKMNP-Z]{10}$'),
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by uuid REFERENCES users (id),
  supersedes_id uuid REFERENCES documents (id),
  voided_at timestamptz,
  voided_by uuid REFERENCES users (id),
  void_reason text,
  UNIQUE (company_id, kind, subject_type, subject_id, version)
);
CREATE INDEX documents_subject_idx ON documents (company_id, kind, subject_type, subject_id);

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON documents USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
GRANT SELECT, INSERT ON documents TO safer_app;
GRANT UPDATE (voided_at, voided_by, void_reason) ON documents TO safer_app;   -- the only change a document ever gets
