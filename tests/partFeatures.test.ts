import { describe, expect, it } from 'vitest';
import { buildPart, type PartSpec } from '../src/cnc/partBuilder';
import { createDefaultHeader, type AbspanenStep, type BohrenStep, type EdgeTreatment, type Program, type ProgramStep, type StechenStep } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { StockProfile } from '../src/cnc/stock';
import { measurePart } from '../src/cnc/measurement';
import { findFormError, suggestNext } from '../src/cnc/inspection';
import { dimensionsForSetup, partedPart, sampleHalfPart, setup2BoreOutline, setup2Outline, throughBore, turnAround } from '../src/cnc/workpiece';
import { buildTool } from '../src/cnc/toolTable';
import { TOOL_CATALOG } from '../src/data/tools';
import type { ContourElement } from '../src/cnc/contour';

const none = (n: number) => Array.from({ length: n }, () => ({ mode: 'none' as const, value: 0 }));
const tools = new Map([
  ...TOOL_CATALOG,
  ['SENKER_16', buildTool({ id: 'SENKER_16', kind: 'senker', diameter: 16, lengthX: 0, lengthZ: 90 })],
  ['BOHRSTANGE_8', buildTool({ id: 'BOHRSTANGE_8', kind: 'drehen-innen', diameter: 8, insertAngle: 55, noseRadius: 0.4, lengthX: 0, lengthZ: 120 })],
]);

const BUCHSE: PartSpec = {
  id: 'test-buchse',
  name: 'Buchse',
  drawingNumber: 'T-B1',
  material: '11SMnPb30',
  difficulty: 3,
  sections: [{ diameter: 20, length: 25 }],
  chamferFront: 1,
  chamferBack: 1,
  bore: { steps: [{ diameter: 10, depth: 25 }], through: true, chamfer: 0.5 },
};

const turn = (s: Partial<AbspanenStep>): AbspanenStep => ({
  kind: 'abspanen', tool: 'SCHRUPPER_80', edge: 1, F: 0.2, speedMode: 'V', speed: 220, machining: 'schruppen', direction: 'laengs', position: 'aussen',
  X0: 22, Z0: 0, X1: 20, Z1: -30, infeed: 1.5, UX: 0.2, UZ: 0.1, edges: none(3) as AbspanenStep['edges'], ...s,
} as AbspanenStep);
const drill = (s: Partial<BohrenStep>): BohrenStep => ({
  kind: 'bohren', operation: 'mittig', tool: 'BOHRER_10', edge: 1, F: 0.12, speedMode: 'V', speed: 25, Z0: 0, depthMode: 'tiefe', depthRef: 'schaft', Z1: -29, diameter: 0, infeed: 8, peck: 'entspaenen', ...s,
});
const partOff = (Z0: number, X2: number, X1 = 22): StechenStep => ({
  kind: 'stechen', operation: 'abstechen', tool: 'ABSTECHER_3', edge: 1, F: 0.06, speedMode: 'V', speed: 150, X1, X2, Z0, B: 0, XR: X2 > 3 ? 0 : 3, SR: X2 > 3 ? 0 : 500, edges: none(4) as StechenStep['edges'],
});

function bushProgram(steps: ProgramStep[]): Program {
  return { name: 'BUCHSE', header: { ...createDefaultHeader(), XA: 22, ZA: 1, ZI: -60, ZB: -36, XRA: 28 }, steps };
}

describe('Bohrungen im Bauteil', () => {
  const part = buildPart(BUCHSE);

  it('beschreibt Bohrung, Fasen und Prüfmaße', () => {
    expect(part.bore).toEqual([
      { z: 0, diameter: 11 },
      { z: -0.5, diameter: 10 },
      { z: -24.5, diameter: 10 },
      { z: -25, diameter: 11 },
    ]);
    const ids = part.dimensions.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['b1', 'bore-chamfer-front', 'bore-chamfer-back']));
    expect(ids).not.toContain('bt1');
    expect(part.features).toEqual(['bohrung']);
    // Seite 1 prüft die Bohrung, die hintere Innenfase entsteht in Seite 2
    const first = dimensionsForSetup(part, 1).map((d) => d.id);
    expect(first).toContain('b1');
    expect(first).not.toContain('bore-chamfer-back');
  });

  it('kennt Sacklöcher mit Tiefe und Bohrerspitze', () => {
    const blind = buildPart({ ...BUCHSE, bore: { steps: [{ diameter: 14, depth: 6 }, { diameter: 8, depth: 15 }], chamfer: 0.5 } });
    expect(blind.bore!.at(-1)!.diameter).toBe(0);
    // Spitze 118°: 4 / tan 59° = 2,4 mm unter dem vollen Ø
    expect(blind.bore!.at(-1)!.z).toBeCloseTo(-15 - 4 / Math.tan((59 * Math.PI) / 180), 3);
    expect(blind.dimensions.filter((d) => d.kind === 'depth').map((d) => d.nominal)).toEqual([6, 15]);
    expect(blind.features).toEqual(['bohrung', 'innendrehen']);
  });

  it('wird gebohrt, gesenkt und durch die Bohrung abgestochen: alles passt', () => {
    const program = bushProgram([
      turn({ direction: 'plan', X0: 24, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
      turn({ Z1: -29 }),
      turn({ tool: 'SCHLICHTER_35', machining: 'schlichten', F: 0.08, speed: 250, X1: 20, Z0: 0, Z1: -29, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] as [EdgeTreatment, EdgeTreatment, EdgeTreatment] }),
      drill({}),
      drill({ tool: 'SENKER_16', depthMode: 'durchmesser', diameter: 11, infeed: 0, F: 0.08, speed: 60 }),
      partOff(-25.2, 8),
    ]);
    const result = simulateProgram(program, { materialId: '11SMnPb30', tools });
    expect(result.issues.filter((i) => i.severity === 'fehler')).toEqual([]);
    expect(result.crash).toBeNull();
    const made = partedPart(result.stock)!;
    expect(made.separated).toBe(true);
    // durch die Bohrung abgestochen: kein Butzen
    expect(made.stock.nub('hinten')).toBe(0);
    const results = measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock);
    for (const r of results) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
    expect(results.find((r) => r.dimension.id === 'b1')!.actual).toBeCloseTo(10, 1);
    expect(findFormError(part, made.stock, false)).toBeNull();
    expect(suggestNext(part, made.stock, 1).finished).toBe(false);
  });

  it('meldet eine fehlende Bohrung als Formfehler', () => {
    const program = bushProgram([turn({ direction: 'plan', X0: 24, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }), turn({ Z1: -29, UX: 0, UZ: 0 }), partOff(-25.2, 0)]);
    const made = partedPart(simulateProgram(program, { materialId: '11SMnPb30', tools }).stock)!;
    const error = findFormError(part, made.stock, false);
    expect(error?.label).toBe('Bohrung');
    const bore = measurePart(part, made.stock).find((r) => r.dimension.id === 'b1')!;
    expect(bore.actual).toBe(0);
    expect(bore.status).toBe('untermaß');
  });

  it('nimmt die Bohrung in die 2. Spannung mit', () => {
    expect(throughBore(part)).toBe(true);
    // kein Butzen vor der Planfläche
    expect(setup2Outline(part)[0]!.z).toBeCloseTo(0.2, 6);
    const sample = sampleHalfPart(part, createDefaultHeader());
    expect(sample.boreDiameterAt(-10)).toBeCloseTo(10, 1);
    expect(setup2BoreOutline(part).length).toBeGreaterThan(2);
  });

  it('speichert und lädt Profile mit Bohrung', () => {
    const stock = StockProfile.fromOutline(part.outline, 0.01, part.bore);
    const loaded = StockProfile.loadEnd(stock.saveWhole())!;
    expect(loaded.boreDiameterAt(-10)).toBeCloseTo(10, 2);
    expect(loaded.diameterAt(-10)).toBeCloseTo(20, 2);
    // ohne Bohrung bleibt das alte Format
    const solid = StockProfile.fromOutline(part.outline);
    expect(solid.saveWhole()[2]).toBeGreaterThan(0);
    const half = turnAround(stock);
    expect(half.boreDiameterAt(-12)).toBeCloseTo(10, 2);
  });
});

