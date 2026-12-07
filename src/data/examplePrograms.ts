import type { AbspanenStep, EdgeTreatment, Program, ProgramStep, StechenStep } from '../cnc/program';

type AbspanenProgram = Omit<Program, 'steps'> & { steps: AbspanenStep[] };

const noEdges = (count: number): EdgeTreatment[] =>
  Array.from({ length: count }, () => ({ mode: 'none', value: 0 }));

/**
 * Beispielprogramm „Anschlagbolzen“ (angelehnt an Tutorial T2):
 * Rohteil Ø 25 aus 11SMnPb30, fertig Ø 20 × 30 mm, nur Seite 1.
 * 1. Planfläche schruppen, 2. Ø 20 schruppen, 3. Planfläche schlichten, 4. Ø 20 schlichten.
 */
export function createAnschlagbolzen(): AbspanenProgram {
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
        edges: noEdges(3) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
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
        edges: noEdges(3) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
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
        edges: noEdges(3) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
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
        edges: noEdges(3) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
      },
    ],
  };
}

export const EXAMPLE_MATERIAL_ID = '11SMnPb30';

/** Erst schruppen (plan vor längs), dann schlichten; alles andere bleibt dahinter in seiner Folge (stabil) */
export function roughFirst(steps: readonly ProgramStep[]): ProgramStep[] {
  const rank = (s: ProgramStep) => (s.kind === 'abspanen' ? (s.machining === 'schruppen' ? (s.direction === 'plan' ? 0 : 1) : 2) : 3);
  return [...steps].map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map((x) => x.s);
}

export function createTutorialT2(): Program {
  const program: Program = createAnschlagbolzen();
  program.name = 'T2_ANSCHLAGBOLZEN';
  program.header = { ...program.header, ZI: -50, ZB: -36 };
  // erst schruppen (plan, dann längs), dann schlichten
  program.steps = roughFirst(program.steps);
  program.steps.push({
    kind: 'stechen',
    operation: 'abstechen',
    tool: 'ABSTECHER_3',
    edge: 1,
    F: 0.08,
    speedMode: 'V',
    speed: 150,
    X1: 25,
    X2: 0,
    Z0: -30,
    B: 0,
    XR: 3,
    SR: 500,
    edges: noEdges(4) as [EdgeTreatment, EdgeTreatment, EdgeTreatment, EdgeTreatment],
  } satisfies StechenStep);
  return program;
}

export function createTutorialT3Setup1(): Program {
  const base = createAnschlagbolzen();
  const program: Program = base;
  program.name = 'T3_DISTANZBOLZEN_S1';
  program.header = { ...program.header, XA: 25, ZA: 1, ZI: -60, ZB: -46 };
  program.steps = [
    { ...base.steps[0]!, X0: 27, UZ: 0 },
    {
      ...base.steps[1]!,
      X0: 25,
      X1: 20,
      Z1: -41,
      UX: 0.2,
      UZ: 0.1,
      edges: noEdges(3) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
    },
    {
      ...base.steps[3]!,
      X0: 25,
      X1: 20,
      Z1: -41,
      edges: noEdges(3) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
    },
    {
      ...base.steps[3]!,
      direction: 'laengs',
      X0: 20,
      Z0: 0,
      X1: 20,
      Z1: -1,
      edges: [
        { mode: 'chamfer', value: 1 },
        { mode: 'none', value: 0 },
        { mode: 'none', value: 0 },
      ],
    },
    {
      kind: 'stechen',
      operation: 'abstechen',
      tool: 'ABSTECHER_3',
      edge: 1,
      F: 0.08,
      speedMode: 'V',
      speed: 150,
      X1: 25,
      X2: 0,
      // 0,2 mm Aufmaß zum Planen der zweiten Seite
      Z0: -40.2,
      B: 0,
      XR: 3,
      SR: 500,
      edges: noEdges(4) as [EdgeTreatment, EdgeTreatment, EdgeTreatment, EdgeTreatment],
    },
  ];
  return program;
}

export function createTutorialT3Setup2(): Program {
  const program: Program = createAnschlagbolzen();
  program.name = 'T3_DISTANZBOLZEN_S2';
  program.header = { ...program.header, workOffset: 'G54', XA: 20, ZA: 0.2, ZI: -40, ZB: -10, XRA: 25, ZRA: 5 };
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
      X0: 20,
      Z0: 0.2,
      X1: -0.8,
      Z1: 0,
      infeed: 0,
      UX: 0,
      UZ: 0,
      // die Fase an der Außenkante macht der Planzyklus gleich mit (Kante 3)
      edges: [
        { mode: 'none', value: 0 },
        { mode: 'none', value: 0 },
        { mode: 'chamfer', value: 1 },
      ],
    },
  ];
  return program;
}
