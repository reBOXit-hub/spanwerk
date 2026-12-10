import { describe, expect, it } from 'vitest';
import { cornerContour, edgeCorners } from '../src/cnc/edges';
import {
  createDefaultHeader,
  createDefaultStechen,
  type AbspanenStep,
  type EdgeTreatment,
  type Program,
  type StechenStep,
} from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { StockProfile } from '../src/cnc/stock';
import { offsetContour } from '../src/cnc/toolpath';
import { EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';

const chamfer = (value = 1): EdgeTreatment => ({ mode: 'chamfer', value });
const MAT = { materialId: EXAMPLE_MATERIAL_ID };

/** Rohteil Ø 20 von Z 0 bis Z −50 */
const cylinder20 = () => StockProfile.fromOutline([{ z: 0, diameter: 20 }, { z: -50, diameter: 20 }]);

function stechen(overrides: Partial<StechenStep>): StechenStep {
  return { ...createDefaultStechen(createDefaultHeader()), X1: 20, ...overrides };
}

function run(step: AbspanenStep | StechenStep, initialStock: StockProfile): StockProfile {
  const program: Program = { name: 'TEST', header: { ...createDefaultHeader(), XA: 25, ZA: 0, ZI: -50, ZB: -45 }, steps: [step] };
  const result = simulateProgram(program, { ...MAT, initialStock });
  expect(result.crash, result.crash?.message).toBeNull();
  return result.stock;
}

describe('Lage der Fasen-/Radiusstellen', () => {
  it('Abspanen: Kante 1 vorne am Ø X1, Kante 2 Innenecke, Kante 3 Außenkante am Ø X0', () => {
    const step = { kind: 'abspanen', X0: 25, Z0: 0, X1: 20, Z1: -30 } as AbspanenStep;
    expect(edgeCorners(step).map(({ index, z, r, kind }) => ({ index, z, r, kind }))).toEqual([
      { index: 0, z: 0, r: 10, kind: 'outer' },
      { index: 1, z: -30, r: 10, kind: 'inner' },
      { index: 2, z: -30, r: 12.5, kind: 'outer' },
    ]);
  });

  it('Einstechen: vier Ecken an den Wänden bei Z0 − B und Z0', () => {
    const corners = edgeCorners(stechen({ operation: 'einstechen', X2: 15, Z0: -20, B: 6 }), 3);
    expect(corners.map(({ z, r }) => [z, r])).toEqual([[-26, 10], [-26, 7.5], [-20, 10], [-20, 7.5]]);
  });

  it('Abstechen: Teilseite bei Z0, Stangenseite eine Schneidenbreite dahinter', () => {
    const corners = edgeCorners(stechen({ operation: 'abstechen', X2: 0, Z0: -20 }), 3);
    expect(corners.map(({ z, side }) => [z, side])).toEqual([[-20, 1], [-23, -1]]);
  });

  it('Fase an einer Außenkante beginnt auf dem Ø und endet an der Wand', () => {
    const contour = cornerContour({ index: 0, z: 0, r: 10, side: -1, kind: 'outer' }, 1);
    expect(contour.start).toEqual({ z: -1, r: 10 });
    expect(contour.end).toEqual({ z: 0, r: 9 });
  });
});

describe('Fasen in der Simulation', () => {
  it('Einstechen: Nut genau B breit, alle vier Fasen 1 × 45°', () => {
    const stock = run(stechen({ operation: 'einstechen', X2: 15, Z0: -20, B: 6, edges: [chamfer(), chamfer(), chamfer(), chamfer()] }), cylinder20());
    const d = (z: number) => stock.diameterAt(z)!;
    expect(d(-27.5)).toBeCloseTo(20, 1);
    expect(d(-26.5)).toBeCloseTo(19, 1); // Außenkante links
    expect(d(-25.5)).toBeCloseTo(16, 1); // Innenecke links
    expect(d(-23)).toBeCloseTo(15, 1);
    expect(d(-20.5)).toBeCloseTo(16, 1); // Innenecke rechts
    expect(d(-19.5)).toBeCloseTo(19, 1); // Außenkante rechts
    expect(d(-18.5)).toBeCloseTo(20, 1);
  });

  it('Einstechen ohne Fasen: Nut genau zwischen Z0 − B und Z0', () => {
    const stock = run(stechen({ operation: 'einstechen', X2: 15, Z0: -20, B: 6 }), cylinder20());
    expect(stock.diameterAt(-26.05)).toBeCloseTo(20, 1);
    expect(stock.diameterAt(-25.95)).toBeCloseTo(15, 1);
    expect(stock.diameterAt(-20.05)).toBeCloseTo(15, 1);
    expect(stock.diameterAt(-19.95)).toBeCloseTo(20, 1);
  });

  it('Abstechen: Fase am Teil und an der Stange', () => {
    const stock = run(stechen({ operation: 'abstechen', X2: 0, Z0: -20, edges: [chamfer(), chamfer(), chamfer(0), chamfer(0)] }), cylinder20());
    expect(stock.diameterAt(-19.5)).toBeCloseTo(19, 1);
    expect(stock.diameterAt(-21.5)).toBeNull();
    expect(stock.diameterAt(-23.5)).toBeCloseTo(19, 1);
    expect(stock.diameterAt(-24.5)).toBeCloseTo(20, 1);
  });

  it('Planen mit Zapfen: Fasen vorne, in der Innenecke und an der Außenkante', () => {
    // vorgedreht: Zapfen Ø 10,4 bis Z −4, dahinter Ø 25,4
    const pre = StockProfile.fromOutline([
      { z: 0, diameter: 10.4 },
      { z: -4, diameter: 10.4 },
      { z: -4, diameter: 25.4 },
      { z: -50, diameter: 25.4 },
    ]);
    const step: AbspanenStep = {
      kind: 'abspanen',
      tool: 'SCHLICHTER_35',
      edge: 1,
      F: 0.1,
      speedMode: 'V',
      speed: 250,
      machining: 'schlichten',
      direction: 'plan',
      X0: 25,
      Z0: 0,
      X1: 10,
      Z1: -5,
      infeed: 1,
      UX: 0,
      UZ: 0,
      edges: [chamfer(), chamfer(), chamfer()],
    };
    const stock = run(step, pre);
    const d = (z: number) => stock.diameterAt(z)!;
    expect(d(-0.5)).toBeCloseTo(9, 1); // vordere Fase am Zapfen
    expect(d(-2.5)).toBeCloseTo(10, 1);
    expect(d(-4.5)).toBeCloseTo(11, 1); // Fase in der Innenecke
    expect(d(-5.5)).toBeCloseTo(24, 1); // Außenkante
    expect(d(-7)).toBeCloseTo(25.4, 1);
  });
});

describe('Fasen beim Planen und Abstechen', () => {
  const none: EdgeTreatment = { mode: 'none', value: 0 };
  const plan = (overrides: Partial<AbspanenStep>): AbspanenStep => ({
    kind: 'abspanen', tool: 'SCHRUPPER_80', edge: 1, F: 0.2, speedMode: 'V', speed: 200, machining: 'schruppen', direction: 'plan',
    X0: 20, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0, edges: [none, none, chamfer()], ...overrides,
  });
  const bar = (diameter: number) => StockProfile.fromOutline([{ z: 1, diameter }, { z: -50, diameter }]);
  const simulate = (step: AbspanenStep | StechenStep, diameter: number) =>
    simulateProgram({ name: 'TEST', header: { ...createDefaultHeader(), XA: 25, ZA: 1, ZI: -50, ZB: -45 }, steps: [step] }, { ...MAT, initialStock: bar(diameter) });

  it('Planen: Schruppen und Schlichten machen die Fase an Ecke 3', () => {
    for (const machining of ['schruppen', 'schlichten'] as const) {
      const { stock, crash } = simulate(plan({ machining }), 20);
      expect(crash, machining).toBeNull();
      expect(stock.diameterAt(-0.5), machining).toBeCloseTo(19, 1);
      expect(stock.diameterAt(-1.5), machining).toBeCloseTo(20, 1);
      expect(stock.faceFront()).toBeCloseTo(0, 1);
    }
  });

  it('Planen: Schruppen lässt an Fase und Fläche das Aufmaß stehen', () => {
    const { stock } = simulate(plan({ UZ: 0.2 }), 20);
    expect(stock.faceFront()).toBeCloseTo(0.2, 1);
    expect(stock.diameterAt(-0.3)).toBeCloseTo(19, 1);
  });

  it('Längs schruppen: Fase vorne und Innenecke bleiben stehen', () => {
    const laengs = { direction: 'laengs' as const, X0: 20, X1: 10, Z0: 1, Z1: -10 };
    const { stock, crash } = simulate(plan({ ...laengs, edges: [none, chamfer(2), none] }), 20);
    expect(crash).toBeNull();
    expect(stock.diameterAt(-5)).toBeCloseTo(10, 1);
    expect(stock.diameterAt(-9)!).toBeGreaterThan(11.5);
    const front = simulate(plan({ ...laengs, edges: [chamfer(), none, none] }), 20).stock;
    expect(front.diameterAt(0.5)).toBeCloseTo(9, 1);
  });

  it('Planen schruppen mit Fase: kein zusätzlicher Schnitt bis zur Mitte', () => {
    const toCenter = (step: AbspanenStep) => {
      const result = simulate(step, 20);
      expect(result.crash, result.crash?.message).toBeNull();
      // Vorschubbewegungen, die an der Drehmitte enden
      return result.toolpath!.moves.filter((m) => m.type === 'vorschub' && m.to.r < 0.5 && m.from.r > 2).length;
    };
    const deep = { Z0: 3 };
    expect(toCenter(plan({ ...deep, edges: [none, none, none] }))).toBe(3);
    expect(toCenter(plan({ ...deep }))).toBe(3);
    const { stock } = simulate(plan({ ...deep }), 20);
    expect(stock.faceFront()).toBeCloseTo(0, 1);
    expect(stock.diameterAt(-0.5)).toBeCloseTo(19, 1);
  });

  it('Längs schruppen mit Fase an der Schulter: kein zusätzlicher Durchgang über die ganze Länge', () => {
    const laengs = { direction: 'laengs' as const, X0: 20, X1: 14, Z0: 1, Z1: -10, infeed: 1 };
    const passes = (step: AbspanenStep) => {
      const result = simulate(step, 20);
      expect(result.crash, result.crash?.message).toBeNull();
      // lange Vorschubwege in Z (Schnitte über die Länge)
      return result.toolpath!.moves.filter((m) => m.type === 'vorschub' && m.from.z - m.to.z > 5).length;
    };
    expect(passes(plan({ ...laengs, edges: [none, none, none] }))).toBe(3);
    expect(passes(plan({ ...laengs, edges: [none, chamfer(), chamfer()] }))).toBe(3);
    const { stock } = simulate(plan({ ...laengs, edges: [none, chamfer(), chamfer()] }), 20);
    expect(stock.diameterAt(-5)).toBeCloseTo(14, 1);
    expect(stock.diameterAt(-9.5)).toBeCloseTo(15, 1);
    expect(stock.diameterAt(-10.5)).toBeCloseTo(19, 1);
  });

  it('Abstechen: ein paar Hundertstel Übermaß sind kein Crash mehr', () => {
    const step = stechen({ operation: 'abstechen', X2: 0, Z0: -20, edges: [chamfer(), chamfer(), none, none] });
    for (const diameter of [20, 20.05, 20.2]) {
      const { stock, crash } = simulate(step, diameter);
      expect(crash, String(diameter)).toBeNull();
      expect(stock.diameterAt(-19.5)).toBeCloseTo(19, 1);
      expect(stock.diameterAt(-23.5)).toBeCloseTo(19, 1);
    }
    expect(simulate(step, 25).crash?.kind).toBe('eilgang');
  });

  it('warnt, wenn die Fase in der Luft liegt oder es die Ecke nicht gibt', () => {
    const texts = (step: AbspanenStep | StechenStep) => simulate(step, 20).issues.filter((i) => i.severity === 'warnung').map((i) => i.message).join(' ');
    expect(texts(plan({}))).not.toContain('Ecke');
    expect(texts(plan({ X0: 23 }))).toContain('Setz X0 auf 20');
    expect(texts(plan({ edges: [chamfer(), none, none] }))).toContain('Ecke 1 gibt es hier nicht');
    const part = (X1: number) => stechen({ operation: 'abstechen', X1, X2: 0, Z0: -20, edges: [chamfer(), none, none, none] });
    expect(texts(part(20))).not.toContain('Luft');
    expect(texts(part(25))).toContain('Setz X1 auf 20');
  });
});

describe('Schneidenradiuskorrektur', () => {
  it('versetzt eine Planfläche um rε und läuft an der Außenecke im Bogen herum', () => {
    const path = offsetContour([{ z: 0, r: 20 }, { z: 0, r: 5 }, { z: 10, r: 5 }], 0.5, 1);
    expect(path[0]).toEqual({ z: 0.5, r: 20 });
    // Innenecke: Schnittpunkt der versetzten Geraden
    expect(path[1]!.z).toBeCloseTo(0.5, 9);
    expect(path[1]!.r).toBeCloseTo(5.5, 9);
    expect(path[path.length - 1]).toEqual({ z: 10, r: 5.5 });
  });

  it('fährt an einer Außenecke einen Bogen mit Radius rε um die Ecke', () => {
    const path = offsetContour([{ z: -10, r: 5 }, { z: 0, r: 5 }, { z: 0, r: 0 }], 0.5, 1);
    for (const p of path.slice(1, -1)) {
      const distance = Math.hypot(p.z - 0, p.r - 5);
      if (p.z > 0 && p.r > 5) expect(distance).toBeCloseTo(0.5, 9);
    }
    expect(path[path.length - 1]).toEqual({ z: 0.5, r: 0 });
  });
});

describe('Einstechen schruppen und schlichten', () => {
  const groove = (overrides: Partial<StechenStep>): StechenStep =>
    stechen({ operation: 'einstechen', X1: 20, X2: 15, Z0: -20, B: 6, UX: 0.2, UZ: 0.2, infeed: 0, machining: 'schruppen', ...overrides });
  const header = { ...createDefaultHeader(), XA: 25, ZA: 0, ZI: -50, ZB: -45 };
  const simulate = (steps: StechenStep[]) => simulateProgram({ name: 'TEST', header, steps }, { ...MAT, initialStock: cylinder20() });

  it('Schruppen lässt an Grund und Wänden das Aufmaß stehen', () => {
    const { stock, crash } = simulate([groove({})]);
    expect(crash).toBeNull();
    expect(stock.diameterAt(-23)).toBeCloseTo(15.4, 1);
    expect(stock.diameterAt(-20.1)).toBeCloseTo(20, 1);
    expect(stock.diameterAt(-20.3)).toBeCloseTo(15.4, 1);
    expect(stock.diameterAt(-25.9)).toBeCloseTo(20, 1);
  });

  it('Schlichten bringt Wände und Grund auf Fertigmaß, auch mit Fasen', () => {
    const chamfers = { edges: [chamfer(0.5), chamfer(0.5), chamfer(0.5), chamfer(0.5)] as StechenStep['edges'] };
    const { stock, crash } = simulate([groove(chamfers), groove({ ...chamfers, machining: 'schlichten' })]);
    expect(crash, crash?.message).toBeNull();
    expect(stock.diameterAt(-23)).toBeCloseTo(15, 1);
    expect(stock.diameterAt(-20.6)).toBeCloseTo(15, 1);
    expect(stock.diameterAt(-25.4)).toBeCloseTo(15, 1);
    // Fasen außen an beiden Kanten
    expect(stock.diameterAt(-19.75)).toBeCloseTo(19.5, 1);
    expect(stock.diameterAt(-26.25)).toBeCloseTo(19.5, 1);
    expect(stock.diameterAt(-18)).toBeCloseTo(20, 1);
  });

  it('Tiefe je Stich: dazwischen kurz zurück zum Spanbrechen', () => {
    const plunges = (infeed: number) => simulate([groove({ infeed, B: 3.4 })]).toolpath!.moves.filter((m) => m.type === 'eilgang' && Math.abs(m.to.r - m.from.r - 0.5) < 1e-6).length;
    expect(plunges(0)).toBe(0);
    expect(plunges(1)).toBe(2);
  });

  it('ältere Einstiche ohne Bearbeitung stechen wie bisher in einem Zug auf Maß', () => {
    const old = groove({});
    delete old.machining;
    delete old.UX;
    delete old.UZ;
    delete old.infeed;
    const { stock } = simulate([old]);
    expect(stock.diameterAt(-23)).toBeCloseTo(15, 1);
  });
});
