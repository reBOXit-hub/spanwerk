import { PALETTE as P } from '../art/palette';
import { el } from './dom';

/**
 * Eigene Auswahlliste statt <select>. Die Liste des Browsers kennt die Vergrößerung des Spiels nicht:
 * Sie war winzig und schnitt lange Einträge ab. Diese Liste wird im selben (hochskalierten) Bereich
 * gezeichnet wie die Maske, zeigt jeden Eintrag ganz und markiert die aktuelle Wahl.
 *
 * Bedienung: Klick, Leertaste oder Alt+↓ öffnet; ↑/↓ wählen, Enter oder Leertaste übernimmt, Esc schließt.
 * Bei geschlossener Liste wechseln ↑/↓ direkt den Wert. Der Knopf trägt den Wert in `value` wie ein <select>.
 */
export interface DropdownOption {
  value: string;
  label: string;
  /** kürzerer Text für den geschlossenen Knopf, wenn der Platz knapp ist */
  short?: string;
}

const CSS = `
.dd-trigger { display:flex; align-items:center; gap:2px; text-align:left; cursor:pointer; overflow:hidden; }
.dd-trigger .dd-text { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dd-trigger .dd-arrow { flex:none; display:flex; align-items:center; justify-content:center; width:8px; height:100%;
  margin-right:-2px; border-left:1px solid #00000033; font-size:6px; color:${P.night}; opacity:0.75; }
.dd-trigger:disabled { cursor:default; }
.dd-trigger.dt-input:not(:disabled), .dd-trigger.pc-input:not(:disabled) { background:linear-gradient(180deg, #ffffff, #e8e3d6); }
.dd-trigger.dt-input:not(:disabled):hover, .dd-trigger.pc-input:not(:disabled):hover { background:linear-gradient(180deg, #fffdf2, #f3e6b8); }
.dd-trigger.dt-input:focus:not(:disabled), .dd-trigger.dd-open:not(:disabled) { background:${P.warnYellow}; border-color:${P.warnYellow}; }
.dd-trigger.pc-input:focus:not(:disabled) { background:#fff7d6; }
.dd-trigger:disabled .dd-arrow { opacity:0.3; }
.dd-trigger.dd-open .dd-arrow { transform:rotate(180deg); border-left:none; border-right:1px solid #00000033; }
.dd-list { position:absolute; z-index:60; pointer-events:auto; min-width:60px; max-height:130px; overflow-y:auto; padding:1px;
  font-family:inherit; font-size:8.5px; line-height:11px; color:${P.night}; background:#fbf8f0;
  border:1px solid ${P.night}; border-radius:2px; box-shadow:0 0 0 1px ${P.warnYellow}, 0 4px 10px #000000a0; }
.dd-option { display:flex; align-items:center; gap:3px; padding:1px 6px 1px 2px; white-space:nowrap; cursor:pointer; border-radius:1px; }
.dd-option .dd-check { width:7px; flex:none; text-align:center; color:${P.woodDark}; }
.dd-option.dd-active { background:${P.warnYellow}; }
.dd-option.dd-chosen { font-weight:bold; }
`;

let styled = false;
function ensureStyle(): void {
  if (styled || typeof document === 'undefined') return;
  styled = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
}

/** Die hochskalierte Ebene (transform: scale) um ein Element und ihr Maßstab */
function scaledLayer(node: HTMLElement): { layer: HTMLElement; scale: number } {
  for (let p = node.parentElement; p; p = p.parentElement) {
    const transform = getComputedStyle(p).transform;
    if (transform && transform !== 'none' && p.offsetWidth > 0) {
      return { layer: p, scale: p.getBoundingClientRect().width / p.offsetWidth };
    }
  }
  return { layer: document.body, scale: 1 };
}

let openList: { close: () => void; owner: HTMLButtonElement } | null = null;

/** Offene Liste schließen (etwa wenn eine Ansicht neu gezeichnet wird) */
export function closeDropdowns(): void {
  openList?.close();
}

export type DropdownButton = HTMLButtonElement & { dropdownOptions: readonly DropdownOption[] };

function labelOf(options: readonly DropdownOption[], value: string): DropdownOption | undefined {
  return options.find((o) => o.value === value);
}

/** Zeigt einen neuen Wert im Knopf an, ohne onChange auszulösen */
export function setDropdownValue(button: DropdownButton, value: string): void {
  button.value = value;
  const option = labelOf(button.dropdownOptions, value);
  const text = button.querySelector('.dd-text');
  if (text) text.textContent = option ? (option.short ?? option.label) : value;
  button.title = option?.label ?? '';
}

