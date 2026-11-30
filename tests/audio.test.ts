import { describe, expect, it } from 'vitest';
import { evaluate, interpolate } from '../src/audio/curve';
import { chatter, chipBreaking, cutLayers, cutSoundOf, layerValues, loudness, machineSound, MachineTracker } from '../src/audio/machineModel';
import { makeNoise } from '../src/audio/noise';
import { parseSong, pitch, frequency, notesOf, SongCursor, songBeats, ScoreError, type SongData } from '../src/audio/score';
import { silentInputs, type SoundInputs } from '../src/audio/soundInputs';
import { NOISE_KINDS, type LoopLayer } from '../src/audio/soundTypes';
import { GameWatcher, MachineWatcher } from '../src/audio/watchers';
import { placeAt } from '../src/audio/director';
import { volumeGain } from '../src/audio/engine';
import { MachineSession } from '../src/cnc/machineSession';
import { createDefaultToolTable, createDefaultWorkOffsets, updateTool } from '../src/cnc/toolTable';
import { Game } from '../src/core/game';
import { createRandom } from '../src/core/random';
import { DEFAULT_SETTINGS, parseSettings } from '../src/core/settings';
import { createTutorialPrograms } from '../src/core/programStore';
import { findPart } from '../src/data/parts';
import { INSTRUMENTS } from '../src/data/instruments';
import { BAUER_DL180, MACHINES } from '../src/data/machines';
import { MATERIALS } from '../src/data/materials';
import { CUT_SOUNDS, MACHINE_SOUNDS, MATERIAL_SOUNDS, TOOL_CUTS, type CutSoundId } from '../src/data/soundProfiles';
import { ACTION_SOUNDS, CRASH_SOUNDS, SOUND_IDS, SOUNDS } from '../src/data/sounds';
import { nextStation, SONGS, songFor, STATIONS } from '../src/data/songs';
import { TOOLS } from '../src/data/tools';

const inputs = (change: Partial<SoundInputs>): SoundInputs => ({ ...silentInputs(), on: 1, cutting: 1, ...change });
const layer = (layers: readonly LoopLayer[], id: string): LoopLayer => {
  const found = layers.find((l) => l.id === id);
  if (!found) throw new Error(`Schicht ${id} fehlt`);
  return found;
};
const lathe = machineSound(BAUER_DL180.id).layers;

function newSession(): MachineSession {
  let table = createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.5);
  for (const tool of table.tools) {
    const r = updateTool(table, { ...tool, measured: true });
    if (r.ok) table = r.table;
  }
  const s = new MachineSession(BAUER_DL180, table, createDefaultWorkOffsets());
  const file = createTutorialPrograms()[0]!;
  s.loadJob({ id: file.id, program: file.program, materialId: file.materialId, part: findPart(file.partId) });
  return s;
}

describe('Kennlinien', () => {
  it('verbindet die Punkte gerade und hält außerhalb den Randwert', () => {
    const points = [[0, 0], [10, 1], [20, 3]] as const;
    expect(interpolate(points, -5)).toBe(0);
    expect(interpolate(points, 5)).toBeCloseTo(0.5);
    expect(interpolate(points, 15)).toBeCloseTo(2);
    expect(interpolate(points, 99)).toBe(3);
  });

  it('lässt sich malnehmen und addieren', () => {
    const curve = { by: 'rpm', points: [[0, 0], [100, 10]], times: { by: 'wear', points: [[0, 1], [1, 2]] }, plus: 1 } as const;
    expect(evaluate(curve, inputs({ rpm: 50, wear: 0.5 }))).toBeCloseTo(5 * 1.5 + 1);
  });
});

