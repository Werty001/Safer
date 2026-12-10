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
```

`schema_migrations` is created by `db/migrate.mjs`. Row-level security (`app.tenant_id`, `app.company_id`, role `safer_app`) applies to `companies`, `sites`, `areas` and `field_works`: see [ADR 0002](adr/0002-tenancy.md).
