import { describe, expect, it } from 'vitest';
import { parseMachine } from '../src/cnc/machineState';
import { StockProfile } from '../src/cnc/stock';
import { createDefaultToolTable, createDefaultWorkOffsets, findTool } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { Game, type NewGameSetup } from '../src/core/game';
import type { Order } from '../src/core/orders';
import { cleanCompany, createSave, parseSave, SAVE_VERSION } from '../src/core/save';
import { AUTO_SLOTS, describeInfo, exportName, exportText, formatPlayTime, importText, nextAutoSlot, saveInfo, type SlotEntry } from '../src/core/saveSlots';
import { DEFAULT_SETTINGS, parseSettings } from '../src/core/settings';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';

function measuredTables() {
  const toolTable = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
  toolTable.tools = toolTable.tools.map((t) => {
    const truth = trueToolLengths(t);
    return { ...t, lengthX: truth.X, lengthZ: truth.Z, measured: true };
  });
  return { toolTable, workOffsets: createDefaultWorkOffsets() };
}

function newGame(setup: NewGameSetup | null = null): Game {
  return new Game(BAUER_DL180, measuredTables(), null, 42, setup);
}

/** speichern und in ein neues Spiel laden, wie beim Neustart des Browsers */
function reload(game: Game): Game {
  const save = parseSave(JSON.stringify(createSave(game)))!;
  return new Game(BAUER_DL180, { toolTable: createDefaultToolTable(BAUER_DL180.turretSlots), workOffsets: createDefaultWorkOffsets() }, save);
}

function addOrder(game: Game, quantity: number): Order {
  const order: Order = {
    id: 900, number: 'A-1900', customerId: 'brinkmann', partId: 'anschlagbolzen', quantity, price: 20, createdDay: 1, dueDay: 4, validUntil: 2, rush: null,
    status: 'angenommen', finishedDay: null, supply: null, machineId: null, begun: false, parts: [], half: [], scrap: 0,
  };
  game.orders.orders.push(order);
  return order;
}

function prepare(game: Game, quantity = 3): Order {
  const order = addOrder(game, quantity);
  game.materials.add(EXAMPLE_MATERIAL_ID, 25, 300);
  game.assignMaterial(order.id, game.materials.items.find((i) => i.length === 300)!.id, 1);
  expect(game.startOrder(order.id).ok).toBe(true);
  // das Programm liegt in der Bibliothek der Steuerung
  expect(game.library.managerPrograms.some((f) => f.id === 't2-anschlagbolzen')).toBe(true);
  return order;
}

