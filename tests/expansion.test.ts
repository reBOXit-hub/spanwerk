import { describe, expect, it } from 'vitest';
import type { MachineJob } from '../src/cnc/machineSession';
import { createDefaultToolTable, createDefaultWorkOffsets } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { annuity, createLoan, payDay, repay } from '../src/core/finance';
import { Game } from '../src/core/game';
import { TileMap } from '../src/core/grid';
import { entranceOf, findSpot, garageLayout, movedLayout, placementProblem, type LayoutItem } from '../src/core/layout';
import { createSave, parseSave } from '../src/core/save';
import { ScrapYard } from '../src/core/scrap';
import { createTutorialData } from '../src/core/tutorialState';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAR_LOADERS, findLoader } from '../src/data/automation';
import { EXPANSION_MAIL, WORKDAYS_PER_YEAR } from '../src/data/bank';
import { SERIES_ORDER } from '../src/data/chapters';
import { BAUER_DL180, KRAFT_TC250, MACHINES, MARKET_MACHINES, type MachineData } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { PROPERTIES } from '../src/data/properties';
import { CHAPTER_ONE_MAIL } from '../src/core/chapters';

function measuredTable(machine: MachineData) {
  const toolTable = createDefaultToolTable(machine.turretSlots, () => 0.37);
  toolTable.tools = toolTable.tools.map((t) => {
    const truth = trueToolLengths(t);
    return { ...t, lengthX: truth.X, lengthZ: truth.Z, measured: true };
  });
  return toolTable;
}

function newGame(machine: MachineData = BAUER_DL180): Game {
  return new Game(machine, { toolTable: measuredTable(machine), workOffsets: createDefaultWorkOffsets() }, null, 7);
}

/** Kapitel 1 geschafft: zehn gelieferte Aufträge, Gefragter Zulieferer */
function finishChapterOne(game: Game): void {
  game.tutorial = createTutorialData('aus', null);
  for (let d = 2; d < 12; d++) game.orders.startDay(d);
  for (const o of game.orders.orders.slice(0, 10)) {
    o.status = 'geliefert';
    o.delivery = { day: 1, good: o.quantity, bad: 0, late: false, goods: 0, rush: 0, penalty: 0, total: 0, reputation: 0.2, reputationAfter: 2, answered: false };
  }
  game.orders.reputation = 2;
}

describe('Kredit', () => {
  it('rechnet eine gleichbleibende Rate je Arbeitstag und tilgt bis null', () => {
    // 250.000 € zu 1,9 % über 10 Jahre: knapp 110 € je Arbeitstag
    const rate = annuity(250000, 0.019, 10 * WORKDAYS_PER_YEAR);
    expect(rate).toBeGreaterThan(109);
    expect(rate).toBeLessThan(111);
    // ohne Zins genau Betrag durch Tage
    expect(annuity(1000, 0, 10)).toBe(100);
    const loan = createLoan(1, 'betriebsmittel', 10000, 1);
    let paid = 0;
    let interest = 0;
    for (let d = 0; d < WORKDAYS_PER_YEAR; d++) {
      const day = payDay(loan);
      paid += day.total;
      interest += day.interest;
    }
    expect(loan.rest).toBe(0);
    expect(loan.daysLeft).toBe(0);
    // Zinsen für ein Jahr Annuität mit 8,9 %: etwa die Hälfte von 890 €
    expect(interest).toBeGreaterThan(400);
    expect(interest).toBeLessThan(500);
    expect(paid).toBeCloseTo(10000 + interest, 1);
  });

  it('senkt die Rate nach einer Sondertilgung', () => {
    const loan = createLoan(1, 'investition', 40000, 1);
    const before = loan.daily;
    expect(repay(loan, 10000)).toBe(10000);
    expect(loan.rest).toBe(30000);
    expect(loan.daily).toBeLessThan(before);
    expect(repay(loan, 99999)).toBe(30000);
    expect(loan.rest).toBe(0);
  });
});

