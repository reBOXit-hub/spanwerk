import type { DamageLevel } from './setupCosts';

/** Maschinenpflege (Konzept Abschnitt 9, Startwerte fürs Balancing). */

/** So viele Maschinenstunden reicht eine volle Füllung Kühlschmierstoff */
export const COOLANT_HOURS = 25;
/** So viele Maschinenstunden hält eine Wartung */
export const SERVICE_HOURS = 80;

/** Zustand der geerbten Maschine am ersten Tag */
export const START_UPKEEP = { coolant: 0.8, condition: 0.75 } as const;

/** Unter diesem Füllstand kühlt der KSS schlechter */
export const COOLANT_LOW = 0.4;
/** Bei leerem Tank: so viel mehr Verschleiß und so viel rauere Flächen */
export const COOLANT_WEAR = 2.5;
export const COOLANT_ROUGHNESS = 1.6;

/** Unter diesem Zustand drohen Ausfälle */
export const CONDITION_LOW = 0.3;
/** Ausfälle je Maschinenstunde, gerade unter der Grenze und bei Zustand 0 */
export const BREAKDOWN_RATE = { min: 0.05, max: 0.4 } as const;

/** Preis von leer bis voll (€) und Arbeitszeit (min) */
export const COOLANT_FILL = { euros: 45, minutes: 15 } as const;
export const SERVICE = { euros: 240, minutes: 60 } as const;
/** Störung beheben: geht auch ins Minus, damit man nie feststeckt */
export const BREAKDOWN_REPAIR = { euros: 120, minutes: 90 } as const;

/** So viel kostet ein Crash vom Maschinenzustand */
export const CRASH_CONDITION: Readonly<Record<DamageLevel, number>> = { platte: 0.01, halter: 0.04, revolver: 0.12, futter: 0.2 };
