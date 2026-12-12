/**
 * Späne und Schrott (Konzept Abschnitt 14 „Einnahmen“): Der Schrotthändler holt den Spänecontainer und
 * die Schrottkiste ab. Preise je kg sind Spielwerte; sortenrein bringt es mehr. Name erfunden.
 */
export const SCRAP_DEALER = 'Recycling Brockmann';

/** Ankaufspreise in €/kg je Werkstoffgruppe: Späne und Stückschrott (Reste, Ausschuss) */
export const SCRAP_PRICES: Readonly<Record<string, { chips: number; scrap: number }>> = {
  Automatenstahl: { chips: 0.12, scrap: 0.22 },
  Baustahl: { chips: 0.12, scrap: 0.22 },
  Vergütungsstahl: { chips: 0.12, scrap: 0.24 },
  Edelstahl: { chips: 0.85, scrap: 1.2 },
  Aluminium: { chips: 0.75, scrap: 1.1 },
  'Automaten-Aluminium': { chips: 0.75, scrap: 1.1 },
  Messing: { chips: 3.4, scrap: 4.1 },
  Kunststoff: { chips: 0, scrap: 0 },
  Titan: { chips: 2.5, scrap: 4 },
};

/** Gruppen ohne eigenen Preis */
export const DEFAULT_SCRAP_PRICE = { chips: 0.1, scrap: 0.2 } as const;

/** Abholung kostet eine Pauschale (€) und Zeit (min) */
export const PICKUP = { fee: 15, minutes: 10 } as const;
/** Spänewanne einer Maschine ohne Förderer leeren (min) */
export const EMPTY_PAN_MINUTES = 8;
/** Ab diesem Füllstand der Wanne warnt Heinz */
export const PAN_WARN = 0.8;
