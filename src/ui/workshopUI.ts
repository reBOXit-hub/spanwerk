import { PALETTE as P } from '../art/palette';
import type { GameSpeed } from '../core/clock';
import { formatMoney } from '../core/economy';
import type { Game } from '../core/game';
import { standingOf } from '../core/standing';
import { chapterLabel, chapterProgress, chapterTitle } from '../core/chapters';
import { workshopTip } from '../core/tips';
import type { PcView } from '../core/tutorial';
import { findCustomer } from '../data/customers';
import { MAIN_LESSONS } from '../data/lessons';
import { findPart } from '../data/parts';
import { el } from './dom';
import { actionKey } from './keyBindings';
import { dueText } from './orderViews';
import { PROGRESS_CSS, progressBar, progressText } from './orderProgress';
import { UPKEEP_CSS } from './upkeepView';
import { THEME_CSS } from './theme';
import { PcBrowser, PC_CSS } from './pcBrowser';
import { tipsAllowed } from './playSession';

/** Anzeigen und Fenster der Werkstatt als HTML über dem Spielbild (interne Pixel, 640 × 360). */

const CSS = `
.ws-root { position:absolute; width:640px; height:360px; transform-origin:0 0; pointer-events:none;
  font-family:monospace; font-size:8px; line-height:10px; color:${P.white}; user-select:none; }
.ws-root * { box-sizing:border-box; }
.ws-root[hidden] { display:none; }
.ws-bar { position:absolute; left:0; top:0; width:640px; height:18px; padding:0 6px; display:flex; align-items:center; gap:8px;
  background:${P.woodDark}; border-bottom:2px solid ${P.wood}; pointer-events:auto; }
.ws-day { color:${P.woodLight}; white-space:nowrap; }
.ws-clock { font-size:12px; font-weight:bold; color:${P.warnYellow}; min-width:40px; }
.ws-clock.late { color:${P.alarm}; }
.ws-money { margin-left:auto; font-size:12px; font-weight:bold; color:${P.ok}; white-space:nowrap; }
.ws-money.minus { color:${P.alarm}; }
.ws-btn { font:inherit; font-size:8px; line-height:9px; padding:1px 5px; color:${P.night}; background:${P.concreteLight};
  border:1px solid ${P.white}; border-bottom-color:${P.concrete}; border-right-color:${P.concrete}; cursor:pointer; white-space:nowrap; }
.ws-btn:hover:not(:disabled) { background:${P.warnYellow}; }
.ws-btn.on { background:${P.coolant}; }
.ws-speeds { display:flex; gap:2px; }
.ws-labels { position:absolute; inset:0; overflow:hidden; }
.ws-label { position:absolute; transform:translate(-100%, -100%); padding:0 3px; white-space:nowrap; color:${P.white};
  background:${P.night}d9; border:1px solid ${P.machineGrey}; }
.ws-label.gruen { border-color:${P.ok}; }
.ws-label.gelb { border-color:${P.warnYellow}; }
.ws-label.rot { border-color:${P.alarm}; }
.ws-progress { height:3px; margin:1px 0; background:${P.machineGrey}; }
.ws-progress div { height:100%; background:${P.ok}; }
.ws-hint { position:absolute; left:50%; bottom:0; transform:translateX(-50%); padding:1px 8px; white-space:nowrap;
  background:${P.night}d9; border:1px solid ${P.wood}; border-bottom:0; }
.ws-hint b { color:${P.warnYellow}; }
.ws-window { position:absolute; left:190px; top:110px; width:260px; pointer-events:auto; color:${P.night}; background:${P.white};
  border:2px solid ${P.woodDark}; box-shadow:0 0 0 2px ${P.wood}; }
.ws-window-title { padding:2px 6px; color:${P.white}; background:${P.woodDark}; font-weight:bold; }
.ws-window-body { padding:6px; }
.ws-toast { position:absolute; left:50%; top:24px; transform:translateX(-50%); padding:2px 8px; color:${P.night}; background:${P.white};
  border:1px solid ${P.woodDark}; white-space:nowrap; }
.ws-toast[hidden] { display:none; }
.ws-row { display:flex; justify-content:space-between; padding:1px 0; border-bottom:1px dotted ${P.concrete}; }
.ws-buttons { display:flex; gap:6px; justify-content:flex-end; padding:0 6px 6px; }
.ws-buttons .ws-btn { padding:3px 8px; border-color:${P.woodDark}; }
.ws-build { position:absolute; left:6px; top:24px; width:170px; padding:4px 6px; pointer-events:auto; color:${P.night}; background:${P.white};
  border:2px solid ${P.woodDark}; box-shadow:0 0 0 2px ${P.wood}; }
.ws-build b { display:block; color:${P.woodDark}; }
.ws-build .ws-btn { margin:2px 2px 0 0; }
.ws-build[hidden] { display:none; }
`;

