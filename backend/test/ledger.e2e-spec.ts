import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { DbService } from '../src/db.service';
import { LedgerService } from '../src/ledger/ledger.service';
import { LedgerVerifyService } from '../src/ledger/ledger-verify.service';
import { registerRecordEntity } from '../src/ledger/entities';
import { setObjectStorageForTests } from '../src/storage/storage';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffdb', 'hex');

describe('ledger and evidence (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let db: DbService;
  let ledger: LedgerService;
  let tenant: string;
  let company: string;
  let otherTenant: string;
  let consultancy: string;
  let otherCompany: string;
  let userId: string;
  let token: string;
  let otherToken: string;
  const http = () => request(app.getHttpServer());
  const asMe = () => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const uuid = () => (globalThis.crypto as Crypto).randomUUID();
  const scoped = <T>(c: string, t: string, fn: (tx: import('pg').PoolClient) => Promise<T>) => db.withContext({ tenantId: t, companyId: c }, fn);

  beforeAll(async () => {
    process.env.UPLOADS_DIR = mkdtempSync(join(tmpdir(), 'safer-evidence-'));
    setObjectStorageForTests(undefined);
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Ledger A') RETURNING id")).rows[0].id;
    otherTenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Ledger B') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Ledger A SA', '30-90000001-1') RETURNING id", [tenant])).rows[0].id;
    otherCompany = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Ledger B SA', '30-90000002-2') RETURNING id", [otherTenant])).rows[0].id;
    consultancy = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('consultancy', 'Ledger C') RETURNING id")).rows[0].id;
    registerRecordEntity('demo_record', 'audit_log.view');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get(DbService);
    ledger = app.get(LedgerService);
    const jwt = app.get(JwtService);
    userId = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ('ledger-admin@example.org', 'Ledger Admin', 'active') RETURNING id")).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [userId, tenant]);
    token = jwt.sign({ sub: userId });
    const other = (await admin.query("INSERT INTO users (email, display_name, status) VALUES ('ledger-other@example.org', 'Other', 'active') RETURNING id")).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [other, otherTenant]);
    otherToken = jwt.sign({ sub: other });
  });

  afterAll(async () => {
    setObjectStorageForTests(undefined);
    await app.close();
    await admin.end();
  });

  const create = (entityId: string, payload: unknown = { n: 1 }, extra: object = {}) =>
    scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId, action: 'create', payload, actor: { type: 'user', userId }, ...extra }));

  describe('immutability', () => {
    it('refuses UPDATE and DELETE on events, even as the application role', async () => {
      await create(uuid());
      await expect(admin.query("UPDATE record_events SET payload = '{}' WHERE company_id = $1", [company])).rejects.toThrow(/append-only|not allowed|restrict/i);
      await expect(admin.query('DELETE FROM record_events WHERE company_id = $1', [company])).rejects.toThrow();
      await expect(admin.query('TRUNCATE record_events')).rejects.toThrow();
      await expect(scoped(company, tenant, (tx) => tx.query("UPDATE record_events SET payload = '{}'"))).rejects.toThrow();
      await expect(scoped(company, tenant, (tx) => tx.query('DELETE FROM record_events'))).rejects.toThrow();
    });

    it('refuses to change or delete evidence rows and audit events', async () => {
      await admin.query("INSERT INTO audit_events (company_id, actor_type, actor_id, action) VALUES ($1, 'system', 'test', 'test.event')", [company]);
      await expect(admin.query("UPDATE audit_events SET action = 'x'")).rejects.toThrow();
      await expect(admin.query('DELETE FROM audit_events')).rejects.toThrow();
    });
  });

  describe('chain', () => {
    it('verifies an untouched chain and finds a tampered event', async () => {
      const c = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Tamper SA', '30-90000003-3') RETURNING id", [consultancy])).rows[0].id;
      const entityId = uuid();
      const run = (action: 'create' | 'update', payload: unknown, reason?: string) =>
        scoped(c, consultancy, (tx) => ledger.append(tx, { companyId: c, entity: 'demo_record', entityId, action, payload, reason, actor: { type: 'user', userId } }));
      const first = await run('create', { n: 1 });
      const second = await run('update', { n: 2 }, 'corrección');
      await run('update', { n: 3 }, 'otra corrección');
      expect(await ledger.verifyChain(c)).toMatchObject({ ok: true, checked: 3 });

      await admin.query('ALTER TABLE record_events DISABLE TRIGGER USER');
      await admin.query("UPDATE record_events SET payload = '{\"n\": 99}' WHERE id = $1", [second.id]);
      await admin.query('ALTER TABLE record_events ENABLE TRIGGER USER');
      const check = await ledger.verifyChain(c);
      expect(check.ok).toBe(false);
      expect(check.firstBrokenId).toBe(second.id);
      expect(first.id).toBeLessThan(second.id);

      const broken = await app.get(LedgerVerifyService).runOnce();
      expect(broken.map((b) => b.companyId)).toContain(c);
      const logged = await admin.query("SELECT 1 FROM audit_events WHERE company_id = $1 AND action = 'ledger.broken'", [c]);
      expect(logged.rowCount).toBe(1);
    });

    it('keeps one unbroken chain under 100 parallel appends', async () => {
      const c = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Parallel SA', '30-90000004-4') RETURNING id", [consultancy])).rows[0].id;
      await Promise.all(
        Array.from({ length: 100 }, (_, i) =>
          scoped(c, consultancy, (tx) => ledger.append(tx, { companyId: c, entity: 'demo_record', entityId: uuid(), action: 'create', payload: { i }, actor: { type: 'system' } })),
        ),
      );
      expect(await ledger.verifyChain(c)).toMatchObject({ ok: true, checked: 100 });
    });
  });

  describe('rules', () => {
    it('requires a reason to update or void', async () => {
      const id = uuid();
      await create(id);
      const update = (reason?: string) => scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: id, action: 'update', payload: {}, reason, actor: { type: 'user', userId } }));
      await expect(update()).rejects.toMatchObject({ status: 400 });
      await expect(update('   ')).rejects.toMatchObject({ status: 400 });
      await expect(scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: id, action: 'void', payload: {}, actor: { type: 'user', userId } }))).rejects.toMatchObject({ status: 400 });
    });

    it('refuses to create twice, to change a missing record or a voided one', async () => {
      const id = uuid();
      await create(id);
      await expect(create(id)).rejects.toMatchObject({ status: 409 });
      await expect(scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: uuid(), action: 'update', payload: {}, reason: 'x', actor: { type: 'system' } }))).rejects.toMatchObject({ status: 404 });
      await scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: id, action: 'void', payload: {}, reason: 'duplicado', actor: { type: 'system' } }));
      await expect(scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: id, action: 'update', payload: {}, reason: 'x', actor: { type: 'system' } }))).rejects.toMatchObject({ status: 409 });
    });

    it('keeps the device time of offline records next to the server time', async () => {
      const id = uuid();
      const offline = new Date('2026-12-01T08:15:30.000Z');
      await create(id, { n: 1 }, { clientCreatedAt: offline, deviceId: 'device-1', geo: { lng: -58.3816, lat: -34.6037, accuracyM: 4.567 } });
      const row = (await admin.query('SELECT client_created_at, server_received_at, device_id, geo_accuracy_m FROM record_events WHERE entity_id = $1', [id])).rows[0];
      expect(row.client_created_at.toISOString()).toBe(offline.toISOString());
      expect(row.server_received_at.getTime()).toBeGreaterThan(offline.getTime());
      expect(row.device_id).toBe('device-1');
      expect(Number(row.geo_accuracy_m)).toBeCloseTo(4.57, 2);
      expect((await ledger.verifyChain(company)).ok).toBe(true);
    });
  });

  describe('history route', () => {
    it('lists every version oldest first, voided included, with who did it', async () => {
      const id = uuid();
      await create(id, { n: 1 });
      await scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: id, action: 'update', payload: { n: 2 }, reason: 'corrección', actor: { type: 'user', userId } }));
      await scoped(company, tenant, (tx) => ledger.append(tx, { companyId: company, entity: 'demo_record', entityId: id, action: 'void', payload: { n: 2 }, reason: 'carga errónea', actor: { type: 'user', userId } }));
      const res = await http().get(`/v1/records/demo_record/${id}/history`).set(asMe()).expect(200);
      expect(res.body.map((e: { version: number }) => e.version)).toEqual([1, 2, 3]);
      expect(res.body.map((e: { action: string }) => e.action)).toEqual(['create', 'update', 'void']);
      expect(res.body[2].voided).toBe(true);
      expect(res.body[1].reason).toBe('corrección');
      expect(res.body[0].actor.name).toBe('Ledger Admin');
      expect(res.body[1].prev_hash).toBe(res.body[0].hash);
    });

    it('answers 404 for another company and for an unknown record', async () => {
      const id = uuid();
      await create(id);
      await http().get(`/v1/records/demo_record/${id}/history`).set({ Authorization: `Bearer ${otherToken}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).expect(404);
      await http().get(`/v1/records/demo_record/${uuid()}/history`).set(asMe()).expect(404);
      await http().get(`/v1/records/demo_record/${id}/history`).expect(401);
    });
  });

  describe('evidence', () => {
    it('stores a file once and answers the same id for the same bytes', async () => {
      const body = Buffer.concat([JPG, Buffer.from('unique-' + uuid())]);
      const first = await http().post('/v1/evidence').set(asMe()).attach('file', body, 'a.jpg').expect(201);
      expect(first.body.duplicate).toBe(false);
      expect(first.body.content_type).toBe('image/jpeg');
      const second = await http().post('/v1/evidence').set(asMe()).attach('file', body, 'renamed.jpg').expect(201);
      expect(second.body.id).toBe(first.body.id);
      expect(second.body.sha256).toBe(first.body.sha256);
      expect(second.body.duplicate).toBe(true);
      const got = await http().get(`/v1/evidence/${first.body.id}`).set(asMe()).expect(200);
      expect(got.headers['content-type']).toContain('image/jpeg');
      expect(Buffer.from(got.body).equals(body)).toBe(true);
      await expect(admin.query("UPDATE evidence_files SET bytes = 1 WHERE id = $1", [first.body.id])).rejects.toThrow();
      await http().get(`/v1/evidence/${first.body.id}`).set({ Authorization: `Bearer ${otherToken}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).expect(404);
    });

    it('refuses empty, oversized, unsupported and mislabelled files', async () => {
      await http().post('/v1/evidence').set(asMe()).expect(400);
      await http().post('/v1/evidence').set(asMe()).attach('file', Buffer.from('<html>no</html>'), { filename: 'x.jpg', contentType: 'image/jpeg' }).expect(415);
      await http().post('/v1/evidence').set(asMe()).attach('file', Buffer.concat([PNG, Buffer.alloc(16 * 1024 * 1024)]), 'big.png').expect(413);
      await http().post('/v1/evidence').set(asMe()).attach('file', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from(uuid())]), 'a.pdf').expect(201);
    });
  });

  describe('audit log', () => {
    it('records successful writes with a redacted body and serves them to people who may see them', async () => {
      await http().post('/v1/evidence').set(asMe()).attach('file', Buffer.concat([PNG, Buffer.from(uuid())]), 'a.png').expect(201);
      const res = await http().get('/v1/audit').query({ entity: 'evidence' }).set(asMe()).expect(200);
      expect(res.body.items.length).toBeGreaterThan(0);
      expect(res.body.items[0]).toMatchObject({ actor_type: 'user', actor_id: userId, action: 'POST /v1/evidence' });
      await http().get('/v1/audit').set({ Authorization: `Bearer ${otherToken}`, 'X-Tenant-Id': otherTenant, 'X-Company-Id': otherCompany }).expect(200).expect((r) => {
        expect(r.body.items.every((i: { actor_id: string }) => i.actor_id !== userId)).toBe(true);
      });
    });
  });
});
