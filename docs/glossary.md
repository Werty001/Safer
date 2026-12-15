# Glosario / Glossary

Fixed Spanish (es-AR) terms for admin, field app, API messages and mails (SF-006). Use these words, not synonyms. Text uses voseo ("Ingresá", "Probá"). Code and docs stay in English; the first column is the English name used in code.

| English (code) | Español (Argentina) | Notes |
|---|---|---|
| PPE | EPP (Elementos de Protección Personal) | |
| PPE delivery receipt | Constancia de entrega | Res. SRT 299/2011 form, SF-014 |
| risk profile | Perfil de riesgo | Risks attached to a job profile |
| job profile / position | Puesto | |
| field work | Obra / Trabajo de campo | UI says "Obra" in lists, "Trabajo de campo" in long text |
| site | Establecimiento | Fixed base, `sites` |
| area | Sector | Nested inside an establecimiento |
| training | Capacitación | |
| finding | Hallazgo | Result of an audit |
| corrective action | Acción correctiva | |
| work permit | Permiso de trabajo | |
| contractor | Contratista | |
| workers' compensation insurer | ART (Aseguradora de Riesgos del Trabajo) | |
| company | Empresa | |
| consultancy | Consultora | |
| employee | Empleado | |
| worker (role) | Trabajador | |
| supervisor | Supervisor | |
| auditor | Auditor | |
| HSE manager | Responsable HSE | HSE = Seguridad, Salud y Ambiente |
| tax id | CUIT | |
| national id | DNI | |
| audit checklist | Lista de verificación | |
| dashboard | Tablero | |
| audit log | Registro de auditoría | |
| sign in / sign out | Iniciar sesión / Cerrar sesión | |
| two-factor | Segundo factor | |

## Rules

- Dates `dd/MM/yyyy`, 24 h time, time zone `America/Argentina/Buenos_Aires`, numbers `1.234,5`.
- Admin texts: `admin/messages/es-AR.json`. App texts: `mobile/lib/l10n/app_es.arb`. API messages: `backend/src/i18n/es-AR.ts`. Mails: `backend/src/i18n/mail-templates.ts`.
- Lint and tests fail on literal text in JSX (`react/jsx-no-literals`) and in Dart `Text('…')`.