// ------------------------------------------------------------------ Gewinde, Freistich, Kontur

const featureTools = new Map([
  ...tools,
  ['GEWINDE_A60', buildTool({ id: 'GEWINDE_A60', kind: 'gewinde-aussen', lengthX: 62, lengthZ: 28 })],
  ['RUND_12', buildTool({ id: 'RUND_12', kind: 'drehen-aussen', insertAngle: 0, noseRadius: 6, lengthX: 60, lengthZ: 30 })],
]);

const BOLZEN: PartSpec = {
  id: 'test-gewindebolzen',
  name: 'Gewindebolzen',
  drawingNumber: 'T-G1',
  material: '11SMnPb30',
  difficulty: 3,
  sections: [{ diameter: 10, length: 18, thread: { pitch: 1.5 }, undercut: 'DIN76' }, { diameter: 18, length: 12 }],
  chamferFront: 1,
  chamferBack: 0.5,
};

function boltProgram(threadDepth: number, pitch = 1.5): Program {
  const finish = { tool: 'SCHLICHTER_35', machining: 'schlichten' as const, F: 0.08, speed: 250, UX: 0, UZ: 0 };
  return {
    name: 'BOLZEN',
    header: { ...createDefaultHeader(), XA: 20, ZA: 1, ZI: -70, ZB: -40, XRA: 26 },
    steps: [
      turn({ direction: 'plan', X0: 22, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
      turn({ X0: 20, X1: 18, Z1: -34 }),
      turn({ X0: 18, X1: 10, Z1: -18 }),
      turn({ ...finish, X0: 18, X1: 9.85, Z0: 0, Z1: -18, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] as [EdgeTreatment, EdgeTreatment, EdgeTreatment] }),
      turn({ ...finish, X0: 20, X1: 18, Z0: -18, Z1: -34 }),
      { kind: 'freistich', form: 'DIN76', tool: 'SCHLICHTER_35', edge: 1, F: 0.06, speedMode: 'V', speed: 180, X0: 10, Z0: -18, P: pitch, machining: 'schlichten', infeed: 0.5, U: 0.2 },
      { kind: 'gewinde', position: 'aussen', tool: 'GEWINDE_A60', edge: 1, speedMode: 'S', speed: 800, P: pitch, F: pitch, X0: 10, Z0: 0, Z1: -15.5, H1: threadDepth, cuts: 8, infeedMode: 'degressiv', idle: 1 },
      partOff(-30.2, 0),
    ],
  };
}

describe('Gewinde und Freistich', () => {
  const part = buildPart(BOLZEN);

  it('beschreibt Gewinde M10 mit 6g und Freistich nach DIN 76', () => {
    const thread = part.dimensions.find((d) => d.kind === 'thread')!;
    expect(thread.label).toBe('M10');
    // d2 = 10 − 0,6495 · 1,5 = 9,026; 6g: es −0,032, Td2 0,132
    expect(thread.nominal).toBeCloseTo(9.026, 3);
    expect(thread.nominal + thread.upperDeviation).toBeCloseTo(8.994, 3);
    expect(thread.nominal + thread.lowerDeviation).toBeCloseTo(8.862, 3);
    expect(part.features).toEqual(expect.arrayContaining(['gewinde', 'freistich']));
    // Grund des Freistichs: dg = d − 2,3
    expect(Math.min(...part.outline.map((p) => p.diameter))).toBeCloseTo(7.7, 3);
    expect(part.notes?.[0]?.text).toContain('DIN 76');
    expect(part.threadLines?.[0]?.diameter).toBeCloseTo(10 - 1.22687 * 1.5, 2);
  });

  it('dreht ein Gewinde, das die Lehre annimmt', () => {
    const result = simulateProgram(boltProgram(0.92), { materialId: '11SMnPb30', tools: featureTools });
    expect(result.issues.filter((i) => i.severity === 'fehler')).toEqual([]);
    expect(result.crash).toBeNull();
    const made = partedPart(result.stock)!;
    const results = measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock);
    for (const r of results) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
    expect(findFormError(part, made.stock, false)).toBeNull();
  });

  it('meldet zu flaches Gewinde und falsche Steigung', () => {
    const shallow = partedPart(simulateProgram(boltProgram(0.7), { materialId: '11SMnPb30', tools: featureTools }).stock)!;
    expect(measurePart(part, shallow.stock).find((r) => r.dimension.kind === 'thread')!.status).toBe('uebermass');
    const wrong = partedPart(simulateProgram(boltProgram(0.92 * (1.25 / 1.5), 1.25), { materialId: '11SMnPb30', tools: featureTools }).stock)!;
    expect(measurePart(part, wrong.stock).find((r) => r.dimension.kind === 'thread')!.actual).toBe(999);
  });

  it('erkennt den fehlenden Freistich', () => {
    const program = boltProgram(0.92);
    program.steps.splice(5, 1);
    program.steps[5] = { ...(program.steps[5] as typeof program.steps[5] & { Z1: number }), Z1: -12 } as ProgramStep;
    const made = partedPart(simulateProgram(program, { materialId: '11SMnPb30', tools: featureTools }).stock)!;
    expect(findFormError(part, made.stock, false)?.label).toBe('Freistich DIN 76');
  });

  it('prüft den Gewindezyklus', () => {
    const p = boltProgram(0.92);
    const thread = p.steps[6] as Extract<ProgramStep, { kind: 'gewinde' }>;
    thread.speedMode = 'V';
    thread.cuts = 2;
    const issues = simulateProgram(p, { materialId: '11SMnPb30', tools: featureTools }).issues.filter((i) => i.step === 6);
    expect(issues.map((i) => i.field)).toEqual(expect.arrayContaining(['speedMode', 'cuts']));
  });
});

