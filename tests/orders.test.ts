import { describe, expect, it } from 'vitest';
import { createDefaultToolTable, createDefaultWorkOffsets } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { Game } from '../src/core/game';
import { estimatePrice, missingTools, OrderBook, partsFromPiece, usualDiameter, type Order } from '../src/core/orders';
import { createSave, parseSave } from '../src/core/save';
import { CUSTOMERS } from '../src/data/customers';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { DIAMETERS } from '../src/data/prices';

function newGame(save: ReturnType<typeof parseSave> = null, tables = measuredTables()): Game {
  return new Game(BAUER_DL180, tables, save, 42);
}

function measuredTables() {
  const toolTable = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
  toolTable.tools = toolTable.tools.map((t) => {
    const truth = trueToolLengths(t);
    return { ...t, lengthX: truth.X, lengthZ: truth.Z, measured: true };
  });
  return { toolTable, workOffsets: createDefaultWorkOffsets() };
}

/** Auftrag über Anschlagbolzen, damit das Tutorialprogramm passt */
function addOrder(game: Game, quantity: number): Order {
  const order: Order = {
    id: 900, number: 'A-1900', customerId: 'brinkmann', partId: 'anschlagbolzen', quantity, price: 20, createdDay: 1, dueDay: 4, validUntil: 2, rush: null,
    status: 'anfrage', finishedDay: null, supply: null, machineId: null, begun: false, parts: [], half: [], scrap: 0,
  };
  game.orders.orders.push(order);
  return order;
}

