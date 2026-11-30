import type { MachineSession } from '../cnc/machineSession';
import type { Game } from '../core/game';
import type { SoundId } from '../data/sounds';
import { songFor, type MusicPlace, type RadioStation } from '../data/songs';
import { takeCues } from './cues';
import { AudioEngine, type Volumes } from './engine';
import { loudness, machineSound, MachineTracker } from './machineModel';
import { MachineVoice, type VoicePlace } from './machineVoice';
import { GameWatcher, MachineWatcher } from './watchers';

/**
 * Tonmeister: entscheidet jedes Bild, was man hört. Er liest nur den Zustand (Spiel, Ort, Einstellungen).
 * Der AudioContext entsteht erst beim ersten Klick oder Tastendruck, vorher erlaubt der Browser keinen Ton.
 */

export interface Situation {
  place: MusicPlace;
  game: Game | null;
  /** Pausenmenü offen */
  paused: boolean;
  /** Die Zeit steht, die Maschine bewegt sich nicht */
  frozen: boolean;
  /** Zeitraffer der Werkstatt */
  blurred: boolean;
  /** Lage der Maschinen zum Zuhörer */
  machine: VoicePlace;
  volumes: Volumes;
  muted: boolean;
  station: RadioStation;
}

/** An der Maschine: ganz nah */
export const AT_MACHINE: VoicePlace = { gain: 1, pan: 0, cutoff: 14000 };
/** Beim Programmieren oder im Fenster: gedämpft im Hintergrund */
export const IN_BACKGROUND: VoicePlace = { gain: 0.22, pan: 0, cutoff: 900 };
export const NO_MACHINE: VoicePlace = { gain: 0, pan: 0, cutoff: 900 };

/** In der Werkstatt: leiser und dumpfer, je weiter weg (Pixel) */
export function placeAt(dx: number, dy: number): VoicePlace {
  const far = Math.min(1, Math.hypot(dx, dy) / 130);
  return { gain: 0.62 - 0.4 * far, pan: Math.max(-0.7, Math.min(0.7, dx / 130)), cutoff: 5200 - 3600 * far };
}

/** Knall, dann so lange Stille (s), dann Alarm und Jingle */
const HUSH = { after: 0.55, seconds: 1.1 } as const;
/** Die Dauergeräusche werden etwa so oft je Sekunde nachgestellt */
const STEP = 1 / 40;

interface MachineSet {
  session: MachineSession;
  watcher: MachineWatcher;
  tracker: MachineTracker;
  voice: MachineVoice;
}

export class AudioDirector {
  private engine: AudioEngine | null = null;
  private game: Game | null = null;
  private games = new GameWatcher();
  private readonly machines = new Map<string, MachineSet>();
  /** Klangprobe: spielt nur, was dort angeklickt wird */
  manual = false;
  private rest = 0;
  private hidden = false;

  get unlocked(): boolean {
    return this.engine !== null;
  }

  get mixer(): AudioEngine | null {
    return this.engine;
  }

  /** Beim ersten Klick oder Tastendruck aufrufen */
  unlock(): void {
    if (this.engine) {
      if (!this.hidden && this.engine.ctx.state === 'suspended') void this.engine.ctx.resume();
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    this.engine = new AudioEngine(new AudioContext({ latencyHint: 'interactive' }));
  }

  /** Verdeckter Tab: alles anhalten */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    const ctx = this.engine?.ctx;
    if (!ctx) return;
    void (hidden ? ctx.suspend() : ctx.resume());
  }

  play(id: SoundId): void {
    this.engine?.play(id);
  }

  update(dt: number, s: Situation): void {
    const engine = this.engine;
    if (!engine) {
      takeCues();
      return;
    }
    engine.setVolumes(s.volumes, s.muted);
    if (this.manual) return;
    if (s.game !== this.game) this.changeGame(s.game);
    for (const id of takeCues()) engine.play(id);
    this.music(engine, s);
    if (!s.game) return;

    const { sounds, success } = this.games.update(s.game);
    for (const id of sounds) engine.play(id);
    if (success) engine.playJingle('erfolg', 0.15);

    // Einzelgeräusche der Maschine jedes Bild, Dauergeräusche etwas seltener
    this.rest += dt;
    const due = this.rest >= STEP;
    const step = this.rest;
    if (due) this.rest = 0;
    for (const set of this.machineSets(engine, s.game)) {
      this.events(engine, set);
      if (!due) continue;
      set.tracker.update(set.session, Math.min(0.25, step), { frozen: s.frozen || s.paused, blurred: s.blurred });
      set.voice.update(set.tracker.inputs, set.tracker.cut, s.paused ? NO_MACHINE : s.machine, step);
    }
  }

  private events(engine: AudioEngine, set: MachineSet): void {
    const ids = set.watcher.update(set.session);
    const crashed = set.session.crash !== null && ids.includes('alarm');
    if (crashed) {
      engine.silence(HUSH.after, HUSH.seconds);
      engine.playJingle('crash', HUSH.after + HUSH.seconds + 1.2);
    }
    for (const id of ids) engine.play(id, set.voice.input, crashed && id === 'alarm' ? HUSH.after + HUSH.seconds + 0.1 : 0);
  }

  private music(engine: AudioEngine, s: Situation): void {
    engine.setSong(songFor(s.place, s.station, s.game?.clock.minute ?? 0));
    let loud = 0;
    for (const set of this.machines.values()) loud = Math.max(loud, loudness(set.tracker.inputs) * s.machine.gain);
    engine.setDuck((s.paused ? 0.45 : 1) * (1 - 0.62 * Math.min(1, loud)));
  }

  /** Jede Maschine hat eigene Stimme, Beobachter und geglättete Werte; heute ist es eine. */
  private machineSets(engine: AudioEngine, game: Game): MachineSet[] {
    const sessions = [game.session];
    return sessions.map((session, index) => {
      const key = `${index}:${session.machine.id}`;
      let set = this.machines.get(key);
      if (!set) {
        const sound = machineSound(session.machine.id);
        set = { session, watcher: new MachineWatcher(), tracker: new MachineTracker(sound), voice: new MachineVoice(engine.synth, sound, engine.machineBus) };
        this.machines.set(key, set);
      }
      return set;
    });
  }

  private changeGame(game: Game | null): void {
    for (const set of this.machines.values()) set.voice.destroy();
    this.machines.clear();
    this.games = new GameWatcher();
    this.game = game;
  }
}

export const audio = new AudioDirector();