describe('Klangprofile', () => {
  it('jede Maschine, jedes Werkzeug und jeder Werkstoff hat ein Profil', () => {
    for (const m of MACHINES) expect(MACHINE_SOUNDS[m.id], m.id).toBeDefined();
    for (const t of TOOLS) expect(CUT_SOUNDS[TOOL_CUTS[t.kind]], t.id).toBeDefined();
    for (const m of MATERIALS) expect(MATERIAL_SOUNDS[m.id], m.id).toBeDefined();
  });

  it('Unbekanntes klingt neutral, statt zu fehlen', () => {
    expect(machineSound('GIBT_ES_NICHT').layers.length).toBeGreaterThan(0);
    expect(cutSoundOf('wirbelfräser', 'irgendwas')).toBe('drehen');
    expect(cutLayers('gibt-es-nicht')).toBe(CUT_SOUNDS.drehen);
  });

  it('Kennungen sind je Profil eindeutig, sonst überschreiben sich Schichten', () => {
    for (const layers of [...Object.values(CUT_SOUNDS), ...Object.values(MACHINE_SOUNDS).map((m) => m.layers)]) {
      expect(new Set(layers.map((l) => l.id)).size).toBe(layers.length);
    }
  });

  it('bleibt in allen Betriebszuständen in sinnvollen Grenzen', () => {
    const random = createRandom(7);
    for (let i = 0; i < 400; i++) {
      const x = inputs({
        rpm: random() * 6000, power: random() * 1.6, load: random() * 1.8, depth: random() * 8, feed: random(), chipArea: random() * 4, speed: random() * 900, speedShare: random() * 2, diameter: random() * 200,
        wear: random(), chatter: random(), bright: random(), rough: random(), squeal: random(), crumble: random(), stringy: random(), axis: random() * 40000, rapid: random(), coolant: random(), coolantLevel: random(), condition: random(), turret: random(),
      });
      for (const layers of [lathe, ...Object.values(CUT_SOUNDS)]) {
        let sum = 0;
        for (const l of layers) {
          const v = layerValues(l, x);
          for (const n of Object.values(v)) expect(Number.isFinite(n), l.id).toBe(true);
          expect(v.gain).toBeGreaterThanOrEqual(0);
          expect(v.gain, l.id).toBeLessThan(0.8);
          expect(v.freq).toBeLessThanOrEqual(12000);
          expect(v.depth).toBeLessThanOrEqual(1);
          sum += v.gain;
        }
        expect(sum).toBeLessThan(4);
      }
    }
  });
});