function makeOne(game: Game): void {
  const s = game.session;
  game.enterMachine();
  game.prepareJob('anschlagbolzen');
  if (!s.job) s.loadJob({ id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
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

describe('Anfragen', () => {
  it('beginnt mit zwei Anfragen und passendem Material im Lager', () => {
    const game = newGame();
    const open = game.orders.orders.filter((o) => o.status === 'anfrage');
    expect(open).toHaveLength(2);
    expect(game.orders.unread).toBe(3);
    for (const o of open) {
      const part = findPart(o.partId)!;
      expect(game.materials.items.some((i) => i.materialId === part.material && i.diameter === usualDiameter(part)), part.name).toBe(true);
      expect(missingTools(part, game.session.toolTable)).toEqual([]);
      expect(o.price).toBeGreaterThan(10);
    }
  });

  it('bringt jeden Morgen neue Anfragen und lässt alte verfallen', () => {
    const game = newGame();
    for (let d = 0; d < 12; d++) game.startNextDay();
    const { orders } = game.orders;
    expect(orders.length).toBeGreaterThan(6);
    expect(orders.filter((o) => o.status === 'verfallen').length).toBeGreaterThan(2);
    expect(orders.filter((o) => o.status === 'anfrage').every((o) => o.validUntil >= game.clock.day)).toBe(true);
    for (const o of orders) {
      expect(findPart(o.partId), o.partId).toBeDefined();
      expect(o.dueDay).toBeGreaterThan(o.createdDay);
      // am Anfang schreiben nur die Kunden, die keine Empfehlung brauchen
      expect(CUSTOMERS.find((c) => c.id === o.customerId)!.reputation).toBe(0);
    }
    expect(new Set(orders.map((o) => o.number)).size).toBe(orders.length);
  });

  it('wechselt Kunden und Teile ab', () => {
    for (const seed of [1, 42, 777, 4711]) {
      const book = new OrderBook(seed);
      book.startFirstDay(1);
      for (let d = 2; d < 22; d++) book.startDay(d);
      const asked = book.orders;
      // nie zweimal hintereinander derselbe Kunde, und alle drei vom Anfang kommen vor
      for (let i = 1; i < asked.length; i++) expect(asked[i]!.customerId, `${seed}/${i}`).not.toBe(asked[i - 1]!.customerId);
      expect(new Set(asked.map((o) => o.customerId)).size).toBe(3);
      // dasselbe Teil kommt frühestens nach drei anderen desselben Kunden wieder
      for (const id of new Set(asked.map((o) => o.customerId))) {
        const parts = asked.filter((o) => o.customerId === id).map((o) => o.partId);
        parts.forEach((p, i) => expect(parts.slice(i + 1, i + 3)).not.toContain(p));
      }
    }
  });

  it('bringt mit besserer Marktstellung neue Kunden', () => {
    const book = new OrderBook(5);
    book.reputation = 2.2;
    for (let d = 2; d < 30; d++) book.startDay(d);
    expect(new Set(book.orders.map((o) => o.customerId)).size).toBeGreaterThanOrEqual(8);
  });

  it('ist bei gleichem Startwert gleich', () => {
    const make = () => {
      const book = new OrderBook(7);
      book.startFirstDay(1);
      for (let d = 2; d < 8; d++) book.startDay(d);
      return book.orders;
    };
    expect(make()).toEqual(make());
  });

  it('nimmt an, lehnt ab und nennt fehlende Werkzeuge', () => {
    const game = newGame();
    const [a, b] = game.orders.orders;
    expect(game.orders.accept(a!.id)).toBe(true);
    expect(game.orders.accept(a!.id)).toBe(false);
    expect(game.orders.reject(b!.id)).toBe(true);
    expect(game.orders.active.map((o) => o.id)).toEqual([a!.id]);
    const narrow = { ...findPart('hb-0042')!, grooveWidth: 2 };
    expect(missingTools(narrow, game.session.toolTable)[0]).toContain('höchstens 2 mm');
  });

  it('kalkuliert nachvollziehbar: kleine Mengen sind je Stück teurer', () => {
    const part = findPart('hb-0017')!;
    expect(estimatePrice(part, 1)).toBeGreaterThan(estimatePrice(part, 5));
    expect(estimatePrice(part, 5)).toBeGreaterThan(15);
    expect(partsFromPiece(part, 1000, true)).toBeGreaterThan(15);
    expect(partsFromPiece(part, 1000, false)).toBe(1);
    expect(partsFromPiece(part, 40, true)).toBe(0);
  });
});

describe('Auftrag fertigen', () => {
  it('geht von der Annahme bis zum letzten Teil', () => {
    const game = newGame();
    const order = addOrder(game, 2);
    expect(game.startOrder(order.id).ok).toBe(false);
    game.orders.accept(order.id);
    // falscher Werkstoff und zu dünnes Material werden abgelehnt
    game.materials.add('C45', 25, 200);
    const wrong = game.materials.items.find((i) => i.materialId === 'C45' && i.length === 200)!;
    expect(game.assignMaterial(order.id, wrong.id, 1).ok).toBe(false);
    game.materials.add(EXAMPLE_MATERIAL_ID, 16, 200);
    expect(game.assignMaterial(order.id, game.materials.items.find((i) => i.diameter === 16)!.id, 1).ok).toBe(false);

    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
    const bar = game.materials.items.find((i) => i.diameter === 25 && i.length === 300)!;
    expect(game.assignMaterial(order.id, bar.id, 1).ok).toBe(true);
    expect(game.materials.items).not.toContain(bar);
    expect(game.startOrder(order.id).ok).toBe(true);
    expect(game.orders.onMachine).toBe(order);

    makeOne(game);
    expect(order.begun).toBe(true);
    game.session.decide('fertig');
    expect(order.parts).toEqual([{ ok: true, bad: [] }]);
    expect(order.status).toBe('maschine');

    makeOne(game);
    game.session.decide('ausschuss');
    expect(order.scrap).toBe(1);
    makeOne(game);
    game.session.decide('fertig');

    // fertig: Meldung, Maschine leer, Rest im Lager mit bearbeitetem Ende
    expect(order.status).toBe('fertig');
    expect(game.justCompleted).toBe(order);
    expect(game.orders.onMachine).toBeNull();
    expect(game.session.clamp).toBeNull();
    expect(game.machineStock).toEqual([]);
    const rest = game.materials.items.find((i) => i.diameter === 25 && i.end)!;
    expect(rest.length).toBeLessThan(300 - 3 * 33);
    expect(rest.length).toBeGreaterThan(300 - 3 * 38);
  }, 60000);

  it('zählt nur Teile aus dem passenden Programm', () => {
    const game = newGame();
    const order = addOrder(game, 1);
    game.orders.accept(order.id);
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
    game.assignMaterial(order.id, game.materials.items.find((i) => i.length === 300)!.id, 1);
    game.startOrder(order.id);
    game.prepareJob('distanzbolzen');
    expect(game.attachedOrder).toBeNull();
    expect(game.session.supply).toBeNull();
    game.prepareJob('anschlagbolzen');
    expect(game.attachedOrder).toBe(order);
    expect(game.session.blankDiameter).toBe(25);
  });

  it('lässt sich abbrechen, ohne Material oder fertige Teile zu verlieren', () => {
    const game = newGame();
    const order = addOrder(game, 3);
    game.orders.accept(order.id);
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
    game.assignMaterial(order.id, game.materials.items.find((i) => i.length === 300)!.id, 1);
    game.startOrder(order.id);
    makeOne(game);
    game.session.decide('fertig');
    expect(game.abortOrder().ok).toBe(true);
    expect(order.status).toBe('angenommen');
    expect(order.parts).toHaveLength(1);
    expect(game.machineStock).toEqual([]);
    expect(game.session.clamp).toBeNull();
    const rest = game.materials.items.find((i) => i.diameter === 25 && i.end)!;
    // mit dem Rest geht es weiter
    expect(game.assignMaterial(order.id, rest.id, 1).ok).toBe(true);
    expect(game.startOrder(order.id).ok).toBe(true);
    makeOne(game);
    game.session.decide('fertig');
    expect(order.parts).toHaveLength(2);
  }, 60000);

  it('speichert Aufträge samt Stange in der Maschine', () => {
    const game = newGame();
    const order = addOrder(game, 3);
    game.orders.accept(order.id);
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
    game.assignMaterial(order.id, game.materials.items.find((i) => i.length === 300)!.id, 1);
    game.startOrder(order.id);
    makeOne(game);
    game.session.decide('fertig');
    expect(game.supplyFor(order)!.pieces).toEqual([]);
    const save = parseSave(JSON.stringify(createSave(game)))!;
    const loaded = newGame(save, { toolTable: game.session.toolTable, workOffsets: game.session.workOffsets });
    const again = loaded.orders.find(order.id)!;
    expect(again.parts).toHaveLength(1);
    // die Stange steckt noch genauso in der Maschine
    expect(loaded.supplyFor(again)!.pieces).toEqual([]);
    expect(loaded.attachedOrder?.id).toBe(order.id);
    expect(loaded.session.materialInside()!.length).toBeCloseTo(game.session.materialInside()!.length, 2);
    expect(loaded.session.materialInside()!.length).toBeGreaterThan(255);
    expect(loaded.session.materialInside()!.end!.saveEnd()).toEqual(game.session.materialInside()!.end!.saveEnd());
    makeOne(loaded);
    loaded.session.decide('fertig');
    expect(again.parts).toHaveLength(2);
  }, 60000);

  it('zählt, welches Teil in welchem Zustand ist', () => {
    const game = newGame();
    const order = addOrder(game, 4);
    game.orders.accept(order.id);
    expect(game.progress(order)).toEqual({ quantity: 4, done: 0, half: 0, bench: 0, machine: 0, open: 4, scrap: 0 });
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 400);
    game.assignMaterial(order.id, game.materials.items.find((i) => i.length === 400)!.id, 1);
    game.startOrder(order.id);
    makeOne(game);
    expect(game.progress(order)).toMatchObject({ bench: 1, machine: 0, open: 3 });
    game.session.decide('fertig');
    makeOne(game);
    game.session.decide('spannung1');
    expect(game.progress(order)).toMatchObject({ done: 1, half: 1, bench: 0, open: 2 });
    makeOne(game);
    game.session.decide('ausschuss');
    expect(game.progress(order)).toMatchObject({ done: 1, half: 1, open: 2, scrap: 1 });
    // ein eingelegtes, noch unberührtes Halbteil zählt weiter als Halbteil
    game.session.clampBlank('halbfertig');
    expect(game.session.clamp?.kind).toBe('halbfertig');
    expect(game.progress(order)).toMatchObject({ half: 1, machine: 0, open: 2 });
    game.session.clamp!.touched = true;
    expect(game.progress(order)).toMatchObject({ half: 0, machine: 1, open: 2 });
    game.abortOrder();
    expect(game.progress(order)).toMatchObject({ done: 1, bench: 0, machine: 0 });
  }, 60000);

  it('merkt sich halbfertige Teile für Seite 2', () => {
    const game = newGame();
    const order = addOrder(game, 1);
    game.orders.accept(order.id);
    game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
    game.assignMaterial(order.id, game.materials.items.find((i) => i.length === 300)!.id, 1);
    game.startOrder(order.id);
    game.enterMachine();
    game.prepareJob('anschlagbolzen');
    const part = findPart('anschlagbolzen')!;
    game.session.loadJob({ id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part });
    makeOne(game);
    game.session.decide('spannung1');
    expect(order.parts).toHaveLength(0);
    expect(game.session.halfPartCount(part.id)).toBe(1);
    // auch nach Speichern und Laden noch da
    const save = parseSave(JSON.stringify(createSave(game)))!;
    const loaded = newGame(save, { toolTable: game.session.toolTable, workOffsets: game.session.workOffsets });
    loaded.prepareJob(part.id);
    expect(loaded.session.halfPartCount(part.id)).toBe(1);
    const half = loaded.session.halfPartsOf(part.id)[0]!.stock;
    expect(half.diameterAt(-15)).toBeCloseTo(20, 1);
    expect(half.raAt(-15)).toBeLessThan(2);
  }, 60000);
});

describe('Kunden', () => {
  it('haben nur vorhandene Teile, deren Rohmaterial es zu kaufen gibt', () => {
    for (const c of CUSTOMERS) {
      for (const id of c.parts) {
        const part = findPart(id);
        expect(part, id).toBeDefined();
        expect(DIAMETERS).toContain(usualDiameter(part!));
      }
    }
  });
});
