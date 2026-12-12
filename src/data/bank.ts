/**
 * Hausbank und Kredite (Konzept Abschnitt 14 „Finanzierung“). Raten werden jeden Arbeitstag morgens
 * abgebucht; ein Jahr hat 250 Arbeitstage. Zinsen sind Spielwerte. Namen erfunden.
 */
export const BANK = {
  name: 'Lindentaler Gewerbebank',
  slogan: 'Ihr Partner für Handwerk und Mittelstand',
  /** Immobilientochter der Bank */
  estate: 'Lindental Gewerbeimmobilien',
  contact: 'Petra Albers, Firmenkundenberatung',
} as const;

export const WORKDAYS_PER_YEAR = 250;

export type LoanKind = 'betriebsmittel' | 'investition' | 'expansion';

export interface LoanProduct {
  kind: LoanKind;
  name: string;
  /** Zins im Jahr (Anteil) */
  rate: number;
  years: number;
  min: number;
  max: number;
  /** Bedingung als Text */
  condition: string;
  use: string;
}

export const LOAN_PRODUCTS: readonly LoanProduct[] = [
  {
    kind: 'betriebsmittel', name: 'Betriebsmittelkredit', rate: 0.089, years: 1, min: 1000, max: 10000,
    condition: 'für jeden Kunden', use: 'Material, Werkzeuge, Engpässe überbrücken',
  },
  {
    kind: 'investition', name: 'Investitionskredit', rate: 0.059, years: 5, min: 5000, max: 60000,
    condition: 'ab der Marktstellung „Gefragter Zulieferer“', use: 'Maschinen und Automation',
  },
  {
    kind: 'expansion', name: 'Expansionsdarlehen', rate: 0.019, years: 10, min: 0, max: 250000,
    condition: 'nur zusammen mit dem Kauf einer Gewerbeimmobilie bei Lindental Gewerbeimmobilien', use: 'Immobilie, Maschinen und Automation',
  },
];

export function loanProduct(kind: LoanKind): LoanProduct {
  return LOAN_PRODUCTS.find((p) => p.kind === kind)!;
}

/** Betreff der Angebots-E-Mail nach Kapitel 1 */
export const EXPANSION_MAIL = 'Ihr persönliches Angebot: Expansionsdarlehen zu 1,9 %';
