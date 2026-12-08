import { PORTRAITS, PORTRAIT_SIZE, portraitKey, type HeinzFace } from '../art/heinzSprites';
import { PALETTE as P } from '../art/palette';
import type { PixelSprite } from '../art/sprites';
import type { Game } from '../core/game';
import { TEXT_RATE } from '../core/settings';
import type { Tutorial, TutorialCard } from '../core/tutorial';
import { HELP_LEVELS, type HeinzMood } from '../core/tutorialState';
import { el } from './dom';
import { fillKeys } from './keyBindings';
import { settings } from './settingsStore';
import { drawSprite } from './spriteCanvas';
import { DISPLAY, FONT, keycap, keycapPressed } from './theme';
import { findMarked, type Box } from './tutorialMarks';

/** Sprechblase von Meister Heinz mit Avatar, Aufgabe und Markierungen; liegt über allen Ansichten. */

export const TUTORIAL_CSS = `
.tu-root { position:absolute; left:0; top:0; width:640px; height:360px; transform-origin:0 0; pointer-events:none; z-index:40;
  font-family:${FONT}; font-size:9px; line-height:11.5px; color:${P.night}; user-select:none; -webkit-font-smoothing:antialiased; }
.tu-root * { box-sizing:border-box; }
.tu-root[hidden], .tu-card[hidden] { display:none !important; }
.tu-card { position:absolute; width:262px; pointer-events:auto; display:flex; gap:6px; padding:5px 6px 5px 5px; background:#fffaf0; border:2px solid #4a2f1d; border-radius:6px;
  box-shadow:0 0 0 1px #8a5a34, 0 5px 14px #000000a6; }
.tu-card.done { border-color:${P.machineGreen}; box-shadow:0 0 0 1px ${P.ok}, 0 5px 14px #000000a6; }
.tu-face { flex:none; width:40px; display:flex; flex-direction:column; gap:3px; cursor:grab; touch-action:none; }
.tu-face canvas { width:40px; height:40px; image-rendering:pixelated; border-radius:5px; background:linear-gradient(180deg, #a9c3d3, #dfe8e6); box-shadow:inset 0 0 0 1px #4a2f1d; }
.tu-face span { font-size:8px; line-height:9px; text-align:center; color:#6a5138; font-weight:bold; }
.tu-main { flex:1; min-width:0; }
.tu-head { display:flex; gap:4px; align-items:center; font-size:8px; line-height:10px; color:#8a6a44; }
.tu-head .tu-lesson { flex:1; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tu-mini { font:inherit; font-size:8px; line-height:9px; min-width:13px; padding:0 3px; color:#4a2f1d; background:#efe0bf; border:1px solid #b9a27a; border-radius:3px; cursor:pointer; }
.tu-mini:hover { background:${P.warnYellow}; }
.tu-goal { margin:1px 0 1px; font-family:${DISPLAY}; font-weight:bold; font-size:10px; line-height:12px; color:#2b1a0e; }
.tu-goal::before { content:'▸ '; color:#b8862b; }
.tu-card.done .tu-goal::before { content:'✔ '; color:${P.greenDark}; }
.tu-text { color:#3a2a1c; }
.tu-values { display:flex; flex-wrap:wrap; gap:2px; margin-top:3px; }
.tu-values span { padding:0 4px; background:#e9f3f1; border:1px solid #a9cfc9; border-radius:3px; font-size:8.5px; line-height:11px; }
.tu-values b { color:#1c5d55; }
.tu-advice, .tu-tip { margin-top:3px; padding:1px 5px 2px; border-radius:3px; font-size:8.5px; line-height:11px; }
.tu-advice { background:#fff0c9; border-left:3px solid ${P.warnYellow}; }
.tu-tip { background:#e4f1dc; border-left:3px solid ${P.machineGreen}; }
.tu-learned { margin:2px 0 0; padding:0 0 0 10px; }
.tu-foot { display:flex; gap:4px; align-items:center; margin-top:4px; }
.tu-bar { flex:1; height:4px; background:#e2d3b1; border-radius:2px; overflow:hidden; }
.tu-bar i { display:block; height:100%; background:linear-gradient(90deg, #8fc27e, ${P.machineGreen}); transition:width 250ms; }
.tu-btn { ${keycap('#f3e3bd', '#c79a56', '#2b1a0e')} font:inherit; font-size:8.5px; line-height:10px; font-weight:600; padding:1px 7px; cursor:pointer; white-space:nowrap; }
.tu-btn:hover { background:linear-gradient(180deg, #fff3cf, #efc25a); }
.tu-btn:active { ${keycapPressed} }
.tu-btn.go { background:linear-gradient(180deg, #c6f0b5, #69b45a); }
.tu-menu { display:flex; flex-direction:column; gap:2px; margin-top:4px; padding-top:3px; border-top:1px dotted #b9a27a; }
.tu-menu .tu-line { display:flex; flex-wrap:wrap; gap:3px; align-items:center; }
.tu-menu .on { background:${P.coolant}; }
.tu-card.tall { display:block; width:144px; padding:5px 5px 5px 5px; }
.tu-card.tall .tu-face { float:left; margin:0 5px 2px 0; }
.tu-card.tall .tu-head { flex-wrap:nowrap; }
.tu-card.tall .tu-body { clear:left; padding-top:1px; }
.tu-card.tall .tu-foot { flex-wrap:wrap; justify-content:flex-end; }
.tu-card.tall .tu-foot .tu-bar { flex:1 1 60px; }
.tu-card.slim { width:184px; }
.tu-card.slim:not(.compact) { display:block; }
.tu-card.slim:not(.compact) .tu-face { float:left; width:34px; margin:0 5px 2px 0; }
.tu-card.slim:not(.compact) .tu-face canvas { width:34px; height:34px; }
.tu-card.slim:not(.compact) .tu-face span { display:none; }
.tu-card.slim:not(.compact) .tu-body { clear:left; padding-top:1px; }
.tu-card.slim .tu-head .tu-lesson { font-size:7.5px; }
.tu-card.compact { padding:3px 5px 3px 3px; gap:5px; }
.tu-card.compact .tu-face { width:24px; }
.tu-card.compact .tu-face canvas { width:24px; height:24px; }
.tu-card.compact .tu-face span { display:none; }
.tu-card.compact .tu-goal { margin:0; padding-right:34px; }
.tu-card.compact .tu-top { position:absolute; right:4px; top:3px; display:flex; gap:2px; }
.tu-card.small { width:auto; max-width:230px; padding:3px 6px 3px 3px; align-items:center; cursor:pointer; }
.tu-card.small .tu-face { width:20px; }
.tu-card.small .tu-face canvas { width:20px; height:20px; }
.tu-card.small .tu-face span { display:none; }
.tu-mark { position:absolute; border:2px solid ${P.warnYellow}; border-radius:4px; box-shadow:0 0 0 1px #14110f, 0 0 8px 2px #f2c230b3, inset 0 0 6px #f2c23066; animation:tu-pulse 2.4s ease-in-out infinite; }
.tu-mark::after { content:''; position:absolute; left:50%; top:-10px; width:0; height:0; margin-left:-5px; border:5px solid transparent; border-top:7px solid ${P.warnYellow}; border-bottom:0; filter:drop-shadow(0 1px 0 #14110f); animation:tu-arrow 1.3s ease-in-out infinite alternate; }
.tu-mark.below::after { top:auto; bottom:-10px; border-top:0; border-bottom:7px solid ${P.warnYellow}; }
.tu-mark.calm, .tu-mark.calm::after { animation:none; }
@keyframes tu-pulse { 0%, 100% { opacity:1; } 50% { opacity:0.65; } }
@keyframes tu-arrow { from { transform:translateY(-3px); } to { transform:translateY(1px); } }
.tu-paper { position:absolute; left:140px; top:22px; width:360px; pointer-events:auto; padding:12px 20px 10px; text-align:center; color:#2b1a0e; background:#fdf6e3;
  border:3px double #8a5a34; outline:5px solid #fdf6e3; border-radius:2px; box-shadow:0 12px 34px #000000cc; animation:tu-paper 420ms cubic-bezier(.2,1.5,.5,1); }
@keyframes tu-paper { from { transform:scale(0.6) rotate(-6deg); opacity:0; } to { transform:none; opacity:1; } }
.tu-paper h2 { margin:0 0 2px; font-family:${DISPLAY}; font-size:24px; line-height:28px; letter-spacing:2px; color:#8c3f3a; }
.tu-paper .tu-name { margin:8px 0 2px; font-family:${DISPLAY}; font-size:16px; line-height:20px; border-bottom:1px solid #8a5a34; }
.tu-paper ul { columns:2; margin:8px 0; padding:0; list-style:none; text-align:left; font-size:9px; }
.tu-paper li::before { content:'✔ '; color:${P.greenDark}; }
.tu-paper .tu-sign { display:flex; align-items:flex-end; justify-content:space-between; gap:10px; margin-top:6px; text-align:left; }
.tu-paper canvas { width:80px; height:80px; margin-top:-6px; image-rendering:pixelated; }
.tu-stamp { padding:5px 8px; border:2px solid #b8321f; border-radius:50%; color:#b8321f; font-weight:bold; font-size:9px; line-height:10px; text-align:center; transform:rotate(-12deg); opacity:0.85; }
`;

