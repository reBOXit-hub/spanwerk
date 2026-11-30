import { SOUNDS, type SoundId } from '../data/sounds';
import { SONGS, type SongId } from '../data/songs';
import { SongCursor, type SongData } from './score';
import type { Channel } from './soundTypes';
import { makeRoom, Synth } from './synth';

/** Mischpult: Kanäle, Hall, Begrenzer, Musik und die kurze Stille nach einem Crash. */

/** So weit voraus werden Noten eingeplant (s) */
const AHEAD = 1.1;
const PUMP_MS = 150;

export type Volumes = Readonly<Record<Channel | 'gesamt', number>>;

/** Regler 0 … 100 → Verstärkung, dem Ohr angepasst */
export function volumeGain(percent: number): number {
  return (Math.min(100, Math.max(0, percent)) / 100) ** 1.7;
}

/** Abgleich der Kanäle untereinander (gemessen, siehe Konzept Abschnitt 17) */
const CHANNEL_LEVEL: Readonly<Record<Channel, number>> = { musik: 1, maschinen: 1, effekte: 1.4, bedienung: 2.6 };

/** Gesamtpegel vor dem Begrenzer */
const MASTER_LEVEL = 1.6;

class SongPlayer {
  readonly out: GainNode;
  private readonly cursor: SongCursor;
  private readonly start: number;
  private readonly lanes: GainNode[] = [];
  private stopped = false;

  constructor(
    private readonly synth: Synth,
    readonly song: SongData,
    target: AudioNode,
    room: AudioNode,
    fade: number,
    at: number,
  ) {
    const { ctx } = synth;
    this.cursor = new SongCursor(song);
    this.start = at;
    this.out = ctx.createGain();
    this.out.gain.setValueAtTime(fade > 0 ? 0.0001 : song.gain, at);
    if (fade > 0) this.out.gain.linearRampToValueAtTime(song.gain, at + fade);
    const wet = ctx.createGain();
    wet.connect(room);
    this.out.connect(target);
    // jede Spur hat ihren Platz im Stereobild und ihren Hallanteil
    for (const track of song.tracks) {
      const lane = ctx.createGain();
      const pan = ctx.createStereoPanner();
      pan.pan.value = track.pan ?? 0;
      lane.connect(pan).connect(this.out);
      if (track.room) {
        const send = ctx.createGain();
        send.gain.value = track.room * song.gain;
        pan.connect(send).connect(wet);
      }
      this.lanes.push(lane);
    }
    this.wet = wet;
  }

  private readonly wet: GainNode;

  pump(): void {
    if (this.stopped) return;
    const now = this.synth.ctx.currentTime;
    const perBeat = 60 / this.song.bpm;
    const reached = (now - this.start) / perBeat;
    // nach einer langen Unterbrechung nicht alles nachholen
    if (reached > 1) this.cursor.skipTo(reached - 0.5);
    for (const e of this.cursor.take((now + AHEAD - this.start) / perBeat)) {
      this.synth.note(this.song, e, Math.max(now, this.start + e.beat * perBeat), this.lanes[e.track]!);
    }
  }

  fadeOut(seconds: number): void {
    if (this.stopped) return;
    this.stopped = true;
    const now = this.synth.ctx.currentTime;
    for (const param of [this.out.gain, this.wet.gain]) {
      // mitten im Einblenden: vom jetzigen Wert aus, sonst knackt es
      if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
      else param.cancelScheduledValues(now);
      param.setTargetAtTime(0, now, Math.max(0.01, seconds / 3));
    }
    window.setTimeout(() => {
      this.out.disconnect();
      this.wet.disconnect();
    }, seconds * 1000 + 2500);
  }
}

export class AudioEngine {
  readonly synth: Synth;
  private readonly master: GainNode;
  private readonly channels: Record<Channel, GainNode>;
  /** Musik und Maschinen laufen hier durch, damit nach einem Crash kurz Stille sein kann */
  private readonly hush: GainNode;
  private readonly duck: GainNode;
  private readonly songBus: GainNode;
  private readonly room: ConvolverNode;
  private readonly lastPlayed = new Map<SoundId, number>();
  private song: SongPlayer | null = null;
  private songId: SongId | null = null;
  private jingle: SongPlayer | null = null;
  private jingleUntil = 0;
  private hushUntil = 0;
  private readonly timer: number;
  private volumeKey = '';
  private duckNow = 1;

