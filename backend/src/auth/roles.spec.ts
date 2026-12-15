import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_PERMISSIONS, isPermission, PERMISSIONS, SYSTEM_ROLES } from '../permissions';

describe('system roles', () => {
  const migration = readFileSync(join(__dirname, '../../../db/migrations/003_identity.sql'), 'utf8');

  it('are seeded by the migration exactly as the code defines them', () => {
    for (const [id, role] of Object.entries(SYSTEM_ROLES)) {
      const line = migration.split('\n').find((l) => l.includes(`('${id}', NULL`));
      expect(line).toBeDefined();
      expect(line).toContain(`'${role.name}'`);
      const seeded = [...(line as string).matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]);
      expect(new Set(seeded)).toEqual(new Set(role.permissions));
    }
    expect((migration.match(/, NULL, '/g) ?? []).length).toBe(Object.keys(SYSTEM_ROLES).length);
  });

  it('only use permissions of the catalogue, and the catalogue has no duplicates', () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
    for (const role of Object.values(SYSTEM_ROLES)) for (const p of role.permissions) expect(isPermission(p)).toBe(true);
  });

  it('has a Spanish label and module for every permission', () => {
    for (const p of PERMISSIONS) {
      expect(p.label.length).toBeGreaterThan(3);
      expect(p.module.length).toBeGreaterThan(2);
    }
  });
});

// The access matrix: who may do what. A change here is a change of what each role can do, so it must be deliberate.
describe('access matrix', () => {
  const can = (role: string, permission: string) => (SYSTEM_ROLES[role].permissions as string[]).includes(permission);

  it.each([
    ['hse_manager', 'users.manage', true],
    ['hse_manager', 'roles.manage', true],
    ['hse_manager', 'audits.manage', true],
    ['auditor', 'audits.run', true],
    ['auditor', 'audits.manage', false],
    ['auditor', 'users.manage', false],
    ['supervisor', 'actions.manage', true],
    ['supervisor', 'users.view', false],
    ['supervisor', 'org.manage', false],
    ['worker', 'self.sign', true],
    ['worker', 'org.view', false],
    ['worker', 'dashboards.view', false],
    ['contractor_admin', 'employees.manage', true],
    ['contractor_admin', 'users.manage', false],
    ['contractor_admin', 'org.view', false],
    ['viewer', 'dashboards.view', true],
    ['viewer', 'risks.view', true],
    ['viewer', 'risks.manage', false],
    ['viewer', 'self.sign', false],
    ['viewer', 'audit_log.view', false],
    ['platform_admin', 'roles.manage', true],
  ])('%s %s -> %s', (role, permission, expected) => {
    expect(can(role, permission)).toBe(expected);
  });

  it('gives no role except the managers anything that changes users or roles', () => {
    for (const [id, role] of Object.entries(SYSTEM_ROLES)) {
      if (id === 'hse_manager' || id === 'platform_admin') continue;
      expect(role.permissions).not.toContain('users.manage');
      expect(role.permissions).not.toContain('roles.manage');
    }
  });
});
