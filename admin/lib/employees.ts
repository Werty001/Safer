import { api } from './api';

export type Employee = {
  id: string;
  company_id: string;
  contractor_company_id: string | null;
  contractor_name: string | null;
  first_name: string;
  last_name: string;
  cuil: string;
  national_id: string | null;
  employee_number: string | null;
  job_title: string | null;
  email: string | null;
  phone: string | null;
  birth_date: string | null;
  hire_date: string | null;
  status: 'active' | 'leave' | 'terminated';
  termination_date: string | null;
  enabled: boolean;
  risk_profile_ids: string[];
};
export type RiskAssignment = { id: string; risk_profile_id: string; assigned_from: string; assigned_to: string | null; active: boolean };
export type Workplace = { id: string; site_id: string | null; site_name: string | null; field_work_id: string | null; field_work_name: string | null; from: string; to: string | null; active: boolean };
export type EmployeeDetail = Employee & { risk_profiles: RiskAssignment[]; workplaces: Workplace[] };
export type EmployeeInput = Partial<Pick<Employee, 'first_name' | 'last_name' | 'cuil' | 'national_id' | 'employee_number' | 'job_title' | 'email' | 'phone' | 'hire_date'>> & { contractor_company_id?: string };
export type ImportResult = {
  mode: string;
  rows: number;
  to_create: number;
  to_update: number;
  committed: boolean;
  profiles_ignored: number;
  errors: { row: number; field: string; code: string; message: string }[];
};

const qs = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : '';
};

export const employeesApi = {
  list: (companyId: string, filters: { q?: string; status?: string; own_only?: string; contractor_company_id?: string; limit?: number; offset?: number }) =>
    api<{ items: Employee[]; total: number; limit: number; offset: number }>(`/v1/companies/${companyId}/employees${qs(filters)}`),
  get: (id: string) => api<EmployeeDetail>(`/v1/employees/${id}`),
  create: (companyId: string, body: EmployeeInput) => api<Employee>(`/v1/companies/${companyId}/employees`, { method: 'POST', body }),
  update: (id: string, body: EmployeeInput) => api<Employee>(`/v1/employees/${id}`, { method: 'PATCH', body }),
  terminate: (id: string, date?: string) => api<Employee>(`/v1/employees/${id}/terminate`, { method: 'POST', body: date ? { termination_date: date } : {} }),
  addWorkplace: (id: string, body: { site_id?: string; field_work_id?: string; from: string; to?: string }) => api<unknown>(`/v1/employees/${id}/workplaces`, { method: 'POST', body }),
  importCsv: (companyId: string, file: File, mode: 'dry-run' | 'commit') => {
    const form = new FormData();
    form.set('file', file);
    form.set('mode', mode);
    return api<ImportResult>(`/v1/companies/${companyId}/employees/import`, { method: 'POST', form });
  },
};
