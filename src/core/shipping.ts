import type { PartIssue } from '../cnc/inspection';
import { findPart } from '../data/parts';
import { LATE_PENALTY, MAX_REPUTATION, REPUTATION_BAD, REPUTATION_BAD_SHARE, REPUTATION_GOOD, REPUTATION_LATE } from '../data/shipping';
import type { Order, OrderDelivery } from './orders';

/** Versand und Abrechnung (Konzept Abschnitt 5): nur gute Teile werden bezahlt. */

const round = (v: number) => Math.round(v * 100) / 100;

export type Punctuality = 'eilig' | 'pünktlich' | 'zu spät';

/** Wie eine Lieferung an diesem Tag beim Kunden ankommt */
export function punctuality(order: Order, day: number): Punctuality {
  if (day > order.dueDay) return 'zu spät';
  return order.rush && day <= order.rush.day ? 'eilig' : 'pünktlich';
}

/** Rechnung für `good` gute Teile */
export function invoice(order: Order, good: number, day: number): { goods: number; rush: number; penalty: number; total: number } {
  const when = punctuality(order, day);
  const goods = round(order.price * good);
  const rush = when === 'eilig' ? round(goods * (order.rush?.bonus ?? 0)) : 0;
  const penalty = when === 'zu spät' ? round(goods * LATE_PENALTY) : 0;
  return { goods, rush, penalty, total: round(goods + rush - penalty) };
}

/** Änderung der Marktstellung in Punkten, noch ohne die Grenzen 0 und 10 */
export function reputationChange(quantity: number, bad: number, late: boolean): number {
  if (bad === 0) return late ? REPUTATION_LATE : REPUTATION_GOOD;
  return round(REPUTATION_BAD + REPUTATION_BAD_SHARE * (bad / quantity) + (late ? REPUTATION_LATE : 0));
}

/** Abnahme beim Kunden; `reputation` ist der Punktestand vor der Lieferung. */
export function settle(order: Order, day: number, reputation: number): OrderDelivery {
  const good = order.parts.filter((p) => p.ok).length;
  const bad = order.parts.length - good;
  const late = punctuality(order, day) === 'zu spät';
  const after = round(Math.min(MAX_REPUTATION, Math.max(0, reputation + reputationChange(order.parts.length, bad, late))));
  return { day, good, bad, late, ...invoice(order, good, day), reputation: round(after - reputation), reputationAfter: after, answered: false };
}

/** Beanstandungen je schlechtem Teil (Nummer ab 1) */
export function complaints(order: Order): { nr: number; issues: PartIssue[] }[] {
  const part = findPart(order.partId);
  // Spielstände von vor dem Versand kennen nur die Kennungen der Merkmale
  const label = (id: string) => part?.dimensions.find((d) => d.id === id)?.label ?? part?.surfaces?.find((s) => s.id === id)?.label ?? id;
  return order.parts.flatMap((p, i) =>
    p.ok ? [] : [{ nr: i + 1, issues: p.issues ?? p.bad.map((id): PartIssue => ({ text: `${label(id)}: außerhalb der Toleranz`, cause: null })) }],
  );
}
