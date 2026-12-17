# ADR 0003: Authentication, roles and permissions

Status: accepted (SF-003)

## Decision

- **One login, many companies.** `users` are global. A `membership` gives a user one role in one company; a `tenant_admins` row gives a consultancy administrator every company of the tenant; `users.platform_admin` gives everything. `GET /v1/me` lists the user's access per company with the effective permissions.
- **Roles are data.** Seven system roles are seeded by the migration (`platform_admin`, `hse_manager`, `auditor`, `supervisor`, `worker`, `contractor_admin`, `viewer`) and cannot be edited or deleted. A tenant can add custom roles (`roles.tenant_id`). `backend/src/permissions.ts` is the catalogue (key, module, Spanish label); `roles.spec.ts` fails when the code and the seed differ. Editing roles cannot raise anyone: a role may hold only permissions its editor holds.
- **Guard.** `AuthGuard` is global. A route is public only with `@Public()`. `@RequirePermission(key)` additionally needs `X-Company-Id`: 404 when the person has no role there (another company's existence is never confirmed), 403 when the role lacks the key. The guard fills `RequestContext`, which `DbService.withContext` turns into the row-level-security settings of SF-002.
- **Sessions.** Access token: JWT (HS256), one hour. Refresh token: opaque, stored as sha256, rotated on every use in a token family; a used token that returns after a 30-second grace revokes the family. Browsers get httpOnly `SameSite=Strict` cookies (`__Host-` prefix over https) and must send `X-CSRF-Token` on writes, plus an allowed `Origin`; apps use `Authorization: Bearer` and the refresh token in the body. A password change or reset ends every older session.
- **Second factor.** TOTP (RFC 6238) with encrypted secrets (key derived from `TOTP_ENCRYPTION_KEY` with HKDF), ten one-time recovery codes, replay protection per time step. Mandatory for platform administrators at once and for `hse_manager` after a seven-day grace; until it is set up such users can reach only `/me` and `/auth/2fa/*`.
- **Invitations and resets** are one-time links, 72 hours and 60 minutes, only their hash is stored. `forgot-password` always answers 204.
- **Audit.** Role changes and invitations go to `identity_events` with before and after. SF-004 folds this into the tamper-proof log.
- **No development shortcut.** There is no header-based stub any more. The first administrator is created with `npm run create-admin` (password from the environment, never the command line).

## Reuse

The session, refresh-token and TOTP modules are the infrastructure already proven in the reference platform (ADR 0001), renamed and adapted: cookie names, HKDF labels and the otpauth issuer are Safer's, so tokens and keys are not interchangeable between systems.

## Accounts and company screens (SF-026)

Only platform administrators with a second factor create accounts (`POST /v1/accounts`): the account (tenant), its single company when it is a company account, and its first administrator, who gets the invitation e-mail. `GET /v1/me` lists the accounts the person administers, so an administrator with no company yet acts through `X-Tenant-Id` (the admin panel sends it while no company is chosen). Consultancy administrators create client companies from the admin panel; a company account has exactly one company.
