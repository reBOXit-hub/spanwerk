import { describe, expect, it } from 'vitest';
import { createDefaultBohren, createDefaultHeader, drillTipZ, validateProgram, type BohrenStep, type Program } from '../src/cnc/program';
import { effectiveRpm, simulateProgram } from '../src/cnc/simulator';
import { DRILL_BREAK, DRILL_REENTRY, generateToolpath } from '../src/cnc/toolpath';
import { drillTipLength } from '../src/cnc/toolShape';
import { BAUER_DL180 } from '../src/data/machines';
import { drillTool, TOOL_CATALOG, type ToolData } from '../src/data/tools';

const ANBOHRER = drillTool('anbohrer', 10, 'ANBOHRER_10');
const SENKER = drillTool('senker', 16, 'SENKER_16');
const tools = new Map<string, ToolData>([...TOOL_CATALOG, [ANBOHRER.id, ANBOHRER], [SENKER.id, SENKER]]);

function program(step: Partial<BohrenStep>): Program {
  return { name: 'BOHREN', header: createDefaultHeader(), steps: [{ ...createDefaultBohren(), ...step }] };
}

function simulate(p: Program) {
  return simulateProgram(p, { materialId: '11SMnPb30', tools });
}

function holeRadius(p: Program, z: number): number {
  const stock = simulate(p).stock;
  const segs = stock.intervalsAt(stock.indexAt(z));
  return segs.length === 0 ? Number.POSITIVE_INFINITY : segs[0]!;
}

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);

describe('Bohren mittig: Prüfung', () => {
  it('ein normaler Schritt ist in Ordnung', () => {
    const issues = validateProgram(program({ tool: 'BOHRER_10', Z1: -20, infeed: 0 }), tools);
    expect(issues.filter((i) => i.severity !== 'hinweis')).toEqual([]);
  });

  it('braucht ein Bohrwerkzeug', () => {
    const issues = validateProgram(program({ tool: 'SCHRUPPER_80' }), tools);
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'T')).toBe(true);
  });

  it('ein Spiralbohrer kennt keinen Fasen-Ø', () => {
    const issues = validateProgram(program({ tool: 'BOHRER_10', depthMode: 'durchmesser', diameter: 6 }), tools);
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'diameter')).toBe(true);
  });

  it('der Senker schafft nur seinen eigenen Ø', () => {
    const issues = validateProgram(program({ tool: 'SENKER_16', depthMode: 'durchmesser', diameter: 18 }), tools);
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'diameter')).toBe(true);
  });

  it('warnt vor zu tiefem Bohren am Stück ohne Innenkühlung', () => {
    const oneGo = validateProgram(program({ tool: 'BOHRER_10', Z1: -35, infeed: 0 }), tools);
    expect(oneGo.some((i) => i.severity === 'warnung' && i.field === 'infeed')).toBe(true);
    const breaking = validateProgram(program({ tool: 'BOHRER_10', Z1: -35, infeed: 10, peck: 'spanbruch' }), tools);
    expect(breaking.some((i) => i.severity === 'warnung' && i.field === 'peck')).toBe(true);
    const clearing = validateProgram(program({ tool: 'BOHRER_10', Z1: -35, infeed: 10, peck: 'entspaenen' }), tools);
    expect(clearing.filter((i) => i.severity === 'warnung')).toEqual([]);
  });

  it('tiefer als die Spannuten geht nicht', () => {
    const issues = validateProgram({ ...program({ tool: 'BOHRER_6', Z1: -70, infeed: 5 }), header: { ...createDefaultHeader(), ZI: -100, ZB: -90 } }, tools);
    expect(issues.some((i) => i.severity === 'fehler' && i.field === 'Z1')).toBe(true);
  });
});

describe('Bohren mittig: Tiefe', () => {
  it('Spitze oder Schaft als Bezug', () => {
    const drill = tools.get('BOHRER_10')!;
    const cone = drillTipLength(10, 118);
    expect(drillTipZ({ ...createDefaultBohren(), Z1: -20, depthRef: 'spitze' }, drill)).toBe(-20);
    expect(drillTipZ({ ...createDefaultBohren(), Z1: -20, depthRef: 'schaft' }, drill)).toBeCloseTo(-20 - cone, 9);
  });

  it('Anbohrer mit Fasen-Ø: die Steuerung rechnet die Tiefe', () => {
    // 90°: Ø 6 an der Planfläche → Spitze 3 mm tief
    expect(drillTipZ({ ...createDefaultBohren(), depthMode: 'durchmesser', diameter: 6 }, ANBOHRER)).toBeCloseTo(-3, 9);
    const p = program({ tool: 'ANBOHRER_10', depthMode: 'durchmesser', diameter: 6, infeed: 0, speed: 80, F: 0.08 });
    expect(holeRadius(p, -0.01)).toBeCloseTo(3, 1);
    expect(holeRadius(p, -1.5)).toBeCloseTo(1.5, 1);
  });

  it('der Spiralbohrer lässt im Sackloch die 118°-Spitze stehen', () => {
    const p = program({ tool: 'BOHRER_10', Z1: -20, infeed: 0 });
    expect(holeRadius(p, -10)).toBeCloseTo(5, 2);
    expect(holeRadius(p, -19)).toBeCloseTo(tan(59), 1);
    expect(holeRadius(p, -20.5)).toBe(0);
  });
});

