import { describe, expect, it } from 'vitest';
import { HOME, MachineSession } from '../src/cnc/machineSession';
import { PROBE, PROBE_MID } from '../src/cnc/probe';
import { StockProfile } from '../src/cnc/stock';
import { createDefaultToolTable, createDefaultWorkOffsets, defaultLengths, findTool, loadTool, normalizeToolTable, setOverhang } from '../src/cnc/toolTable';
import { buildToolShape, drillTipLength } from '../src/cnc/toolShape';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { addProduct } from '../src/core/toolStore';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { findProduct } from '../src/data/toolShop';
import { drillGeometry, drillTool, TOOLS } from '../src/data/tools';
import { createDefaultBohren, type BohrenStep } from '../src/cnc/program';

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

/** Radius des Lochs an der Stelle z (innere Grenze des Materials, 0 = kein Loch) */
function holeRadius(stock: StockProfile, z: number): number {
  const segs = stock.intervalsAt(stock.indexAt(z));
  return segs.length === 0 ? Number.POSITIVE_INFINITY : segs[0]!;
}

describe('Bohrwerkzeuge', () => {
  it('haben den echten Spitzenwinkel und DIN-338-Spannuten', () => {
    const drill = drillTool('bohrer', 10, 'B10');
    expect(drill.insertAngle).toBe(118);
    expect(drill.cuttingMaterial).toBe('HSS');
    expect(drill.cuttingEdgeLength).toBe(87);
    // ohne Innenkühlung bis etwa 3 × Ø in einem Zug
    expect(drill.maxDepth).toBe(30);
    expect(drillTool('anbohrer', 10, 'A10').insertAngle).toBe(90);
    expect(drillTool('senker', 16, 'S16').insertAngle).toBe(90);
    // Kegelspitze: Ø 10, 118° → 5 / tan 59° ≈ 3,0 mm
    expect(drillTipLength(10, 118)).toBeCloseTo(5 / tan(59), 6);
    expect(drillTipLength(10, 90)).toBeCloseTo(5, 6);
  });

  it('die Startbohrer sind Spiralbohrer 118°', () => {
    for (const d of [6, 8, 10]) {
      const tool = TOOLS.find((t) => t.id === `BOHRER_${d}`)!;
      expect(tool.kind).toBe('bohrer');
      expect(tool.insertAngle).toBe(118);
      expect(tool.label).toBe(`HSS-Spiralbohrer Ø ${d}, 118°`);
    }
  });

  it('ein Spiralbohrer hinterlässt im Sackloch die 118°-Spitze', () => {
    const stock = new StockProfile(-40, 0, 12, 0, 0.01);
    const shape = buildToolShape(drillTool('bohrer', 10, 'B10'));
    const hit = stock.sweep({ z: 5, r: 0 }, { z: -20, r: 0 }, shape);
    expect(hit.maxDepth).toBeGreaterThan(4.9);
    expect(hit.bodyContact).toBe(0);
    expect(hit.blockContact).toBe(0);
    // voller Ø 10 oberhalb der Spitze
    expect(holeRadius(stock, -10)).toBeCloseTo(5, 2);
    // 1,5 mm über der Spitze ist der Kegel erst 1,5 · tan 59° breit
    expect(holeRadius(stock, -18.5)).toBeCloseTo(1.5 * tan(59), 1);
    // unter der Spitze bleibt alles Material
    expect(holeRadius(stock, -21)).toBe(0);
  });

  it('der Anbohrer macht eine 90°-Fase so tief, wie er fährt', () => {
    const stock = new StockProfile(-40, 0, 12, 0, 0.01);
    const shape = buildToolShape(drillTool('anbohrer', 10, 'A10'));
    stock.sweep({ z: 5, r: 0 }, { z: -2, r: 0 }, shape);
    // an der Planseite Ø 4 (2 mm tief, 90°), darunter spitz zulaufend
    expect(holeRadius(stock, -0.005)).toBeCloseTo(2, 1);
    expect(holeRadius(stock, -1)).toBeCloseTo(1, 1);
  });

  it('der Senker fasst eine Bohrung an', () => {
    const stock = new StockProfile(-40, 0, 12, 3, 0.01);
    const shape = buildToolShape(drillTool('senker', 16, 'S16'));
    stock.sweep({ z: 5, r: 0 }, { z: -6, r: 0 }, shape);
    // Kegel 90° mit der Spitze 6 mm tief: an der Planseite r = 6
    expect(holeRadius(stock, -0.005)).toBeCloseTo(6, 1);
    // ab 3 mm Tiefe ist es wieder die vorhandene Bohrung
    expect(holeRadius(stock, -4)).toBeCloseTo(3, 2);
  });

  it('zu tief gebohrt stößt die Spannzange ans Werkstück', () => {
    const tool = drillTool('bohrer', 6, 'B6');
    const shape = buildToolShape(tool);
    const g = drillGeometry('bohrer', 6);
    const stock = new StockProfile(-200, 0, 12, 0, 0.05);
    const hit = stock.sweep({ z: 5, r: 0 }, { z: -(g.overhang + 5), r: 0 }, shape, false);
    expect(hit.blockContact).toBeGreaterThan(0);
  });

  it('Bohrwerkzeuge sitzen in der Drehmitte: Länge X = 0, Ausspannung fest', () => {
    const table = createDefaultToolTable(8, () => 0.4);
    const drill = findTool(table, 'BOHRER_8')!;
    expect(defaultLengths(drill).X).toBe(0);
    expect(trueToolLengths(drill).X).toBe(0);
    expect(setOverhang(table, 'BOHRER_8', 40).ok).toBe(false);
  });

  it('alte Spielstände bekommen den Spitzenwinkel nachgetragen', () => {
    const table = createDefaultToolTable(8, () => 0.4);
    const old = JSON.parse(JSON.stringify(table)) as { tools: Record<string, unknown>[] };
    const raw = old.tools.find((t) => t.id === 'BOHRER_6')!;
    raw.insertAngle = null;
    raw.cuttingEdgeLength = 3;
    raw.label = 'HSS-Spiralbohrer Ø 6';
    const back = normalizeToolTable(old, 8)!;
    const drill = findTool(back, 'BOHRER_6')!;
    expect(drill.insertAngle).toBe(118);
    expect(drill.cuttingEdgeLength).toBe(57);
    expect(drill.label).toBe('HSS-Spiralbohrer Ø 6, 118°');
  });

  it('Anbohrer, Spiralbohrer und Senker gibt es von Anfang an im Shop', () => {
    let table = createDefaultToolTable(8, () => 0.4);
    for (const id of ['ANBOHRER_10', 'BOHRER_12', 'SENKER_16', 'SENKER_20']) {
      const product = findProduct(id)!;
      expect(product.locked, id).toBeUndefined();
      const bought = addProduct(table, product);
      expect(bought.ok, id).toBe(true);
      if (!bought.ok) return;
      table = bought.table;
      const tool = findTool(table, bought.id)!;
      expect(tool.lengthX).toBe(0);
      expect(tool.insertAngle).toBe(id === 'BOHRER_12' ? 118 : 90);
    }
    expect(findTool(table, 'ANBOHRER_10')!.kind).toBe('anbohrer');
    expect(findTool(table, 'SENKER_20')!.kind).toBe('senker');
  });
});