export interface WorkshopUIHost {
  endShift(): void;
  openMenu(): void;
  /** Baumodus an oder aus */
  toggleBuild(): void;
  /** Noch nicht aufgestelltes Ding in die Hand nehmen */
  place(id: string): void;
}

/** Was die Leiste im Baumodus zeigt */
export interface BuildInfo {
  text: string;
  unplaced: readonly { id: string; label: string }[];
}

export interface WorkshopLabel {
  x: number;
  y: number;
  text: string;
  tone: string;
  progress: number | null;
  /** Pflegebalken der Maschine */
  bars: readonly { label: string; value: number; tone: string }[];
}

export interface WindowButton {
  label: string;
  tone: 'go' | 'stop';
  action(): void;
}

export class WorkshopUI {
  private readonly root = el('div', 'ws-root');
  private readonly style = el('style');
  private readonly day = el('span', 'ws-day');
  private readonly clock = el('span', 'ws-clock');
  private readonly money = el('span', 'ws-money');
  private readonly reputation = el('span', 'ws-rep');
  private readonly chapter = el('span', 'ws-chapter');
  private shownStanding = Number.NaN;
  private readonly speeds = new Map<GameSpeed, HTMLButtonElement>();
  private readonly labels = el('div', 'ws-labels');
  private readonly hint = el('div', 'ws-hint');
  private window: HTMLElement | null = null;
  /** Kennung des offenen Fensters (Platz in der Werkstatt) */
  private windowId: string | null = null;
  private pc: PcBrowser | null = null;
  private readonly toast = el('div', 'ws-toast');
  private toastUntil = 0;
  private readonly quests = el('div', 'ws-quests');
  private questKey = '';
  private readonly tip = el('div', 'ws-tip');
  private tipTime = 0;
  private onClose: (() => void) | null = null;
  private primary: WindowButton | null = null;
  private labelKey = '';
  private hintKey = '';
  private readonly build = el('div', 'ws-build');
  private readonly buildButton: HTMLButtonElement;

  constructor(
    parent: HTMLElement,
    private readonly game: Game,
    private readonly host: WorkshopUIHost,
  ) {
    this.style.textContent = CSS + PC_CSS + PROGRESS_CSS + UPKEEP_CSS + THEME_CSS;
    document.head.appendChild(this.style);
    const bar = el('div', 'ws-bar');
    const speeds = el('div', 'ws-speeds');
    const names: readonly (readonly [GameSpeed, string, string])[] = [[0, '❚❚', 'Zeit anhalten'], [1, '1×', 'normales Tempo'], [2, '2×', 'doppeltes Tempo'], [4, '4×', 'vierfaches Tempo']];
    for (const [speed, label, title] of names) {
      const button = this.button(label, () => this.setSpeed(speed));
      button.title = title;
      this.speeds.set(speed, button);
      speeds.append(button);
    }
    const end = this.button('Feierabend', () => this.host.endShift());
    end.title = 'Den Tag beenden';
    const menu = this.button('☰ Menü', () => this.host.openMenu());
    menu.title = 'Pausenmenü (Esc)';
    this.buildButton = this.button('Bauen', () => this.host.toggleBuild());
    this.buildButton.title = 'Baumodus: Einrichtung umstellen';
    this.buildButton.dataset.build = 'on';
    bar.append(menu, this.day, this.clock, speeds, end, this.buildButton, this.chapter, this.reputation, this.money);
    this.build.hidden = true;
    this.reputation.title = 'Marktstellung: steigt mit pünktlichen, fehlerfreien Lieferungen';
    this.toast.hidden = true;
    this.root.append(this.labels, this.quests, this.tip, this.build, bar, this.hint, this.toast);
    parent.appendChild(this.root);
    this.update();
  }

  destroy(): void {
    this.root.remove();
    this.style.remove();
  }

  setActive(active: boolean): void {
    this.root.hidden = !active;
  }

  sync(left: number, top: number, zoom: number): void {
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
    this.root.style.transform = `scale(${zoom})`;
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const b = el('button', 'ws-btn', label);
    b.type = 'button';
    // Tastatur bleibt bei der Spielfigur
    b.tabIndex = -1;
    b.addEventListener('click', () => {
      b.blur();
      action();
    });
    return b;
  }

  /** Was gerade offen ist (fürs Tutorial) */
  get view(): { window: string | null; pc: PcView | null } {
    return { window: this.window ? (this.windowId ?? 'fenster') : null, pc: this.window && this.pc ? this.pc.view : null };
  }

  setSpeed(speed: GameSpeed): void {
    if (speed === 0 && this.game.speed !== 0) this.game.track('pause');
    this.game.speed = speed;
    this.update();
  }