const KEGEL: PartSpec = {
  id: 'test-kegel',
  name: 'Kegelzapfen',
  drawingNumber: 'T-K1',
  material: '11SMnPb30',
  difficulty: 3,
  sections: [{ diameter: 12, length: 10, toDiameter: 16 }, { diameter: 16, length: 8, radius: 2 }, { diameter: 22, length: 10 }],
  chamferFront: 0,
  chamferBack: 0.5,
};

describe('Konturdrehen', () => {
  const part = buildPart(KEGEL);

  it('beschreibt Kegel und Radius', () => {
    const ids = part.dimensions.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['d1', 'k1', 'd2', 'd3']));
    expect(part.features).toEqual(['kontur']);
    expect(part.notes?.map((n) => n.text)).toEqual(['R2']);
    expect(part.formPoints?.[0]?.label).toBe('Radius R2');
  });

  it('schruppt und schlichtet die Kontur mit Kegel und Radius', () => {
    const elements: ContourElement[] = [
      { kind: 'gerade', X: 16, Z: -10, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 16, Z: -18, A: null, R: 0, transition: { mode: 'radius', value: 2 } },
      { kind: 'gerade', X: 22, Z: -18, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ];
    const kontur = (machining: 'schruppen' | 'schlichten', tool: string): ProgramStep => ({
      kind: 'konturabspanen', tool, edge: 1, F: machining === 'schruppen' ? 0.25 : 0.08, speedMode: 'V', speed: 220, machining, XA: 26,
      infeed: 1.5, UX: 0.2, UZ: 0.1,
    });
    const program: Program = {
      name: 'KEGEL',
      header: { ...createDefaultHeader(), XA: 26, ZA: 1, ZI: -70, ZB: -40, XRA: 32 },
      steps: [
        turn({ direction: 'plan', X0: 28, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
        turn({ X0: 26, X1: 22, Z1: -32, UX: 0, UZ: 0 }),
        { kind: 'kontur', name: 'KEGEL', X0: 12, Z0: 0, elements },
        kontur('schruppen', 'SCHRUPPER_80'),
        kontur('schlichten', 'SCHLICHTER_35'),
        partOff(-28.2, 0),
      ],
    };
    const result = simulateProgram(program, { materialId: '11SMnPb30', tools: featureTools });
    expect(result.issues.filter((i) => i.severity === 'fehler')).toEqual([]);
    expect(result.crash).toBeNull();
    const made = partedPart(result.stock)!;
    const results = measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock);
    for (const r of results) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
    expect(findFormError(part, made.stock, false)).toBeNull();
  });
});

// ------------------------------------------------------------------ Aufträge, Generator, Speichern

import { OrderBook } from '../src/core/orders';
import { findPart } from '../src/data/parts';
import { generatePart, parseGeneratedId } from '../src/cnc/partGenerator';
import { layoutDrawing } from '../src/ui/drawingLayout';
import { ORDER_PARTS } from '../src/data/orderParts';
import { parseLibrary, createDefaultTestbenchState } from '../src/core/programStore';
import { createDefaultFreistich, createDefaultGewinde, createDefaultKontur, createDefaultKonturAbspanen } from '../src/cnc/program';