function enter(game: Game): void {
  game.enterMachine();
  game.prepareJob('anschlagbolzen');
  game.session.loadJob({ id: 't2-anschlagbolzen', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') });
}

function clampAndStart(game: Game): void {
  const s = game.session;
  if (s.door !== 'offen') s.toggleDoor();
  const clamped = s.clampBlank('stange', 37);
  expect(clamped.ok, clamped.message).toBe(true);
  s.toggleDoor();
  if (!s.zero) expect(s.setZeroAuto().ok).toBe(true);
  s.setMode('AUTO');
  s.single = 'aus';
  s.tempo = 10;
  const started = s.ncStart();
  expect(started.ok, started.message).toBe(true);
}

function finish(game: Game): void {
  for (let i = 0; i < 20000 && game.session.run?.state === 'laeuft'; i++) game.session.update(0.05);
  expect(game.session.run?.state).toBe('fertig');
}

describe('Profil verlustfrei speichern', () => {
  it('erhält Lage, Bohrung, Oberfläche und lose Stücke', () => {
    const stock = new StockProfile(-20, 5, 12.5, 5);
    const copy = StockProfile.loadRaw(stock.saveRaw())!;
    expect(copy.zStart).toBe(-20);
    expect(copy.count).toBe(stock.count);
    expect(copy.intervalsAt(100)).toEqual([5, 12.5]);
    expect(copy.saveRaw()).toEqual(stock.saveRaw());
    const broken = { ...stock.saveRaw(), runs: [10, 1, 3, 1, 2] };
    expect(StockProfile.loadRaw(broken)).toBeNull();
  });
});

describe('Spielstand mit Maschine', () => {
  it('sichert ein gespanntes Rohteil samt Nullpunkt', () => {
    const game = newGame();
    prepare(game);
    enter(game);
    const s = game.session;
    s.toggleDoor();
    s.clampBlank('stange', 37);
    s.toggleDoor();
    s.setZeroAuto();
    const loaded = reload(game);
    enter(loaded);
    const t = loaded.session;
    expect(t.clamp?.kind).toBe('stange');
    expect(t.clamp!.id).toBe(s.clamp!.id);
    expect(t.clamp!.stock.materialFront()).toBeCloseTo(s.clamp!.stock.materialFront()!, 3);
    expect(t.zeroState).toBe('ok');
    expect(t.zeroHint).toBeNull();
    expect(t.workOffsets).toEqual(s.workOffsets);
    expect(t.supply).toBe(loaded.supplyFor(loaded.attachedOrder!));
    // weiterarbeiten, als wäre nichts gewesen
    t.setMode('AUTO');
    t.single = 'aus';
    t.tempo = 10;
    expect(t.ncStart().ok).toBe(true);
    finish(loaded);
    expect(t.fallen).not.toBeNull();
  }, 60000);

  it('legt ein laufendes Programm auf den Stand vor NC-Start zurück', () => {
    const game = newGame();
    prepare(game);
    enter(game);
    clampAndStart(game);
    for (let i = 0; i < 60; i++) game.session.update(0.05);
    expect(game.session.run?.state).toBe('laeuft');
    const loaded = reload(game);
    enter(loaded);
    const t = loaded.session;
    expect(t.run).toBeNull();
    expect(t.clamp!.touched).toBe(false);
    expect(t.clamp!.stock.maxRadius()).toBeCloseTo(12.5, 3);
    t.setMode('AUTO');
    t.tempo = 10;
    expect(t.ncStart().ok).toBe(true);
    finish(loaded);
  }, 60000);

  it('behält das abgestochene Teil, das Teil am Messplatz und die Freigabe', () => {
    const game = newGame();
    const order = prepare(game);
    enter(game);
    clampAndStart(game);
    finish(game);
    const fallen = reload(game);
    enter(fallen);
    expect(fallen.session.fallen).not.toBeNull();
    expect(fallen.session.clamp!.remainder).toBe(true);
    fallen.session.toggleDoor();
    expect(fallen.session.takePart().ok).toBe(true);
    const inspection = fallen.session.inspection!;
    const row = inspection.rows[0]!;
    row.reading = 20.01;
    row.status = 'passend';

    const bench = reload(fallen);
    enter(bench);
    const again = bench.session.inspection!;
    expect(again.rows[0]!.reading).toBe(20.01);
    expect(again.rows[0]!.status).toBe('passend');
    expect(again.trulyBad).toEqual(inspection.trulyBad);
    expect(bench.progress(bench.orders.find(order.id)!)).toMatchObject({ bench: 1 });
    expect(bench.session.decide('fertig')).toBe(true);

    const released = reload(bench);
    enter(released);
    expect(released.session.released).toBe(true);
    expect(released.orders.find(order.id)!.parts).toHaveLength(1);
    expect(released.session.parts).toHaveLength(1);
  }, 60000);

  it('verliert beim mehrfachen Speichern und Laden nichts', () => {
    const game = newGame({ company: 'Dreherei Span', difficulty: 'standard', help: 'normal' });
    game.library = newGame().library;
    prepare(game);
    enter(game);
    clampAndStart(game);
    finish(game);
    game.playSeconds = 754;
    game.leaveMachine();
    const first = createSave(game, 1000);
    const second = createSave(reload(game), 1000);
    expect(second).toEqual(first);
    expect(second).toMatchObject({ company: 'Dreherei Span', difficulty: 'standard', playSeconds: 754, tutorial: { help: 'normal', lesson: 'rundgang' } });
  }, 60000);

  it('nimmt auch einen offenen Crash mit', () => {
    const game = newGame();
    prepare(game);
    enter(game);
    const s = game.session;
    s.toggleDoor();
    s.clampBlank('stange', 60);
    s.toggleDoor();
    s.setZeroAuto();
    s.workOffsets = { ...s.workOffsets, G54: { X: 0, Z: -5 } };
    s.setMode('AUTO');
    s.single = 'aus';
    s.tempo = 10;
    s.ncStart();
    s.ncStart();
    for (let i = 0; i < 20000 && !s.crash; i++) s.update(0.05);
    expect(s.crash).not.toBeNull();
    const loaded = reload(game);
    enter(loaded);
    expect(loaded.session.crash?.title).toBe(s.crash!.title);
    expect(loaded.session.canTimeTravel).toBe(true);
    expect(loaded.session.timeTravel().ok).toBe(true);
    expect(loaded.session.clamp!.stock.maxRadius()).toBeCloseTo(12.5, 3);
  }, 60000);
});

describe('Ältere und kaputte Spielstände', () => {
  it('lädt einen Stand aus M4 mit Startwerten für das Neue', () => {
    const save = createSave(newGame(), 5) as unknown as Record<string, unknown>;
    const old = { ...save, version: 1 };
    for (const key of ['company', 'difficulty', 'playSeconds', 'savedAt', 'toolTable', 'workOffsets', 'library', 'machine', 'attachedId', 'tutorial']) delete (old as Record<string, unknown>)[key];
    const parsed = parseSave(JSON.stringify(old))!;
    expect(parsed.version).toBe(SAVE_VERSION);
    expect(parsed).toMatchObject({ company: 'Garagenwerkstatt', difficulty: 'lernmodus', machine: null, library: null, tutorial: null });
    const game = new Game(BAUER_DL180, measuredTables(), parsed);
    expect(game.library.managerPrograms.length).toBe(3);
    expect(game.tutorial.help).toBe('aus');
  });

  it('weist beschädigte Maschinendaten ab, ohne den Stand zu verlieren', () => {
    const save = createSave(newGame(), 5);
    const parsed = parseSave(JSON.stringify({ ...save, machine: { jobId: 5 } }))!;
    expect(parsed.machine).toBeNull();
    expect(parseMachine({ ...save.machine, clamp: { kind: 'quark' }, parts: [1, 2] }, null)).toMatchObject({ clamp: null, parts: [] });
  });

  it('kürzt Firmennamen und ersetzt leere', () => {
    expect(cleanCompany('  Dreherei   Müller ')).toBe('Dreherei Müller');
    expect(cleanCompany('   ')).toBe('Garagenwerkstatt');
    expect(cleanCompany('x'.repeat(90))).toHaveLength(28);
  });
});

describe('Export und Import', () => {
  it('überträgt einen Stand ohne Verlust', () => {
    const game = newGame({ company: 'Späne & Söhne', difficulty: 'lernmodus', help: 'voll' });
    const save = createSave(game, 77);
    const result = importText(exportText(save));
    expect(result.ok && result.save).toEqual(save);
    expect(exportName(saveInfo(save))).toBe('spanwerk-spaene-soehne-tag1.json');
  });

  it('erklärt, warum eine Datei nicht passt', () => {
    const bad = (text: string) => {
      const r = importText(text);
      return r.ok ? '' : r.message;
    };
    expect(bad('{')).toContain('kein lesbarer');
    expect(bad('{"format":"anderes"}')).toContain('nicht aus SPANWERK');
    expect(bad('{"format":"spanwerk-spielstand","spielstand":{"version":99}}')).toContain('neueren Version');
    expect(bad('{"format":"spanwerk-spielstand","spielstand":{"version":2}}')).toContain('beschädigt');
  });
});

describe('Speicherplätze', () => {
  const entry = (slot: SlotEntry['slot'], savedAt: number): SlotEntry => ({ slot, info: { company: 'x', day: 1, minute: 360, money: 1, playSeconds: 0, difficulty: 'standard', savedAt } });

  it('wechseln bei Autosaves reihum', () => {
    expect(nextAutoSlot([])).toBe(AUTO_SLOTS[0]);
    expect(nextAutoSlot([entry('auto-1', 5)])).toBe('auto-2');
    expect(nextAutoSlot([entry('auto-1', 50), entry('auto-2', 20), entry('auto-3', 90)])).toBe('auto-2');
  });

  it('zeigen eine Vorschau', () => {
    expect(formatPlayTime(3 * 3600 + 5 * 60 + 12)).toBe('3 h 05 min');
    expect(describeInfo(entry('platz-1', 5).info)).toContain('Tag 1, 06:00 Uhr');
  });
});

describe('Einstellungen', () => {
  it('ersetzen Unsinn durch Standardwerte', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ particles: 'tausend', shake: false, autosaveMinutes: 3, textSpeed: 'sofort' })).toEqual({ ...DEFAULT_SETTINGS, shake: false, textSpeed: 'sofort' });
  });
});

describe('Schwierigkeitsgrad', () => {
  it('steuert Schadenskosten und Zeitreisen', () => {
    const easy = newGame({ company: 'a', difficulty: 'lernmodus', help: 'aus' });
    const hard = newGame({ company: 'a', difficulty: 'meister', help: 'aus' });
    expect(easy.session.timeTravels).toBe(3);
    expect(hard.session.timeTravels).toBe(0);
    expect(easy.session.damageRules).toEqual({ cost: 0.5, downtime: 0.5 });
    expect(hard.session.damageRules).toEqual({ cost: 1, downtime: 1.5 });
    expect(findTool(hard.session.toolTable, 'SCHRUPPER_80')).toBeDefined();
  });

  it('beginnt mit Tutorial ohne fertige Programme', () => {
    const game = newGame({ company: 'a', difficulty: 'lernmodus', help: 'voll' });
    expect(game.library.managerPrograms.map((f) => f.id)).toEqual([]);
    expect(game.library.activeProgramId).toBe('');
    expect(game.tutorial).toMatchObject({ help: 'voll', lesson: 'rundgang', finished: [] });
  });
});
