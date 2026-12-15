# Safer

Health, Safety and Environment (HSE) management platform. Companies and HSE consultancies keep every HSE condition under control: risk mapping per site and role, training, PPE and tools, offline field audits, corrective actions and law-adaptive obligations (Argentina first). Records are append-only and verifiable.

The 2022 Flutter + Firebase prototype lives on the `legacy-2022` branch.

## Architecture

| Path | What it is |
|---|---|
| `backend/` | NestJS API (TypeScript, Node.js 24), Postgres 16 + PostGIS through `pg` |
| `admin/` | Next.js back office (App Router, TypeScript, Chakra UI) |
| `mobile/` | Flutter field app (iOS and Android, Riverpod, go_router) |
| `db/` | `init.sql` baseline, `migrations/NNN_name.sql`, `migrate.mjs` runner |
| `api/` | `openapi.yaml` HTTP contract and `check-routes.mjs` |
| `deploy/` | Production Docker Compose, Caddy, backup and restore scripts |
| `docs/` | `ERD.md` and ADRs in `docs/adr/` |
| `docker-compose.yml` | Development services: Postgres + PostGIS, Mailpit, MinIO |

## Local setup

Needs Docker, Node.js 24, and Flutter 3.50 for the mobile app.

```bash
docker compose up -d                              # 1. Postgres, Mailpit, MinIO
cp backend/.env.example backend/.env              # 2. local settings (no secrets in it)
cd backend && npm ci && npm run migrate           # 3. install and create the schema
npm run start:dev                                 # 4. API on http://localhost:3101/health
cd ../admin && npm ci && npm run dev              # 5. back office on http://localhost:3100
```

The first sign-in needs a platform administrator (SF-003). Create it with a password from the environment, so it stays out of your shell history, then sign in at http://localhost:3100 (it must set up a second factor right away; invitation e-mails land in Mailpit):

```bash
cd backend && SAFER_ADMIN_PASSWORD='choose-a-long-one' npm run create-admin -- you@example.org "Your Name"
```

Field app: `cd mobile && flutter pub get && flutter run` (the Android emulator reaches the API at `--dart-define=API_BASE_URL=http://10.0.2.2:3101`).

## Tests

| Package | Commands |
|---|---|
| `backend/` | `npm run lint`, `npm test`, `npm run build` (`npm run test:e2e` needs the database) |
| `admin/` | `npm run lint`, `npm run build` |
| `mobile/` | `flutter analyze`, `flutter test` |
| contract | `node api/check-routes.mjs` |
| `db/` | `npm run migrate` twice (second run applies nothing), `node db/migrate.mjs --self-test` |

### Ports

Safer's development ports are away from the usual defaults, so it runs next to other projects.

| Service | Port | Change it |
|---|---|---|
| Admin | 3100 | `admin`: `npm run dev -- -p <port>`; update `ADMIN_URL` in `backend/.env` |
| API | 3101 | `PORT` in `backend/.env`; admin reads `NEXT_PUBLIC_API_URL` |
| Postgres | 5433 | `SAFER_DB_PORT`; update `DATABASE_URL` |
| Mailpit inbox / SMTP | 8026 / 1026 | `SAFER_MAIL_UI_PORT`, `SAFER_SMTP_PORT`; update `SMTP_PORT` |
| MinIO API / console | 9100 / 9101 | `SAFER_S3_PORT`, `SAFER_S3_CONSOLE_PORT`; update `S3_ENDPOINT` |

The compose project is named `safer` (containers `safer-*`, volumes `safer_*`), so it never shares containers or data with another stack. Mailpit inbox: http://localhost:8026. MinIO console: http://localhost:9101.
