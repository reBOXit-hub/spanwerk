import { describe, expect, it } from 'vitest';
import { copySteps, insertSteps, markedRange, removeSteps } from '../src/cnc/programEdit';
import type { AbspanenStep } from '../src/cnc/program';
import { createAnschlagbolzen } from '../src/data/examplePrograms';
import { cleanProgramName, freeCopyName } from '../src/cnc/programLibrary';

const steps = createAnschlagbolzen().steps.filter((step): step is AbspanenStep => step.kind === 'abspanen'); // 4 Schritte

describe('Arbeitsplan bearbeiten', () => {
  it('markiert den Bereich zwischen Anker und Cursor, in beide Richtungen', () => {
    expect(markedRange(1, 3, 4)).toEqual([1, 2, 3]);
    expect(markedRange(3, 1, 4)).toEqual([1, 2, 3]);
    expect(markedRange(2, 2, 4)).toEqual([2]);
  });

  it('Programmkopf und Programmende werden nie mitmarkiert', () => {
    expect(markedRange(-1, 1, 4)).toEqual([0, 1]);
    expect(markedRange(2, 4, 4)).toEqual([2, 3]);
    expect(markedRange(-1, -1, 4)).toEqual([]);
  });

  it('Kopieren liefert unabhängige Kopien in Programmreihenfolge', () => {
    const copy = copySteps(steps, [2, 0]).filter((step): step is AbspanenStep => step.kind === 'abspanen');
    expect(copy.map((s) => s.direction)).toEqual([steps[0]!.direction, steps[2]!.direction]);
    copy[0]!.X0 = 999;
    expect(steps[0]!.X0).not.toBe(999);
  });

  it('Löschen entfernt genau die markierten Schritte', () => {
    const rest = removeSteps(steps, [1, 2]);
    expect(rest).toEqual([steps[0], steps[3]]);
    expect(steps).toHaveLength(4);
  });

  it('Einfügen setzt Kopien an der richtigen Stelle ein', () => {
    const clip = copySteps(steps, [3]);
    const result = insertSteps(steps, 1, clip);
    expect(result).toHaveLength(5);
    expect(result[1]).toEqual(steps[3]);
    expect(result[1]).not.toBe(clip[0]);
    expect(insertSteps(steps, 99, clip)).toHaveLength(5);
  });

  it('Ausschneiden und an anderer Stelle einfügen verschiebt Schritte', () => {
    const clip = copySteps(steps, [0, 1]);
    const moved = insertSteps(removeSteps(steps, [0, 1]), 2, clip);
    expect(moved).toEqual([steps[2], steps[3], steps[0], steps[1]]);
  });
});

describe('Programm-Manager: Name beim Einfügen', () => {
  it('schlägt wie im Explorer NAME(1), NAME(2) … vor', () => {
    const names = new Set(['BOLZEN', 'BOLZEN(1)']);
    expect(freeCopyName('BOLZEN', (n) => names.has(n))).toBe('BOLZEN(2)');
    expect(freeCopyName('WELLE', () => false)).toBe('WELLE(1)');
    // aus einer Kopie wird nicht NAME(1)(1)
    expect(freeCopyName('BOLZEN(1)', (n) => names.has(n))).toBe('BOLZEN(2)');
    // bleibt bei 24 Zeichen
    expect(freeCopyName('A'.repeat(24), () => false)).toBe(`${'A'.repeat(21)}(1)`);
  });

  it('lässt Klammern im Namen stehen', () => {
    expect(cleanProgramName('Bolzen (1)')).toBe('BOLZEN_(1)');
    expect(cleanProgramName('kappe(2)')).toBe('KAPPE(2)');
  });
});
