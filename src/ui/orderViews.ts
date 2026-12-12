import { supplyCount } from '../cnc/supply';
import { formatMoney } from '../core/economy';
import { formatDecimal, parseDecimal } from '../core/decimal';
import type { Game } from '../core/game';
import { missingTools, partMaxDiameter, partsFromPiece, usualDiameter, type Mail, type Order } from '../core/orders';
import { findCustomer } from '../data/customers';
import { findMaterial } from '../data/materials';
import { findPart } from '../data/parts';
import { el } from './dom';
import { renderPartDrawing } from './partDrawing';
import { finishCell, table, textInput, uiButton } from './warehouseViews';
import { BAR_FINISHES, finishOf } from '../data/barFinishes';

/** Postfach und Auftragsverwaltung am Büro-PC. */

export interface OrderHost {
  act(result: { ok: boolean; message: string }): void;
  openOrder(id: number): void;
  openMail(id: number): void;
  buyMaterial(materialId: string, diameter: number): void;
  toolShop(): void;
  render(): void;
}

export function dueText(order: Order, day: number): string {
  const left = order.dueDay - day;
  return left < 0 ? `überfällig (Tag ${order.dueDay})` : left === 0 ? 'heute, 16:00 Uhr' : `Tag ${order.dueDay}, 16:00 Uhr`;
}

/** Auftragskarte: alle Angaben, bevor man zusagt */
function card(game: Game, order: Order): HTMLElement {
  const part = findPart(order.partId);
  const customer = findCustomer(order.customerId);
  const box = el('div', 'pc-card');
  const row = (label: string, value: string | Node) => {
    const line = el('div', 'ws-row');
    const v = el('b');
    v.append(value);
    line.append(el('span', undefined, label), v);
    return line;
  };
  box.append(
    row('Kunde', `${customer?.name ?? '?'} (${customer?.branch ?? ''})`),
    row('Auftragsnummer', order.number),
    ...(order.replaces ? [row('Nachlieferung zu', game.orders.find(order.replaces)?.number ?? '–')] : []),
    row('Artikel', part?.name ?? '?'),
    row('Zeichnungsnummer', part?.drawingNumber ?? '?'),
    row('Werkstoff', `${findMaterial(part?.material ?? '')?.name ?? '?'} (${findMaterial(part?.material ?? '')?.number ?? ''})`),
    row('Losgröße', `${order.quantity} Stk.`),
    row('Liefertermin', order.status === 'geliefert' ? `Tag ${order.dueDay}, geliefert Tag ${order.delivery?.day ?? '–'}` : dueText(order, game.clock.day)),
    row('Stückpreis', formatMoney(order.price)),
    row('Auftragswert', formatMoney(order.price * order.quantity)),
    ...(order.rush ? [row('Eilzuschlag', `${Math.round(order.rush.bonus * 100)} % bei Lieferung bis Tag ${order.rush.day}`)] : []),
    row('Vertragsstrafe', '20 % bei Terminverzug'),
  );
  return box;
}

function drawing(order: Order): HTMLElement {
  const part = findPart(order.partId);
  const box = el('div', 'pc-drawing');
  if (part) box.append(renderPartDrawing(part, { selectedDimension: null }));
  return box;
}

function feasibility(game: Game, order: Order, host: OrderHost): Node[] {
  const part = findPart(order.partId);
  if (!part) return [];
  const missing = missingTools(part, game.session.toolTable);
  if (missing.length === 0) return [el('div', 'pc-dim', `Heinz: Das kriegst du hin. Üblich ist Rundmaterial ab Ø ${usualDiameter(part)}.`)];
  const nodes: Node[] = missing.map((m) => el('div', 'pc-bad', `Heinz: ${m}`));
  nodes.push(uiButton('Werkzeug beschaffen', () => host.toolShop()));
  return nodes;
}

// ------------------------------------------------------------------ Postfach

export function mailView(game: Game, selectedId: number | null, host: OrderHost): Node[] {
  const mails = [...game.orders.mails].reverse();
  const list = el('div', 'pc-mail-list');
  for (const mail of mails) {
    const order = mail.orderId === null ? undefined : game.orders.find(mail.orderId);
    const row = el('button', `pc-mail${mail.read ? '' : ' unread'}${mail.id === selectedId ? ' on' : ''}`);
    row.type = 'button';
    row.append(el('b', undefined, mail.from), el('span', 'pc-dim', `Tag ${mail.day}`), el('span', 'pc-mail-subject', mail.subject));
    if (order) row.append(el('span', `pc-tag ${order.status}`, order.status === 'anfrage' ? 'Anfrage' : game.orders.statusText(order)));
    row.addEventListener('click', () => host.openMail(mail.id));
    list.append(row);
  }
  if (mails.length === 0) list.append(el('div', 'pc-empty', 'Keine Nachrichten.'));
  const right = el('div', 'pc-mail-body');
  const mail = game.orders.mails.find((m) => m.id === selectedId);
  if (mail) right.append(...mailContent(game, mail, host));
  else right.append(el('div', 'pc-empty', 'Keine Nachricht ausgewählt.'));
  const cols = el('div', 'pc-mail-cols');
  cols.append(list, right);
  return [cols];
}

