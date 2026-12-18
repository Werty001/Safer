import { BUILT_IN_METHODS, scoreRange, scoreWith, validateDefinition } from './risk-scoring';
import type { MethodDefinition } from './risk-scoring';

const method = (code: string) => BUILT_IN_METHODS.find((m) => m.code === code)!.definition;
const levelOf = (def: MethodDefinition, factors: Record<string, number>) => scoreWith(def, factors);

describe('risk scoring', () => {
  it('validates every built-in method', () => {
    for (const m of BUILT_IN_METHODS) expect(() => validateDefinition(JSON.parse(JSON.stringify(m.definition)))).not.toThrow();
  });

  it('5x5: P=4, S=5 is 20, Crítico', () => {
    expect(levelOf(method('matrix_5x5'), { probability: 4, severity: 5 })).toMatchObject({ score: 20, level: { label_es: 'Crítico' } });
  });

  it('5x5: every boundary lands in the documented level', () => {
    const def = method('matrix_5x5');
    const expected: Record<number, string> = { 1: 'Bajo', 4: 'Bajo', 5: 'Moderado', 9: 'Moderado', 10: 'Alto', 16: 'Alto', 17: 'Crítico', 25: 'Crítico' };
    const found = new Map<number, string>();
    for (let p = 1; p <= 5; p++) for (let s = 1; s <= 5; s++) found.set(p * s, levelOf(def, { probability: p, severity: s }).level.label_es);
    for (const [score, label] of Object.entries(expected)) if (found.has(Number(score))) expect(found.get(Number(score))).toBe(label);
    expect(found.get(6)).toBe('Moderado');
    expect(found.get(15)).toBe('Alto');
    expect(found.get(20)).toBe('Crítico');
  });

  it('William Fine: C=50, E=6, P=3 is 900, Crítico, and the bands follow the thresholds', () => {
    const def = method('william_fine');
    expect(levelOf(def, { consequence: 50, exposure: 6, probability: 3 })).toMatchObject({ score: 900, level: { label_es: 'Crítico' } });
    expect(levelOf(def, { consequence: 1, exposure: 0.5, probability: 0.1 }).level.label_es).toBe('Bajo');
    expect(levelOf(def, { consequence: 5, exposure: 2, probability: 3 })).toMatchObject({ score: 30, level: { label_es: 'Moderado' } });
    expect(levelOf(def, { consequence: 25, exposure: 3, probability: 1 })).toMatchObject({ score: 75, level: { label_es: 'Notable' } });
    expect(levelOf(def, { consequence: 25, exposure: 6, probability: 1 })).toMatchObject({ score: 150, level: { label_es: 'Notable' } });
    expect(levelOf(def, { consequence: 25, exposure: 3, probability: 3 })).toMatchObject({ score: 225, level: { label_es: 'Alto' } });
  });

  it('IPER 3x3: each score maps to its level', () => {
    const def = method('iper_3x3');
    const label = (p: number, s: number) => levelOf(def, { probability: p, severity: s }).level.label_es;
    expect([label(1, 1), label(1, 2), label(1, 3), label(2, 2), label(2, 3), label(3, 3)]).toEqual(['Trivial', 'Tolerable', 'Moderado', 'Moderado', 'Importante', 'Intolerable']);
  });

  it('refuses a value the method does not allow', () => {
    expect(() => levelOf(method('matrix_5x5'), { probability: 6, severity: 1 })).toThrow();
    expect(() => scoreWith(method('matrix_5x5'), { probability: 2 })).toThrow();
  });

  it('computes the score range of the factors', () => {
    expect(scoreRange(method('matrix_5x5'))).toEqual({ min: 1, max: 25 });
    expect(scoreRange(method('william_fine'))).toEqual({ min: 0.05, max: 10_000 });
  });

  it('rejects levels that leave a gap, overlap, do not start low enough or are malformed', () => {
    const base = () => JSON.parse(JSON.stringify(method('matrix_5x5'))) as MethodDefinition;
    const gap = base();
    gap.levels[1].min = 6;
    expect(() => validateDefinition(gap)).toThrow(/RISK_LEVELS_INVALID|niveles/i);
    const overlap = base();
    overlap.levels[1].max = 12;
    expect(() => validateDefinition(overlap)).toThrow();
    const start = base();
    start.levels[0].min = 3;
    expect(() => validateDefinition(start)).toThrow();
    const color = base();
    color.levels[0].color = 'red';
    expect(() => validateDefinition(color)).toThrow();
    const dupKey = base();
    dupKey.factors[1].key = 'probability';
    expect(() => validateDefinition(dupKey)).toThrow();
    const noFormula = { ...base(), formula: 'sum' };
    expect(() => validateDefinition(noFormula)).toThrow();
    expect(() => validateDefinition(null)).toThrow();
  });
});
