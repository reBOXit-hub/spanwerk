import { linear } from '../audio/curve';
import type { LoopLayer } from '../audio/soundTypes';
import { BAUER_DL180 } from './machines';
import type { ToolKind } from './tools';

/**
 * Klangprofile (Konzept Abschnitt 17): wie Maschinen, Zerspanung und Werkstoffe klingen.
 *
 * Neues einbauen:
 *  - neue Maschine: Eintrag in MACHINE_SOUNDS
 *  - neues Werkzeug oder neuer Zyklus: Eintrag in CUT_SOUNDS, zugeordnet in TOOL_CUTS oder CYCLE_CUTS
 *  - neuer Werkstoff: Eintrag in MATERIAL_SOUNDS
 * Was fehlt, klingt neutral; tests/audio.test.ts meldet es. Zum Anhören: Spiel mit ?klang an der Adresse öffnen.
 */

// ------------------------------------------------------------------ Werkstoffe

export interface MaterialSound {
  /** dumpf 0 … 1 hell */
  bright: number;
  /** glatt 0 … 1 rau */
  rough: number;
  /** neigt zum Kreischen 0 … 1 */
  squeal: number;
  /** bricht kurze Späne 0 … 1 */
  crumble: number;
}

export const NEUTRAL_MATERIAL: MaterialSound = { bright: 0.5, rough: 0.5, squeal: 0.2, crumble: 0.4 };

export const MATERIAL_SOUNDS: Readonly<Record<string, MaterialSound>> = {
  '11SMnPb30': { bright: 0.5, rough: 0.4, squeal: 0.05, crumble: 0.95 },
  S235JR: { bright: 0.42, rough: 0.6, squeal: 0.15, crumble: 0.15 },
  C45: { bright: 0.5, rough: 0.7, squeal: 0.2, crumble: 0.5 },
  '42CrMo4': { bright: 0.55, rough: 0.85, squeal: 0.35, crumble: 0.45 },
  'X5CrNi18-10': { bright: 0.65, rough: 0.8, squeal: 0.9, crumble: 0.1 },
  'EN-AW-2007': { bright: 0.95, rough: 0.2, squeal: 0.1, crumble: 0.8 },
  'EN-AW-6082': { bright: 0.9, rough: 0.2, squeal: 0.2, crumble: 0.3 },
  CuZn39Pb3: { bright: 0.85, rough: 0.35, squeal: 0.1, crumble: 1 },
  'POM-C': { bright: 0.1, rough: 0.1, squeal: 0, crumble: 0.05 },
  Ti6Al4V: { bright: 0.35, rough: 0.9, squeal: 0.6, crumble: 0.35 },
};

// ------------------------------------------------------------------ Zerspanung

/** Art der Zerspanung. Mit M7 (Gewinde, Freistich) und M9 (Fräsen) kommen weitere dazu. */
export type CutSoundId = 'drehen' | 'stechen' | 'bohren';

/** Werkzeugart → Geräusch; ein neues Werkzeug muss hier eingetragen werden */
export const TOOL_CUTS: Readonly<Record<ToolKind, CutSoundId>> = {
  'drehen-aussen': 'drehen',
  abstecher: 'stechen',
  bohrer: 'bohren',
};

/** Zyklen (Art des Arbeitsschritts), die anders klingen als ihr Werkzeug sonst, z. B. später Gewinde */
export const CYCLE_CUTS: Readonly<Partial<Record<string, CutSoundId>>> = {};

/** einmal je Umdrehung etwas lauter, wie bei nicht ganz rundem Rohteil */
const PER_TURN: NonNullable<LoopLayer['tremolo']> = { rate: linear('rpm', 1 / 60), depth: { by: 'rough', points: [[0, 0.08], [1, 0.35]] } };