function mailContent(game: Game, mail: Mail, host: OrderHost): Node[] {
  const order = mail.orderId === null ? undefined : game.orders.find(mail.orderId);
  const sender = order ? findCustomer(order.customerId)?.email : undefined;
  const nodes: Node[] = [el('div', 'pc-mail-title', mail.subject), el('div', 'pc-dim', `Von: ${mail.from}${sender ? ` <${sender}>` : ''} · An: info@garagenwerkstatt.example · Tag ${mail.day}, 06:00 Uhr`), el('div', 'pc-mail-text', mail.text)];
  if (!order) return nodes;
  if (order.status === 'anfrage') {
    const buttons = el('div', 'pc-row');
    buttons.append(
      uiButton('Auftrag bestätigen', () => {
        game.orders.accept(order.id);
        host.act({ ok: true, message: `Auftragsbestätigung ${order.number} gesendet. Der Auftrag ist im ERP angelegt.` });
      }, 'go'),
      uiButton('Anfrage absagen', () => {
        game.orders.reject(order.id);
        host.act({ ok: true, message: 'Absage gesendet.' });
      }, 'stop'),
      el('span', 'pc-dim', `Angebotsfrist: Tag ${order.validUntil}, 16:00 Uhr`),
    );
    nodes.push(...feasibility(game, order, host), buttons);
  } else if (order.status === 'angenommen' || order.status === 'maschine' || order.status === 'fertig') {
    nodes.push(uiButton(`Auftrag ${order.number} im ERP öffnen`, () => host.openOrder(order.id), 'go'));
  } else {
    nodes.push(el('div', 'pc-dim', `Status: ${game.orders.statusText(order)}`));
  }
  nodes.push(card(game, order), drawing(order));
  return nodes;
}

// ------------------------------------------------------------------ ERP: Aufträge

/** Eingaben im Zuweisen-Formular je Auftrag */
const counts = new Map<string, string>();

export function ordersView(game: Game, selectedId: number | null, host: OrderHost): Node[] {
  const active = game.orders.active;
  const rows = active.map((o) => {
    const part = findPart(o.partId);
    const late = game.clock.day > o.dueDay;
    const open = uiButton('Anzeigen', () => host.openOrder(o.id), o.id === selectedId ? 'on' : '');
    return [o.number, findCustomer(o.customerId)?.name ?? '?', part?.name ?? '?', part?.drawingNumber ?? '', `${o.parts.length} / ${o.quantity}`, el('span', late ? 'pc-bad' : undefined, dueText(o, game.clock.day)), game.orders.statusText(o), open];
  });
  const nodes: Node[] = [table(['Auftrags-Nr.', 'Kunde', 'Artikel', 'Zeichnungs-Nr.', 'Ist / Soll', 'Liefertermin', 'Status', ''], rows, 'Keine offenen Fertigungsaufträge.')];
  const order = active.find((o) => o.id === selectedId);
  if (order) nodes.push(detail(game, order, host));
  return nodes;
}

