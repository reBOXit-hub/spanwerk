import { SHIFT_MINUTES } from './shift';

/**
 * Zeit- und Geldwerte fürs Einrichten und für Schäden. Alles Startwerte fürs Balancing.
 * Platten und Werkzeuge kosten hier nichts: Sie sind kaputt und müssen nachgekauft werden.
 * Das Spiel bucht sie auf Uhr und Konto (core/game.ts).
 */
export const ACTION_MINUTES = {
  /** Rohteil spannen oder umspannen */
  spannen: 5,
  /** Werkzeug mit dem Messtaster vermessen (X und Z zusammen) */
  werkzeugMessen: 4,
  /** Nullpunkt automatisch setzen */
  nullpunktAuto: 1,
  /** Nullpunkt durch Ankratzen setzen */
  nullpunktManuell: 3,
  /** Teil entnehmen */
  entnehmen: 1,
  /** Teil von der Stange sägen */
  absaegen: 10,
  /** neue Platte einsetzen */
  platteWechseln: 5,
  /** ein Merkmal mit dem Messschieber messen */
  messen: 0.5,
  /** Rohteil in der Serie wechseln */
  rohteilwechsel: 1,
} as const;

/** Zeitzuschlag je Halt beim Einfahren, in min */
export const HALT_MINUTES = 10 / 60;

/** Schadensstufen, von klein bis schwer */
export type DamageLevel = 'platte' | 'halter' | 'revolver' | 'futter';
export const DAMAGE_ORDER: readonly DamageLevel[] = ['platte', 'halter', 'revolver', 'futter'];

export interface DamageData {
  label: string;
  euros: number;
  minutes: number;
  timeText: string;
}

/** Ein Arbeitstag im Einschichtbetrieb */
const DAY = SHIFT_MINUTES;

export const DAMAGES: Readonly<Record<DamageLevel, DamageData>> = {
  platte: { label: 'Schneidplatte gebrochen', euros: 0, minutes: 20, timeText: '20 min' },
  halter: { label: 'Werkzeug und Halter zerstört', euros: 0, minutes: 60, timeText: '1 Stunde' },
  revolver: { label: 'Revolver verstellt', euros: 350, minutes: DAY, timeText: '1 Tag Reparatur' },
  futter: { label: 'Futter und Revolver beschädigt', euros: 700, minutes: 2.5 * DAY, timeText: '2–3 Tage Reparatur' },
};

/** Messtaster im Eilgang gerammt */
export const PROBE_DAMAGE: DamageData = { label: 'Messtaster beschädigt', euros: 80, minutes: 60, timeText: '1 Stunde' };

/** Im Lernmodus kostet ein Crash nur die Hälfte und lässt sich dreimal zurückdrehen. */
export const LEARN_MODE = { costFactor: 0.5, timeTravels: 3 } as const;

/** Bis zu diesem Vorschub-Regler (Anteil) fällt ein Crash eine Stufe milder aus. */
export const GENTLE_OVERRIDE = 0.3;
