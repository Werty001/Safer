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
npm run start:dev                                 # 4. API on http://localhost:4000/health
cd ../admin && npm ci && npm run dev              # 5. back office on http://localhost:3000
```

The first sign-in needs a platform administrator (SF-003). Create it with a password from the environment, so it stays out of your shell history, then sign in at http://localhost:3000 (it must set up a second factor right away; invitation e-mails land in Mailpit):

```bash
cd backend && SAFER_ADMIN_PASSWORD='choose-a-long-one' npm run create-admin -- you@example.org "Your Name"
```

Field app: `cd mobile && flutter pub get && flutter run` (the Android emulator reaches the API at `--dart-define=API_BASE_URL=http://10.0.2.2:4000`).

## Tests

| Package | Commands |
|---|---|
| `backend/` | `npm run lint`, `npm test`, `npm run build` (`npm run test:e2e` needs the database) |
| `admin/` | `npm run lint`, `npm run build` |
| `mobile/` | `flutter analyze`, `flutter test` |
| contract | `node api/check-routes.mjs` |
| `db/` | `npm run migrate` twice (second run applies nothing), `node db/migrate.mjs --self-test` |

Mailpit inbox: http://localhost:8025. MinIO console: http://localhost:9001.
