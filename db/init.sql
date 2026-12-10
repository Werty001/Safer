-- Safer baseline. Runs once, on an empty database, and is recorded as migration 001_init.
-- Business tables arrive in later tickets as db/migrations/NNN_name.sql.
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
