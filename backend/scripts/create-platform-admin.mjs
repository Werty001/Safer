// Creates (or resets) a platform administrator: the first person who can sign in on a fresh database.
//   SAFER_ADMIN_PASSWORD='…' node scripts/create-platform-admin.mjs admin@example.org "Nombre Apellido"
// The password comes from the environment, never from the command line, so it stays out of the shell history.
// A platform administrator must set up a second factor on first sign-in (SF-003).
import bcrypt from 'bcryptjs';
import pg from 'pg';

const [email, displayName = 'Administrador'] = process.argv.slice(2);
const password = process.env.SAFER_ADMIN_PASSWORD ?? '';
if (!email || password.length < 10 || Buffer.byteLength(password) > 72) {
  console.error('Usage: SAFER_ADMIN_PASSWORD=<10-72 characters> node scripts/create-platform-admin.mjs <email> [display name]');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL ?? 'postgres://safer:safer@localhost:5432/safer' });
await client.connect();
const hash = await bcrypt.hash(password, Number(process.env.BCRYPT_COST ?? 12));
await client.query(
  `INSERT INTO users (email, display_name, status, password_hash, platform_admin, password_changed_at)
   VALUES ($1, $2, 'active', $3, true, now())
   ON CONFLICT (email) DO UPDATE SET password_hash = $3, status = 'active', platform_admin = true, password_changed_at = now()`,
  [email.trim().toLowerCase(), displayName, hash],
);
await client.end();
console.log(`Platform administrator ready: ${email.trim().toLowerCase()}`);