describe('Kapitel 1: neue Merkmale nach Tagen', () => {
  const featureDay = (book: OrderBook, feature: string) => {
    const order = book.orders.find((o) => (findPart(o.partId)?.features ?? []).includes(feature as never));
    return order?.createdDay ?? null;
  };

  it('fragt die erste Bohrung an Tag 3 und das erste Gewinde mit Freistich an Tag 4 an', () => {
    for (const seed of [1, 42, 777, 4711, 9]) {
      const book = new OrderBook(seed);
      book.startFirstDay(1);
      for (let d = 2; d <= 12; d++) book.startDay(d);
      expect(featureDay(book, 'bohrung'), `Seed ${seed}`).toBe(3);
      expect(featureDay(book, 'gewinde'), `Seed ${seed}`).toBe(4);
      const thread = book.orders.find((o) => (findPart(o.partId)?.features ?? []).includes('gewinde'))!;
      expect(findPart(thread.partId)!.features).toContain('freistich');
      // vorher kommt nichts mit Bohrung oder Gewinde
      for (const o of book.orders.filter((x) => x.createdDay < 3)) expect(findPart(o.partId)!.features ?? []).toEqual([]);
    }
  });

  it('erzeugt Teile mit Merkmalen, ohne die alten Kennungen zu ändern', () => {
    const plain = generatePart(3, 1234);
    expect(generatePart(3, 1234, '').outline).toEqual(plain.outline);
    expect(parseGeneratedId('gen:3:1234')).toEqual({ difficulty: 3, seed: 1234, flags: '' });
    expect(parseGeneratedId('gen:3:1234:g')).toEqual({ difficulty: 3, seed: 1234, flags: 'g' });
    let threads = 0;
    let bores = 0;
    let contours = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = findPart(`gen:${1 + (seed % 5)}:${seed}:g`)!;
      const b = findPart(`gen:${1 + (seed % 5)}:${seed}:b`)!;
      const k = findPart(`gen:${1 + (seed % 5)}:${seed}:k`)!;
      threads += g.features?.includes('gewinde') ? 1 : 0;
      bores += b.features?.includes('bohrung') ? 1 : 0;
      contours += k.features?.includes('kontur') ? 1 : 0;
      for (const part of [g, b, k]) {
        const layout = layoutDrawing(part);
        expect(layout.dimensions.map((d) => d.id).sort(), part.id).toEqual(part.dimensions.map((d) => d.id).sort());
      }
    }
    expect(threads).toBeGreaterThan(20);
    expect(bores).toBeGreaterThan(10);
    expect(contours).toBeGreaterThan(20);
  });

  it('zeichnet alle neuen Kundenteile vollständig, mit Halbschnitt bei Bohrungen', () => {
    for (const part of ORDER_PARTS.filter((p) => p.features)) {
      const layout = layoutDrawing(part);
      expect(layout.dimensions.map((d) => d.id).sort(), part.id).toEqual(part.dimensions.map((d) => d.id).sort());
      expect(layout.section !== null, part.id).toBe(part.bore !== undefined);
    }
  });
});

