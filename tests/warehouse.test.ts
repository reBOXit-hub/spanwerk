import { describe, expect, it } from 'vitest';
import { createFolder, deleteFolder, emptyProgram, movedPath, normalizeFolders, renameFolder } from '../src/cnc/programLibrary';
import { hasErrors, validateProgram } from '../src/cnc/program';
import { createDefaultToolTable, createDefaultWorkOffsets, findTool, validateToolEntry } from '../src/cnc/toolTable';
import { Game } from '../src/core/game';
import { createStartStock, matchesMaterial, MaterialStore, roundMass, type MaterialQuery } from '../src/core/materialStore';
import { createSave, parseSave } from '../src/core/save';
import { addProduct, plateType, productPlate } from '../src/core/toolStore';
import { BAUER_DL180 } from '../src/data/machines';
import { MATERIALS } from '../src/data/materials';
import { MATERIAL_PRICES, RACK_CAPACITY } from '../src/data/prices';
import { START_MONEY } from '../src/data/shift';
import { findProduct, TOOL_PRODUCTS } from '../src/data/toolShop';

const newGame = () => new Game(BAUER_DL180, { toolTable: createDefaultToolTable(8, () => 0.4), workOffsets: createDefaultWorkOffsets() }, null, 7);
const bar = (more: Partial<MaterialQuery> = {}): MaterialQuery => ({ materialId: 'C45', diameter: 30, form: 'stange', length: 0, count: 1, mode: 'morgen', ...more });

describe('Materiallager', () => {
  it('rechnet das Gewicht wie im Konzept: Ø 30 Stahl etwa 5,55 kg je Meter', () => {
    expect(roundMass(30, 1000, 7.85)).toBeCloseTo(5.55, 2);
  });

  it('hat für jeden Werkstoff einen Preis', () => {
    for (const m of MATERIALS) expect(MATERIAL_PRICES[m.id], m.id).toBeGreaterThan(0);
  });

  it('rechnet Lieferarten ab', () => {
    const store = new MaterialStore();
    const normal = store.offer(bar()).total;
    expect(normal).toBeCloseTo(5.549 * 3 * 2, 1);
    expect(store.offer(bar({ mode: 'sofort' })).total).toBeCloseTo(normal * 1.4, 1);
    expect(store.offer(bar({ mode: 'grossmenge' })).problem).toContain('50 kg');
    expect(store.offer(bar({ mode: 'grossmenge', count: 4 })).total).toBeCloseTo(normal * 4 * 0.85, 1);
    expect(store.offer(bar({ count: RACK_CAPACITY + 1 })).problem).toContain('regal');
    expect(store.offer(bar({ count: 1.5 })).problem).not.toBeNull();
    expect(store.offer(bar({ form: 'scheibe', length: Number.NaN })).problem).not.toBeNull();
  });

  it('sägt Scheiben mit 2 mm Verlust und legt den Rest zurück', () => {
    const store = new MaterialStore();
    store.add('C45', 30, 'stange', 1000);
    const id = store.items[0]!.id;
    expect(store.piecesPerBar(1000, 48)).toBe(20);
    expect(store.saw(id, 48, 21).ok).toBe(false);
    const result = store.saw(id, 48, 5);
    expect(result).toMatchObject({ ok: true, minutes: 10 });
    expect(store.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ form: 'scheibe', length: 48, count: 5 }),
      expect.objectContaining({ form: 'stange', length: 750, count: 1 }),
    ]));
    // kurzer Rest ist Schrott
    const rest = store.items.find((i) => i.form === 'stange')!;
    expect(store.saw(rest.id, 48, 14).ok).toBe(true);
    expect(store.barCount).toBe(0);
  });

  it('findet Material nach Name, Nummer und Durchmesser', () => {
    expect(matchesMaterial('C45', 30, 'c45 30')).toBe(true);
    expect(matchesMaterial('C45', 30, '1.0503 ø30')).toBe(true);
    expect(matchesMaterial('C45', 30, 'c45 25')).toBe(false);
    expect(matchesMaterial('C45', 30, '')).toBe(true);
  });

  it('startet immer mit Material für die Tutorials', () => {
    for (let seed = 1; seed < 20; seed++) {
      const store = createStartStock(seed);
      expect(store.items.some((i) => i.materialId === '11SMnPb30' && i.diameter === 25 && i.length >= 1000)).toBe(true);
      expect(store.items.length).toBeGreaterThanOrEqual(4);
      expect(store.items).toEqual(createStartStock(seed).items);
    }
  });
});