function detail(game: Game, order: Order, host: OrderHost): HTMLElement {
  const part = findPart(order.partId);
  const box = el('div');
  box.append(el('div', 'pc-sub', `Fertigungsauftrag ${order.number}`));
  const cols = el('div', 'pc-cols');
  const left = el('div');
  left.append(card(game, order), drawing(order));
  const right = el('div');
  cols.append(left, right);
  box.append(cols);
  if (!part) return box;

  // 1. Maschine
  right.append(el('div', 'pc-sub', 'Arbeitsplatz'));
  const slot = game.slotOf(order) ?? game.active;
  const machine = slot.label;
  if (order.status === 'angenommen') {
    const buttons = el('div', 'pc-row');
    for (const m of game.machines) buttons.append(uiButton(`Auf ${m.label} buchen`, () => host.act(game.startOrder(order.id, m.id)), 'go'));
    right.append(buttons);
    right.append(el('div', 'pc-dim', 'Gebuchte Aufträge stehen an der Maschine im Zeichnungsverzeichnis. Programmieren geht gleich, spannen erst mit Material an der Maschine.'));
    for (const m of game.machines) {
      const others = game.orders.atMachine.filter((o) => o.machineId === m.id);
      const auto = m.loaderId && m.catcher ? ' · mit Stangenlader und Teilefänger' : '';
      if (others.length > 0 || game.machines.length > 1) right.append(el('div', 'pc-dim', `${m.label}${auto}: ${others.length > 0 ? others.map((o) => o.number).join(', ') : 'frei'}`));
    }
  } else if (order.status === 'maschine') {
    const row = el('div', 'pc-row');
    row.append(el('b', 'pc-good', machine), uiButton('Von Maschine nehmen', () => host.act(game.abortOrder(order.id)), 'stop'));
    right.append(row, el('div', 'pc-dim', `Fertigmenge ${order.parts.length} von ${order.quantity} · Ausschuss ${order.scrap}${game.attachedOrder === order ? ' · die Maschine arbeitet gerade daran' : ''}`));
  } else {
    right.append(el('div', 'pc-good', `Fertigmeldung Tag ${order.finishedDay ?? '–'} · Fertigmenge ${order.parts.length} · Ausschuss ${order.scrap} · versandbereit am Versandtisch`));
  }

  // 2. Material an der Maschine
  if (order.status === 'angenommen' || order.status === 'maschine') game.on(slot, () => {
    const max = partMaxDiameter(part);
    const bore = slot.data.spindleBore;
    const material = findMaterial(part.material)?.name ?? part.material;
    right.append(el('div', 'pc-sub', `Material an ${machine}`));
    const usable = game.machineStock.filter((m) => m.materialId === part.material && m.diameter >= max);
    const used = game.supplyFor(order);
    if (usable.length === 0) right.append(el('div', order.status === 'maschine' ? 'pc-bad' : 'pc-dim', `Kein ${material} ab Ø ${formatDecimal(max, 1)} an der Maschine.`));
    for (const m of usable) {
      const pieces = m.pieces.map((p) => `${p.count} × ${formatDecimal(p.length, 1)} mm`).join(', ');
      const row = el('div', 'pc-row');
      const text = `Ø ${m.diameter} ${BAR_FINISHES[finishOf(m.finish)].name}: ${supplyCount(m) > 0 ? pieces : 'steckt in der Maschine'}`;
      row.append(el('span', m === used ? 'pc-good' : 'pc-dim', `${text}${m === used ? ' (wird genommen)' : ''}`));
      if (supplyCount(m) > 0) row.append(uiButton('Zurück ins Lager', () => {
        game.on(slot, () => game.returnStock(m));
        host.act({ ok: true, message: `Ø ${m.diameter} ${material} liegt wieder im Lager.` });
      }));
      right.append(row);
    }
    right.append(el('div', 'pc-dim', `Das Material an der Maschine nehmen alle gebuchten Aufträge aus ${material}, die ab Ø ${formatDecimal(max, 1)} passen. Zum Ändern legst du es zurück und buchst ein anderes.`));
    const fitting = game.materials.items.filter((i) => i.materialId === part.material && i.diameter >= max).sort((a, b) => a.diameter - b.diameter || b.length - a.length);
    const list = fitting.map((i) => {
      const through = i.diameter <= bore;
      const each = partsFromPiece(part, i.length, through);
      const key = `${order.id}:${i.id}`;
      const suggestion = each > 1 ? Math.min(i.count, Math.ceil((order.quantity - order.parts.length) / each)) : Math.min(i.count, order.quantity - order.parts.length);
      const input = textInput(counts.get(key) ?? String(Math.max(1, suggestion)), (v) => counts.set(key, v), 26);
      const pick = uiButton('An Maschine buchen', () => {
        const count = parseDecimal(counts.get(key) ?? input.value) ?? Number.NaN;
        counts.delete(key);
        host.act(game.assignMaterial(order.id, i.id, count));
      }, 'go');
      const cell = el('span', 'pc-row nowrap');
      cell.append(input, pick);
      const note = each === 0 ? 'zu kurz' : `ca. ${each} Stk.`;
      return [`Ø ${i.diameter}`, finishCell(i.finish), `${formatDecimal(i.length, 1)} mm`, String(i.count), through ? 'Spindel' : 'Futter', el('span', each === 0 ? 'pc-bad' : 'pc-dim', note), cell];
    });
    right.append(el('div', 'pc-sub', 'Im Lager'), table(['Ø', 'Oberfläche', 'Länge', 'Bestand', 'Spannart', 'Ausbringung', 'Menge'], list, `Kein Bestand: ${material} ab Ø ${formatDecimal(max, 1)}.`));
    const buy = el('div', 'pc-row');
    buy.append(uiButton(`Bedarf bestellen: ${material} Ø ${usualDiameter(part)}`, () => host.buyMaterial(part.material, usualDiameter(part))));
    right.append(buy, el('div', 'pc-dim', `Größter Fertig-Ø ${formatDecimal(max, 1)} mm · Spindeldurchlass Ø ${bore} mm`));
  });
  right.append(...feasibility(game, order, host));
  return box;
}

