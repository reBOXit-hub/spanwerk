import { describe, expect, it } from 'vitest';
import {
  createDefaultHeader,
  createDefaultStechen,
  validateProgram,
  type AbspanenStep,
  type Program,
  type StechenStep,
} from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { highestPointAt, lowestPointAt, StockProfile } from '../src/cnc/stock';
import { buildToolShape, circleShape } from '../src/cnc/toolShape';
import { TOOL_CATALOG } from '../src/data/tools';
import { generateToolpath, splitCuts } from '../src/cnc/toolpath';
import { createAnschlagbolzen, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';

const MAT = { materialId: EXAMPLE_MATERIAL_ID };

function roughLongStep(overrides: Partial<AbspanenStep> = {}): AbspanenStep {
  return {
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
    UX: 0,
    UZ: 0,
    edges: [
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
    ],
    ...overrides,
  };
}

function programWith(...steps: AbspanenStep[]): Omit<Program, 'steps'> & { steps: AbspanenStep[] } {
  return { name: 'TEST', header: { ...createDefaultHeader(), ZA: 0 }, steps };
}

function stechenProgram(...steps: StechenStep[]): Program {
  return { name: 'TEST', header: createDefaultHeader(), steps };
}

describe('Materialmodell', () => {
  it('tiefster Punkt eines waagerecht fahrenden Kreises ist Mittelpunkt minus Radius', () => {
    expect(lowestPointAt(-5, { z: 0, r: 10 }, { z: -10, r: 10 }, 0.8)).toBeCloseTo(9.2, 12);
  });

  it('am Ende der Bahn bildet der Kreis eine Rundung', () => {
    // Mittelpunkt endet bei z = 0, 0,4 links davon liegt die Kreiskante höher
    const e = lowestPointAt(-0.4, { z: 10, r: 10 }, { z: 0, r: 10 }, 0.8);
    expect(e).toBeCloseTo(10 - Math.sqrt(0.64 - 0.16), 12);
    expect(lowestPointAt(-0.9, { z: 10, r: 10 }, { z: 0, r: 10 }, 0.8)).toBeNull();
  });

  it('schräge Bahn: tiefster Punkt liegt um rε·√(1+k²) unter der Mittelpunktbahn', () => {
    const k = 0.5;
    const e = lowestPointAt(5, { z: 0, r: 10 }, { z: 10, r: 10 + 10 * k }, 1);
    expect(e).toBeCloseTo(10 + 5 * k - Math.sqrt(1 + k * k), 12);
  });

  it('ein Schnitt mit dem Schrupper trägt bis zur Schneidenecke ab', () => {
    const stock = new StockProfile(-20, 0, 12.5, 0);
    stock.sweep({ z: 5, r: 10.8 }, { z: -10 + 0.8, r: 10.8 }, buildToolShape(TOOL_CATALOG.get('SCHRUPPER_80')!));
    expect(stock.outerRadiusAt(-5)).toBeCloseTo(10, 9);
    expect(stock.outerRadiusAt(-15)).toBeCloseTo(12.5, 9);
  });

  it('höchster Punkt des fahrenden Kreises ist Mittelpunkt plus Radius', () => {
    expect(highestPointAt(-5, { z: 0, r: 10 }, { z: -10, r: 10 }, 0.8)).toBeCloseTo(10.8, 12);
    const k = 0.5;
    expect(highestPointAt(5, { z: 0, r: 10 }, { z: 10, r: 15 }, 1)).toBeCloseTo(10 + 5 * k + Math.sqrt(1 + k * k), 12);
  });

  it('ein Schnitt unterhalb der Oberkante lässt oben Material stehen (Hinterschnitt)', () => {
    const stock = new StockProfile(-20, 0, 12.5, 0);
    stock.sweep({ z: 5, r: 10 }, { z: -10, r: 10 }, circleShape(0.5));
    expect(stock.intervalsAt(stock.indexAt(-5))).toEqual([0, 9.5, 10.5, 12.5]);
    expect(stock.outerRadiusAt(-5)).toBe(12.5);
  });
});

describe('Werkzeugform', () => {
  const shape = buildToolShape(TOOL_CATALOG.get('SCHRUPPER_80')!);

  it('die Schneiden berühren die Schneidenrundung', () => {
    for (const p of [shape.cutting[0]!, shape.cutting[3]!]) {
      expect(Math.hypot(p.z, p.r)).toBeCloseTo(0.8, 9);
    }
  });

  it('die Hauptschneide ist so lang wie die nutzbare Schneidenlänge', () => {
    const [, , A, t1] = shape.cutting;
    const tangentToCorner = 0.8 / Math.tan((40 * Math.PI) / 180);
    expect(Math.hypot(A!.z - t1!.z, A!.r - t1!.r) + tangentToCorner).toBeCloseTo(8, 9);
  });

  it('bis zur Schneidenlänge wird zerspant, darüber fährt der Halter ins Material', () => {
    const tief = new StockProfile(-20, 0, 12.5, 0);
    // Schneidenecke 5 mm unter der Oberfläche: geht
    const ok = tief.sweep({ z: 3, r: 7.5 + 0.8 }, { z: -10, r: 7.5 + 0.8 }, shape);
    expect(ok.bodyContact).toBe(0);
    expect(ok.maxDepth).toBeCloseTo(5, 6);
    // 10 mm unter der Oberfläche: Halter im Material
    const zuTief = new StockProfile(-20, 0, 12.5, 0);
    expect(zuTief.sweep({ z: 3, r: 2.5 + 0.8 }, { z: -10, r: 2.5 + 0.8 }, shape).bodyContact).toBeGreaterThan(1);
  });
});

describe('Werkzeugbahn', () => {
  it('teilt die Zustellung in gleich große Schnitte', () => {
    expect(splitCuts(2.3, 2)).toEqual([1.15, 2.3]);
    expect(splitCuts(4, 2)).toEqual([2, 4]);
    expect(splitCuts(0, 2)).toEqual([]);
  });

  it('Schruppen längs: Schnitte mit Schneidenradiuskorrektur und Schlichtaufmaß', () => {
    const program = programWith(roughLongStep({ UX: 0.2, UZ: 0.1 }));
    const path = generateToolpath(program);
    const cuts = path.moves.filter((m) => m.type === 'vorschub' && m.from.r === m.to.r);
    // Ø 25 → Ø 20 + 2 × 0,2: radial 2,3 mm in zwei Schnitten zu 1,15 mm
    expect(cuts.map((m) => m.to.r)).toEqual([12.5 - 1.15 + 0.8, 12.5 - 2.3 + 0.8]);
    // Ende jedes Schnitts: Z1 + UZ + rε
    for (const c of cuts) expect(c.to.z).toBeCloseTo(-30 + 0.1 + 0.8, 9);
  });

  it('beginnt und endet am Werkzeugwechselpunkt und wechselt das Werkzeug einmal', () => {
    const program = programWith(roughLongStep());
    const path = generateToolpath(program);
    const h = program.header;
    expect(path.moves[0]?.from).toEqual({ z: h.ZT, r: h.XT / 2 });
    expect(path.moves.at(-1)?.to).toEqual({ z: h.ZT, r: h.XT / 2 });
    expect(path.toolChanges).toHaveLength(1);
  });
});

describe('Programmprüfung', () => {
  it('das Beispielprogramm ist fehlerfrei', () => {
    const issues = validateProgram(createAnschlagbolzen());
    expect(issues.filter((i) => i.severity === 'fehler')).toEqual([]);
  });

  it('erkennt vertauschte Durchmesser und negative Werte', () => {
    const issues = validateProgram(programWith(roughLongStep({ X1: 30, infeed: 0, UX: -1 })));
    const fields = issues.filter((i) => i.severity === 'fehler').map((i) => i.field);
    expect(fields).toContain('X1');
    expect(fields).toContain('D');
    expect(fields).toContain('UX');
  });

  it('erkennt einen Bohrer im Abspanzyklus', () => {
    const issues = validateProgram(programWith(roughLongStep({ tool: 'BOHRER_8' })));
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'T')).toBe(true);
  });

  it('erkennt eine Rückzugsebene im Rohteil', () => {
    const program = programWith(roughLongStep());
    program.header.XRA = 20;
    const issues = validateProgram(program);
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'XRA')).toBe(true);
  });

  it('meldet Abspanen hinter ZB', () => {
    const issues = validateProgram(programWith(roughLongStep({ Z1: -32.1 })));
    expect(issues.some((issue) => issue.severity === 'fehler' && issue.field === 'Z1' && issue.message.includes('ZB'))).toBe(true);
  });

  it('erlaubt Abstechen genau bis ZB, prüft aber den Schneidenüberstand dahinter', () => {
    const width = TOOL_CATALOG.get('ABSTECHER_3')!.cuttingWidth;
    const atLimit = createDefaultStechen(createDefaultHeader());
    atLimit.Z0 = createDefaultHeader().ZB + width;
    expect(validateProgram(stechenProgram(atLimit)).filter((issue) => issue.severity === 'fehler')).toEqual([]);

    const behindLimit = createDefaultStechen(createDefaultHeader());
    behindLimit.Z0 = createDefaultHeader().ZB;
    expect(validateProgram(stechenProgram(behindLimit)).some(
      (issue) => issue.severity === 'fehler' && issue.field === 'Z0' && issue.message.includes('ZB'),
    )).toBe(true);
  });

  it('weist zu schmale Einstiche zurück und erlaubt mindestens Schneidenbreite', () => {
    const header = createDefaultHeader();
    const width = TOOL_CATALOG.get('ABSTECHER_3')!.cuttingWidth;
    const narrow = createDefaultStechen(header, 'einstechen');
    narrow.X2 = 15;
    narrow.Z0 = -20;
    narrow.B = width - 0.1;
    expect(validateProgram(stechenProgram(narrow)).some(
      (issue) => issue.severity === 'fehler' && issue.field === 'B' && issue.message.includes('schmaler'),
    )).toBe(true);

    const exact = createDefaultStechen(header, 'einstechen');
    exact.X2 = 15;
    exact.Z0 = -20;
    exact.B = width;
    // so schmal wie die Schneide: kein Platz für Aufmaß an den Wänden, also in einem Zug
    expect(validateProgram(stechenProgram(exact)).some((issue) => issue.severity === 'fehler' && issue.field === 'UZ')).toBe(true);
    exact.UZ = 0;
    expect(validateProgram(stechenProgram(exact)).filter((issue) => issue.severity === 'fehler')).toEqual([]);

    exact.Z0 = header.ZB + width - 0.1;
    expect(validateProgram(stechenProgram(exact)).some(
      (issue) => issue.severity === 'fehler' && issue.field === 'B' && issue.message.includes('ZB'),
    )).toBe(true);
  });
});

