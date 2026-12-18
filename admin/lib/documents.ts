import { api } from './api';

export type DocumentStatus = 'valid' | 'superseded' | 'voided';
export type IssuedDocument = { id: string; kind: string; kind_label: string; title: string; public_subject: string; version: number; status: DocumentStatus; verification_code: string; issued_at: string; url: string; voided_at: string | null; void_reason: string | null };
export type Verification = { code: string; kind_label: string; company_name: string; subject: string; issued_at: string; version: number; status: DocumentStatus; superseded_by_version: number | null };

export const documentsApi = {
  list: (companyId: string, kind?: string) => api<IssuedDocument[]>(`/v1/companies/${companyId}/documents${kind ? `?kind=${encodeURIComponent(kind)}` : ''}`),
  voidDoc: (id: string, reason: string) => api<unknown>(`/v1/documents/${id}/void`, { method: 'POST', body: { reason } }),
  verify: (code: string) => api<Verification>(`/v1/verify/${encodeURIComponent(code)}`),
  check: (code: string, file: File) => {
    const form = new FormData();
    form.set('file', file);
    return api<Verification & { match: boolean }>(`/v1/verify/${encodeURIComponent(code)}/check`, { method: 'POST', form });
  },
};
