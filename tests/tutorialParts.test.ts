import { describe, expect, it } from 'vitest';
import { measurePart } from '../src/cnc/measurement';
import { simulateProgram } from '../src/cnc/simulator';
import type { StechenStep } from '../src/cnc/program';
import { StockProfile } from '../src/cnc/stock';
import { createTutorialT2, createTutorialT3Setup1, createTutorialT3Setup2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { findPart } from '../src/data/parts';

describe('Tutorialteile M2', () => {
  it('fertigt und trennt T2 mit dem einfachen Abstich', () => {
    const program = createTutorialT2();
    const result = simulateProgram(program, { materialId: EXAMPLE_MATERIAL_ID });
    const part = findPart('anschlagbolzen')!;
    const cutoff = program.steps.find((step): step is StechenStep => step.kind === 'stechen' && step.operation === 'abstechen');

    expect(result.valid).toBe(true);
    expect(result.crash).toBeNull();
    expect(cutoff).toBeDefined();
    expect(result.stock.diameterAt(-31.5)).toBeNull();
    expect(result.stock.diameterAt(-29)).toBeCloseTo(20, 1);
    expect(result.stock.diameterAt(-35)).toBeCloseTo(25, 1);
    expect(measurePart(part, result.stock, cutoff?.Z0).map((item) => item.status)).toEqual(['passend', 'passend']);
  });

  it('fertigt T3 in zwei Aufspannungen und prüft die zweite Fase', () => {
    const part = findPart('distanzbolzen')!;
    const firstProgram = createTutorialT3Setup1();
    const first = simulateProgram(firstProgram, { materialId: EXAMPLE_MATERIAL_ID });
    const secondProgram = createTutorialT3Setup2();
    const second = simulateProgram(secondProgram, {
      materialId: EXAMPLE_MATERIAL_ID,
      initialStock: StockProfile.fromOutline(part.setup2StockOutline!),
    });

    expect(first.valid).toBe(true);
    expect(first.crash).toBeNull();
    expect(firstProgram.steps.some((step) => step.kind === 'stechen' && step.operation === 'abstechen')).toBe(true);
    expect(second.valid).toBe(true);
    expect(second.crash).toBeNull();
    const measurements = measurePart(part, second.stock);
    expect(measurements.map((item) => item.status), JSON.stringify(measurements)).toEqual([
      'passend',
      'passend',
      'passend',
      'passend',
    ]);
  });
});
