# ADR 0002: Tenancy and isolation

Status: accepted. Date: 2026-12-10. Ticket: SF-002.

## Context

Safer serves companies with their own HSE team and HSE consultancies that manage many client companies. HSE records must be provable, and one company must never see another's data, even through a bug in a query.

## Decisions

1. **Tenant, company, site.** A `tenant` is the account (`company` or `consultancy`). A tenant of kind `company` has exactly one row in `companies` (enforced by a trigger); a consultancy has many. Every business table carries `company_id` and is filtered by it.
2. **Row-level security is the safety net.** `companies`, `sites`, `areas` and `field_works` have RLS policies. A row is visible when its company is the current company (`app.company_id`) or belongs to the current tenant (`app.tenant_id`), so a consultancy user can switch between their companies. With no setting, nothing is visible.
3. **The API cannot bypass it by accident.** Every request that touches tenant data runs through `DbService.withContext()`: one transaction that does `SET LOCAL ROLE safer_app` (an unprivileged role without `BYPASSRLS`) and sets both settings with `set_config(..., true)`. The migration role owns the tables and bypasses RLS, so the application never connects as an owner for tenant queries.
4. **Defence in depth.** Queries also filter by `company_id` explicitly, and the service verifies that the acting company (`X-Company-Id`) belongs to the caller's tenant before it runs anything. A resource of another company answers **404, not 403**, so its existence is not revealed. A malformed id is also 404.
5. **No deletes.** `safer_app` has no `DELETE` privilege on these tables. Removal is `archived_at` (soft delete), so HSE records stay provable.
6. **Areas carry `company_id`** (denormalised from the site) so their policy does not need a join.
7. **Authentication stub.** Until SF-003 merges, `AuthStubGuard` reads `X-Tenant-Id` and `X-Company-Id` from headers and grants every permission. It works only with `AUTH_STUB=true` and the process refuses to start with it in production. SF-003 replaces it; controllers keep `@RequirePermission(...)`.

## Consequences

- New tenant tables must enable RLS, add a policy on `company_id`, and grant privileges to `safer_app` explicitly (there are no default grants, on purpose).
- Tests that prove isolation run against a real PostGIS database (`npm run test:e2e`, database `safer_test`), including direct SQL probes as `safer_app`.
- A migration role (the database owner) must stay separate from the runtime connection for RLS to hold: production uses the owner only for `db/migrate.mjs`. The API connection logs in as the owner today and drops to `safer_app` per transaction; a dedicated login role is an option for SF-007 hardening.