describe('Späne und Schrott', () => {
  it('sammelt je Werkstoff und verkauft sortenrein', () => {
    const yard = new ScrapYard();
    yard.addChips('C45', 10);
    yard.addChips('CuZn39Pb3', 2);
    yard.addScrap('C45', 1);
    // Messing ist am meisten wert
    expect(yard.rows()[0]!.materialId).toBe('CuZn39Pb3');
    expect(yard.value).toBeCloseTo(10 * 0.12 + 2 * 3.4 + 0.24, 6);
    expect(yard.sellAll()).toBeCloseTo(8.24, 6);
    expect(yard.chipKg).toBe(0);
    expect(yard.sold).toBeCloseTo(8.24, 6);
  });

  it('füllt beim Drehen die Spänewanne, und der Händler holt ab', () => {
    const game = newGame();
    const s = game.session;
    game.enterMachine();
    s.loadJob(job());
    s.toggleDoor();
    s.clampBlank('stange');
    s.toggleDoor();
    s.setZeroAuto();
    s.setMode('AUTO');
    s.single = 'aus';
    s.ncStart();
    for (let i = 0; i < 4000 && s.run?.state === 'laeuft'; i++) s.update(0.25);
    expect(s.run?.state).toBe('fertig');
    // Ohne Förderer liegt alles in der Wanne der DL 180
    expect(s.chipKg).toBeGreaterThan(0.01);
    expect(game.scrap.chipKg).toBe(0);
    game.leaveMachine();
    const kg = s.chipKg;
    expect(game.emptyChipPans().ok).toBe(true);
    expect(s.chipKg).toBe(0);
    expect(game.scrap.chipKg).toBeCloseTo(kg, 2);
    // wenig Späne lohnen die Abholung noch nicht
    expect(game.sellScrap().ok).toBe(false);
    game.scrap.addChips('CuZn39Pb3', 20);
    const before = game.economy.balance;
    expect(game.sellScrap().ok).toBe(true);
    expect(game.economy.balance).toBeGreaterThan(before + 50);
  });

  it('hält an, wenn die Wanne voll ist', () => {
    const game = newGame();
    const s = game.session;
    s.chipPan = { C45: BAUER_DL180.chipPan };
    expect(s.chipsFull).toBe(true);
    s.loadJob(job());
    s.setMode('AUTO');
    expect(s.ncStart().message).toContain('Spänewanne ist voll');
  });
});

describe('Werkstatt einrichten', () => {
  it('stellt die Garage wie bisher auf und hält jeden Platz erreichbar', () => {
    const layout = garageLayout('BAUER_DL180');
    const garage = PROPERTIES[0]!;
    for (const item of layout) expect(placementProblem(garage, layout, item, item.x, item.y), item.id).toBeNull();
    expect(layout.some((i) => i.id === 'spaene')).toBe(true);
  });

  it('weist Wand, besetzte Kacheln, Eingang und zugestellte Plätze ab', () => {
    const garage = PROPERTIES[0]!;
    const layout = garageLayout('BAUER_DL180');
    const wagon = layout.find((i) => i.id === 'werkzeugwagen')!;
    expect(placementProblem(garage, layout, wagon, 10, 3)).toContain('passt nicht');
    expect(placementProblem(garage, layout, wagon, 3, 0)).toContain('steht schon');
    const door = entranceOf(garage.width, garage.height);
    expect(placementProblem(garage, layout, wagon, door.x, door.y)).toContain('Eingang');
    // vor die Maschine gestellt, ist sie nicht mehr zu bedienen
    const blocker: LayoutItem = { id: 'block', kind: 'objekt', x: 0, y: 0, width: 4, height: 1 };
    expect(placementProblem(garage, layout, blocker, 3, 2)).toContain('Bedienplatz');
    // zwei Maschinen dicht hintereinander verdecken sich
    const second: LayoutItem = { id: 'drehmaschine-M2', kind: 'maschine', machine: 'M2', x: 0, y: 0, width: 4, height: 2 };
    const wide = { ...garage, width: 14 };
    expect(placementProblem(wide, layout, second, 3, 3)).toContain('zwei Reihen');
  });

  it('findet nach dem Umzug in jeder Halle Platz für alles', () => {
    for (const p of PROPERTIES.slice(1)) {
      const machines: LayoutItem[] = [
        { id: 'drehmaschine', kind: 'maschine', machine: 'BAUER_DL180', x: 0, y: 0, width: 4, height: 2 },
        { id: 'drehmaschine-M2', kind: 'maschine', machine: 'M2', x: 0, y: 0, width: 5 + 3, height: 2 },
      ];
      const { items, left } = movedLayout(p, machines);
      expect(left, p.id).toEqual([]);
      for (const item of items) expect(placementProblem(p, items, item, item.x, item.y), `${p.id} ${item.id}`).toBeNull();
      // und jeder Platz ist zu Fuß erreichbar
      const map = new TileMap(p.width, p.height, items.map((i) => ({ id: i.id, tiles: { x: i.x, y: i.y, width: i.width, height: i.height } })));
      const start = entranceOf(p.width, p.height);
      for (const item of items.filter((i) => i.kind !== 'deko')) {
        expect(map.pathTo({ id: item.id, tiles: { x: item.x, y: item.y, width: item.width, height: item.height } }, { x: start.x * 16 + 8, y: start.y * 16 + 11 }), `${p.id} ${item.id}`).not.toBeNull();
      }
      expect(findSpot(p, items, { id: 'neu', kind: 'objekt', x: 0, y: 0, width: 1, height: 1 })).not.toBeNull();
    }
  });
});

