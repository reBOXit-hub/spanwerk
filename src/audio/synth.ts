import { INSTRUMENTS } from '../data/instruments';
import type { NoteEvent, SongData } from './score';
import { makeNoise } from './noise';
import { isNoise, NOISE_KINDS, type NoiseKind, type SoundDef, type SoundLayer, type SourceKind, type Wave } from './soundTypes';

/**
 * Klangerzeugung mit der Web-Audio-API. Arbeitet auf jedem BaseAudioContext, also auch auf einem
 * OfflineAudioContext (so lassen sich Lautstärke und Tonhöhe im Browser nachmessen).
 */

const NOISE_SECONDS = 3;
/** Leiser als das gilt als aus (für exponentielles Ausklingen) */
const SILENT = 0.0001;

export class Synth {
  private readonly noise = new Map<NoiseKind, AudioBuffer>();
  private readonly waves = new Map<Wave, PeriodicWave>();

  constructor(
    readonly ctx: BaseAudioContext,
    private readonly random: () => number = Math.random,
  ) {}

  /** Rauschen vorab erzeugen, damit das erste Geräusch nicht hakt */
  warmUp(): void {
    for (const kind of NOISE_KINDS) this.noiseBuffer(kind);
  }

  private noiseBuffer(kind: NoiseKind): AudioBuffer {
    let buffer = this.noise.get(kind);
    if (!buffer) {
      const rate = this.ctx.sampleRate;
      buffer = this.ctx.createBuffer(1, rate * NOISE_SECONDS, rate);
      buffer.copyToChannel(makeNoise(kind, buffer.length, rate, this.random), 0);
      this.noise.set(kind, buffer);
    }
    return buffer;
  }

  /** Rechteck mit schmalem Puls (Chiptune) */
  private pulse(wave: 'puls25' | 'puls12'): PeriodicWave {
    let shape = this.waves.get(wave);
    if (!shape) {
      const duty = wave === 'puls25' ? 0.25 : 0.125;
      const n = 32;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      shape = this.ctx.createPeriodicWave(real, imag);
      this.waves.set(wave, shape);
    }
    return shape;
  }

  /** Klangquelle; rate ist bei Tönen die Frequenz, bei Rauschen das Abspieltempo */
  source(kind: SourceKind, rate: number, loop: boolean): { node: OscillatorNode | AudioBufferSourceNode; pitch: AudioParam } {
    if (isNoise(kind)) {
      const node = this.ctx.createBufferSource();
      node.buffer = this.noiseBuffer(kind);
      node.loop = loop;
      node.playbackRate.value = rate;
      return { node, pitch: node.playbackRate };
    }
    const node = this.ctx.createOscillator();
    if (kind === 'puls25' || kind === 'puls12') node.setPeriodicWave(this.pulse(kind));
    else node.type = kind;
    node.frequency.value = rate;
    return { node, pitch: node.frequency };
  }

  /** Eine Schicht spielen. base: Frequenz der Note (Instrumente) oder 1; hold ersetzt die Haltezeit. */
  layer(layer: SoundLayer, time: number, target: AudioNode, options: { base?: number; pitch?: number; gain?: number; hold?: number } = {}): number {
    const { ctx } = this;
    const noise = isNoise(layer.source);
    const scale = (options.pitch ?? 1) * (noise ? 1 : (options.base ?? 1));
    const start = time + (layer.at ?? 0);
    const attack = Math.max(0.001, layer.attack ?? 0.004);
    const hold = options.hold ?? layer.hold ?? 0;
    const end = start + attack + hold + layer.release;
    const peak = layer.gain * (options.gain ?? 1);
    if (peak <= SILENT) return end;

    const { node, pitch } = this.source(layer.source, (layer.freq ?? (noise ? 1 : 440)) * scale, noise);
    if (layer.to !== undefined) {
      pitch.setValueAtTime((layer.freq ?? (noise ? 1 : 440)) * scale, start);
      pitch.exponentialRampToValueAtTime(Math.max(0.01, layer.to * scale), end);
    }
    if (layer.detune && !noise) (node as OscillatorNode).detune.value = layer.detune;

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, 0);
    amp.gain.setValueAtTime(SILENT, start);
    amp.gain.linearRampToValueAtTime(peak, start + attack);
    if (hold > 0) amp.gain.setValueAtTime(peak, start + attack + hold);
    amp.gain.exponentialRampToValueAtTime(SILENT, end);

