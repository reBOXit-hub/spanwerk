import type { SoundDef, SoundLayer } from '../audio/soundTypes';
import type { CrashKind } from '../cnc/programRun';

/**
 * Alle einmaligen Geräusche (Konzept Abschnitt 17). Ein neues Geräusch ist ein neuer Eintrag hier;
 * wann es erklingt, steht unten (ACTION_SOUNDS, CRASH_SOUNDS) oder in audio/watchers.ts.
 */

// ------------------------------------------------------------------ Bausteine

/** Schlag: dumpfer Körper */
const thud = (freq: number, gain: number, at = 0, release = 0.12): SoundLayer => ({ source: 'sine', freq, to: freq * 0.55, gain, at, attack: 0.002, release });
/** kurzer Knack */
const tick = (cut: number, gain: number, at = 0, release = 0.03): SoundLayer => ({ source: 'weiss', gain, at, attack: 0.001, release, filter: { type: 'bandpass', freq: cut, q: 1.4 } });
/** klingendes Metall */
const ring = (freq: number, gain: number, at = 0, release = 0.4): SoundLayer => ({ source: 'triangle', freq, gain, at, attack: 0.001, release });
/** Rauschen, das sich öffnet oder schließt */
const hiss = (from: number, to: number, gain: number, hold: number, at = 0, release = 0.15): SoundLayer => ({ source: 'weiss', gain, at, attack: 0.02, hold, release, filter: { type: 'bandpass', freq: from, to, q: 0.8 } });
const beep = (freq: number, gain: number, at = 0, hold = 0.08): SoundLayer => ({ source: 'sine', freq, gain, at, attack: 0.004, hold, release: 0.05 });

