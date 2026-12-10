import { dropdown } from './dropdown';
import { slotOf } from '../cnc/toolTable';
import { wearState } from '../cnc/wear';
import { formatDecimal, parseDecimal } from '../core/decimal';
import type { Game } from '../core/game';
import type { StockItem } from '../core/materialStore';
import { plateType, productPlate, type PlateType } from '../core/toolStore';
import { findMaterial } from '../data/materials';
import { BAR_FINISHES, finishOf, type BarFinish } from '../data/barFinishes';
import { RACK_CAPACITY, RACK_LENGTH } from '../data/prices';
import { TOOL_PRODUCTS } from '../data/toolShop';
import { el } from './dom';
import { toolIcon } from './toolIcons';

/** Bestandslisten, die im ERP am PC und direkt am Regal bzw. Werkzeugwagen gleich aussehen. */

export function uiButton(label: string, action: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', `ws-btn ${cls}`, label);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
}

export function table(headers: readonly string[], rows: readonly (readonly (string | Node)[])[], empty: string): HTMLElement {
  if (rows.length === 0) return el('div', 'pc-empty', empty);
  const t = el('table', 'pc-table');
  const head = el('tr');
  for (const h of headers) head.append(el('th', undefined, h));
  t.append(head);
  for (const row of rows) {
    const tr = el('tr');
    for (const cell of row) {
      const td = el('td');
      td.append(cell);
      tr.append(td);
    }
    t.append(tr);
  }
  return t;
}

export function field(label: string, input: HTMLElement, unit = ''): HTMLElement {
  const row = el('label', 'pc-field');
  row.append(el('span', undefined, label), input, el('span', 'pc-unit', unit));
  return row;
}

export function textInput(value: string, onInput: (v: string) => void, width = 60): HTMLInputElement {
  const i = el('input', 'pc-input');
  i.type = 'text';
  i.spellcheck = false;
  i.autocomplete = 'off';
  i.value = value;
  i.style.width = `${width}px`;
  i.addEventListener('input', () => onInput(i.value));
  return i;
}

export function selectInput(options: readonly (readonly [string, string])[], value: string, onChange: (v: string) => void): HTMLButtonElement {
  return dropdown(options.map(([v, label]) => ({ value: v, label })), value, onChange, 'pc-input');
}

const mm = (v: number) => `${formatDecimal(v, 1)} mm`;

/** „gezogen · h9 · Ra 1,6“: Lieferzustand mit Toleranz und Rauheit des Mantels */
export function finishText(value: BarFinish | undefined): string {
  const f = BAR_FINISHES[finishOf(value)];
  return `${f.name} · ${f.tolerance} · Ra ${formatDecimal(f.ra, 1)}`;
}

/** Lieferzustand als Tabellenzelle; gewalzt ist rot, weil die Fläche immer überdreht werden muss */
export function finishCell(value: BarFinish | undefined): HTMLElement {
  const finish = finishOf(value);
  const cell = el('span', finish === 'gewalzt' ? 'pc-bad' : undefined, finishText(finish));
  cell.title = BAR_FINISHES[finish].description;
  return cell;
}

/** „Sägen“ im Formular: Das Tutorial markiert ihn über data-saw */
function sawButton(action: () => void): HTMLButtonElement {
  const b = uiButton('Sägen', action, 'go');
  b.dataset.saw = 'go';
  return b;
}

/** Säge-Formular zu einem Stück */
function sawForm(game: Game, item: StockItem, done: (message: string, ok: boolean) => void): HTMLElement {
  const box = el('div', 'pc-card');
  let length = '45';
  let count = '1';
  const info = el('div', 'pc-dim');
  const update = () => {
    const l = parseDecimal(length);
    info.textContent = l === null ? '' : `Aus ${mm(item.length)} gehen höchstens ${game.materials.piecesFrom(item.length, l)} Stück (2 mm Verlust und 2 min je Schnitt).`;
  };
  const row = el('div', 'pc-row');
  row.append(
    field('Länge', textInput(length, (v) => { length = v; update(); }, 40), 'mm'),
    field('Stück', textInput(count, (v) => { count = v; }, 30)),
    sawButton(() => {
      const result = game.sawBlanks(item.id, parseDecimal(length) ?? Number.NaN, parseDecimal(count) ?? Number.NaN);
      done(result.message, result.ok);
    }),
    uiButton('Abbrechen', () => done('', true)),
  );
  box.append(el('b', undefined, `Sägen: ${findMaterial(item.materialId)?.name} Ø ${item.diameter} × ${mm(item.length)}, ${BAR_FINISHES[finishOf(item.finish)].name}`), row, info);
  update();
  return box;
}

