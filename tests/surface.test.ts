import { describe, expect, it } from 'vitest';
import { createInspection, featureAt, judgeFinished, suggestNext } from '../src/cnc/inspection';
import { measurePart } from '../src/cnc/measurement';
import { buildPart, fitTolerance, generalTolerance, hasBackSteps } from '../src/cnc/partBuilder';
import { generatePart, MAX_DIFFICULTY, parseGeneratedId } from '../src/cnc/partGenerator';
import { createDefaultHeader, type AbspanenStep, type EdgeTreatment, type Program, type ProgramStep, type StechenStep } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { StockProfile } from '../src/cnc/stock';
import { buildUpFactor, chatterFactor, measureSurfaces, roughnessRa, surfacesForSetup } from '../src/cnc/surface';

/** Sägeschnitt: so rau ist eine unbearbeitete Stirn (µm) */
const RAW_RA = 12.5;
import { buildTool } from '../src/cnc/toolTable';
import { dimensionsForSetup, extractPart, NUB, partedPart, setup2Outline, turnAround, usualSetups } from '../src/cnc/workpiece';
import { findMaterial } from '../src/data/materials';
import { ORDER_PARTS } from '../src/data/orderParts';
import { findPart, type PartDefinition } from '../src/data/parts';
import { DIAMETERS } from '../src/data/prices';
import { TOOL_CATALOG } from '../src/data/tools';
import { layoutDrawing } from '../src/ui/drawingLayout';

const steel = findMaterial('11SMnPb30')!;
const finisher = TOOL_CATALOG.get('SCHLICHTER_35')!;

describe('Rauheit', () => {
  const base = { feed: 0.1, tool: finisher, material: steel, vc: 250 };

  it('ist etwa ein Viertel der Rautiefe', () => {
    expect(roughnessRa(base)).toBeCloseTo(0.78, 2);
    // doppelter Vorschub vervierfacht, größerer Eckenradius glättet
    expect(roughnessRa({ ...base, feed: 0.2 })).toBeCloseTo(3.13, 2);
    expect(roughnessRa({ ...base, tool: { ...finisher, noseRadius: 0.8 } })).toBeCloseTo(0.39, 2);
    expect(roughnessRa({ ...base, feed: 0.02 })).toBe(0.3);
  });

  it('wird durch Werkstoff, kleine vc, Verschleiß und Ausspannung rauer', () => {
    const good = roughnessRa(base);
    expect(roughnessRa({ ...base, material: findMaterial('S235JR')! })).toBeGreaterThan(good);
    expect(roughnessRa({ ...base, vc: 60 })).toBeGreaterThan(good * 1.5);
    expect(roughnessRa({ ...base, wear: 1 })).toBeCloseTo(good * 1.8, 5);
    expect(roughnessRa({ ...base, overhang: 5 })).toBeGreaterThan(good * 2);
    expect(buildUpFactor(steel, 'HM', 0)).toBe(2.5);
    expect(chatterFactor(3)).toBe(1);
  });
});

describe('Oberfläche am Werkstück', () => {
  it('merkt sich Mantel und Stirn, auch nach Abstechen und Umdrehen', () => {
    const stock = new StockProfile(-50, 1, 12.5, 0);
    expect(stock.faceRa('vorne')).toBe(RAW_RA);
    const shape = { noseRadius: 0.4, cutting: [], body: [], insert: [], cuttingEdgeLength: 99 };
    // plandrehen auf Z0, längs auf Ø 20 bis Z −30
    for (let i = 0; i < 2; i++) stock.sweep({ z: 0.4 + (1 - i) * 0.5, r: 14 }, { z: 0.4 + (1 - i) * 0.5, r: -0.4 }, shape, true, 2.2);
    stock.sweep({ z: 1.5, r: 10.4 }, { z: -30, r: 10.4 }, shape, true, 0.8);
    expect(stock.faceRa('vorne')).toBeCloseTo(2.2, 5);
    expect(stock.raAt(-15)).toBeCloseTo(0.8, 5);
    expect(stock.raAt(-40)).toBe(RAW_RA);
    // roh ist nur, was nie ein Werkzeug gesehen hat
    expect(stock.rawAt(-40)).toBe(true);
    expect(stock.rawAt(-15)).toBe(false);
    expect(stock.rawFace('vorne')).toBe(false);
    const flipped = stock.mirrored();
    expect(flipped.faceRa('hinten')).toBeCloseTo(2.2, 5);
    expect(flipped.raAt(15)).toBeCloseTo(0.8, 5);
    const part = stock.section(stock.indexAt(-20), stock.indexAt(-0.005));
    expect(part.faceRa('vorne')).toBeCloseTo(2.2, 5);
    expect(part.clone().shifted(5).faceRa('vorne')).toBeCloseTo(2.2, 5);
  });
});