describe('Simulation Anschlagbolzen (Testprogramm M1)', () => {
  const result = simulateProgram(createAnschlagbolzen(), MAT);
  const part = result.stock;

  it('läuft ohne Fehler und ohne Crash durch', () => {
    expect(result.valid).toBe(true);
    expect(result.crash).toBeNull();
    expect(result.issues.filter((i) => i.severity !== 'hinweis')).toEqual([]);
  });

  it('erzeugt Ø 20 von Z 0 bis kurz vor die Schulter', () => {
    for (const z of [-0.005, -5, -15, -29]) {
      expect(part.diameterAt(z)).toBeCloseTo(20, 6);
    }
  });

  it('lässt hinter der Schulter den Rohteil-Ø 25 stehen', () => {
    for (const z of [-30.1, -35, -39.9]) {
      expect(part.diameterAt(z)).toBeCloseTo(25, 6);
    }
  });

  it('die Planfläche liegt genau bei Z 0, davor ist kein Material mehr', () => {
    expect(part.diameterAt(0.005)).toBeNull();
    expect(part.diameterAt(0.5)).toBeNull();
    // auch in der Drehmitte kein Butzen, weil bis X −2·rε plangedreht wurde
    expect(part.outerRadiusAt(0.005)).toBeNull();
  });

  it('in der Innenecke bleibt der Eckenradius 0,4 des Schlichters stehen', () => {
    // Mittelpunkt der Rundung bei Z −29,6 / R 10,4
    const z = -29.8;
    const expected = 10.4 - Math.sqrt(0.16 - (z + 29.6) ** 2);
    expect(part.outerRadiusAt(part.zAt(part.indexAt(z)))).toBeCloseTo(
      10.4 - Math.sqrt(0.16 - (part.zAt(part.indexAt(z)) + 29.6) ** 2),
      6,
    );
    expect(part.outerRadiusAt(z)).toBeCloseTo(expected, 2);
  });

  it('die schräge Wand vom Schruppen an der Schulter ist nach dem Schlichten weg', () => {
    for (let z = -30.2; z < -28.5; z += 0.05) {
      expect(part.intervalsAt(part.indexAt(z))).toHaveLength(2);
    }
  });

  it('berechnet Zeiten und Rautiefe', () => {
    expect(result.totalTime).toBeGreaterThan(0);
    expect(result.moveTimes).toHaveLength(result.toolpath?.moves.length ?? -1);
    const finish = result.steps[3];
    // Schlichten mit f = 0,1 und rε = 0,4
    expect(finish?.roughness).toBeCloseTo(3.125, 6);
    // Hauptzeit des Schlichtschnitts Ø 20 über 31 mm: n = 260·1000/(π·20), th = L/(n·f)
    expect(finish?.cuttingTime).toBeGreaterThan(31 / ((260 * 1000) / (Math.PI * 20)) / 0.1);
  });

  it('die Schnittleistung bleibt unter 7,5 kW', () => {
    for (const s of result.steps) expect(s.maxPower).toBeLessThan(7.5);
    expect(result.steps[1]?.maxAp).toBeCloseTo(1.15, 2);
  });
});

