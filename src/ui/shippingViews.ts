import { formatMoney } from '../core/economy';
import type { Game } from '../core/game';
import type { Order } from '../core/orders';
import { standingChange, standingOf } from '../core/standing';
import { complaints, invoice, punctuality } from '../core/shipping';
import { CUSTOMERS, findCustomer } from '../data/customers';
import { findPart } from '../data/parts';
import { CAUSE_HINTS } from '../data/shipping';
import { el } from './dom';
import { dueText } from './orderViews';
import { table, uiButton } from './warehouseViews';

/** Versandtisch: fertige Aufträge verschicken und die Abnahme des Kunden lesen. */

/** Wirkung einer Lieferung auf die Marktstellung */
export function formatChange(value: number): string {
  return value === 0 ? 'unverändert' : value > 0 ? '▲ besser' : '▼ schlechter';
}

function standingText(points: number): string {
  const { level, next, share } = standingOf(points);
  return `Marktstellung: ${level.name}${next ? `, ${Math.round(share * 100)} % bis „${next.name}“` : ''}`;
}

function row(label: string, value: string, cls = ''): HTMLElement {
  const line = el('div', 'ws-row');
  line.append(el('span', undefined, label), el('b', cls, value));
  return line;
}

/** Liste der versandbereiten Aufträge. Ob die Teile gut sind, erfährt man erst bei der Abnahme. */
export function shippingList(game: Game, ship: (order: Order) => void): HTMLElement[] {
  const day = game.clock.day;
  const ready = game.orders.active.filter((o) => o.status === 'fertig');
  if (ready.length === 0) {
    const last = game.orders.delivered[0];
    return [
      el('div', undefined, 'Kein Auftrag ist versandbereit. Sobald das letzte Teil eines Auftrags fertig ist, liegt er hier verpackt.'),
      ...(last?.delivery ? [el('div', 'pc-dim', `Zuletzt verschickt: ${last.number} an ${findCustomer(last.customerId)?.name ?? '?'}, Tag ${last.delivery.day}.`)] : []),
    ];
  }
  const rows = ready.map((o) => {
    const when = punctuality(o, day);
    const value = invoice(o, o.parts.length, day);
    return [
      o.number,
      findCustomer(o.customerId)?.name ?? '?',
      `${o.parts.length} × ${findPart(o.partId)?.name ?? '?'}`,
      dueText(o, day),
      el('span', when === 'zu spät' ? 'pc-bad' : 'pc-good', when === 'eilig' ? 'mit Eilzuschlag' : when),
      formatMoney(value.total),
      uiButton('Versenden', () => ship(o), 'go'),
    ];
  });
  return [
    table(['Auftrag', 'Kunde', 'Sendung', 'Liefertermin', 'Lieferung', 'Rechnung', ''], rows, ''),
    el('div', 'pc-dim', 'Die Rechnung gilt, wenn alle Teile in Ordnung sind. Der Kunde prüft jedes Teil und bezahlt nur die guten.'),
  ];
}

/** Ergebnis der Abnahme nach dem Versenden */
export function deliveryReceipt(order: Order): HTMLElement[] {
  const d = order.delivery;
  if (!d) return [];
  const total = order.parts.length;
  const nodes: HTMLElement[] = [
    row('Kunde', findCustomer(order.customerId)?.name ?? '?'),
    row('Sendung', `${total} × ${findPart(order.partId)?.name ?? '?'}`),
    row('Abnahme', d.bad === 0 ? `alle ${total} Teile in Ordnung` : `${d.good} gut, ${d.bad} beanstandet`, d.bad === 0 ? 'pc-good' : 'pc-bad'),
    row('Termin', d.late ? `zu spät (Tag ${order.dueDay})` : 'pünktlich', d.late ? 'pc-bad' : 'pc-good'),
    row(`${d.good} × ${formatMoney(order.price)}`, formatMoney(d.goods)),
    ...(d.rush > 0 ? [row('Eilzuschlag', `+ ${formatMoney(d.rush)}`, 'pc-good')] : []),
    ...(d.penalty > 0 ? [row('Vertragsstrafe 20 %', `− ${formatMoney(d.penalty)}`, 'pc-bad')] : []),
    row('Gutgeschrieben', formatMoney(d.total)),
    row('Marktstellung', standingChange(d.reputationAfter - d.reputation, d.reputationAfter), d.reputation < 0 ? 'pc-bad' : d.reputation > 0 ? 'pc-good' : ''),
  ];
  const before = d.reputationAfter - d.reputation;
  // nur Kunden, deren Schwelle mit dieser Lieferung erreicht wurde
  const fresh = CUSTOMERS.filter((c) => c.reputation > before + 1e-9 && c.reputation <= d.reputationAfter + 1e-9).map((c) => c.name);
  if (fresh.length > 0) nodes.push(el('div', 'pc-good', `Heinz: Das spricht sich herum. Ab jetzt fragen auch an: ${fresh.join(', ')}.`));
  const bad = complaints(order);
  if (bad.length === 0) return nodes;
  nodes.push(el('div', 'pc-sub', 'Beanstandungen'));
  for (const part of bad) for (const issue of part.issues) nodes.push(el('div', 'pc-issue', `Teil ${part.nr} · ${issue.text}`));
  const causes = [...new Set(bad.flatMap((p) => p.issues.map((i) => i.cause)))];
  for (const cause of causes) if (cause) nodes.push(el('div', 'pc-dim', CAUSE_HINTS[cause]));
  return nodes;
}

/** ERP: verschickte Aufträge mit Abrechnung */
export function deliveriesView(game: Game): HTMLElement[] {
  const rows = game.orders.delivered.flatMap((o) => {
    const d = o.delivery;
    if (!d) return [];
    return [[
      o.number,
      findCustomer(o.customerId)?.name ?? '?',
      findPart(o.partId)?.name ?? '?',
      el('span', d.bad > 0 ? 'pc-bad' : 'pc-good', `${d.good} / ${o.parts.length}`),
      el('span', d.late ? 'pc-bad' : undefined, `Tag ${d.day} (Termin ${o.dueDay})`),
      formatMoney(d.total),
      el('span', d.reputation < 0 ? 'pc-bad' : d.reputation > 0 ? 'pc-good' : undefined, formatChange(d.reputation)),
    ]];
  });
  return [
    el('div', 'pc-dim', standingText(game.orders.reputation)),
    table(['Auftrags-Nr.', 'Kunde', 'Artikel', 'Gutmenge', 'Lieferung', 'Betrag', 'Marktstellung'], rows, 'Noch keine Lieferungen.'),
  ];
}

export const SHIPPING_CSS = `
.pc-issue { padding:0 4px; color:#a3281a; }
.ws-chapter { margin-left:auto; color:#d8c8a8; white-space:nowrap; cursor:help; }
.ws-rep { margin-left:8px; display:flex; align-items:center; gap:5px; color:#f2c230; white-space:nowrap; }
.ws-rep i { display:block; width:34px; height:4px; background:#2b1a0e; border-radius:2px; overflow:hidden; }
.ws-rep u { display:block; height:100%; background:#f2c230; }
.ws-rep + .ws-money { margin-left:0; }
.pc-tag.geliefert { background:#c6f0b5; }
`;
