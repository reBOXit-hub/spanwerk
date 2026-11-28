import type { Program } from '../cnc/program';

/**
 * Beispielprogramm „Anschlagbolzen“ (angelehnt an Tutorial T2):
 * Rohteil Ø 25 aus 11SMnPb30, fertig Ø 20 × 30 mm, nur Seite 1.
 * 1. Planfläche schruppen, 2. Ø 20 schruppen, 3. Planfläche schlichten, 4. Ø 20 schlichten.
 */
export function createAnschlagbolzen(): Program {
  return {
    name: 'ANSCHLAGBOLZEN_S1',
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
        tool: 'SCHRUPPER_80',
        edge: 1,
        F: 0.25,
        speedMode: 'V',
        speed: 220,
        machining: 'schruppen',
        direction: 'plan',
        X0: 27,
        Z0: 1,
        X1: -1.6,
        Z1: 0,
        infeed: 2,
        UX: 0,
        UZ: 0.1,
      },
      {
        kind: 'abspanen',
        tool: 'SCHRUPPER_80',
        edge: 1,
        F: 0.3,
        speedMode: 'V',
        speed: 220,
        machining: 'schruppen',
        direction: 'laengs',
        X0: 25,
        Z0: 0,
        X1: 20,
        Z1: -30,
        infeed: 2,
        UX: 0.2,
        UZ: 0.1,
      },
      {
        kind: 'abspanen',
        tool: 'SCHLICHTER_35',
        edge: 1,
        F: 0.1,
        speedMode: 'V',
        speed: 260,
        machining: 'schlichten',
        direction: 'plan',
        X0: 27,
        Z0: 1,
        X1: -0.8,
        Z1: 0,
        infeed: 0,
        UX: 0,
        UZ: 0,
      },
      {
        kind: 'abspanen',
        tool: 'SCHLICHTER_35',
        edge: 1,
        F: 0.1,
        speedMode: 'V',
        speed: 260,
        machining: 'schlichten',
        direction: 'laengs',
        X0: 25,
        Z0: 0,
        X1: 20,
        Z1: -30,
        infeed: 0,
        UX: 0,
        UZ: 0,
      },
    ],
  };
}

export const EXAMPLE_MATERIAL_ID = '11SMnPb30';

export function createTutorialT2(): Program {
  const program = createAnschlagbolzen();
  program.name = 'T2_ANSCHLAGBOLZEN';
  program.header = { ...program.header, ZI: -40, ZB: -32 };
  program.steps.push({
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
  });
  return program;
}

export function createTutorialT3Setup1(): Program {
  const program = createAnschlagbolzen();
  program.name = 'T3_DISTANZBOLZEN_S1';
  program.header = { ...program.header, XA: 25, ZA: 1, ZI: -45, ZB: -42 };
  program.steps = [
    { ...program.steps[0]!, X0: 27 },
    {
      ...program.steps[1]!,
      X0: 25,
      X1: 20,
      Z1: -40,
      UX: 0.2,
      UZ: 0.1,
    },
    {
      ...program.steps[3]!,
      X0: 25,
      X1: 20,
      Z1: -40,
    },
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
      Z0: -1,
      X1: 18,
      Z1: 0,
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
      Z0: -40,
      X1: 0,
      Z1: -40,
      infeed: 0,
      UX: 0,
      UZ: 0,
    },
  ];
  return program;
}

export function createTutorialT3Setup2(): Program {
  const program = createAnschlagbolzen();
  program.name = 'T3_DISTANZBOLZEN_S2';
  program.header = { ...program.header, XA: 20, ZA: 0, ZI: -40, ZB: -39, XRA: 25, ZRA: 5 };
  program.steps = [
    {
      kind: 'abspanen',
      tool: 'SCHLICHTER_35',
      edge: 1,
      F: 0.1,
      speedMode: 'V',
      speed: 200,
      machining: 'schlichten',
      direction: 'plan',
      X0: 22,
      Z0: 0.2,
      X1: -0.8,
      Z1: 0,
      infeed: 0,
      UX: 0,
      UZ: 0,
    },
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
      Z0: -1,
      X1: 18,
      Z1: 0,
      infeed: 0,
      UX: 0,
      UZ: 0,
    },
  ];
  return program;
}
