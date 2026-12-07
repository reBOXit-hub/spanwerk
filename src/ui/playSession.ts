import type { Game } from '../core/game';
import type { SaveData } from '../core/save';
import { EMPTY_VIEW, Tutorial, type ControlView, type PcView, type TutorialCard, type UiView } from '../core/tutorial';
import { LESSONS } from '../data/lessons';
import { el } from './dom';
import { autosaveTick, onSaveMessage, quickSave, saveGame } from './gameStorage';
import { keyAction } from './keyBindings';
import { Menu, MENU_CSS } from './menu';
import { settings } from './settingsStore';
import { FONT } from './theme';
import { MACHINE_LAYOUT } from './machineStyles';
import { TutorialOverlay } from './tutorialOverlay';
import type { Box } from './tutorialMarks';

/**
 * Alles, was beim Spielen über Werkstatt und Steuerung liegt: Tutorial, Pausenmenü, kurze
 * Meldungen, Schnellspeichern. Die Szenen melden sich hier an und fragen, ob gerade Pause ist.
 */

export interface WorkshopPort {
  view(): { window: string | null; pc: PcView | null };
  active(): boolean;
  area(name: string): Box | null;
  /** wo die Spielfigur steht (für den Ton) */
  pos(): { x: number; y: number };
}

export interface ControlPort {
  view(): ControlView | null;
  active(): boolean;
  area(name: string): Box | null;
}

export interface PlayFlow {
  toTitle(): void;
  load(save: SaveData): void;
  /** Lage und Zoom des Spielbilds */
  layout(): { left: number; top: number; zoom: number };
}

const CSS = `
.ps-root { position:absolute; left:0; top:0; width:640px; height:360px; transform-origin:0 0; pointer-events:none; z-index:60; font-family:${FONT}; user-select:none; }
.ps-shade { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; gap:14px; pointer-events:auto; background:#14110fb8; animation:ps-in 140ms ease-out; }
.ps-shade h1 { position:absolute; left:0; right:0; top:14px; margin:0; text-align:center; color:#f2c230; font-size:18px; line-height:22px; letter-spacing:3px; }
.ps-shade h1 small { display:block; color:#e0b98a; font-size:9px; line-height:12px; letter-spacing:0; font-weight:400; }
.ps-note { position:absolute; left:50%; bottom:40px; transform:translateX(-50%); padding:3px 10px; color:#14110f; background:#fff7dd; border:1px solid #4a2f1d; border-radius:4px; font-size:9px; line-height:12px; box-shadow:0 2px 6px #00000080; white-space:nowrap; }
.ps-note[hidden] { display:none; }
@keyframes ps-in { from { opacity:0; } to { opacity:1; } }
`;

class PlaySession {
  readonly tutorial: Tutorial;
  readonly overlay: TutorialOverlay;
  workshop: WorkshopPort | null = null;
  control: ControlPort | null = null;
  private readonly root = el('div', 'ps-root');
  private readonly style = el('style');
  private readonly note = el('div', 'ps-note');
  private noteUntil = 0;
  private shade: HTMLElement | null = null;
  private menu: Menu | null = null;
  private layoutKey = '';

  constructor(
    readonly game: Game,
    readonly parent: HTMLElement,
    private readonly flow: PlayFlow,
  ) {
    this.tutorial = new Tutorial(game, LESSONS);
    this.overlay = new TutorialOverlay(parent, game, this.tutorial, {
      area: (mark) => this.area(mark),
      viewKey: () => this.viewKey(),
      bounds: () => {
        const v = this.view();
        // vor der Maschine nur im Sichtfenster: Bildschirm und Bedientafel bleiben immer frei
        if (v.control?.mode === 'machine') return MACHINE_LAYOUT.window;
        if (v.place === 'steuerung') return { x: 4, y: 15, width: 582, height: 307 };
        return v.window ? { x: 4, y: 22, width: 632, height: 334 } : { x: 2, y: 23, width: 146, height: 320 };
      },
      keepFree: () => {
        const c = this.view().control;
        // an der Maschine muss man das Werkstück sehen
        return c?.mode === 'machine' && !c.bench ? [{ x: 14, y: 46, width: 372, height: 134, weight: 1.4 }] : [];
      },
      topEdge: () => (this.view().place === 'werkstatt' ? 20 : 2),
      slim: () => {
        const c = this.view().control;
        return c?.mode === 'machine' && !c.bench;
      },
      tall: () => this.view().place === 'werkstatt' && this.view().window === null,
    });
    this.style.textContent = CSS + MENU_CSS;
    document.head.append(this.style);
    this.note.hidden = true;
    this.root.append(this.note);
    parent.append(this.root);
    onSaveMessage((text) => this.tell(text));
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('pointerdown', this.onTouch, true);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('pointerdown', this.onTouch, true);
    onSaveMessage(() => {});
    this.menu?.destroy();
    this.overlay.destroy();
    this.root.remove();
    this.style.remove();
  }

  // ------------------------------------------------------------ Sicht

  view(): UiView {
    if (this.control?.active()) return { place: 'steuerung', window: null, pc: null, control: this.control.view() };
    if (this.workshop?.active()) return { place: 'werkstatt', control: null, ...this.workshop.view() };
    return EMPTY_VIEW;
  }