describe('Einkauf', () => {
  it('liefert bestelltes Material am nächsten Morgen', () => {
    const game = newGame();
    const before = game.materials.barCount;
    expect(game.buyMaterial(bar({ count: 2 })).ok).toBe(true);
    expect(game.economy.balance).toBeLessThan(START_MONEY);
    expect(game.materials.barCount).toBe(before);
    game.startNextDay();
    expect(game.materials.barCount).toBe(before + 2);
    expect(game.arrivals).toHaveLength(1);
  });

  it('verkauft nichts ohne Geld', () => {
    const game = newGame();
    expect(game.buyMaterial(bar({ materialId: 'Ti6Al4V', diameter: 100, mode: 'sofort' })).ok).toBe(false);
    expect(game.economy.balance).toBe(START_MONEY);
  });

  it('legt gekaufte Werkzeuge ins Magazin, gesperrte gibt es nicht', () => {
    const game = newGame();
    expect(game.buyTool('STECHER_2').ok).toBe(true);
    const tool = findTool(game.session.toolTable, 'STECHER_2')!;
    expect(tool).toMatchObject({ cuttingWidth: 2, measured: false });
    expect(game.session.toolTable.slots).not.toContain('STECHER_2');
    // ein zweites bekommt einen eigenen Namen
    game.buyTool('STECHER_2');
    expect(findTool(game.session.toolTable, 'STECHER_2_B')).toBeDefined();
    expect(game.buyTool('GEWINDE_A60').ok).toBe(false);
    expect(game.economy.balance).toBe(START_MONEY - 240);
  });

  it('führt nur Artikel, die gültige Werkzeuge ergeben', () => {
    const table = { slots: [], tools: [] };
    for (const p of TOOL_PRODUCTS.filter((x) => !x.locked)) {
      const result = addProduct(table, p);
      expect(result.ok, p.id).toBe(true);
      if (result.ok) expect(validateToolEntry(findTool(result.table, p.id)!)).toEqual([]);
    }
    expect(new Set(TOOL_PRODUCTS.map((p) => p.id)).size).toBe(TOOL_PRODUCTS.length);
  });

  it('wechselt Platten nur aus dem Lager', () => {
    const game = newGame();
    const key = plateType(findTool(game.session.toolTable, 'SCHRUPPER_80')!)!.key;
    expect(game.plateCount(key)).toBe(2);
    expect(game.changePlate('SCHRUPPER_80').ok).toBe(true);
    expect(game.changePlate('SCHRUPPER_80').ok).toBe(true);
    expect(game.changePlate('SCHRUPPER_80').ok).toBe(false);
    expect(game.buyPlates(productPlate(findProduct('SCHRUPPER_80')!)!, 1).ok).toBe(true);
    expect(game.changePlate('BOHRER_6').ok).toBe(false);
  });

  it('sägt auf Zeit und speichert das Lager', () => {
    const game = newGame();
    const item = game.materials.items.find((i) => i.form === 'stange')!;
    expect(game.sawBlanks(item.id, 45, 3).ok).toBe(true);
    expect(game.clock.text).toBe('06:06');
    game.buyMaterial(bar());
    const save = parseSave(JSON.stringify(createSave(game)))!;
    const loaded = new Game(BAUER_DL180, { toolTable: game.session.toolTable, workOffsets: game.session.workOffsets }, save);
    expect(createSave(loaded)).toEqual(createSave(game));
  });
});