const SPRITES = new Map<string, PixelSprite>(PORTRAITS.map((s) => [s.key, s]));

export function drawFace(canvas: HTMLCanvasElement, mood: HeinzMood, face: HeinzFace): void {
  const key = portraitKey(mood, face);
  if (canvas.dataset.key === key) return;
  canvas.dataset.key = key;
  const sprite = SPRITES.get(key);
  if (sprite) drawSprite(canvas, sprite);
}

export interface OverlayHost {
  /** Ausschnitt der Werkstatt oder Maschine (interne Pixel) */
  area(mark: string): Box | null;
  /** Kennung der Ansicht; wechselt sie, sucht sich die Blase einen neuen Platz */
  viewKey(): string;
  /** Fläche, in der die Blase stehen darf */
  bounds(): Box;
  /** schmale, hohe Blase (Werkstatt: passt neben den Raum) */
  tall(): boolean;
  /** schmale Blase vor der Maschine: passt auf den unteren Teil des Bildschirms */
  slim(): boolean;
  /** Unterkante der oberen Leiste: darüber verdeckt sie die Pfeile */
  topEdge(): number;
  /** weitere Stellen, die frei bleiben sollen (mit Gewicht) */
  keepFree(): readonly (Box & { weight: number })[];
}

/** Gewicht für Dinge, die die Blase nie verdecken darf (nur wenn es gar keinen anderen Platz gibt) */
const NEVER = 1e6;