const LIST = {
  // ---------------------------------------------------------------- Maschine
  'spindel-ein': { channel: 'maschinen', layers: [tick(1400, 0.25), thud(110, 0.25, 0.01, 0.09)], gap: 0.3 },
  revolver: {
    // Klack (entriegeln), Klack (rasten ein)
    channel: 'maschinen', gap: 0.5, room: 0.2, vary: 0.02,
    layers: [tick(1100, 0.4, 0, 0.04), thud(170, 0.4, 0, 0.09), { source: 'sawtooth', freq: 70, to: 96, gain: 0.07, at: 0.06, attack: 0.03, hold: 0.2, release: 0.06, filter: { type: 'lowpass', freq: 520 } }, tick(900, 0.5, 0.36, 0.05), thud(130, 0.6, 0.36, 0.14), ring(640, 0.05, 0.37, 0.2)],
  },
  'futter-spannen': {
    channel: 'maschinen', gap: 0.2, room: 0.15,
    layers: [hiss(900, 2600, 0.22, 0.28), { source: 'sine', freq: 62, gain: 0.18, attack: 0.05, hold: 0.25, release: 0.1 }, thud(120, 0.55, 0.42, 0.13), tick(700, 0.35, 0.42, 0.05), hiss(3400, 1600, 0.1, 0.05, 0.46, 0.25)],
  },
  'futter-loesen': { channel: 'maschinen', gap: 0.2, room: 0.15, layers: [tick(800, 0.25), thud(140, 0.35, 0, 0.1), hiss(3200, 900, 0.22, 0.18, 0.03, 0.3)] },
  'tuer-auf': { channel: 'maschinen', room: 0.2, layers: [tick(1200, 0.3), { source: 'rosa', gain: 0.3, at: 0.04, attack: 0.08, hold: 0.28, release: 0.12, filter: { type: 'bandpass', freq: 380, to: 620, q: 1.1 } }, thud(95, 0.45, 0.46, 0.16)] },
  'tuer-zu': { channel: 'maschinen', room: 0.2, layers: [{ source: 'rosa', gain: 0.3, attack: 0.08, hold: 0.24, release: 0.06, filter: { type: 'bandpass', freq: 620, to: 380, q: 1.1 } }, thud(82, 0.75, 0.36, 0.2), tick(900, 0.4, 0.36, 0.05), tick(1700, 0.2, 0.44, 0.03)] },
  'taster-klappt': { channel: 'maschinen', volume: 1.6, gap: 0.3, layers: [{ source: 'triangle', freq: 240, to: 420, gain: 0.1, attack: 0.03, hold: 0.22, release: 0.05 }, tick(1500, 0.25, 0.28)] },
  'taster-schaltet': { channel: 'maschinen', volume: 1.5, layers: [tick(2600, 0.25), beep(1760, 0.14, 0.02, 0.12)] },
  'taster-beruehrt': { channel: 'maschinen', volume: 1.5, gap: 0.5, layers: [beep(520, 0.16, 0, 0.1), beep(390, 0.16, 0.14, 0.14)] },
  ankratzen: { channel: 'maschinen', gap: 0.25, vary: 0.08, layers: [{ source: 'weiss', gain: 0.22, attack: 0.004, hold: 0.05, release: 0.12, filter: { type: 'highpass', freq: 3200 } }, ring(2100, 0.03, 0, 0.15)] },
  'nc-start': { channel: 'maschinen', gap: 0.15, layers: [tick(1500, 0.3), thud(150, 0.25, 0.005, 0.08), hiss(1500, 2400, 0.06, 0.08, 0.05)] },
  'nc-stopp': { channel: 'maschinen', gap: 0.15, layers: [tick(900, 0.35), thud(110, 0.35, 0, 0.1)] },
  halt: { channel: 'maschinen', volume: 1.6, gap: 0.2, layers: [beep(880, 0.1, 0, 0.06)] },
  'programm-fertig': { channel: 'maschinen', volume: 1.5, gap: 0.5, room: 0.15, layers: [beep(660, 0.16, 0, 0.12), beep(880, 0.16, 0.2, 0.22)] },
  'teil-faellt': { channel: 'maschinen', volume: 1.7, room: 0.25, vary: 0.06, layers: [ring(1850, 0.16, 0, 0.35), ring(2790, 0.08, 0, 0.25), tick(2200, 0.35), { source: 'knister', gain: 0.4, at: 0.02, attack: 0.002, release: 0.35, freq: 1.4, filter: { type: 'highpass', freq: 1400 } }, ring(1640, 0.06, 0.17, 0.2)] },
  // Stangenlader: Druckluft schiebt, Stange schlägt am Anschlag an
  nachschieben: { channel: 'maschinen', volume: 1.4, gap: 0.5, room: 0.2, layers: [hiss(1400, 2600, 0.14, 0.25), { source: 'sawtooth', freq: 58, to: 74, gain: 0.08, at: 0.05, attack: 0.04, hold: 0.35, release: 0.08, filter: { type: 'lowpass', freq: 420 } }, thud(160, 0.45, 0.45, 0.12), tick(1200, 0.3, 0.45, 0.04), ring(1900, 0.05, 0.46, 0.2)] },
  // Spänewanne in den Container kippen: rauschendes Metall
  'spaene-kippen': { channel: 'effekte', volume: 1.6, gap: 1, room: 0.3, layers: [{ source: 'knister', gain: 0.6, attack: 0.05, hold: 0.7, release: 0.5, freq: 1.2, filter: { type: 'highpass', freq: 900 } }, hiss(2600, 1200, 0.18, 0.8, 0.05, 0.4), thud(110, 0.4, 0, 0.2), ring(2300, 0.05, 0.3, 0.3)] },
  'not-aus': { channel: 'maschinen', volume: 0.8, room: 0.25, layers: [tick(700, 0.7, 0, 0.06), thud(90, 0.8, 0, 0.2), hiss(2600, 500, 0.35, 0.1, 0.06, 0.6)] },
  alarm: { channel: 'maschinen', volume: 2, gap: 1.5, layers: [0, 0.3, 0.6].map((at): SoundLayer => ({ source: 'square', freq: 980, gain: 0.07, at, attack: 0.004, hold: 0.16, release: 0.03, filter: { type: 'lowpass', freq: 3200 } })) },
  crash: {
    channel: 'effekte', volume: 0.55, gap: 1, room: 0.5,
    layers: [thud(95, 1, 0, 0.5), thud(48, 0.9, 0.01, 0.8), { source: 'weiss', gain: 0.9, attack: 0.001, hold: 0.03, release: 0.28, filter: { type: 'lowpass', freq: 5200, to: 500 } }, ring(410, 0.28, 0, 1.1), ring(673, 0.2, 0.004, 0.9), ring(1187, 0.14, 0.008, 0.7), ring(1931, 0.1, 0.01, 0.5), { source: 'knister', gain: 0.5, at: 0.08, attack: 0.002, release: 0.7, freq: 1.1, filter: { type: 'highpass', freq: 900 } }, ring(1500, 0.07, 0.42, 0.25), ring(1760, 0.05, 0.58, 0.2)],
  },
  'platte-bricht': { channel: 'effekte', gap: 1, room: 0.35, layers: [tick(3800, 0.9, 0, 0.05), ring(3150, 0.22, 0, 0.35), ring(4420, 0.12, 0, 0.25), thud(140, 0.5, 0, 0.16), { source: 'sawtooth', freq: 260, to: 70, gain: 0.16, at: 0.03, attack: 0.01, release: 0.35, filter: { type: 'lowpass', freq: 900 } }, ring(2500, 0.06, 0.3, 0.15)] },
  'spindel-steht': { channel: 'effekte', gap: 1, room: 0.3, layers: [{ source: 'sawtooth', freq: 130, to: 28, gain: 0.4, attack: 0.02, hold: 0.1, release: 0.7, filter: { type: 'lowpass', freq: 700, to: 180 } }, { source: 'weiss', gain: 0.25, attack: 0.02, hold: 0.1, release: 0.4, filter: { type: 'bandpass', freq: 1800, to: 400, q: 2 } }, thud(70, 0.8, 0.5, 0.35), tick(900, 0.4, 0.5, 0.06)] },
  stoerung: { channel: 'maschinen', volume: 1.6, gap: 2, room: 0.3, layers: [{ source: 'sawtooth', freq: 110, to: 40, gain: 0.2, attack: 0.02, release: 0.9, filter: { type: 'lowpass', freq: 600 } }, { source: 'knister', gain: 0.5, attack: 0.01, hold: 0.2, release: 0.5, freq: 0.6 }, beep(700, 0.1, 0.9, 0.2), beep(700, 0.1, 1.25, 0.2)] },
  zeitreise: { channel: 'effekte', gap: 0.5, room: 0.5, layers: [{ source: 'sine', freq: 180, to: 1500, gain: 0.2, attack: 0.3, hold: 0.3, release: 0.5, vibrato: { rate: 9, depth: 60 } }, { source: 'triangle', freq: 360, to: 3000, gain: 0.07, attack: 0.5, hold: 0.1, release: 0.5 }, hiss(400, 5200, 0.12, 0.6)] },
  absaegen: { channel: 'maschinen', volume: 3.5, gap: 1, room: 0.2, layers: [{ source: 'rosa', gain: 0.4, attack: 0.1, hold: 1, release: 0.2, filter: { type: 'bandpass', freq: 1500, q: 1.2 }, tremolo: { rate: 6, depth: 0.8 } }, ring(1400, 0.07, 1.25, 0.3)] },

  // ---------------------------------------------------------------- Werkstatt
  saege: { channel: 'effekte', volume: 1.4, gap: 1, room: 0.3, layers: [{ source: 'sawtooth', freq: 92, gain: 0.14, attack: 0.25, hold: 1.5, release: 0.4, filter: { type: 'lowpass', freq: 800 } }, { source: 'weiss', gain: 0.28, at: 0.25, attack: 0.15, hold: 1.2, release: 0.2, filter: { type: 'bandpass', freq: 2300, to: 1900, q: 1.6 }, tremolo: { rate: 11, depth: 0.5 } }, ring(1250, 0.1, 1.75, 0.4), thud(160, 0.3, 1.78)] },
  kaffee: {
    // Taste, leises Pumpensummen, Kaffee läuft in die Tasse, zwei Tropfen, Tasse wird abgestellt
    channel: 'effekte', gap: 1, room: 0.12,
    layers: [
      tick(1800, 0.18),
      { source: 'triangle', freq: 100, gain: 0.035, at: 0.05, attack: 0.15, hold: 1.2, release: 0.25, filter: { type: 'lowpass', freq: 400 }, tremolo: { rate: 50, depth: 0.3 } },
      { source: 'rosa', gain: 0.12, at: 0.3, attack: 0.15, hold: 1, release: 0.35, filter: { type: 'bandpass', freq: 650, to: 900, q: 2 }, tremolo: { rate: 7, depth: 0.35 } },
      { source: 'blasen', gain: 0.07, at: 0.35, attack: 0.2, hold: 0.9, release: 0.3, freq: 0.6, filter: { type: 'lowpass', freq: 1200 } },
      { source: 'sine', freq: 950, to: 1500, gain: 0.07, at: 1.85, attack: 0.002, release: 0.07 },
      { source: 'sine', freq: 1050, to: 1650, gain: 0.05, at: 2.15, attack: 0.002, release: 0.06 },
      ring(2350, 0.05, 2.45, 0.25), tick(1500, 0.18, 2.45),
    ],
  },
  schnurren: { channel: 'effekte', gap: 1.5, layers: [{ source: 'sawtooth', freq: 26, gain: 0.4, attack: 0.2, hold: 1.7, release: 0.5, filter: { type: 'bandpass', freq: 210, q: 0.8 }, tremolo: { rate: 1.6, depth: 0.5 } }, { source: 'rosa', gain: 0.1, attack: 0.2, hold: 1.7, release: 0.5, filter: { type: 'bandpass', freq: 500, q: 0.8 }, tremolo: { rate: 24, depth: 0.8 } }] },
  miau: { channel: 'effekte', volume: 2.5, gap: 2, vary: 0.1, room: 0.2, layers: [{ source: 'sawtooth', freq: 520, to: 690, gain: 0.1, attack: 0.07, hold: 0.12, release: 0.22, filter: { type: 'bandpass', freq: 1100, to: 1900, q: 2 }, vibrato: { rate: 6, depth: 35 } }] },
  schritt: { channel: 'effekte', volume: 1.3, gap: 0.16, vary: 0.18, layers: [{ source: 'rosa', gain: 0.1, attack: 0.002, release: 0.06, filter: { type: 'lowpass', freq: 620 } }, thud(105, 0.07, 0, 0.05)] },
  sprechen: { channel: 'effekte', volume: 3.5, gap: 0.3, vary: 0.12, layers: [{ source: 'sawtooth', freq: 130, to: 110, gain: 0.07, attack: 0.02, hold: 0.05, release: 0.08, filter: { type: 'bandpass', freq: 600, q: 1.5 } }, { source: 'sawtooth', freq: 145, to: 120, gain: 0.07, at: 0.16, attack: 0.02, hold: 0.06, release: 0.1, filter: { type: 'bandpass', freq: 850, q: 1.5 } }] },
  'kss-fuellen': { channel: 'effekte', gap: 1, room: 0.15, layers: [{ source: 'blasen', gain: 0.5, attack: 0.1, hold: 1, release: 0.5, freq: 0.7 }, hiss(900, 1900, 0.16, 1, 0, 0.4)] },
  wartung: { channel: 'effekte', gap: 1, room: 0.2, layers: [0, 0.07, 0.14, 0.21, 0.28, 0.6, 0.67, 0.74, 0.81].map((at) => tick(2400, 0.28, at, 0.02)).concat([ring(880, 0.1, 1.05, 0.3), thud(180, 0.3, 1.05)]) },
  reparatur: { channel: 'effekte', gap: 1, room: 0.25, layers: [0, 0.28, 0.56].flatMap((at) => [ring(760, 0.14, at, 0.25), tick(1700, 0.35, at), thud(150, 0.3, at)]) },
  platte: { channel: 'effekte', volume: 2.5, gap: 0.4, layers: [0, 0.09, 0.18, 0.27].map((at) => tick(2900, 0.18, at, 0.02)).concat([tick(1500, 0.3, 0.4), ring(2300, 0.05, 0.4, 0.15)]) },
  entnehmen: { channel: 'effekte', volume: 1.5, gap: 0.3, vary: 0.05, layers: [ring(1300, 0.09, 0, 0.25), tick(900, 0.25), thud(180, 0.2, 0.02)] },
  messen: { channel: 'effekte', volume: 2.5, gap: 0.1, vary: 0.05, layers: [tick(3200, 0.2), tick(2500, 0.15, 0.06), ring(3400, 0.02, 0.06, 0.1)] },
  lineal: { channel: 'effekte', volume: 2.5, gap: 0.2, layers: [tick(2100, 0.22), ring(1800, 0.04, 0, 0.12)] },
  stempel: { channel: 'effekte', gap: 0.3, room: 0.15, layers: [thud(120, 0.6, 0, 0.12), tick(700, 0.3)] },
  'stempel-schlecht': { channel: 'effekte', gap: 0.3, room: 0.15, layers: [thud(90, 0.6, 0, 0.16), tick(600, 0.3), { source: 'sawtooth', freq: 150, to: 110, gain: 0.1, at: 0.1, attack: 0.01, hold: 0.1, release: 0.2, filter: { type: 'lowpass', freq: 600 } }] },

  // ---------------------------------------------------------------- Büro
  email: { channel: 'effekte', volume: 1.4, gap: 1, room: 0.1, layers: [ring(1319, 0.13, 0, 0.35), ring(1760, 0.13, 0.12, 0.6)] },
  telefon: { channel: 'effekte', volume: 2.2, gap: 2, room: 0.2, layers: [0, 0.75].map((at): SoundLayer => ({ source: 'square', freq: 1180, gain: 0.06, at, attack: 0.005, hold: 0.45, release: 0.05, filter: { type: 'bandpass', freq: 1700, q: 0.8 }, tremolo: { rate: 24, depth: 0.95 } })) },
  kasse: { channel: 'effekte', gap: 0.8, room: 0.2, layers: [tick(1600, 0.3), tick(2100, 0.3, 0.08), ring(2093, 0.18, 0.18, 0.7), ring(2637, 0.13, 0.18, 0.6), ring(3136, 0.08, 0.24, 0.5), { source: 'knister', gain: 0.25, at: 0.28, attack: 0.01, release: 0.35, freq: 2.4, filter: { type: 'highpass', freq: 3200 } }] },
  bezahlen: { channel: 'effekte', volume: 2.2, gap: 0.2, layers: [tick(1800, 0.2), ring(1568, 0.06, 0.04, 0.2), ring(1175, 0.06, 0.12, 0.25)] },
  versand: { channel: 'effekte', gap: 0.6, room: 0.15, layers: [{ source: 'weiss', gain: 0.22, attack: 0.02, hold: 0.28, release: 0.05, filter: { type: 'bandpass', freq: 2600, to: 3600, q: 1.6 }, tremolo: { rate: 38, depth: 0.7 } }, tick(1700, 0.3, 0.36), thud(100, 0.5, 0.55, 0.16)] },
  lieferung: { channel: 'effekte', gap: 2, room: 0.25, layers: [{ source: 'sawtooth', freq: 310, gain: 0.07, attack: 0.01, hold: 0.14, release: 0.05, filter: { type: 'lowpass', freq: 1600 } }, { source: 'sawtooth', freq: 392, gain: 0.07, attack: 0.01, hold: 0.14, release: 0.05, filter: { type: 'lowpass', freq: 1600 } }, thud(90, 0.5, 0.5, 0.2), thud(80, 0.4, 0.75, 0.2)] },
  feierabend: { channel: 'effekte', gap: 2, room: 0.4, layers: [ring(784, 0.2, 0, 1.6), ring(1568, 0.06, 0, 1), ring(587, 0.2, 0.55, 1.8), ring(1175, 0.06, 0.55, 1)] },
  papier: { channel: 'effekte', volume: 1.8, gap: 0.2, vary: 0.1, layers: [{ source: 'weiss', gain: 0.12, attack: 0.03, hold: 0.04, release: 0.1, filter: { type: 'bandpass', freq: 3600, to: 2400, q: 0.7 }, tremolo: { rate: 31, depth: 0.5 } }] },
  gespeichert: { channel: 'bedienung', gap: 0.5, layers: [beep(784, 0.06, 0, 0.04), beep(1047, 0.06, 0.08, 0.06)] },

  // ---------------------------------------------------------------- Bedienung
  softkey: { channel: 'bedienung', gap: 0.03, vary: 0.03, layers: [tick(2300, 0.26, 0, 0.018), beep(1250, 0.035, 0, 0.015)] },
  taste: { channel: 'bedienung', gap: 0.03, vary: 0.04, layers: [tick(1300, 0.34, 0, 0.025), thud(210, 0.16, 0, 0.04), tick(1900, 0.1, 0.06, 0.015)] },
  maus: { channel: 'bedienung', volume: 1.2, gap: 0.03, vary: 0.04, layers: [tick(3200, 0.2, 0, 0.012), tick(2700, 0.12, 0.05, 0.012)] },
  menue: { channel: 'bedienung', gap: 0.03, layers: [ring(740, 0.07, 0, 0.09), tick(1700, 0.12, 0, 0.02)] },
  klick: { channel: 'bedienung', volume: 1.4, gap: 0.03, vary: 0.04, layers: [tick(1900, 0.22, 0, 0.02)] },
  rasten: { channel: 'bedienung', volume: 1.4, gap: 0.028, vary: 0.05, layers: [tick(2500, 0.15, 0, 0.012)] },
  regler: { channel: 'bedienung', volume: 1.6, gap: 0.05, vary: 0.04, layers: [tick(1500, 0.22, 0, 0.02)] },
  fehler: { channel: 'bedienung', volume: 0.8, gap: 0.35, layers: [{ source: 'square', freq: 233, gain: 0.05, attack: 0.004, hold: 0.07, release: 0.04, filter: { type: 'lowpass', freq: 1300 } }, { source: 'square', freq: 185, gain: 0.05, at: 0.12, attack: 0.004, hold: 0.1, release: 0.05, filter: { type: 'lowpass', freq: 1300 } }] },
  gut: { channel: 'bedienung', gap: 0.4, layers: [ring(1047, 0.08, 0, 0.2), ring(1319, 0.08, 0.08, 0.3)] },
  radio: { channel: 'bedienung', gap: 0.1, layers: [tick(1400, 0.3), { source: 'weiss', gain: 0.1, at: 0.03, attack: 0.01, hold: 0.16, release: 0.08, filter: { type: 'bandpass', freq: 800, to: 3200, q: 1.6 }, tremolo: { rate: 17, depth: 0.6 } }, beep(1500, 0.02, 0.06, 0.08)] },
} satisfies Record<string, SoundDef>;