describe('Wachsen nach Kapitel 1', () => {
  it('schickt das Angebot der Bank und den Großauftrag', () => {
    const game = newGame();
    finishChapterOne(game);
    game.startNextDay();
    expect(game.orders.mails.some((m) => m.subject === CHAPTER_ONE_MAIL)).toBe(true);
    expect(game.orders.mails.some((m) => m.subject === EXPANSION_MAIL)).toBe(true);
    const series = game.orders.orders.find((o) => o.partId === SERIES_ORDER.part)!;
    expect(series).toMatchObject({ status: 'anfrage', quantity: 250 });
    expect(series.validUntil - series.createdDay).toBe(SERIES_ORDER.valid);
    // nur einmal
    game.startNextDay();
    expect(game.orders.mails.filter((m) => m.subject === EXPANSION_MAIL)).toHaveLength(1);
  });

  it('kauft Halle mit Darlehen, zweite Maschine, Stangenlader und Teilefänger', () => {
    const game = newGame();
    // vorher gibt es kein Expansionsdarlehen, und in der Garage keine zweite Maschine
    expect(game.loanProblem('expansion', 1000)).not.toBeNull();
    expect(game.machineProblem(KRAFT_TC250)).toContain('Garage');
    finishChapterOne(game);
    game.startNextDay();
    // ohne Halle kein Expansionsdarlehen
    expect(game.takeLoan('expansion', 50000).ok).toBe(false);
    expect(game.buyProperty('linden').ok).toBe(true);
    expect(game.property.id).toBe('linden');
    expect(game.expansionLoan?.rest).toBeGreaterThan(100000);
    // Rest im Rahmen für Maschine und Automation abrufen
    expect(game.takeLoan('expansion', 70000).ok).toBe(true);
    expect(game.buyMachine(KRAFT_TC250.id).ok).toBe(true);
    expect(game.machines).toHaveLength(2);
    const tc = game.machines[1]!;
    expect(tc.label).toBe('Kraft TC 250');
    expect(game.loaderProblem('SL65', game.machines[0]!.id)).toContain('Schnittstelle');
    expect(game.buyLoader('SL65', tc.id).ok).toBe(true);
    expect(game.buyCatcher(tc.id).ok).toBe(true);
    expect(game.hasSeries).toBe(true);
    expect(game.orders.automation).toBe(true);
    // Maschine mit Lader steht im Layout und ist breiter
    const item = game.layout.find((i) => i.machine === tc.id)!;
    expect(item.width).toBe(KRAFT_TC250.tiles.width + findLoader('SL65')!.width);
    for (const i of game.layout) expect(placementProblem(game.property, game.layout, i, i.x, i.y), i.id).toBeNull();
    // morgens gehen Nebenkosten und Rate ab
    const costs = game.dailyCosts;
    expect(costs).toBeGreaterThan(100);
    const balance = game.economy.balance;
    game.startNextDay();
    expect(game.economy.balance).toBeCloseTo(balance - costs, 1);
  });

  it('bucht Aufträge auf die gewählte Maschine und behält alles beim Speichern', () => {
    const game = newGame();
    finishChapterOne(game);
    game.startNextDay();
    game.buyProperty('industrie');
    game.takeLoan('expansion', 80000);
    game.buyMachine(KRAFT_TC250.id);
    const tc = game.machines[1]!;
    game.buyLoader('SL80', tc.id);
    game.buyCatcher(tc.id);
    const series = game.orders.orders.find((o) => o.partId === SERIES_ORDER.part)!;
    game.orders.accept(series.id);
    expect(game.startOrder(series.id, tc.id).ok).toBe(true);
    expect(series.machineId).toBe(tc.id);
    expect(game.bookedHere).toEqual([]);
    game.selectMachine(tc.id);
    expect(game.bookedHere).toEqual([series]);
    expect(game.orders.statusText(series)).toBe('Kraft TC 250');
    game.scrap.addChips('C45', 3);
    const save = parseSave(JSON.stringify(createSave(game)));
    expect(save?.moreMachines).toHaveLength(1);
    const loaded = new Game(BAUER_DL180, { toolTable: game.machines[0]!.session.toolTable, workOffsets: game.machines[0]!.session.workOffsets }, save);
    expect(loaded.machines.map((m) => m.label)).toEqual(['Bauer DL 180', 'Kraft TC 250']);
    expect(loaded.machines[1]!.session.loader?.id).toBe('SL80');
    expect(loaded.property.id).toBe('industrie');
    expect(createSave(loaded, 1)).toEqual(createSave(game, 1));
  });
});

