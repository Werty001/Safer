# Working rules for coding agents

Safer is a multi-company HSE management platform. The tracker issue (#26) gives the build order; each ticket SF-0NN is issue #NN and lists scope, tables, endpoints, screens, acceptance criteria and test plan. Read the whole ticket before you start.

## Repo map

| Path | What it is |
|---|---|
| `backend/` | NestJS API. Raw SQL through `DbService`, no ORM |
| `admin/` | Next.js back office |
| `mobile/` | Flutter field app |
| `db/` | `init.sql` baseline, `migrations/NNN_name.sql`, `migrate.mjs` |
| `api/openapi.yaml` | HTTP contract. Update it in the same PR when a route changes. `node api/check-routes.mjs` fails when a controller route is missing |
| `docs/` | `ERD.md` (update with every table change) and ADRs in `docs/adr/` |

## Branch, PR, labels

- Branch from `main`: `issue-<number>-<slug>`, slug short, lowercase, hyphens.
- One ticket per PR. The PR body contains `Closes #<number>`. Fill in the PR template, including "Tests run" with the real command output.
- Do not push to `main`. Do not change repository settings or branch protection.

## Tests per package

| Package | Run |
|---|---|
| `backend/` | `npm run lint`, `npm test`, `npm run build` (Node.js 24; `npm run test:e2e` needs `docker compose up -d db`) |
| `admin/` | `npm run lint`, `npm run build` |
| `mobile/` | `flutter analyze`, `flutter test` |

Re-run only what failed while fixing, then the full set once before the PR.

## Rules

- Never commit secrets. Only `.env.example` files are tracked. Production refuses placeholder secrets.
- This repository is public: no client names and no prices in code, commits, issues or PRs.
- No tunnels or public exposure of a developer machine (cloudflared, ngrok, localtunnel).
- User-visible text is Spanish (es-AR) and goes through the localisation files (SF-006). Code, comments and docs are English.
- Records that must be provable are append-only (SF-004). Never add UPDATE or DELETE paths for them.
- Every table is scoped to a company (SF-002). Every query that reads tenant data filters by company.
- Migrations are forward-only SQL files `db/migrations/NNN_name.sql`. Never edit one that has been merged.
- Do not copy business modules from other repositories, only infrastructure the ticket lists under "Reuse".
- Localisation (SF-006): admin text in `admin/messages/es-AR.json` (`useTranslations`), app text in `mobile/lib/l10n/app_es.arb`, API messages through `AppError(code, status)` with the catalogue `backend/src/i18n/es-AR.ts`. Use the terms of `docs/glossary.md`. Format dates with `lib/format.ts` (admin) and `core/format.dart` (app).