/** Diese Dinge soll die Blase möglichst nicht verdecken */
const AVOID: readonly (readonly [string, number])[] = [
  ['.mc-dialog', 5], ['.dt-window', 2], ['.ws-window', 2], ['.mc-bubble', 3], ['.dt-issues', 1.5], ['.ws-toast', 2], ['.ws-quests', 0.6], ['.dt-manager-form', 3], ['.mc-sub', 0.3], ['.dt-clipboard-mini', 0.7], ['.dt-form', 1.6], ['.dt-view-frame', 0.35], ['.dt-hint', 0.6], ['.dt-clipboard-window', 1.2], ['.dt-tool-row', 1.2], ['.dt-tool-window tr', 1], ['.dt-tool-window .dt-form', 3], ['.dt-tabs', 8], ['.dt-offset-form', 4], ['.dt-manager-file', 1.2], ['.dt-manager-folder', 1], ['.pc-table', 1], ['.pc-mail', 1.5], ['.pc-page .ws-btn', 3], ['.ws-window .ws-btn', 3], ['.pc-card', 0.8], ['.dt-sim', 1.2], ['.mc-pos', 4], ['.mc-tech', 4], ['.mc-head', 1], ['.mc-form', 5], ['.mc-display', 0.15], ['.mc-panel', 2], ['.mc-bench', 1.5], ['.ws-label', 1], ['.dt-list', 0.8],
  // nie verdecken: das Auftragsschild an der Maschine
  ['.mc-order', NEVER],
];

