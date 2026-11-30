import type { SoundLayer } from '../audio/soundTypes';

/**
 * Instrumente für die Musik. Bei Melodie-Instrumenten ist freq ein Vielfaches der gespielten Note,
 * hold kommt von der Notenlänge. Schlagzeug klingt immer gleich.
 */
export interface Instrument {
  layers: readonly SoundLayer[];
  /** Schlagzeug: Tonhöhe fest, Notenlänge egal */
  drum?: boolean;
  /** Anteil der Notenlänge, der klingt (kurz gezupft … gebunden) */
  length?: number;
}

const snareNoise = (gain: number, release: number): SoundLayer => ({ source: 'weiss', gain, attack: 0.001, release, filter: { type: 'bandpass', freq: 2300, q: 0.6 } });

export const INSTRUMENTS: Readonly<Record<string, Instrument>> = {
  // ---------------------------------------------------------------- Melodie
  epiano: {
    length: 0.9,
    layers: [
      { source: 'sine', freq: 1, gain: 0.5, attack: 0.006, release: 0.5, tremolo: { rate: 4.2, depth: 0.18 } },
      { source: 'triangle', freq: 1, gain: 0.2, attack: 0.006, release: 0.35, filter: { type: 'lowpass', freq: 1500 }, detune: 5 },
      { source: 'sine', freq: 4, gain: 0.05, attack: 0.002, release: 0.12 },
    ],
  },
  kalimba: {
    length: 0.5,
    layers: [
      { source: 'sine', freq: 1, gain: 0.6, attack: 0.003, release: 0.55 },
      { source: 'triangle', freq: 2, gain: 0.12, attack: 0.002, release: 0.22 },
      { source: 'sine', freq: 5.4, gain: 0.07, attack: 0.001, release: 0.06 },
    ],
  },
  glocke: {
    length: 0.6,
    layers: [
      { source: 'sine', freq: 1, gain: 0.45, attack: 0.004, release: 1.4 },
      { source: 'sine', freq: 2.76, gain: 0.08, attack: 0.002, release: 0.6 },
      { source: 'sine', freq: 2, gain: 0.1, attack: 0.004, release: 0.9 },
    ],
  },
  flaeche: {
    length: 1,
    layers: [
      { source: 'sawtooth', freq: 1, gain: 0.14, attack: 0.5, release: 0.9, filter: { type: 'lowpass', freq: 620, to: 900 }, detune: -7 },
      { source: 'sawtooth', freq: 1, gain: 0.14, attack: 0.6, release: 0.9, filter: { type: 'lowpass', freq: 700, to: 520 }, detune: 7 },
      { source: 'sine', freq: 0.5, gain: 0.14, attack: 0.4, release: 0.8 },
    ],
  },
  orgel: {
    length: 0.8,
    layers: [
      { source: 'sine', freq: 1, gain: 0.3, attack: 0.012, release: 0.07, vibrato: { rate: 6.2, depth: 9 } },
      { source: 'sine', freq: 2, gain: 0.18, attack: 0.012, release: 0.07, vibrato: { rate: 6.2, depth: 9 } },
      { source: 'sine', freq: 3, gain: 0.09, attack: 0.012, release: 0.06 },
      { source: 'weiss', gain: 0.02, attack: 0.001, release: 0.012, filter: { type: 'bandpass', freq: 2500 } },
    ],
  },
  gitarre: {
    length: 0.85,
    layers: [
      { source: 'sawtooth', freq: 1, gain: 0.26, attack: 0.004, release: 0.28, filter: { type: 'lowpass', freq: 2300, to: 800, q: 1.5 }, vibrato: { rate: 5.4, depth: 14 } },
      { source: 'puls25', freq: 1, gain: 0.12, attack: 0.004, release: 0.2, filter: { type: 'lowpass', freq: 1700, to: 700 }, detune: 6 },
    ],
  },
  bass: {
    length: 0.85,
    layers: [
      { source: 'sine', freq: 1, gain: 0.75, attack: 0.008, release: 0.12 },
      { source: 'triangle', freq: 1, gain: 0.25, attack: 0.005, release: 0.1, filter: { type: 'lowpass', freq: 620 } },
    ],
  },
  kontrabass: {
    length: 0.75,
    layers: [
      { source: 'triangle', freq: 1, gain: 0.7, attack: 0.006, release: 0.16, filter: { type: 'lowpass', freq: 780, to: 300 } },
      { source: 'sine', freq: 1, gain: 0.4, attack: 0.01, release: 0.16 },
      { source: 'weiss', gain: 0.07, attack: 0.001, release: 0.02, filter: { type: 'bandpass', freq: 1500 } },
    ],
  },
  'chip-lead': { length: 0.85, layers: [{ source: 'puls25', freq: 1, gain: 0.3, attack: 0.002, release: 0.05, vibrato: { rate: 6, depth: 10 } }] },
  'chip-echo': { length: 0.6, layers: [{ source: 'puls12', freq: 1, gain: 0.26, attack: 0.002, release: 0.04 }] },
  'chip-arp': { length: 0.7, layers: [{ source: 'square', freq: 1, gain: 0.2, attack: 0.001, release: 0.03 }] },
  'chip-bass': { length: 0.85, layers: [{ source: 'triangle', freq: 1, gain: 0.8, attack: 0.002, release: 0.03 }] },

  // ---------------------------------------------------------------- Schlagzeug
  kick: { drum: true, layers: [{ source: 'sine', freq: 118, to: 44, gain: 0.95, attack: 0.002, release: 0.2 }, { source: 'weiss', gain: 0.1, attack: 0.001, release: 0.012, filter: { type: 'lowpass', freq: 2200 } }] },
  snare: { drum: true, layers: [snareNoise(0.42, 0.13), { source: 'triangle', freq: 190, to: 150, gain: 0.3, attack: 0.001, release: 0.07 }] },
  besen: { drum: true, layers: [{ source: 'weiss', gain: 0.2, attack: 0.012, release: 0.16, filter: { type: 'bandpass', freq: 3400, q: 0.5 } }] },
  rim: { drum: true, layers: [{ source: 'triangle', freq: 820, gain: 0.3, attack: 0.001, release: 0.035 }, { source: 'weiss', gain: 0.14, attack: 0.001, release: 0.02, filter: { type: 'bandpass', freq: 2800 } }] },
  hat: { drum: true, layers: [{ source: 'weiss', gain: 0.2, attack: 0.001, release: 0.035, filter: { type: 'highpass', freq: 7200 } }] },
  'hat-offen': { drum: true, layers: [{ source: 'weiss', gain: 0.17, attack: 0.001, release: 0.2, filter: { type: 'highpass', freq: 6600 } }] },
  ride: { drum: true, layers: [{ source: 'weiss', gain: 0.1, attack: 0.001, release: 0.26, filter: { type: 'bandpass', freq: 7600, q: 1.1 } }, { source: 'triangle', freq: 3900, gain: 0.02, attack: 0.001, release: 0.25 }] },
  'chip-kick': { drum: true, layers: [{ source: 'square', freq: 160, to: 45, gain: 0.5, attack: 0.001, release: 0.09 }] },
  'chip-snare': { drum: true, layers: [{ source: 'weiss', gain: 0.32, attack: 0.001, release: 0.09, filter: { type: 'highpass', freq: 1500 } }] },
  // Amboss: passt in die Werkstatt
  amboss: { drum: true, layers: [{ source: 'triangle', freq: 1420, gain: 0.1, attack: 0.001, release: 0.3 }, { source: 'triangle', freq: 2370, gain: 0.06, attack: 0.001, release: 0.2 }] },
};
