import { describe, expect, it } from 'vitest';
import type { MachineJob } from '../src/cnc/machineSession';
import { createDefaultToolTable, createDefaultWorkOffsets } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { Cat } from '../src/core/cat';
import { createRandom } from '../src/core/random';
import { GameClock } from '../src/core/clock';
import { Economy, formatMoney } from '../src/core/economy';
import { Game } from '../src/core/game';
import { TILE, TileMap } from '../src/core/grid';
import { machineStatus } from '../src/core/machineStatus';
import { createSave, parseSave } from '../src/core/save';
import { createTutorialT2, EXAMPLE_MATERIAL_ID } from '../src/data/examplePrograms';
import { BAUER_DL180 } from '../src/data/machines';
import { findPart } from '../src/data/parts';
import { SHIFT_END, SHIFT_START, START_MONEY } from '../src/data/shift';
import { CAT_START, DECOR_TILES, GARAGE, PLAYER_START, REACH, WORKSHOP_OBJECTS } from '../src/data/workshop';

const map = () => new TileMap(GARAGE.width, GARAGE.height, WORKSHOP_OBJECTS, DECOR_TILES);

describe('Spieluhr', () => {
  it('beginnt um 6 Uhr und hält bei Feierabend an', () => {
    const clock = new GameClock();
    expect(clock.text).toBe('06:00');
    expect(clock.run(90)).toBe(90);
    expect(clock.text).toBe('07:30');
    expect(clock.run(5000)).toBe(SHIFT_END - SHIFT_START - 90);
    expect(clock.shiftOver).toBe(true);
    expect(clock.run(10)).toBe(0);
    clock.nextDay();
    expect([clock.day, clock.text, clock.weekday]).toEqual([2, '06:00', 'Di']);
  });

  it('bucht lange Arbeiten über den Feierabend hinaus in den nächsten Tag', () => {
    const clock = new GameClock(1, SHIFT_END - 20);
    expect(clock.book(20)).toBe(0);
    expect(clock.day).toBe(1);
    expect(clock.book(25 * 60)).toBe(3);
    expect([clock.day, clock.text]).toEqual([4, '11:00']);
  });
});

describe('Kasse', () => {
  it('bucht Einnahmen und Ausgaben und rechnet den Tag zusammen', () => {
    const economy = new Economy(100);
    economy.book(1, 'Auftrag', 240.5);
    economy.book(1, 'Platte', -15);
    economy.book(2, 'Material', -30);
    expect(economy.balance).toBe(295.5);
    expect(economy.daySummary(1)).toEqual({ income: 240.5, expenses: 15 });
    expect(economy.canAfford(295.5)).toBe(true);
    expect(economy.canAfford(296)).toBe(false);
    expect(formatMoney(2000)).toBe('2.000,00 €');
  });
});

describe('Werkstattkatze', () => {
  it('streunt herum, ohne in Möbeln zu stehen, und lässt sich streicheln', () => {
    const m = map();
    const random = createRandom(5);
    const cat = new Cat(m, CAT_START, random);
    const seen = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      cat.update(0.1);
      seen.add(cat.state);
      expect(m.isBlocked(Math.floor(cat.x / TILE), Math.floor((cat.y - 1) / TILE))).toBe(false);
    }
    expect([...seen].sort()).toEqual(['laeuft', 'schlaeft', 'sitzt']);
    cat.pet();
    expect(cat.happy).toBe(true);
    cat.update(3);
    expect(cat.happy).toBe(false);
  });
});

describe('Werkstatt-Raster', () => {
  it('lässt die Figur an Wänden und Möbeln nicht durch', () => {
    const m = map();
    expect(m.fits(PLAYER_START.x, PLAYER_START.y)).toBe(true);
    const up = m.move(PLAYER_START, 0, -500);
    expect(up.y).toBeGreaterThanOrEqual(2 * TILE);
    const left = m.move(PLAYER_START, -500, 0);
    expect(left.x).toBeGreaterThanOrEqual(0);
    // schräg gegen die Wand: gleitet weiter
    const slide = m.move(up, 20, -20);
    expect(slide.x).toBeGreaterThan(up.x + 15);
  });

  it('erreicht von überall jeden Platz und findet ihn dort auch', () => {
    const m = map();
    for (const object of WORKSHOP_OBJECTS) {
      const path = m.pathTo(object, PLAYER_START);
      expect(path, object.id).not.toBeNull();
      const end = path!.at(-1)!;
      expect(m.fits(end.x, end.y), object.id).toBe(true);
      expect(m.distanceTo(object, end), object.id).toBeLessThanOrEqual(REACH);
      const next = path!.length > 1 ? path! : [PLAYER_START, end];
      for (const p of next) expect(m.fits(p.x, p.y), object.id).toBe(true);
    }
  });

  it('stellt keine zwei Dinge auf dieselbe Kachel', () => {
    const used = new Set<string>();
    for (const t of [...WORKSHOP_OBJECTS.map((o) => o.tiles), ...DECOR_TILES]) {
      for (let y = t.y; y < t.y + t.height; y++) {
        for (let x = t.x; x < t.x + t.width; x++) {
          expect(used.has(`${x},${y}`)).toBe(false);
          used.add(`${x},${y}`);
          expect(x < GARAGE.width && y < GARAGE.height).toBe(true);
        }
      }
    }
  });
});