    let last: AudioNode = node;
    if (layer.filter) {
      const f = ctx.createBiquadFilter();
      f.type = layer.filter.type;
      f.Q.value = layer.filter.q ?? 0.7;
      f.frequency.setValueAtTime(layer.filter.freq, start);
      if (layer.filter.to !== undefined) f.frequency.exponentialRampToValueAtTime(layer.filter.to, end);
      last.connect(f);
      last = f;
    }
    const helpers: OscillatorNode[] = [];
    if (layer.tremolo) {
      const swing = ctx.createGain();
      swing.gain.value = 1 - layer.tremolo.depth / 2;
      helpers.push(this.lfo(layer.tremolo.rate, layer.tremolo.depth / 2, swing.gain, start, end));
      last.connect(swing);
      last = swing;
    }
    if (layer.vibrato && !noise) helpers.push(this.lfo(layer.vibrato.rate, layer.vibrato.depth, (node as OscillatorNode).detune, start, end));
    last.connect(amp);
    amp.connect(target);
    if (noise) (node as AudioBufferSourceNode).start(start, this.random() * (NOISE_SECONDS - 0.5));
    else node.start(start);
    node.stop(end + 0.02);
    node.onended = () => amp.disconnect();
    return end;
  }

  private lfo(rate: number, depth: number, param: AudioParam, start: number, end: number): OscillatorNode {
    const osc = this.ctx.createOscillator();
    osc.frequency.value = rate;
    const amount = this.ctx.createGain();
    amount.gain.value = depth;
    osc.connect(amount);
    amount.connect(param);
    osc.start(start);
    osc.stop(end + 0.02);
    return osc;
  }

  /** Einmaliges Geräusch; liefert das Ende */
  play(def: SoundDef, time: number, target: AudioNode, gain = 1): number {
    const pitch = 1 + (this.random() * 2 - 1) * (def.vary ?? 0);
    let end = time;
    for (const layer of def.layers) end = Math.max(end, this.layer(layer, time, target, { pitch, gain: gain * (def.volume ?? 1) }));
    return end;
  }

  /** Note eines Stücks; time = Zeitpunkt auf der Uhr des AudioContext */
  note(song: SongData, e: NoteEvent, time: number, target: AudioNode): void {
    const track = song.tracks[e.track]!;
    const instrument = INSTRUMENTS[track.instrument];
    if (!instrument) return;
    const gain = track.gain * e.velocity;
    if (instrument.drum) {
      for (const layer of instrument.layers) this.layer(layer, time, target, { gain });
      return;
    }
    const seconds = (e.beats * 60) / song.bpm;
    // Akkorde leiser je Ton, damit sie nicht lauter sind als eine einzelne Note
    const share = gain / Math.sqrt(Math.max(1, e.freqs.length));
    for (const [i, freq] of e.freqs.entries()) {
      for (const layer of instrument.layers) {
        const hold = Math.max(0, seconds * (instrument.length ?? 1) - (layer.attack ?? 0.004));
        // kurz angeschlagene Schichten (Obertöne) klingen von selbst aus
        const short = layer.release < 0.13 && (layer.attack ?? 0.004) <= 0.002 && instrument.layers.length > 1 && layer.source === 'sine';
        this.layer(layer, time + i * 0.006, target, { base: freq, gain: share, hold: short ? 0 : hold });
      }
    }
  }
}

/** Hall: ausklingendes Rauschen als Raumantwort */
export function makeRoom(ctx: BaseAudioContext, seconds: number, random: () => number): AudioBuffer {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    let low = 0;
    for (let i = 0; i < length; i++) {
      // Höhen verklingen schneller als Tiefen
      low += (random() * 2 - 1 - low) * (0.75 - 0.5 * (i / length));
      data[i] = low * (1 - i / length) ** 2.6;
    }
  }
  return buffer;
}