describe('Butzen beim Abstechen', () => {
  const parted = () => StockProfile.fromOutline([{ z: 0, diameter: 20 }, { z: -30, diameter: 20 }]).withBackNub(NUB.radius, NUB.length);

  it('steht über, zählt aber nicht zur Länge', () => {
    const stock = parted();
    expect(stock.nub('hinten')).toBeCloseTo(NUB.length, 2);
    expect(stock.nub('vorne')).toBe(0);
    expect(stock.materialBack()).toBeCloseTo(-30.6, 2);
    expect(stock.faceBack()).toBeCloseTo(-30, 2);
    const turned = turnAround(stock);
    expect(turned.faceFront()).toBeCloseTo(0, 2);
    expect(turned.nub('vorne')).toBeCloseTo(NUB.length, 2);
    expect(StockProfile.loadEnd(stock.saveWhole())!.nub('hinten')).toBeCloseTo(NUB.length, 2);
  });

  it('macht ein fertiges Teil schlecht, einen Zwischenstand nicht', () => {
    const part = findPart('hb-0008')!;
    const stock = StockProfile.fromOutline(part.outline).withBackNub(NUB.radius, NUB.length);
    const finished = createInspection(1, part, 1, stock);
    judgeFinished(finished, part);
    expect(finished.surfaces.find((s) => s.surface.id === 'ra-back')).toMatchObject({ ok: false, nub: true });
    expect(finished.trulyBad).toContain('ra-back');
    expect(createInspection(1, part, 1, stock).trulyBad).not.toContain('ra-back');
    expect(usualSetups(part)).toBe(2);
    // T3 hat keine Oberflächenangaben, der Butzen zählt trotzdem; bei T2 darf er bleiben
    expect(createInspection(1, findPart('distanzbolzen')!, 2, StockProfile.fromOutline(findPart('distanzbolzen')!.outline).withBackNub(0.75, 0.6)).trulyBad).toContain('butzen');
    expect(createInspection(1, findPart('anschlagbolzen')!, 1, parted()).trulyBad).toEqual([]);
    expect(usualSetups(findPart('anschlagbolzen'))).toBe(1);
  });

  it('gehört auch zur Vorschau der Steuerung', () => {
    const stock = new StockProfile(-60, 0, 10, 0);
    stock.sweep({ z: -32, r: 12 }, { z: -32, r: 0 }, { noseRadius: 0, cutting: [{ z: -1.5, r: 0 }, { z: 1.5, r: 0 }, { z: 1.5, r: 12 }, { z: -1.5, r: 12 }], body: [], insert: [], cuttingEdgeLength: 12 });
    expect(partedPart(stock)!.stock.nub('hinten')).toBeGreaterThan(0);
  });
});

