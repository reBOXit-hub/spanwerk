import { describe, expect, it } from 'vitest';
import { checkContour, reachableProfile, resolveContour, unreachedDepth, type ContourElement, type Pt } from '../src/cnc/contour';
import { createDefaultHeader, validateProgram, type FreistichStep, type KonturStep, type Program } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { buildProgram } from '../src/core/programTasks';
import { CONE } from '../src/data/lessons/tasks';
import { TOOL_CATALOG } from '../src/data/tools';
import { shoulderProfile } from '../src/cnc/partBuilder';
import { createDefaultToolTable, createDefaultWorkOffsets } from '../src/cnc/toolTable';
import { generateToolpath } from '../src/cnc/toolpath';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { Game } from '../src/core/game';
import { handQuantity, HAND_QUANTITIES, type Order } from '../src/core/orders';
import { purchaseStatus } from '../src/core/purchases';
import { createSave, parseSave } from '../src/core/save';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { MINUTES_PER_SECOND, RUN_SPEED } from '../src/data/shift';

/**
 * Ablauf nach dem Durchspielen im Dezember: kleine Stückzahlen, Uhr beim Programmlauf, mehrere
 * Aufträge an einer Maschine mit Material an der Maschine, Einkauf, Freistich.
 */

function newGame(save: ReturnType<typeof parseSave> = null): Game {
  const toolTable = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
  toolTable.tools = toolTable.tools.map((t) => {
    const truth = trueToolLengths(t);
    return { ...t, lengthX: truth.X, lengthZ: truth.Z, measured: true };
  });
  return new Game(BAUER_DL180, { toolTable, workOffsets: createDefaultWorkOffsets() }, save, 42);
}

let nextId = 900;
function addOrder(game: Game, quantity = 2): Order {
  const id = nextId++;
  const order: Order = {
    id, number: `A-${1000 + id}`, customerId: 'brinkmann', partId: 'anschlagbolzen', quantity, price: 20, createdDay: 1, dueDay: 4, validUntil: 2, rush: null,
    status: 'angenommen', finishedDay: null, supply: null, machineId: null, begun: false, parts: [], half: [], scrap: 0,
  };
  game.orders.orders.push(order);
  return order;
}

