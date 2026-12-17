-- SF-005: contractor companies. The host company keeps them; contractors manage their own people (SF-008).
-- Soft delete only (archived_at).

CREATE TABLE contractor_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies (id),   -- the host
  legal_name text NOT NULL,
  tax_id text NOT NULL,
  contact_email text,
  art_insurer text,
  art_policy_number text,
  art_policy_valid_until date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (company_id, tax_id)
);
CREATE INDEX contractor_companies_company_idx ON contractor_companies (company_id);

ALTER TABLE field_works ADD CONSTRAINT field_works_contractor_fk FOREIGN KEY (contractor_company_id) REFERENCES contractor_companies (id);
ALTER TABLE memberships ADD CONSTRAINT memberships_contractor_fk FOREIGN KEY (contractor_company_id) REFERENCES contractor_companies (id);
CREATE INDEX memberships_contractor_idx ON memberships (contractor_company_id) WHERE contractor_company_id IS NOT NULL;

ALTER TABLE contractor_companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON contractor_companies USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
GRANT SELECT, INSERT, UPDATE ON contractor_companies TO safer_app;  -- no DELETE: archive only