describe('Bauteile bauen', () => {
  const spec = {
    id: 't', name: 'Test', drawingNumber: 'T-1', material: 'C45', difficulty: 4,
    sections: [{ diameter: 16, length: 20, fit: 'h11' as const, ra: 1.6 }, { diameter: 27, length: 8 }, { diameter: 18, length: 12 }],
    chamferFront: 1, chamferBack: 0.5, groove: { section: 0, offset: 5, width: 3, diameter: 14 },
  };

  it('leitet Kontur, Maße und zweite Aufspannung ab', () => {
    const part = buildPart(spec);
    expect(hasBackSteps(spec)).toBe(true);
    expect(hasBackSteps({ ...spec, sections: spec.sections.slice(0, 2) })).toBe(false);
    expect(part.dimensions.map((d) => d.id)).toEqual(['d1', 'd2', 'l1', 'groove-position', 'groove-width', 'groove-diameter', 'chamfer-front', 'd3', 'l3', 'chamfer-back', 'length']);
    expect(part.setup1Dimensions!.find((d) => d.id === 'length')).toMatchObject({ nominal: 40.2, finishedNominal: 40 });
    expect(part.surfaces!.map((s) => s.id)).toEqual(['ra-front', 'ra1', 'ra2', 'ra3', 'ra-back']);
    expect(part.setup1Surfaces!.map((s) => s.id)).toEqual(['ra-front', 'ra1', 'ra2']);
    expect(fitTolerance('h9', 20)).toBe(0.052);
    expect(generalTolerance(40)).toBe(0.3);
  });

  it('misst die ideale Kontur als gut: Absätze, Einstich und Fasen', () => {
    const part = buildPart(spec);
    for (const r of measurePart(part, StockProfile.fromOutline(part.outline))) {
      expect(r.status, `${r.dimension.id} ${r.actual}`).toBe('passend');
      expect(r.actual!).toBeCloseTo(r.dimension.nominal, 1);
    }
  });

  it('erkennt eine verschobene Schulter und einen zu breiten Einstich', () => {
    const part = buildPart(spec);
    const bad = buildPart({ ...spec, sections: [{ ...spec.sections[0]!, length: 20.6 }, spec.sections[1]!, { ...spec.sections[2]!, length: 11.4 }], groove: { ...spec.groove, width: 3.3 } });
    const result = measurePart(part, StockProfile.fromOutline(bad.outline));
    const of = (id: string) => result.find((r) => r.dimension.id === id)!;
    expect(of('l1').actual).toBeCloseTo(20.6, 1);
    expect(of('l1').status).toBe('uebermass');
    expect(of('groove-width').actual).toBeCloseTo(3.3, 1);
    expect(of('groove-width').status).toBe('uebermass');
    expect(of('length').status).toBe('passend');
  });

  it('findet am Messplatz Schulter, Einstich und Stirn', () => {
    const part = buildPart(spec);
    const inspection = createInspection(1, part, 2, StockProfile.fromOutline(part.outline));
    expect(featureAt(inspection, -19.8, 8)).toBe('l1');
    expect(featureAt(inspection, -6.5, 7.8)).toBe('groove-width');
    expect(featureAt(inspection, -6.5, 1)).toBe('groove-diameter');
    expect(featureAt(inspection, -4.6, 7.8)).toBe('groove-position');
    expect(featureAt(inspection, -24, 10)).toBe('d2');
    expect(featureAt(inspection, -0.2, 2)).toBe('length');
  });

  it('zeichnet alle Maße und die Oberflächen', () => {
    for (const part of [buildPart(spec), ...ORDER_PARTS]) {
      const layout = layoutDrawing(part);
      expect(layout.dimensions.map((d) => d.id).sort()).toEqual(part.dimensions.map((d) => d.id).sort());
      const special = part.surfaces!.filter((s) => s.special).length;
      expect(layout.surfaces).toHaveLength(special + 1);
    }
  });
});

// ------------------------------------------------------------------ Fertigbarkeit

const noEdges = (n: number): EdgeTreatment[] => Array.from({ length: n }, () => ({ mode: 'none', value: 0 }));