/** Programm für den Anschlagbolzen öffnen und die Maschine auf den Auftrag einstellen */
function openJob(game: Game, orderId: number | null): void {
  game.enterMachine();
  game.prepareJob('anschlagbolzen', orderId);
  game.session.loadJob({ id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
}

/** Teil spannen, fertigen und auf den Messplatz legen */
function makeOne(game: Game): void {
  const s = game.session;
  if (s.door !== 'offen') s.toggleDoor();
  const clamped = s.clampBlank('stange', 37);
  expect(clamped.ok, clamped.message).toBe(true);
  s.toggleDoor();
  if (!s.zero) expect(s.setZeroAuto().ok).toBe(true);
  expect(s.setMode('AUTO').ok).toBe(true);
  s.single = 'aus';
  s.tempo = 10;
  const start = s.ncStart();
  expect(start.ok, start.message).toBe(true);
  for (let i = 0; i < 20000 && s.run?.state === 'laeuft'; i++) s.update(0.05);
  expect(s.run?.state).toBe('fertig');
  s.toggleDoor();
  const taken = s.takePart();
  expect(taken.ok, taken.message).toBe(true);
}

describe('Stückzahlen ohne Automation', () => {
  it('sind 1 bis 3, nur selten 4', () => {
    expect(handQuantity(() => 0)).toBe(1);
    expect(handQuantity(() => 0.31)).toBe(2);
    expect(handQuantity(() => 0.66)).toBe(3);
    expect(handQuantity(() => 0.97)).toBe(4);
    expect(HAND_QUANTITIES.reduce((sum, [, share]) => sum + share, 0)).toBeCloseTo(1, 9);
  });

  it('gelten für alle Anfragen, solange es keine Automation gibt', () => {
    const game = newGame();
    for (let d = 0; d < 25; d++) game.startNextDay();
    const asked = game.orders.orders.filter((o) => !o.replaces);
    expect(asked.length).toBeGreaterThan(15);
    expect(asked.every((o) => o.quantity >= 1 && o.quantity <= 4)).toBe(true);
    expect(asked.filter((o) => o.quantity === 4).length).toBeLessThanOrEqual(Math.ceil(asked.length * 0.2));
  });
});

describe('Uhr in der Werkstatt', () => {
  it('läuft im Takt der Maschine, solange ein Programm läuft', () => {
    const game = newGame();
    const before = game.clock.minute;
    game.tick(10);
    const idle = game.clock.minute - before;
    expect(idle).toBeCloseTo(10 * MINUTES_PER_SECOND, 6);
    Object.defineProperty(game.session, 'running', { get: () => true });
    const start = game.clock.minute;
    game.tick(12);
    // 12 s echt = 60 s Maschinenzeit bei RUN_SPEED 5
    expect(game.clock.minute - start).toBeCloseTo((12 * RUN_SPEED) / 60, 6);
    game.speed = 4;
    const fast = game.clock.minute;
    game.tick(3);
    expect(game.clock.minute - fast).toBeCloseTo((3 * 4 * RUN_SPEED) / 60, 6);
  });
});

describe('Mehrere Aufträge an einer Maschine', () => {
  it('lassen sich ohne Material buchen, gespannt wird erst mit Material', () => {
    const game = newGame();
    const a = addOrder(game);
    const b = addOrder(game);
    expect(game.startOrder(a.id).ok).toBe(true);
    expect(game.startOrder(b.id).ok).toBe(true);
    expect(game.orders.atMachine).toEqual([a, b]);
    openJob(game, b.id);
    expect(game.attachedOrder).toBe(b);
    if (game.session.door !== 'offen') game.session.toggleDoor();
    const refused = game.session.clampBlank('stange', 37);
    expect(refused.ok).toBe(false);
    expect(refused.message).toContain('kein Material');

    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
    const booked = game.bookMaterial(game.materials.items.find((i) => i.length === 300)!.id, 1);
    expect(booked.ok, booked.message).toBe(true);
    // dasselbe Material gilt für beide Aufträge
    expect(game.supplyFor(a)).toBe(game.supplyFor(b));
    expect(game.session.missingMaterial).toBeNull();
    expect(game.session.clampBlank('stange', 37).ok).toBe(true);
  });

  it('fertigt für den Auftrag im Programm und lässt Material liegen, das ein anderer noch braucht', () => {
    const game = newGame();
    const a = addOrder(game, 1);
    const b = addOrder(game, 1);
    game.startOrder(a.id);
    game.startOrder(b.id);
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 400);
    game.bookMaterial(game.materials.items.find((i) => i.length === 400)!.id, 1);
    openJob(game, b.id);
    makeOne(game);
    game.session.decide('fertig');
    expect(b.parts).toHaveLength(1);
    expect(b.status).toBe('fertig');
    expect(a.parts).toHaveLength(0);
    // a braucht das Material noch: es bleibt an der Maschine
    expect(game.machineStock.length).toBe(1);
    expect(game.abortOrder(a.id).ok).toBe(true);
    expect(a.status).toBe('angenommen');
    expect(game.machineStock).toEqual([]);
  }, 60000);

  it('übernimmt Material aus alten Spielständen an die Maschine', () => {
    const game = newGame();
    const a = addOrder(game);
    game.startOrder(a.id);
    const save = createSave(game);
    // so sah ein Spielstand vor dem Umbau aus: Material am Auftrag
    const old = save.orders!.orders.find((o) => o.id === a.id)!;
    old.supply = { materialId: EXAMPLE_MATERIAL_ID, diameter: 25, pieces: [{ length: 250, count: 1 }] };
    delete save.machineStock;
    const loaded = newGame(parseSave(JSON.stringify(save)));
    const again = loaded.orders.find(a.id)!;
    expect(again.supply).toBeNull();
    expect(loaded.supplyFor(again)?.pieces).toEqual([{ length: 250, count: 1 }]);
  });
});

describe('Messplatz', () => {
  it('hält mehrere Teile, über die man nacheinander entscheidet', () => {
    const game = newGame();
    const order = addOrder(game, 3);
    game.startOrder(order.id);
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 400);
    game.bookMaterial(game.materials.items.find((i) => i.length === 400)!.id, 1);
    openJob(game, order.id);
    makeOne(game);
    // das Erstteil gibt das Programm frei
    game.session.decide('fertig');
    makeOne(game);
    makeOne(game);
    expect(game.session.bench).toHaveLength(2);
    expect(game.progress(order)).toMatchObject({ done: 1, bench: 2, open: 0 });
    game.session.selectBench(0);
    const first = game.session.inspection!.nr;
    game.session.decide('fertig');
    expect(game.session.bench).toHaveLength(1);
    expect(game.session.inspection!.nr).not.toBe(first);
    // der Messplatz kommt mit allen Teilen in den Spielstand
    const loaded = newGame(parseSave(JSON.stringify(createSave(game))));
    expect(loaded.session.bench).toHaveLength(1);
    game.session.decide('fertig');
    expect(order.status).toBe('fertig');
  }, 90000);
});

