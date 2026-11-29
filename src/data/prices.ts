/** Preise und Lagerregeln (Startwerte fürs Balancing). */

/** Materialpreis in € je kg */
export const MATERIAL_PRICES: Readonly<Record<string, number>> = {
  '11SMnPb30': 2.2,
  S235JR: 1.6,
  C45: 2.0,
  '42CrMo4': 2.9,
  'X5CrNi18-10': 5.5,
  'EN-AW-2007': 6.5,
  'EN-AW-6082': 5.8,
  CuZn39Pb3: 8.9,
  'POM-C': 7.5,
  Ti6Al4V: 62,
};

/** Lagerdurchmesser (Konzept Abschnitt 7) */
export const DIAMETERS: readonly number[] = [10, 12, 16, 20, 25, 30, 32, 36, 40, 45, 50, 60, 70, 80, 100];
/** Handelslänge einer Stange in mm */
export const BAR_LENGTH = 3000;
/** Zuschlag je Zuschnitt beim Händler in € (alles unter 3 m) */
export const CUT_FEE = 1.5;
/** Schnittverlust der Säge in mm und Zeit je Schnitt in min */
export const SAW_KERF = 2;
export const SAW_MINUTES = 2;
/** Kürzere Reste sind Schrott (mm) */
export const MIN_REMNANT = 20;
/** So viele lange Stücke passen ins Regal; kürzere liegen in Kisten */
export const RACK_CAPACITY = 24;
export const RACK_LENGTH = 500;
/** Kürzestes und längstes Stück in mm */
export const BLANK_LENGTH = { min: 10, max: BAR_LENGTH } as const;

export type DeliveryMode = 'sofort' | 'morgen' | 'grossmenge';
export interface DeliveryData {
  label: string;
  /** Preisfaktor */
  factor: number;
  days: number;
  /** Mindestmenge in kg */
  minKg: number;
}

export const DELIVERIES: Readonly<Record<DeliveryMode, DeliveryData>> = {
  sofort: { label: 'Expresslieferung, sofort (+40 %)', factor: 1.4, days: 0, minKg: 0 },
  morgen: { label: 'Standard, morgen 06:00 Uhr', factor: 1, days: 1, minKg: 0 },
  grossmenge: { label: 'Mengenrabatt −15 %, 3 Tage, ab 50 kg', factor: 0.85, days: 3, minKg: 50 },
};
