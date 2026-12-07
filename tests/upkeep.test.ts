import { describe, expect, it } from 'vitest';
import { createDefaultToolTable, createDefaultWorkOffsets, updateTool, findTool } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { breakdownRate, consume, coolantPrice, coolantRoughness, coolantWear, crashDamage, createUpkeep, servicePrice } from '../src/cnc/upkeep';
import { Game } from '../src/core/game';
import { machineStatus } from '../src/core/machineStatus';
import type { Order } from '../src/core/orders';
import { createSave, parseSave } from '../src/core/save';
import { workshopTip } from '../src/core/tips';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { START_MONEY } from '../src/data/shift';
import { COOLANT_HOURS, SERVICE_HOURS } from '../src/data/upkeep';

function newGame(save: ReturnType<typeof parseSave> = null): Game {
  const toolTable = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
  toolTable.tools = toolTable.tools.map((t) => {
    const truth = trueToolLengths(t);
    return { ...t, lengthX: truth.X, lengthZ: truth.Z, measured: true };
  });
  return new Game(BAUER_DL180, { toolTable, workOffsets: createDefaultWorkOffsets() }, save, 42);
}

function addOrder(game: Game, quantity: number): Order {
  const order: Order = {
    id: 900, number: 'A-1900', customerId: 'brinkmann', partId: 'anschlagbolzen', quantity, price: 20, createdDay: 1, dueDay: 4, validUntil: 2, rush: null,
    status: 'anfrage', finishedDay: null, supply: null, machineId: null, begun: false, parts: [], half: [], scrap: 0,
  };
  game.orders.orders.push(order);
  return order;
}

