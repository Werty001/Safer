import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { cuilCheckDigit } from '../src/employees/cuil';
import { LedgerService } from '../src/ledger/ledger.service';

let seq = 20_000_000 + (Date.now() % 50_000_000);
/** A CUIL with a correct check digit that this run has not used yet. */
const nextCuil = (): string => {
  for (;;) {
    const first10 = `20${String(++seq).padStart(8, '0')}`;
    const d = cuilCheckDigit(first10);
    if (d !== null) return `${first10}${d}`;
  }
};

describe('employees (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let jwt: JwtService;
  let tenant: string;
  let company: string;
  let site: string;
  let otherTenant: string;
  let otherCompany: string;
  let hse: string;
  let otherAdmin: string;
  let contractorA: string;
  let contractorB: string;
  let tokenA: string;
  const run = Date.now().toString(36);
  let profileA: string;
  let profileB: string;
  const http = () => request(app.getHttpServer());
  const host = (token: string) => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const person = (extra: object = {}) => ({ first_name: 'Ana', last_name: 'Pérez', cuil: nextCuil(), ...extra });
  const create = async (extra: object = {}, token = hse) => (await http().post(`/v1/companies/${company}/employees`).set(host(token)).send(person(extra)).expect(201)).body;
  const csv = (rows: string[][]) => ['cuil;dni;nombre;apellido;legajo;puesto;fecha_ingreso;email;telefono;perfiles', ...rows.map((r) => r.join(';'))].join('\n');
  const importFile = (token: string, content: string, mode: string) =>
    http().post(`/v1/companies/${company}/employees/import`).set(host(token)).field('mode', mode).attach('file', Buffer.from(content, 'utf8'), 'empleados.csv');
  const count = async () => Number((await admin.query('SELECT count(*) FROM employees WHERE company_id = $1', [company])).rows[0].count);

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Emp Host') RETURNING id")).rows[0].id;
    otherTenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Emp Else') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Emp Host SA', '30-60000001-1') RETURNING id", [tenant])).rows[0].id;
    otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Emp Else SA', '30-60000002-2') RETURNING id", [otherTenant])).rows[0].id;
    site = (await admin.query("INSERT INTO sites (company_id, name) VALUES ($1, 'Planta') RETURNING id", [company])).rows[0].id;
    profileA = (await admin.query("INSERT INTO risk_profiles (company_id, code, name_es) VALUES ($1, 'perfil_a', 'Perfil A') RETURNING id", [company])).rows[0].id;
    profileB = (await admin.query("INSERT INTO risk_profiles (company_id, code, name_es) VALUES ($1, 'perfil_b', 'Perfil B') RETURNING id", [company])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    jwt = app.get(JwtService);
    const mkAdmin = async (email: string, tenantId: string) => {
      const id = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Admin', 'active') RETURNING id", [email])).rows[0].id;
      await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [id, tenantId]);
      return jwt.sign({ sub: id });
    };
    hse = await mkAdmin(`emp-host-${run}@example.org`, tenant);
    otherAdmin = await mkAdmin(`emp-other-${run}@example.org`, otherTenant);
    const mkContractor = async (name: string, taxId: string) => (await admin.query("INSERT INTO contractor_companies (company_id, legal_name, tax_id, status) VALUES ($1, $2, $3, 'approved') RETURNING id", [company, name, taxId])).rows[0].id;
    contractorA = await mkContractor('Contratista A', '30-60000011-1');
    contractorB = await mkContractor('Contratista B', '30-60000012-2');
    const userA = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ($1, 'Admin A', 'active') RETURNING id", [`emp-ca-${run}@example.org`])).rows[0].id;
    await admin.query("INSERT INTO memberships (user_id, company_id, role_id, contractor_company_id) VALUES ($1, $2, 'contractor_admin', $3)", [userA, company, contractorA]);
    tokenA = jwt.sign({ sub: userA });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('rejects a CUIL whose check digit is wrong and a duplicate CUIL', async () => {
    const bad = await http().post(`/v1/companies/${company}/employees`).set(host(hse)).send(person({ cuil: '20-12345678-5' })).expect(400);
    expect(bad.body.code).toBe('CUIL_INVALID');
    const ok = await create({ cuil: '20-12345678-6' });
    expect(ok.cuil).toBe('20123456786');
    await http().post(`/v1/companies/${company}/employees`).set(host(hse)).send(person({ cuil: '20123456786' })).expect(409);
    const patched = await http().patch(`/v1/employees/${ok.id}`).set(host(hse)).send({ job_title: 'Técnico', cuil: '20-12345678-1' }).expect(400);
    expect(patched.body.code).toBe('CUIL_INVALID');
  });

  it('holds several active risk profiles, keeps ended ones in history and writes ledger events', async () => {
    const e = await create();
    const url = `/v1/employees/${e.id}/risk-profiles`;
    const a = (await http().post(url).set(host(hse)).send({ risk_profile_id: profileA, from: '2026-01-01' }).expect(201)).body;
    await http().post(url).set(host(hse)).send({ risk_profile_id: profileB, from: '2026-01-01' }).expect(201);
    await http().post(url).set(host(hse)).send({ risk_profile_id: profileA, from: '2026-02-01' }).expect(409);
    let detail = (await http().get(`/v1/employees/${e.id}`).set(host(hse)).expect(200)).body;
    expect(detail.risk_profile_ids).toHaveLength(2);
    expect(detail.risk_profiles.every((p: { active: boolean }) => p.active)).toBe(true);

    await http().post(`${url}/${profileA}/end`).set(host(hse)).send({ to: '2026-06-30' }).expect(201);
    detail = (await http().get(`/v1/employees/${e.id}`).set(host(hse)).expect(200)).body;
    expect(detail.risk_profile_ids).toEqual([profileB]);
    const ended = detail.risk_profiles.find((p: { risk_profile_id: string }) => p.risk_profile_id === profileA);
    expect(ended).toMatchObject({ assigned_from: '2026-01-01', assigned_to: '2026-06-30', active: false });
    await http().post(`${url}/${profileA}/end`).set(host(hse)).send({ to: '2026-07-01' }).expect(404);
    await http().post(url).set(host(hse)).send({ risk_profile_id: profileA, from: '2026-07-01' }).expect(201); // may be assigned again later

    const history = await http().get(`/v1/records/employee_assignment/${a.id}/history`).set(host(hse)).expect(200);
    expect(history.body.map((x: { action: string }) => x.action)).toEqual(['create', 'update']);
    expect((await app.get(LedgerService).verifyChain(company)).ok).toBe(true);
    const filtered = await http().get(`/v1/companies/${company}/employees`).query({ risk_profile_id: profileB }).set(host(hse)).expect(200);
    expect(filtered.body.items.map((x: { id: string }) => x.id)).toContain(e.id);
  });

  it('manages workplaces and refuses an invalid target', async () => {
    const e = await create();
    const url = `/v1/employees/${e.id}/workplaces`;
    await http().post(url).set(host(hse)).send({ site_id: site, from: '2026-01-01' }).expect(201);
    await http().post(url).set(host(hse)).send({ from: '2026-01-01' }).expect(400);
    await http().post(url).set(host(hse)).send({ site_id: site, field_work_id: site, from: '2026-01-01' }).expect(400);
    await http().post(url).set(host(hse)).send({ site_id: '33333333-3333-4333-8333-333333333333', from: '2026-01-01' }).expect(400);
    await http().post(url).set(host(hse)).send({ site_id: site, from: '2026-05-01', to: '2026-04-01' }).expect(400);
    const detail = (await http().get(`/v1/employees/${e.id}`).set(host(hse)).expect(200)).body;
    expect(detail.workplaces).toHaveLength(1);
    expect(detail.workplaces[0]).toMatchObject({ site_name: 'Planta', active: true });
    const bySite = await http().get(`/v1/companies/${company}/employees`).query({ site_id: site }).set(host(hse)).expect(200);
    expect(bySite.body.items.map((x: { id: string }) => x.id)).toContain(e.id);
  });

  it('hides terminated employees by default and ends their open assignments', async () => {
    const e = await create();
    await http().post(`/v1/employees/${e.id}/risk-profiles`).set(host(hse)).send({ risk_profile_id: profileA, from: '2026-01-01' }).expect(201);
    await http().post(`/v1/employees/${e.id}/workplaces`).set(host(hse)).send({ site_id: site, from: '2026-01-01' }).expect(201);
    const done = await http().post(`/v1/employees/${e.id}/terminate`).set(host(hse)).send({ termination_date: '2026-03-31' }).expect(201);
    expect(done.body).toMatchObject({ status: 'terminated', termination_date: '2026-03-31', enabled: false });
    const detail = (await http().get(`/v1/employees/${e.id}`).set(host(hse)).expect(200)).body;
    expect(detail.risk_profiles[0]).toMatchObject({ assigned_to: '2026-03-31', active: false });
    expect(detail.workplaces[0].to).toBe('2026-03-31');
    const ids = (q: object) => http().get(`/v1/companies/${company}/employees`).query({ limit: 200, ...q }).set(host(hse)).then((r) => r.body.items.map((x: { id: string }) => x.id));
    expect(await ids({})).not.toContain(e.id);
    expect(await ids({ status: 'all' })).toContain(e.id);
    await http().patch(`/v1/employees/${e.id}`).set(host(hse)).send({ job_title: 'x' }).expect(409);
    await http().post(`/v1/employees/${e.id}/risk-profiles`).set(host(hse)).send({ risk_profile_id: profileB, from: '2026-04-01' }).expect(409);
    await http().post(`/v1/employees/${e.id}/terminate`).set(host(hse)).send({}).expect(409);
  });

  describe('import', () => {
    it('reports every row error on a dry run of 300 rows and writes nothing', async () => {
      const rows: string[][] = [];
      for (let i = 0; i < 300; i++) rows.push([i % 50 === 0 ? '20-11111111-0' : nextCuil(), '', `Nombre${i}`, i % 75 === 0 ? '' : `Apellido${i}`, '', '', i % 60 === 0 ? '31/02/2026' : '', '', '', '']);
      const before = await count();
      const res = await importFile(hse, csv(rows), 'dry-run').expect(201);
      expect(res.body.committed).toBe(false);
      expect(res.body.errors.length).toBeGreaterThanOrEqual(6 + 4 + 5);
      expect(res.body.errors.find((e: { code: string }) => e.code === 'CUIL_INVALID')).toMatchObject({ field: 'cuil', message: expect.stringContaining('CUIL') });
      expect(await count()).toBe(before);
    });

    it('commits all rows or none, and a second import creates no duplicates', async () => {
      const good = [
        [nextCuil(), '30111222', 'José', 'Muñoz', 'L-1', 'Técnico', '2025-03-01', 'jose@example.org', '1155550000', ''],
        [nextCuil(), '', 'Lucía', 'Gómez', 'L-2', 'Soldadora', '01/04/2025', '', '', 'SOLD|TEC'],
      ];
      const before = await count();
      const withBad = csv([...good, ['20-11111111-0', '', 'X', 'Y', '', '', '', '', '', '']]);
      const refused = await importFile(hse, withBad, 'commit').expect(201);
      expect(refused.body).toMatchObject({ committed: false });
      expect(await count()).toBe(before);

      const ok = await importFile(hse, csv(good), 'commit').expect(201);
      expect(ok.body).toMatchObject({ committed: true, to_create: 2, to_update: 0, profiles_ignored: 1 });
      expect(await count()).toBe(before + 2);
      const again = await importFile(hse, csv(good.map((r) => [...r.slice(0, 5), 'Jefe', ...r.slice(6)])), 'commit').expect(201);
      expect(again.body).toMatchObject({ committed: true, to_create: 0, to_update: 2 });
      expect(await count()).toBe(before + 2);
      const found = await http().get(`/v1/companies/${company}/employees`).query({ q: 'muñoz' }).set(host(hse)).expect(200);
      expect(found.body.items[0]).toMatchObject({ first_name: 'José', job_title: 'Jefe', hire_date: '2025-03-01' });
    });

    it('refuses a file without the required columns and spreadsheets', async () => {
      expect((await importFile(hse, 'dni;legajo\n1;2', 'dry-run').expect(400)).body.code).toBe('IMPORT_COLUMNS_MISSING');
      expect((await http().post(`/v1/companies/${company}/employees/import`).set(host(hse)).attach('file', Buffer.from('x'), 'a.xlsx').expect(415)).body.code).toBe('IMPORT_XLSX_UNSUPPORTED');
    });
  });

  describe('contractors', () => {
    it('saves a contractor administrator’s employee under their own contractor whatever the body says', async () => {
      const e = await create({ contractor_company_id: contractorB }, tokenA);
      expect(e.contractor_company_id).toBe(contractorA);
      const own = await create({ contractor_company_id: contractorB, last_name: 'Host' }, hse);
      expect(own.contractor_company_id).toBe(contractorB);
      const wrong = await http().post(`/v1/companies/${company}/employees`).set(host(hse)).send(person({ contractor_company_id: '44444444-4444-4444-8444-444444444444' })).expect(400);
      expect(wrong.body.code).toBe('CONTRACTOR_NOT_FOUND');
    });

    it('lets a contractor administrator see only their own employees', async () => {
      const mine = await create({}, tokenA);
      const hostEmployee = await create();
      const other = await create({ contractor_company_id: contractorB });
      const asA = { Authorization: `Bearer ${tokenA}`, 'X-Company-Id': company };
      const list = await http().get(`/v1/companies/${company}/employees`).query({ limit: 200 }).set(asA).expect(200);
      expect(list.body.items.every((x: { contractor_company_id: string }) => x.contractor_company_id === contractorA)).toBe(true);
      expect(list.body.items.map((x: { id: string }) => x.id)).toContain(mine.id);
      await http().get(`/v1/employees/${mine.id}`).set(asA).expect(200);
      await http().get(`/v1/employees/${hostEmployee.id}`).set(asA).expect(404);
      await http().get(`/v1/employees/${other.id}`).set(asA).expect(404);
      await http().patch(`/v1/employees/${other.id}`).set(asA).send({ job_title: 'x' }).expect(404);
      await http().post(`/v1/employees/${hostEmployee.id}/terminate`).set(asA).send({}).expect(404);
      await http().post(`/v1/employees/${mine.id}/risk-profiles`).set(asA).send({ risk_profile_id: profileA, from: '2026-01-01' }).expect(403);
      await http().get(`/v1/records/employee_assignment/${uuidOf()}/history`).set(asA).expect(403);
      // the import goes to their own contractor, and cannot take over a host employee
      const imported = await http().post(`/v1/companies/${company}/employees/import`).set(asA).field('mode', 'commit').attach('file', Buffer.from(csv([[nextCuil(), '', 'Imp', 'Orto', '', '', '', '', '', '']]), 'utf8'), 'e.csv').expect(201);
      expect(imported.body.committed).toBe(true);
      const clash = await http().post(`/v1/companies/${company}/employees/import`).set(asA).field('mode', 'commit').attach('file', Buffer.from(csv([[hostEmployee.cuil, '', 'No', 'Debe', '', '', '', '', '', '']]), 'utf8'), 'e.csv').expect(201);
      expect(clash.body.committed).toBe(false);
      expect(clash.body.errors[0].code).toBe('IMPORT_CUIL_OTHER_SCOPE');
      const unchanged = (await http().get(`/v1/employees/${hostEmployee.id}`).set(host(hse)).expect(200)).body;
      expect(unchanged.first_name).toBe('Ana');
    });

    it('marks the workers of a blocked contractor as not enabled', async () => {
      const blockedId = (await admin.query("INSERT INTO contractor_companies (company_id, legal_name, tax_id, status) VALUES ($1, 'Bloqueada', '30-60000013-3', 'blocked') RETURNING id", [company])).rows[0].id;
      const e = await create({ contractor_company_id: blockedId });
      expect(e.enabled).toBe(false);
      expect((await create({ contractor_company_id: contractorA })).enabled).toBe(true);
      expect((await create()).enabled).toBe(true);
    });

    it('isolates hosts', async () => {
      const e = await create();
      const other = { Authorization: `Bearer ${otherAdmin}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany };
      await http().get(`/v1/employees/${e.id}`).set(other).expect(404);
      await http().get(`/v1/companies/${company}/employees`).set(other).expect(404);
      await http().post(`/v1/employees/${e.id}/terminate`).set(other).send({}).expect(404);
      expect((await http().get(`/v1/companies/${otherCompany}/employees`).set(other).expect(200)).body.total).toBe(0);
    });
  });
});

function uuidOf(): string {
  return '55555555-5555-4555-8555-555555555555';
}