describe('Dynamische Geräusche', () => {
  it('Spindel: die Tonhöhe folgt der Drehzahl, doppelte Drehzahl = eine Oktave', () => {
    const gear = layer(lathe, 'getriebe');
    const f = (rpm: number) => layerValues(gear, inputs({ rpm })).freq;
    expect(f(1000)).toBeCloseTo((1000 * 23) / 60);
    expect(f(2000) / f(1000)).toBeCloseTo(2);
    expect(layerValues(gear, inputs({ rpm: 0 })).gain).toBe(0);
  });

  it('Schnitt: mehr Schnitttiefe und Vorschub werden lauter', () => {
    const chip = layer(CUT_SOUNDS.drehen, 'span');
    const deep = layer(CUT_SOUNDS.drehen, 'tiefe');
    let last = 0;
    for (const ap of [0.2, 0.5, 1, 2, 3, 4]) {
      const x = inputs({ depth: ap, feed: 0.2, chipArea: ap * 0.2 });
      const loud = layerValues(chip, x).gain + layerValues(deep, x).gain;
      expect(loud).toBeGreaterThan(last);
      last = loud;
    }
    expect(layerValues(chip, inputs({ chipArea: 0.4 })).gain).toBeGreaterThan(layerValues(chip, inputs({ chipArea: 0.1 })).gain);
  });

  it('Schnitt: höhere Schnittgeschwindigkeit klingt heller', () => {
    const chip = layer(CUT_SOUNDS.drehen, 'span');
    expect(layerValues(chip, inputs({ speed: 300 })).filter).toBeGreaterThan(layerValues(chip, inputs({ speed: 100 })).filter);
  });

  it('Werkstoff: Alu hell, POM dumpf, Edelstahl kreischt', () => {
    const chip = layer(CUT_SOUNDS.drehen, 'span');
    const of = (id: string) => layerValues(chip, inputs({ speed: 200, bright: MATERIAL_SOUNDS[id]!.bright })).filter;
    expect(of('EN-AW-6082')).toBeGreaterThan(of('C45'));
    expect(of('C45')).toBeGreaterThan(of('POM-C'));
    const squeal = layer(CUT_SOUNDS.drehen, 'kreischen');
    expect(layerValues(squeal, inputs({ squeal: MATERIAL_SOUNDS['X5CrNi18-10']!.squeal })).gain).toBeGreaterThan(0.02);
    expect(layerValues(squeal, inputs({ squeal: MATERIAL_SOUNDS['11SMnPb30']!.squeal })).gain).toBe(0);
  });

  it('Verschleiß pfeift erst, wenn die Platte stumpf wird', () => {
    const whistle = layer(CUT_SOUNDS.drehen, 'verschleiss');
    expect(layerValues(whistle, inputs({ wear: 0.3 })).gain).toBe(0);
    expect(layerValues(whistle, inputs({ wear: 0.95 })).gain).toBeGreaterThan(layerValues(whistle, inputs({ wear: 0.8 })).gain);
  });

  it('Rattern: kurz gespannt still, weit ausgespannt laut', () => {
    expect(chatter(2, 1, 0.8)).toBe(0);
    expect(chatter(5, 1, 0.8)).toBeGreaterThan(0.5);
    expect(chatter(2, 1.4, 0.8)).toBeGreaterThan(0.3);
    const rattle = layer(CUT_SOUNDS.drehen, 'rattern');
    expect(layerValues(rattle, inputs({ chatter: 0 })).gain).toBe(0);
    expect(layerValues(rattle, inputs({ chatter: chatter(5, 1, 0.8) })).gain).toBeGreaterThan(0.1);
  });

  it('Spanbruch: Automatenstahl knistert, Baustahl erst mit mehr Vorschub', () => {
    const free = MATERIAL_SOUNDS['11SMnPb30']!.crumble;
    const mild = MATERIAL_SOUNDS.S235JR!.crumble;
    expect(chipBreaking(free, 0.15, 1)).toBeGreaterThan(chipBreaking(mild, 0.15, 1) + 0.3);
    expect(chipBreaking(mild, 0.35, 2)).toBeGreaterThan(chipBreaking(mild, 0.1, 2));
  });

  it('Eilgang surrt höher und lauter als der Vorschub', () => {
    const servo = layer(lathe, 'servo');
    const slow = layerValues(servo, inputs({ axis: 200 }));
    const fast = layerValues(servo, inputs({ axis: 6000, rapid: 1 }));
    expect(fast.freq).toBeGreaterThan(slow.freq * 2);
    expect(fast.gain).toBeGreaterThan(slow.gain);
  });

  it('Kühlmittel: leerer Tank rauscht nicht, knapper blubbert mehr', () => {
    const flow = layer(lathe, 'kuehlmittel');
    const bubbles = layer(lathe, 'blubbern');
    expect(layerValues(flow, inputs({ coolant: 1, coolantLevel: 0 })).gain).toBe(0);
    expect(layerValues(bubbles, inputs({ coolant: 1, coolantLevel: 0.1 })).gain).toBeGreaterThan(layerValues(bubbles, inputs({ coolant: 1, coolantLevel: 1 })).gain);
    expect(layerValues(flow, inputs({ coolant: 0 })).gain).toBe(0);
  });

  it('schlechter Maschinenzustand knackt im Lager', () => {
    const bearing = layer(lathe, 'lager');
    expect(layerValues(bearing, inputs({ rpm: 1500, condition: 1 })).gain).toBe(0);
    expect(layerValues(bearing, inputs({ rpm: 1500, condition: 0.2 })).gain).toBeGreaterThan(0.1);
  });

  it('je lauter die Maschine, desto weniger Musik', () => {
    expect(loudness(silentInputs())).toBe(0);
    expect(loudness(inputs({ rpm: 1500, chipArea: 0.6 }))).toBeGreaterThan(loudness(inputs({ rpm: 1500, cutting: 0 })));
  });
});

