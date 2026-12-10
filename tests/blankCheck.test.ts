import { describe, expect, it } from 'vitest';
import { blankHints } from '../src/cnc/blankCheck';
import { createDefaultHeader, createDefaultStechen, type Program } from '../src/cnc/program';

const program = (header: Partial<Program['header']>, parting = false): Program => ({
  name: 'T',
  header: { ...createDefaultHeader(), ...header },
  steps: parting ? [createDefaultStechen(createDefaultHeader(), 'abstechen')] : [],
});

describe('Rohteil im Programmkopf', () => {
  it('weist darauf hin, wenn XA nicht zum Material an der Maschine passt', () => {
    const hints = blankHints(program({ XA: 25 }, true), { supplyDiameter: 30, half: null });
    expect(hints).toHaveLength(1);
    expect(hints[0]).toMatchObject({ severity: 'hinweis', field: 'XA' });
    expect(hints[0]!.message).toContain('Ø 30');
    expect(blankHints(program({ XA: 30 }, true), { supplyDiameter: 30, half: null })).toEqual([]);
    // freies Programm oder kein Material: nichts zu vergleichen
    expect(blankHints(program({ XA: 25 }, true), { supplyDiameter: null, half: null })).toEqual([]);
  });

  it('verlangt in der 2. Spannung ein Rohteil so lang und so dick wie das Halbteil', () => {
    const half = { length: 40.2, diameter: 20 };
    const wrong = blankHints(program({ XA: 25, ZA: 0.2, ZI: -40 + 20 }), { supplyDiameter: 25, half });
    expect(wrong.map((h) => h.field).sort()).toEqual(['XA', 'ZI']);
    expect(wrong.find((h) => h.field === 'ZI')!.message).toMatch(/ZI auf [−-]40\b/);
    expect(blankHints(program({ XA: 20, ZA: 0.2, ZI: -40 }), { supplyDiameter: 25, half })).toEqual([]);
  });

  it('mit Abstich ist es wieder die 1. Spannung: Dann zählt das Material', () => {
    const half = { length: 40.2, diameter: 20 };
    const hints = blankHints(program({ XA: 25 }, true), { supplyDiameter: 25, half });
    expect(hints).toEqual([]);
  });
});