const TURNING: readonly LoopLayer[] = [
  {
    // das eigentliche Zerspanen: Lautstärke aus Schnitttiefe × Vorschub, Höhe aus vc und Werkstoff
    id: 'span', source: 'weiss',
    gain: { by: 'chipArea', points: [[0, 0.015], [0.05, 0.07], [0.2, 0.15], [0.6, 0.27], [1.5, 0.42], [3, 0.52]] },
    filter: {
      type: 'bandpass',
      freq: { by: 'speed', points: [[0, 450], [60, 850], [150, 1350], [300, 2100], [600, 3200]], times: { by: 'bright', points: [[0, 0.5], [0.5, 1], [1, 1.7]] } },
      q: { by: 'rough', points: [[0, 0.5], [1, 1.1]] },
    },
    tremolo: PER_TURN,
  },
  {
    // tiefes Grollen: je tiefer der Schnitt, desto voller
    id: 'tiefe', source: 'rosa',
    gain: { by: 'depth', points: [[0, 0], [0.3, 0.03], [1, 0.11], [2.5, 0.26], [4, 0.4], [6, 0.5]], times: { by: 'rough', points: [[0, 0.45], [1, 1.1]] } },
    filter: { type: 'lowpass', freq: { by: 'rpm', points: [[0, 180], [1000, 320], [3000, 620]] } },
    tremolo: PER_TURN,
  },
  {
    // Vorschub: grobe Rillen schnurren im Takt der Umdrehung
    id: 'rillen', source: 'sawtooth',
    gain: { by: 'feed', points: [[0, 0], [0.08, 0.004], [0.2, 0.03], [0.4, 0.08], [0.6, 0.1]], times: { by: 'depth', points: [[0, 0.2], [2, 1]] } },
    freq: { by: 'rpm', points: [[0, 30], [3000, 260]] },
    filter: { type: 'lowpass', freq: 520 },
  },
  {
    // Kreischen: Edelstahl und Titan, schlimmer bei hoher vc
    id: 'kreischen', source: 'sawtooth',
    gain: { by: 'squeal', points: [[0, 0], [0.25, 0], [0.6, 0.02], [1, 0.06]] },
    freq: { by: 'speed', points: [[0, 900], [120, 1650], [300, 2500], [600, 3300]] },
    filter: { type: 'bandpass', freq: { by: 'speed', points: [[0, 1400], [300, 2900]] }, q: 5 },
    tremolo: { rate: 23, depth: 0.5 },
  },
  {
    // stumpfe Platte: pfeift
    id: 'verschleiss', source: 'triangle',
    gain: { by: 'wear', points: [[0, 0], [0.55, 0], [0.8, 0.018], [1, 0.06]] },
    freq: { by: 'speed', points: [[0, 1500], [150, 2300], [400, 3400]] },
    tremolo: { rate: linear('rpm', 1 / 30), depth: 0.6 },
  },
  {
    id: 'verschleiss-rau', source: 'weiss',
    gain: { by: 'wear', points: [[0, 0], [0.4, 0], [1, 0.11]] },
    filter: { type: 'highpass', freq: 3600 },
    tremolo: PER_TURN,
  },
  {
    // Rattern: brummendes Wummern
    id: 'rattern', source: 'square',
    gain: { by: 'chatter', points: [[0, 0], [0.12, 0], [0.4, 0.1], [1, 0.26]] },
    freq: { by: 'rpm', points: [[0, 70], [1500, 105], [3000, 150]] },
    filter: { type: 'lowpass', freq: 430, q: 3 },
    tremolo: { rate: { by: 'rpm', points: [[0, 7], [3000, 19]] }, depth: 0.85 },
  },
  {
    // kurze Späne knistern, schneller bei mehr vc und Vorschub
    id: 'knistern', source: 'knister',
    gain: { by: 'crumble', points: [[0, 0], [0.2, 0.03], [1, 0.3]] },
    freq: { by: 'speed', points: [[0, 0.5], [100, 0.9], [300, 1.7], [600, 2.6]], times: { by: 'feed', points: [[0, 0.8], [0.4, 1.2]] } },
    filter: { type: 'highpass', freq: 1500 },
  },
  {
    // lange Späne zischen gleichmäßig
    id: 'zischen', source: 'weiss',
    gain: { by: 'stringy', points: [[0, 0], [0.3, 0.015], [1, 0.07]] },
    filter: { type: 'highpass', freq: { by: 'speed', points: [[0, 4200], [400, 6500]] } },
  },
  {
    // Überlast: Funken prasseln
    id: 'ueberlast', source: 'knister',
    gain: { by: 'load', points: [[0, 0], [1, 0], [1.1, 0.2], [1.5, 0.45]] },
    freq: 3,
    filter: { type: 'highpass', freq: 3800 },
  },
];

const pick = (...ids: string[]) => TURNING.filter((l) => ids.includes(l.id));

