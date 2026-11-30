import { describe, expect, it } from 'vitest';
import { createDefaultAbspanen, createDefaultHeader, type Program } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';

/** Viel wegplanen, dabei nur knapp über die Mitte hinaus */
function face(X1: number, infeed: number, machining: 'schruppen' | 'schlichten', depth = 20): Program {
  const header = { ...createDefaultHeader(), ZA: 1, ZB: -38, ZI: -58, XRA: 31 };
  const step = { ...createDefaultAbspanen(header), direction: 'plan' as const, machining, X0: 27, Z0: 1, X1, Z1: 1 - depth, infeed, UX: 0.2, UZ: 0 };
  return { name: 'PLANEN', header, steps: [step] };
}

describe('Planen knapp über die Mitte', () => {
  for (const X1 of [0, -0.05, -0.1, -0.3, -0.5, -0.8, -1.6]) {
    for (const infeed of [0.5, 1, 2, 4]) {
      it(`lässt keine lange Nadel stehen (X1 ${X1}, D ${infeed})`, () => {
        const result = simulateProgram(face(X1, infeed, 'schruppen'), { materialId: '11SMnPb30' });
        expect(result.crash).toBeNull();
        // höchstens ein kurzer Butzen über der fertigen Planfläche
        expect(result.stock.materialFront()!).toBeLessThan(-19 + 1.01);
      });
    }
  }

  it('lässt ohne Überlauf weiter den kleinen Butzen stehen', () => {
    const result = simulateProgram(face(0, 1, 'schruppen', 1), { materialId: '11SMnPb30' });
    expect(result.stock.nub('vorne')).toBeGreaterThan(0);
  });
});