export class TutorialOverlay {
  readonly root = el('div', 'tu-root');
  private readonly style = el('style');
  private readonly card = el('div', 'tu-card');
  private readonly marksLayer = el('div');
  private readonly canvas = el('canvas');
  private paper: HTMLElement | null = null;
  private key = '';
  private viewKey = '';
  private textNode: HTMLElement | null = null;
  private fullText = '';
  private shown = 0;
  private collapsed = false;
  /** klein, weil der Spieler schon gelesen hat und jetzt arbeitet */
  private compact = false;
  private menuOpen = false;
  private mood: HeinzMood = 'normal';
  private position = { x: 4, y: 24 };
  private dragged = false;
  private lastSlow = 0;
  private blinkAt = 0;
  private zoom = 1;
  private lastGoal = '';
  /** schon ins Bild gerollte Markierungen dieses Schritts */
  private readonly scrolled = new Set<string>();

  constructor(
    parent: HTMLElement,
    private readonly game: Game,
    private readonly tutorial: Tutorial,
    private readonly host: OverlayHost,
  ) {
    this.style.textContent = TUTORIAL_CSS;
    document.head.append(this.style);
    this.canvas.width = PORTRAIT_SIZE;
    this.canvas.height = PORTRAIT_SIZE;
    this.card.hidden = true;
    this.root.append(this.marksLayer, this.card);
    parent.append(this.root);
    this.card.addEventListener('click', () => {
      if (this.collapsed) this.toggle();
      else this.revealText();
    });
  }

  destroy(): void {
    this.root.remove();
    this.style.remove();
  }