  /** Kurze Meldung, die von selbst verschwindet */
  tell(text: string): void {
    this.toast.textContent = text;
    this.toast.hidden = false;
    this.toastUntil = performance.now() + 7000;
  }

  update(): void {
    if (!this.toast.hidden && performance.now() > this.toastUntil) this.toast.hidden = true;
    const { clock, economy } = this.game;
    this.day.textContent = `Tag ${clock.day} · ${clock.weekday}`;
    this.clock.textContent = clock.text;
    this.clock.classList.toggle('late', clock.minute >= 15 * 60);
    this.money.textContent = formatMoney(economy.balance);
    const progress = chapterProgress(this.game.tutorial, this.game.orders);
    const label = chapterLabel(progress);
    if (this.chapter.textContent !== label) {
      this.chapter.textContent = label;
      this.chapter.title = chapterTitle(progress);
    }
    const points = this.game.orders.reputation;
    if (points !== this.shownStanding) {
      this.shownStanding = points;
      const standing = standingOf(points);
      const bar = el('i');
      const fill = el('u');
      fill.style.width = `${Math.round(standing.share * 100)}%`;
      bar.append(fill);
      this.reputation.replaceChildren(standing.level.name, bar);
      this.reputation.title = `Marktstellung: ${standing.level.name}${standing.next ? `, ${Math.round(standing.share * 100)} % bis „${standing.next.name}“` : ''}. Sie steigt mit pünktlichen, fehlerfreien Lieferungen.`;
    }
    this.money.classList.toggle('minus', economy.balance < 0);
    for (const [speed, button] of this.speeds) button.classList.toggle('on', speed === this.game.speed);
    this.updateQuests();
    // Heinz überlegt zweimal je Sekunde
    if (performance.now() - this.tipTime > 500) {
      this.tipTime = performance.now();
      const text = tipsAllowed(this.game) ? workshopTip(this.game) : null;
      this.tip.hidden = text === null;
      if (text && this.tip.dataset.text !== text) {
        this.tip.dataset.text = text;
        this.tip.replaceChildren(el('b', undefined, 'Meister Heinz'), el('span', undefined, text));
      }
    }
  }

  /** Aufträge wie Quests am rechten Rand */
  private updateQuests(): void {
    const { orders, clock } = this.game;
    const active = orders.active;
    const paused = this.game.tutorial.paused;
    const key = JSON.stringify([clock.day, paused, active.map((o) => [o.id, o.status, o.begun, this.game.supplyFor(o) !== null, this.game.progress(o)])]);
    if (key === this.questKey) return;
    this.questKey = key;
    const nodes: Node[] = [];
    const lesson = MAIN_LESSONS.find((l) => l.id === paused?.lesson);
    if (lesson) {
      const card = el('div', 'ws-quest lesson');
      const head = el('div', 'ws-quest-head');
      head.append(el('span', undefined, 'Meister Heinz'), el('span', undefined, `${MAIN_LESSONS.indexOf(lesson) + 1}/${MAIN_LESSONS.length}`));
      card.append(head, el('b', undefined, `Tutorial: ${lesson.title}`), el('div', 'state', 'unterbrochen'), el('div', 'due', 'Sprich mit Heinz, dann geht es weiter.'));
      nodes.push(el('div', 'ws-quests-title', 'Tutorial'), card);
    }
    if (active.length > 0) nodes.push(el('div', 'ws-quests-title', 'Aufträge'));
    for (const o of active.slice(0, 7)) {
      const part = findPart(o.partId);
      const late = clock.day > o.dueDay;
      const card = el('div', `ws-quest ${o.status}${late ? ' late' : ''}`);
      const head = el('div', 'ws-quest-head');
      head.append(el('span', undefined, `${o.number} · ${findCustomer(o.customerId)?.name ?? ''}`), el('span', undefined, `${o.parts.length}/${o.quantity}`));
      const progress = this.game.progress(o);
      card.append(head, el('b', undefined, `${o.quantity} × ${part?.name ?? '?'}`), progressBar(progress), el('div', 'op-text', progressText(progress)), el('div', 'state', orders.statusText(o)), el('div', 'due', dueText(o, clock.day)));
      nodes.push(card);
    }
    this.quests.replaceChildren(...nodes);
  }