describe('Einkauf', () => {
  it('führt jede Bestellung mit Lieferstand', () => {
    const game = newGame();
    expect(game.buyMaterial({ materialId: 'C45', diameter: 30, length: 1000, count: 1, mode: 'morgen' }).ok).toBe(true);
    const p = game.purchases.at(-1)!;
    expect(p).toMatchObject({ supplier: 'Stahlkontor Eisenmann', count: 1, arrives: game.clock.day + 1 });
    expect(purchaseStatus(p, game.clock.day)).toBe('unterwegs');
    const loaded = newGame(parseSave(JSON.stringify(createSave(game))));
    expect(loaded.purchases).toEqual(game.purchases);
    game.startNextDay();
    expect(purchaseStatus(p, game.clock.day)).toBe('geliefert');
  });
});

describe('Freistich', () => {
  const din76 = (): Pt[] => {
    const profile = shoulderProfile({ diameter: 12, length: 0, undercut: 'DIN76', thread: { pitch: 1.75 } });
    return profile.map((p) => ({ z: -18 + p.u, r: p.r }));
  };

  it('kommt mit der 80°-Platte nicht in den Auslauf, mit der 35°-Platte schon', () => {
    expect(unreachedDepth(din76(), 80)).toBeGreaterThan(0.3);
    expect(unreachedDepth(din76(), 35)).toBeLessThan(0.01);
    // die erreichbare Linie fällt nie steiler als die Platte erlaubt
    const reach = reachableProfile(din76(), 80);
    for (let i = 1; i < reach.length - 1; i++) {
      const drop = reach[i - 1]!.r - reach[i]!.r;
      const dz = reach[i - 1]!.z - reach[i]!.z;
      if (drop > 0) expect(drop / dz).toBeLessThanOrEqual(Math.tan((5 * Math.PI) / 180) + 1e-6);
    }
  });

  it('schruppt in mehreren Ebenen und schlichtet dann', () => {
    const step = (machining: FreistichStep['machining']): FreistichStep => ({
      kind: 'freistich', form: 'DIN76', tool: 'SCHLICHTER_35', edge: 1, F: 0.08, speedMode: 'V', speed: 180, X0: 12, Z0: -18, P: 1.75, machining, infeed: 0.4, U: 0.2,
    });
    const program = (s: FreistichStep): Program => ({ name: 'F', header: { ...createDefaultHeader(), XA: 25 }, steps: [s] });
    // jede Schruppebene: anfahren, schneiden, im Eilgang abheben
    const rapids = (s: FreistichStep) => generateToolpath(program(s)).moves.filter((m) => m.type === 'eilgang' && m.stepIndex === 0).length;
    expect(rapids(step('schruppen'))).toBeGreaterThanOrEqual(rapids(step('schlichten')) + 4);
    // beim Schruppen bleibt die Schneide über dem Aufmaß, erst der letzte Schnitt geht auf die Form
    const lowest = (s: FreistichStep) => Math.min(...generateToolpath(program(s)).moves.filter((m) => m.stepIndex === 0).map((m) => m.to.r));
    expect(lowest(step('schruppen'))).toBeCloseTo(lowest(step('schlichten')) + 0.2, 1);
  });
});

describe('Kontur mit Rückseite', () => {
  it('nimmt die senkrechte Rückseite am Ende an, auch mit der 80°-Schruppplatte', () => {
    const header = { ...createDefaultHeader(), XA: 25, ZA: 1, ZB: -34, ZI: -54 };
    const program = buildProgram('KEGEL', header, CONE);
    const kontur = program.steps.find((s): s is KonturStep => s.kind === 'kontur')!;
    // so zeichnet man das Teil bis zur Rückseite: Ø 22 bis Z −28, dann hinunter zur Mitte
    kontur.elements = [
      ...kontur.elements.slice(0, 3),
      { ...kontur.elements[3]!, Z: -28 },
      { kind: 'gerade', X: 0, Z: -28, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ];
    const errors = validateProgram(program, TOOL_CATALOG, BAUER_DL180).filter((i) => i.severity === 'fehler');
    expect(errors.map((e) => e.message)).toEqual([]);
    const result = simulateProgram(program, { materialId: '11SMnPb30' });
    expect(result.valid).toBe(true);
    expect(result.issues.filter((i) => i.severity === 'fehler')).toEqual([]);
  });

  it('sagt ehrlich, wenn keine Platte eine Fläche schafft', () => {
    const els: ContourElement[] = [
      { kind: 'gerade', X: 20, Z: -10, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 10, Z: -10, A: null, R: 0, transition: { mode: 'none', value: 0 } },
      { kind: 'gerade', X: 10, Z: -20, A: null, R: 0, transition: { mode: 'none', value: 0 } },
    ];
    const problems = checkContour(resolveContour(20, 0, els), els, 80, 0.8);
    expect(problems[0]!.message).toContain('Element 2');
    expect(problems[0]!.message).toContain('keine Drehplatte');
  });
});
