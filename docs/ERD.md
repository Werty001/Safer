# Entity relationship diagram

No business tables exist yet. Each ticket that adds tables updates this file in the same PR.

```mermaid
erDiagram
    schema_migrations {
        text version PK
        timestamptz applied_at
    }
```

`schema_migrations` is created by `db/migrate.mjs`. Multi-company tables arrive with SF-002.
