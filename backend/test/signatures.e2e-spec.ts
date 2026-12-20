import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hashPayload } from '../src/signatures/payload-hash';
import type { SignatureProvider } from '../src/signatures/signature-provider';
import { SignaturesService } from '../src/signatures/signatures.service';

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const stroke = (n: number) => ({ width: 300, height: 120, strokes: [Array.from({ length: n }, (_, i) => ({ x: i * 3, y: 40 + (i % 7), t: 1_000 + i * 12 }))] });

describe('signatures (e2e)', () => {
  let app: INestApplication;
  let admin: Client;
  let tenant: string;
  let company: string;
  let userId: string;
  let employeeId: string;
  let token: string;
  const run = Date.now().toString(36);
  const http = () => request(app.getHttpServer());
  const h = () => ({ Authorization: `Bearer ${token}`, 'X-Tenant-Id': tenant, 'X-Company-Id': company });
  const record = { delivered: [{ item: 'Casco', qty: 1 }], employee: 'x', version: 1 };
  const base = (extra: object = {}) => ({ signer_type: 'user', method: 'drawn', payload: record, statement_es: 'Recibí los elementos detallados', stroke_data: stroke(30), image_png_base64: PNG_1X1, ...extra });

  beforeAll(async () => {
    admin = new Client({ connectionString: process.env.DATABASE_URL });
    await admin.connect();
    tenant = (await admin.query("INSERT INTO tenants (kind, name) VALUES ('company', 'Sig Host') RETURNING id")).rows[0].id;
    company = (await admin.query("INSERT INTO companies (tenant_id, legal_name, tax_id) VALUES ($1, 'Sig Host SA', '30-91000001-1') RETURNING id", [tenant])).rows[0].id;
    employeeId = (await admin.query("INSERT INTO employees (company_id, first_name, last_name, cuil, national_id) VALUES ($1, 'Ana', 'Pérez', '20123456786', '12345678') RETURNING id", [company])).rows[0].id;
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    userId = (await admin.query("INSERT INTO users (email, display_name, status, national_id) VALUES ($1, 'Laura HSE', 'active', '30111222') RETURNING id", [`sig-hse-${run}@example.org`])).rows[0].id;
    await admin.query('INSERT INTO tenant_admins (user_id, tenant_id) VALUES ($1, $2)', [userId, tenant]);
    token = app.get(JwtService).sign({ sub: userId });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('rejects a signature without strokes or with fewer than 20 points', async () => {
    for (const bad of [{ stroke_data: undefined }, { stroke_data: stroke(19) }, { stroke_data: { width: 10, height: 10, strokes: [] } }]) {
      const r = await http().post('/v1/signatures').set(h()).send(base(bad)).expect(400);
      expect(r.body.code).toBe('SIGNATURE_EMPTY');
    }
    expect((await http().post('/v1/signatures').set(h()).send(base({ image_png_base64: Buffer.from('nope').toString('base64') })).expect(400)).body.code).toBe('SIGNATURE_IMAGE_INVALID');
  });

  it('stores the hash of what was signed and detects a change afterwards', async () => {
    await http().put('/v1/me/professional-registration').set(h()).send({ registration: 'MP 4567' }).expect(200);
    const sig = (await http().post('/v1/signatures').set(h()).send(base({ subject_type: 'ppe_issuance', subject_id: '77777777-7777-4777-8777-777777777777' })).expect(201)).body;
    expect(sig.signed_payload_sha256).toBe(hashPayload(record).toString('hex'));
    expect(sig).toMatchObject({ signer_name: 'Laura HSE', signer_national_id: '30111222', signer_professional_reg: 'MP 4567', method: 'drawn' });
    expect(sig.image_evidence_file_id).toBeTruthy();
    expect((await http().post(`/v1/signatures/${sig.id}/verify`).set(h()).send({ payload: { version: 1, employee: 'x', delivered: [{ qty: 1, item: 'Casco' }] } }).expect(200)).body.matches).toBe(true);
    expect((await http().post(`/v1/signatures/${sig.id}/verify`).set(h()).send({ payload: { ...record, delivered: [{ item: 'Casco', qty: 2 }] } }).expect(200)).body.matches).toBe(false);
    const history = (await http().get(`/v1/records/signature/${sig.id}/history`).set(h()).expect(200)).body;
    expect(history.map((e: { action: string }) => e.action)).toEqual(['create']);
    const blocks = await app.get(SignaturesService).forDocument({ userId, tenantId: tenant, companyId: company } as never, 'ppe_issuance', '77777777-7777-4777-8777-777777777777');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ name: 'Laura HSE', professional_registration: 'MP 4567' });
    expect(blocks[0].image_png?.subarray(1, 4).toString()).toBe('PNG');
  });

  it('keeps device time, device id and GPS of a signature made offline, for an employee', async () => {
    const sig = (await http().post('/v1/signatures').set(h()).send(base({ signer_type: 'employee', employee_id: employeeId, device_id: 'tablet-7', app_version: '1.2.3', client_signed_at: '2026-12-01T10:15:00.000Z', geo: { lat: -51.62, lng: -69.21, accuracy_m: 8 } })).expect(201)).body;
    expect(sig).toMatchObject({ signer_name: 'Ana Pérez', signer_national_id: '12345678', device_id: 'tablet-7', app_version: '1.2.3', geo_accuracy_m: 8 });
    expect(new Date(sig.client_signed_at).toISOString()).toBe('2026-12-01T10:15:00.000Z');
    expect(sig.lat).toBeCloseTo(-51.62, 4);
    await http().post('/v1/signatures').set(h()).send(base({ signer_type: 'employee', employee_id: '88888888-8888-4888-8888-888888888888' })).expect(404);
  });

  it('is append-only and a firma digital is not available yet', async () => {
    await expect(admin.query("UPDATE signatures SET statement_es = 'x'")).rejects.toThrow();
    await expect(admin.query('DELETE FROM signatures')).rejects.toThrow();
    expect((await http().post('/v1/signatures').set(h()).send(base({ method: 'firma_digital' })).expect(501)).body.code).toBe('SIGNATURE_METHOD_UNSUPPORTED');
  });

  it('a new provider plugs in without changing the callers', async () => {
    const fake: SignatureProvider = { methods: ['firma_digital'], prepare: async () => ({ strokeData: null, imagePng: null, providerRef: 'FAKE-123' }) };
    app.get(SignaturesService).register(fake);
    const sig = (await http().post('/v1/signatures').set(h()).send({ signer_type: 'user', method: 'firma_digital', payload: record, statement_es: 'Firmo digitalmente' }).expect(201)).body;
    expect(sig).toMatchObject({ method: 'firma_digital', provider_ref: 'FAKE-123' });
  });
});
