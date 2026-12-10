# ADR 0001: Stack

Status: accepted. Date: 2026-12-10.

## Context

Safer is a multi-company HSE (health, safety, environment) management platform, Argentina first. Field auditors work offline from a phone. Records must be provable (append-only, verifiable). The same team already runs the monorepo `moto_coin_repo`, which solved auth, roles, audit log, storage, notifications, deploy and two Flutter apps, so the new platform reuses its stack and layout. The 2022 Flutter + Firebase prototype is kept only on the `legacy-2022` branch.

## Decisions

1. **API**: NestJS (TypeScript, Node.js 24) with Postgres 16 + PostGIS through the `pg` driver and raw SQL behind a `DbService`. No ORM. Migrations are plain SQL files run by `db/migrate.mjs`.
2. **Back office**: Next.js (App Router, TypeScript) with Chakra UI, same component kit as MotoCoin.
3. **Field app**: Flutter (iOS and Android), Riverpod, go_router, `http`, `intl`. Offline first (SF-022).
4. **Evidence files**: S3-compatible object storage (MinIO in development).
5. **Language**: Spanish (es-AR) only for the MVP. All user-visible text goes through localisation files (SF-006) so other languages can be added later.
6. **Hosting**: in Argentina, to follow Ley 25.326 on personal data protection (SF-007).
7. **Contract**: `api/openapi.yaml` is the HTTP contract; `api/check-routes.mjs` fails CI when a controller route is missing from it.

## Consequences

- Reused infrastructure modules from MotoCoin are copied, renamed and kept independent. Business modules of MotoCoin are not copied.
- Developers need Node.js 24 and Flutter 3.50 locally; CI uses the same versions.
- Rejected: Firebase (data location, lock-in, no relational model for obligations), React Native (the team already ships Flutter).

Reference: the private repository `moto_coin_repo` is the origin of the reused modules (this is the only place the name appears).
