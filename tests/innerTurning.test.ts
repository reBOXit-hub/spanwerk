import { describe, expect, it } from 'vitest';
import { createDefaultAbspanen, createDefaultBohren, createDefaultHeader, validateProgram, type AbspanenStep, type Program } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { buildToolShape } from '../src/cnc/toolShape';
import { boringBar, boringBarGeometry, TOOL_CATALOG, type ToolData } from '../src/data/tools';
import { StockProfile } from '../src/cnc/stock';
import { edgeCorners } from '../src/cnc/edges';
import { HOME, MachineSession } from '../src/cnc/machineSession';
import { BUTTON, PROBE, PROBE_MID } from '../src/cnc/probe';
import { createDefaultToolTable, createDefaultWorkOffsets, findTool, loadTool } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { addProduct } from '../src/core/toolStore';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { findProduct } from '../src/data/toolShop';

const BAR = boringBar(8, 'BOHRSTANGE_8');
const tools = new Map<string, ToolData>([...TOOL_CATALOG, [BAR.id, BAR]]);

function inner(step: Partial<AbspanenStep>): AbspanenStep {
  return {
    ...createDefaultAbspanen(createDefaultHeader()),
    tool: 'BOHRSTANGE_8',
    position: 'innen',
    F: 0.1,
    speed: 150,
    X0: 10,
    X1: 16,
    Z0: 0,
    Z1: -12,
    infeed: 1,
    UX: 0.2,
    UZ: 0.1,
    ...step,
  };
}

function program(...steps: AbspanenStep[]): Program {
  const header = { ...createDefaultHeader(), XA: 30, ZA: 0, ZI: -50, ZB: -40, XRA: 36 };
  return {
    name: 'INNEN',
    header,
    steps: [{ ...createDefaultBohren(), tool: 'BOHRER_10', Z1: -25, infeed: 10, speed: 25, F: 0.12 }, ...steps],
  };
}

function boreRadius(stock: StockProfile, z: number): number {
  const segs = stock.intervalsAt(stock.indexAt(z));
  return segs.length === 0 ? Number.POSITIVE_INFINITY : segs[0]!;
}

describe('Bohrstange', () => {
  it('Spitze oben, Schaft darunter: passt ab der Mindestbohrung', () => {
    const shape = buildToolShape(BAR);
    const top = Math.max(...shape.cutting.map((p) => p.r)) ;
    expect(top).toBeLessThanOrEqual(BAR.noseRadius + 1e-9);
    const g = boringBarGeometry(8);
    expect(g.minBore).toBe(10);
    // Schaft-Unterkante: Spitze minus Spitzenhöhe minus halber Schaft
    const bottom = Math.min(...shape.body.map((p) => p.r));
    expect(bottom).toBeCloseTo(BAR.noseRadius - g.tipHeight - 4, 6);
  });
});

describe('Innen abspanen', () => {
  it('Ecken liegen gespiegelt: Öffnung, Absatz, Übergang zur Bohrung', () => {
    const corners = edgeCorners(inner({}));
    expect(corners.map((c) => [c.index, c.z, c.r, c.kind])).toEqual([
      [0, 0, 8, 'outer'],
      [1, -12, 8, 'inner'],
      [2, -12, 5, 'outer'],
    ]);
  });

  it('schruppt und schlichtet in der Bohrung auf Ø 16 mit Fasen', () => {
    const p = program(
      inner({ machining: 'schruppen' }),
      inner({ machining: 'schlichten', F: 0.08, edges: [{ mode: 'chamfer', value: 1 }, { mode: 'none', value: 0 }, { mode: 'chamfer', value: 0.5 }] }),
    );
    const issues = validateProgram(p, tools);
    expect(issues.filter((i) => i.severity === 'fehler')).toEqual([]);
    const result = simulateProgram(p, { materialId: '11SMnPb30', tools });
    expect(result.crash).toBeNull();
    const stock = result.stock;
    expect(boreRadius(stock, -6)).toBeCloseTo(8, 1);
    // Fase 1 × 45° an der Öffnung: 0,5 mm tief ist der Radius 8,5
    expect(boreRadius(stock, -0.5)).toBeCloseTo(8.5, 1);
    // hinter dem Absatz die Bohrung Ø 10, kurz hinter der Absatzfläche noch die Fase 0,5
    expect(boreRadius(stock, -15)).toBeCloseTo(5, 1);
    expect(boreRadius(stock, -12.25)).toBeCloseTo(5.25, 1);
    // außen bleibt das Rohteil
    expect(stock.outerRadiusAt(-6)).toBeCloseTo(15, 6);
  });

  it('plan innen ergibt dieselbe Kontur', () => {
    const p = program(
      inner({ machining: 'schruppen', direction: 'plan' }),
      inner({ machining: 'schlichten', direction: 'plan', F: 0.08 }),
    );
    const result = simulateProgram(p, { materialId: '11SMnPb30', tools });
    expect(result.crash).toBeNull();
    expect(boreRadius(result.stock, -6)).toBeCloseTo(8, 1);
    expect(boreRadius(result.stock, -15)).toBeCloseTo(5, 1);
  });

  it('ohne Vorbohren passt die Stange nicht hinein', () => {
    const p: Program = { ...program(inner({})), steps: [inner({ X0: 0 })] };
    const result = simulateProgram(p, { materialId: '11SMnPb30', tools });
    expect(validateProgram(p, tools).some((i) => i.field === 'X0' && i.severity === 'warnung')).toBe(true);
    expect(result.crash).not.toBeNull();
  });

  it('braucht eine Bohrstange', () => {
    const issues = validateProgram(program(inner({ tool: 'SCHRUPPER_80' })), tools);
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'T')).toBe(true);
  });
});