// ------------------------------------------------------------------ Maschine und Werkstatt

function newGame(): Game {
  const toolTable = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37);
  // alle Werkzeuge schon vermessen
  toolTable.tools = toolTable.tools.map((t) => {
    const truth = trueToolLengths(t);
    return { ...t, lengthX: truth.X, lengthZ: truth.Z, measured: true };
  });
  return new Game(BAUER_DL180, { toolTable, workOffsets: createDefaultWorkOffsets() });
}

function job(): MachineJob {
  return { id: 't2', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, part: findPart('anschlagbolzen'), setup: 1 };
}

/** Einrichten bis kurz vor NC-Start */
function setUp(game: Game): void {
  const s = game.session;
  game.enterMachine();
  s.loadJob(job());
  s.toggleDoor();
  expect(s.clampBlank('stange').ok).toBe(true);
  s.toggleDoor();
  expect(s.setZeroAuto().ok).toBe(true);
  expect(s.setMode('AUTO').ok).toBe(true);
  s.single = 'aus';
  expect(s.ncStart().ok).toBe(true);
}

describe('Maschine verlassen', () => {
  it('bucht Handgriffe und Laufzeit auf die Uhr, solange man an der Maschine steht', () => {
    const game = newGame();
    setUp(game);
    const before = game.clock.total;
    // spannen 5 min, Nullpunkt 1 min
    expect(before).toBeCloseTo(6, 6);
    for (let i = 0; i < 50; i++) game.session.update(0.1);
    expect(game.clock.total - before).toBeCloseTo(game.session.run!.minutes, 6);
  });

  it('hält ein noch nicht eingefahrenes Programm an', () => {
    const game = newGame();
    setUp(game);
    for (let i = 0; i < 40; i++) game.session.update(0.1);
    expect(machineStatus(game.session).lamp).toBe('gruen');
    game.leaveMachine();
    expect(game.session.run?.state).toBe('stopp');
    expect(machineStatus(game.session).lamp).toBe('gelb');
    const share = game.session.run!.progressShare;
    game.tick(60);
    expect(game.session.run!.progressShare).toBe(share);
  });

  it('lässt ein eingefahrenes Programm bis zum Ende laufen, aber nicht weiter', () => {
    const game = newGame();
    setUp(game);
    const s = game.session;
    s.released = true;
    s.single = 'schritt';
    game.leaveMachine();
    expect(s.run?.state).toBe('laeuft');
    const start = game.clock.total;
    for (let i = 0; i < 200 && s.run?.state === 'laeuft'; i++) game.tick(0.05);
    expect(s.run?.state).toBe('fertig');
    const needed = game.clock.total - start;
    // Die Uhr läuft nur einmal: so viel Zeit, wie das Programm braucht (plus höchstens ein Bild)
    expect(needed).toBeGreaterThanOrEqual(s.run!.minutes - 1e-6);
    expect(needed).toBeLessThan(s.run!.minutes + 0.2);
    // Umspannen und Messen bleiben Handarbeit
    game.tick(30);
    expect(s.fallen).not.toBeNull();
    expect(s.inspection).toBeNull();
    expect(machineStatus(s)).toMatchObject({ lamp: 'gelb', text: 'Teil fertig' });
  });

  it('lässt das eingefahrene Programm nach Feierabend noch fertig werden', () => {
    const game = newGame();
    setUp(game);
    game.session.released = true;
    game.leaveMachine();
    game.clock.minute = SHIFT_END - 0.1;
    game.startNextDay();
    expect(game.session.run?.state).toBe('fertig');
    expect([game.clock.day, game.clock.text]).toEqual([2, '06:00']);
  });

  it('zahlt Schäden vom Konto', () => {
    const game = newGame();
    game.enterMachine();
    game.session.onCost('Schneidplatte gebrochen', 7.5);
    expect(game.economy.balance).toBe(START_MONEY - 7.5);
    expect(game.economy.entries).toHaveLength(1);
  });
});

describe('Spielstand', () => {
  it('übersteht Speichern und Laden', () => {
    const game = newGame();
    game.clock.book(700);
    game.economy.book(2, 'Auftrag', 120);
    game.player = { x: 40, y: 60 };
    const save = parseSave(JSON.stringify(createSave(game)));
    expect(save).not.toBeNull();
    const loaded = new Game(BAUER_DL180, { toolTable: game.session.toolTable, workOffsets: game.session.workOffsets }, save);
    expect(createSave(loaded)).toEqual(createSave(game));
  });

  it('weist kaputte Spielstände ab', () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave('{')).toBeNull();
    expect(parseSave('{"version":1,"day":"x"}')).toBeNull();
    expect(parseSave('{"version":99,"day":1,"minute":360,"balance":1}')).toBeNull();
  });
});