/** Werkzeuge: Startausrüstung plus schmales Stechwerkzeug aus dem Shop */
const tools = new Map([...TOOL_CATALOG, ['STECHER_2', buildTool({ id: 'STECHER_2', kind: 'abstecher', cuttingWidth: 2, lengthX: 70, lengthZ: 25 })]]);

/** Schreibt ein einfaches Programm: plan, Absätze von außen nach innen, Einstich, abstechen */
function program(part: PartDefinition, setup: 1 | 2): { program: Program; stock: StockProfile | undefined } {
  const spec = part.outline;
  const total = -Math.min(...spec.map((p) => p.z));
  const maxD = Math.max(...spec.map((p) => p.diameter));
  const material = findMaterial(part.material)!;
  const XA = setup === 1 ? DIAMETERS.find((d) => d >= maxD + 2)! : maxD;
  const vc = (material.vcCarbide[0] + material.vcCarbide[1]) / 2;
  const rough = { tool: 'SCHRUPPER_80', edge: 1, F: 0.2, speedMode: 'V' as const, speed: vc, machining: 'schruppen' as const };
  const fine = { tool: 'SCHLICHTER_35', edge: 1, F: 0.08, speedMode: 'V' as const, speed: vc, machining: 'schlichten' as const };
  const step = (s: Partial<AbspanenStep>): AbspanenStep => ({ kind: 'abspanen', direction: 'laengs', X0: XA, Z0: 0, X1: 0, Z1: 0, infeed: 1.5, UX: 0.2, UZ: 0.1, edges: noEdges(3) as AbspanenStep['edges'], ...rough, ...s });

  // Durchmesserabsätze dieser Seite als [Ø, Ende]
  const sections: { d: number; from: number; to: number }[] = [];
  for (const dim of part.dimensions) {
    const surface = part.surfaces!.find((x) => x.id === dim.id.replace(/^d/, 'ra'));
    if (!/^d\d+$/.test(dim.id) || !surface) continue;
    sections.push({ d: dim.nominal + (dim.lowerDeviation + dim.upperDeviation) / 2, from: 0, to: 0 });
  }
  // Enden aus der Kontur: letzte Stelle mit diesem Durchmesser
  const nominal = part.dimensions.filter((x) => /^d\d+$/.test(x.id)).map((x) => x.nominal);
  const collar = nominal.lastIndexOf(Math.max(...nominal));
  const groove = part.dimensions.find((d) => d.kind === 'groove');
  const lengths = new Map(part.dimensions.filter((d) => d.kind === 'length').map((d) => [d.id, d]));
  const endOf = (i: number) => (i < collar ? -lengths.get(`l${i + 1}`)!.nominal : -total);
  const front = part.dimensions.find((d) => d.id === 'chamfer-front')?.nominal ?? 0;
  const back = part.dimensions.find((d) => d.id === 'chamfer-back')?.nominal ?? 0;

  const list = setup === 1
    ? sections.slice(0, collar + 1).map((s, i) => ({ d: s.d, to: endOf(i), chamfer: i === 0 ? front : 0 }))
    : sections.slice(collar + 1).map((s, i) => ({ d: s.d, to: -lengths.get(`l${collar + 2 + i}`)!.nominal, chamfer: i === sections.length - collar - 2 ? back : 0 }));
  if (list.length === 0) list.push({ d: sections[collar]!.d, to: -(back + 1), chamfer: back });
  const behind = setup === 1 ? 0.5 : 0;
  const steps: ProgramStep[] = [
    step({ direction: 'plan', X0: XA + 2, Z0: setup === 1 ? 1 : 0.5, X1: -1.6, Z1: 0, UX: 0, infeed: 1, ...(setup === 2 ? fine : {}) , ...(setup === 2 ? { X1: -0.8 } : {}) }),
  ];
  const cuts = [...list].sort((a, b) => b.d - a.d);
  const reach = (to: number) => (to <= -total + 1e-6 && setup === 1 ? -total - behind - 4 : to);
  let x0 = XA;
  for (const c of cuts) {
    if (c.d < x0 - 0.05) steps.push(step({ X0: x0, X1: c.d, Z1: reach(c.to) }));
    x0 = Math.min(x0, c.d);
  }
  if (setup === 1) steps.push(step({ ...fine, direction: 'plan', X0: Math.min(...list.map((c) => c.d)) + 2, Z0: 0.1, X1: -0.8, Z1: 0 }));
  for (const c of [...cuts].reverse()) {
    const edges = noEdges(3) as AbspanenStep['edges'];
    if (c.chamfer) edges[0] = { mode: 'chamfer', value: c.chamfer };
    steps.push(step({ ...fine, X0: XA, X1: c.d, Z1: reach(c.to), edges, Z0: c.chamfer ? 0 : 0.5 }));
  }
  if (groove && (setup === 1) === (groove.z! >= (collar < nominal.length - 1 ? endOfCollar() : -total))) {
    steps.push({ kind: 'stechen', operation: 'einstechen', tool: groove.nominal >= 3 ? 'ABSTECHER_3' : 'STECHER_2', edge: 1, F: 0.06, speedMode: 'V', speed: vc * 0.7, X1: XA, X2: part.dimensions.find((d) => d.id === 'groove-diameter')!.nominal, Z0: setup === 1 ? groove.zFrom! : -total - groove.zTo!, B: groove.nominal, XR: 0, SR: 0, edges: noEdges(4) as StechenStep['edges'] });
  }
  function endOfCollar(): number {
    return lengths.get(`l${collar + 2}`)!.zFrom!;
  }
  if (setup === 1) {
    const edges = noEdges(4) as StechenStep['edges'];
    steps.push({ kind: 'stechen', operation: 'abstechen', tool: 'ABSTECHER_3', edge: 1, F: 0.06, speedMode: 'V', speed: vc * 0.7, X1: XA, X2: 0, Z0: -total - behind, B: 0, XR: 3, SR: 500, edges });
  }
  return {
    program: { name: 'AUTO', header: { ...createDefaultHeader(), XA, ZA: setup === 1 ? 1 : 0.5, ZI: -total - 20, ZB: setup === 1 ? -total - 9 : -total + 5, XRA: XA + 6, XT: XA + 60 }, steps },
    stock: setup === 2 ? StockProfile.fromOutline(setup2Outline(part)) : undefined,
  };
}