describe('Maschine verfolgen', () => {
  const still = { frozen: false, blurred: false };
  const track = (s: MachineSession, t: MachineTracker, seconds: number, options = still) => {
    for (let i = 0; i < seconds * 50; i++) t.update(s, 0.02, options);
  };

  it('die Spindel läuft hörbar hoch und aus, Not-Aus bremst schneller', () => {
    const s = newSession();
    const t = new MachineTracker(machineSound(s.machine.id));
    s.spindle = { on: true, rpm: 2000, dir: 'M3' };
    track(s, t, 0.2);
    expect(t.inputs.rpm).toBeGreaterThan(100);
    expect(t.inputs.rpm).toBeLessThan(1000);
    expect(t.inputs.spinUp).toBeGreaterThan(0.5);
    track(s, t, 2);
    expect(t.inputs.rpm).toBeCloseTo(2000);
    expect(t.inputs.spinUp).toBeLessThan(0.05);
    s.stopSpindle();
    track(s, t, 0.3);
    const coasting = t.inputs.rpm;
    expect(coasting).toBeGreaterThan(500);
    s.emergency = true;
    track(s, t, 0.3);
    expect(t.inputs.rpm).toBe(0);
  });

  it('Achsfahrt in JOG: Geschwindigkeit aus dem Weg, Eilgang schneller', () => {
    const s = newSession();
    const t = new MachineTracker(machineSound(s.machine.id));
    s.pos = { x: 200, z: 180 };
    const drive = (rapid: boolean) => {
      s.jogKey = { axis: 'Z', dir: -1, rapid };
      for (let i = 0; i < 25; i++) {
        s.update(0.02);
        t.update(s, 0.02, still);
      }
      return t.inputs.axis;
    };
    const feed = drive(false);
    expect(feed).toBeGreaterThan(1000);
    expect(drive(true)).toBeGreaterThan(feed * 2);
    expect(t.inputs.rapid).toBeGreaterThan(0.9);
    s.jogKey = null;
    track(s, t, 0.5);
    expect(t.inputs.axis).toBeLessThan(5);
  });

  it('hört im Programmlauf Schnitt, Werkstoff und Kühlmittel; im Zeitraffer bleibt die Drehzahl echt', () => {
    const run = (tempo: number) => {
      const s = newSession();
      s.door = 'offen';
      expect(s.clampBlank('stange', s.requiredProtrusion).ok).toBe(true);
      s.door = 'zu';
      expect(s.setZeroAuto().ok).toBe(true);
      expect(s.setMode('AUTO').ok).toBe(true);
      s.single = 'aus';
      s.override = 1;
      s.tempo = tempo;
      let result = s.ncStart();
      if (!result.ok) result = s.ncStart();
      expect(result.ok, result.message).toBe(true);
      const t = new MachineTracker(machineSound(s.machine.id));
      const seen = { cutting: 0, chip: 0, speed: 0, coolant: 0, axis: 0, rpm: 0, cuts: new Set<CutSoundId>() };
      for (let i = 0; i < 60000 && s.run?.state === 'laeuft'; i++) {
        s.update(0.02);
        t.update(s, 0.02, still);
        if (t.inputs.cutting > 0.9) {
          seen.chip = Math.max(seen.chip, t.inputs.chipArea);
          seen.speed = Math.max(seen.speed, t.inputs.speed);
          seen.cuts.add(t.cut);
        }
        seen.cutting = Math.max(seen.cutting, t.inputs.cutting);
        seen.coolant = Math.max(seen.coolant, t.inputs.coolant);
        seen.axis = Math.max(seen.axis, t.inputs.axis);
        seen.rpm = Math.max(seen.rpm, t.inputs.rpm);
      }
      expect(s.crash).toBeNull();
      return seen;
    };
    const normal = run(1);
    expect(normal.cutting).toBeGreaterThan(0.95);
    expect(normal.chip).toBeGreaterThan(0.05);
    expect(normal.coolant).toBeGreaterThan(0.9);
    expect(normal.axis).toBeLessThanOrEqual(BAUER_DL180.rapidRate + 1);
    expect(normal.cuts.has('drehen')).toBe(true);
    const fast = run(5);
    expect(fast.axis).toBeLessThanOrEqual(BAUER_DL180.rapidRate + 1);
    expect(fast.rpm).toBeLessThanOrEqual(BAUER_DL180.maxRpm);
    expect(fast.speed).toBeLessThan(normal.speed * 1.1);
  });

  it('steht die Zeit, schneidet und fährt nichts', () => {
    const s = newSession();
    const t = new MachineTracker(machineSound(s.machine.id));
    s.cut = { toolId: s.toolId!, point: { z: 10, r: 10 }, ap: 1, vc: 100, rpm: 1000, power: 1, load: 0.5, reason: '', detail: '' };
    track(s, t, 0.5, { frozen: true, blurred: false });
    expect(t.inputs.cutting).toBe(0);
    track(s, t, 0.5);
    expect(t.inputs.cutting).toBeGreaterThan(0.95);
  });

  it('in der Werkstatt leiser und dumpfer mit der Entfernung, links und rechts richtig', () => {
    expect(placeAt(0, 10).gain).toBeGreaterThan(placeAt(100, 60).gain);
    expect(placeAt(0, 10).cutoff).toBeGreaterThan(placeAt(100, 60).cutoff);
    expect(placeAt(-60, 0).pan).toBeLessThan(0);
    expect(placeAt(60, 0).pan).toBeGreaterThan(0);
  });
});

