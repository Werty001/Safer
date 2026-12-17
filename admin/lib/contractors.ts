import { api } from './api';

export type Contractor = {
  id: string;
  company_id: string;
  legal_name: string;
  tax_id: string;
  contact_email: string | null;
  art_insurer: string | null;
  art_policy_number: string | null;
  art_policy_valid_until: string | null;
  art_status: 'valid' | 'expired' | 'missing';
  status: 'pending' | 'approved' | 'blocked';
  archived_at: string | null;
};
export type ContractorInput = Partial<Pick<Contractor, 'legal_name' | 'tax_id' | 'contact_email' | 'art_insurer' | 'art_policy_number' | 'art_policy_valid_until'>>;

export const contractorsApi = {
  list: (companyId: string) => api<Contractor[]>(`/v1/companies/${companyId}/contractors`),
  create: (companyId: string, body: ContractorInput) => api<Contractor>(`/v1/companies/${companyId}/contractors`, { method: 'POST', body }),
  update: (id: string, body: ContractorInput) => api<Contractor>(`/v1/contractors/${id}`, { method: 'PATCH', body }),
  approve: (id: string) => api<Contractor>(`/v1/contractors/${id}/approve`, { method: 'POST', body: {} }),
  block: (id: string, reason: string) => api<Contractor>(`/v1/contractors/${id}/block`, { method: 'POST', body: { reason } }),
  inviteAdmin: (id: string, body: { email: string; display_name: string }) =>
    api<{ email: string; invited: boolean }>(`/v1/contractors/${id}/invite-admin`, { method: 'POST', body }),
};
