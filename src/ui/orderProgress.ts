import type { OrderProgress } from '../core/game';
import { el } from './dom';

/** Fortschritt eines Auftrags: eine Leiste mit einem Abschnitt je Zustand, dazu die Zahlen. */

type State = 'done' | 'bench' | 'half' | 'machine' | 'open';

const STATES: readonly { id: State; label: string; short: string }[] = [
  { id: 'done', label: 'komplett fertig', short: 'fertig' },
  { id: 'bench', label: 'am Messplatz', short: 'Messplatz' },
  { id: 'half', label: '1. Spannung', short: 'halbfertig' },
  { id: 'machine', label: 'in der Maschine', short: 'Maschine' },
  { id: 'open', label: 'noch offen', short: 'offen' },
];

export function progressBar(p: OrderProgress): HTMLElement {
  const bar = el('div', 'op-bar');
  for (const s of STATES) {
    if (p[s.id] === 0) continue;
    const part = el('div', `op-${s.id}`);
    part.style.flexGrow = String(p[s.id]);
    part.title = `${p[s.id]} ${s.label}`;
    bar.append(part);
  }
  return bar;
}

/** Kurz für die Werkstatt: nur was es gerade gibt */
export function progressText(p: OrderProgress): string {
  return STATES.filter((s) => p[s.id] > 0).map((s) => `${p[s.id]} ${s.short}`).join(' · ');
}

/** Ausführlich für die Maschine: jeder Zustand mit Farbe und Zahl */
export function progressPanel(p: OrderProgress, title: string): HTMLElement[] {
  const head = el('div', 'op-head');
  head.append(el('b', undefined, title), el('b', undefined, `${p.done} von ${p.quantity}`));
  const list = el('div', 'op-list');
  for (const s of STATES) {
    const row = el('div', p[s.id] === 0 ? 'op-row none' : 'op-row');
    row.append(el('i', `op-${s.id}`), el('span', undefined, s.label), el('b', undefined, String(p[s.id])));
    list.append(row);
  }
  const scrap = el('div', p.scrap === 0 ? 'op-row none' : 'op-row');
  scrap.append(el('i', 'op-scrap'), el('span', undefined, 'Ausschuss'), el('b', undefined, String(p.scrap)));
  list.append(scrap);
  return [head, progressBar(p), list];
}

export const PROGRESS_CSS = `
.op-bar { display:flex; gap:1px; height:7px; margin:2px 0; padding:1px; background:#14110f; border:1px solid #5c6670; }
.op-bar div { min-width:3px; }
.op-done { background:#7ccf6a; }
.op-bench { background:#b58ee0; }
.op-half { background:#f2c230; }
.op-machine { background:#3fbfb0; }
.op-open { background:#4a4f55; }
.op-scrap { background:#e0503c; }
.op-head { display:flex; justify-content:space-between; gap:4px; white-space:nowrap; color:#f2c230; }
.op-head b:first-child { overflow:hidden; text-overflow:ellipsis; }
.op-list { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:0 8px; }
.op-row { display:grid; grid-template-columns:6px minmax(0,1fr) auto; gap:3px; align-items:center; white-space:nowrap; }
.op-row i { width:6px; height:6px; }
.op-row.none { opacity:0.45; }
.op-row span { overflow:hidden; }
.mc-display { display:flex; flex-direction:column; }
.mc-sub { flex:1; min-height:0; overflow-y:auto; scrollbar-width:thin; }
.mc-display.bench .mc-sub { flex:none; overflow:visible; }
.mc-order { flex:none; margin:2px -4px -3px; padding:2px 4px 3px; background:#14110f; border-top:1px solid #f2c230; color:#f4efe6; }
.mc-order[hidden], .mc-display.bench .mc-order { display:none; }
.mc-choices { display:flex; flex-direction:column; gap:2px; margin-bottom:3px; }
.mc-choice { display:flex; justify-content:space-between; gap:6px; padding:2px 5px; font:inherit; text-align:left; cursor:pointer;
  color:#f4efe6; background:#14110f; border:1px solid #5c6670; border-radius:3px; }
.mc-choice:hover { border-color:#f2c230; }
.mc-choice.on { color:#14110f; background:#f2c230; border-color:#f2c230; }
`;
