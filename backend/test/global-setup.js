// Builds a throwaway database `safer_test` from DATABASE_URL (any database on the same server) and applies every
// migration, so e2e tests never touch the development data.
const { Client } = require('pg');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

module.exports = async () => {
  const base = process.env.DATABASE_URL ?? 'postgres://safer:safer@localhost:5432/safer';
  const admin = new Client({ connectionString: base });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS safer_test WITH (FORCE)');
  await admin.query('CREATE DATABASE safer_test');
  await admin.end();
  const url = new URL(base);
  url.pathname = '/safer_test';
  process.env.DATABASE_URL = url.toString();
  process.env.JWT_SECRET = 'e2e-only-jwt-secret-0123456789abcdef0123';
  process.env.TOTP_ENCRYPTION_KEY = 'e2e-only-totp-key-0123456789abcdef0123';
  process.env.BCRYPT_COST = '4';
  process.env.MAIL_TRANSPORT = 'memory';
  process.env.DISABLE_THROTTLE = 'true';
  const { migrate } = await import(pathToFileURL(path.join(__dirname, '../../db/migrate.mjs')).href);
  await migrate(process.env.DATABASE_URL);
};