/** Programm einrichten und starten (Bolzen von der Stange) */
function start(game: Game): void {
  const s = game.session;
  game.enterMachine();
  game.prepareJob('anschlagbolzen');
  s.loadJob({ id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
  if (s.door !== 'offen') s.toggleDoor();
  const clamped = s.clampBlank('stange', 37);
  expect(clamped.ok, clamped.message).toBe(true);
  s.toggleDoor();
  if (!s.zero) expect(s.setZeroAuto().ok).toBe(true);
  expect(s.setMode('AUTO').ok).toBe(true);
  s.single = 'aus';
  s.tempo = 10;
  const started = s.ncStart();
  expect(started.ok, started.message).toBe(true);
}

function finish(game: Game): string {
  const s = game.session;
  for (let i = 0; i < 20000 && s.run?.state === 'laeuft'; i++) s.update(0.05);
  return s.run?.state ?? 'kein Lauf';
}

describe('Verbrauch', () => {
  it('reicht für die vorgesehenen Maschinenstunden', () => {
    const u = { coolant: 1, condition: 1, broken: false };
    consume(u, (COOLANT_HOURS / 2) * 60, () => 1);
    expect(u.coolant).toBeCloseTo(0.5, 9);
    expect(u.condition).toBeCloseTo(1 - COOLANT_HOURS / 2 / SERVICE_HOURS, 9);
    consume(u, 1000 * 60, () => 1);
    expect(u).toMatchObject({ coolant: 0, condition: 0, broken: false });
  });

  it('wirkt erst unter der Grenze auf Verschleiß und Rauheit', () => {
    expect(coolantWear(0.5)).toBe(1);
    expect(coolantRoughness(0.4)).toBe(1);
    expect(coolantWear(0.2)).toBeGreaterThan(1);
    expect(coolantWear(0)).toBe(2.5);
    expect(coolantRoughness(0)).toBe(1.6);
  });

  it('fällt nur unter 30 % Zustand aus, je schlechter desto öfter', () => {
    expect(breakdownRate(0.3)).toBe(0);
    expect(breakdownRate(0.1)).toBeGreaterThan(breakdownRate(0.25));
    const good = { coolant: 1, condition: 0.5, broken: false };
    expect(consume(good, 60, () => 0)).toBe(false);
    const bad = { coolant: 1, condition: 0.2, broken: false };
    expect(consume(bad, 60, () => 0.999)).toBe(false);
    expect(consume(bad, 60, () => 0)).toBe(true);
    expect(bad.broken).toBe(true);
  });

  it('leidet unter Crashs und kostet, was fehlt', () => {
    const u = { coolant: 0.5, condition: 1, broken: false };
    crashDamage(u, 'futter');
    expect(u.condition).toBeCloseTo(0.8, 9);
    expect(coolantPrice(u)).toBe(23);
    expect(servicePrice(u)).toBe(48);
    expect(servicePrice({ ...u, condition: 1 })).toBe(0);
  });
});

describe('Pflegen im Spiel', () => {
  it('füllt auf und wartet gegen Geld und Zeit', () => {
    const game = newGame();
    const u = game.session.upkeep;
    Object.assign(u, { coolant: 0, condition: 0.5 });
    const before = game.clock.total;
    expect(game.refillCoolant().ok).toBe(true);
    expect(game.serviceMachine().ok).toBe(true);
    expect(u).toMatchObject({ coolant: 1, condition: 1 });
    expect(game.economy.balance).toBe(START_MONEY - 45 - 120);
    expect(game.clock.total - before).toBe(75);
    game.economy.balance = 10;
    u.condition = 0.2;
    expect(game.serviceMachine().ok).toBe(false);
    expect(u.condition).toBe(0.2);
  });

  it('speichert den Stand; alte Spielstände bekommen die Startwerte', () => {
    const game = newGame();
    Object.assign(game.session.upkeep, { coolant: 0.31, condition: 0.22, broken: true });
    const save = createSave(game);
    expect(newGame(parseSave(JSON.stringify(save))).session.upkeep).toEqual(game.session.upkeep);
    expect(newGame(parseSave(JSON.stringify({ ...save, upkeep: undefined }))).session.upkeep).toEqual(createUpkeep());
  });

  it('macht ohne Kühlschmierstoff rauere Flächen und mehr Verschleiß', () => {
    const make = (coolant: number) => {
      const game = newGame();
      game.session.upkeep.coolant = coolant;
      start(game);
      expect(finish(game)).toBe('fertig');
      game.session.toggleDoor();
      game.session.takePart();
      return { ra: game.session.inspection!.stock.raAt(-15), wear: findTool(game.session.toolTable, 'SCHLICHTER_35')!.wear };
    };
    const good = make(1);
    const dry = make(0);
    expect(dry.ra / good.ra).toBeCloseTo(1.6, 1);
    expect(dry.wear / good.wear).toBeCloseTo(2.5, 1);
  }, 60000);

  it('hält bei einer Störung an und läuft nach der Reparatur weiter', () => {
    const game = newGame();
    const s = game.session;
    Object.assign(s.upkeep, { condition: 0.1 });
    s.random = () => 0;
    start(game);
    expect(finish(game)).toBe('stopp');
    expect(s.upkeep.broken).toBe(true);
    expect(machineStatus(s)).toMatchObject({ lamp: 'rot', text: 'Störung' });
    expect(s.ncStart().ok).toBe(false);
    game.leaveMachine();
    expect(workshopTip(game)).toContain('Störung');
    expect(game.serviceMachine().ok).toBe(false);
    // auch ohne Geld kommt man weiter
    game.economy.balance = 0;
    expect(game.fixBreakdown().ok).toBe(true);
    expect(game.economy.balance).toBe(-120);
    s.random = () => 1;
    game.enterMachine();
    const again = s.ncStart();
    expect(again.ok, again.message).toBe(true);
    expect(finish(game)).toBe('fertig');
  }, 60000);

  it('lässt sich nicht bei laufender Maschine pflegen', () => {
    const game = newGame();
    start(game);
    expect(game.session.run!.state).toBe('laeuft');
    expect(game.refillCoolant().ok).toBe(false);
  });
});

describe('Tipps von Heinz', () => {
  it('nennen das Dringendste zuerst', () => {
    const game = newGame();
    expect(workshopTip(game)).toContain('Posteingang');
    const order = addOrder(game, 1);
    game.orders.accept(order.id);
    expect(workshopTip(game)).toContain('auf die Maschine');
    game.startOrder(order.id);
    expect(workshopTip(game)).toContain('kein Material');
    game.session.upkeep.coolant = 0.1;
    expect(workshopTip(game)).toContain('Kühlschmierstoff');
    game.session.toolTable.tools = game.session.toolTable.tools.filter((t) => t.kind !== 'abstecher');
    expect(workshopTip(game)).toContain('Dir fehlt ein Abstechwerkzeug');
  });

  it('melden gebrochene Schneiden und fertige Aufträge', () => {
    const game = newGame();
    const tool = findTool(game.session.toolTable, 'SCHRUPPER_80')!;
    const result = updateTool(game.session.toolTable, { ...tool, broken: true });
    if (result.ok) game.session.toolTable = result.table;
    expect(workshopTip(game)).toContain('SCHRUPPER_80');
    const other = newGame();
    const order = addOrder(other, 1);
    order.status = 'fertig';
    expect(workshopTip(other)).toContain('Versandtisch');
    order.dueDay = 1;
    expect(workshopTip(other)).toContain('heute');
  });
});

describe('M4: ein Auftrag von der E-Mail bis zur Lieferung', () => {
  it('läuft ganz durch und bringt Geld und Ruf', () => {
    const game = newGame();
    const order = addOrder(game, 2);
    expect(game.orders.accept(order.id)).toBe(true);
    expect(game.buyMaterial({ materialId: EXAMPLE_MATERIAL_ID, diameter: 25, length: 300, count: 1, mode: 'sofort' }).ok).toBe(true);
    const bar = game.materials.items.find((i) => i.materialId === EXAMPLE_MATERIAL_ID && i.length === 300)!;
    expect(game.assignMaterial(order.id, bar.id, 1).ok).toBe(true);
    expect(game.startOrder(order.id).ok).toBe(true);
    for (let i = 0; i < 2; i++) {
      start(game);
      expect(finish(game)).toBe('fertig');
      game.session.toggleDoor();
      expect(game.session.takePart().ok).toBe(true);
      game.session.decide('fertig');
    }
    expect(order.status).toBe('fertig');
    game.leaveMachine();
    const before = game.economy.balance;
    expect(game.shipOrder(order.id).ok).toBe(true);
    expect(order.delivery).toMatchObject({ good: 2, bad: 0, late: false, total: 40 });
    expect(game.economy.balance).toBeCloseTo(before + 40, 6);
    expect(game.orders.reputation).toBe(0.2);
    expect(game.session.upkeep.coolant).toBeLessThan(0.8);
  }, 60000);
});
