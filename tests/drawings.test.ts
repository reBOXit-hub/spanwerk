import { describe, expect, it } from 'vitest';
import { createDefaultToolTable, createDefaultWorkOffsets } from '../src/cnc/toolTable';
import { DrawingArchive } from '../src/core/drawings';
import { Game } from '../src/core/game';
import type { Order, OrderStatus } from '../src/core/orders';
import { createSave, parseSave } from '../src/core/save';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';

function order(id: number, status: OrderStatus, partId = 'hb-0008', customerId = 'brinkmann'): Order {
  return {
    id, number: `A-${1000 + id}`, customerId, partId, quantity: 2, price: 20, createdDay: 1, dueDay: 4, validUntil: 2, rush: null,
    status, finishedDay: null, supply: null, machineId: null, begun: false, parts: [], half: [], scrap: 0,
  };
}

describe('Zeichnungsverzeichnis', () => {
  it('zeigt nur Zeichnungen von Aufträgen, die auf der Maschine waren', () => {
    const archive = new DrawingArchive();
    const open = order(1, 'angenommen');
    expect(archive.directory([open])).toMatchObject({ current: [], customers: [], practice: [] });
    archive.register(open);
    open.status = 'maschine';
    expect(archive.directory([open]).current.map((c) => c.partId)).toEqual(['hb-0008']);
    expect(archive.directory([open]).customers).toEqual([]);
  });

  it('legt erledigte Zeichnungen in den Ordner des Kunden', () => {
    const archive = new DrawingArchive();
    const done = order(1, 'fertig');
    const bike = order(2, 'fertig', 'kb-0110', 'kettenblatt');
    archive.register(done);
    archive.register(bike);
    const { current, customers } = archive.directory([done, bike]);
    expect(current).toEqual([]);
    expect(customers.map((c) => [c.name, c.parts])).toEqual([['Hof Brinkmann', ['hb-0008']], ['Radladen Kettenblatt', ['kb-0110']]]);
    // ein neuer Auftrag über dasselbe Teil: oben und weiter im Kundenordner
    const again = order(3, 'maschine');
    archive.register(again);
    const now = archive.directory([done, bike, again]);
    expect(now.current.map((c) => c.order.id)).toEqual([3]);
    expect(now.customers[0]!.parts).toEqual(['hb-0008']);
  });

  it('stellt den Auftrag an der Maschine vor unterbrochene', () => {
    const archive = new DrawingArchive();
    const paused = order(1, 'angenommen');
    const running = order(2, 'maschine', 'hb-0017');
    archive.register(paused);
    archive.register(running);
    expect(archive.directory([paused, running]).current.map((c) => c.order.id)).toEqual([2, 1]);
  });

  it('erzeugt und löscht Übungszeichnungen in einem eigenen Ordner', () => {
    const archive = new DrawingArchive();
    const id = archive.generate(3, 77);
    expect(findPart(id)?.difficulty).toBe(3);
    archive.generate(1, 5);
    expect(archive.directory([]).practice).toEqual(['gen:1:5', id]);
    archive.removePractice(id);
    expect(archive.directory([]).practice).toEqual(['gen:1:5']);
    expect(archive.directory([]).tutorials).toEqual(['anschlagbolzen', 'distanzbolzen', 'buchse', 'gewindebolzen', 'kegelzapfen']);
  });

  it('wird mit dem Spielstand gespeichert', () => {
    const tables = { toolTable: createDefaultToolTable(BAUER_DL180.turretSlots), workOffsets: createDefaultWorkOffsets() };
    const game = new Game(BAUER_DL180, tables, null, 1);
    game.drawings.generate(2, 9);
    game.drawings.register(order(1, 'fertig'));
    const save = parseSave(JSON.stringify(createSave(game)))!;
    const again = new Game(BAUER_DL180, tables, save);
    expect(again.drawings.practice).toEqual(['gen:2:9']);
    expect(again.drawings.entries).toEqual(game.drawings.entries);
    // Spielstände von früher haben noch kein Verzeichnis
    expect(new DrawingArchive(parseSave(JSON.stringify({ ...createSave(game), drawings: undefined }))!.drawings).entries).toEqual([]);
  });
});