/**
 * Materialbestand mit Suche und Säge. Zeichnet sich selbst neu; `buy` zeigt den Kauf-Link
 * (nur am PC).
 */
export function materialView(game: Game, options: { buy?: (materialId: string, diameter: number) => void; changed: () => void }): HTMLElement {
  const root = el('div');
  let search = '';
  let sawing: number | null = null;
  let note = '';
  let good = true;
  const list = el('div');
  const draw = () => {
    const items = game.materials.search(search);
    const rows = items.map((i) => {
      const m = findMaterial(i.materialId);
      const actions = el('span', 'pc-row');
      const saw = uiButton('Sägen', () => { sawing = i.id; note = ''; draw(); });
      // Werkstoff und Ø, damit das Tutorial die richtige Stange zeigt
      saw.dataset.stock = `${i.materialId}|${i.diameter}`;
      actions.append(saw);
      if (options.buy) actions.append(uiButton('Bestellen', () => options.buy!(i.materialId, i.diameter)));
      return [m?.name ?? i.materialId, m?.number ?? '', m?.group ?? '', `Ø ${i.diameter}`, finishCell(i.finish), i.end ? `${mm(i.length)}, Ende bearbeitet` : mm(i.length), String(i.count), actions];
    });
    const nodes: Node[] = [table(['Werkstoff', 'Werkstoff-Nr.', 'Gruppe', 'Ø', 'Oberfläche', 'Länge', 'Bestand', ''], rows, search ? 'Kein Bestand gefunden.' : 'Kein Bestand.')];
    const item = game.materials.items.find((i) => i.id === sawing);
    if (item) {
      nodes.unshift(sawForm(game, item, (message, ok) => {
        note = message;
        good = ok;
        if (ok) sawing = null;
        options.changed();
        draw();
      }));
    }
    if (note) nodes.unshift(el('div', good ? 'pc-good' : 'pc-bad', note));
    const open = game.materials.deliveries;
    if (open.length > 0) {
      nodes.push(el('div', 'pc-sub', 'Offene Bestellungen'), table(['Werkstoff', 'Ø', 'Oberfläche', 'Länge', 'Menge', 'Liefertermin'],
        open.map((d) => [findMaterial(d.materialId)?.name ?? d.materialId, `Ø ${d.diameter}`, finishCell(d.finish), mm(d.length), String(d.count), `Tag ${d.day}, 06:00 Uhr`]), ''));
    }
    list.replaceChildren(...nodes);
  };
  const bar = el('div', 'pc-row');
  const input = textInput('', (v) => { search = v; draw(); }, 140);
  input.placeholder = 'z. B. C45 30';
  bar.append(field('Suchen', input), el('span', 'pc-dim', `Regalbelegung ${game.materials.rackCount} / ${RACK_CAPACITY} (Längen ab ${RACK_LENGTH} mm)`));
  root.append(bar, list);
  draw();
  return root;
}

/** Alle Plattensorten: eigene Werkzeuge und Sortiment */
export function allPlateTypes(game: Game): PlateType[] {
  const types = new Map<string, PlateType>();
  for (const p of TOOL_PRODUCTS) {
    const t = productPlate(p);
    if (t) types.set(t.key, t);
  }
  for (const tool of game.session.toolTable.tools) {
    const t = plateType(tool);
    if (t) types.set(t.key, t);
  }
  return [...types.values()];
}

/** Werkzeuge mit Ort und Verschleiß, dazu die Ersatzplatten */
export function toolView(game: Game): HTMLElement {
  const root = el('div');
  const { toolTable } = game.session;
  const rows = toolTable.tools.map((t) => {
    const name = el('span', 'pc-row');
    name.append(toolIcon(t), el('span', undefined, t.id));
    const slot = slotOf(toolTable, t.id);
    const percent = `${Math.round(t.wear * 100)} %`;
    const state = t.broken ? el('span', 'pc-bad', 'gebrochen') : el('span', wearState(t.wear) === 'gut' ? undefined : 'pc-bad', percent);
    const type = plateType(t);
    return [name, t.label, slot === null ? 'Werkzeugwagen' : `${game.session.machine.shortName}, Platz ${slot}`, state, type ? String(game.plateCount(type.key)) : '–'];
  });
  root.append(table(['Werkzeug-Nr.', 'Bezeichnung', 'Lagerort', 'Verschleiß', 'Ersatzplatten'], rows, 'Kein Bestand.'));
  const plates = allPlateTypes(game).filter((t) => game.plateCount(t.key) > 0);
  root.append(el('div', 'pc-sub', 'Ersatzplatten'), table(['Bezeichnung', 'Bestand'], plates.map((t) => [t.label, String(game.plateCount(t.key))]), 'Kein Bestand.'));
  return root;
}