describe('Bohren mittig: Werkzeugbahn', () => {
  it('Entspänen fährt zwischen den Zustellungen ganz heraus', () => {
    const p = program({ tool: 'BOHRER_10', Z1: -20, infeed: 8, peck: 'entspaenen' });
    const moves = generateToolpath(p, tools).moves.filter((m) => m.stepIndex === 0);
    const feeds = moves.filter((m) => m.type === 'vorschub');
    // 20 mm in drei gleichen Stücken
    expect(feeds.map((m) => m.to.z)).toEqual([-20 / 3, (-2 * 20) / 3, -20].map((z) => expect.closeTo(z, 9)));
    expect(feeds.every((m) => m.to.r === 0 && m.toolDiameter === 10)).toBe(true);
    // nach jedem Stück zurück auf Z0 + SC, dann im Eilgang bis kurz vor den Grund
    const start = p.header.SC;
    const outs = moves.filter((m) => m.type === 'eilgang' && Math.abs(m.to.z - start) < 1e-9 && m.to.r === 0);
    expect(outs.length).toBeGreaterThanOrEqual(3);
    const reentry = moves.find((m) => m.type === 'eilgang' && Math.abs(m.to.z - (-20 / 3 + DRILL_REENTRY)) < 1e-9);
    expect(reentry).toBeDefined();
    // die Späne zählen nach jedem Entspänen neu
    expect(feeds.map((m) => m.chipsTo)).toEqual([20 / 3, 20 / 3, 20 / 3].map((v) => expect.closeTo(v, 9)));
  });

  it('Spanbruch zieht nur kurz zurück, die Späne bleiben im Loch', () => {
    const p = program({ tool: 'BOHRER_10', Z1: -20, infeed: 10, peck: 'spanbruch' });
    const moves = generateToolpath(p, tools).moves.filter((m) => m.stepIndex === 0);
    const back = moves.find((m) => m.type === 'eilgang' && Math.abs(m.to.z - (-10 + DRILL_BREAK)) < 1e-9);
    expect(back).toBeDefined();
    const feeds = moves.filter((m) => m.type === 'vorschub');
    expect(feeds.at(-1)!.chipsTo).toBeCloseTo(20, 9);
  });

  it('vc gilt am Bohrer-Ø: die Drehzahl hängt nicht vom Werkstück ab', () => {
    const p = program({ tool: 'BOHRER_10', speedMode: 'V', speed: 25 });
    const feed = generateToolpath(p, tools).moves.find((m) => m.type === 'vorschub')!;
    // n = 25 · 1000 / (π · 10) ≈ 796 1/min
    expect(effectiveRpm(feed, 0, 3000, BAUER_DL180)).toBeCloseTo(25000 / (Math.PI * 10), 6);
  });
});

describe('Bohren mittig: Simulation', () => {
  it('in Stücken mit Entspänen läuft es durch', () => {
    const result = simulate(program({ tool: 'BOHRER_10', Z1: -35, infeed: 10, peck: 'entspaenen' }));
    expect(result.crash).toBeNull();
    expect(result.steps[0]!.cuttingTime).toBeGreaterThan(0);
    expect(result.steps[0]!.maxPower).toBeGreaterThan(0);
  });

  it('zu tief am Stück: Die Späne verklemmen, der Bohrer bricht', () => {
    for (const step of [{ infeed: 0 }, { infeed: 10, peck: 'spanbruch' as const }]) {
      const result = simulate(program({ tool: 'BOHRER_10', Z1: -35, ...step }));
      expect(result.crash?.kind).toBe('spaene');
      // gebrochen bei etwa 3 × Ø = 30 mm Tiefe
      expect(result.crash!.point.z).toBeCloseTo(-30, 1);
      expect(result.crash!.explanation).toContain('Entspänen');
    }
  });

  it('warnt, wenn die Startebene nicht sicher vor dem ungeplanten Rohteil liegt', () => {
    // Rohteil steht 1 mm vor (ZA = 1), Z0 = 0 und SC = 1: Der Bohrer taucht genau an der Stirn ein
    const tight = simulate(program({ tool: 'BOHRER_10', Z1: -15, infeed: 0 }));
    expect(tight.issues.some((i) => i.severity === 'warnung' && i.field === 'Z0' && i.step === 0)).toBe(true);
    const roomy = simulate({ ...program({ tool: 'BOHRER_10', Z1: -15, infeed: 0 }), header: { ...createDefaultHeader(), SC: 2 } });
    expect(roomy.issues.some((i) => i.field === 'Z0' && i.step === 0)).toBe(false);
  });

  it('Anbohrer und Senker brauchen kein Entspänen', () => {
    const spot = simulate(program({ tool: 'ANBOHRER_10', depthMode: 'durchmesser', diameter: 8, infeed: 0, speed: 80, F: 0.08 }));
    expect(spot.crash).toBeNull();
    const sink = simulate(program({ tool: 'SENKER_16', depthMode: 'durchmesser', diameter: 12, infeed: 0, speed: 60, F: 0.08 }));
    expect(sink.crash).toBeNull();
  });
});
