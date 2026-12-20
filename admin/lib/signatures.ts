import { api } from './api';

export type StrokePoint = { x: number; y: number; t: number };
export type StrokeData = { width: number; height: number; strokes: StrokePoint[][] };
export type SignatureView = { id: string; signer_name: string; signer_national_id: string | null; signer_professional_reg: string | null; method: string; statement_es: string; signed_at: string; signed_payload_sha256: string };

export type SignInput = {
  signer_type: 'user' | 'employee';
  employee_id?: string;
  payload: Record<string, unknown>;
  statement_es: string;
  subject_type?: string;
  subject_id?: string;
  stroke_data: StrokeData;
  image_png_base64: string;
};

export const signaturesApi = {
  sign: (input: SignInput) => api<SignatureView>('/v1/signatures', { method: 'POST', body: { ...input, method: 'drawn', client_signed_at: new Date().toISOString(), device_id: 'admin-web' } }),
  /** Is the record still the one that was signed? */
  matches: (id: string, payload: Record<string, unknown>) => api<{ matches: boolean }>(`/v1/signatures/${id}/verify`, { method: 'POST', body: { payload } }),
  setRegistration: (registration: string) => api<{ professional_registration: string | null }>('/v1/me/professional-registration', { method: 'PUT', body: { registration } }),
};