  setLabels(labels: readonly WorkshopLabel[]): void {
    const key = JSON.stringify(labels);
    if (key === this.labelKey) return;
    this.labelKey = key;
    this.labels.replaceChildren(
      ...labels.map((l) => {
        const box = el('div', `ws-label ${l.tone}`, l.text);
        box.style.left = `${Math.round(l.x)}px`;
        box.style.top = `${Math.round(l.y)}px`;
        if (l.progress !== null) {
          const bar = el('div', 'ws-progress');
          const fill = el('div');
          fill.style.width = `${Math.round(l.progress * 100)}%`;
          bar.append(fill);
          box.append(bar);
        }
        const bars = el('div', 'ws-upkeep');
        for (const b of l.bars) {
          const frame = el('i');
          const fill = el('div', b.tone);
          fill.style.width = `${Math.round(b.value * 100)}%`;
          frame.append(fill);
          bars.append(el('span', undefined, b.label), frame);
        }
        box.append(bars);
        return box;
      }),
    );
  }

  /** Leiste im Baumodus; null = Baumodus aus */
  setBuildPanel(info: BuildInfo | null): void {
    this.buildButton.classList.toggle('on', info !== null);
    this.build.hidden = info === null;
    this.quests.hidden = info !== null;
    if (!info) return;
    const nodes: Node[] = [el('b', undefined, 'Baumodus'), el('div', undefined, info.text)];
    if (info.unplaced.length > 0) {
      nodes.push(el('b', undefined, 'Noch aufzustellen'));
      for (const u of info.unplaced) nodes.push(this.button(u.label, () => this.host.place(u.id)));
    }
    const done = this.button('Fertig', () => this.host.toggleBuild());
    done.classList.add('go');
    nodes.push(el('div'), done);
    this.build.replaceChildren(...nodes);
  }

  /** Hinweis unten: was die Taste E gerade tut (null = Laufhilfe) */
  setHint(target: { label: string; action: string } | null): void {
    const use = actionKey('benutzen');
    const walk = [actionKey('hoch'), actionKey('links'), actionKey('runter'), actionKey('rechts')].join(' ');
    const key = target ? `${use}|${target.label}|${target.action}` : walk;
    if (key === this.hintKey && this.hint.hasChildNodes()) return;
    this.hintKey = key;
    if (target) this.hint.replaceChildren(el('b', undefined, use), document.createTextNode(`  ${target.label}: ${target.action}`));
    else this.hint.replaceChildren(el('b', undefined, walk), document.createTextNode(' laufen · Mausklick: hingehen'));
  }

  // ------------------------------------------------------------ Fenster

  get windowOpen(): boolean {
    return this.window !== null;
  }

  openWindow(title: string, body: readonly Node[], closeLabel: string, onClose: () => void = () => {}, wide = false, extra: readonly WindowButton[] = [], id: string | null = null): void {
    this.window?.remove();
    this.pc = null;
    this.windowId = id;
    const win = el('div', wide ? 'ws-window wide' : 'ws-window');
    const content = el('div', 'ws-window-body');
    content.append(...body);
    const buttons = el('div', 'ws-buttons');
    buttons.append(...extra.map((b) => {
      const button = this.button(b.label, () => {
        this.closeWindow();
        b.action();
      });
      button.classList.add(b.tone);
      return button;
    }));
    buttons.append(this.button(closeLabel, () => this.closeWindow()));
    this.primary = extra[0] ?? null;
    win.append(el('div', 'ws-window-title', title), content, buttons);
    this.window = win;
    this.onClose = onClose;
    this.root.append(win);
  }

  /** Büro-PC als Fenster über der Werkstatt */
  openPc(changed: () => void): void {
    this.window?.remove();
    const pc = new PcBrowser(this.game, { close: () => this.closeWindow(), changed });
    this.window = pc.element;
    this.windowId = 'buero';
    this.pc = pc;
    this.onClose = changed;
    this.primary = null;
    this.root.append(pc.element);
  }

  /** Enter oder E: erster Knopf des Fensters, sonst schließen */
  confirmWindow(): void {
    const primary = this.primary;
    this.closeWindow();
    primary?.action();
  }

  closeWindow(): void {
    const done = this.onClose;
    this.window?.remove();
    this.window = null;
    this.windowId = null;
    this.pc = null;
    this.onClose = null;
    this.primary = null;
    done?.();
  }

  /** Tagesabschluss */
  showDayEnd(onNext: () => void): void {
    const { clock, economy } = this.game;
    const { income, expenses } = economy.daySummary(clock.day);
    const row = (label: string, value: string) => {
      const line = el('div', 'ws-row');
      line.append(el('span', undefined, label), el('b', undefined, value));
      return line;
    };
    this.openWindow(
      `Feierabend · Tag ${clock.day}`,
      [row('Einnahmen', formatMoney(income)), row('Ausgaben', formatMoney(expenses)), row('Kontostand', formatMoney(economy.balance)), row('Marktstellung', standingOf(this.game.orders.reputation).level.name)],
      'Nächster Tag',
      onNext,
      false,
      [],
      'feierabend',
    );
  }
}
