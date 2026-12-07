import { findPart } from '../data/parts';
import { CONDITION_LOW, COOLANT_LOW } from '../data/upkeep';
import type { Game } from './game';
import { missingTools } from './orders';

/** Was Meister Heinz in der Werkstatt gerade rät: das Dringendste zuerst, höchstens drei Sätze. */
export function workshopTip(game: Game): string | null {
  const { session, orders, clock } = game;
  const { upkeep } = session;
  if (session.crash) return 'An der Maschine hat es gekracht. Geh hin, dann sehen wir uns den Schaden an.';
  if (upkeep.broken) return 'Die Maschine hat eine Störung und steht. An der Werkbank kannst du sie beheben, danach läuft das Programm weiter.';
  const waiting = orders.active.filter((o) => o.status === 'angenommen' || o.status === 'maschine');
  for (const order of waiting) {
    const part = findPart(order.partId);
    const missing = part ? missingTools(part, session.toolTable)[0] : undefined;
    if (missing) return `${order.number}: ${missing} Am Büro-PC bei Schneidwerk Kuhn gibt es das.`;
  }
  const broken = session.toolTable.tools.find((t) => t.broken && session.toolTable.slots.includes(t.id));
  if (broken) return `Die Schneide von ${broken.id} ist gebrochen. Setz unter OFS eine neue Platte ein und vermiss das Werkzeug.`;
  const ready = orders.active.find((o) => o.status === 'fertig');
  if (ready && clock.day >= ready.dueDay) return `${ready.number} liegt fertig am Versandtisch. Schick ihn los, der Termin ist ${clock.day > ready.dueDay ? 'schon vorbei' : 'heute'}.`;
  if (upkeep.coolant < COOLANT_LOW / 2) return 'Der Kühlschmierstoff geht zur Neige. So verschleißen die Platten schneller und die Flächen werden rau. Füll ihn an der Werkbank nach.';
  if (upkeep.condition < CONDITION_LOW) return 'Die Maschine braucht eine Wartung, sonst fällt sie dir mitten im Auftrag aus. Das machst du an der Werkbank.';
  if (ready) return `${ready.number} ist fertig. Verschick ihn am Versandtisch, dann kommt Geld in die Kasse.`;
  const hungry = orders.atMachine.find((o) => !game.supplyFor(o));
  if (hungry) return `${hungry.number} ist auf der Maschine, aber es liegt kein Material dafür bereit. Buch es im ERP am Büro-PC an die Maschine.`;
  const open = waiting.find((o) => o.status === 'angenommen');
  if (open && orders.atMachine.length === 0) return `${open.number} wartet. Buch ihn im ERP am Büro-PC auf die Maschine, dann kannst du ihn programmieren.`;
  if (orders.active.length === 0 && orders.orders.some((o) => o.status === 'anfrage')) return 'Im Posteingang warten Anfragen. Sieh sie dir am Büro-PC an.';
  return null;
}