  private viewKey(): string {
    const v = this.view();
    const c = v.control;
    return `${v.place}|${v.window}|${v.pc?.site ?? ''}|${c?.mode ?? ''}|${c?.dialog ?? ''}|${c?.bench ?? ''}|${c?.clipboardOpen ?? ''}|${c?.manager?.directory ?? ''}|${this.game.session.door}`;
  }

  private area(mark: string): Box | null {
    const name = mark.slice(mark.indexOf(':') + 1);
    if (mark.startsWith('area:')) return this.control?.active() ? this.control.area(name) : null;
    return this.workshop?.active() ? this.workshop.area(name) : null;
  }

  // ------------------------------------------------------------ Laufend

  tick(realSeconds: number): void {
    if (!this.note.hidden && performance.now() > this.noteUntil) this.note.hidden = true;
    const { left, top, zoom } = this.flow.layout();
    const key = `${left},${top},${zoom}`;
    if (key !== this.layoutKey) {
      this.layoutKey = key;
      this.overlay.sync(left, top, zoom);
      Object.assign(this.root.style, { left: `${left}px`, top: `${top}px`, transform: `scale(${zoom})` });
    }
    if (this.paused) return;
    this.game.playSeconds += realSeconds;
    autosaveTick(this.game);
    this.tutorial.update(this.view());
    this.overlay.update(realSeconds);
  }

  tell(text: string): void {
    this.note.textContent = text;
    this.note.hidden = false;
    this.noteUntil = performance.now() + 3500;
  }

  // ------------------------------------------------------------ Pause

  get paused(): boolean {
    return this.shade !== null;
  }

  openPause(): void {
    if (this.shade) return;
    saveGame(this.game);
    const shade = el('div', 'ps-shade');
    const title = el('h1', undefined, 'PAUSE');
    title.append(el('small', undefined, `${this.game.company} · Tag ${this.game.clock.day}`));
    this.menu = new Menu(
      {
        game: this.game,
        close: () => this.closePause(),
        startNew: () => {},
        load: (save) => this.flow.load(save),
        toTitle: () => this.flow.toTitle(),
        startLesson: (id) => {
          this.tutorial.startLesson(id);
          this.closePause();
        },
        stopTutorial: () => this.tutorial.stop(),
        setHelp: (level) => this.tutorial.setHelp(level),
      },
      'pause',
    );
    shade.append(title, this.menu.element);
    this.shade = shade;
    this.root.append(shade);
    this.overlay.setVisible(false);
  }

  closePause(): void {
    this.shade?.remove();
    this.shade = null;
    this.menu?.destroy();
    this.menu = null;
    this.overlay.setVisible(true);
    saveGame(this.game);
  }

  // ------------------------------------------------------------ Eingabe

  private readonly onTouch = (event: PointerEvent): void => {
    if (!(event.target instanceof Node && this.overlay.root.contains(event.target))) this.overlay.noteAction();
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) void quickSave(this.game);
      return;
    }
    const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
    if (this.shade && this.menu) {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!this.menu.back()) this.closePause();
      } else if (!typing && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
        event.preventDefault();
        moveFocus(this.menu.element, event.key === 'ArrowDown' ? 1 : -1);
      }
      // solange das Menü offen ist, bekommen die Szenen keine Tasten
      event.stopImmediatePropagation();
      return;
    }
    const action = keyAction(event, this.control?.active() ? 'maschine' : 'werkstatt');
    const toggle = !typing && !event.ctrlKey && !event.altKey && (action === 'heinz' || action === 'm-heinz');
    if (!toggle) this.overlay.noteAction();
    else if (this.tutorial.active) this.overlay.toggle();
  };
}

/** Mit den Pfeiltasten durch die Menüknöpfe */
export function moveFocus(root: HTMLElement, step: 1 | -1): void {
  const items = [...root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
  if (items.length === 0) return;
  const now = items.indexOf(document.activeElement as HTMLButtonElement);
  items[(now + step + items.length) % items.length]?.focus();
}

let session: PlaySession | null = null;

export function startPlay(game: Game, parent: HTMLElement, flow: PlayFlow): void {
  endPlay();
  session = new PlaySession(game, parent, flow);
}

export function endPlay(): void {
  session?.destroy();
  session = null;
}

export function registerWorkshop(port: WorkshopPort | null): void {
  if (session) session.workshop = port;
}

export function registerControl(port: ControlPort | null): void {
  if (session) session.control = port;
}

/** Wo man gerade ist (für den Ton); null = kein Spiel läuft */
export function playState(): { view: UiView; paused: boolean; pos: { x: number; y: number } | null } | null {
  if (!session) return null;
  return { view: session.view(), paused: session.paused, pos: session.workshop?.active() ? session.workshop.pos() : null };
}

export const paused = (): boolean => session?.paused ?? false;
export const openPause = (): void => session?.openPause();
export const tickPlay = (realSeconds: number): void => session?.tick(realSeconds);
/** Führt Heinz gerade durch eine Lektion? Dann schweigen seine anderen Hinweise. */
export const tutorialActive = (): boolean => session?.tutorial.active ?? false;
export const tutorialCard = (): TutorialCard | null => session?.tutorial.card() ?? null;
/** Tutorial dort fortsetzen, wo es beim ersten Durchgang verlassen wurde */
export const resumeTutorial = (): void => session?.tutorial.resumePaused();
export const dismissTutorial = (): void => session?.tutorial.dismissPaused();
export const tellPlayer = (text: string): void => session?.tell(text);
export const tipsAllowed = (game: Game): boolean => settings.tips && game.difficulty.tips && !tutorialActive();
