import { afterEach, describe, expect, it, vi } from 'vitest';
import { speedUnit } from '../src/ui/TestbenchUI';
import { createDefaultTestbenchState, createTutorialPrograms } from '../src/core/programStore';
import { loadTestbench } from '../src/ui/testbenchStorage';

describe('Umstieg auf echte Spannbacken (M3)', () => {
  it('spannt unveränderte alte Tutorial-Programme weiter aus', () => {
    const programs = createTutorialPrograms();
    const t2 = programs.find((file) => file.id === 't2-anschlagbolzen')!;
    Object.assign(t2.program.header, { ZB: -32, ZI: -40 });
    const s1 = programs.find((file) => file.id === 't3-distanzbolzen-s1')!.program;
    Object.assign(s1.header, { ZB: -42, ZI: -45 });
    for (const step of s1.steps) {
      if (step.kind === 'stechen') step.Z0 = -40;
      else if (step.kind === 'abspanen' && step.Z1 === -41) step.Z1 = -40;
    }
    const saved = JSON.stringify({ ...createDefaultTestbenchState(), managerPrograms: programs });
    vi.stubGlobal('window', { localStorage: { getItem: () => saved } });
    const loaded = loadTestbench()!.managerPrograms.find((file) => file.id === 't2-anschlagbolzen')!;
    expect(loaded.program.header).toMatchObject({ ZB: -36, ZI: -50 });
    const newS1 = loadTestbench()!.managerPrograms.find((file) => file.id === 't3-distanzbolzen-s1')!.program;
    expect(newS1).toEqual(createTutorialPrograms().find((file) => file.id === 't3-distanzbolzen-s1')!.program);
  });
});

describe('Testbench-Programmverwaltung', () => {
  it('stellt T2 und T3 im Tutorialordner bereit und startet mit T2', () => {
    const state = createDefaultTestbenchState();

    expect(state.managerPrograms.map((file) => file.program.name)).toEqual([
      'T2_ANSCHLAGBOLZEN',
      'T3_DISTANZBOLZEN_S1',
      'T3_DISTANZBOLZEN_S2',
    ]);
    expect(state.activeProgramId).toBe('t2-anschlagbolzen');
  });
});

describe('Einheit des Drehzahlfelds', () => {
  it('wechselt passend zwischen fester Drehzahl S und Schnittgeschwindigkeit V', () => {
    expect(speedUnit('S')).toBe('1/min');
    expect(speedUnit('V')).toBe('m/min');
  });
});

describe('Migration gespeicherter Programme', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('überführt alte Gerade- und Abstichschritte ins neue Zyklusmodell', () => {
    const oldProgram = {
      name: 'Altes Tutorialprogramm',
      header: {
        unit: 'mm',
        workOffset: 'G54',
        blank: 'zylinder',
        XA: 25,
        XI: 0,
        ZA: 1,
        ZI: -40,
        ZB: -32,
        retract: 'einfach',
        XRA: 30,
        ZRA: 5,
        XT: 100,
        ZT: 50,
        SC: 1,
        S1: 3000,
      },
      steps: [
        {
          kind: 'abspanen',
          tool: 'SCHLICHTER_35',
          edge: 1,
          F: 0.1,
          speedMode: 'V',
          speed: 200,
          machining: 'schlichten',
          direction: 'gerade',
          X0: 20,
          Z0: 0,
          X1: 18,
          Z1: -1,
          infeed: 0,
          UX: 0,
          UZ: 0,
        },
        {
          kind: 'abspanen',
          tool: 'ABSTECHER_3',
          edge: 1,
          F: 0.08,
          speedMode: 'S',
          speed: 900,
          machining: 'schlichten',
          direction: 'abstechen',
          X0: 25,
          Z0: -30,
          X1: 0,
          Z1: -30,
          infeed: 0,
          UX: 0,
          UZ: 0,
        },
      ],
    };
    const saved = JSON.stringify({
      program: oldProgram,
      materialId: '11SMnPb30',
      partId: 'anschlagbolzen',
      setup: 1,
      tutorial: true,
    });
    vi.stubGlobal('window', {
      localStorage: { getItem: () => saved },
    });

    const state = loadTestbench();
    expect(state?.program.steps[0]).toMatchObject({
      kind: 'abspanen',
      direction: 'laengs',
      edges: [
        { mode: 'chamfer', value: 1 },
        { mode: 'none', value: 0 },
        { mode: 'none', value: 0 },
      ],
    });
    expect(state?.program.steps[1]).toMatchObject({
      kind: 'stechen',
      operation: 'abstechen',
      X1: 25,
      X2: 0,
      Z0: -30,
      B: 0,
    });
  });
});

describe('T2 in der Reihenfolge „erst schruppen, dann schlichten“', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('legt T2 so an und stellt die alte Reihenfolge „plan fertig, dann längs“ um', () => {
    const order = (steps: readonly { kind: string; direction?: string; machining?: string }[]) => steps.slice(0, 4).map((s) => `${s.direction}-${s.machining}`);
    const fresh = createTutorialPrograms().find((f) => f.id === 't2-anschlagbolzen')!;
    expect(order(fresh.program.steps as never)).toEqual(['plan-schruppen', 'laengs-schruppen', 'plan-schlichten', 'laengs-schlichten']);
    const programs = createTutorialPrograms();
    const t2 = programs.find((f) => f.id === 't2-anschlagbolzen')!;
    const [a, b, c, d, e] = t2.program.steps;
    t2.program.steps = [a!, c!, b!, d!, e!];
    const saved = JSON.stringify({ ...createDefaultTestbenchState(), managerPrograms: programs });
    vi.stubGlobal('window', { localStorage: { getItem: () => saved } });
    const loaded = loadTestbench()!.managerPrograms.find((f) => f.id === 't2-anschlagbolzen')!;
    expect(order(loaded.program.steps as never)).toEqual(['plan-schruppen', 'laengs-schruppen', 'plan-schlichten', 'laengs-schlichten']);
  });
});