describe('Beobachter', () => {
  it('meldet Tür, Futter, Revolver, Spindel, Not-Aus und Störung, jeweils einmal', () => {
    const s = newSession();
    const w = new MachineWatcher();
    expect(w.update(s)).toEqual([]);
    s.toggleDoor();
    expect(w.update(s)).toEqual(['tuer-auf']);
    expect(w.update(s)).toEqual([]);
    s.clampBlank('stange', s.requiredProtrusion);
    expect(w.update(s)).toEqual(['futter-spannen']);
    s.toggleDoor();
    expect(w.update(s)).toEqual(['tuer-zu']);
    s.swivelTurret(1);
    expect(w.update(s)).toEqual(['revolver']);
    s.applyTsm(null, 800, 'M3');
    expect(w.update(s)).toEqual(['spindel-ein']);
    s.emergencyStop();
    expect(w.update(s)).toEqual(['not-aus', 'alarm']);
    s.reset();
    w.update(s);
    s.upkeep.broken = true;
    expect(w.update(s)).toEqual(['stoerung']);
  });

  it('jede Crash-Art hat ihr Geräusch und den Alarm', () => {
    for (const [kind, sound] of Object.entries(CRASH_SOUNDS)) {
      const s = newSession();
      const w = new MachineWatcher();
      w.update(s);
      s.crash = { kind: kind as keyof typeof CRASH_SOUNDS, level: 'platte', euros: 0, minutes: 0, timeText: '', title: '', explanation: '', stepIndex: -1, toolId: null, point: { z: 0, r: 0 }, loss: null };
      expect(w.update(s)).toEqual([sound, 'alarm']);
      expect(w.update(s)).toEqual([]);
    }
  });

  it('meldet Handlungen, Post, Geld und fertige Aufträge', () => {
    const game = new Game(BAUER_DL180, { toolTable: createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.5), workOffsets: createDefaultWorkOffsets() }, null, 5, { company: 'Test', difficulty: 'lernmodus', help: 'aus' });
    const w = new GameWatcher();
    expect(w.update(game)).toEqual({ sounds: [], success: false });
    game.track('kaffee');
    expect(w.update(game).sounds).toEqual(['kaffee']);
    expect(w.update(game).sounds).toEqual([]);
    game.economy.book(1, 'Rechnung', 100);
    expect(w.update(game).sounds).toEqual(['kasse']);
    game.economy.book(1, 'Material', -50);
    expect(w.update(game).sounds).toEqual([]);
    game.orders.mails.push({ ...game.orders.mails[0]!, id: 999, read: false });
    expect(w.update(game).sounds).toEqual(['email']);
    game.orders.orders[0]!.status = 'fertig';
    expect(w.update(game).success).toBe(true);
    expect(w.update(game).success).toBe(false);
    game.refillCoolant();
    expect(w.update(game).sounds).toContain('kss-fuellen');
  });
});