  sync(left: number, top: number, zoom: number): void {
    this.zoom = zoom;
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
    this.root.style.transform = `scale(${zoom})`;
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  toggle(): void {
    this.collapsed = !this.collapsed;
    this.key = '';
  }

  /** Der Spieler tut etwas: Ist der Text gelesen, macht Heinz Platz. */
  noteAction(): void {
    const card = this.tutorial.card();
    if (!card || card.canContinue || card.kind !== 'schritt' || this.menuOpen || this.host.tall()) return;
    if (this.textNode && this.shown < this.fullText.length * 0.6) return;
    this.compact = true;
  }

  private revealText(): void {
    if (this.textNode && this.shown < this.fullText.length) {
      this.shown = this.fullText.length;
      this.textNode.textContent = this.fullText;
    }
  }

  // ------------------------------------------------------------ Laufend

  update(dt: number): void {
    const card = this.read();
    const now = performance.now();
    if (!card || card.kind === 'abschluss') {
      this.card.hidden = true;
      this.marksLayer.replaceChildren();
      this.key = '';
      if (card) this.showPaper();
      return;
    }
    this.card.hidden = false;
    const goalKey = `${card.lesson}|${card.nr}|${card.kind}|${card.goal}`;
    if (goalKey !== this.lastGoal) {
      this.lastGoal = goalKey;
      this.scrolled.clear();
      this.collapsed = false;
      this.compact = false;
      this.menuOpen = false;
    }
    const tall = this.host.tall();
    const slim = !tall && this.host.slim();
    const key = JSON.stringify([card, this.collapsed, this.compact, this.menuOpen, this.game.tutorial.help, tall, slim]);
    if (key !== this.key) {
      this.key = key;
      this.render(card, tall, slim);
      this.lastSlow = 0;
    }
    this.animate(dt, now);
    const view = this.host.viewKey();
    if (view !== this.viewKey) {
      this.viewKey = view;
      this.dragged = false;
      this.lastSlow = 0;
    }
    if (now - this.lastSlow > 120) {
      this.lastSlow = now;
      const boxes = this.placeMarks(card);
      this.place(boxes);
    }
  }

  /** Karte mit den belegten Tasten im Text */
  private read(): TutorialCard | null {
    const card = this.tutorial.card();
    if (!card) return null;
    const fill = (text: string | null) => (text === null ? null : fillKeys(text));
    return { ...card, goal: fillKeys(card.goal), text: fillKeys(card.text), tip: fill(card.tip), advice: fill(card.advice), learned: card.learned.map(fillKeys) };
  }

  private animate(dt: number, now: number): void {
    const rate = TEXT_RATE[settings.textSpeed];
    const talking = this.textNode !== null && this.shown < this.fullText.length;
    if (talking && this.textNode) {
      this.shown = Math.min(this.fullText.length, this.shown + rate * dt);
      this.textNode.textContent = this.fullText.slice(0, Math.floor(this.shown));
    }
    if (now > this.blinkAt + 160) this.blinkAt = now + 2200 + Math.random() * 2600;
    const face: HeinzFace = talking && Math.floor(now / 110) % 2 === 0 ? 'auf' : now > this.blinkAt ? 'blinzelt' : 'zu';
    drawFace(this.canvas, this.mood, face);
  }

  // ------------------------------------------------------------ Karte

  private button(label: string, action: () => void, cls = 'tu-btn'): HTMLButtonElement {
    const b = el('button', cls, label);
    b.type = 'button';
    b.tabIndex = -1;
    b.addEventListener('click', (event) => {
      event.stopPropagation();
      b.blur();
      action();
    });
    return b;
  }

  private render(card: TutorialCard, tall: boolean, slim: boolean): void {
    this.mood = card.mood;
    this.card.className = `tu-card${card.done ? ' done' : ''}${this.collapsed ? ' small' : tall ? ' tall' : this.compact ? ' compact' : ''}${slim && !this.collapsed ? ' slim' : ''}`;
    const face = el('div', 'tu-face');
    face.append(this.canvas, el('span', undefined, 'Heinz'));
    face.title = 'Ziehen verschiebt die Sprechblase';
    this.makeDraggable(face);
    const main = el('div', 'tu-main');
    this.card.replaceChildren(face, main);
    if (this.collapsed) {
      main.append(el('div', 'tu-goal', card.goal));
      this.textNode = null;
      return;
    }
    if (this.compact && !tall && !card.canContinue) {
      this.renderCompact(main, card);
      return;
    }
    const head = el('div', 'tu-head');
    head.append(
      el('span', 'tu-lesson', card.lessonNr === 0 ? `Bei Bedarf · ${card.lesson}` : tall || slim ? `${card.lessonNr}/${card.lessonCount} ${card.lesson}` : `Lektion ${card.lessonNr} von ${card.lessonCount} · ${card.lesson}`),
      this.button('☰', () => {
        this.menuOpen = !this.menuOpen;
      }, 'tu-mini'),
      this.button('–', () => this.toggle(), 'tu-mini'),
    );
    const body = el('div', 'tu-body');
    main.append(head, el('div', 'tu-goal', card.goal), body);
    const same = this.fullText === card.text;
    this.fullText = card.text;
    if (!same) this.shown = 0;
    this.textNode = card.text ? el('div', 'tu-text', card.text.slice(0, Math.floor(this.shown))) : null;
    if (this.textNode) {
      // die Höhe steht von Anfang an fest, damit die Blase beim Sprechen nicht wächst
      const holder = el('div');
      holder.style.position = 'relative';
      const ghost = el('div', 'tu-text', card.text);
      ghost.style.visibility = 'hidden';
      this.textNode.style.position = 'absolute';
      this.textNode.style.inset = '0';
      holder.append(ghost, this.textNode);
      body.append(holder);
    }
    if (card.learned.length > 0) {
      const list = el('ul', 'tu-learned');
      list.append(...card.learned.map((text) => el('li', undefined, text)));
      body.append(list);
    }
    if (card.values.length > 0) body.append(this.chips(card));
    if (card.tip) body.append(el('div', 'tu-tip', card.tip));
    if (card.advice) body.append(el('div', 'tu-advice', card.advice));
    const foot = el('div', 'tu-foot');
    if (card.kind === 'angebot') {
      foot.append(el('span', 'tu-bar'));
    } else {
      const bar = el('div', 'tu-bar');
      const fill = el('i');
      fill.style.width = `${Math.round((100 * (card.nr - (card.done ? 0 : 1))) / Math.max(1, card.total))}%`;
      bar.append(fill);
      foot.append(bar, el('span', 'tu-head', `${card.nr}/${card.total}`));
    }
    if (card.canDecline) foot.append(this.button('Kann ich schon', () => this.tutorial.decline()));
    if (card.canTip) foot.append(this.button('Tipp', () => this.tutorial.showTip()));
    if (card.kind === 'geschafft') foot.append(this.button('Später', () => this.tutorial.stop()));
    if (card.canContinue) foot.append(this.button(card.continueLabel, () => this.tutorial.next(), 'tu-btn go'));
    body.append(foot);
    if (this.menuOpen) body.append(this.menu());
  }

  /** Nur Aufgabe, nächster Hinweis und Werte */
  private renderCompact(main: HTMLElement, card: TutorialCard): void {
    this.textNode = null;
    this.fullText = card.text;
    this.shown = card.text.length;
    const top = el('div', 'tu-top');
    const more = this.button('▾', () => {
      this.compact = false;
    }, 'tu-mini');
    more.title = 'Erklärung wieder zeigen';
    top.append(more, this.button('–', () => this.toggle(), 'tu-mini'));
    main.append(top, el('div', 'tu-goal', card.goal));
    if (card.values.length > 0 && !card.advice) main.append(this.chips(card));
    if (card.tip && !card.advice) main.append(el('div', 'tu-tip', card.tip));
    if (card.advice) main.append(el('div', 'tu-advice', card.advice));
    if (card.canTip) {
      const foot = el('div', 'tu-foot');
      foot.append(el('span', 'tu-bar'), this.button('Tipp', () => this.tutorial.showTip()));
      main.append(foot);
    }
  }

  private chips(card: TutorialCard): HTMLElement {
    const values = el('div', 'tu-values');
    for (const [label, value] of card.values) {
      const chip = el('span', undefined, `${label} `);
      chip.append(el('b', undefined, value));
      values.append(chip);
    }
    return values;
  }

  private menu(): HTMLElement {
    const box = el('div', 'tu-menu');
    const help = el('div', 'tu-line');
    help.append(el('span', undefined, 'Hilfe:'));
    for (const level of HELP_LEVELS) {
      if (level.id === 'aus') continue;
      const b = this.button(level.label, () => this.tutorial.setHelp(level.id));
      if (this.game.tutorial.help === level.id) b.classList.add('on');
      help.append(b);
    }
    const acts = el('div', 'tu-line');
    acts.append(
      this.button('Schritt überspringen', () => this.tutorial.skipStep()),
      this.button('Lektion überspringen', () => this.tutorial.skipLesson()),
      this.button('Tutorial beenden', () => this.tutorial.stop()),
    );
    box.append(help, acts, el('div', 'tu-head', fillKeys('Lektionen wiederholst du im Pausenmenü unter „Tutorial“. Taste {heinz} klappt Heinz ein.')));
    return box;
  }

  private makeDraggable(handle: HTMLElement): void {
    handle.addEventListener('pointerdown', (event) => {
      if (this.collapsed) return;
      const start = { x: event.clientX, y: event.clientY, px: this.position.x, py: this.position.y };
      handle.setPointerCapture(event.pointerId);
      const move = (e: PointerEvent) => {
        this.dragged = true;
        const w = this.card.offsetWidth;
        const h = this.card.offsetHeight;
        this.position = {
          x: Math.max(0, Math.min(640 - w, start.px + (e.clientX - start.x) / this.zoom)),
          y: Math.max(0, Math.min(360 - h, start.py + (e.clientY - start.y) / this.zoom)),
        };
        this.apply();
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  }

  private apply(): void {
    this.card.style.left = `${Math.round(this.position.x)}px`;
    this.card.style.top = `${Math.round(this.position.y)}px`;
  }

  // ------------------------------------------------------------ Markierungen und Platz

  private toBox(node: Element): Box {
    const r = node.getBoundingClientRect();
    const o = this.root.getBoundingClientRect();
    return { x: (r.left - o.left) / this.zoom, y: (r.top - o.top) / this.zoom, width: r.width / this.zoom, height: r.height / this.zoom };
  }

  /** Sichtbarer Teil: Was aus einem Fenster herausgerollt ist, wird nicht umrandet. */
  private visiblePart(node: Element): Box | null {
    const r = node.getBoundingClientRect();
    let [left, top, right, bottom] = [r.left, r.top, r.right, r.bottom];
    for (let p = node.parentElement; p && p !== this.root.parentElement; p = p.parentElement) {
      const style = getComputedStyle(p);
      if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
      const c = p.getBoundingClientRect();
      left = Math.max(left, c.left);
      top = Math.max(top, c.top);
      right = Math.min(right, c.right);
      bottom = Math.min(bottom, c.bottom);
    }
    if (right - left < 4 * this.zoom || bottom - top < 4 * this.zoom) return null;
    const o = this.root.getBoundingClientRect();
    return { x: (left - o.left) / this.zoom, y: (top - o.top) / this.zoom, width: (right - left) / this.zoom, height: (bottom - top) / this.zoom };
  }

  private placeMarks(card: TutorialCard): Box[] {
    const parent = this.root.parentElement ?? document;
    const boxes: Box[] = [];
    for (const mark of card.marks) {
      if (mark.startsWith('area:') || mark.startsWith('object:')) {
        const box = this.host.area(mark);
        if (box) boxes.push(box);
        continue;
      }
      for (const node of findMarked(parent, mark)) {
        if (this.root.contains(node)) continue;
        this.scrollTo(node, mark);
        const box = this.visiblePart(node);
        if (box) boxes.push(box);
      }
    }
    const shown = boxes.slice(0, 4);
    // vorhandene Rahmen weiterverwenden, sonst begänne die Bewegung bei jeder Platzsuche von vorn
    while (this.marksLayer.children.length > shown.length) this.marksLayer.lastElementChild!.remove();
    while (this.marksLayer.children.length < shown.length) this.marksLayer.append(el('div'));
    shown.forEach((box, i) => {
      const node = this.marksLayer.children[i] as HTMLElement;
      // unter der oberen Leiste ist kein Platz für den Pfeil
      const cls = `tu-mark${box.y < this.host.topEdge() + 12 ? ' below' : ''}${settings.lessFlashing ? ' calm' : ''}`;
      if (node.className !== cls) node.className = cls;
      Object.assign(node.style, { left: `${box.x - 2}px`, top: `${box.y - 2}px`, width: `${box.width + 4}px`, height: `${box.height + 4}px` });
    });
    return boxes;
  }

  /** Liegt die Stelle außerhalb des sichtbaren Teils eines Fensters, rollt sie einmal ins Bild. */
  private scrollTo(node: Element, mark: string): void {
    const key = `${mark}|${this.viewKey}`;
    if (this.scrolled.has(key)) return;
    this.scrolled.add(key);
    const box = node.closest('.pc-page, .ws-window-body, .dt-left, .dt-manager-files');
    if (!box) return;
    const n = node.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (n.top < b.top || n.bottom > b.bottom) node.scrollIntoView({ block: 'center' });
  }

  /** Platz suchen, der nichts Wichtiges verdeckt; vom Spieler verschoben bleibt sie liegen. */
  private place(marks: readonly Box[]): void {
    const w = this.card.offsetWidth;
    const h = this.card.offsetHeight;
    if (w === 0) return;
    const b = this.host.bounds();
    if (this.dragged) {
      this.position = { x: Math.max(0, Math.min(640 - w, this.position.x)), y: Math.max(0, Math.min(360 - h, this.position.y)) };
      this.apply();
      return;
    }
    const parent = this.root.parentElement;
    const avoid: (Box & { weight: number })[] = marks.map((m) => ({ x: m.x - 4, y: m.y - 12, width: m.width + 8, height: m.height + 16, weight: 12 }));
    avoid.push(...this.host.keepFree());
    for (const [selector, weight] of AVOID) {
      for (const node of parent?.querySelectorAll<HTMLElement>(selector) ?? []) if (node.offsetParent !== null) avoid.push({ ...this.toBox(node), weight });
    }
    const score = (x: number, y: number) => {
      let sum = 0;
      for (const a of avoid) {
        const ox = Math.min(x + w, a.x + a.width) - Math.max(x, a.x);
        const oy = Math.min(y + h, a.y + a.height) - Math.max(y, a.y);
        if (ox > 0 && oy > 0) sum += ox * oy * a.weight;
      }
      return sum;
    };
    const clampX = (x: number) => Math.max(b.x, Math.min(b.x + b.width - w, x));
    const clampY = (y: number) => Math.max(b.y, Math.min(b.y + b.height - h, y));
    let best = { x: clampX(this.position.x), y: clampY(this.position.y) };
    // der jetzige Platz hat Vorrang, damit die Blase nicht springt
    let bestScore = score(best.x, best.y) * 0.8 - 400;
    const inside = best.x === this.position.x && best.y === this.position.y;
    if (!inside) bestScore += 800;
    const steps = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];
    for (const fy of steps) {
      for (const fx of steps) {
        const x = Math.round(b.x + fx * (b.width - w));
        const y = Math.round(b.y + fy * (b.height - h));
        const s = score(x, y) + (fx === 0 || fx === 1 ? 0 : 60) + (fy === 0 || fy === 1 ? 0 : 60);
        if (s < bestScore) {
          best = { x, y };
          bestScore = s;
        }
      }
    }
    this.position = best;
    this.apply();
  }

  // ------------------------------------------------------------ Spanführerschein

  private showPaper(): void {
    if (this.paper) return;
    const paper = el('div', 'tu-paper');
    const list = el('ul');
    for (const text of ['Werkstatt und Lager', 'Maschine bedienen', 'Einrichten und Einmessen', 'Programmieren', 'Einfahren und Messen', 'Zwei Spannungen', 'Aufträge abwickeln', 'Feierabend und Üben']) list.append(el('li', undefined, text));
    const sign = el('div', 'tu-sign');
    const heinz = el('canvas');
    heinz.width = PORTRAIT_SIZE;
    heinz.height = PORTRAIT_SIZE;
    drawFace(heinz, 'freut', 'zu');
    const words = el('div');
    words.append(el('div', undefined, `Ausgestellt an Tag ${this.game.clock.day}. Ab jetzt stehst du auf eigenen Beinen, Chef. Wenn was klemmt: Ich wohn nebenan.`), el('b', undefined, 'Heinz, Zerspanungsmeister i. R.'));
    const stamp = el('div', 'tu-stamp');
    stamp.append('MEISTER', el('br'), 'HEINZ', el('br'), 'geprüft');
    sign.append(heinz, words, stamp);
    const buttons = el('div', 'tu-foot');
    buttons.style.justifyContent = 'flex-end';
    buttons.append(this.button('Danke, Heinz!', () => {
      this.tutorial.next();
      paper.remove();
      this.paper = null;
    }, 'tu-btn go'));
    paper.append(el('h2', undefined, 'SPANFÜHRERSCHEIN'), el('div', undefined, 'Hiermit wird bescheinigt, dass'), el('div', 'tu-name', this.game.company), el('div', undefined, 'alle Lektionen bestanden hat und an der Bauer DL 180 eigenverantwortlich zerspanen darf:'), list, sign, buttons);
    this.paper = paper;
    this.root.append(paper);
  }
}