describe('Nut mit schrägen Flanken (Konturnut)', () => {
  it('Laufrollenachse: Zeichnung, Merkmal, und mit Kontur + Stechen gedreht passen alle Maße', () => {
    const part = findPart('tt-1068')!;
    expect(part.features).toEqual(['konturnut']);
    // das Stechwerkzeug muss in den Grund passen: oben 10 mm, unten 4 mm
    expect(part.grooveWidth).toBeCloseTo(4, 3);
    expect(part.notes?.map((n) => n.text)).toContain('Flanken 45°');
    expect(part.dimensions.find((d) => d.id === 'groove-width')).toMatchObject({ nominal: 10, atTop: true });
    const groove: ContourElement[] = [
      { kind: 'gerade', X: 19, Z: -11, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 19, Z: -15, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 25, Z: -18, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ];
    const stechen = (machining: 'schruppen' | 'schlichten'): ProgramStep => ({
      kind: 'konturstechen', tool: 'ABSTECHER_3', edge: 1, F: machining === 'schruppen' ? 0.08 : 0.05, speedMode: 'V', speed: 100, machining, XA: 25, infeed: 0, UX: 0.1, UZ: 0.1,
    });
    const program: Program = {
      name: 'ROLLE',
      header: { ...createDefaultHeader(), XA: 27, ZA: 1, ZI: -70, ZB: -40, XRA: 32 },
      steps: [
        turn({ direction: 'plan', X0: 29, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
        turn({ X0: 27, X1: 25, Z1: -32, UX: 0, UZ: 0, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] as [EdgeTreatment, EdgeTreatment, EdgeTreatment] }),
        { kind: 'kontur', name: 'NUT', X0: 25, Z0: -8, elements: groove },
        stechen('schruppen'),
        stechen('schlichten'),
        partOff(-28.2, 0, 25),
      ],
    };
    const result = simulateProgram(program, { materialId: '11SMnPb30', tools: featureTools });
    expect(result.issues.filter((i) => i.severity === 'fehler').map((i) => i.message)).toEqual([]);
    expect(result.crash, JSON.stringify(result.crash)).toBeNull();
    const made = partedPart(result.stock)!;
    for (const r of measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock)) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
    expect(findFormError(part, made.stock, false)).toBeNull();
  });
});

describe('Neue Schritte speichern', () => {
  it('lädt Gewinde, Freistich und Kontur unverändert wieder', () => {
    const library = createDefaultTestbenchState();
    const file = library.managerPrograms[0]!;
    file.program.steps.push(createDefaultGewinde('innen'), createDefaultFreistich(file.program.header), createDefaultKontur(file.program.header), createDefaultKonturAbspanen(file.program.header));
    const loaded = parseLibrary(JSON.parse(JSON.stringify(library)))!;
    const steps = loaded.managerPrograms[0]!.program.steps.slice(-4);
    expect(steps).toEqual(file.program.steps.slice(-4));
  });

  it('teilt den alten Kontur-Zyklus mit Werkzeug in Kontur und Abspanen Kontur', () => {
    const library = createDefaultTestbenchState();
    const file = library.managerPrograms[0]!;
    const contour = createDefaultKontur(file.program.header);
    const cycle = createDefaultKonturAbspanen(file.program.header);
    const old = (machining: string) => ({ position: 'innen', X0: contour.X0, Z0: contour.Z0, elements: contour.elements, ...cycle, machining });
    const raw = JSON.parse(JSON.stringify(library));
    raw.managerPrograms[0].program.steps = [old('schruppen'), old('schlichten')].map((s) => ({ ...s, kind: 'kontur' }));
    const steps = parseLibrary(raw)!.managerPrograms[0]!.program.steps;
    expect(steps.map((s) => s.kind)).toEqual(['kontur', 'konturabspanen', 'kontur', 'konturabspanen']);
    expect(steps.flatMap((s) => (s.kind === 'kontur' ? [s.name, s.position] : []))).toEqual(['KONTUR_1', 'innen', 'KONTUR_2', 'innen']);
    expect(steps[3]).toMatchObject({ kind: 'konturabspanen', machining: 'schlichten', tool: cycle.tool });
  });
});

import { rotateCorner, findTool as findToolEntry, createDefaultToolTable, replaceCuttingEdge } from '../src/cnc/toolTable';

describe('Ecke drehen', () => {
  it('dreht die Platte, bis alle Ecken verbraucht sind; eine neue Platte fängt wieder vorn an', () => {
    let table = createDefaultToolTable(8, () => 0.5);
    const id = 'SCHLICHTER_35';
    table = { ...table, tools: table.tools.map((t) => (t.id === id ? { ...t, wear: 0.8, wearX: -0.04, measured: true } : t)) };
    const first = rotateCorner(table, id);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const turned = findToolEntry(first.table, id)!;
    expect(turned).toMatchObject({ wear: 0, wearX: 0, measured: false, cornerNo: 1 });
    // 35°-Platte: nur zwei Ecken
    const second = rotateCorner(first.table, id);
    expect(second.ok).toBe(false);
    const fresh = replaceCuttingEdge(first.table, id);
    expect(fresh.ok && findToolEntry(fresh.table, id)!.cornerNo).toBe(0);
    // gebrochen hilft kein Drehen
    const broken = { ...table, tools: table.tools.map((t) => (t.id === 'SCHRUPPER_80' ? { ...t, broken: true } : t)) };
    expect(rotateCorner(broken, 'SCHRUPPER_80').ok).toBe(false);
    // Bohrer haben keine Platte
    expect(rotateCorner(table, 'BOHRER_8').ok).toBe(false);
  });
});

import { buildProgram, programDone } from '../src/core/programTasks';
import { BUSH, CONE } from '../src/data/lessons/tasks';

describe('Lernprogramme der Lektionen 9 und 10', () => {
  for (const task of [BUSH, CONE]) {
    it(`${task.partId}: das Musterprogramm erfüllt die Aufgabe und ergibt ein gutes Teil`, () => {
      const part = findPart(task.partId)!;
      const program = buildProgram('MUSTER', createDefaultHeader(), task);
      expect(programDone(program, task)).toBe(true);
      const result = simulateProgram(program, { materialId: part.material, tools });
      expect(result.issues.filter((i) => i.severity !== 'hinweis').map((i) => i.message)).toEqual([]);
      expect(result.crash).toBeNull();
      const made = partedPart(result.stock)!;
      expect(made.separated).toBe(true);
      for (const r of measurePart(part, made.stock)) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
      expect(findFormError(part, made.stock, true)).toBeNull();
      expect(suggestNext(part, made.stock, 1).finished).toBe(true);
    });
  }
});

import { chapterLabel, chapterProgress, congratulate, CHAPTER_ONE_MAIL } from '../src/core/chapters';
import { createTutorialData } from '../src/core/tutorialState';

describe('Kapitel', () => {
  it('zählt Kapitel 1 bis 10 Aufträge und „Gefragter Zulieferer“, dann gratuliert Heinz einmal', () => {
    const book = new OrderBook(3);
    const tutorial = { ...createTutorialData('voll', 'rundgang') };
    expect(chapterLabel(chapterProgress(tutorial, book))).toBe('Kapitel 0 · Tutorial');
    tutorial.certificate = true;
    expect(chapterLabel(chapterProgress(tutorial, book))).toBe('Kapitel 1 · 0/10 Aufträge');
    // ohne Tutorial geht es gleich mit Kapitel 1 los
    expect(chapterProgress(createTutorialData('aus', null), book).chapter.nr).toBe(1);
    book.startFirstDay(1);
    for (let d = 2; d < 12; d++) book.startDay(d);
    for (const o of book.orders.slice(0, 10)) o.status = 'geliefert';
    book.reputation = 1.9;
    expect(congratulate(tutorial, book, 12)).toBe(false);
    book.reputation = 2;
    expect(chapterProgress(tutorial, book).chapter.nr).toBe(2);
    expect(congratulate(tutorial, book, 12)).toBe(true);
    expect(congratulate(tutorial, book, 13)).toBe(false);
    expect(book.mails.filter((m) => m.subject === CHAPTER_ONE_MAIL)).toHaveLength(1);
  });
});

import { createInspection, featureAt } from '../src/cnc/inspection';

describe('Messplatz: Klick in Bohrung und Gewinde', () => {
  it('findet Bohrungs-Ø, Tiefe und Gewinde an der angeklickten Stelle', () => {
    const bush = findPart('buchse')!;
    const stock = StockProfile.fromOutline(bush.outline, 0.01, bush.bore);
    const inspection = createInspection(1, bush, 1, stock);
    // in der Bohrung Ø 10 (hinten) und im Absatz Ø 14 (vorn)
    expect(featureAt(inspection, -14, 2)).toBe('b2');
    expect(featureAt(inspection, -3, 2)).toBe('b1');
    // am Boden des Absatzes: die Tiefe
    expect(featureAt(inspection, -6, 6)).toBe('bt1');
    const bolt = buildPart(BOLZEN);
    const boltStock = StockProfile.fromOutline(bolt.outline);
    const bolted = createInspection(1, bolt, 1, boltStock);
    expect(featureAt(bolted, -6, 5)).toBe('d1');
  });
});

import { ProgramRun } from '../src/cnc/programRun';
import { BAUER_DL180 } from '../src/data/machines';
import { findMaterial } from '../src/data/materials';
import { toEntry } from '../src/cnc/toolTable';

describe('Neue Zyklen an der Maschine', () => {
  const run = (program: Program, partId: string) => {
    const entries = new Map([...featureTools].map(([id, t]) => [id, 'lengthX' in t ? (t as ReturnType<typeof toEntry>) : toEntry(t, { X: 0, Z: 0 }, 0.5)]));
    const stock = StockProfile.fromHeader(program.header);
    const jaws = new StockProfile(program.header.ZB - 40, program.header.ZB, program.header.XA / 2 + 10, program.header.XA / 2, 0.1);
    const r = new ProgramRun({
      program, tools: entries, machine: BAUER_DL180, material: findMaterial('11SMnPb30')!, stock, jaws,
      shiftOf: () => ({ z: 0, r: 0 }), start: null,
    });
    r.start();
    for (let i = 0; i < 200000 && r.state === 'laeuft'; i++) r.advance(0.05, { override: 1, single: 'aus', tempo: 10 });
    expect(r.crash, `${partId}: ${JSON.stringify(r.crash)}`).toBeNull();
    expect(r.state).toBe('fertig');
    const made = partedPart(stock)!;
    const part = partId === 'kegelzapfen' ? findPart('kegelzapfen')! : buildPart(BOLZEN);
    for (const res of measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock)) expect(res.status, `${partId} ${res.dimension.id}: ${res.actual}`).toBe('passend');
  };

  it('dreht Gewinde und Freistich wie in der Simulation', () => run(boltProgram(0.92), 'bolzen'));
  it('dreht die Kontur wie in der Simulation', () => run(buildProgram('KEGEL', createDefaultHeader(), CONE), 'kegelzapfen'));
});