function job(): MachineJob {
  return { id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen') };
}

describe('Serie mit Stangenlader und Teilefänger', () => {
  function seriesGame(): Game {
    const game = newGame(KRAFT_TC250);
    const slot = game.machines[0]!;
    slot.loaderId = 'SL65';
    slot.catcher = true;
    slot.session.loader = findLoader('SL65')!;
    slot.session.catcher = true;
    slot.session.fillMagazine();
    const s = game.session;
    game.enterMachine();
    s.loadJob(job());
    s.toggleDoor();
    expect(s.clampBlank('stange').ok).toBe(true);
    s.toggleDoor();
    expect(s.setZeroAuto().ok).toBe(true);
    expect(s.setMode('AUTO').ok).toBe(true);
    s.single = 'aus';
    return game;
  }

  it('lässt die Serie erst nach dem Einfahren zu', () => {
    const game = seriesGame();
    expect(game.session.toggleSeries(5).message).toContain('einfahren');
    game.session.released = true;
    expect(game.session.toggleSeries(5).ok).toBe(true);
  });

  it('fängt Teil für Teil, schiebt nach und hört bei der Stückzahl auf', () => {
    const game = seriesGame();
    const s = game.session;
    s.released = true;
    expect(s.toggleSeries(4).ok).toBe(true);
    expect(s.ncStart().ok).toBe(true);
    game.leaveMachine();
    expect(s.running).toBe(true);
    // eine Stunde ohne Bediener
    for (let i = 0; i < 400 && s.series.on; i++) game.tick(0.5);
    expect(s.series.on).toBe(false);
    expect(s.caughtCount).toBe(4);
    expect(s.seriesNote).toContain('Serie fertig');
    // mit Späneförderer landen die Späne gleich im Container
    expect(game.scrap.chipKg).toBeGreaterThan(0);
    expect(s.chipKg).toBe(0);
    // Stichprobe auf den Messplatz
    expect(s.takeSample().ok).toBe(true);
    expect(s.bench.at(-1)?.sample).toBe(true);
  });

  it('läuft nachts nur mit Späneförderer weiter und hält bei leerem Magazin an', () => {
    const game = seriesGame();
    const s = game.session;
    s.released = true;
    s.magazine = 0;
    s.toggleSeries(400);
    s.ncStart();
    game.leaveMachine();
    game.startNextDay();
    // Die erste Stange reicht für viele Teile, dann ist das Magazin leer
    expect(s.caughtCount).toBeGreaterThan(5);
    expect(s.series.on).toBe(false);
    expect(s.seriesNote).toContain('Magazin');
    expect(game.count('geisterschicht')).toBe(1);
  });

  it('bietet nur Maschinen mit Schnittstelle und Lader mit passenden Stangen an', () => {
    expect(MARKET_MACHINES.every((m) => m.barFeederReady && m.price > 0)).toBe(true);
    expect(MACHINES[0]!.barFeederReady).toBe(false);
    expect(BAR_LOADERS).toHaveLength(3);
    expect(new Set(BAR_LOADERS.map((l) => l.price)).size).toBe(3);
  });
});
