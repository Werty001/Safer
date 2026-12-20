import { Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { registerRecordEntity } from '../ledger/entities';
import { LedgerService } from '../ledger/ledger.service';
import type { RequestContext } from '../request-context';
import { EvidenceService } from '../storage/evidence.service';
import { renderPdf } from './pdf';
import type { PdfBody } from './pdf';
import { generateVerificationCode, normaliseCode } from './verification-code';

registerRecordEntity('document', 'documents.view');

/** Document kinds and their Spanish names. Later tickets add theirs (res_299, training_certificate, ...). */
export const DOCUMENT_KINDS: Record<string, string> = {
  generic: 'Documento',
  res_299: 'Constancia de entrega de EPP (Res. SRT 299/2011)',
  training_certificate: 'Certificado de capacitación',
  training_attendance: 'Planilla de asistencia',
  audit_report: 'Informe de auditoría',
  tool_labels: 'Etiquetas de herramientas',
};

export type IssueInput = {
  kind: string;
  subjectType: string;
  subjectId: string;
  /** What the public page may show about the subject. Build it with `publicPerson` for people. */
  publicSubject: string;
  body: PdfBody;
};

const COLUMNS = `d.id, d.kind, d.subject_type, d.subject_id, d.version, d.title, d.public_subject, d.verification_code, d.issued_at, d.issued_by, d.voided_at, d.void_reason,
  encode(d.sha256, 'hex') AS sha256, d.evidence_file_id, d.supersedes_id,
  (SELECT n.version FROM documents n WHERE n.supersedes_id = d.id) AS superseded_by_version`;

export const verifyBaseUrl = () => (process.env.VERIFY_BASE_URL?.trim() || `${(process.env.ADMIN_URL ?? 'http://localhost:3100').replace(/\/$/, '')}/verificar`).replace(/\/$/, '');
const statusOf = (r: { voided_at: unknown; superseded_by_version: unknown }) => (r.voided_at ? 'voided' : r.superseded_by_version ? 'superseded' : 'valid');

@Injectable()
export class DocumentsService {
  constructor(
    private readonly db: DbService,
    private readonly ledger: LedgerService,
    private readonly evidence: EvidenceService,
  ) {}

  private scoped<T>(ctx: RequestContext, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!ctx.companyId) throw new NotFoundException();
    return this.db.withContext({ tenantId: ctx.tenantId, companyId: ctx.companyId }, fn);
  }

  /**
   * Renders and stores a document. Issuing the same subject and kind again makes a new version and supersedes the
   * previous one; the earlier PDF is kept and stays verifiable.
   */
  async issue(ctx: RequestContext, input: IssueInput) {
    if (!ctx.companyId) throw new AppError('COMPANY_REQUIRED', 400);
    const kindLabel = DOCUMENT_KINDS[input.kind];
    if (!kindLabel) throw new AppError('DOCUMENT_KIND_UNKNOWN', 400);
    const companyId = ctx.companyId;
    const company = (await this.db.query('SELECT legal_name FROM companies WHERE id = $1', [companyId])).rows[0];
    const contentHash = createHash('sha256').update(JSON.stringify(input.body)).digest('hex').slice(0, 10);

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateVerificationCode();
      const prior = await this.scoped(ctx, async (tx) => (await tx.query(
        `SELECT id, version FROM documents WHERE company_id = $1 AND kind = $2 AND subject_type = $3 AND subject_id = $4 ORDER BY version DESC LIMIT 1`,
        [companyId, input.kind, input.subjectType, input.subjectId],
      )).rows[0]);
      const version = (prior?.version ?? 0) + 1;
      const issuedAt = new Date();
      const pdf = await renderPdf(input.body, { companyName: company.legal_name, kindLabel, code, url: `${verifyBaseUrl()}/${code}`, version, issuedAt, contentHash, brandColor: '#0b6b4b' });
      const file = await this.evidence.upload({ companyId, tenantId: ctx.tenantId, userId: ctx.userId, body: pdf });
      try {
        return await this.scoped(ctx, async (tx) => {
          const id = randomUUID();
          const { rows } = await tx.query(
            `INSERT INTO documents (id, company_id, kind, subject_type, subject_id, version, title, public_subject, sha256, evidence_file_id, verification_code, issued_at, issued_by, supersedes_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
            [id, companyId, input.kind, input.subjectType, input.subjectId, version, input.body.title, input.publicSubject, createHash('sha256').update(pdf).digest(), file.id, code, issuedAt, ctx.userId, prior?.id ?? null],
          );
          const doc = await this.row(tx, rows[0].id);
          await this.ledger.append(tx, { companyId, entity: 'document', entityId: id, action: 'create', payload: doc, actor: { type: 'user', userId: ctx.userId } });
          return { ...doc, status: statusOf(doc), url: `${verifyBaseUrl()}/${code}` };
        });
      } catch (e) {
        if ((e as { code?: string }).code === '23505' && String((e as { constraint?: string }).constraint).includes('verification_code')) continue;
        throw e;
      }
    }
    throw new AppError('DOCUMENT_CODE_FAILED', 500);
  }

  private async row(tx: PoolClient, id: string) {
    const { rows } = await tx.query(`SELECT ${COLUMNS} FROM documents d WHERE d.id = $1`, [id]);
    if (!rows[0]) throw new NotFoundException();
    return rows[0];
  }

  list(ctx: RequestContext, companyId: string, q: { kind?: string; subject_type?: string; subject_id?: string }) {
    if (ctx.companyId !== companyId) throw new NotFoundException();
    return this.scoped(ctx, async (tx) => {
      const { rows } = await tx.query(
        `SELECT ${COLUMNS} FROM documents d WHERE d.company_id = $1 AND ($2::text IS NULL OR d.kind = $2) AND ($3::text IS NULL OR d.subject_type = $3) AND ($4::uuid IS NULL OR d.subject_id = $4)
         ORDER BY d.issued_at DESC LIMIT 200`,
        [companyId, q.kind ?? null, q.subject_type ?? null, q.subject_id ?? null],
      );
      return rows.map((r) => ({ ...r, status: statusOf(r), kind_label: DOCUMENT_KINDS[r.kind] ?? r.kind, url: `${verifyBaseUrl()}/${r.verification_code}` }));
    });
  }

  async pdf(ctx: RequestContext, id: string) {
    const doc = await this.scoped(ctx, async (tx) => (await tx.query('SELECT evidence_file_id, title, version FROM documents WHERE id = $1', [id])).rows[0]);
    if (!doc) throw new NotFoundException();
    const file = await this.evidence.download({ tenantId: ctx.tenantId, companyId: ctx.companyId! }, doc.evidence_file_id);
    if (!file) throw new NotFoundException();
    return { body: file.body, filename: `${doc.title}-v${doc.version}.pdf`.replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ]+/g, '_') };
  }

  async void(ctx: RequestContext, id: string, reason: string) {
    return this.scoped(ctx, async (tx) => {
      const before = await tx.query('SELECT voided_at FROM documents WHERE id = $1 FOR UPDATE', [id]);
      if (!before.rows[0]) throw new NotFoundException();
      if (before.rows[0].voided_at) throw new AppError('DOCUMENT_ALREADY_VOID', 409);
      await tx.query('UPDATE documents SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1', [id, ctx.userId, reason]);
      const doc = await this.row(tx, id);
      await this.ledger.append(tx, { companyId: ctx.companyId!, entity: 'document', entityId: id, action: 'void', reason, payload: doc, actor: { type: 'user', userId: ctx.userId } });
      return { ...doc, status: statusOf(doc) };
    });
  }

  // ---- Public verification: no session, owner connection, only what the public page may show ----

  async verify(rawCode: string) {
    const code = normaliseCode(rawCode);
    if (!code) throw new NotFoundException();
    const { rows } = await this.db.query(
      `SELECT d.kind, d.version, d.public_subject, d.issued_at, d.voided_at, c.legal_name AS company_name,
              (SELECT n.version FROM documents n WHERE n.supersedes_id = d.id) AS superseded_by_version
       FROM documents d JOIN companies c ON c.id = d.company_id WHERE d.verification_code = $1`,
      [code],
    );
    const r = rows[0];
    if (!r) throw new NotFoundException();
    return { code, kind: r.kind, kind_label: DOCUMENT_KINDS[r.kind] ?? r.kind, company_name: r.company_name, subject: r.public_subject, issued_at: r.issued_at, version: r.version, status: statusOf(r), superseded_by_version: r.superseded_by_version ?? null };
  }

  /** Does this file match the PDF Safer issued under this code? Compares SHA-256 only. */
  async check(rawCode: string, file: Buffer) {
    const code = normaliseCode(rawCode);
    if (!code) throw new NotFoundException();
    const { rows } = await this.db.query('SELECT sha256 FROM documents WHERE verification_code = $1', [code]);
    if (!rows[0]) throw new NotFoundException();
    const same = Buffer.compare(createHash('sha256').update(file).digest(), rows[0].sha256) === 0;
    return { match: same, ...(await this.verify(code)) };
  }
}
