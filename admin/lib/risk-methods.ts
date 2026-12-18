import { api } from './api';

export type FactorValue = { value: number; label_es: string };
export type Factor = { key: string; label_es: string; values: FactorValue[] };
export type Level = { key: string; label_es: string; min: number; max: number | null; color: string; action_es: string };
export type MethodDefinition = { factors: Factor[]; formula: 'product'; levels: Level[] };
export type RiskMethod = { id: string; code: string; name_es: string; built_in: boolean; current: boolean; version: number; definition: MethodDefinition };

/** The level a score falls in: minimum inclusive, maximum exclusive. */
export const levelOf = (def: MethodDefinition, score: number): Level | undefined => def.levels.find((l) => score >= l.min && (l.max === null || score < l.max));

export const riskMethodsApi = {
  list: () => api<RiskMethod[]>('/v1/risk-methods'),
  choose: (companyId: string, id: string) => api<unknown>(`/v1/companies/${companyId}/risk-method`, { method: 'PUT', body: { risk_method_id: id } }),
  copy: (companyId: string, from: string, name: string) => api<{ id: string }>(`/v1/companies/${companyId}/risk-methods`, { method: 'POST', body: { name_es: name, copy_from: from } }),
  save: (id: string, definition: MethodDefinition) => api<unknown>(`/v1/risk-methods/${id}`, { method: 'PATCH', body: { definition } }),
};
