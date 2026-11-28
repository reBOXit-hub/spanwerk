import { afterEach, describe, expect, it, vi } from 'vitest';
import { speedUnit } from '../src/ui/TestbenchUI';
import { createDefaultTestbenchState, loadTestbench } from '../src/ui/testbenchStorage';

describe('Testbench-Programmverwaltung', () => {
  it('stellt T1 bis T3 im Tutorialordner bereit und startet mit T2', () => {
    const state = createDefaultTestbenchState();

    expect(state.managerPrograms.map((file) => file.program.name)).toEqual([
      'T1_PROBESTUECK_JOG',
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
