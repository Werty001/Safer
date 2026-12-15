# ADR 0004: Provable records

Status: accepted (SF-004)

## Context

Records that can be questioned later (PPE delivery, training, permits, audit findings, signatures) must be shown to be unchanged. The client company stays liable, so Safer guarantees the records cannot be silently edited or removed.

## Decision

- **Ledger.** Every provable record is stored as events in `record_events`: `create`, `update`, `void`, `sign`. An event is never changed. A correction is a new `update` with a reason; a mistake is a `void` with a reason. The module's own table holds the current state and is written in the same transaction through `LedgerService.append`.
- **Chain.** Per company, each event stores `prev_hash` and `hash = sha256(prev_hash || canonical_json(event))`. Canonical JSON sorts keys, drops `undefined` and writes dates in UTC with milliseconds (`backend/src/ledger/canonical.ts`), so a hash can be recomputed years later. `ledger_heads` holds the last event of each company and serialises appends of that company; other companies do not wait.
- **Database enforcement.** Triggers refuse UPDATE, DELETE and TRUNCATE on `record_events`, `evidence_files` and `audit_events` for every role, the application role included. Only a superuser who disables the trigger can change a row, and `verifyChain` then reports the first broken event.
- **Verification.** `LedgerService.verifyChain(companyId)` recomputes the chain. `LedgerVerifyService` runs it for every company each night at 02:30 (Buenos Aires), logs at error level, writes an `audit_events` row and e-mails the platform administrators on failure. SF-021 moves the alert to the notifier.
- **Offline.** An event keeps the device time (`client_created_at`) next to the server time (`server_received_at`), the device id and the position with its accuracy. Both are inside the hash.
- **Evidence.** Photos and PDFs go through `POST /v1/evidence`: type decided from the content (JPEG, PNG, PDF), at most 15 MB, identified by SHA-256 and unique per company. Storage is write-once (`local` volume by default, `s3` with `If-None-Match: *`). Files are private and served by the API after the company check.
- **Audit log.** `audit_events` records every successful write by a signed-in person with the redacted request and an allowlisted before and after snapshot of the row. It answers "who changed the configuration"; the ledger answers "was this record changed".

## Consequences

- HEIC photos are not converted on the server. The field app sends JPEG (it converts on the device). The server answers 415 for HEIC.
- Personal data in a payload is part of an append-only record. Modules must keep payloads to what the record needs, and reference people by id.
- A module that adds a provable entity registers it in `backend/src/ledger/entities.ts` with the permission that may read its history.