function check(part: PartDefinition, setup: 1 | 2): void {
  const { program: p, stock } = program(part, setup);
  const result = simulateProgram(p, { materialId: part.material, tools, initialStock: stock });
  const where = `${part.id} Seite ${setup}`;
  expect(result.issues.filter((i) => i.severity === 'fehler'), where).toEqual([]);
  expect(result.crash, where).toBeNull();
  const made = extractPart(result.stock)!;
  const drawn = setup === 2 ? turnAround(made.stock) : made.stock;
  for (const r of measurePart({ ...part, dimensions: dimensionsForSetup(part, setup) }, drawn)) {
    expect(r.status, `${where}: ${r.dimension.id} soll ${r.dimension.nominal} ist ${r.actual}`).toBe('passend');
  }
  // Heinz erkennt an der Form, ob noch eine Spannung kommt
  const next = suggestNext(part, setup === 1 ? partedPart(result.stock)!.stock : drawn, setup);
  expect(next.finished, `${where}: ${next.reasons.join()}`).toBe(setup === 2);
  // die Rückseite ist nach Seite 2 plan, ohne Butzen
  if (setup === 2) {
    expect(drawn.nub('hinten'), where).toBe(0);
    expect(measureSurfaces(part.surfaces!, drawn).find((s) => s.surface.id === 'ra-back')!.ok, where).toBe(true);
  }
  if (setup === 1) {
    for (const s of measureSurfaces(surfacesForSetup(part, 1), drawn)) expect(s.ok, `${where}: ${s.surface.id} Ra ${s.ra} ≤ ${s.surface.ra}`).toBe(true);
  }
}

