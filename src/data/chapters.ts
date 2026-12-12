import type { PartFeature } from './parts';

/**
 * Kapitel (Konzept Abschnitt 14): Kapitel 0 ist das Tutorial bis zum Spanführerschein, Kapitel 1
 * „Erste Kunden“ bringt Einzelteile mit Kontur, Bohrung, Einstich, Freistich und Gewinde.
 */
export interface ChapterData {
  nr: number;
  title: string;
  focus: string;
  /** Abschlussziel als Text */
  goal: string;
  /** so viele gelieferte Aufträge */
  orders: number;
  /** Marktstellung in Punkten (Stufe „Gefragter Zulieferer“ = 2) */
  reputation: number;
}

export const CHAPTERS: readonly ChapterData[] = [
  { nr: 0, title: 'Die alte Garage', focus: 'Tutorial', goal: 'Spanführerschein', orders: 0, reputation: 0 },
  { nr: 1, title: 'Erste Kunden', focus: 'Einzelteile, Kontur, Bohren, Einstich, Freistich, Gewinde', goal: '10 Aufträge geliefert und „Gefragter Zulieferer“', orders: 10, reputation: 2 },
  { nr: 2, title: 'Wachsen', focus: 'Kredit, eigene Halle, zweite Maschine, Stangenlader und erste Serie', goal: 'die erste Serie geliefert', orders: Number.POSITIVE_INFINITY, reputation: 10 },
  { nr: 3, title: 'Serienfertigung', focus: 'Mitarbeiter, Schichtbetrieb, Rahmenverträge', goal: 'erster Rahmenvertrag', orders: Number.POSITIVE_INFINITY, reputation: 10 },
];

/** Der Großauftrag nach Kapitel 1: Anlass für Halle, zweite Maschine und Stangenlader */
export const SERIES_ORDER = {
  customer: 'kornelsen',
  part: 'kh-0250',
  quantity: 250,
  /** Liefertermin in Tagen */
  days: 12,
  /** so lange gilt die Anfrage */
  valid: 5,
  /** Serienpreis: Anteil am Preis aus der Stückkostenrechnung */
  priceShare: 0.5,
} as const;

/**
 * Ab welchem Spieltag Kunden Teile mit diesem Merkmal anfragen. Die erste Bohrung kommt an Tag 3,
 * das erste Gewinde (mit Freistich) an Tag 4; Konturen und Innendrehen folgen.
 */
export const FEATURE_DAYS: Readonly<Record<PartFeature, number>> = {
  bohrung: 3,
  gewinde: 4,
  freistich: 4,
  kontur: 5,
  innendrehen: 6,
  gewindebohren: 5,
  innenkontur: 7,
  'gewinde-innen': 8,
  dick: 6,
  konturnut: 7,
};

/** Erster Auftrag mit einem neuen Merkmal: einer dieser Kunden mit diesem Teil (nicht zweimal hintereinander derselbe Kunde) */
export const FIRST_FEATURE_ORDERS: readonly { feature: PartFeature; customer: string; part: string; quantity: number }[] = [
  { feature: 'bohrung', customer: 'brinkmann', part: 'hb-0063', quantity: 2 },
  { feature: 'dick', customer: 'brinkmann', part: 'hb-0090', quantity: 2 },
  { feature: 'dick', customer: 'tornow', part: 'tt-1061', quantity: 3 },
  { feature: 'bohrung', customer: 'tornow', part: 'tt-1040', quantity: 3 },
  { feature: 'gewinde', customer: 'tornow', part: 'tt-1047', quantity: 3 },
  { feature: 'gewinde', customer: 'brinkmann', part: 'hb-0071', quantity: 3 },
  { feature: 'kontur', customer: 'lindqvist', part: 'sl-226', quantity: 3 },
  { feature: 'kontur', customer: 'lindqvist', part: 'sl-232', quantity: 2 },
  { feature: 'gewindebohren', customer: 'tornow', part: 'tt-1054', quantity: 2 },
  { feature: 'gewindebohren', customer: 'brinkmann', part: 'hb-0079', quantity: 3 },
  { feature: 'innenkontur', customer: 'lindqvist', part: 'sl-241', quantity: 2 },
  { feature: 'innenkontur', customer: 'brinkmann', part: 'hb-0085', quantity: 3 },
  { feature: 'konturnut', customer: 'lindqvist', part: 'sl-248', quantity: 3 },
  { feature: 'konturnut', customer: 'tornow', part: 'tt-1068', quantity: 2 },

  { feature: 'gewinde-innen', customer: 'haaken', part: 'bw-090', quantity: 2 },
  { feature: 'gewinde-innen', customer: 'haaken', part: 'bw-090', quantity: 3 },
];