  constructor(readonly ctx: AudioContext) {
    this.synth = new Synth(ctx);
    const gain = () => ctx.createGain();
    this.master = gain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 8;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    this.master.connect(limiter).connect(ctx.destination);
    this.hush = gain();
    this.hush.connect(this.master);
    this.channels = { musik: gain(), maschinen: gain(), effekte: gain(), bedienung: gain() };
    this.channels.musik.connect(this.hush);
    this.channels.maschinen.connect(this.hush);
    this.channels.effekte.connect(this.master);
    this.channels.bedienung.connect(this.master);
    this.duck = gain();
    this.duck.connect(this.channels.musik);
    this.songBus = gain();
    this.songBus.connect(this.duck);
    this.room = ctx.createConvolver();
    this.room.buffer = makeRoom(ctx, 1.1, Math.random);
    this.room.connect(this.duck);
    this.effectRoom = ctx.createConvolver();
    this.effectRoom.buffer = this.room.buffer;
    this.effectRoom.connect(this.channels.effekte);
    this.synth.warmUp();
    this.timer = window.setInterval(() => this.pump(), PUMP_MS);
  }

  private readonly effectRoom: ConvolverNode;

  /** Ausgang, an den die Maschinenstimmen kommen */
  get machineBus(): AudioNode {
    return this.channels.maschinen;
  }

  setVolumes(v: Volumes, muted: boolean): void {
    const key = `${JSON.stringify(v)}${muted}`;
    if (key === this.volumeKey) return;
    this.volumeKey = key;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(muted ? 0 : volumeGain(v.gesamt) * MASTER_LEVEL, now, 0.03);
    for (const channel of Object.keys(this.channels) as Channel[]) this.channels[channel].gain.setTargetAtTime(volumeGain(v[channel]) * CHANNEL_LEVEL[channel], now, 0.03);
  }

  /** Einmaliges Geräusch. target: Stimme der Maschine, sonst der Kanal des Geräuschs. */
  play(id: SoundId, target?: AudioNode, delay = 0): boolean {
    const def = SOUNDS[id];
    const now = this.ctx.currentTime + delay;
    if (now - (this.lastPlayed.get(id) ?? -100) < (def.gap ?? 0.02)) return false;
    this.lastPlayed.set(id, now);
    const node = def.channel === 'maschinen' && target ? target : this.channels[def.channel];
    this.synth.play(def, now + 0.005, node);
    if (def.room && def.channel !== 'bedienung') this.synth.play({ ...def, vary: 0 }, now + 0.005, this.roomSend(def.room));
    return true;
  }

  private readonly sends = new Map<number, GainNode>();

  private roomSend(amount: number): GainNode {
    let send = this.sends.get(amount);
    if (!send) {
      send = this.ctx.createGain();
      send.gain.value = amount * 0.35;
      send.connect(this.effectRoom);
      this.sends.set(amount, send);
    }
    return send;
  }

  // ------------------------------------------------------------ Musik

  get playing(): SongId | null {
    return this.songId;
  }

  setSong(id: SongId | null): void {
    if (id === this.songId) return;
    this.song?.fadeOut(1.4);
    this.songId = id;
    this.song = id ? new SongPlayer(this.synth, SONGS[id], this.songBus, this.room, 1.2, this.ctx.currentTime + (this.song ? 0.5 : 0.1)) : null;
  }

  playJingle(id: 'erfolg' | 'crash', delay = 0): void {
    const song = SONGS[id];
    const now = this.ctx.currentTime;
    this.jingle?.fadeOut(0.2);
    this.jingle = new SongPlayer(this.synth, song, this.duck, this.room, 0, now + 0.05 + delay);
    const length = (song.bars * 4 * 60) / song.bpm;
    this.jingleUntil = now + delay + length;
    // solange der Jingle läuft, tritt die Musik zurück
    const g = this.songBus.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.15, now + delay, 0.08);
    g.setTargetAtTime(1, this.jingleUntil - 0.3, 0.6);
  }

  /** Musik zurücknehmen: 1 = normal, kleiner = leiser */
  setDuck(value: number): void {
    if (Math.abs(value - this.duckNow) < 0.01) return;
    const slower = value > this.duckNow;
    this.duckNow = value;
    this.duck.gain.setTargetAtTime(value, this.ctx.currentTime, slower ? 0.9 : 0.25);
  }

  /** Nach dem Knall ist es kurz still. */
  silence(after: number, seconds: number): void {
    const now = this.ctx.currentTime;
    if (now < this.hushUntil) return;
    this.hushUntil = now + after + seconds;
    const g = this.hush.gain;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(0.0001, now + after, 0.04);
    g.setTargetAtTime(1, now + after + seconds, 0.35);
  }

  private pump(): void {
    if (this.ctx.state !== 'running') return;
    this.song?.pump();
    this.jingle?.pump();
    if (this.jingle && this.ctx.currentTime > this.jingleUntil + 2) {
      this.jingle.fadeOut(0.1);
      this.jingle = null;
    }
  }

  destroy(): void {
    window.clearInterval(this.timer);
    void this.ctx.close();
  }
}