// ------------------------------------------------------------------ Gewindebohren und Innenkontur

const innerTools = new Map([
  ...featureTools,
  ['BOHRER_6_8', buildTool({ id: 'BOHRER_6_8', kind: 'bohrer', diameter: 6.8, lengthX: 0, lengthZ: 120 })],
  ['BOHRER_12', buildTool({ id: 'BOHRER_12', kind: 'bohrer', diameter: 12, lengthX: 0, lengthZ: 150 })],
  ['GEWINDEBOHR_M8', buildTool({ id: 'GEWINDEBOHR_M8', kind: 'gewindebohrer', diameter: 8, lengthX: 0, lengthZ: 110 })],
]);

const FUSS: PartSpec = {
  id: 'test-fuss', name: 'Möbelfuß', drawingNumber: 'T-F1', material: '11SMnPb30', difficulty: 3,
  sections: [{ diameter: 25, length: 30 }], chamferFront: 1, chamferBack: 1,
  bore: { steps: [{ diameter: 6.8, depth: 16 }], chamfer: 0.5, thread: { diameter: 8, pitch: 1.25, depth: 12 } },
};

function tapProgram(core: number, coreDepth: number, threadDepth = -12): Program {
  return {
    name: 'FUSS',
    header: { ...createDefaultHeader(), XA: 28, ZA: 1, ZI: -80, ZB: -45, XRA: 34 },
    steps: [
      turn({ direction: 'plan', X0: 30, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
      turn({ X0: 28, X1: 25, Z1: -34, UX: 0, UZ: 0, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] as [EdgeTreatment, EdgeTreatment, EdgeTreatment] }),
      drill({ tool: core === 6.8 ? 'BOHRER_6_8' : 'BOHRER_6', Z1: coreDepth, infeed: 8, speed: 30, F: 0.1 }),
      drill({ tool: 'SENKER_16', depthMode: 'durchmesser', diameter: 9, infeed: 0, F: 0.08, speed: 60 }),
      { kind: 'gewindebohren', tool: 'GEWINDEBOHR_M8', edge: 1, speedMode: 'S', speed: 400, P: 1.25, F: 1.25, Z0: 0, Z1: threadDepth },
      partOff(-30.2, 0, 28),
    ],
  };
}

describe('Gewinde mittig', () => {
  const part = buildPart(FUSS);

  it('beschreibt das Muttergewinde: 6H, Lehrdorn, Kernloch im Schnitt', () => {
    const thread = part.dimensions.find((d) => d.kind === 'thread')!;
    expect(thread).toMatchObject({ id: 'bg1', inner: true, label: 'M8, 12 tief', nominalDiameter: 8 });
    // D2 = 8 − 0,6495 · 1,25 = 7,188; 6H: unteres Abmaß 0
    expect(thread.nominal + thread.lowerDeviation).toBeCloseTo(7.188, 3);
    expect(part.features).toEqual(expect.arrayContaining(['gewindebohren']));
    expect(part.dimensions.map((d) => d.id)).toContain('bt1');
    const layout = layoutDrawing(part);
    expect(layout.dimensions.map((d) => d.id).sort()).toEqual(part.dimensions.map((d) => d.id).sort());
  });

  it('bohrt das Kernloch, gewindet bis Z −12, und der Lehrdorn passt', () => {
    const result = simulateProgram(tapProgram(6.8, -16), { materialId: '11SMnPb30', tools: innerTools });
    expect(result.issues.filter((i) => i.severity !== 'hinweis').map((i) => i.message)).toEqual([]);
    expect(result.crash).toBeNull();
    const made = partedPart(result.stock)!;
    for (const r of measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock)) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
    expect(findFormError(part, made.stock, false)).toBeNull();
  });

  it('warnt vor einem zu kleinen Kernloch, und der Gewindebohrer bricht', () => {
    const result = simulateProgram(tapProgram(6, -16), { materialId: '11SMnPb30', tools: innerTools });
    expect(result.issues.some((i) => i.severity === 'warnung' && i.message.includes('Kernloch'))).toBe(true);
    expect(result.crash?.message).toContain('Gewindebohrer');
  });

  it('warnt vor einem zu flachen Kernloch, und der Gewindebohrer bricht am Grund', () => {
    const result = simulateProgram(tapProgram(6.8, -13), { materialId: '11SMnPb30', tools: innerTools });
    expect(result.issues.some((i) => i.message.includes('zu flach'))).toBe(true);
    expect(result.crash?.message).toContain('Gewindebohrer');
  });

  it('prüft Steigung und Drehzahl', () => {
    const p = tapProgram(6.8, -16);
    Object.assign(p.steps[4]!, { P: 1.5, F: 1.5, speedMode: 'V', speed: 900 });
    const fields = simulateProgram(p, { materialId: '11SMnPb30', tools: innerTools }).issues.filter((i) => i.step === 4).map((i) => i.field);
    expect(fields).toEqual(expect.arrayContaining(['P', 'speedMode']));
  });

  it('der Lehrdorn merkt ein fehlendes Gewinde', () => {
    const p = tapProgram(6.8, -16);
    p.steps.splice(4, 1);
    const made = partedPart(simulateProgram(p, { materialId: '11SMnPb30', tools: innerTools }).stock)!;
    const thread = measurePart(part, made.stock).find((r) => r.dimension.kind === 'thread')!;
    expect(thread.status).toBe('untermaß');
  });
});

