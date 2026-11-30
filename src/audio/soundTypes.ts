import type { Curve } from './curve';

/** Bausteine, aus denen alle Geräusche und Instrumente bestehen (reine Daten, gespielt wird in synth.ts). */

export type Wave = 'sine' | 'triangle' | 'square' | 'sawtooth' | 'puls25' | 'puls12';
/** weiß, rosa, braun = Rauschen; knister = kurze Knackser; blasen = blubbernd */
export type NoiseKind = 'weiss' | 'rosa' | 'braun' | 'knister' | 'blasen';
export type SourceKind = Wave | NoiseKind;

export const NOISE_KINDS: readonly NoiseKind[] = ['weiss', 'rosa', 'braun', 'knister', 'blasen'];
export const isNoise = (source: SourceKind): source is NoiseKind => (NOISE_KINDS as readonly string[]).includes(source);

/** Lautstärkeregler in den Optionen */
export type Channel = 'musik' | 'maschinen' | 'effekte' | 'bedienung';

export type FilterType = 'lowpass' | 'highpass' | 'bandpass';

/** Eine Schicht eines einmaligen Geräuschs oder eines Instruments */
export interface SoundLayer {
  source: SourceKind;
  gain: number;
  /** Ton: Hz (Vorgabe 440). Rauschen: Abspieltempo (Vorgabe 1). Bei Instrumenten: Vielfaches der Note */
  freq?: number;
  /** gleitet während der Dauer dorthin */
  to?: number;
  /** Beginn nach dem Auslösen in s */
  at?: number;
  attack?: number;
  /** volle Lautstärke in s */
  hold?: number;
  /** Ausklingen in s */
  release: number;
  filter?: { type: FilterType; freq: number; to?: number; q?: number };
  /** Lautstärke schwankt: Schwingungen je s, Tiefe 0 … 1 */
  tremolo?: { rate: number; depth: number };
  /** Tonhöhe schwankt: Schwingungen je s, Tiefe in Cent */
  vibrato?: { rate: number; depth: number };
  /** Verstimmung in Cent */
  detune?: number;
}

export interface SoundDef {
  channel: Channel;
  /** Lautstärke des ganzen Geräuschs, Vorgabe 1 */
  volume?: number;
  layers: readonly SoundLayer[];
  /** zufällige Tonhöhenabweichung, damit es nicht immer gleich klingt (0,05 = ±5 %) */
  vary?: number;
  /** frühestens nach so vielen s noch einmal */
  gap?: number;
  /** Anteil, der in den Hall geht 0 … 1 */
  room?: number;
}

/** Eine Schicht eines Dauergeräuschs, gesteuert über Kennlinien */
export interface LoopLayer {
  id: string;
  source: SourceKind;
  gain: Curve;
  /** Ton: Hz. Rauschen: Abspieltempo */
  freq?: Curve;
  filter?: { type: FilterType; freq: Curve; q?: Curve };
  tremolo?: { rate: Curve; depth: Curve };
}