describe('Innendrehen an der Maschine', () => {
  function measure(s: MachineSession, id: string): void {
    s.pos = { x: HOME.x, z: HOME.z };
    expect(s.applyTsm(id, null, 'M3').ok, id).toBe(true);
    expect(s.startToolMeasure().ok).toBe(true);
    const tool = findTool(s.toolTable, id)!;
    const truth = trueToolLengths(tool);
    const rho = tool.noseRadius;
    if (s.probeAxesFor(tool).includes('X')) {
      if (tool.kind === 'drehen-innen') {
        // Bohrstange: von unten an den unteren Knopf, die Schneide zeigt nach oben
        const c = { z: PROBE_MID.z, r: PROBE.rMin - BUTTON.height - 8 - rho };
        s.pos = { x: 2 * (c.r + rho) + truth.X, z: c.z - rho + truth.Z };
        expect(s.probeButton).toBe('unten');
      } else {
        s.pos = { x: 2 * (PROBE.rMax + 8) + truth.X, z: PROBE_MID.z - rho + truth.Z };
      }
      expect(s.probeCheck('X')?.ready, `${id} X ${s.probeCheck('X')?.text}`).toBe(true);
      expect(s.selectProbeAxis('X').ok).toBe(true);
      expect(s.startProbing().ok).toBe(true);
      for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    }
    // Rundungsmittelpunkt auf Höhe des rechten Knopfs; bei der Bohrstange liegt die Schneide über dem Mittelpunkt
    const x = tool.kind === 'drehen-innen' ? 2 * (PROBE_MID.r + rho) : 2 * (PROBE_MID.r - 2 * rho);
    s.pos = { x: x + truth.X, z: PROBE.zMax + 12 + truth.Z };
    expect(s.selectProbeAxis('Z').ok).toBe(true);
    expect(s.startProbing().ok, `${id} Z ${s.probeCheck('Z')?.text}`).toBe(true);
    for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    expect(findTool(s.toolTable, id)!.measured, id).toBe(true);
    s.endToolMeasure();
    s.pos = { x: HOME.x, z: HOME.z };
  }

  it('bohrt vor und dreht innen auf Ø 14, der Prüfer misst die Bohrung', () => {
    let table = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
    const bought = addProduct(table, findProduct('BOHRSTANGE_8')!);
    if (!bought.ok) throw new Error(bought.message);
    table = bought.table;
    for (const [id, slot] of [['BOHRER_10', 4], ['BOHRSTANGE_8', 5]] as const) {
      const r = loadTool(table, id, slot);
      if (!r.ok) throw new Error(r.message);
      table = r.table;
    }
    const s = new MachineSession(BAUER_DL180, table, createDefaultWorkOffsets());
    const program = createTutorialT2();
    program.steps.splice(1, 0,
      { ...createDefaultBohren(), tool: 'BOHRER_10', Z1: -20, infeed: 8, speed: 25, F: 0.12 },
      inner({ X0: 10, X1: 14, Z1: -8, machining: 'schruppen' }),
      inner({ X0: 10, X1: 14, Z1: -8, machining: 'schlichten', F: 0.08, edges: [{ mode: 'chamfer', value: 0.5 }, { mode: 'none', value: 0 }, { mode: 'none', value: 0 }] }),
    );
    s.loadJob({ id: 't2', program, materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
    expect(s.toggleDoor().ok).toBe(true);
    expect(s.clampBlank(s.suggestedKind!, s.requiredProtrusion).ok).toBe(true);
    expect(s.toggleDoor().ok).toBe(true);
    for (const id of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3', 'BOHRER_10', 'BOHRSTANGE_8']) measure(s, id);
    expect(s.setZeroAuto().ok).toBe(true);
    expect(s.setMode('AUTO').ok).toBe(true);
    s.single = 'aus';
    if (!s.ncStart().ok) expect(s.ncStart().ok).toBe(true);
    let state = s.run?.state;
    for (let k = 0; k < 50; k++) {
      for (let i = 0; i < 100000 && s.run?.state === 'laeuft'; i++) s.update(0.05);
      state = s.run?.state;
      if (state !== 'halt') break;
      s.ncStart();
    }
    expect(s.crash?.explanation ?? '').toBe('');
    expect(state).toBe('fertig');
  }, 60000);
});
