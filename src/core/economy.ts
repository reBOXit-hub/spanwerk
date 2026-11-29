export interface MoneyEntry {
  day: number;
  label: string;
  /** positiv = Einnahme, negativ = Ausgabe, in € */
  amount: number;
}

const cents = (v: number) => Math.round(v * 100) / 100;
/** So viele Buchungen bleiben im Kontobuch stehen. */
const MAX_ENTRIES = 200;

/** Kasse der Firma mit Kontobuch. */
export class Economy {
  balance: number;
  readonly entries: MoneyEntry[];

  constructor(balance: number, entries: MoneyEntry[] = []) {
    this.balance = balance;
    this.entries = entries;
  }

  book(day: number, label: string, amount: number): void {
    if (!Number.isFinite(amount) || cents(amount) === 0) return;
    this.balance = cents(this.balance + amount);
    this.entries.push({ day, label, amount: cents(amount) });
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES);
  }

  canAfford(amount: number): boolean {
    return this.balance + 1e-9 >= amount;
  }

  /** Einnahmen und Ausgaben eines Tages */
  daySummary(day: number): { income: number; expenses: number } {
    let income = 0;
    let expenses = 0;
    for (const e of this.entries) {
      if (e.day !== day) continue;
      if (e.amount > 0) income += e.amount;
      else expenses -= e.amount;
    }
    return { income: cents(income), expenses: cents(expenses) };
  }
}

/** „2.000,00 €“ */
export function formatMoney(amount: number): string {
  return `${amount.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
}
