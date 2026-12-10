#!/usr/bin/env node
/**
 * Schema migrator.
 *
 * - Empty database: apply db/init.sql and record it as 001_init.
 * - Then every db/migrations/NNN_name.sql that is not yet in schema_migrations runs once, in
 *   numeric order, each inside a transaction, and is recorded. A second run applies nothing.
 * - A database that has tables but no schema_migrations row for 001_init is refused: nothing is guessed.
 *
 * Usage: DATABASE_URL=postgres://... node db/migrate.mjs
 * Self-test (local / CI only, needs a database whose name starts with "safer"): node db/migrate.mjs --self-test
 */
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const LOCK_KEY = 874232;

function loadPg() {
  for (const root of [join(here, '../backend'), join(here, '..')]) {
    const pkg = join(root, 'package.json');
    if (!existsSync(pkg)) continue;
    try {
      return createRequire(pkg)('pg');
    } catch {
      // Try the next location: backend/node_modules in the repo, /app/node_modules in the image.
    }
  }
  throw new Error('Cannot find the pg package. From backend/, run npm ci.');
}

const { Client } = loadPg();

function migrationFiles() {
  const dir = join(here, 'migrations');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /^\d+_.*\.sql$/.test(name))
    .map((name) => ({ version: name.replace(/\.sql$/, ''), number: Number(name.split('_')[0]), sql: readFileSync(join(dir, name), 'utf8') }))
    .sort((a, b) => a.number - b.number || a.version.localeCompare(b.version));
}

async function connect(connectionString) {
  let last;
  for (let attempt = 1; attempt <= 30; attempt++) {
    const client = new Client({ connectionString, connectionTimeoutMillis: 2000 });
    try {
      await client.connect();
      return client;
    } catch (err) {
      last = err;
      await client.end().catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw last;
}

async function appliedVersions(client) {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const { rows } = await client.query('SELECT version FROM schema_migrations');
  return new Set(rows.map((row) => row.version));
}

export async function migrate(connectionString) {
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const client = await connect(connectionString);
  try {
    await client.query('SELECT pg_advisory_lock($1::bigint)', [LOCK_KEY]);
    const applied = await appliedVersions(client);

    if (!applied.has('001_init')) {
      const { rows } = await client.query(`SELECT count(*)::int AS n FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT IN ('schema_migrations', 'spatial_ref_sys')`);
      if (rows[0].n > 0) {
        throw new Error('This database has tables but no 001_init record. Nothing was changed. Point DATABASE_URL at an empty database.');
      }
      await client.query('BEGIN');
      try {
        await client.query(readFileSync(join(here, 'init.sql'), 'utf8'));
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', ['001_init']);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
      applied.add('001_init');
      console.log('Applied db/init.sql (001_init).');
    }

    for (const file of migrationFiles().filter((f) => !applied.has(f.version))) {
      await client.query('BEGIN');
      try {
        await client.query(file.sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file.version]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file.version} failed: ${err.message}`);
      }
      console.log(`Applied ${file.version}.`);
    }

    const { rows } = await client.query('SELECT count(*)::int AS n FROM schema_migrations');
    console.log(`schema_migrations has ${rows[0].n} version(s).`);
    return rows[0].n;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1::bigint)', [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

async function selfTest(connectionString) {
  const url = new URL(connectionString);
  if (!['localhost', '127.0.0.1', 'db'].includes(url.hostname) || !url.pathname.replace(/^\//, '').startsWith('safer')) {
    throw new Error('--self-test only runs against a local database whose name starts with safer');
  }
  const scratch = 'safer_migrate_selftest';
  const admin = new Client({ connectionString });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${scratch}`);
  await admin.query(`CREATE DATABASE ${scratch}`);
  await admin.end();
  url.pathname = `/${scratch}`;
  const scratchUrl = url.toString();
  const probe = join(here, 'migrations', '9999_self_test_probe.sql');
  try {
    const first = await migrate(scratchUrl);
    writeFileSync(probe, 'CREATE TABLE migrate_probe (id int);\n');
    const second = await migrate(scratchUrl);
    const third = await migrate(scratchUrl);
    if (second !== first + 1 || third !== second) {
      throw new Error(`self-test failed: counts ${first}, ${second}, ${third}`);
    }
  } finally {
    if (existsSync(probe)) unlinkSync(probe);
    const cleanup = new Client({ connectionString });
    await cleanup.connect();
    await cleanup.query(`DROP DATABASE IF EXISTS ${scratch}`);
    await cleanup.end();
  }
  console.log('Self-test passed.');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const run = process.argv.includes('--self-test') ? selfTest : migrate;
  run(process.env.DATABASE_URL).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