/** Alles, was an der Maschine liegt, unabhängig vom Auftrag: zum Nachsehen und Zurücklegen */
export function machineStockView(game: Game, act: (result: { ok: boolean; message: string }) => void): HTMLElement {
  const box = el('div');
  for (const slot of game.machines) box.append(game.on(slot, () => slotStockView(game, slot, act)));
  return box;
}

function slotStockView(game: Game, slot: Game['machines'][number], act: (result: { ok: boolean; message: string }) => void): HTMLElement {
  const box = el('div');
  const machine = slot.label;
  game.adoptSupply();
  box.append(el('div', 'pc-sub', `An ${machine}`));
  const rows = game.machineStock.map((m) => {
    const material = findMaterial(m.materialId)?.name ?? m.materialId;
    const pieces = m.pieces.map((p) => `${p.count} × ${formatDecimal(p.length, 1)} mm`).join(', ');
    const users = game.bookedHere.filter((o) => {
      const part = findPart(o.partId);
      return part && part.material === m.materialId && m.diameter >= partMaxDiameter(part);
    }).map((o) => o.number);
    const back = uiButton('Zurück ins Lager', () => {
      game.on(slot, () => game.returnStock(m));
      act({ ok: true, message: `${material} Ø ${m.diameter} liegt wieder im Lager.` });
    });
    return [material, `Ø ${m.diameter}`, finishCell(m.finish), supplyCount(m) > 0 ? pieces : 'steckt in der Maschine', users.length > 0 ? users.join(', ') : 'kein Auftrag', back];
  });
  box.append(table(['Werkstoff', 'Ø', 'Oberfläche', 'Stücke', 'für', ''], rows, 'An der Maschine liegt kein Material.'));
  return box;
}

export const ORDER_CSS = `
.pc-row.nowrap { flex-wrap:nowrap; }
.pc-mail-cols { display:grid; grid-template-columns:200px 1fr; gap:8px; }
.pc-mail-list { display:flex; flex-direction:column; gap:2px; }
.pc-mail { display:grid; grid-template-columns:1fr auto; gap:0 4px; padding:3px 5px; text-align:left; font:inherit; color:inherit; background:#f2efe8;
  border:1px solid #d8d2c4; border-left:3px solid #c9c2b4; border-radius:3px; cursor:pointer; }
.pc-mail:hover { background:#fff7d6; }
.pc-mail.unread { border-left-color:#e0503c; background:#fffdf6; }
.pc-mail.unread b { color:#b8321f; }
.pc-mail.on { background:#dff3ef; border-left-color:#3fbfb0; }
.pc-mail-subject { grid-column:1 / 3; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pc-tag { grid-column:1 / 3; justify-self:start; padding:0 4px; border-radius:3px; background:#d9d4c8; font-size:8px; line-height:10px; }
.pc-tag.anfrage { background:#f2c230; }
.pc-tag.angenommen, .pc-tag.maschine { background:#bfe6df; }
.pc-tag.fertig { background:#c6f0b5; }
.pc-mail-title { font-size:11px; line-height:14px; font-weight:bold; }
.pc-mail-text { white-space:pre-line; margin:4px 0; padding:4px 6px; background:#f7f5ef; border-radius:3px; }
.pc-drawing svg { display:block; width:100%; max-width:330px; border:1px solid #c9c2b4; background:#fff; }
.ws-quests { position:absolute; right:4px; top:24px; width:150px; display:flex; flex-direction:column; gap:4px; pointer-events:none; }
.ws-quest { padding:3px 6px 4px; color:#f4efe6; background:#2b1f16e6; border:1px solid #8a5a34; border-left:3px solid #f2c230; border-radius:4px; box-shadow:0 2px 4px #00000080; }
.ws-quest.late { border-left-color:#e0503c; }
.ws-quest.fertig { border-left-color:#7ccf6a; }
.ws-quest.lesson { border-left-color:#7ccf6a; }
.ws-quest.maschine { border-left-color:#3fbfb0; }
.ws-quest-head { display:flex; justify-content:space-between; gap:4px; color:#e0b98a; font-size:8px; line-height:9px; }
.ws-quest b { display:block; font-size:9px; line-height:11px; }
.ws-quest .due { color:#bdb7ae; }
.ws-quest.late .due { color:#ff9d8c; font-weight:bold; }
.ws-quest .state { color:#9fe0d6; }
.ws-quests-title { align-self:flex-end; padding:0 6px; color:#f2c230; font-weight:bold; }
`;
