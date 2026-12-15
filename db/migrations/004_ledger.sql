-- SF-004: tamper-proof records. A per-company hash chain of append-only record events, write-once evidence files and
-- an append-only audit log for admin actions that are not provable records.
--
-- Nothing here can be updated or deleted: triggers refuse it for every role, including the owner and superusers
-- (they can still disable a trigger, which is why `verifyChain` exists: it detects a changed or removed row).

CREATE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'restrict_violation';
END
$$;

-- ---- the ledger -------------------------------------------------------------------------------------------
CREATE TABLE record_events (
  id bigint PRIMARY KEY,
  company_id uuid NOT NULL REFERENCES companies(id),
  entity text NOT NULL,
  entity_id uuid NOT NULL,
  version int NOT NULL CHECK (version >= 1),
  action text NOT NULL CHECK (action IN ('create', 'update', 'void', 'sign')),
  payload jsonb NOT NULL,
  reason text,
  actor_user_id uuid,
  actor_type text NOT NULL CHECK (actor_type IN ('user', 'system', 'integration')),
  device_id text,
  client_created_at timestamptz,
  server_received_at timestamptz NOT NULL,
  geo geography(Point, 4326),
  geo_accuracy_m real,
  prev_hash bytea,
  hash bytea NOT NULL,
  UNIQUE (entity, entity_id, version),
  CONSTRAINT record_events_reason_required CHECK (action NOT IN ('update', 'void') OR (reason IS NOT NULL AND length(btrim(reason)) > 0))
);
CREATE INDEX record_events_company_idx ON record_events (company_id, id);
CREATE INDEX record_events_entity_idx ON record_events (entity, entity_id, version);
CREATE SEQUENCE record_events_id_seq OWNED BY record_events.id;

CREATE TRIGGER record_events_no_change BEFORE UPDATE OR DELETE ON record_events FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER record_events_no_truncate BEFORE TRUNCATE ON record_events FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

-- One row per company: the end of its chain. Appends lock this row, so a chain never forks.
CREATE TABLE ledger_heads (
  company_id uuid PRIMARY KEY REFERENCES companies(id),
  last_id bigint NOT NULL,
  last_hash bytea NOT NULL
);

-- ---- evidence files ---------------------------------------------------------------------------------------
-- The file itself lives in object storage under `storage_key` and is never overwritten. A ledger payload references
-- `id` and `sha256`, so a later swap of the file is detectable.
CREATE TABLE evidence_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  sha256 bytea NOT NULL,
  content_type text NOT NULL,
  bytes int NOT NULL CHECK (bytes > 0),
  storage_key text NOT NULL UNIQUE,
  uploaded_by uuid,
  captured_at timestamptz,
  geo geography(Point, 4326),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, sha256)
);
CREATE TRIGGER evidence_files_no_change BEFORE UPDATE OR DELETE ON evidence_files FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- ---- audit log --------------------------------------------------------------------------------------------
-- Admin actions that are not provable records (settings, roles, organisation). Redacted before it is stored.
CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  company_id uuid REFERENCES companies(id),
  actor_type text NOT NULL CHECK (actor_type IN ('user', 'system')),
  actor_id text,
  action text NOT NULL,
  entity text,
  entity_id text,
  before jsonb,
  after jsonb,
  detail jsonb,
  request_id text
);
CREATE INDEX audit_events_company_idx ON audit_events (company_id, id DESC);
CREATE TRIGGER audit_events_no_change BEFORE UPDATE OR DELETE ON audit_events FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events FOR EACH STATEMENT EXECUTE FUNCTION forbid_change();

-- ---- row-level security and grants ------------------------------------------------------------------------
ALTER TABLE record_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY company_scope ON record_events USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
CREATE POLICY company_scope ON ledger_heads USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());
CREATE POLICY company_scope ON evidence_files USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id());

-- The application role can add and read, never change or remove.
GRANT SELECT, INSERT ON record_events, evidence_files TO safer_app;
GRANT SELECT, INSERT, UPDATE ON ledger_heads TO safer_app;
GRANT USAGE ON SEQUENCE record_events_id_seq TO safer_app;
-- audit_events is written and read by the auth layer (owner connection) only.