export function dropdown(
  options: readonly DropdownOption[],
  value: string,
  onChange: (value: string) => void,
  className = 'dt-input',
): DropdownButton {
  ensureStyle();
  const button = el('button', `${className} dd-trigger`) as DropdownButton;
  button.type = 'button';
  button.dropdownOptions = options;
  button.setAttribute('aria-haspopup', 'listbox');
  button.append(el('span', 'dd-text'), el('span', 'dd-arrow', '▼'));
  setDropdownValue(button, value);

  const choose = (next: string) => {
    if (next === button.value) return;
    setDropdownValue(button, next);
    onChange(next);
  };
  const step = (dir: 1 | -1) => {
    const i = options.findIndex((o) => o.value === button.value);
    const next = options[Math.min(options.length - 1, Math.max(0, i + dir))];
    if (next) choose(next.value);
  };

  const open = () => {
    if (button.disabled || openList?.owner === button) return;
    closeDropdowns();
    const { layer, scale } = scaledLayer(button);
    const list = el('div', 'dd-list');
    list.setAttribute('role', 'listbox');
    let active = Math.max(0, options.findIndex((o) => o.value === button.value));
    const rows = options.map((o, i) => {
      const row = el('div', `dd-option${o.value === button.value ? ' dd-chosen' : ''}`);
      row.setAttribute('role', 'option');
      row.append(el('span', 'dd-check', o.value === button.value ? '✔' : ''), el('span', undefined, o.label));
      row.addEventListener('pointerenter', () => mark(i));
      row.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
        choose(o.value);
      });
      list.append(row);
      return row;
    });
    const mark = (i: number) => {
      active = i;
      rows.forEach((row, k) => row.classList.toggle('dd-active', k === i));
      rows[i]?.scrollIntoView({ block: 'nearest' });
    };

    // unter dem Knopf, oder darüber, wenn unten kein Platz ist
    const b = button.getBoundingClientRect();
    const l = layer.getBoundingClientRect();
    const left = (b.left - l.left) / scale;
    const top = (b.bottom - l.top) / scale;
    const height = layer === document.body ? window.innerHeight : layer.offsetHeight;
    list.style.left = `${left}px`;
    list.style.minWidth = `${b.width / scale}px`;
    layer.append(list);
    const listHeight = list.offsetHeight;
    list.style.top = top + listHeight > height - 2 && (b.top - l.top) / scale > listHeight ? `${(b.top - l.top) / scale - listHeight}px` : `${top}px`;
    const width = layer === document.body ? window.innerWidth : layer.offsetWidth;
    if (left + list.offsetWidth > width - 2) list.style.left = `${Math.max(2, width - 2 - list.offsetWidth)}px`;
    mark(active);
    button.classList.add('dd-open');
    button.setAttribute('aria-expanded', 'true');

    const outside = (event: PointerEvent) => {
      if (!list.contains(event.target as Node) && event.target !== button && !button.contains(event.target as Node)) close();
    };
    const keys = (event: KeyboardEvent) => {
      if (!button.isConnected) {
        close();
        return;
      }
      const handled = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'];
      if (!handled.includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === 'ArrowDown') mark(Math.min(rows.length - 1, active + 1));
      else if (event.key === 'ArrowUp') mark(Math.max(0, active - 1));
      else if (event.key === 'Home') mark(0);
      else if (event.key === 'End') mark(rows.length - 1);
      else if (event.key === 'Enter' || event.key === ' ') {
        const chosen = options[active];
        close();
        if (chosen) choose(chosen.value);
      } else close();
    };
    const close = () => {
      list.remove();
      button.classList.remove('dd-open');
      button.setAttribute('aria-expanded', 'false');
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('resize', close);
      if (openList?.owner === button) openList = null;
    };
    window.addEventListener('pointerdown', outside, true);
    // vor allen anderen Tastenhändlern, solange die Liste offen ist
    window.addEventListener('keydown', keys, true);
    window.addEventListener('resize', close);
    openList = { close, owner: button };
  };

  button.addEventListener('click', () => (openList?.owner === button ? closeDropdowns() : open()));
  button.addEventListener('keydown', (event) => {
    if (openList?.owner === button) return;
    if (event.key === ' ' || event.key === 'F4' || (event.altKey && event.key === 'ArrowDown')) {
      event.preventDefault();
      event.stopPropagation();
      open();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      step(event.key === 'ArrowDown' ? 1 : -1);
    }
  });
  return button;
}
