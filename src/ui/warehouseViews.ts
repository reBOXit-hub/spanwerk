import { slotOf } from '../cnc/toolTable';
import { wearState } from '../cnc/wear';
import { formatDecimal, parseDecimal } from '../core/decimal';
import type { Game } from '../core/game';
import type { StockItem } from '../core/materialStore';
import { plateType, productPlate, type PlateType } from '../core/toolStore';
import { findMaterial } from '../data/materials';
import { BLANK_LENGTH, RACK_CAPACITY } from '../data/prices';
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

export function selectInput(options: readonly (readonly [string, string])[], value: string, onChange: (v: string) => void): HTMLSelectElement {
  const s = el('select', 'pc-input');
  for (const [v, text] of options) {
    const o = el('option', undefined, text);
    o.value = v;
    s.append(o);
  }
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  return s;
}

const mm = (v: number) => `${formatDecimal(v, 1)} mm`;

/** Säge-Formular zu einer Stange */
function sawForm(game: Game, item: StockItem, done: (message: string, ok: boolean) => void): HTMLElement {
  const box = el('div', 'pc-card');
  let length = '45';
  let count = '1';
  const info = el('div', 'pc-dim');
  const update = () => {
    const l = parseDecimal(length);
    info.textContent = l === null ? '' : `Aus ${mm(item.length)} gehen höchstens ${game.materials.piecesPerBar(item.length, l)} Stück (2 mm Verlust und 2 min je Schnitt).`;
  };
  const row = el('div', 'pc-row');
  row.append(
    field('Länge', textInput(length, (v) => { length = v; update(); }, 40), 'mm'),
    field('Stück', textInput(count, (v) => { count = v; }, 30)),
    uiButton('Sägen', () => {
      const result = game.sawBlanks(item.id, parseDecimal(length) ?? Number.NaN, parseDecimal(count) ?? Number.NaN);
      done(result.message, result.ok);
    }, 'go'),
    uiButton('Abbrechen', () => done('', true)),
  );
  box.append(el('b', undefined, `Scheiben sägen: ${findMaterial(item.materialId)?.name} Ø ${item.diameter} (${BLANK_LENGTH.min}–${BLANK_LENGTH.max} mm)`), row, info);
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
      if (i.form === 'stange') actions.append(uiButton('Sägen', () => { sawing = i.id; note = ''; draw(); }));
      if (options.buy) actions.append(uiButton('Nachkaufen', () => options.buy!(i.materialId, i.diameter)));
      return [m?.name ?? i.materialId, m?.group ?? '', `Ø ${i.diameter}`, i.form === 'stange' ? 'Stange' : 'Scheibe', mm(i.length), `${i.count} Stück`, actions];
    });
    const nodes: Node[] = [table(['Werkstoff', 'Gruppe', 'Ø', 'Form', 'Länge', 'Bestand', ''], rows, search ? 'Nichts davon auf Lager.' : 'Das Lager ist leer.')];
    const item = game.materials.items.find((i) => i.id === sawing && i.form === 'stange');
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
      nodes.push(el('div', 'pc-sub', 'Unterwegs'), table(['Werkstoff', 'Ø', 'Form', 'Länge', 'Menge', 'Lieferung'],
        open.map((d) => [findMaterial(d.materialId)?.name ?? d.materialId, `Ø ${d.diameter}`, d.form === 'stange' ? 'Stange' : 'Scheibe', mm(d.length), `${d.count} Stück`, `Tag ${d.day}, 6 Uhr`]), ''));
    }
    list.replaceChildren(...nodes);
  };
  const bar = el('div', 'pc-row');
  const input = textInput('', (v) => { search = v; draw(); }, 140);
  input.placeholder = 'z. B. C45 30';
  bar.append(field('Suchen', input), el('span', 'pc-dim', `Regal: ${game.materials.barCount} von ${RACK_CAPACITY} Stangen`));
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
    return [name, t.label, slot === null ? 'Magazin' : `DL 180, Platz ${slot}`, state, type ? `${game.plateCount(type.key)} Platten` : '–'];
  });
  root.append(table(['Werkzeug', 'Ausführung', 'Ort', 'Verschleiß', 'Ersatz'], rows, 'Keine Werkzeuge.'));
  const plates = allPlateTypes(game).filter((t) => game.plateCount(t.key) > 0);
  root.append(el('div', 'pc-sub', 'Ersatzplatten'), table(['Platte', 'Bestand'], plates.map((t) => [t.label, `${game.plateCount(t.key)} Stück`]), 'Keine Ersatzplatten im Lager.'));
  return root;
}
