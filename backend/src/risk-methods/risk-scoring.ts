/** Risk method definitions (SF-010): factors, a product formula and contiguous levels. Pure functions, no database. */
import { AppError } from '../i18n/app-error';

export type FactorValue = { value: number; label_es: string; description_es?: string };
export type Factor = { key: string; label_es: string; values: FactorValue[] };
/** `min` is inclusive, `max` exclusive; the last level has `max: null` (no upper bound). */
export type Level = { key: string; label_es: string; min: number; max: number | null; color: string; action_es: string };
export type MethodDefinition = { factors: Factor[]; formula: 'product'; levels: Level[] };

const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;
const round = (n: number) => Math.round(n * 10_000) / 10_000;
const invalid = (code: 'RISK_METHOD_INVALID' | 'RISK_LEVELS_INVALID' | 'RISK_FACTORS_INVALID', detail: string): never => {
  throw new AppError(code, 400, { detail });
};
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown, max = 500): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Checks the shape and the levels; returns the definition typed. Throws `RISK_METHOD_INVALID` or `RISK_LEVELS_INVALID`. */
export function validateDefinition(input: unknown): MethodDefinition {
  const d = input as Partial<MethodDefinition> | null;
  if (!d || typeof d !== 'object' || d.formula !== 'product') return invalid('RISK_METHOD_INVALID', 'formula');
  if (!Array.isArray(d.factors) || d.factors.length < 1 || d.factors.length > 6) return invalid('RISK_METHOD_INVALID', 'factors');
  if (!Array.isArray(d.levels) || d.levels.length < 2 || d.levels.length > 10) return invalid('RISK_LEVELS_INVALID', 'levels');
  const keys = new Set<string>();
  for (const f of d.factors) {
    if (!f || typeof f.key !== 'string' || !KEY.test(f.key) || keys.has(f.key) || !isText(f.label_es, 100)) return invalid('RISK_METHOD_INVALID', 'factor');
    keys.add(f.key);
    if (!Array.isArray(f.values) || f.values.length < 2 || f.values.length > 12) return invalid('RISK_METHOD_INVALID', `values of ${f.key}`);
    const seen = new Set<number>();
    for (const v of f.values) {
      if (!v || !isNum(v.value) || v.value <= 0 || seen.has(v.value) || !isText(v.label_es, 100)) return invalid('RISK_METHOD_INVALID', `value of ${f.key}`);
      seen.add(v.value);
    }
  }
  const levels = d.levels as Level[];
  const levelKeys = new Set<string>();
  for (const l of levels) {
    if (!l || typeof l.key !== 'string' || !KEY.test(l.key) || levelKeys.has(l.key) || !isText(l.label_es, 60) || !COLOR.test(l.color) || (l.action_es !== undefined && typeof l.action_es !== 'string')) return invalid('RISK_LEVELS_INVALID', 'level');
    if (!isNum(l.min) || (l.max !== null && !isNum(l.max))) return invalid('RISK_LEVELS_INVALID', 'range');
    levelKeys.add(l.key);
  }
  const { min: lowest, max: highest } = scoreRange(d as MethodDefinition);
  for (let i = 0; i < levels.length; i++) {
    const l = levels[i];
    if (i < levels.length - 1) {
      if (l.max === null || l.max <= l.min) return invalid('RISK_LEVELS_INVALID', `${l.key}: max`);
      if (levels[i + 1].min !== l.max) return invalid('RISK_LEVELS_INVALID', l.max > levels[i + 1].min ? `${l.key}: overlap` : `${l.key}: gap`);
    } else if (l.max !== null) {
      if (l.max <= highest) return invalid('RISK_LEVELS_INVALID', 'top level does not reach the highest score');
    }
  }
  if (levels[0].min > lowest) return invalid('RISK_LEVELS_INVALID', 'first level starts above the lowest score');
  return d as MethodDefinition;
}

/** The lowest and highest score the factors can give. */
export function scoreRange(def: MethodDefinition): { min: number; max: number } {
  let min = 1;
  let max = 1;
  for (const f of def.factors) {
    const values = f.values.map((v) => v.value);
    min *= Math.min(...values);
    max *= Math.max(...values);
  }
  return { min: round(min), max: round(max) };
}