describe('Teile sind fertigbar', () => {
  // Teile mit Bohrung, Gewinde, Freistich oder Kontur brauchen die neuen Zyklen: eigene Tests in partFeatures.test.ts
  for (const part of ORDER_PARTS.filter((p) => !p.features)) {
    it(`${part.drawingNumber} ${part.name}`, () => {
      check(part, 1);
      check(part, 2);
      expect(part.dimensions.filter((d) => d.kind === 'chamfer')).toHaveLength(2);
    });
  }

  it('der Generator liefert fertigbare Teile in allen Stufen', () => {
    let grooves = 0;
    const backSteps = [0, 0, 0, 0, 0, 0];
    for (let level = 1; level <= MAX_DIFFICULTY; level++) {
      for (let seed = 1; seed <= 6; seed++) {
        const part = generatePart(level, seed);
        if (part.grooveWidth) grooves++;
        // Fasen an beiden Enden, hinten oft eigene Absätze
        expect(part.dimensions.filter((d) => d.kind === 'chamfer').map((d) => d.id)).toEqual(['chamfer-front', 'chamfer-back']);
        if (part.dimensions.some((d) => /^l\d$/.test(d.id) && (d.zFrom ?? 0) < -0.01)) backSteps[level]!++;
        check(part, 1);
        check(part, 2);
      }
    }
    expect(grooves).toBeGreaterThan(2);
    expect(backSteps[1]).toBe(0);
    expect(backSteps[5]).toBeGreaterThanOrEqual(5);
    expect(backSteps[4]! + backSteps[3]!).toBeGreaterThan(2);
  }, 60000);

  it('derselbe Startwert ergibt dasselbe Teil', () => {
    expect(generatePart(4, 77)).toEqual(generatePart(4, 77));
    expect(findPart('gen:4:77')).toEqual(generatePart(4, 77));
    expect(parseGeneratedId('gen:9:1')).toBeNull();
    expect(findPart('gen:x')).toBeUndefined();
  });
});

describe('Lieferzustand der Stange', () => {
  const surface = (ra: number) => [{ id: 'm', label: 'Ø 25', kind: 'mantel' as const, ra, zFrom: -5, zTo: -20 }];

  it('gewalzt bleibt roh zu rau und wird als nicht überdreht erkannt', () => {
    const stock = new StockProfile(-50, 0, 12.5, 0).setRawShell(25);
    const [result] = measureSurfaces(surface(3.2), stock);
    expect(result!.ra).toBe(25);
    expect(result!.ok).toBe(false);
    expect(result!.raw).toBe(true);
  });

  it('gezogen darf roh bleiben, wenn die Oberfläche reicht', () => {
    const stock = new StockProfile(-50, 0, 12.5, 0).setRawShell(1.6);
    expect(measureSurfaces(surface(3.2), stock)[0]!.ok).toBe(true);
    const strict = measureSurfaces(surface(0.8), stock)[0]!;
    expect(strict.ok).toBe(false);
    expect(strict.raw).toBe(true);
  });

  it('roh bleibt roh, auch nach Speichern und Laden', () => {
    const stock = new StockProfile(-50, 0, 12.5, 0).setRawShell(25);
    const shape = { noseRadius: 0.4, cutting: [], body: [], insert: [], cuttingEdgeLength: 99 };
    stock.sweep({ z: 1, r: 12 }, { z: -10, r: 12 }, shape, true, 1.2);
    const loaded = StockProfile.loadEnd(stock.saveEnd()!)!;
    // vorne überdreht, dahinter noch Walzhaut
    expect(loaded.rawAt((loaded.materialFront() ?? 0) - 5)).toBe(false);
    const raw = StockProfile.loadRaw(stock.saveRaw())!;
    expect(raw.rawAt(-30)).toBe(true);
    expect(raw.raAt(-30)).toBe(25);
  });
});
