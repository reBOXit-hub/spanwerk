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

/** Kurz als Schild an der Maschine: Titel, Stand und Leiste, die Zahlen stehen daneben */
export function progressTag(p: OrderProgress, title: string): HTMLElement[] {
  const head = el('div', 'op-head');
  head.append(el('b', undefined, title), el('b', undefined, `${p.done} von ${p.quantity} fertig`));
  return [head, progressBar(p), el('div', 'op-tag-text', `${progressText(p)}${p.scrap > 0 ? ` · ${p.scrap} Ausschuss` : ''}`)];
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
.mc-order { position:absolute; left:10px; top:20px; width:170px; z-index:2; padding:2px 4px; pointer-events:auto;
  background:#14110fd9; border:1px solid #f2c230; border-radius:2px; color:#f4efe6; font-size:8px; line-height:10px; }
.mc-order[hidden], .mc-order.covered { display:none; }
.op-tag-text { color:#c8c0b4; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.mc-choices { display:flex; flex-direction:column; gap:2px; margin-bottom:3px; }
.mc-choice { display:flex; justify-content:space-between; gap:6px; padding:2px 5px; font:inherit; text-align:left; cursor:pointer;
  color:#f4efe6; background:#14110f; border:1px solid #5c6670; border-radius:3px; }
.mc-choice:hover { border-color:#f2c230; }
.mc-choice.on { color:#14110f; background:#f2c230; border-color:#f2c230; }
`;
