import { api } from './api';
import type { Factor } from './risk-methods';

export type ScopeType = 'risk_profile' | 'site' | 'area' | 'field_work';
export const HIERARCHY = ['elimination', 'substitution', 'engineering', 'administrative', 'ppe'] as const;
export type Hierarchy = (typeof HIERARCHY)[number];

export type LevelChip = { key: string; label_es: string; color: string; action_es: string; rank: number };
export type RiskControl = {
  id: string;
  hierarchy: Hierarchy;
  description_es: string;
  ppe_item_type_id: string | null;
  course_id: string | null;
  verification_es: string;
  status: 'planned' | 'in_place';
  owner_user_id: string | null;
  due_date: string | null;
};
export type Assessment = {
  id: string;
  scope_type: ScopeType;
  scope_id: string;
  scope_name: string | null;
  hazard_id: string;
  hazard_name: string;
  activity_es: string;
  factors: Record<string, number>;
  score: number;
  level: LevelChip | null;
  residual_factors: Record<string, number> | null;
  residual_score: number | null;
  residual_level: LevelChip | null;
  status: 'draft' | 'approved' | 'superseded';
  version: number;
  review_due: string | null;
  review_overdue: boolean;
  controls_count: number;
  controls_in_place: number;
  controls_by_hierarchy: Partial<Record<Hierarchy, number>>;
  controls?: RiskControl[];
};
export type LevelCount = { key: string; label_es: string; color: string; count: number };
export type Cell = { x: number; y: number; count: number };
export type RiskMap = {
  total: number;
  overdue: number;
  inherent: LevelCount[];
  residual: LevelCount[];
  heatmap: { x: Factor; y: Factor; inherent: Cell[]; residual: Cell[] } | null;
  assessments: Assessment[];
};
export type Place = { id: string; name: string; code: string | null; worst_level: LevelChip | null; assessments: number; overdue: number; status?: string };
export type Places = { sites: Place[]; field_works: Place[] };
export type ProfileDetail = {
  id: string;
  code: string;
  name_es: string;
  description_es: string;
  archived_at: string | null;
  hazards: { hazard_id: string; name_es: string; category_code: string }[];
  employees: { id: string; first_name: string; last_name: string; job_title: string | null }[];
  ppe_item_type_ids: string[];
  course_ids: string[];
};

export type AssessmentInput = { activity_es?: string; factors?: Record<string, number>; residual_factors?: Record<string, number> | null; review_due?: string };
export type ControlInput = { hierarchy: Hierarchy; description_es: string; verification_es?: string };

const scopeQuery = (type?: ScopeType, id?: string) => (type && id ? `?scope_type=${type}&scope_id=${id}` : '');

export const riskMapApi = {
  map: (companyId: string, type?: ScopeType, id?: string) => api<RiskMap>(`/v1/companies/${companyId}/risk-map${scopeQuery(type, id)}`),
  places: (companyId: string) => api<Places>(`/v1/companies/${companyId}/risk-map/places`),
  get: (id: string) => api<Assessment>(`/v1/risk-assessments/${id}`),
  create: (companyId: string, body: AssessmentInput & { scope_type: ScopeType; scope_id: string; hazard_id: string }) => api<Assessment>(`/v1/companies/${companyId}/risk-assessments`, { method: 'POST', body }),
  update: (id: string, body: AssessmentInput) => api<Assessment>(`/v1/risk-assessments/${id}`, { method: 'PATCH', body }),
  approve: (id: string) => api<Assessment>(`/v1/risk-assessments/${id}/approve`, { method: 'POST', body: {} }),
  addControl: (id: string, body: ControlInput) => api<RiskControl>(`/v1/risk-assessments/${id}/controls`, { method: 'POST', body }),
  updateControl: (id: string, body: Partial<ControlInput> & { status?: 'planned' | 'in_place' }) => api<RiskControl>(`/v1/controls/${id}`, { method: 'PATCH', body }),
  score: (methodId: string, factors: Record<string, number>) => api<{ score: number; level: LevelChip }>(`/v1/risk-methods/${methodId}/score`, { method: 'POST', body: { factors } }),
  profile: (id: string) => api<ProfileDetail>(`/v1/risk-profiles/${id}`),
  createProfile: (companyId: string, body: { code: string; name_es: string; description_es?: string }) => api<{ id: string }>(`/v1/companies/${companyId}/risk-profiles`, { method: 'POST', body }),
  updateProfile: (id: string, body: { name_es?: string; description_es?: string; archived?: boolean }) => api<unknown>(`/v1/risk-profiles/${id}`, { method: 'PATCH', body }),
  addProfileHazard: (id: string, hazardId: string) => api<unknown>(`/v1/risk-profiles/${id}/hazards`, { method: 'POST', body: { hazard_id: hazardId } }),
};