describe('Bohrer vermessen', () => {
  function session(): MachineSession {
    const table = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
    const loaded = loadTool(table, 'BOHRER_10');
    if (!loaded.ok) throw new Error(loaded.message);
    const s = new MachineSession(BAUER_DL180, loaded.table, createDefaultWorkOffsets());
    s.loadJob({ id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
    return s;
  }

  it('nur in Z, X wird abgelehnt', () => {
    const s = session();
    s.pos = { x: HOME.x, z: HOME.z };
    expect(s.applyTsm('BOHRER_10', null, 'M3').ok).toBe(true);
    expect(s.startToolMeasure().ok).toBe(true);
    expect(s.nextProbeAxis).toBe('Z');
    const refused = s.selectProbeAxis('X');
    expect(refused.ok).toBe(false);
    const tool = findTool(s.toolTable, 'BOHRER_10')!;
    const truth = trueToolLengths(tool);
    // Bohrer mittig vor den Knopf rechts stellen
    s.pos = { x: 2 * PROBE_MID.r + truth.X, z: PROBE.zMax + 12 + truth.Z };
    expect(s.probeCheck('Z')?.ready).toBe(true);
    expect(s.selectProbeAxis('Z').ok).toBe(true);
    expect(s.startProbing().ok).toBe(true);
    for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    expect(s.probeDone).toBe(true);
    const measured = findTool(s.toolTable, 'BOHRER_10')!;
    expect(measured.measured).toBe(true);
    expect(measured.lengthZ).toBeCloseTo(truth.Z, 6);
    expect(measured.lengthX).toBe(0);
  });

  it('der Bohrer stößt seitlich am Würfel an, nicht durch ihn hindurch', () => {
    const s = session();
    s.pos = { x: HOME.x, z: HOME.z };
    expect(s.applyTsm('BOHRER_10', null, 'M3').ok).toBe(true);
    expect(s.startToolMeasure().ok).toBe(true);
    const truth = trueToolLengths(findTool(s.toolTable, 'BOHRER_10')!);
    // mittig auf Würfelhöhe rechts daneben, dann mit −Z gegen den Würfel
    s.pos = { x: 2 * (PROBE.rMin + 3) + truth.X, z: PROBE.zMax + 10 + truth.Z };
    s.jogKey = { axis: 'Z', dir: -1, rapid: false };
    for (let t = 0; t < 20 && s.jogKey; t += 0.02) s.update(0.02);
    s.jogKey = null;
    const tip = s.pos.z - truth.Z;
    // er ist gefahren, aber vor dem Knopf rechts stehen geblieben
    expect(tip).toBeLessThan(PROBE.zMax + 6);
    expect(tip).toBeGreaterThan(PROBE.zMax - 1e-6);
  });
});

describe('Bohren an der Maschine', () => {
  function measureTool(s: MachineSession, id: string): void {
    s.pos = { x: HOME.x, z: HOME.z };
    expect(s.applyTsm(id, null, 'M3').ok).toBe(true);
    expect(s.startToolMeasure().ok).toBe(true);
    const tool = findTool(s.toolTable, id)!;
    const truth = trueToolLengths(tool);
    const axes = s.probeAxesFor(tool);
    if (axes.includes('X')) {
      s.pos = { x: 2 * (PROBE.rMax + 8) + truth.X, z: PROBE_MID.z - tool.noseRadius + truth.Z };
      expect(s.selectProbeAxis('X').ok).toBe(true);
      expect(s.startProbing().ok).toBe(true);
      for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    }
    s.pos = { x: 2 * (PROBE_MID.r - tool.noseRadius) + truth.X, z: PROBE.zMax + 12 + truth.Z };
    expect(s.selectProbeAxis('Z').ok).toBe(true);
    expect(s.startProbing().ok).toBe(true);
    for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    expect(findTool(s.toolTable, id)!.measured, id).toBe(true);
    s.endToolMeasure();
    s.pos = { x: HOME.x, z: HOME.z };
  }

  function drillJob(drill: Partial<BohrenStep>): MachineSession {
    const table = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
    const loaded = loadTool(table, 'BOHRER_10');
    if (!loaded.ok) throw new Error(loaded.message);
    const s = new MachineSession(BAUER_DL180, loaded.table, createDefaultWorkOffsets());
    const program = createTutorialT2();
    // nach dem Planen bohren, vor dem Abstechen
    program.steps.splice(1, 0, { ...createDefaultBohren(), tool: 'BOHRER_10', F: 0.12, speed: 25, ...drill });
    s.loadJob({ id: 't2', program, materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
    expect(s.toggleDoor().ok).toBe(true);
    expect(s.clampBlank(s.suggestedKind!, s.requiredProtrusion).ok).toBe(true);
    expect(s.toggleDoor().ok).toBe(true);
    for (const id of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3', 'BOHRER_10']) measureTool(s, id);
    expect(s.setZeroAuto().ok).toBe(true);
    expect(s.setMode('AUTO').ok).toBe(true);
    s.single = 'aus';
    return s;
  }

  function run(s: MachineSession): string {
    // Zeigt die Simulation einen Crash, warnt der erste Druck auf NC-Start nur
    if (!s.ncStart().ok) s.ncStart();
    let state = s.run?.state ?? 'kein Lauf';
    for (let k = 0; k < 50; k++) {
      for (let i = 0; i < 100000 && s.run?.state === 'laeuft'; i++) s.update(0.05);
      state = s.run?.state ?? 'kein Lauf';
      if (state !== 'halt') break;
      s.ncStart();
    }
    return state;
  }

  it('bohrt mit Entspänen sauber durch das Programm', () => {
    const s = drillJob({ Z1: -20, infeed: 8, peck: 'entspaenen' });
    expect(run(s)).toBe('fertig');
    expect(s.crash).toBeNull();
  }, 30000);

  it('zu tief am Stück: Die Späne verklemmen, der Bohrer ist weg', () => {
    const s = drillJob({ Z1: -34, infeed: 0 });
    // erster Druck auf NC-Start: Die Simulation warnt vor dem Crash
    expect(run(s)).toBe('crash');
    expect(s.crash?.kind).toBe('spaene');
    expect(s.crash?.title).toContain('Späne verklemmt');
    expect(s.crash?.explanation).toContain('Entspänen');
    expect(s.crash?.loss).toBe('werkzeug');
  }, 30000);
});
