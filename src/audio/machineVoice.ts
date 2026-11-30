import type { CutSoundId, MachineSound } from '../data/soundProfiles';
import { cutLayers, layerValues, type LayerValues } from './machineModel';
import type { SoundInputs } from './soundInputs';
import type { LoopLayer } from './soundTypes';
import type { Synth } from './synth';

/** Dauergeräusche einer Maschine: jede Maschine hat eine eigene Stimme, die mit den Klangwerten mitgeht. */

/** Leiser als das wird eine Schicht nach kurzer Zeit abgebaut */
const QUIET = 0.0006;
const KEEP_SECONDS = 3;
/** Nachführen mit dieser Zeitkonstante (s), damit nichts knackt */
const SMOOTH = 0.035;
/** Abgleich gegenüber den einmaligen Geräuschen und der Musik: Der Schnitt soll deutlich über dem Leerlauf liegen. */
const MACHINE_LEVEL = 1.8;
const CUT_LEVEL = 4.2;

class LoopVoice {
  private readonly out: GainNode;
  private readonly pitch: AudioParam;
  private readonly source: OscillatorNode | AudioBufferSourceNode;
  private readonly filter: BiquadFilterNode | null = null;
  private readonly swing: GainNode | null = null;
  private readonly lfo: OscillatorNode | null = null;
  private readonly depth: GainNode | null = null;
  private last: LayerValues;

  constructor(synth: Synth, layer: LoopLayer, first: LayerValues, target: AudioNode) {
    const { ctx } = synth;
    const { node, pitch } = synth.source(layer.source, first.freq, true);
    this.source = node;
    this.pitch = pitch;
    this.last = { ...first };
    let last: AudioNode = node;
    if (layer.filter) {
      this.filter = ctx.createBiquadFilter();
      this.filter.type = layer.filter.type;
      this.filter.frequency.value = first.filter;
      this.filter.Q.value = first.q;
      last.connect(this.filter);
      last = this.filter;
    }
    if (layer.tremolo) {
      this.swing = ctx.createGain();
      this.swing.gain.value = 1 - first.depth / 2;
      this.lfo = ctx.createOscillator();
      this.lfo.frequency.value = first.rate;
      this.depth = ctx.createGain();
      this.depth.gain.value = first.depth / 2;
      this.lfo.connect(this.depth);
      this.depth.connect(this.swing.gain);
      this.lfo.start();
      last.connect(this.swing);
      last = this.swing;
    }
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(first.gain, ctx.currentTime, SMOOTH);
    last.connect(this.out);
    this.out.connect(target);
    if (node instanceof AudioBufferSourceNode) node.start(0, Math.random() * 2);
    else node.start();
  }

  set(v: LayerValues, now: number): void {
    const l = this.last;
    const move = (param: AudioParam | undefined, key: keyof LayerValues, value: number) => {
      if (!param || Math.abs(v[key] - l[key]) <= Math.max(1e-5, Math.abs(l[key]) * 0.004)) return;
      l[key] = v[key];
      param.setTargetAtTime(value, now, SMOOTH);
    };
    move(this.out.gain, 'gain', v.gain);
    move(this.pitch, 'freq', v.freq);
    move(this.filter?.frequency, 'filter', v.filter);
    move(this.filter?.Q, 'q', v.q);
    move(this.lfo?.frequency, 'rate', v.rate);
    if (this.swing && this.depth && Math.abs(v.depth - l.depth) > 0.01) {
      l.depth = v.depth;
      this.swing.gain.setTargetAtTime(1 - v.depth / 2, now, SMOOTH);
      this.depth.gain.setTargetAtTime(v.depth / 2, now, SMOOTH);
    }
  }

  stop(now: number): void {
    this.out.gain.setTargetAtTime(0, now, SMOOTH);
    this.source.stop(now + 0.4);
    this.lfo?.stop(now + 0.4);
    this.source.onended = () => this.out.disconnect();
  }
}

export interface VoicePlace {
  /** Lautstärke nach Entfernung 0 … 1 */
  gain: number;
  /** links −1 … 1 rechts */
  pan: number;
  /** Dämpfung: höchste hörbare Frequenz in Hz */
  cutoff: number;
}

export class MachineVoice {
  /** hier hinein gehen auch die einmaligen Geräusche dieser Maschine */
  readonly input: GainNode;
  private readonly near: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly panner: StereoPannerNode;
  private readonly voices = new Map<string, { voice: LoopVoice; quietSince: number | null }>();
  /** wie stark jede Zerspanungsart gerade klingt */
  private readonly levels = new Map<CutSoundId, number>();

  constructor(
    private readonly synth: Synth,
    private readonly sound: MachineSound,
    target: AudioNode,
  ) {
    const { ctx } = synth;
    this.input = ctx.createGain();
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 12000;
    this.near = ctx.createGain();
    this.near.gain.value = 0;
    this.panner = ctx.createStereoPanner();
    this.input.connect(this.filter).connect(this.near).connect(this.panner).connect(target);
  }

  /** Zahl der laufenden Schichten (zum Prüfen) */
  get active(): number {
    return this.voices.size;
  }

  update(inputs: SoundInputs, cut: CutSoundId, place: VoicePlace, dt: number): void {
    const now = this.synth.ctx.currentTime;
    this.near.gain.setTargetAtTime(place.gain, now, 0.12);
    this.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, place.pan)), now, 0.12);
    this.filter.frequency.setTargetAtTime(place.cutoff, now, 0.12);
    for (const layer of this.sound.layers) this.apply(`m:${layer.id}`, layer, inputs, MACHINE_LEVEL, now);
    if (!this.levels.has(cut)) this.levels.set(cut, 0);
    for (const [id, level] of this.levels) {
      const goal = id === cut ? inputs.cutting : 0;
      const next = id === cut ? goal : level * Math.exp(-dt / 0.06);
      for (const layer of cutLayers(id)) this.apply(`${id}:${layer.id}`, layer, inputs, next * CUT_LEVEL, now);
      if (id !== cut && next < 0.001) this.levels.delete(id);
      else this.levels.set(id, next);
    }
  }

  private apply(key: string, layer: LoopLayer, inputs: SoundInputs, level: number, now: number): void {
    const values = layerValues(layer, inputs, level);
    const held = this.voices.get(key);
    if (values.gain < QUIET) {
      if (!held) return;
      held.quietSince ??= now;
      if (now - held.quietSince > KEEP_SECONDS) {
        held.voice.stop(now);
        this.voices.delete(key);
        return;
      }
      held.voice.set({ ...values, gain: 0 }, now);
      return;
    }
    if (!held) {
      this.voices.set(key, { voice: new LoopVoice(this.synth, layer, values, this.input), quietSince: null });
      return;
    }
    held.quietSince = null;
    held.voice.set(values, now);
  }

  destroy(): void {
    const now = this.synth.ctx.currentTime;
    for (const { voice } of this.voices.values()) voice.stop(now);
    this.voices.clear();
    this.near.gain.setTargetAtTime(0, now, 0.05);
    window.setTimeout(() => this.panner.disconnect(), 600);
  }
}
