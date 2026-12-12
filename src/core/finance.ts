import { loanProduct, WORKDAYS_PER_YEAR, type LoanKind } from '../data/bank';

/**
 * Kredite (Konzept Abschnitt 14): Annuitätendarlehen mit einer gleichbleibenden Rate je Arbeitstag.
 * Jeden Morgen geht die Rate ab: Zinsen auf die Restschuld, der Rest tilgt. Reines TypeScript.
 */
export interface Loan {
  id: number;
  kind: LoanKind;
  /** Zins im Jahr (Anteil) */
  rate: number;
  /** Restschuld in € */
  rest: number;
  /** insgesamt ausgezahlt */
  paidOut: number;
  /** verbleibende Arbeitstage bis zur letzten Rate */
  daysLeft: number;
  /** Rate je Arbeitstag in € */
  daily: number;
  startDay: number;
  /** Rahmen (nur Expansionsdarlehen: bis dahin lässt sich nachziehen) */
  limit: number;
}

const cents = (v: number) => Math.round(v * 100) / 100;

/** Zins je Arbeitstag */
export function dailyRate(yearRate: number): number {
  return yearRate / WORKDAYS_PER_YEAR;
}

/** Gleichbleibende Rate je Arbeitstag für Restschuld, Jahreszins und Anzahl Raten */
export function annuity(rest: number, yearRate: number, days: number): number {
  if (rest <= 0 || days <= 0) return 0;
  const r = dailyRate(yearRate);
  if (r <= 0) return cents(rest / days);
  return cents((rest * r) / (1 - (1 + r) ** -days));
}

/** Neuen Kredit anlegen (Betrag schon geprüft) */
export function createLoan(id: number, kind: LoanKind, amount: number, day: number, limit = amount): Loan {
  const product = loanProduct(kind);
  const days = product.years * WORKDAYS_PER_YEAR;
  return { id, kind, rate: product.rate, rest: cents(amount), paidOut: cents(amount), daysLeft: days, daily: annuity(amount, product.rate, days), startDay: day, limit };
}

/** Im Rahmen nachziehen: die Rate wird über die restliche Laufzeit neu gerechnet */
export function drawMore(loan: Loan, amount: number): void {
  loan.rest = cents(loan.rest + amount);
  loan.paidOut = cents(loan.paidOut + amount);
  loan.daily = annuity(loan.rest, loan.rate, loan.daysLeft);
}

/** Eine Tagesrate: wie viel Zins und Tilgung darin stecken */
export function payDay(loan: Loan): { interest: number; principal: number; total: number } {
  if (loan.rest <= 0 || loan.daysLeft <= 0) return { interest: 0, principal: 0, total: 0 };
  const interest = cents(loan.rest * dailyRate(loan.rate));
  const total = loan.daysLeft === 1 ? cents(loan.rest + interest) : Math.min(loan.daily, cents(loan.rest + interest));
  const principal = cents(total - interest);
  loan.rest = cents(Math.max(0, loan.rest - principal));
  loan.daysLeft--;
  if (loan.rest <= 0.005) loan.daysLeft = 0;
  return { interest, principal, total };
}

/** Sondertilgung: Restschuld sinkt, die Rate wird über die restliche Laufzeit neu gerechnet */
export function repay(loan: Loan, amount: number): number {
  const paid = cents(Math.min(amount, loan.rest));
  loan.rest = cents(loan.rest - paid);
  loan.daily = annuity(loan.rest, loan.rate, loan.daysLeft);
  if (loan.rest <= 0.005) {
    loan.rest = 0;
    loan.daysLeft = 0;
  }
  return paid;
}

/** Was noch frei ist im Rahmen */
export function headroom(loan: Loan): number {
  return cents(Math.max(0, loan.limit - loan.paidOut));
}

export function isLoan(v: unknown): v is Loan {
  if (typeof v !== 'object' || v === null) return false;
  const l = v as Record<string, unknown>;
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  return num(l.id) && ['betriebsmittel', 'investition', 'expansion'].includes(l.kind as string) && [l.rate, l.rest, l.paidOut, l.daysLeft, l.daily, l.startDay, l.limit].every(num);
}
