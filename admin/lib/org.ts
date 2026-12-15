import { api } from './api';

export type GeoPoint = { type: 'Point'; coordinates: [number, number] };
export type GeoPolygon = { type: 'Polygon'; coordinates: [number, number][][] };

export type Company = { id: string; tenant_id: string; legal_name: string; tax_id: string; archived_at: string | null };
export type Site = {
  id: string;
  company_id: string;
  name: string;
  code: string | null;
  address: string | null;
  location: GeoPoint | null;
  boundary: GeoPolygon | null;
  archived_at: string | null;
};
export type Area = { id: string; site_id: string; parent_area_id: string | null; name: string; code: string | null; children: Area[] };
export type FieldWorkStatus = 'planned' | 'active' | 'suspended' | 'closed';
export const FIELD_WORK_STATUSES: FieldWorkStatus[] = ['planned', 'active', 'suspended', 'closed'];
export type FieldWork = {
  id: string;
  company_id: string;
  site_id: string | null;
  name: string;
  code: string | null;
  description: string | null;
  work_type: string | null;
  address: string | null;
  location: GeoPoint | null;
  boundary: GeoPolygon | null;
  start_date: string;
  planned_end_date: string;
  actual_end_date: string | null;
  status: FieldWorkStatus;
};

const TENANT_KEY = 'safer.stub.tenant';
const COMPANY_KEY = 'safer.stub.company';

/**
 * STUB until SF-003 (sign-in): the tenant comes from NEXT_PUBLIC_STUB_TENANT_ID or the browser, and the acting
 * company is the one picked in the header. The API only honours these headers when it runs with AUTH_STUB=true.
 */
export function stubHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const tenant = process.env.NEXT_PUBLIC_STUB_TENANT_ID ?? window.localStorage.getItem(TENANT_KEY) ?? '';
  const company = window.localStorage.getItem(COMPANY_KEY) ?? '';
  return { ...(tenant ? { 'X-Tenant-Id': tenant } : {}), ...(company ? { 'X-Company-Id': company } : {}) };
}
export const stubStore = {
  getTenant: () => (typeof window === 'undefined' ? '' : (process.env.NEXT_PUBLIC_STUB_TENANT_ID ?? window.localStorage.getItem(TENANT_KEY) ?? '')),
  setTenant: (v: string) => window.localStorage.setItem(TENANT_KEY, v),
  getCompany: () => (typeof window === 'undefined' ? '' : (window.localStorage.getItem(COMPANY_KEY) ?? '')),
  setCompany: (v: string) => window.localStorage.setItem(COMPANY_KEY, v),
};

const call = <T>(path: string, method = 'GET', body?: unknown) => api<T>(path, { method, body, headers: stubHeaders() });

const qs = (params: Record<string, string | boolean | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
};

export const orgApi = {
  companies: () => call<Company[]>('/v1/companies'),
  sites: (companyId: string, includeArchived = false) => call<Site[]>(`/v1/companies/${companyId}/sites${qs({ include_archived: includeArchived || undefined })}`),
  site: (id: string) => call<Site>(`/v1/sites/${id}`),
  createSite: (companyId: string, body: Partial<Site>) => call<Site>(`/v1/companies/${companyId}/sites`, 'POST', body),
  updateSite: (id: string, body: Partial<Site>) => call<Site>(`/v1/sites/${id}`, 'PATCH', body),
  archiveSite: (id: string) => call<void>(`/v1/sites/${id}`, 'DELETE'),
  areas: (siteId: string) => call<Area[]>(`/v1/sites/${siteId}/areas`),
  createArea: (siteId: string, body: { name: string; code?: string; parent_area_id?: string }) => call<Area>(`/v1/sites/${siteId}/areas`, 'POST', body),
  fieldWorks: (companyId: string, filters: { status?: string; site_id?: string } = {}) => call<FieldWork[]>(`/v1/companies/${companyId}/field-works${qs(filters)}`),
  createFieldWork: (companyId: string, body: Record<string, unknown>) => call<FieldWork>(`/v1/companies/${companyId}/field-works`, 'POST', body),
  updateFieldWork: (id: string, body: Record<string, unknown>) => call<FieldWork>(`/v1/field-works/${id}`, 'PATCH', body),
  closeFieldWork: (id: string, actualEndDate?: string) => call<FieldWork>(`/v1/field-works/${id}/close`, 'POST', actualEndDate ? { actual_end_date: actualEndDate } : {}),
};

/** Today in Buenos Aires as YYYY-MM-DD. */
export const todayAr = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);

/** A field work is overdue when today is after its planned end and it is not closed. */
export const isOverdue = (fw: Pick<FieldWork, 'planned_end_date' | 'status'>, today = todayAr()) => fw.status !== 'closed' && today > fw.planned_end_date;
