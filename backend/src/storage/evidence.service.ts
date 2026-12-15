import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { DbService } from '../db.service';
import { AppError } from '../i18n/app-error';
import { ObjectExistsError, objectStorage } from './storage';

export const MAX_EVIDENCE_BYTES = 15 * 1024 * 1024;

export type EvidenceKind = { contentType: string; ext: string };

/** Decides the file type from its first bytes, never from the name or the declared type. */
export function sniffEvidence(body: Buffer): EvidenceKind | null {
  if (body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return { contentType: 'image/jpeg', ext: 'jpg' };
  if (body.length >= 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { contentType: 'image/png', ext: 'png' };
  if (body.length >= 5 && body.subarray(0, 5).toString('latin1') === '%PDF-') return { contentType: 'application/pdf', ext: 'pdf' };
  return null;
}

export type EvidenceInput = {
  companyId: string;
  tenantId: string;
  userId: string;
  body: Buffer;
  capturedAt?: Date | null;
  lat?: number | null;
  lng?: number | null;
};

/**
 * Evidence files: stored once, identified by their SHA-256. The same file uploaded twice by one company gives the same
 * id. Nothing here updates or deletes a file or its row.
 */
@Injectable()
export class EvidenceService {
  constructor(private readonly db: DbService) {}

  async upload(input: EvidenceInput) {
    const { body } = input;
    if (body.length === 0) throw new AppError('EVIDENCE_REQUIRED', 400);
    if (body.length > MAX_EVIDENCE_BYTES) throw new AppError('EVIDENCE_TOO_LARGE', 413);
    const kind = sniffEvidence(body);
    if (!kind) throw new AppError('EVIDENCE_TYPE_UNSUPPORTED', 415);
    const sha256 = createHash('sha256').update(body).digest();

    return this.db.withContext({ tenantId: input.tenantId, companyId: input.companyId }, async (tx) => {
      const existing = await tx.query('SELECT id, content_type, bytes FROM evidence_files WHERE company_id = $1 AND sha256 = $2', [input.companyId, sha256]);
      if (existing.rows[0]) return this.view(existing.rows[0], sha256, true);

      const id = randomUUID();
      const key = `evidence/${input.companyId}/${id}.${kind.ext}`;
      try {
        await objectStorage().put(key, body, kind.contentType);
      } catch (e) {
        if (!(e instanceof ObjectExistsError)) throw e;
      }
      const geo = input.lat != null && input.lng != null ? `SRID=4326;POINT(${input.lng.toFixed(7)} ${input.lat.toFixed(7)})` : null;
      const inserted = await tx.query(
        `INSERT INTO evidence_files (id, company_id, sha256, content_type, bytes, storage_key, uploaded_by, captured_at, geo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (company_id, sha256) DO NOTHING
         RETURNING id, content_type, bytes`,
        [id, input.companyId, sha256, kind.contentType, body.length, key, input.userId, input.capturedAt ?? null, geo],
      );
      if (inserted.rows[0]) return this.view(inserted.rows[0], sha256, false);
      // A parallel upload of the same file won the race.
      const winner = await tx.query('SELECT id, content_type, bytes FROM evidence_files WHERE company_id = $1 AND sha256 = $2', [input.companyId, sha256]);
      return this.view(winner.rows[0], sha256, true);
    });
  }

  async download(ctx: { tenantId: string; companyId: string }, id: string): Promise<{ body: Buffer; contentType: string } | null> {
    const row = await this.db.withContext(ctx, async (tx) => (await tx.query('SELECT content_type, storage_key FROM evidence_files WHERE id = $1', [id])).rows[0]);
    if (!row) return null;
    const body = await objectStorage().get(row.storage_key);
    return body ? { body, contentType: row.content_type } : null;
  }

  private view(row: { id: string; content_type: string; bytes: number | string }, sha256: Buffer, duplicate: boolean) {
    return { id: row.id, sha256: sha256.toString('hex'), content_type: row.content_type, bytes: Number(row.bytes), duplicate };
  }
}