export type SoundId = keyof typeof LIST;

export const SOUNDS: Readonly<Record<SoundId, SoundDef>> = LIST;
export const SOUND_IDS = Object.keys(LIST) as SoundId[];

/** Handlungen des Spielers (Game.track) → Geräusch. „schritte“ und „handrad“ kommen sehr oft. */
export const ACTION_SOUNDS: Readonly<Record<string, SoundId>> = {
  schritte: 'schritt',
  handrad: 'rasten',
  kaffee: 'kaffee',
  gesaegt: 'saege',
  kss: 'kss-fuellen',
  wartung: 'wartung',
  reparatur: 'reparatur',
  'platte-gewechselt': 'platte',
  'platte-gekauft': 'bezahlen',
  'material-gekauft': 'bezahlen',
  'werkzeug-gekauft': 'bezahlen',
  'maschine-gekauft': 'bezahlen',
  'lader-gekauft': 'bezahlen',
  'faenger-gekauft': 'bezahlen',
  'immobilie-gekauft': 'bezahlen',
  nachgeschoben: 'nachschieben',
  'spaene-geleert': 'spaene-kippen',
  verschickt: 'versand',
  reserviert: 'papier',
  protokoll: 'papier',
  klemmbrett: 'papier',
  gespeichert: 'gespeichert',
  feierabend: 'feierabend',
  gemessen: 'messen',
  entnommen: 'entnehmen',
  'entschieden-spannung1': 'stempel',
  'entschieden-fertig': 'stempel',
  'entschieden-ausschuss': 'stempel-schlecht',
  absaegen: 'absaegen',
  'taster-hand': 'taster-beruehrt',
  'lineal-X': 'lineal',
  'lineal-Z': 'lineal',
  zeitreise: 'zeitreise',
  radio: 'radio',
  katze: 'schnurren',
  heinz: 'sprechen',
};

/** Crash → Geräusch; jede Art muss hier stehen */
export const CRASH_SOUNDS: Readonly<Record<CrashKind, SoundId>> = {
  eilgang: 'crash',
  futter: 'crash',
  halter: 'crash',
  tiefe: 'crash',
  bruch: 'platte-bricht',
  spaene: 'platte-bricht',
  stillstand: 'platte-bricht',
  drehrichtung: 'platte-bricht',
  vorschub: 'platte-bricht',
  spindel: 'spindel-steht',
};