const PARTING: readonly LoopLayer[] = [
  {
    id: 'stechen', source: 'weiss',
    gain: { by: 'feed', points: [[0, 0.08], [0.05, 0.16], [0.15, 0.32]] },
    filter: { type: 'bandpass', freq: { by: 'speed', points: [[0, 700], [80, 1500], [250, 2700]], times: { by: 'bright', points: [[0, 0.5], [0.5, 1], [1, 1.5]] } }, q: 1.8 },
    tremolo: PER_TURN,
  },
  {
    // schmale Klinge singt; zur Mitte hin wird der Ton höher und dünner
    id: 'klinge', source: 'triangle',
    gain: { by: 'diameter', points: [[0, 0.012], [30, 0.03], [80, 0.05]], times: { by: 'bright', points: [[0, 0.2], [1, 1.3]] } },
    freq: { by: 'diameter', points: [[0, 2100], [30, 1500], [100, 950]] },
    tremolo: { rate: linear('rpm', 1 / 60), depth: 0.4 },
  },
  {
    id: 'druck', source: 'rosa',
    gain: { by: 'power', points: [[0, 0.06], [0.3, 0.2], [1, 0.4]] },
    filter: { type: 'lowpass', freq: 380 },
  },
  ...pick('kreischen', 'verschleiss', 'rattern', 'knistern', 'zischen', 'ueberlast'),
];

const DRILLING: readonly LoopLayer[] = [
  {
    id: 'bohren', source: 'rosa',
    gain: { by: 'feed', points: [[0, 0.1], [0.1, 0.22], [0.3, 0.38]] },
    filter: { type: 'bandpass', freq: { by: 'rpm', points: [[0, 350], [1500, 800], [3000, 1300]] }, q: 1.2 },
    // zwei Schneiden: zweimal je Umdrehung
    tremolo: { rate: linear('rpm', 1 / 30), depth: 0.45 },
  },
  {
    id: 'nut', source: 'sawtooth',
    gain: { by: 'depth', points: [[0, 0.01], [3, 0.04], [8, 0.08]] },
    freq: linear('rpm', 1 / 30),
    filter: { type: 'lowpass', freq: 600 },
  },
  ...pick('kreischen', 'verschleiss', 'knistern', 'zischen', 'ueberlast'),
];

export const CUT_SOUNDS: Readonly<Record<CutSoundId, readonly LoopLayer[]>> = { drehen: TURNING, stechen: PARTING, bohren: DRILLING };

// ------------------------------------------------------------------ Maschinen

export interface MachineSound {
  /** Dauergeräusche der Maschine selbst */
  layers: readonly LoopLayer[];
  /** Zeit zum Hochlaufen auf volle Drehzahl und zum Auslaufen in s (nur fürs Ohr) */
  spinUp: number;
  spinDown: number;
  /** Auslaufen bei Not-Aus und Crash in s */
  brake: number;
}

