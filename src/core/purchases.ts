/**
 * Einkaufsaufträge: alles, was beim Händler bestellt wurde, mit Lieferstand. Reines TypeScript.
 */

export interface Purchase {
  id: number;
  /** Bestelltag */
  day: number;
  supplier: string;
  /** Artikel, z. B. „C45 Ø 30 × 1000 mm“ */
  item: string;
  count: number;
  /** € gesamt */
  total: number;
  /** Liefertag (morgens 6 Uhr); gleich dem Bestelltag = sofort geliefert */
  arrives: number;
}

/** So viele Einkäufe bleiben in der Liste */
export const MAX_PURCHASES = 100;

export type PurchaseStatus = 'unterwegs' | 'geliefert';

export function purchaseStatus(p: Purchase, today: number): PurchaseStatus {
  return p.arrives > today ? 'unterwegs' : 'geliefert';
}

/** Kurz für die Liste: „unterwegs, kommt Tag 5, 06:00 Uhr“ oder „geliefert Tag 4“ */
export function purchaseText(p: Purchase, today: number): string {
  if (purchaseStatus(p, today) === 'unterwegs') return `unterwegs, kommt Tag ${p.arrives}, 06:00 Uhr`;
  return p.arrives === p.day ? `sofort geliefert (Tag ${p.day})` : `geliefert Tag ${p.arrives}`;
}

export function isPurchase(v: unknown): v is Purchase {
  if (typeof v !== 'object' || v === null) return false;
  const r = v as Record<string, unknown>;
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  return num(r.id) && num(r.day) && typeof r.supplier === 'string' && typeof r.item === 'string' && num(r.count) && num(r.total) && num(r.arrives);
}
