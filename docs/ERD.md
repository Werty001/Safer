# Entity relationship diagram

Each ticket that adds tables updates this file in the same PR.

```mermaid
erDiagram
    schema_migrations {
        text version PK
        timestamptz applied_at
    }
    tenants ||--o{ companies : "has (company tenant: exactly one)"
    companies ||--o{ sites : has
    companies ||--o{ field_works : has
    companies ||--o{ areas : "scopes (denormalised)"
    sites ||--o{ areas : has
    areas ||--o{ areas : "parent_area_id"
    sites ||--o{ field_works : "base (optional)"

    tenants {
        uuid id PK
        text kind "company | consultancy"
        text name
        text tax_id "CUIT"
        char country
        text locale
        text status "active | suspended"
    }
    companies {
        uuid id PK
        uuid tenant_id FK
        text legal_name
        text tax_id "unique per tenant"
        text industry_code "FK in SF-009"
        uuid risk_method_id "FK in SF-010"
        timestamptz archived_at
    }
    sites {
        uuid id PK
        uuid company_id FK
        text name
        geography location "Point 4326"
        geography boundary "Polygon 4326"
        timestamptz archived_at
    }
    areas {
        uuid id PK
        uuid company_id FK
        uuid site_id FK
        uuid parent_area_id FK
        text name
        timestamptz archived_at
    }
    field_works {
        uuid id PK
        uuid company_id FK
        uuid site_id FK
        text name
        geography location
        geography boundary
        date start_date
        date planned_end_date
        date actual_end_date "only when closed"
        text status "planned | active | suspended | closed"
        uuid contractor_company_id "FK in SF-005"
        timestamptz archived_at
    }

    users {
        uuid id PK
        citext email UK "lower case"
        text password_hash "null until the invitation is accepted"
        text display_name
        text status "invited | active | disabled"
        boolean platform_admin
        text totp_secret_enc "AES-256-GCM"
        timestamptz totp_enabled_at
        text[] recovery_codes_hash
        timestamptz password_changed_at "ends older sessions"
    }
    roles {
        text id PK "slug; r_xxxx for custom roles"
        uuid tenant_id FK "null = system role"
        text name
        text[] permissions
        boolean is_system
    }
    memberships {
        uuid user_id PK
        uuid company_id PK
        text role_id FK
        uuid employee_id "FK in SF-008"
        uuid contractor_company_id "FK in SF-005"
    }
    tenant_admins {
        uuid user_id PK
        uuid tenant_id PK
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id
        text token_hash UK "sha256"
        text kind "browser | app"
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
    }
    auth_links {
        uuid id PK
        uuid user_id FK
        text kind "invite | reset"
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    identity_events {
        bigint id PK
        uuid actor_user_id FK
        uuid company_id FK
        text action
        uuid subject_user_id FK
        jsonb before
        jsonb after
    }
    users ||--o{ memberships : "has roles"
    companies ||--o{ memberships : "has people"
    roles ||--o{ memberships : "grants"
    tenants ||--o{ roles : "custom roles"
    tenants ||--o{ tenant_admins : "administered by"
    users ||--o{ tenant_admins : ""
    users ||--o{ refresh_tokens : "sessions"
    users ||--o{ auth_links : "invite / reset"
```

`schema_migrations` is created by `db/migrate.mjs`. Row-level security (`app.tenant_id`, `app.company_id`, role `safer_app`) applies to `companies`, `sites`, `areas` and `field_works`: see [ADR 0002](adr/0002-tenancy.md).

The identity tables (`users`, `roles`, `memberships`, `tenant_admins`, `refresh_tokens`, `auth_links`, `identity_events`) have no row-level security and `safer_app` has no grant on them: only the auth layer reads them, always filtering by user or company. See [ADR 0003](adr/0003-authentication.md).

## Provable records (SF-004)

```mermaid
erDiagram
    companies ||--o{ record_events : "chain per company"
    companies ||--|| ledger_heads : "last event"
    companies ||--o{ evidence_files : "write-once files"
    companies ||--o{ audit_events : "who changed what"
    record_events {
        bigint id PK
        uuid company_id FK
        text entity
        uuid entity_id
        int version
        text action "create update void sign"
        jsonb payload
        text reason "required for update and void"
        bytea prev_hash
        bytea hash
    }
    ledger_heads {
        uuid company_id PK
        bigint last_id
        bytea last_hash
    }
    evidence_files {
        uuid id PK
        uuid company_id FK
        bytea sha256 "unique per company"
        text storage_key
    }
    audit_events {
        bigint id PK
        uuid company_id
        text actor_type
        text action
        jsonb before
        jsonb after
    }
```

`record_events`, `evidence_files` and `audit_events` refuse UPDATE, DELETE and TRUNCATE through triggers, for every role. `record_events`, `ledger_heads` and `evidence_files` are under row-level security; `audit_events` is only read and written through the owner connection. See [ADR 0004](adr/0004-provable-records.md).

## Contractors (SF-005)

```mermaid
erDiagram
    companies ||--o{ contractor_companies : "hosts"
    contractor_companies ||--o{ field_works : "executes"
    contractor_companies ||--o{ memberships : "contractor_admin people"
    contractor_companies {
        uuid id PK
        uuid company_id FK "the host"
        text legal_name
        text tax_id "unique per host"
        text art_insurer
        text art_policy_number
        date art_policy_valid_until
        text status "pending approved blocked"
        timestamptz archived_at
    }
```