/** Alte Maschine mit Riemen und Getriebe: brummt, jault und klappert ein wenig */
const OLD_LATHE: MachineSound = {
  spinUp: 1.7,
  spinDown: 1.3,
  brake: 0.45,
  layers: [
    { id: 'netzbrummen', source: 'sine', gain: { by: 'on', points: [[0, 0], [1, 0.016]] }, freq: 100 },
    { id: 'luefter', source: 'braun', gain: { by: 'on', points: [[0, 0], [1, 0.05]] }, filter: { type: 'lowpass', freq: 420 } },
    {
      id: 'motor', source: 'sawtooth',
      gain: { by: 'rpm', points: [[0, 0], [120, 0.03], [800, 0.055], [3000, 0.075]], times: { by: 'spinUp', points: [[0, 1], [1, 1.7]] } },
      freq: linear('rpm', 1 / 20),
      filter: { type: 'lowpass', freq: { by: 'rpm', points: [[0, 160], [3000, 700]] } },
    },
    {
      // unter Last wird der Motor hörbar angestrengt und etwas tiefer
      id: 'last', source: 'sawtooth',
      gain: { by: 'power', points: [[0, 0], [0.1, 0.015], [0.5, 0.09], [1, 0.17], [1.4, 0.24]] },
      freq: { by: 'rpm', points: [[0, 28], [3000, 135]], times: { by: 'power', points: [[0, 1], [1.4, 0.88]] } },
      filter: { type: 'lowpass', freq: { by: 'power', points: [[0, 200], [1, 480]] } },
    },
    {
      // Zahnräder: der Ton, an dem man die Drehzahl erkennt
      id: 'getriebe', source: 'triangle',
      gain: { by: 'rpm', points: [[0, 0], [150, 0.02], [1500, 0.034], [3000, 0.042]], times: { by: 'condition', points: [[0, 1.7], [0.5, 1.2], [1, 1]] } },
      freq: linear('rpm', 23 / 60),
      tremolo: { rate: linear('rpm', 1 / 60), depth: 0.2 },
    },
    {
      id: 'riemen', source: 'rosa',
      gain: { by: 'rpm', points: [[0, 0], [300, 0.02], [1500, 0.07], [3000, 0.13]] },
      filter: { type: 'bandpass', freq: { by: 'rpm', points: [[0, 250], [3000, 1100]] }, q: 0.7 },
    },
    {
      // Umrichter: singt beim Beschleunigen und Bremsen
      id: 'umrichter', source: 'sine',
      gain: { by: 'spinUp', points: [[0, 0], [1, 0.02]], plus: { by: 'spinDown', points: [[0, 0], [1, 0.014]] } },
      freq: linear('rpm', 61 / 60),
    },
    {
      // schlechter Zustand: Lager rumpeln und knacken
      id: 'lager', source: 'knister',
      gain: { by: 'condition', points: [[0, 0.3], [0.35, 0.16], [0.6, 0.02], [0.7, 0]], times: { by: 'rpm', points: [[0, 0], [200, 0.6], [3000, 1]] } },
      freq: { by: 'rpm', points: [[0, 0.2], [3000, 1.1]] },
      filter: { type: 'bandpass', freq: 900, q: 0.8 },
    },
    {
      id: 'servo', source: 'triangle',
      gain: { by: 'axis', points: [[0, 0], [10, 0.006], [400, 0.02], [2000, 0.035], [6000, 0.055]] },
      freq: { by: 'axis', points: [[0, 90], [300, 180], [1500, 360], [6000, 760], [30000, 1500]] },
      tremolo: { rate: { by: 'axis', points: [[0, 9], [6000, 46]] }, depth: 0.3 },
    },
    {
      id: 'spindelmutter', source: 'rosa',
      gain: { by: 'axis', points: [[0, 0], [200, 0.012], [1500, 0.05], [6000, 0.16]] },
      filter: { type: 'bandpass', freq: { by: 'axis', points: [[0, 500], [6000, 1500], [30000, 2600]] }, q: 1.1 },
    },
    {
      id: 'eilgang', source: 'sawtooth',
      gain: { by: 'rapid', points: [[0, 0], [1, 0.024]] },
      freq: { by: 'axis', points: [[0, 120], [6000, 520], [30000, 900]] },
      filter: { type: 'lowpass', freq: 1300 },
    },
    {
      id: 'kuehlmittel', source: 'weiss',
      gain: { by: 'coolant', points: [[0, 0], [1, 0.055]], times: { by: 'coolantLevel', points: [[0, 0], [0.08, 0.35], [0.4, 1], [1, 1]] } },
      filter: { type: 'bandpass', freq: 1900, q: 0.5 },
      tremolo: { rate: 5.5, depth: 0.25 },
    },
    {
      // fast leerer Tank: es blubbert, dafür rauscht es weniger
      id: 'blubbern', source: 'blasen',
      gain: { by: 'coolant', points: [[0, 0], [1, 0.1]], times: { by: 'coolantLevel', points: [[0, 0], [0.02, 2.2], [0.25, 1.4], [0.5, 0.5], [1, 0.35]] } },
      freq: { by: 'coolantLevel', points: [[0, 0.6], [1, 1.1]] },
    },
    { id: 'revolvermotor', source: 'sawtooth', gain: { by: 'turret', points: [[0, 0], [1, 0.05]] }, freq: 88, filter: { type: 'lowpass', freq: 520 }, tremolo: { rate: 13, depth: 0.4 } },
  ],
};

/** Ersatz für Maschinen ohne eigenes Profil */
export const DEFAULT_MACHINE_SOUND = OLD_LATHE;

export const MACHINE_SOUNDS: Readonly<Record<string, MachineSound>> = {
  [BAUER_DL180.id]: OLD_LATHE,
};