describe('Einzelgeräusche', () => {
  it('sind vollständig und in sinnvollen Grenzen', () => {
    for (const id of SOUND_IDS) {
      const def = SOUNDS[id];
      expect(def.layers.length, id).toBeGreaterThan(0);
      for (const l of def.layers) {
        expect(l.gain, id).toBeGreaterThan(0);
        expect(l.gain, id).toBeLessThanOrEqual(1);
        expect((l.at ?? 0) + (l.attack ?? 0) + (l.hold ?? 0) + l.release, id).toBeLessThan(3.2);
        if (l.to !== undefined) expect(l.to, id).toBeGreaterThan(0);
      }
    }
  });

  it('jedes Ereignis aus Konzept Abschnitt 17 ist belegt', () => {
    const wanted = ['revolver', 'futter-spannen', 'futter-loesen', 'alarm', 'crash', 'softkey', 'kasse', 'email', 'telefon'] as const;
    for (const id of wanted) expect(SOUNDS[id], id).toBeDefined();
    for (const id of ['motor', 'getriebe', 'servo', 'eilgang', 'kuehlmittel']) expect(layer(lathe, id)).toBeDefined();
    for (const id of ['span', 'rattern', 'knistern', 'kreischen', 'verschleiss']) expect(layer(CUT_SOUNDS.drehen, id)).toBeDefined();
    for (const sound of Object.values(ACTION_SOUNDS)) expect(SOUNDS[sound], sound).toBeDefined();
  });
});

describe('Rauschen', () => {
  it('bleibt zwischen −1 und 1, hat Klang und ist wiederholbar', () => {
    for (const kind of NOISE_KINDS) {
      const data = makeNoise(kind, 22050, 22050, createRandom(3));
      let peak = 0;
      let energy = 0;
      for (const v of data) {
        peak = Math.max(peak, Math.abs(v));
        energy += v * v;
      }
      expect(peak, kind).toBeLessThanOrEqual(1);
      expect(Math.sqrt(energy / data.length), kind).toBeGreaterThan(0.005);
      expect(makeNoise(kind, 100, 22050, createRandom(3))).toEqual(makeNoise(kind, 100, 22050, createRandom(3)));
    }
  });
});

