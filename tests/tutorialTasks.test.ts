import { describe, expect, it } from 'vitest';
import { measurePart } from '../src/cnc/measurement';
import { createDefaultHeader, validateProgram, type Program, type ProgramHeader } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { measureSurfaces, surfacesForSetup } from '../src/cnc/surface';
import { dimensionsForSetup, partedPart, turnAround } from '../src/cnc/workpiece';
import { buildProgram, checkValues, describeDeviation, findStep, headerDeviations, programDone, stepDone, stepValues, type ProgramTask } from '../src/core/programTasks';
import { BOLT, CAP_1, CAP_2, SPACER_1, SPACER_2 } from '../src/data/lessons/tasks';
import { findPart } from '../src/data/parts';

/** Programmkopf, wie ihn „Neu“ mit der Zeichnung anlegt */
function header(task: ProgramTask, change: Partial<ProgramHeader> = {}): ProgramHeader {
  const zb = Number(task.header.find((f) => f.key === 'ZB')!.value);
  return { ...createDefaultHeader(), ZB: zb, ZI: zb - 20, ...change };
}

const SIDE1: readonly (readonly [string, ProgramTask])[] = [['Anschlagbolzen', BOLT], ['Distanzbolzen', SPACER_1], ['Zaunpfosten-Kappe', CAP_1]];
const SIDE2: readonly (readonly [string, ProgramTask])[] = [['Distanzbolzen', SPACER_2], ['Zaunpfosten-Kappe', CAP_2]];

describe('Musterlösungen der Lektionen', () => {
  for (const [name, task] of SIDE1) {
    it(`${name}: erste Seite wird gut`, () => {
      const part = findPart(task.partId)!;
      const XA = Number(task.header.find((f) => f.key === 'XA')!.value);
      const program = buildProgram('TEST', header(task, { XRA: XA + 6 }), task);
      expect(programDone(program, task)).toBe(true);
      const result = simulateProgram(program, { materialId: part.material });
      expect(result.issues.filter((i) => i.severity !== 'hinweis').map((i) => i.message)).toEqual([]);
      expect(result.valid).toBe(true);
      expect(result.crash).toBeNull();
      const made = partedPart(result.stock)!.stock;
      const setups = part.setup1Dimensions ? 2 : 1;
      for (const m of measurePart({ ...part, dimensions: dimensionsForSetup(part, 1, setups) }, made)) expect(`${m.dimension.label}: ${m.status} ${m.actual}`).toContain('passend');
      for (const s of measureSurfaces(surfacesForSetup(part, 1, setups), made)) expect(`${s.surface.label} ${s.ok} ${s.ra}`).toContain('true');
    });
  }

  for (const [name, task] of SIDE2) {
    it(`${name}: zweite Seite ist sauber programmiert`, () => {
      const part = findPart(task.partId)!;
      const XA = Number(task.header.find((f) => f.key === 'XA')!.value);
      const program = buildProgram('TEST', header(task, { XRA: XA + 6 }), task);
      const result = simulateProgram(program, { materialId: part.material });
      expect(result.valid).toBe(true);
      expect(result.crash).toBeNull();
      expect(validateProgram(program).filter((i) => i.severity === 'fehler')).toEqual([]);
      const made = turnAround(result.stock);
      const back = part.dimensions.find((d) => d.kind === 'chamfer' && d.id.includes('back'))!;
      expect(back).toBeDefined();
      expect(made.materialBack()).not.toBeNull();
    });
  }
});

describe('Aufgabenprüfung', () => {
  const program = (): Program => buildProgram('TEST', header(BOLT), BOLT);

  it('nennt genau das falsche Feld mit Begründung', () => {
    const p = program();
    const step = p.steps[2]!;
    if (step.kind === 'abspanen') step.X1 = 10;
    expect(stepDone(p, BOLT.steps[2]!)).toBe(false);
    const found = findStep(p, BOLT.steps[2]!)!;
    expect(found.deviations.map((d) => d.field.key)).toEqual(['X1']);
    expect(describeDeviation(found.deviations[0]!, true)).toBe('X1 (Fertig-Ø) steht auf 10, gebraucht wird 20: die Zeichnung verlangt Ø 20, und X ist immer ein Durchmesser.');
    expect(describeDeviation(found.deviations[0]!, false)).not.toContain('gebraucht wird');
  });

  it('lässt sinnvolle andere Werte gelten', () => {
    const p = program();
    for (const step of p.steps) {
      if (step.kind === 'abspanen' && step.machining === 'schruppen') Object.assign(step, { F: 0.3, speed: 200, infeed: 2 });
    }
    expect(programDone(p, BOLT)).toBe(true);
    p.header.ZB = -45;
    expect(headerDeviations(p, BOLT)).toEqual([]);
    p.header.ZB = -32;
    expect(headerDeviations(p, BOLT).map((d) => d.field.key)).toEqual(['ZB']);
  });

  it('prüft auch die Eingaben in der offenen Maske', () => {
    const task = BOLT.steps[4]!;
    const good = { tool: 'ABSTECHER_3', F: '0,08', speedMode: 'V', speed: '150', X1: '25', X2: '0', Z0: '−30', XR: '3', SR: '500' };
    expect(checkValues(task.fields, good).map((d) => d.field.key)).toEqual([]);
    expect(checkValues(task.fields, { ...good, X2: '', Z0: '-28' }).map((d) => d.field.key)).toEqual(['X2', 'Z0']);
    // feste Drehzahl ohne Reduzierung: Das Tutorial will vc mit XR/SR
    expect(checkValues(task.fields, { ...good, speedMode: 'S', speed: '900', XR: '0', SR: '0' }).map((d) => d.field.key)).toEqual(['speedMode', 'speed', 'XR', 'SR']);
  });

  it('verlangt das Abstechen am Schluss', () => {
    const p = program();
    p.steps.unshift(p.steps.pop()!);
    expect(programDone(p, BOLT)).toBe(false);
  });

  it('kennt Fasen mit Maß 0 als keine Fase', () => {
    const step = buildProgram('T', header(SPACER_1), SPACER_1).steps[3]!;
    expect(stepValues(step)).toMatchObject({ edge0Mode: 'chamfer', edge0Value: 1 });
  });
});
