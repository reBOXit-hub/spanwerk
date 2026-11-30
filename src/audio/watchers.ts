import type { MachineSession } from '../cnc/machineSession';
import type { Game } from '../core/game';
import { ACTION_SOUNDS, CRASH_SOUNDS, type SoundId } from '../data/sounds';

/**
 * Beobachter: vergleichen den Zustand mit dem vorigen Bild und melden, welche Geräusche fällig sind.
 * So muss die Spiellogik nichts vom Ton wissen. Der erste Aufruf merkt sich nur den Stand.
 */

interface MachineMemo {
  door: string;
  clampId: number | null;
  remainder: boolean;
  /** Platz im Revolver; null = keiner */
  slot: number | null;
  changing: boolean;
  spindleOn: boolean;
  probeOut: boolean;
  touched: number;
  contact: boolean;
  emergency: boolean;
  broken: boolean;
  crash: MachineSession['crash'];
  run: MachineSession['run'];
  runState: string | null;
  fallen: boolean;
}

export class MachineWatcher {
  private memo: MachineMemo | null = null;

  update(s: MachineSession): SoundId[] {
    const before = this.memo;
    const change = s.toolChange();
    const now: MachineMemo = {
      door: s.door,
      clampId: s.clamp?.id ?? null,
      remainder: s.clamp?.remainder ?? false,
      slot: s.toolId === null ? null : s.toolTable.slots.indexOf(s.toolId),
      changing: change !== null && change.t > 0.15,
      spindleOn: s.spindle.on,
      probeOut: s.probeOut,
      touched: (s.probeTouched.X ? 1 : 0) + (s.probeTouched.Z ? 1 : 0),
      contact: s.contact !== null,
      emergency: s.emergency,
      broken: s.upkeep.broken,
      crash: s.crash,
      run: s.run,
      runState: s.run?.state ?? null,
      fallen: s.fallen !== null,
    };
    this.memo = now;
    if (!before) return [];
    const out: SoundId[] = [];
    const running = now.runState === 'laeuft';

    if (now.crash && now.crash !== before.crash) return [CRASH_SOUNDS[now.crash.kind], 'alarm'];
    if (now.emergency && !before.emergency) return ['not-aus', 'alarm'];
    if (now.broken && !before.broken) return ['stoerung'];

    if (now.door !== before.door) out.push(now.door === 'offen' ? 'tuer-auf' : 'tuer-zu');
    if (now.clampId !== before.clampId) out.push(now.clampId === null ? 'futter-loesen' : 'futter-spannen');
    // im Programm schaltet der Revolver beim Werkzeugwechsel, von Hand beim Schwenken
    if (running ? now.changing && !before.changing : now.slot !== before.slot && now.slot !== null && before.runState !== 'laeuft') out.push('revolver');
    if (now.probeOut !== before.probeOut) out.push('taster-klappt');
    if (now.touched > before.touched) out.push('taster-schaltet');
    if (now.contact && !before.contact) out.push('ankratzen');
    if (now.fallen && !before.fallen) out.push('teil-faellt');

    const newRun = now.run !== before.run;
    if (running && (newRun || before.runState !== 'laeuft')) out.push('nc-start');
    else if (now.spindleOn && !before.spindleOn) out.push('spindel-ein');
    if (now.runState === 'fertig' && (before.runState !== 'fertig' || newRun)) out.push('programm-fertig');
    if (now.runState === 'halt' && (before.runState !== 'halt' || newRun)) out.push('halt');
    if (now.runState === 'stopp' && before.runState !== 'stopp') out.push('nc-stopp');
    return out;
  }
}

/** Was im Betrieb passiert: Handlungen, Post, Geld, fertige Aufträge */
export interface GameSounds {
  sounds: SoundId[];
  /** Erfolgs-Jingle: Auftrag fertig oder Lektion geschafft */
  success: boolean;
}

interface GameMemo {
  actions: Map<string, number>;
  urgent: number;
  unread: number;
  balance: number;
  done: number;
  lessons: number;
  arrivals: number;
}

export class GameWatcher {
  private memo: GameMemo | null = null;

  update(game: Game): GameSounds {
    const before = this.memo;
    const actions = new Map<string, number>();
    for (const name of Object.keys(ACTION_SOUNDS)) actions.set(name, game.count(name));
    const now: GameMemo = {
      actions,
      urgent: game.orders.orders.filter((o) => o.rush !== null).length,
      unread: game.orders.unread,
      balance: game.economy.balance,
      done: game.orders.orders.filter((o) => o.status === 'fertig' || o.status === 'geliefert').length,
      lessons: game.tutorial.finished.length,
      arrivals: game.arrivals.length,
    };
    this.memo = now;
    if (!before) return { sounds: [], success: false };
    const sounds = new Set<SoundId>();
    for (const [name, sound] of Object.entries(ACTION_SOUNDS)) if (now.actions.get(name)! > (before.actions.get(name) ?? 0)) sounds.add(sound);
    // eilige Anfragen kündigen sich am Telefon an
    if (now.urgent > before.urgent) sounds.add('telefon');
    else if (now.unread > before.unread) sounds.add('email');
    if (now.balance > before.balance + 0.005) sounds.add('kasse');
    if (now.arrivals > before.arrivals) sounds.add('lieferung');
    return { sounds: [...sounds], success: now.done > before.done || now.lessons > before.lessons };
  }
}