describe('Musik', () => {
  it('liest Noten, Akkorde und Vorzeichen', () => {
    expect(pitch('A4')).toBe(69);
    expect(frequency(pitch('A4')!)).toBeCloseTo(440);
    expect(pitch('C#5')).toBe(73);
    expect(pitch('Bb3')).toBe(58);
    expect(pitch('X2')).toBeNull();
    expect(notesOf('Am7@3')).toEqual([57, 60, 64, 67]);
    expect(notesOf('C4+G4')).toEqual([60, 67]);
    expect(notesOf('Cquatsch@3')).toBeNull();
  });

  it('Längen, Pausen, Wiederholung und Swing', () => {
    const song: SongData = { id: 'x', title: '', bpm: 60, bars: 2, swing: 0, loop: true, gain: 1, tracks: [{ instrument: 'bass', gain: 1, notes: 'C2 - . D2!' }] };
    const events = parseSong(song);
    expect(events.map((e) => [e.beat, e.beats])).toEqual([[0, 2], [3, 1], [4, 2], [7, 1]]);
    expect(events[1]!.velocity).toBeGreaterThan(events[0]!.velocity);
    const swung = parseSong({ ...song, bars: 1, swing: 0.33, tracks: [{ instrument: 'hat', gain: 1, notes: 'x x x x x x x x' }] });
    expect(swung[1]!.beat).toBeCloseTo(0.665);
    expect(swung[2]!.beat).toBeCloseTo(1);
    expect(() => parseSong({ ...song, tracks: [{ instrument: 'bass', gain: 1, notes: 'Q9' }] })).toThrow(ScoreError);
    expect(() => parseSong({ ...song, tracks: [{ instrument: 'bass', gain: 1, notes: 'C2 | C2 | C2' }] })).toThrow(ScoreError);
  });

  it('die Wiedergabe liefert jeden Ton genau einmal, auch über den Durchlauf hinaus', () => {
    const song: SongData = { id: 'x', title: '', bpm: 60, bars: 1, swing: 0, loop: true, gain: 1, tracks: [{ instrument: 'bass', gain: 1, notes: 'C2 C2 C2 C2' }] };
    const cursor = new SongCursor(song);
    const beats: number[] = [];
    for (let t = 0; t < 10; t += 0.3) beats.push(...cursor.take(t).map((e) => e.beat));
    expect(beats).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const once = new SongCursor({ ...song, loop: false });
    expect(once.take(50).length).toBe(4);
    expect(once.finished).toBe(true);
  });

  it('alle Stücke lassen sich lesen, kennen ihre Instrumente und bleiben im Tonumfang', () => {
    for (const song of Object.values(SONGS)) {
      const events = parseSong(song);
      expect(events.length, song.id).toBeGreaterThan(5);
      for (const t of song.tracks) expect(INSTRUMENTS[t.instrument], `${song.id}: ${t.instrument}`).toBeDefined();
      for (const e of events) {
        expect(e.beat).toBeLessThan(songBeats(song));
        const drum = INSTRUMENTS[song.tracks[e.track]!.instrument]!.drum === true;
        expect(e.freqs.length === 0, `${song.id}, Spur ${e.track}`).toBe(drum);
        for (const f of e.freqs) {
          expect(f).toBeGreaterThan(40);
          expect(f).toBeLessThan(2200);
        }
      }
    }
  });

  it('das Radio wechselt reihum und bestimmt das Stück', () => {
    let id = STATIONS[0]!.id;
    for (let i = 0; i < STATIONS.length; i++) id = nextStation(id).id;
    expect(id).toBe(STATIONS[0]!.id);
    expect(songFor('titel', 'aus', 0)).toBe('titel');
    expect(songFor('werkstatt', 'lofi', 9 * 60)).toBe('tag');
    expect(songFor('werkstatt', 'lofi', 15 * 60 + 30)).toBe('nacht');
    expect(songFor('maschine', 'blues', 9 * 60)).toBe('blues');
    expect(songFor('programmieren', 'chip', 9 * 60)).toBe('fokus');
    expect(songFor('programmieren', 'aus', 9 * 60)).toBeNull();
  });
});

describe('Einstellungen', () => {
  it('Lautstärken und Radio: Fehlendes und Unsinn fallen auf die Vorgabe zurück', () => {
    expect(parseSettings({}).volumes).toEqual(DEFAULT_SETTINGS.volumes);
    const s = parseSettings({ volumes: { gesamt: 250, musik: -3, maschinen: 'laut', effekte: 41.6 }, muted: true, radio: 'polka' });
    expect(s.volumes).toEqual({ ...DEFAULT_SETTINGS.volumes, gesamt: 100, musik: 0, effekte: 42 });
    expect(s.muted).toBe(true);
    expect(s.radio).toBe('lofi');
    expect(parseSettings({ radio: 'aus' }).radio).toBe('aus');
  });

  it('Regler: 0 ist still, 100 ist voll, dazwischen fürs Ohr gleichmäßig', () => {
    expect(volumeGain(0)).toBe(0);
    expect(volumeGain(100)).toBe(1);
    expect(volumeGain(50)).toBeLessThan(0.5);
  });
});
