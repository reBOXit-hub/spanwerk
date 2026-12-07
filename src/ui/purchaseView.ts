import { formatMoney } from '../core/economy';
import type { Game } from '../core/game';
import { purchaseStatus, purchaseText } from '../core/purchases';
import { el } from './dom';
import { table } from './warehouseViews';

/** ERP-Reiter „Einkauf“: was bei den Händlern bestellt wurde und wo es gerade ist. */
export function purchasesView(game: Game): HTMLElement {
  const today = game.clock.day;
  const list = [...game.purchases].reverse();
  const open = list.filter((p) => purchaseStatus(p, today) === 'unterwegs');
  const box = el('div');
  box.append(
    el('div', 'pc-sub', `Einkaufsaufträge${open.length > 0 ? ` · ${open.length} unterwegs` : ''}`),
    table(
      ['Nr.', 'Bestellt', 'Händler', 'Artikel', 'Menge', 'Betrag', 'Status'],
      list.map((p) => [
        `E-${String(p.id).padStart(4, '0')}`,
        `Tag ${p.day}`,
        p.supplier,
        p.item,
        String(p.count),
        formatMoney(p.total),
        el('span', purchaseStatus(p, today) === 'unterwegs' ? 'pc-warn' : 'pc-good', purchaseText(p, today)),
      ]),
      'Noch nichts bestellt. Material gibt es beim Stahlkontor Eisenmann, Werkzeug bei Schneidwerk Kuhn.',
    ),
    el('div', 'pc-dim', 'Lieferungen kommen morgens um 6 Uhr ins Materiallager. Werkzeug und Platten liegen sofort im Werkzeugwagen bzw. im Plattenlager.'),
  );
  return box;
}
