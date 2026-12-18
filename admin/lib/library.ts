import { api } from './api';

export type Control = { id: string; hierarchy: 'elimination' | 'substitution' | 'engineering' | 'administrative' | 'ppe'; description_es: string; ppe_item_type_code: string | null; course_code: string | null };
export type LibraryHazard = { id: string; code: string; category_code: string; category_name: string; name_es: string; description_es: string; typical_consequences_es: string; controls?: Control[] };
export type CompanyHazard = LibraryHazard & { update_pending: boolean; controls: number };
export type Category = { code: string; name_es: string };
export type Industry = { code: string; name_es: string; draft: boolean };
export type RiskProfile = { id: string; code: string; name_es: string; description_es: string; hazards: number };
export type PackResult = { dry_run: boolean; risk_profiles: number; hazards: number; controls: number; links: number };
export type UpdateDiff = { hazard_id: string; changes: { field: string; current: string; library: string }[]; new_controls: { id: string; hierarchy: string; description_es: string }[] };

export const libraryApi = {
  industries: () => api<Industry[]>('/v1/library/industries'),
  categories: () => api<Category[]>('/v1/library/categories'),
  hazards: (q?: string) => api<LibraryHazard[]>(`/v1/library/hazards${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  hazard: (id: string) => api<LibraryHazard>(`/v1/library/hazards/${id}`),
  createHazard: (body: { code: string; category_code: string; name_es: string; description_es?: string }) => api<LibraryHazard>('/v1/library/hazards', { method: 'POST', body }),
  addControl: (id: string, body: { hierarchy: string; description_es: string }) => api<LibraryHazard>(`/v1/library/hazards/${id}/controls`, { method: 'POST', body }),
  companyHazards: (companyId: string) => api<CompanyHazard[]>(`/v1/companies/${companyId}/hazards`),
  riskProfiles: (companyId: string) => api<RiskProfile[]>(`/v1/companies/${companyId}/risk-profiles`),
  applyPack: (companyId: string, industry: string, dryRun: boolean) => api<PackResult>(`/v1/companies/${companyId}/apply-pack`, { method: 'POST', body: { industry_code: industry, dry_run: dryRun } }),
  diff: (companyId: string, hazardId: string) => api<UpdateDiff>(`/v1/companies/${companyId}/hazards/${hazardId}/library-update`),
  accept: (companyId: string, hazardId: string) => api<unknown>(`/v1/companies/${companyId}/hazards/${hazardId}/accept-library-update`, { method: 'POST', body: {} }),
};
