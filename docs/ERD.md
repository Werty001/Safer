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