describe('Fehler sind Lehrer', () => {
  it('Startpunkt im Rohteil führt zum Crash im Eilgang', () => {
    // Z0 = −10, obwohl das Material bis Z 0 voll steht
    const result = simulateProgram(programWith(roughLongStep({ Z0: -10 })), MAT);
    expect(result.crash).not.toBeNull();
    expect(result.crash?.stepIndex).toBe(0);
    expect(result.crash?.message).toContain('Eilgang');
    // Erster Kontakt: Schneide trifft den Außendurchmesser Ø 25
    expect(result.crash!.point.r - 0.8).toBeLessThan(12.5);
    // Der Crash steht als Fehler beim Schritt, Folgehinweise gibt es nicht
    expect(result.issues.some((i) => i.severity === 'fehler' && i.step === 0)).toBe(true);
    expect(result.issues.some((i) => i.message.includes('kein Material'))).toBe(false);
  });

  it('viel zu kleines X0: Schnitttiefe größer als die Schneide führt zum Crash', () => {
    // Rohteil Ø 25, aber X0 = 6: der erste Schnitt wäre fast 10 mm tief
    const result = simulateProgram(programWith(roughLongStep({ X0: 6, X1: 4 })), MAT);
    expect(result.crash?.kind).toBe('schnitttiefe');
    expect(result.crash?.message).toContain('Schnitttiefe');
    // Crash direkt am Rohteil, nicht erst am Ende des Schnitts
    expect(result.crash!.point.z).toBeGreaterThan(-2);
  });

  it('etwas zu kleines X0 (ap unter der Schneidenlänge) zerspant mit Warnung, ohne Crash', () => {
    const result = simulateProgram(programWith(roughLongStep({ X0: 15, X1: 14 })), MAT);
    expect(result.crash).toBeNull();
    expect(result.issues.some((i) => i.severity === 'warnung' && i.message.includes('Schnitttiefe'))).toBe(true);
    expect(result.stock.diameterAt(-15)).toBeCloseTo(14, 6);
  });

  it('Plandrehen mit viel zu viel Rohteilüberstand: Halter trifft das Rohteil', () => {
    const program = programWith(roughLongStep({ direction: 'plan', X0: 27, Z0: 1, X1: -1.6, Z1: 0 }));
    program.header.ZA = 12;
    program.header.ZRA = 15;
    program.header.ZT = 60;
    const result = simulateProgram(program, MAT);
    expect(result.crash?.kind).toBe('schnitttiefe');
  });

  it('zu große Zustellung D hat eine eigene Crash-Meldung', () => {
    const result = simulateProgram(programWith(roughLongStep({ X1: 5, infeed: 10 })), MAT);
    expect(result.crash?.kind).toBe('schnitttiefe');
    expect(result.crash?.message).toContain('Zustellung D zu groß');
    expect(result.crash?.ap).toBeGreaterThan(7.5);
  });

  it('zu viel Restmaterial beim Schlichten hat eine eigene Crash-Meldung', () => {
    const program = createAnschlagbolzen();
    program.steps[3]!.X1 = 5; // Schlichten soll von Ø 20,4 auf Ø 5 in einem Schnitt
    const result = simulateProgram(program, MAT);
    expect(result.crash?.message).toContain('Zu viel Material zum Schlichten');
  });

  it('großes Aufmaß beim Plan-Schruppen führt nicht mehr zu einem Eilgang-Crash beim Abheben', () => {
    for (const UZ of [1, 3]) {
      const program = createAnschlagbolzen();
      program.steps[0]!.UZ = UZ;
      expect(simulateProgram(program, MAT).crash?.kind).not.toBe('eilgang');
    }
  });

  it('Plandrehen mit X0 im Rohteil: Eilgang-Crash mit Ursache „Startpunkt im Material“', () => {
    const program = createAnschlagbolzen();
    program.steps[0]!.X0 = 15;
    const crash = simulateProgram(program, MAT).crash;
    expect(crash?.kind).toBe('eilgang');
    expect(crash?.explanation).toContain('Startpunkt im Material');
    expect(crash?.explanation).toContain('X0');
  });

  it('der Radius-Denkfehler (X1 = 10 statt 20) ergibt Ø 10', () => {
    const result = simulateProgram(programWith(roughLongStep({ X1: 10 })), MAT);
    expect(result.crash).toBeNull();
    expect(result.stock.diameterAt(-15)).toBeCloseTo(10, 6);
  });

  it('zu viel Zustellung überlastet die Spindel', () => {
    const program = programWith(roughLongStep({ X0: 60, X1: 50, infeed: 5, F: 0.5, Z1: -10 }));
    program.header.XA = 60;
    program.header.XRA = 70;
    const result = simulateProgram(program, { materialId: 'C45' });
    expect(result.issues.some((i) => i.message.includes('Spindel überlastet'))).toBe(true);
  });

  it('Plandrehen nur bis X 0 lässt einen Butzen stehen', () => {
    const step = roughLongStep({ direction: 'plan', X0: 27, Z0: 1, X1: 0, Z1: 0, infeed: 2 });
    const program = programWith(step);
    program.header.ZA = 1;
    const result = simulateProgram(program, MAT);
    expect(result.stock.outerRadiusAt(0.05)).not.toBeNull();
    expect(result.stock.outerRadiusAt(0.05)!).toBeLessThan(0.8);
  });

  it('ungültige Programme werden nicht simuliert', () => {
    const result = simulateProgram(programWith(roughLongStep({ Z1: 5 })), MAT);
    expect(result.valid).toBe(false);
    expect(result.toolpath).toBeNull();
  });
});