describe('Schaden am Werkzeug', () => {
  function crash(level: 'platte' | 'halter') {
    const game = newGame();
    const s = game.session;
    s.crash = {
      kind: 'bruch', level, euros: 0, minutes: 0, timeText: '', title: '', explanation: '', stepIndex: 0,
      toolId: 'SCHRUPPER_80', point: { z: 0, r: 0 }, loss: level === 'platte' ? 'platte' : 'werkzeug',
    };
    s.repair();
    return game;
  }

  it('Platte gebrochen: erst nach dem Wechsel wieder brauchbar', () => {
    const game = crash('platte');
    expect(findTool(game.session.toolTable, 'SCHRUPPER_80')?.broken).toBe(true);
    expect(game.changePlate('SCHRUPPER_80').ok).toBe(true);
    expect(findTool(game.session.toolTable, 'SCHRUPPER_80')).toMatchObject({ broken: false, wear: 0, measured: false });
  });

  it('Halter zerstört: das Werkzeug ist weg und lässt sich neu kaufen', () => {
    const game = crash('halter');
    expect(findTool(game.session.toolTable, 'SCHRUPPER_80')).toBeUndefined();
    expect(game.session.toolTable.slots).not.toContain('SCHRUPPER_80');
    expect(game.buyTool('SCHRUPPER_80').ok).toBe(true);
    expect(findTool(game.session.toolTable, 'SCHRUPPER_80')).toBeDefined();
  });
});

describe('Programm-Manager: Ordner', () => {
  it('legt Unterordner an, benennt um und nimmt den Inhalt mit', () => {
    let folders = normalizeFolders(undefined, []);
    expect(folders).toContain('Tutorials');
    const sub = createFolder(folders, 'Kunden', ' Hof  Brinkmann ');
    expect(sub).toMatchObject({ ok: true, path: 'Kunden/Hof Brinkmann' });
    if (!sub.ok) return;
    folders = sub.folders;
    expect(createFolder(folders, 'Kunden', 'hof brinkmann').ok).toBe(false);
    expect(createFolder(folders, 'Kunden', 'a/b').ok).toBe(false);
    const renamed = renameFolder(folders, 'Kunden', 'Firmen');
    expect(renamed).toMatchObject({ ok: true, path: 'Firmen' });
    if (renamed.ok) expect(renamed.folders).toContain('Firmen/Hof Brinkmann');
    expect(movedPath('Kunden/Hof Brinkmann', 'Kunden', 'Firmen')).toBe('Firmen/Hof Brinkmann');
    expect(movedPath('Kundenalt', 'Kunden', 'Firmen')).toBe('Kundenalt');
  });

  it('löscht nur leere Ordner und nie die Tutorials', () => {
    const folders = ['Tutorials', 'Kunden', 'Kunden/A'];
    expect(deleteFolder(folders, 'Kunden', []).ok).toBe(false);
    expect(deleteFolder(folders, 'Kunden/A', ['Kunden/A']).ok).toBe(false);
    expect(deleteFolder(folders, 'Kunden/A', [])).toMatchObject({ ok: true, path: 'Kunden' });
    expect(deleteFolder(folders, 'Tutorials', []).ok).toBe(false);
  });

  it('begrenzt die Tiefe und stellt fehlende Elternordner wieder her', () => {
    expect(createFolder(['a', 'a/b', 'a/b/c', 'a/b/c/d'], 'a/b/c/d', 'e').ok).toBe(false);
    expect(normalizeFolders(['Kunden'], ['Privat/Test'])).toEqual(expect.arrayContaining(['Privat', 'Privat/Test']));
  });

  it('beginnt ein neues Programm mit einem gültigen Kopf', () => {
    const program = emptyProgram('Wölle 1');
    expect(program.name).toBe('WOELLE_1');
    expect(program.steps).toEqual([]);
    expect(hasErrors(validateProgram(program))).toBe(false);
  });
});