/** Score and level of one choice of factor values. The values must be allowed by the method. */
export function scoreWith(def: MethodDefinition, factors: Record<string, unknown>): { score: number; level: Level } {
  let score = 1;
  for (const f of def.factors) {
    const chosen = factors[f.key];
    if (!isNum(chosen) || !f.values.some((v) => v.value === chosen)) return invalid('RISK_FACTORS_INVALID', f.key);
    score *= chosen;
  }
  score = round(score);
  const level = def.levels.find((l) => score >= l.min && (l.max === null || score < l.max));
  if (!level) return invalid('RISK_LEVELS_INVALID', 'score outside the levels');
  return { score, level };
}

const lv = (key: string, label_es: string, min: number, max: number | null, color: string, action_es: string): Level => ({ key, label_es, min, max, color, action_es });
const range = (n: number, labels: string[]): FactorValue[] => Array.from({ length: n }, (_, i) => ({ value: i + 1, label_es: labels[i] ?? String(i + 1) }));

export const BUILT_IN_METHODS: { code: string; name_es: string; definition: MethodDefinition }[] = [
  {
    code: 'matrix_5x5',
    name_es: 'Matriz 5x5',
    definition: {
      formula: 'product',
      factors: [
        { key: 'probability', label_es: 'Probabilidad', values: range(5, ['Muy baja', 'Baja', 'Media', 'Alta', 'Muy alta']) },
        { key: 'severity', label_es: 'Severidad', values: range(5, ['Insignificante', 'Leve', 'Moderada', 'Grave', 'Catastrófica']) },
      ],
      levels: [
        lv('low', 'Bajo', 1, 5, '#2e9e5b', 'Aceptable. Mantener los controles.'),
        lv('moderate', 'Moderado', 5, 10, '#e0b400', 'Controlar y revisar periódicamente.'),
        lv('high', 'Alto', 10, 17, '#e8782a', 'Reducir el riesgo antes de continuar.'),
        lv('critical', 'Crítico', 17, null, '#c62828', 'No iniciar ni continuar la tarea hasta reducir el riesgo.'),
      ],
    },
  },
  {
    code: 'william_fine',
    name_es: 'William Fine',
    definition: {
      formula: 'product',
      factors: [
        { key: 'consequence', label_es: 'Consecuencia', values: [1, 5, 15, 25, 50, 100].map((v, i) => ({ value: v, label_es: ['Lesión leve', 'Atención médica', 'Lesión incapacitante', 'Lesión grave', 'Muerte', 'Catástrofe'][i] })) },
        { key: 'exposure', label_es: 'Exposición', values: [0.5, 1, 2, 3, 6, 10].map((v, i) => ({ value: v, label_es: ['Muy rara', 'Rara', 'Poco usual', 'Ocasional', 'Frecuente', 'Continua'][i] })) },
        { key: 'probability', label_es: 'Probabilidad', values: [0.1, 0.5, 1, 3, 6, 10].map((v, i) => ({ value: v, label_es: ['Prácticamente imposible', 'Remota', 'Rara pero posible', 'Poco usual', 'Posible', 'Esperada'][i] })) },
      ],
      levels: [
        lv('low', 'Bajo', 0, 20, '#2e9e5b', 'Riesgo aceptable.'),
        lv('moderate', 'Moderado', 20, 70, '#e0b400', 'Atención posible, controlar.'),
        lv('notable', 'Notable', 70, 200, '#e8a22a', 'Corregir lo antes posible.'),
        lv('high', 'Alto', 200, 400, '#e8782a', 'Corrección urgente.'),
        lv('critical', 'Crítico', 400, null, '#c62828', 'Detener la actividad hasta corregir.'),
      ],
    },
  },
  {
    code: 'iper_3x3',
    name_es: 'IPER 3x3',
    definition: {
      formula: 'product',
      factors: [
        { key: 'probability', label_es: 'Probabilidad', values: range(3, ['Baja', 'Media', 'Alta']) },
        { key: 'severity', label_es: 'Severidad', values: range(3, ['Ligeramente dañino', 'Dañino', 'Extremadamente dañino']) },
      ],
      levels: [
        lv('trivial', 'Trivial', 1, 2, '#2e9e5b', 'No requiere acción.'),
        lv('tolerable', 'Tolerable', 2, 3, '#7cb342', 'No requiere mejoras, vigilar.'),
        lv('moderate', 'Moderado', 3, 6, '#e0b400', 'Esforzarse por reducir el riesgo.'),
        lv('important', 'Importante', 6, 9, '#e8782a', 'No empezar sin reducir el riesgo.'),
        lv('intolerable', 'Intolerable', 9, null, '#c62828', 'Prohibido continuar: reducir el riesgo.'),
      ],
    },
  },
];