const KEGELBUCHSE: PartSpec = {
  id: 'test-kegelbuchse', name: 'Kegelbuchse', drawingNumber: 'T-KB1', material: '11SMnPb30', difficulty: 3,
  sections: [{ diameter: 30, length: 25 }], chamferFront: 1, chamferBack: 1,
  bore: { steps: [{ diameter: 18, toDiameter: 12, depth: 10 }, { diameter: 12, depth: 25 }], through: true, chamfer: 0.5 },
};

describe('Konturdrehen innen', () => {
  const part = buildPart(KEGELBUCHSE);

  it('beschreibt den Innenkegel: Ø vorne, Ø der Bohrung dahinter (nicht doppelt), Winkel in der Einzelheit', () => {
    const ids = part.dimensions.map((d) => d.id);
    expect(ids).toEqual(expect.arrayContaining(['b1', 'b2']));
    // der Kegel endet am Ø 12 der Durchgangsbohrung: kein zweites „Ø 12“
    expect(ids).not.toContain('bk1');
    expect(part.features).toEqual(expect.arrayContaining(['innenkontur']));
    const cone = part.details?.find((d) => d.id === 'kegel-1');
    expect(cone?.inner).toBe(true);
    const angle = cone?.marks.find((m) => m.kind === 'angle');
    // α/2 = atan(3 / 9,5) = 17,5°
    expect(angle && 'text' in angle ? angle.text : '').toBe('α/2 = 17,5°');
  });

  it('bemaßt das Kegelende eigens, wenn danach ein anderer Ø kommt', () => {
    const other = buildPart({ ...KEGELBUCHSE, bore: { ...KEGELBUCHSE.bore!, steps: [{ diameter: 18, toDiameter: 14, depth: 10 }, { diameter: 12, depth: 25 }] } });
    expect(other.dimensions.map((d) => d.id)).toContain('bk1');
  });

  it('dreht den Innenkegel mit der Bohrstange, geschruppt und geschlichtet', () => {
    const elements: ContourElement[] = [
      { kind: 'gerade', X: 18, Z: -0.5, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 12, Z: -10, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 12, Z: -12, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ];
    const inner = (machining: 'schruppen' | 'schlichten'): ProgramStep => ({
      kind: 'konturabspanen', tool: 'BOHRSTANGE_8', edge: 1, F: machining === 'schruppen' ? 0.1 : 0.06, speedMode: 'V', speed: 200, machining,
      XA: 12, infeed: 0.8, UX: 0.1, UZ: 0.1,
    });
    const program: Program = {
      name: 'KEGELBUCHSE',
      header: { ...createDefaultHeader(), XA: 32, ZA: 1, ZI: -80, ZB: -40, XRA: 38 },
      steps: [
        turn({ direction: 'plan', X0: 34, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
        turn({ X0: 32, X1: 30, Z1: -29, UX: 0, UZ: 0 }),
        turn({ tool: 'SCHLICHTER_35', machining: 'schlichten', F: 0.08, speed: 250, X0: 30, X1: 30, Z0: 0, Z1: -29, UX: 0, UZ: 0, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] as [EdgeTreatment, EdgeTreatment, EdgeTreatment] }),
        drill({ tool: 'BOHRER_12', Z1: -30, infeed: 10, speed: 30, F: 0.15 }),
        { kind: 'kontur', name: 'INNENKEGEL', position: 'innen', X0: 19, Z0: 0, elements },
        inner('schruppen'),
        inner('schlichten'),
        partOff(-25.2, 10, 32),
      ],
    };
    const result = simulateProgram(program, { materialId: '11SMnPb30', tools: innerTools });
    expect(result.issues.filter((i) => i.severity === 'fehler').map((i) => i.message)).toEqual([]);
    expect(result.crash, JSON.stringify(result.crash)).toBeNull();
    const made = partedPart(result.stock)!;
    for (const r of measurePart({ ...part, dimensions: dimensionsForSetup(part, 1) }, made.stock)) expect(r.status, `${r.dimension.id}: ${r.actual}`).toBe('passend');
    expect(findFormError(part, made.stock, false)).toBeNull();
  });

  it('meldet eine abfallende Innenkontur ohne Freiwinkel', () => {
    // nach innen zum Grund hin größer werden (Hinterschnitt im Sinne des Freiwinkels) mit der 55°-Platte zu steil
    const elements: ContourElement[] = [
      { kind: 'gerade', X: 14, Z: -2, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 20, Z: -3, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ];
    const steps: ProgramStep[] = [
      { kind: 'kontur', name: 'K', position: 'innen', X0: 14, Z0: 0, elements },
      { kind: 'konturabspanen', tool: 'BOHRSTANGE_8', edge: 1, F: 0.08, speedMode: 'V', speed: 200, machining: 'schlichten', XA: 12, infeed: 1, UX: 0, UZ: 0 },
    ];
    const issues = simulateProgram({ name: 'X', header: { ...createDefaultHeader(), XA: 32 }, steps }, { materialId: '11SMnPb30', tools: innerTools }).issues;
    expect(issues.some((i) => i.message.includes('Freiwinkel'))).toBe(true);
  });
});

describe('Innengewinde und Innenkonturen in Aufträgen', () => {
  it('bringt gebohrte Innengewinde ab Tag 5, Innenkonturen und Konturnuten ab Tag 7, gedrehte Innengewinde ab Tag 8', () => {
    for (const seed of [2, 31, 500]) {
      const book = new OrderBook(seed);
      book.reputation = 0.5;
      book.startFirstDay(1);
      for (let d = 2; d <= 12; d++) book.startDay(d);
      const first = (f: string) => book.orders.find((o) => (findPart(o.partId)?.features ?? []).includes(f as never))?.createdDay ?? null;
      expect(first('gewindebohren'), `Seed ${seed}`).toBe(5);
      expect(first('innenkontur'), `Seed ${seed}`).toBe(7);
      expect(first('gewinde-innen'), `Seed ${seed}`).toBe(8);
      expect(first('konturnut'), `Seed ${seed}`).toBe(7);
    }
  });

  it('der Teilegenerator macht Gewindebohrungen mit passendem Kernloch', () => {
    let tapped = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const part = findPart(`gen:${1 + (seed % 5)}:${seed}:t`)!;
      if (!part.features?.includes('gewindebohren')) continue;
      tapped++;
      const thread = part.dimensions.find((d) => d.kind === 'thread' && d.inner)!;
      const core = part.bore![1]!.diameter;
      expect(core).toBeLessThan(thread.nominalDiameter!);
      // Kernloch tiefer als Gewinde plus Anschnitt
      const coreDepth = part.dimensions.find((d) => d.id === 'bt1')!.nominal;
      expect(coreDepth).toBeGreaterThanOrEqual(-thread.zTo! + 2.5 * thread.pitch!);
      expect(layoutDrawing(part).dimensions.map((d) => d.id).sort()).toEqual(part.dimensions.map((d) => d.id).sort());
    }
    expect(tapped).toBeGreaterThan(15);
  });

  it('dreht ein Innengewinde M16×1,5, und der Lehrdorn passt', () => {
    const part = findPart('bw-090')!;
    const tools16 = new Map([...innerTools, ['GEWINDE_I60', buildTool({ id: 'GEWINDE_I60', kind: 'gewinde-innen', lengthX: 0, lengthZ: 110 })]]);
    const bar = (machining: 'schruppen' | 'schlichten'): ProgramStep => ({
      kind: 'abspanen', position: 'innen', tool: 'BOHRSTANGE_8', edge: 1, F: 0.1, speedMode: 'V', speed: 180, machining, direction: 'laengs',
      X0: 12, Z0: 0, X1: 14.45, Z1: -24, infeed: 0.8, UX: machining === 'schruppen' ? 0.1 : 0, UZ: 0,
      edges: (machining === 'schlichten' ? [{ mode: 'chamfer', value: 0.8 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] : [{ mode: 'none', value: 0 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }]) as [EdgeTreatment, EdgeTreatment, EdgeTreatment],
    } as ProgramStep);
    const program: Program = {
      name: 'HUELSE',
      header: { ...createDefaultHeader(), XA: 32, ZA: 1, ZI: -80, ZB: -40, XRA: 38 },
      steps: [
        turn({ direction: 'plan', X0: 34, Z0: 1, X1: -1.6, Z1: 0, infeed: 1, UX: 0, UZ: 0 }),
        turn({ X0: 32, X1: 30, Z1: -24, UX: 0, UZ: 0, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] as [EdgeTreatment, EdgeTreatment, EdgeTreatment] }),
        drill({ tool: 'BOHRER_12', Z1: -25, infeed: 10, speed: 30, F: 0.15 }),
        bar('schruppen'),
        bar('schlichten'),
        { kind: 'gewinde', position: 'innen', tool: 'GEWINDE_I60', edge: 1, speedMode: 'S', speed: 600, P: 1.5, F: 1.5, X0: 16, Z0: 0, Z1: -18, H1: 0.81, cuts: 8, infeedMode: 'degressiv', idle: 1 },
        partOff(-20.2, 12, 32),
      ],
    };
    const result = simulateProgram(program, { materialId: 'C45', tools: tools16 });
    expect(result.issues.filter((i) => i.severity === 'fehler').map((i) => i.message)).toEqual([]);
    expect(result.crash, JSON.stringify(result.crash)).toBeNull();
    const made = partedPart(result.stock)!;
    const thread = measurePart(part, made.stock).find((r) => r.dimension.kind === 'thread')!;
    expect(thread.status, `${thread.actual}`).toBe('passend');
  });
});

import { scratchWheel } from '../src/data/lessons/helpers';

describe('Messen in der 2. Spannung', () => {
  it('übernimmt Maße aus der 1. Spannung, die sich nicht ändern; die fertige Länge wird neu gemessen', () => {
    const part = findPart('distanzbolzen')!;
    const stock = StockProfile.fromOutline(part.outline);
    const measured = { diameter: 20.02, 'chamfer-front': 1.01, length: 40.25 };
    const inspection = createInspection(2, part, 2, stock, measured);
    const row = (id: string) => inspection.rows.find((r) => r.dimension.id === id)!;
    expect(row('diameter')).toMatchObject({ reading: 20.02, status: 'passend', carried: true });
    expect(row('chamfer-front')).toMatchObject({ reading: 1.01, carried: true });
    // 40,2 war ein Zwischenmaß, fertig sind es 40: neu messen
    expect(row('length')).toMatchObject({ reading: null, status: null });
    expect(row('length').carried).toBeUndefined();
    expect(row('chamfer-back').reading).toBeNull();
    // ohne Werte aus Spannung 1 ist alles offen
    expect(createInspection(2, part, 2, stock).rows.every((r) => r.reading === null)).toBe(true);
  });
});

describe('Ankratzen mit dem Handrad', () => {
  const at = (wheelStep: number, wheelAxis: 'X' | 'Z' = 'Z') => ({ ui: { control: { wheelStep, wheelAxis } } }) as never;
  it('rät bis etwa 0,5 mm zu 0,1 und danach zu 0,01', () => {
    expect(scratchWheel(at(0.1, 'X'), 3).mark).toBe('panel:Z');
    expect(scratchWheel(at(1), 3).mark).toBe('panel:0,1');
    expect(scratchWheel(at(0.01), 3)).toMatchObject({ mark: 'panel:0,1' });
    expect(scratchWheel(at(0.1), 3).text).toContain('0,5 mm');
    expect(scratchWheel(at(0.1), 0.4)).toMatchObject({ mark: 'panel:0,01' });
    expect(scratchWheel(at(0.1), 0.4).text).toContain('0,01');
    expect(scratchWheel(at(0.01), 0.4).mark).toBe('sel:.mc-wheel');
  });
});