`contractor_companies` is under row-level security (company scope). Approving and blocking are ledger events of the entity `contractor`. `employees.contractor_company_id` arrives with SF-008.

## Risk methods (SF-010)

```mermaid
erDiagram
    risk_methods ||--o{ risk_method_versions : "one row per edit"
    companies }o--o| risk_methods : "risk_method_id (null = 5x5)"
```

Built-in methods (`company_id` null) are loaded by the API at start; a company's custom methods carry its `company_id`. A definition (factors, product formula, contiguous levels with an inclusive minimum and exclusive maximum) lives in `risk_method_versions` and is never changed: an edit adds a version. Assessments (SF-011) store the method id and version they used, so switching or editing a method never rescores them.
## Risk map (SF-011)

```mermaid
erDiagram
    risk_profiles ||--o{ risk_assessments : "scope_type risk_profile"
    sites ||--o{ risk_assessments : "scope_type site"
    areas ||--o{ risk_assessments : "scope_type area"
    field_works ||--o{ risk_assessments : "scope_type field_work"
    hazards ||--o{ risk_assessments : assessed
    risk_methods ||--o{ risk_assessments : "method and version used"
    risk_assessments ||--o{ risk_assessments : "supersedes_id"
    risk_assessments ||--o{ controls : has
    risk_profiles ||--o{ employee_risk_profiles : held
```

`scope_id` points at the table named by `scope_type`; the API checks it belongs to the company. Scores, levels and the method version are written by the API and never change. An approved assessment is never edited: a change creates a draft with `supersedes_id` and `version + 1`, and approving it marks the old one `superseded`. Approval writes a `risk_assessment` ledger event. Controls on an approved assessment can only change their follow-up (status, owner, due date). `ppe_item_type_id` and `course_id` get their foreign keys with SF-014 and SF-013.

## Hazard library and risk profiles (SF-009)

```mermaid
erDiagram
    industries ||--o{ industry_pack_roles : has
    industry_pack_roles ||--o{ industry_pack_role_hazards : lists
    hazards ||--o{ industry_pack_role_hazards : in
    hazard_categories ||--o{ hazards : groups
    hazards ||--o{ control_templates : "has controls"
    hazards ||--o{ hazards : "source_hazard_id (company copy)"
    companies ||--o{ risk_profiles : owns
    industry_pack_roles ||--o{ risk_profiles : "source_pack_role_id"
    risk_profiles ||--o{ risk_profile_hazards : lists
    hazards ||--o{ risk_profile_hazards : in
```

`hazards` and `control_templates` hold the global library (`company_id` null, written by the platform) and each company's copies (`company_id` set, `source_*_id` pointing at the library row). Companies read both and write only their own (row-level security). A company copy is "behind" when the library hazard's `updated_at` is newer than the copy's `synced_at`; accepting copies the changes over. Risk profiles and their hazards are company scoped. SF-011 adds assessments and controls.

## Employees (SF-008)

```mermaid
erDiagram
    companies ||--o{ employees : employs
    contractor_companies ||--o{ employees : "contractor workers"
    employees ||--o{ employee_risk_profiles : "history"
    employees ||--o{ employee_workplaces : "history"
    sites ||--o{ employee_workplaces : ""
    field_works ||--o{ employee_workplaces : ""
    employees ||--o{ memberships : "worker sign-in"
    employees {
        uuid id PK
        uuid company_id FK
        uuid contractor_company_id FK "null for own workers"
        text cuil "unique per company, check digit validated"
        text status "active leave terminated"
        date termination_date
    }
    employee_risk_profiles {
        uuid id
        uuid employee_id FK
        uuid risk_profile_id "FK arrives with SF-011"
        date assigned_from
        date assigned_to "null while open"
    }
    employee_workplaces {
        uuid id PK
        uuid employee_id FK
        uuid site_id FK "exactly one of site and field work"
        uuid field_work_id FK
        date from
        date to
    }
```

Assignments and workplaces are never deleted; each change is a ledger event of the entity `employee_assignment`. All three tables are under row-level security.

## Documents (SF-016)

```mermaid
erDiagram
    documents }o--|| evidence_files : "stored PDF"
    documents ||--o| documents : "supersedes_id"
    companies ||--o{ documents : issues
```

`documents` is under row-level security. A document is one PDF of one subject and kind at a version; issuing again adds version N+1 with `supersedes_id`. Only `voided_at`, `voided_by` and `void_reason` ever change. Creating and voiding are ledger events of the entity `document`. The public verification endpoints read it with the owner connection and return only the masked `public_subject`.

## Signatures (SF-017)

```mermaid
erDiagram
    signatures }o--o| employees : "signer_employee_id"
    signatures }o--o| users : "signer_user_id"
    signatures }o--o| evidence_files : "image of the stroke"
```

`signatures` is append-only (a trigger refuses update and delete) and under row-level security. It stores `signed_payload_sha256`, the hash of the exact record that was shown and signed: `POST /v1/signatures/:id/verify` compares it with the record as it is now. Each signature is a ledger event of the entity `signature`. `users.professional_registration` holds the matrícula printed next to an HSE professional's signature.

