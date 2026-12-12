import { findPart } from '../data/parts';
import { DRILL_KINDS, isDrillKind } from '../data/tools';
import { gaugeText, allowanceHint, describeForm, partProblems, measuredAllowance, plannedAllowance, suggestedCorrection, summarizeLot, type ProtocolRow } from '../cnc/inspection';
import { SPARK_LOAD } from '../cnc/programRun';
import {
  BAR_REST,
  HANDWHEEL_STEPS,
  JOG_FEED,
  type Axis,
  type CommandResult,
  type MachineMode,
  type MachineSession,
  type SpindleDirection,
  type PartDecision,
} from '../cnc/machineSession';
import { PROBE_FEED } from '../cnc/probe';
import { describeStep, isMachining, machiningSteps } from '../cnc/program';
import { COOLANT_LOW } from '../data/upkeep';
import { findTool } from '../cnc/toolTable';
import { BLANK_LABEL, type BlankKind } from '../cnc/workpiece';
import { spindleSpeed } from '../cnc/formulas';
import { formatDecimal, parseDecimal } from '../core/decimal';
import type { OrderProgress } from '../core/game';
import type { MachineRenderer } from '../scenes/machineRenderer';
import type { KeyActionId } from '../core/keys';
import { cue } from '../audio/cues';
import { el, EMPTY, keyName, NO_KEYS, type Softkey } from './dom';
import { keyAction } from './keyBindings';
import type { ControlView } from '../core/tutorial';
import { InspectionBench, STATUS_TEXT } from './inspectionBench';
import { progressTag, progressText } from './orderProgress';
import { FONT } from './theme';
import { toolIcon } from './toolIcons';
import { ToolPicker } from './toolWindows';

/**
 * Bedienpult vor der Maschine (JOG und AUTO) als HTML über dem Canvas.
 * Liest die MachineSession und schickt ihr Befehle; gerechnet wird nur im Kern.
 */

export interface MachineUIHost {
  setSoftkeys(keys: Softkey[], vertical?: Softkey[]): void;
  renderer(): MachineRenderer | null;
  /** Mauszeiger über dem Fenster (CSS-Cursor) */
  setCursor(cursor: string): void;
  /** zurück zum Programm */
  leave(): void;
  /** Simulation des Programms auf dem Bildschirm der Steuerung */
  simulate(): void;
  /** Statuszeile und Bedientasten neu zeichnen */
  refresh(): void;
  /** Keine eigenen Hinweise zeigen, weil das Tutorial läuft (Meldungen schon) */
  quiet(): boolean;
  /** Auftrag, dessen Material an der Maschine liegt, mit Fortschritt */
  order(): { title: string; progress: OrderProgress } | null;
}

type Panel = 'start' | 'tsm' | 'werkzeug' | 'werkstueck';

const OVERRIDES = [0, 2, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120] as const;
const TEMPOS = [1, 3, 10] as const;
const JOG_KEYS: Readonly<Partial<Record<KeyActionId, readonly [Axis, 1 | -1]>>> = { 'm-plusx': ['X', 1], 'm-minusx': ['X', -1], 'm-plusz': ['Z', 1], 'm-minusz': ['Z', -1] };
const NS = 'http://www.w3.org/2000/svg';
const num = (v: number, digits = 3) => formatDecimal(v, digits);
const fixed = (v: number, digits = 3) => {
  const text = Math.abs(v) < 0.5 * 10 ** -digits ? (0).toFixed(digits) : v.toFixed(digits);
  return text.replace('.', ',').replace('-', '−');
};

function clock(minutes: number): string {
  const total = Math.round(minutes);
  return `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')} min`;
}

/** So viele Sätze zeigt die Liste in AUTO, damit nichts gescrollt werden muss */
const AUTO_ROWS = 4;

export class MachineUI {
  private readonly display = el('div', 'mc-display');
  private readonly head = el('div', 'mc-head');
  private readonly posX = el('span', 'mc-big');
  private readonly posZ = el('span', 'mc-big');
  private readonly restX = el('span', 'mc-rest');
  private readonly restZ = el('span', 'mc-rest');
  private readonly tech = el('div', 'mc-tech');
  private techKey = '';
  private readonly lines = el('div', 'mc-lines');
  private readonly sub = el('div', 'mc-sub');
  private readonly orderBox = el('div', 'mc-order');
  private readonly panel = el('div', 'mc-panel');
  private readonly bubble = el('div', 'mc-bubble');
  private readonly jogButtons = new Map<string, HTMLButtonElement>();
  private readonly axisButtons = new Map<Axis, HTMLButtonElement>();
  private readonly stepButtons = new Map<number, HTMLButtonElement>();
  private doorButton!: HTMLButtonElement;
  private estopButton!: HTMLButtonElement;
  private wheelDial!: SVGGElement;
  private wheelSvg!: SVGSVGElement;
  private knobPointer!: SVGGElement;
  private knobText!: HTMLDivElement;
  private dialog: HTMLDivElement | null = null;
  private dialogKind: 'crash' | 'protokoll' | 'rohteil' | null = null;
  private clampDraft: { kind: BlankKind; length: number } = { kind: 'stange', length: BAR_REST };
  /** Lineal in der Hand (Softkey Lineal, nur bei offener Tür) */
  private rulerOn = false;
  /** zuletzt gewählter Halt, den die Taste 1S wieder einschaltet */
  private lastSingle: 'satz' | 'schritt' = 'schritt';
  private bench: InspectionBench | null = null;
  private panelMode: Panel = 'start';
  private wheelAxis: Axis = 'Z';
  private wheelStep = 0.01;
  private wheelAngle = 0;
  private rapid = false;
  private message: { text: string; tone: string; until: number } | null = null;
  private lastSlow = 0;
  private slowKey = '';
  private manualValue = '0,5';
  private tsmDraft: { tool: string; rpm: string; dir: SpindleDirection } = { tool: '', rpm: '', dir: 'M3' };
  /** Werkzeugauswahl wie in den Zyklen (über T, S, M geöffnet) */
  private picker: ToolPicker | null = null;
  private readonly heldKeys = new Set<string>();

  constructor(
    private readonly root: HTMLElement,
    private readonly anchor: HTMLElement,
    private readonly session: MachineSession,
    private readonly host: MachineUIHost,
  ) {
    const pos = el('div', 'mc-pos');
    pos.append(el('span', undefined, 'X'), this.posX, this.restX, el('span', undefined, 'Z'), this.posZ, this.restZ);
    this.display.append(this.head, pos, this.tech, this.lines, this.sub);
    this.buildPanel();
    this.bubble.hidden = true;
    window.addEventListener('blur', this.releaseJog);
  }

  destroy(): void {
    window.removeEventListener('blur', this.releaseJog);
    this.hide();
  }

  show(mode: MachineMode): void {
    const result = this.session.setMode(mode);
    if (!result.ok) this.tell(result.message, 'warnung');
    this.closePicker();
    this.panelMode = 'start';
    this.session.endToolMeasure();
    if (!this.display.isConnected) {
      this.root.classList.add('dt-machine-mode');
      for (const element of [this.display, this.panel, this.bubble, this.orderBox]) this.root.insertBefore(element, this.anchor);
    }
    this.slowKey = '';
    this.render();
  }

  hide(): void {
    this.releaseJog();
    this.session.endToolMeasure();
    this.closePicker();
    this.closeDialog();
    this.closeBench();
    this.dropRuler();
    this.host.setCursor('default');
    this.root.classList.remove('dt-machine-mode');
    for (const element of [this.display, this.panel, this.bubble, this.orderBox]) element.remove();
  }

  /** Was gerade offen ist (fürs Tutorial) */
  get view(): Pick<ControlView, 'panel' | 'tsm' | 'toolPicker' | 'dialog' | 'clampLength' | 'bench' | 'ruler' | 'wheelAxis' | 'wheelStep'> {
    return {
      panel: this.panelMode,
      tsm: { ...this.tsmDraft },
      toolPicker: this.picker !== null,
      dialog: this.dialogKind,
      clampLength: this.clampDraft.length,
      bench: this.bench !== null,
      ruler: this.rulerOn,
      wheelAxis: this.wheelAxis,
      wheelStep: this.wheelStep,
    };
  }

  /** Bediener geht weg: nichts festhalten, kein Lineal, kein Taster */
  letGo(): void {
    this.releaseJog();
    this.closePicker();
    this.dropRuler();
    if (this.dialogKind !== 'crash') this.closeDialog();
    if (this.panelMode === 'werkzeug') this.panelMode = 'start';
    this.host.setCursor('default');
  }

  private readonly releaseJog = (): void => {
    this.session.jogKey = null;
    this.heldKeys.clear();
    for (const button of this.jogButtons.values()) button.classList.remove('held');
  };

  private tell(text: string | undefined, tone: 'info' | 'gut' | 'warnung' = 'info', ms = 6000 + (text?.length ?? 0) * 45): void {
    if (!text) return;
    this.message = { text, tone, until: performance.now() + ms };
  }

  private act(result: CommandResult): boolean {
    this.tell(result.message, result.ok ? 'info' : 'warnung');
    if (!result.ok) cue('fehler');
    this.slowKey = '';
    this.render();
    return result.ok;
  }

  // ------------------------------------------------------------ Maschinensteuertafel

  private button(label: string, x: number, y: number, w: number, h: number, action: (() => void) | null, cls = ''): HTMLButtonElement {
    const b = el('button', cls, label);
    b.type = 'button';
    b.tabIndex = -1;
    b.style.left = `${x}px`;
    b.style.top = `${y}px`;
    b.style.width = `${w}px`;
    b.style.height = `${h}px`;
    b.dataset.panel = keyName(label);
    if (action) b.addEventListener('click', action);
    this.panel.append(b);
    return b;
  }

  private caption(text: string, x: number, y: number, w: number): HTMLDivElement {
    const c = el('div', 'mc-cap', text);
    c.style.left = `${x}px`;
    c.style.top = `${y}px`;
    c.style.width = `${w}px`;
    this.panel.append(c);
    return c;
  }

  private buildPanel(): void {
    // Achskreuz
    const jog = (label: string, axis: Axis, dir: 1 | -1, x: number, y: number) => {
      const b = this.button(label, x, y, 28, 24, null);
      b.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        b.setPointerCapture(event.pointerId);
        this.startJog(axis, dir, event.shiftKey);
        b.classList.add('held');
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(type, this.releaseJog);
      this.jogButtons.set(label, b);
    };
    jog('+X', 'X', 1, 35, 4);
    jog('−Z', 'Z', -1, 5, 30);
    jog('+Z', 'Z', 1, 65, 30);
    jog('−X', 'X', -1, 35, 56);
    this.button('Rev.\n◂', 5, 56, 28, 24, () => this.act(this.session.swivelTurret(-1)));
    this.button('Rev.\n▸', 65, 56, 28, 24, () => this.act(this.session.swivelTurret(1)));
    const rapid = this.button('Eil-\ngang', 35, 30, 28, 24, () => {
      this.rapid = !this.rapid;
      rapid.classList.toggle('on', this.rapid);
    });
    this.jogButtons.set('rapid', rapid);
    this.caption('Achsen · Revolver', 5, 83, 88);

    // Handrad
    const wheel = document.createElementNS(NS, 'svg');
    wheel.setAttribute('viewBox', '0 0 76 76');
    wheel.setAttribute('class', 'mc-wheel');
    Object.assign(wheel.style, { left: '100px', top: '4px', width: '76px', height: '76px' });
    wheel.innerHTML =
      '<circle cx="38" cy="38" r="36" fill="#14110f"/><circle cx="38" cy="38" r="33" fill="#3d454c" stroke="#bdb7ae"/>' +
      '<g class="dial">' +
      Array.from({ length: 24 }, (_, i) => `<rect x="37.4" y="6" width="1.2" height="${i % 6 === 0 ? 7 : 4}" fill="#f4efe6" transform="rotate(${i * 15} 38 38)"/>`).join('') +
      '<circle cx="38" cy="17" r="6" fill="#f2c230" stroke="#14110f"/></g><circle cx="38" cy="38" r="9" fill="#8a8580" stroke="#14110f"/>';
    this.wheelDial = wheel.querySelector('.dial')!;
    this.wheelSvg = wheel;
    let last: number | null = null;
    let rest = 0;
    const angleOf = (event: PointerEvent) => {
      const r = wheel.getBoundingClientRect();
      return (Math.atan2(event.clientY - r.top - r.height / 2, event.clientX - r.left - r.width / 2) * 180) / Math.PI;
    };
    wheel.addEventListener('pointerdown', (event) => {
      wheel.setPointerCapture(event.pointerId);
      last = angleOf(event);
      rest = 0;
    });
    wheel.addEventListener('pointermove', (event) => {
      if (last === null) return;
      const now = angleOf(event);
      let d = now - last;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      last = now;
      // eine Raste alle 7,5°
      rest += d / 7.5;
      const clicks = Math.trunc(rest);
      if (clicks !== 0) {
        rest -= clicks;
        this.turnWheel(clicks);
      }
    });
    const end = () => {
      last = null;
    };
    wheel.addEventListener('pointerup', end);
    wheel.addEventListener('pointercancel', end);
    this.panel.append(wheel);
    this.panel.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const target = event.target as Element;
        if (target.closest('.mc-knob')) this.turnKnob(event.deltaY < 0 ? 1 : -1);
        else this.turnWheel(event.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    this.caption('Handrad (Mausrad)', 92, 83, 92);

    this.caption('Achse', 184, 4, 60);
    for (const [i, axis] of (['X', 'Z'] as const).entries()) {
      this.axisButtons.set(axis, this.button(axis, 184 + i * 31, 14, 29, 18, () => {
        this.wheelAxis = axis;
        this.markWheel();
      }));
    }
    this.caption('Schritt mm', 184, 38, 60);
    HANDWHEEL_STEPS.forEach((step, i) => {
      this.stepButtons.set(step, this.button(num(step), 184 + (i % 2) * 31, 48 + Math.floor(i / 2) * 18, 29, 16, () => {
        this.wheelStep = step;
        this.markWheel();
      }));
    });
    this.markWheel();

    // Vorschubregler
    const knob = document.createElementNS(NS, 'svg');
    knob.setAttribute('viewBox', '0 0 76 70');
    knob.setAttribute('class', 'mc-knob');
    Object.assign(knob.style, { left: '254px', top: '4px', width: '76px', height: '70px' });
    const ticks = OVERRIDES.filter((v) => v % 20 === 0)
      .map((v) => {
        const a = ((this.knobAngle(v) - 90) * Math.PI) / 180;
        const x = 38 + Math.cos(a) * 31;
        const y = 38 + Math.sin(a) * 31;
        return `<text x="${x.toFixed(1)}" y="${(y + 2.5).toFixed(1)}" text-anchor="middle" font-family="${FONT}" font-size="8" fill="#f4efe6">${v}</text>`;
      })
      .join('');
    knob.innerHTML =
      `${ticks}<circle cx="38" cy="38" r="21" fill="#14110f"/><circle cx="38" cy="38" r="19" fill="#bdb7ae"/>` +
      '<g class="pointer"><rect x="36.5" y="19" width="3" height="15" fill="#e0503c"/></g><circle cx="38" cy="38" r="6" fill="#5c6670"/>';
    this.knobPointer = knob.querySelector('.pointer')!;
    let dragging = false;
    const toAngle = (event: PointerEvent) => {
      const r = knob.getBoundingClientRect();
      const s = r.width / 76;
      let a = (Math.atan2(event.clientY - r.top - 38 * s, event.clientX - r.left - 38 * s) * 180) / Math.PI + 90;
      if (a > 180) a -= 360;
      return a;
    };
    const setByAngle = (event: PointerEvent) => {
      const a = toAngle(event);
      let best: number = OVERRIDES[0];
      for (const v of OVERRIDES) if (Math.abs(this.knobAngle(v) - a) < Math.abs(this.knobAngle(best) - a)) best = v;
      this.setOverride(best);
    };
    knob.addEventListener('pointerdown', (event) => {
      dragging = true;
      knob.setPointerCapture(event.pointerId);
      setByAngle(event);
    });
    knob.addEventListener('pointermove', (event) => {
      if (dragging) setByAngle(event);
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      knob.addEventListener(type, () => {
        dragging = false;
      });
    }
    this.panel.append(knob);
    this.knobText = this.caption('', 248, 83, 88);
    this.setOverride(Math.round(this.session.override * 100));

    // Tür und Reset (Reset schaltet auch die Spindel aus)
    this.doorButton = this.button('Tür', 344, 6, 46, 38, () => this.toggleDoor());
    this.button('Reset', 344, 48, 46, 38, () => this.act(this.session.reset()));

    this.button('NC-\nStart', 400, 6, 52, 80, () => this.ncStart(), 'mc-start');
    this.button('NC-\nStopp', 456, 6, 52, 80, () => this.ncStop(), 'mc-stop');
    this.estopButton = this.button('NOT-\nAUS', 518, 18, 56, 56, () => {
      this.session.emergencyStop();
      this.tell('Not-Aus! Alles steht. Reset löst ihn wieder.', 'warnung');
      this.render();
    }, 'mc-estop');
  }

  private knobAngle(value: number): number {
    return -140 + (value / 120) * 280;
  }

  private setOverride(percent: number): void {
    if (Math.round(this.session.override * 100) !== percent) cue('regler');
    this.session.override = percent / 100;
    this.knobPointer.setAttribute('transform', `rotate(${this.knobAngle(percent)} 38 38)`);
    this.knobText.textContent = `Vorschub ${percent} %`;
  }

  private turnKnob(dir: 1 | -1): void {
    const now = Math.round(this.session.override * 100);
    const index = OVERRIDES.findIndex((v) => v === now);
    this.setOverride(OVERRIDES[Math.min(OVERRIDES.length - 1, Math.max(0, index + dir))]!);
  }

  private markWheel(): void {
    for (const [axis, b] of this.axisButtons) b.classList.toggle('on', axis === this.wheelAxis);
    for (const [step, b] of this.stepButtons) b.classList.toggle('on', step === this.wheelStep);
  }

  private turnWheel(clicks: number): void {
    if (this.session.mode !== 'JOG') {
      this.tell('Das Handrad geht nur in JOG.', 'warnung');
      return;
    }
    const lock = this.session.doorLock;
    if (!lock.ok) {
      this.tell(lock.message, 'warnung');
      return;
    }
    this.wheelAngle += clicks * 7.5;
    this.wheelDial.setAttribute('transform', `rotate(${this.wheelAngle} 38 38)`);
    this.session.handwheel(this.wheelAxis, clicks, this.wheelStep);
  }

  private startJog(axis: Axis, dir: 1 | -1, shift: boolean): void {
    if (this.session.mode !== 'JOG') {
      this.tell('Die Achstasten gehen nur in JOG.', 'warnung');
      return;
    }
    if (this.session.emergency) {
      this.tell('Not-Aus ist gedrückt. Löse ihn mit Reset.', 'warnung');
      return;
    }
    const lock = this.session.doorLock;
    if (!lock.ok) {
      this.tell(lock.message, 'warnung');
      return;
    }
    if (this.session.probeRun) return;
    this.session.jogKey = { axis, dir, rapid: this.rapid || shift };
  }

  private ncStart(): void {
    if (this.session.mode === 'JOG') {
      if (this.panelMode === 'tsm') this.acceptTsm();
      else if (this.panelMode === 'werkzeug') this.act(this.session.startProbing());
      else this.tell('Programme starten in AUTO.', 'warnung');
      return;
    }
    this.message = null;
    this.act(this.session.ncStart());
  }

  private toggleDoor(): void {
    const result = this.session.toggleDoor();
    this.dropRuler();
    // die offene Tür klappt den Messtaster ein
    if (this.panelMode === 'werkzeug' && this.session.door === 'offen') this.panelMode = 'start';
    if (this.dialogKind === 'rohteil') this.closeDialog();
    if (result.ok) this.message = null;
    this.act(result);
    this.host.setCursor('default');
  }

  private ncStop(): void {
    this.session.ncStop();
    this.slowKey = '';
    this.render();
  }

  // ------------------------------------------------------------ Laufende Anzeige

  /** Jede Bildfolge: Werte und Meldungen nachführen. */
  update(): void {
    const s = this.session;
    for (const event of s.events.splice(0)) {
      if (event.type === 'meldung') this.tell(event.text, event.tone);
      if (event.type === 'kontakt') this.tell('Kontakt! Die Schneide kratzt am Werkstück. Z jetzt nicht mehr bewegen.', 'gut', 2500);
      if (event.type === 'crash') this.releaseJog();
      this.slowKey = '';
    }
    const p = s.displayPosition();
    this.posX.textContent = fixed(p.X);
    this.posZ.textContent = fixed(p.Z);
    const run = s.mode === 'AUTO' && s.busy ? s.run : null;
    const rest = run?.distanceToGo;
    this.restX.textContent = rest ? `→ ${fixed(rest.X, 2)}` : 'mm Ø';
    this.restZ.textContent = rest ? `→ ${fixed(rest.Z, 2)}` : 'mm';
    this.restX.classList.toggle('on', !!rest);
    this.restZ.classList.toggle('on', !!rest);

    const now = performance.now();
    if (now - this.lastSlow > 120) {
      this.lastSlow = now;
      this.renderLines();
      this.renderBubble(now);
      this.renderLamps();
      if (s.crash && this.dialogKind !== 'crash') this.showCrash();
      const key = this.stateKey();
      if (key !== this.slowKey && !this.picker) {
        this.slowKey = key;
        this.renderSub();
        this.renderSoftkeys();
        this.host.refresh();
      }
    }
  }

  /** Ändert sich dieser Text, wird der untere Bildschirmteil neu aufgebaut. */
  private stateKey(): string {
    const s = this.session;
    const run = s.run;
    return [
      s.mode, this.panelMode, s.toolId, s.spindle.on, s.door, s.clamp?.id, s.clamp?.touched, s.clamp?.finished, s.probeOut,
      s.probeTouched.X, s.probeTouched.Z, s.probeAxis, s.probeRun?.phase, this.panelMode === 'werkzeug' ? s.probeCheck()?.text : '', s.zeroState, s.zeroHint, s.zero?.source, run?.state, run?.halt, run?.stepIndex, run?.toolId, s.released,
      s.fallen !== null, s.clamp?.remainder, s.ruler.X, s.ruler.Z, this.rulerOn, run?.overloads.size, s.inspection?.nr, s.parts.length, s.emergency, s.single, s.tempo, !!s.crash, s.canSawOff, !!this.bench, s.contact !== null, s.contact ? s.scratchDepth.toFixed(2) : '',
      s.series.on, s.series.made, s.caughtCount, s.feeding, s.magazine, s.seriesNote, s.chipsFull, s.bench.length,
    ].join('|');
  }

  private render(): void {
    this.slowKey = this.stateKey();
    this.renderLines();
    this.renderSub();
    this.renderSoftkeys();
    this.renderBubble(performance.now());
    this.renderOrder();
    this.renderLamps();
    this.host.refresh();
  }

  /**
   * Fortschritt des Auftrags als kleines Schild oben im Sichtfenster. Das gibt es nur im Spiel,
   * darum steht es nicht auf dem Bildschirm der Steuerung.
   */
  private renderOrder(): void {
    const order = this.host.order();
    this.orderBox.hidden = !order;
    if (order) {
      this.orderBox.replaceChildren(...progressTag(order.progress, order.title));
      this.orderBox.title = progressText(order.progress);
    }
  }

  private renderLamps(): void {
    const s = this.session;
    this.doorButton.textContent = s.door === 'offen' ? 'Tür zu' : 'Tür auf';
    this.doorButton.classList.toggle('on', s.door === 'offen');
    this.estopButton.classList.toggle('on', s.emergency);
    this.wheelSvg.classList.toggle('off', s.mode !== 'JOG');
  }

  private renderLines(): void {
    const s = this.session;
    const run = s.run;
    const header = s.job?.program.header;
    const stateText = s.crash
      ? 'CRASH'
      : s.emergency
        ? 'NOT-AUS'
        : s.mode === 'JOG'
          ? header?.workOffset ?? ''
          : run?.missingTool
            ? 'T fehlt'
          : run
            ? { bereit: 'bereit', laeuft: 'läuft', halt: run.halt === 'pruefpunkt' ? 'Prüfpunkt' : 'Halt', stopp: 'Stopp', fertig: 'fertig', crash: 'CRASH' }[run.state]
            : 'bereit';
    this.head.replaceChildren(el('span', undefined, `${s.mode}${s.mode === 'AUTO' && s.single !== 'aus' ? ' · 1S' : ''}`), el('span', undefined, stateText));
    const line = (label: string, value: string, hot = false) => {
      const row = el('div', 'mc-line');
      row.append(el('span', undefined, label), el('b', hot ? 'hot' : undefined, value));
      return row;
    };
    const rows = [line('T', s.toolId ?? '–')];
    this.renderTech();
    const cut = s.cut;
    if (cut && cut.load > SPARK_LOAD) rows.push(line(`${Math.round(cut.load * 100)} %`, cut.detail, true));
    else if (cut && s.mode === 'AUTO') rows.push(line(`vc ${Math.round(cut.vc)}  ap ${num(cut.ap, 1)}  Pc ${num(cut.power, 1)}`, `${Math.round(cut.load * 100)} %`));
    else if (s.mode === 'AUTO') rows.push(line('Auslastung', '–'));
    else rows.push(line('Handrad', `${this.wheelAxis}  ${num(this.wheelStep)} mm`));
    this.lines.replaceChildren(...rows);
  }

  /** Drehzahl mit Drehrichtung und Vorschub, groß und von Weitem lesbar */
  private renderTech(): void {
    const s = this.session;
    const on = s.spindle.on;
    const move = s.mode === 'AUTO' && s.busy ? s.run?.currentMove : undefined;
    const percent = Math.round(s.override * 100);
    let feed = '0';
    let unit = 'mm/min';
    if (s.probeRun) feed = String(Math.round(PROBE_FEED * s.override));
    else if (move && s.run?.state === 'laeuft' && s.run.toolChangeLeft === null) {
      if (move.type === 'eilgang') feed = 'Eilgang';
      else {
        feed = fixed(move.feed * s.override, 3);
        unit = 'mm/U';
      }
    } else if (s.mode === 'JOG' && s.jogKey && s.override > 0) feed = s.jogKey.rapid ? 'Eilgang' : String(Math.round(JOG_FEED * s.override));
    if (feed === 'Eilgang') unit = '';
    const key = `${on}|${Math.round(s.spindle.rpm)}|${s.spindle.dir}|${feed}|${unit}|${percent}`;
    if (key === this.techKey) return;
    this.techKey = key;
    const tile = (letter: string, value: string, note: string, cls = '') => {
      const box = el('div', `mc-tile ${cls}`.trim());
      const big = el('div', 'mc-tile-big');
      big.append(el('i', undefined, letter), el('b', undefined, value));
      box.append(big, el('div', 'mc-tile-sub', note));
      return box;
    };
    const left = s.spindle.dir === 'M4';
    this.tech.replaceChildren(
      tile('S', on ? String(Math.round(s.spindle.rpm)) : '0', on ? `1/min  ${left ? '↺ M4 links' : '↻ M3 rechts'}` : 'Spindel steht', on ? (left ? 'warn' : 'on') : ''),
      tile('F', feed, `${unit}${unit ? ' · ' : ''}${percent} %`, percent === 0 ? 'warn' : feed !== '0' ? 'on' : ''),
    );
  }

  private renderBubble(now: number): void {
    if (this.message && now > this.message.until) this.message = null;
    const text = this.message?.text ?? (this.host.quiet() ? '' : this.hint());
    const tone = this.message?.tone ?? '';
    this.bubble.hidden = !text || !!this.bench;
    // Bei offener Tür steht Heinz oben; dort sitzt auch das Auftragsschild, darum rückt er daneben
    const dialog = this.dialogKind !== null;
    // ein Fenster wie „Rohteil spannen“ steht oben: dann bleibt Heinz unten, sonst läge er darunter
    const top = this.session.door === 'offen' && !dialog;
    this.orderBox.classList.toggle('covered', dialog);
    const tag = !this.orderBox.hidden && !dialog;
    this.bubble.className = `mc-bubble ${tone}${top ? ' top' : ''}${top && tag ? ' beside' : ''}`;
    this.bubble.replaceChildren(el('b', undefined, 'Heinz:'), el('span', undefined, text));
  }

  /** Was als Nächstes dran ist (Meister Heinz) */
  private hint(): string {
    const s = this.session;
    if (s.crash || !s.job) return '';
    if (s.emergency) return 'Not-Aus ist gedrückt. Reset löst ihn.';
    if (s.upkeep.broken) return 'Die Maschine hat eine Störung. Geh in die Werkstatt und beheb sie an der Werkbank, danach läuft das Programm weiter.';
    const missing = machiningSteps(s.job.program).map(({ step }) => step.tool).find((id) => !findTool(s.toolTable, id)?.measured);
    const zeroOk = s.zeroState === 'ok';
    const load = 'Öffne die Tür und klick aufs Futter, um ein Rohteil zu spannen.';
    if (this.rulerOn && s.canUseRuler) return 'Halt das Lineal oben auf das Teil (X) und rechts an die Planfläche (Z). Vergleich mit dem Wert der Steuerung.';
    if (s.fallen && s.door === 'offen') return 'Das Teil liegt in den Spänen. Greif es mit der Hand.';
    if (s.mode === 'JOG') {
      if (this.panelMode === 'werkzeug') {
        if (s.probeRun) return 'Die Maschine tastet selbst an. Sie hält, sobald der Knopf schaltet.';
        if (s.probeDone) return 'Vermessen! Fahr weg. „Rev. ▸“ holt gleich das nächste Werkzeug, „Fertig“ klappt den Taster ein.';
        const check = s.probeCheck();
        if (!check) return '';
        if (!s.probeAxis) return `${s.nextProbeAxis} fehlt noch, der Pfeil zeigt den Knopf. ${check.ready ? `Die Schneide steht richtig: Wähl rechts „Achse ${s.nextProbeAxis}“.` : check.text}`;
        return check.ready ? `${check.text} Drück NC-Start.` : check.text;
      }
      if (this.panelMode === 'werkstueck') {
        if (s.autoZeroPossible) return 'Von der Stange reicht „Auto“: Backenkante plus Bearbeitungsmaß. Von Hand geht es auch.';
        if (s.scratchDepth > 0.1) return `Du hast schon ${fixed(s.scratchDepth, 2)} mm weggenommen. Zieh das vom Aufmaß ab, sonst wird das Teil zu kurz.`;
        if (s.contact) return 'Angekratzt! Trag bei „Z hier =“ ein, wie viel noch übersteht, und drück Enter.';
        const ruler = s.rulerHere('Z');
        if (ruler !== null) return `Die Schneide steht laut Lineal ${fixed(ruler, 1)} mm vor der Planfläche. Trag bei „Z hier =“ diesen Abstand plus das Aufmaß ein.`;
        return 'Kratz die Planfläche mit dem Handrad an, bis Späne fliegen. Oder miss bei offener Tür und stehender Spindel mit dem Lineal den Abstand.';
      }
      if (this.panelMode === 'tsm') return 'T antippen und Werkzeug wählen, dann „Übernehmen“. Mit S läuft die Spindel los, ohne S wird nur gewechselt. Reset schaltet sie aus.';
      if (!s.clamp || s.clamp.remainder) return load;
      if (missing && s.toolId !== missing) return `${missing} ist noch nicht vermessen. Schwenk es mit „Rev.“ oder „T, S, M“ in Arbeitsstellung.`;
      if (missing) return `Drück „Werkzeug vermessen“, dann klappt der Messtaster für ${missing} aus.`;
      if (!zeroOk) return s.zeroState === 'fremd' ? `${s.job.program.header.workOffset} gehört gerade zu ${s.zeroOwner}. Setz den Nullpunkt neu oder nimm im Programmkopf einen anderen.` : 'Alle Werkzeuge sind vermessen. Jetzt „Werkstück vermessen“.';
      if (s.zeroHint) return `${s.zeroHint}. Prüf mit dem Lineal, ob Z noch stimmt.`;
      return 'Alles eingerichtet! Drück AUTO und fahr das Programm ein.';
    }
    const run = s.run;
    if (run?.missingTool) return `Stopp: ${s.missingText(run.missingTool)}`;
    if (run?.state === 'halt' && run.halt === 'pruefpunkt') return 'Prüfpunkt. Sieht der Abstand richtig aus? Zum Nachmessen: NC-Stopp, Tür auf, Lineal. Sonst weiter mit NC-Start.';
    if (run?.state === 'halt') return 'Satz fertig. Alles gut? Dann weiter mit NC-Start.';
    if (run?.state === 'stopp') return s.door === 'offen' ? 'Nimm das Lineal und miss nach. Danach Tür zu und NC-Start, oder Reset, wenn etwas nicht stimmt.' : 'Angehalten. Tür auf zum Messen, NC-Start fährt weiter, Reset bricht ab.';
    if (run?.state === 'laeuft') return '';
    if (s.fallen) return 'Das Teil ist in die Späne gefallen. Öffne die Tür und nimm es heraus.';
    if (!s.clamp || s.clamp.remainder) return s.barInSpindle && s.door === 'offen' ? 'Klick aufs Futter und zieh das Material heraus.' : load;
    if (s.inspection && !s.released) return 'Miss jetzt das erste Teil: Taste „Messplatz“.';
    if (s.clamp.finished && s.clamp.kind === 'stange') return s.door === 'offen' ? 'Das Teil hängt noch an der Stange: Säg es ab, oder ergänze den Abstich und starte noch einmal.' : 'Das Teil hängt noch an der Stange. Ergänze den Abstich und drück NC-Start, oder öffne die Tür und säg es ab.';
    if (s.clamp.finished) return s.door === 'offen' ? 'Klick das Teil im Futter an und nimm es heraus.' : 'Teil ist fertig. Tür auf und herausnehmen.';
    if (s.released) return s.inspection ? 'NC-Start startet das nächste Teil. Das letzte kannst du nebenher messen.' : 'Das Programm ist freigegeben. NC-Start startet das nächste Teil.';
    return 'Einfahren: Einzelsatz (1S) an, Vorschub herunterdrehen, dann NC-Start.';
  }

  // ------------------------------------------------------------ Unterer Bildschirmteil

  private renderSub(): void {
    const s = this.session;
    // Am Messplatz braucht das Protokoll den ganzen Bildschirm
    this.display.classList.toggle('bench', this.bench !== null);
    // Eingaben brauchen Platz: Dann weichen Handrad-Zeile und Auftragsfortschritt
    this.display.classList.toggle('form', s.mode === 'JOG' && this.panelMode !== 'start' && !this.bench);
    if (this.bench && s.inspection) {
      this.renderProtocol();
      return;
    }
    if (s.mode === 'AUTO') {
      this.renderAuto();
      return;
    }
    switch (this.panelMode) {
      case 'tsm':
        this.renderTsm();
        break;
      case 'werkzeug':
        this.renderToolMeasure();
        break;
      case 'werkstueck':
        this.renderWorkMeasure();
        break;
      default:
        this.renderChecklist();
    }
  }

  private checklistNodes(): HTMLElement[] {
    return this.session.checklist().map((item) => el('div', item.hint ? 'mc-hint' : item.ok ? 'mc-ok' : 'mc-bad', `${item.hint ? '!' : item.ok ? '✔' : '✖'} ${item.text}`));
  }

  private renderChecklist(): void {
    const s = this.session;
    const program = s.job?.program;
    this.sub.replaceChildren(
      el('div', 'mc-title', 'Einrichten'),
      ...this.checklistNodes(),
      ...(this.rulerOn ? this.gapNodes() : []),
      ...(program ? [el('div', 'mc-dim', `Ausspannlänge ${program.name ? 'laut Programm' : 'zum Üben'}: ${num(s.requiredProtrusion, 1)} mm`)] : []),
    );
  }

  private renderTsm(): void {
    const s = this.session;
    const form = el('div', 'mc-form');
    const toolButton = el('button', 'dt-input dt-tool-button');
    toolButton.type = 'button';
    toolButton.title = 'Werkzeug auswählen';
    const tool = findTool(s.toolTable, this.tsmDraft.tool);
    if (tool) toolButton.append(toolIcon(tool));
    toolButton.append(el('span', undefined, this.tsmDraft.tool || '—'), el('span', 'dt-tool-button-arrow', '▸'));
    toolButton.addEventListener('click', () => this.openPicker());
    const rpm = el('input', 'dt-input');
    rpm.value = this.tsmDraft.rpm;
    rpm.inputMode = 'numeric';
    rpm.placeholder = 'leer = nicht starten';
    rpm.addEventListener('input', () => {
      this.tsmDraft.rpm = rpm.value;
    });
    const m = el('button', 'dt-edge-toggle', this.tsmDraft.dir === 'M3' ? 'M3 rechts' : 'M4 links');
    m.type = 'button';
    m.append(el('span', 'dt-edge-swap', '⇄'));
    m.addEventListener('click', () => {
      this.tsmDraft.dir = this.tsmDraft.dir === 'M3' ? 'M4' : 'M3';
      this.renderSub();
    });
    form.append(el('span', 'mc-dim', 'T Werkzeug'), toolButton, el('span', 'mc-dim', 'S 1/min'), rpm, el('span', 'mc-dim', 'M'), m);
    const d = s.job?.program.header.XA ?? 0;
    const vc = s.material ? (s.material.vcCarbide[0] + s.material.vcCarbide[1]) / 2 : 0;
    const n = d > 0 ? Math.min(s.machine.maxRpm, Math.round(spindleSpeed(vc, d) / 50) * 50) : 0;
    const info = el('div', 'mc-dim', n > 0 ? `Richtwert für ${s.material?.name} bei Ø ${num(d, 1)}: vc ${Math.round(vc)} → n ≈ ${n} 1/min` : '');
    this.sub.replaceChildren(el('div', 'mc-title', 'T, S, M'), form, info);
  }

  private openTsm(): void {
    const s = this.session;
    const wanted = s.job ? machiningSteps(s.job.program).map(({ step }) => step.tool).find((id) => !findTool(s.toolTable, id)?.measured) : undefined;
    this.tsmDraft = {
      tool: wanted && s.toolTable.slots.includes(wanted) ? wanted : s.toolId ?? s.toolTable.slots.find((id) => id !== null) ?? '',
      rpm: s.spindle.on ? String(Math.round(s.spindle.rpm)) : '',
      dir: s.spindle.dir,
    };
    this.openPanel('tsm');
  }

  /** Werkzeugauswahl als Fenster, wie beim Werkzeug in den Zyklen */
  private openPicker(): void {
    this.closePicker();
    this.releaseJog();
    const done = () => {
      this.closePicker();
      this.render();
    };
    this.picker = new ToolPicker(
      { setSoftkeys: (keys, vertical) => this.host.setSoftkeys(keys, vertical) },
      {
        table: this.session.toolTable,
        current: this.tsmDraft.tool,
        allowedKinds: ['drehen-aussen', 'drehen-innen', 'abstecher', ...DRILL_KINDS],
        cycleName: 'T, S, M',
        note: 'Wählbar sind alle Werkzeuge im Revolver. Enter übernimmt, Esc bricht ab.',
        onPick: (id) => {
          this.tsmDraft.tool = id;
          done();
        },
        onCancel: done,
      },
    );
    this.root.insertBefore(this.picker.element, this.anchor);
  }

  /** Offene Werkzeugauswahl schließen (auch wenn die Ansicht gewechselt wird). */
  closePicker(): void {
    this.picker?.element.remove();
    this.picker = null;
  }

  private acceptTsm(): void {
    const text = this.tsmDraft.rpm.trim();
    const rpm = text === '' ? null : (parseDecimal(text) ?? Number.NaN);
    const ok = this.session.applyTsm(this.tsmDraft.tool || null, rpm, this.tsmDraft.dir);
    if (ok.ok) this.panelMode = 'start';
    this.act(ok);
  }

  private renderToolMeasure(): void {
    const s = this.session;
    const tool = s.tool;
    const row = (axis: Axis, length: number) => {
      if (tool && !s.probeAxesFor(tool).includes(axis)) return el('div', 'mc-dim', `– Länge ${axis}   ${fixed(length)} mm (Drehmitte, wird nicht gemessen)`);
      const done = s.probeTouched[axis];
      return el('div', done ? 'mc-ok' : undefined, `${done ? '✔' : '○'} Länge ${axis}   ${fixed(length)} mm`);
    };
    this.sub.replaceChildren(
      el('div', 'mc-title', 'Werkzeug vermessen'),
      ...(tool
        ? [
            el('div', 'mc-dim', `${tool.id}${tool.kind === 'abstecher' ? ` · Breite ${num(tool.cuttingWidth)} mm` : isDrillKind(tool.kind) ? ` · Ø ${num(tool.diameter ?? 0)} mm · Spitze ${tool.insertAngle ?? '?'}°` : ` · rε ${num(tool.noseRadius)} mm`}`),
            row('X', tool.lengthX),
            row('Z', tool.lengthZ),
            ...this.probeNodes(),
          ]
        : []),
    );
  }

  /** Gewählte Achse und ob die Schneide richtig vor dem Knopf steht */
  private probeNodes(): HTMLElement[] {
    const s = this.session;
    const axis = s.nextProbeAxis;
    if (!axis) return [el('div', 'mc-ok', s.tool && isDrillKind(s.tool.kind) ? 'Länge Z ist gemessen, mehr braucht ein Bohrer nicht.' : 'Beide Längen sind gemessen.')];
    const button = s.probeButton === 'oben' ? 'Knopf oben' : s.probeButton === 'unten' ? 'Knopf unten (innen)' : 'Knopf rechts';
    const check = s.probeCheck();
    return [
      el('div', 'mc-title', `Achse ${s.probeAxis ?? '–'} · ${button}`),
      el('div', s.probeRun ? 'mc-hint' : check?.ready ? 'mc-ok' : 'mc-bad', s.probeRun ? '● Messfahrt läuft' : `${check?.ready ? '✔' : '✖'} ${check?.text ?? ''}`),
      el('div', 'mc-dim', s.probeAxis ? 'NC-Start fährt gegen den Knopf.' : 'Rechts die Achse wählen, dann NC-Start.'),
    ];
  }

  /**
   * Werkstück vermessen: Die Eingabe steht oben, darunter in drei kurzen Zeilen, was zu tun ist.
   * Alles passt ohne Scrollen auf den Bildschirm.
   */
  private renderWorkMeasure(): void {
    const s = this.session;
    const header = s.job?.program.header;
    const name = header?.workOffset ?? 'G54';
    const zeroOk = s.zeroState === 'ok';
    const form = el('div', 'mc-form');
    const input = el('input', 'dt-input');
    input.value = this.manualValue;
    input.placeholder = 'Aufmaß';
    input.addEventListener('input', () => {
      this.manualValue = input.value;
    });
    form.append(el('span', undefined, '2 Z hier ='), input);
    const ruler = s.rulerHere('Z');
    const step1 = s.contact
      ? el('div', 'mc-ok', `1 ✔ angekratzt, ${fixed(s.scratchDepth, 2)} mm tief`)
      : ruler !== null
        ? el('div', 'mc-ok', `1 ✔ Lineal: Schneide ${fixed(ruler, 1)} mm vor der Fläche`)
        : el('div', undefined, '1 Planfläche ankratzen oder Abstand mit dem Lineal messen');
    const status = zeroOk ? `✔ gesetzt (${s.zero?.source})` : s.zeroState === 'fremd' ? `✖ gehört ${s.zeroOwner}` : '✖ fehlt';
    const title = el('div', 'mc-title mc-split');
    title.append(el('span', undefined, `Nullpunkt Z · ${name}`), el('span', zeroOk ? 'mc-ok' : 'mc-bad', status));
    const known = s.clamp?.knownAllowance ?? null;
    this.sub.replaceChildren(
      title,
      step1,
      form,
      el('div', 'mc-dim', s.contact || ruler === null
        ? `   = so viel steht noch über${known !== null ? `, gemessen ${fixed(known, 2)}` : ''}`
        : `   = Abstand ${fixed(ruler, 1)} + Aufmaß${known !== null ? ` (${fixed(known, 2)})` : ''}`),
      el('div', undefined, '3 „Nullpunkt setzen“ (Enter)'),
      ...(s.zeroHint ? [el('div', 'mc-hint', `! ${s.zeroHint}`)] : []),
      el('div', 'mc-dim', s.autoZeroPossible ? `Oder „Auto“: Backen + ${num(Math.abs(header?.ZB ?? 0))} mm` : this.allowanceText()),
    );
  }

  /** Was über das Aufmaß der zweiten Seite bekannt ist */
  private allowanceText(): string {
    const s = this.session;
    const known = s.clamp?.knownAllowance ?? null;
    if (known !== null) return `Aufmaß gemessen: ${fixed(known, 2)} mm`;
    if (s.clamp?.kind === 'halbfertig') return `Aufmaß laut Programm (ZA): ${num(s.job?.program.header.ZA ?? 0)} mm`;
    return '„Auto“ geht nur von der Stange.';
  }

  /** Abstand Schneide – Werkstück: Soll (Steuerung) gegen Ist (Lineal) */
  private gapNodes(): HTMLElement[] {
    const s = this.session;
    const soll = s.controlGap();
    if (!soll) return [];
    const box = el('div', 'mc-gap');
    const measured = (axis: Axis) => {
      const value = s.ruler[axis];
      if (value === null) return el('span', 'mc-dim', '–');
      return el('span', Math.abs(value - soll[axis]) > 0.75 ? 'mc-off' : 'mc-ok', fixed(value, 1));
    };
    box.append(
      el('span', undefined, 'Abstand mm'), el('span', undefined, 'X'), el('span', undefined, 'Z'),
      el('span', undefined, 'Soll (Steuerung)'), el('span', undefined, fixed(soll.X, 1)), el('span', undefined, fixed(soll.Z, 1)),
      el('span', undefined, 'Ist (Lineal)'), measured('X'), measured('Z'),
    );
    return [box];
  }

  private renderAuto(): void {
    const s = this.session;
    const run = s.run;
    const program = s.job?.program;
    const nodes: HTMLElement[] = [];
    const current = run && s.busy ? run.stepIndex : -1;
    const steps = el('div', 'mc-steps');
    // Fertige Sätze verschwinden, der laufende steht immer oben; was nicht mehr passt, wird gezählt
    const all = program?.steps ?? [];
    const finished = run?.state === 'fertig';
    const from = finished ? all.length : Math.max(0, current);
    const shown = all.slice(from, from + AUTO_ROWS);
    shown.forEach((step, k) => {
      const i = from + k;
      const over = run?.overloads.has(i) ?? false;
      steps.append(el('div', `mc-step${i === current ? ' on' : ''}${over ? ' over' : ''}`, `${over ? '! ' : ''}N${i + 1} ${describeStep(step).replace('Abspanen ', '')}${isMachining(step) ? ` · ${step.tool}` : ''}`));
    });
    const rest = all.length - from - shown.length;
    if (rest > 0) steps.append(el('div', 'mc-step mc-dim', `… noch ${rest} ${rest === 1 ? 'Satz' : 'Sätze'}`));
    if (finished) steps.append(el('div', 'mc-step mc-ok', '✔ Programm durchgelaufen'));
    nodes.push(el('div', 'mc-title', `${program?.name ?? ''}${from > 0 && !finished ? ` · ${from} fertig` : ''}`), steps);
    if (run?.missingTool) nodes.push(el('div', 'mc-bad', `✖ ${run.missingTool} fehlt im Revolver. Reset, laden, neu starten.`));
    const checking = run && run.halt === 'pruefpunkt' && (run.state === 'halt' || run.state === 'stopp');
    if (checking || this.rulerOn) {
      nodes.push(...this.gapNodes());
    } else if (!s.busy && !s.clamp?.finished) {
      nodes.push(...this.checklistNodes().filter((n) => !n.classList.contains('mc-ok')));
    }
    // Überlastete Zyklen: welcher Zyklus, welches Werkzeug, welcher Wert
    for (const o of [...(run?.overloads.values() ?? [])].slice(0, 3)) {
      nodes.push(el('div', 'mc-bad', `! N${o.stepIndex + 1} ${o.toolId}: ${o.reason}, ${o.detail}`));
    }
    const lot = summarizeLot(s.parts);
    if (!this.host.order() && lot.used + lot.half + lot.scrap > 0) {
      nodes.push(el('div', 'mc-dim', `Teile: ${lot.used} fertig${lot.half > 0 ? `, ${lot.half} nach 1. Spannung` : ''}, ${lot.scrap} Ausschuss${lot.unchecked > 0 ? `, ${lot.unchecked} nicht ganz geprüft` : ''}`));
    }
    nodes.push(el('div', s.released ? 'mc-ok' : 'mc-dim', s.released ? '✔ Programm freigegeben' : 'noch nicht eingefahren'));
    if (s.loader) {
      const line = s.series.on ? `Serie ${s.series.made}/${s.series.target}${s.feeding ? ' · Stange wird nachgeschoben' : ''}` : (s.seriesNote ?? 'Serie aus');
      nodes.push(el('div', s.series.on ? 'mc-ok' : 'mc-dim', `${line} · Magazin ${s.magazine}/${s.loader.magazine}${s.catcher ? ` · Fänger ${s.caughtCount}` : ''}`));
    }
    this.sub.replaceChildren(...nodes);
  }

  // ------------------------------------------------------------ Softkeys

  private openPanel(panel: Panel): void {
    this.panelMode = panel;
    this.render();
  }

  private backToStart(): void {
    this.session.endToolMeasure();
    this.openPanel('start');
  }

  private zoomKey(): Softkey {
    const renderer = this.host.renderer();
    const zoom = renderer?.zoom ?? 'auto';
    return {
      label: `Ansicht\n${zoom}`,
      action: () => {
        if (renderer) renderer.zoom = zoom === 'auto' ? 'nah' : zoom === 'nah' ? 'weit' : 'auto';
        this.renderSoftkeys();
      },
    };
  }

  private renderSoftkeys(): void {
    // solange das Werkzeugfenster offen ist, gehören die Softkeys ihm
    if (this.picker) return;
    const s = this.session;
    if (this.bench) {
      const sampled = s.bench[s.benchIndex]?.sample === true;
      this.host.setSoftkeys([
        sampled ? { label: 'Stichprobe\nin\nOrdnung', action: () => this.decide('fertig') } : { label: 'Teil verw.\nkomplett\nfertig', action: () => this.decide('fertig') },
        sampled ? EMPTY : { label: 'Neu\nspannen\numdrehen', action: () => this.decide('spannung1') },
        sampled ? EMPTY : { label: 'Neu spannen\ngleiche\nSeite', action: () => this.decide('gleich') },
        { label: 'Aus-\nschuss', action: () => this.decide('ausschuss') },
        { label: 'Nächstes\nMaß', action: () => this.bench?.measureNext() },
        s.bench.length > 1 ? { label: `Nächstes\nTeil\n(${s.benchIndex + 1}/${s.bench.length})`, action: () => this.nextBenchPart() } : EMPTY,
        { label: 'Zur\nMaschine', action: () => this.leaveBench() },
        { label: 'Rüst-\nprotokoll', action: () => this.toggleLedger() },
      ], NO_KEYS);
      return;
    }
    const common: Softkey[] = [
      this.zoomKey(),
      { label: 'Lineal', active: this.rulerOn, action: () => this.toggleRuler(), disabled: !s.canUseRuler && !this.rulerOn },
      { label: s.bench.length > 0 ? `Messplatz\n(${s.bench.length} ${s.bench.length === 1 ? 'Teil' : 'Teile'})` : 'Messplatz', action: () => this.openBench(), disabled: !s.inspection },
      { label: 'Rüst-\nprotokoll', action: () => this.toggleLedger(), active: this.dialogKind === 'protokoll' },
      { label: 'Simu-\nlation', action: () => this.host.simulate(), disabled: s.busy || (s.job?.program.steps.length ?? 0) === 0 },
    ];
    const saw: Softkey = s.canSawOff ? { label: 'Teil ab-\nsägen', action: () => this.sawOff() } : EMPTY;
    // Serie mit Stangenlader und Teilefänger
    const series: Softkey = s.loader
      ? { label: s.series.on ? `Serie\n${s.series.made}/${s.series.target}` : 'Serie\nstarten', active: s.series.on, action: () => this.toggleSeries() }
      : EMPTY;
    const sample: Softkey = s.catcher ? { label: 'Stich-\nprobe', action: () => this.takeSample(), disabled: s.caught.length === 0 } : EMPTY;
    if (s.mode === 'AUTO') {
      this.host.setSoftkeys(
        [
          // die beiden Arten des Einzelsatzes gibt es nur, wenn er eingeschaltet ist (1S)
          ...(s.single === 'aus' ? [EMPTY, EMPTY] : [
            { label: 'Halt 1\n(jeder Satz)', active: s.single === 'satz', action: () => this.setSingle('satz') },
            { label: 'Halt 2\n(je Zyklus)', active: s.single === 'schritt', action: () => this.setSingle('schritt') },
          ]),
          { label: `Zeitraffer\n×${s.tempo}`, active: s.tempo > 1, action: () => this.cycleTempo() },
          ...common,
        ],
        [saw, series, sample, ...NO_KEYS.slice(3)],
      );
      return;
    }
    const bottom: Softkey[] = [
      { label: 'T, S, M', active: this.panelMode === 'tsm', action: () => (this.panelMode === 'tsm' ? this.backToStart() : this.leaveMeasureThen(() => this.openTsm())) },
      { label: 'Werkzeug\nvermessen', active: this.panelMode === 'werkzeug', action: () => this.startToolMeasure() },
      { label: 'Werkstück\nvermessen', active: this.panelMode === 'werkstueck', action: () => this.leaveMeasureThen(() => this.openPanel('werkstueck')) },
      ...common,
    ];
    const vertical = [saw, ...NO_KEYS.slice(1)];
    const back: Softkey = { label: 'Zurück', action: () => this.backToStart() };
    if (this.panelMode === 'tsm') {
      vertical[1] = { label: 'Werkzeug\nwählen', action: () => this.openPicker() };
      vertical[6] = back;
      vertical[7] = { label: 'Über-\nnehmen\n(Enter)', action: () => this.acceptTsm() };
    } else if (this.panelMode === 'werkzeug') {
      vertical[0] = { label: 'Achse X', active: s.probeAxis === 'X', action: () => this.act(s.selectProbeAxis('X')), disabled: s.probeRun !== null || (s.tool ? isDrillKind(s.tool.kind) : false) };
      vertical[1] = { label: 'Achse Z', active: s.probeAxis === 'Z', action: () => this.act(s.selectProbeAxis('Z')), disabled: s.probeRun !== null };
      vertical[7] = { label: 'Fertig', action: () => this.backToStart() };
    } else if (this.panelMode === 'werkstueck') {
      vertical[0] = { label: 'Auto', action: () => this.setZeroAuto(), disabled: !s.autoZeroPossible };
      vertical[1] = { label: 'Null-\npunkt\nsetzen', action: () => this.setZeroManual() };
      vertical[7] = back;
    }
    this.host.setSoftkeys(bottom, vertical);
  }

  private leaveMeasureThen(next: () => void): void {
    this.session.endToolMeasure();
    next();
  }

  /** Serie ein/aus: so viele Teile, wie dem Auftrag noch fehlen */
  private toggleSeries(): void {
    const progress = this.host.order()?.progress;
    const target = progress ? progress.open + progress.machine : 100;
    this.act(this.session.toggleSeries(target));
    this.render();
  }

  /** Letztes Teil aus dem Teilefänger auf den Messplatz */
  private takeSample(): void {
    if (this.act(this.session.takeSample())) this.openBench();
    this.render();
  }

  private setSingle(value: MachineSession['single']): void {
    this.session.single = value;
    if (value !== 'aus') this.lastSingle = value;
    this.render();
  }

  /** Taste 1S */
  toggleSingle(): void {
    this.setSingle(this.session.single === 'aus' ? this.lastSingle : 'aus');
  }

  private cycleTempo(): void {
    const index = TEMPOS.findIndex((t) => t === this.session.tempo);
    this.session.tempo = TEMPOS[(index + 1) % TEMPOS.length]!;
    this.render();
  }

  private toggleRuler(): void {
    if (this.rulerOn) this.dropRuler();
    else if (this.session.canUseRuler) {
      this.rulerOn = true;
      const renderer = this.host.renderer();
      if (renderer) renderer.rulerActive = true;
    }
    this.render();
  }

  private dropRuler(): void {
    this.rulerOn = false;
    const renderer = this.host.renderer();
    if (renderer) {
      renderer.ruler = null;
      renderer.rulerActive = false;
      renderer.held = null;
      renderer.hover = null;
    }
  }

  // ------------------------------------------------------------ Hand in der Maschine (offene Tür)

  /** Maus über dem Fenster (interne Pixel) */
  pointerMove(x: number, y: number): void {
    const renderer = this.host.renderer();
    const s = this.session;
    if (!renderer || this.bench) return;
    const inside = renderer.insideWindow(x, y) && s.door === 'offen' && !s.crash;
    if (renderer.held) {
      renderer.held = { x, y };
      this.host.setCursor('grabbing');
      return;
    }
    if (this.rulerOn && !s.canUseRuler) this.dropRuler();
    renderer.ruler = inside && this.rulerOn ? { x, y } : null;
    renderer.hover = inside && !this.rulerOn && this.dialogKind === null ? renderer.hitTest(s, x, y) : null;
    this.host.setCursor(!inside ? 'default' : this.rulerOn ? 'none' : renderer.hover ? 'pointer' : 'grab');
  }

  pointerDown(x: number, y: number): void {
    const renderer = this.host.renderer();
    if (!renderer || this.bench || this.rulerOn || this.dialogKind !== null) return;
    this.pointerMove(x, y);
    if (renderer.hover === 'futter') {
      renderer.hover = null;
      this.openClampDialog();
    } else if (renderer.hover) {
      renderer.held = { x, y };
      renderer.hover = null;
      this.host.setCursor('grabbing');
    }
  }

  /** Loslassen: Das Teil kommt aus der Maschine auf den Messplatz. */
  pointerUp(): void {
    const renderer = this.host.renderer();
    if (!renderer?.held) return;
    renderer.held = null;
    this.host.setCursor('default');
    this.takePart();
  }

  // ------------------------------------------------------------ Rohteil spannen

  private openClampDialog(): void {
    const s = this.session;
    if (!s.job) return;
    const kinds = s.clampKinds;
    const suggested = s.suggestedKind;
    if (!suggested) {
      this.act({ ok: false, message: 'Für diesen Auftrag liegt kein Material mehr an der Maschine. Reservier im ERP neues.' });
      this.render();
      return;
    }
    this.clampDraft.kind = suggested;
    // Gibt es nur Stücke zum Einlegen, ist nichts einzustellen
    if (kinds.length === 1 && this.clampDraft.kind !== 'stange') {
      this.act(s.clampBlank(this.clampDraft.kind));
      this.render();
      return;
    }
    this.resetClampLength();
    this.renderClampDialog();
  }

  /** Startstellung: die Stange schaut nur heraus, beim Anschlag steht noch die letzte Länge */
  private resetClampLength(): void {
    const s = this.session;
    const kind = this.clampDraft.kind;
    if (kind !== 'stange') {
      this.clampDraft.length = s.insertProtrusion(kind);
      return;
    }
    const bar = s.clamp?.kind === 'stange' ? (s.clamp.stock.materialFront() ?? BAR_REST) : BAR_REST;
    const start = bar;
    const { min, max } = this.clampRange();
    this.clampDraft.length = Math.min(max, Math.max(min, min + Math.round((start - min) / 0.5) * 0.5));
  }

  /** Bereich des Schiebers für die Stange; die Länge aus dem Programm liegt genau auf einer Raste */
  private clampRange(): { min: number; max: number } {
    const s = this.session;
    const required = s.requiredProtrusion;
    const min = required - Math.floor((required - s.minProtrusion('stange')) / 0.5 + 1e-9) * 0.5;
    const wanted = Math.max(60, required * 1.6);
    return { min, max: min + Math.max(1, Math.floor((wanted - min) / 0.5)) * 0.5 };
  }

  private renderClampDialog(): void {
    const s = this.session;
    const job = s.job;
    if (!job) return;
    this.closeDialog();
    const h = job.program.header;
    const draft = this.clampDraft;
    const half = draft.kind === 'halbfertig';
    const bar = draft.kind === 'stange';
    const box = el('div', 'mc-dialog mc-clamp');
    const choices = el('div', 'mc-choices');
    for (const k of s.clampKinds) {
      const choice = el('button', `mc-choice${k === draft.kind ? ' on' : ''}`);
      choice.type = 'button';
      choice.append(el('b', undefined, BLANK_LABEL[k]), el('span', undefined, s.stockText(k) ?? 'zum Üben'));
      choice.addEventListener('click', () => {
        draft.kind = k;
        this.resetClampLength();
        this.renderClampDialog();
      });
      choices.append(choice);
    }
    const value = el('div', 'mc-length');
    const slider = el('input', 'mc-slider');
    slider.type = 'range';
    const { min, max } = this.clampRange();
    slider.min = String(min);
    slider.max = String(max);
    slider.step = '0.5';
    slider.value = String(draft.length);
    const show = () => {
      value.textContent = `${fixed(draft.length, 1)} mm`;
      this.updateGhost();
    };
    slider.addEventListener('input', () => {
      draft.length = Number(slider.value);
      show();
    });
    slider.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        slider.value = String(Number(slider.value) + (event.deltaY < 0 ? 0.5 : -0.5));
        draft.length = Number(slider.value);
        show();
      },
      { passive: false },
    );
    const buttons = el('div', 'mc-buttons');
    buttons.append(
      this.dialogButton(bar ? 'Spannen (Enter)' : 'Einlegen (Enter)', () => this.acceptClamp()),
      this.dialogButton('Abbrechen (Esc)', () => this.closeClampDialog()),
    );
    const help = el('div', 'mc-help', !bar ? `Liegt am Anschlag an. Programm: ${num(s.requiredProtrusion, 2)} mm` : `Programm: ZB ${num(Math.abs(h.ZB))} + ZA ${num(h.ZA)} = ${num(s.requiredProtrusion, 2)} mm ausspannen`);
    const row = el('div', 'mc-clamp-row');
    row.append(el('span', undefined, 'Ausspannlänge'), value);
    const note = half
      ? 'Umgedreht einlegen, so wie es aus der 1. Spannung kam.'
      : draft.kind === 'stange' ? 'Zieh das Material mit dem Schieber aus dem Spindelrohr.'
        : s.fitsSpindle ? 'Einfach einlegen: Der Anschlag im Spindelrohr hält die Länge.' : `Dicker als der Spindeldurchlass (Ø ${s.machine.spindleBore}): Es steckt höchstens so tief, wie die Backen breit sind.`;
    box.append(
      el('div', 'mc-dialog-title', `Rohteil spannen · Ø ${num(s.blankDiameter)} · ${s.material?.name ?? ''}`),
      choices,
      row,
      ...(bar ? [slider] : []),
      help,
      el('div', 'mc-dim', note),
      buttons,
    );
    this.dialog = box;
    this.dialogKind = 'rohteil';
    this.root.insertBefore(box, this.anchor);
    show();
    if (bar) slider.focus();
  }

  private updateGhost(): void {
    const renderer = this.host.renderer();
    const header = this.session.job?.program.header;
    if (!renderer || !header) return;
    renderer.ghost = {
      front: this.clampDraft.length,
      length: this.session.blankLength(this.clampDraft.kind),
      required: this.session.requiredProtrusion,
      radius: this.session.blankDiameter / 2,
      stock: this.clampDraft.kind === 'halbfertig' ? this.session.halfPreview() : null,
    };
  }

  private closeClampDialog(): void {
    this.closeDialog();
    this.render();
  }

  private acceptClamp(): void {
    if (this.act(this.session.clampBlank(this.clampDraft.kind, this.clampDraft.kind === 'stange' ? this.clampDraft.length : undefined))) this.closeClampDialog();
  }

  private startToolMeasure(): void {
    if (this.panelMode === 'werkzeug') {
      this.backToStart();
      return;
    }
    const result = this.session.startToolMeasure();
    if (result.ok) {
      this.panelMode = 'werkzeug';
      this.wheelStep = 0.1;
      this.markWheel();
      this.message = null;
      this.render();
    } else {
      this.act(result);
    }
  }

  private setZeroAuto(): void {
    if (this.act(this.session.setZeroAuto())) this.openPanel('start');
  }

  private setZeroManual(): void {
    const value = parseDecimal(this.manualValue) ?? Number.NaN;
    if (this.act(this.session.setZeroManual(value))) this.openPanel('start');
  }

  // ------------------------------------------------------------ Teil entnehmen, messen, entscheiden

  private sawOff(): void {
    const result = this.session.sawOff();
    this.act(result);
    if (result.ok && this.session.inspection) this.openBench();
  }

  private takePart(): void {
    const result = this.session.takePart();
    if (result.ok && this.session.inspection) {
      result.message = `${result.message ?? ''} Du kannst gleich das nächste Material spannen oder zuerst messen.`.trim();
    }
    this.act(result);
  }

  /** Liegt noch ein Teil auf dem Messplatz? Dann zeigen. */
  private openBench(): void {
    const s = this.session;
    const part = s.benchPart();
    if (!s.inspection || !part) return;
    this.closeBench();
    this.bench = new InspectionBench(s.inspection, part, (row, first) => {
      if (first) s.bookMeasurement(row.dimension.label);
      this.renderSub();
    });
    this.root.insertBefore(this.bench.element, this.anchor);
    this.render();
  }

  /** Das nächste Teil auf dem Messplatz nach vorn holen */
  private nextBenchPart(): void {
    const s = this.session;
    s.selectBench((s.benchIndex + 1) % s.bench.length);
    this.openBench();
  }

  /** Zurück an die Maschine, ohne schon über das Teil zu entscheiden */
  private leaveBench(): void {
    this.closeBench();
    this.render();
  }

  private closeBench(): void {
    this.bench?.element.remove();
    this.bench = null;
  }

  private renderProtocol(): void {
    const s = this.session;
    const inspection = s.inspection;
    if (!inspection) return;
    const table = el('table', 'mc-protocol');
    const head = el('tr');
    for (const text of ['', 'Merkmal', 'Soll', 'Ist', '']) head.append(el('th', undefined, text));
    table.append(head);
    inspection.rows.forEach((row, index) => {
      const tr = el('tr', 'mc-pick');
      tr.title = 'Klick misst dieses Merkmal';
      tr.addEventListener('click', () => this.bench?.measure(row.dimension.id));
      if (this.bench?.selected === row) tr.classList.add('on');
      const good = row.status === 'passend';
      const d = row.dimension;
      const hint = allowanceHint(row);
      const tolerance = d.finishedNominal !== undefined ? `(ab ${num(row.lowerLimit, 2)})` : -d.lowerDeviation === d.upperDeviation ? `±${num(d.upperDeviation, 2)}` : `+${num(d.upperDeviation, 2)}/${num(d.lowerDeviation, 2)}`;
      const thread = d.kind === 'thread';
      const name = thread ? d.label : d.kind === 'diameter' ? 'Ø' : d.kind === 'bore' ? 'Bohrung' : d.kind === 'depth' ? 'Tiefe' : d.kind === 'length' ? 'Länge' : d.kind === 'groove' ? 'Einstich' : d.inner ? (d.id.includes('back') ? 'Fase Bo. hi.' : 'Fase Bo. vo.') : d.id.includes('back') ? 'Fase hi.' : 'Fase vo.';
      tr.append(
        el('td', 'mc-nr', String(index + 1)),
        el('td', undefined, name),
        el('td', undefined, thread ? (d.inner ? '6H (Lehrdorn)' : '6g (Lehrring)') : `${num(d.nominal, 2)} ${tolerance}`),
        el('td', undefined, row.reading === null && !thread ? '–' : thread ? gaugeShort(d.inner === true, row.status) : fixed(row.reading ?? 0, 2)),
        el('td', row.status === null ? 'mc-dim' : hint ? 'mc-hint' : good ? 'mc-ok' : 'mc-bad', row.status === null ? 'offen' : hint ? 'Hinweis' : row.carried ? `${STATUS_TEXT[row.status]} (1. Sp.)` : STATUS_TEXT[row.status]),
      );
      table.append(tr);
      // Was die Lehre gezeigt hat, ausgeschrieben in einer eigenen Zeile (passt nicht in die Spalte „Ist“)
      if (thread && row.status !== null) {
        const extra = el('tr', 'mc-gauge');
        const cell = el('td', good ? 'mc-ok' : 'mc-bad', `Lehre: ${gaugeText(d.inner === true, row.status)}`);
        cell.colSpan = 4;
        extra.append(el('td', undefined, ''), cell);
        table.append(extra);
      }
      // Zwischenmaß: Aufmaß für die zweite Seite eigens ausweisen
      const planned = plannedAllowance(row);
      if (planned !== null) {
        const extra = el('tr', 'mc-allowance');
        const actual = measuredAllowance(inspection);
        extra.append(
          el('td', undefined, ''),
          el('td', undefined, 'Aufmaß'),
          el('td', undefined, `${num(d.nominal, 2)} − ${num(d.finishedNominal ?? 0, 2)} = ${num(planned, 2)}`),
          el('td', undefined, actual === null ? '–' : fixed(actual, 2)),
          el('td', undefined, ''),
        );
        table.append(extra);
      }
    });
    for (const s of inspection.surfaces) {
      const tr = el('tr');
      tr.append(
        el('td', undefined, ''),
        el('td', undefined, `Ra ${s.surface.kind === 'mantel' ? s.surface.label : s.surface.kind === 'stirn-vorne' ? 'vorne' : 'hinten'}`),
        el('td', undefined, `≤ ${num(s.surface.ra, 1)}`),
        el('td', undefined, s.nub ? 'Butzen' : s.ra === null ? '–' : fixed(s.ra, 1)),
        el('td', s.ok ? 'mc-ok' : 'mc-bad', s.ok ? 'OK' : s.nub ? 'planen' : s.raw ? 'roh' : 'zu rau'),
      );
      table.append(tr);
    }
    const rough = inspection.surfaces.find((s) => !s.ok);
    const open = inspection.rows.filter((row) => row.status === null).length;
    const notes: HTMLElement[] = [el('div', 'mc-note', this.adviceText())];
    const lengthRow = inspection.rows.find((row) => plannedAllowance(row) !== null);
    if (lengthRow) {
      const actual = measuredAllowance(inspection);
      notes.push(el('div', 'mc-dim', actual !== null ? `Aufmaß ${fixed(actual, 2)} mm: Das gibst du beim Ankratzen in der 2. Spannung ein.` : 'Miss die Länge, dann kennst du das Aufmaß für die 2. Spannung.'));
      const hint = allowanceHint(lengthRow);
      if (hint) notes.push(el('div', 'mc-hint', `! ${hint}`));
    }
    const worst = inspection.rows.find((row: ProtocolRow) => row.status !== null && row.status !== 'passend');
    const correction = worst ? suggestedCorrection(worst) : null;
    if (worst && correction !== null) {
      notes.push(el('div', 'mc-bad', `Korrektur unter OFS → Verschleiß: ΔX um ${fixed(correction, 2)} ändern.`));
      if (worst.status === 'uebermass') notes.push(el('div', 'mc-dim', 'Übermaß könnte man nacharbeiten, Untermaß ist Ausschuss.'));
    } else if (worst) {
      notes.push(el('div', 'mc-bad', 'Maß liegt außerhalb der Toleranz.'));
    } else if (open === 0 && !rough) {
      notes.push(el('div', 'mc-ok', 'Alle Maße und Oberflächen passen.'));
    } else {
      notes.push(el('div', 'mc-dim', `${open} Maße offen. Ungeprüft verwenden geht, aber Fehler merkt dann erst der Kunde.`));
    }
    if (rough?.raw) {
      // Rohfläche: An Vorschub oder Platte liegt es nicht, die Fläche wurde nie bearbeitet
      notes.push(el('div', 'mc-bad', rough.surface.kind === 'mantel'
        ? `${rough.surface.label}: Das ist noch die Oberfläche der Stange (Ra ${num(rough.ra ?? 0, 1)}). Sie wurde nicht überdreht. Gewalztes Material immer überdrehen; gezogenes oder geschliffenes darf nur roh bleiben, wenn seine Oberfläche reicht.`
        : `${rough.surface.label}: noch der Sägeschnitt. Plan die Fläche.`));
    } else if (rough && !rough.nub) notes.push(el('div', 'mc-bad', `${rough.surface.label}: zu rau. Kleinerer Vorschub, größerer Eckenradius, passende Schnittgeschwindigkeit oder frische Platte helfen.${s.upkeep.coolant < COOLANT_LOW ? ' Es fehlt auch Kühlschmierstoff.' : ''}`));
    const place = s.bench.length > 1 ? ` · Platz ${s.benchIndex + 1} von ${s.bench.length}` : '';
    this.sub.replaceChildren(el('div', 'mc-title', `Prüfprotokoll · Teil ${inspection.nr} · ${inspection.side}. Spannung${place}`), table, ...notes);
  }

  /** Vorschlag von Heinz nach dem Messen; entscheiden darf der Spieler frei. */
  private adviceText(): string {
    const inspection = this.session.inspection!;
    if (inspection.rows.some((row) => row.status === null)) return 'Heinz: Miss erst alles, dann sag ich dir, ob das Teil fertig ist oder noch eine Spannung braucht.';
    const part = findPart(inspection.partId);
    if (inspection.form) return `Heinz: Da passt die Form nicht zur Zeichnung, ${describeForm(inspection.form)}. Das Teil ist Ausschuss.`;
    const { finished, reasons } = inspection.next;
    if (part && inspection.rows.some((row) => row.status === 'untermaß')) return `Heinz: Untermaß lässt sich nicht retten, ${partProblems(inspection, part)[0] ?? 'das Teil ist zu klein'}. Das Teil ist Ausschuss.`;
    if (!finished) return `Heinz: Ich würd’s noch einmal umspannen, ${reasons.length > 1 ? `${reasons.slice(0, -1).join(', ')} und ${reasons.at(-1)}` : reasons[0]}. Nimm „Neu spannen, umdrehen“.`;
    const good = inspection.trulyBad.length === 0 && inspection.rows.every((row) => row.status === 'passend');
    return good ? 'Heinz: Für mich ist das Teil komplett fertig. Nimm „komplett fertig“.' : 'Heinz: Umspannen bringt hier nichts mehr, die Form ist komplett. Ob du es so verwendest, musst du selbst wissen.';
  }

  private decide(decision: PartDecision): void {
    const s = this.session;
    const first = !s.released;
    s.decide(decision);
    this.closeBench();
    // Liegen noch Teile auf dem Messplatz, bleibt man dort beim nächsten
    if (s.inspection && !(decision !== 'ausschuss' && first && s.released)) {
      this.openBench();
      this.tell(decision === 'ausschuss' ? 'Ausschuss. Nächstes Teil auf dem Messplatz.' : 'Entschieden. Nächstes Teil auf dem Messplatz.', decision === 'ausschuss' ? 'warnung' : 'gut');
      return;
    }
    if (decision !== 'ausschuss' && first && s.released) {
      s.single = 'aus';
      this.tell('Programm freigegeben! Ab jetzt läuft es ohne Halt durch.' + (decision === 'spannung1' || decision === 'gleich' ? ' Das Teil liegt für die nächste Spannung bereit.' : ' Nach jedem Teil: herausnehmen, neu spannen, NC-Start.'), 'gut');
    } else if (decision === 'spannung1') {
      this.tell('Das Teil liegt umgedreht für die nächste Spannung bereit. Öffne dafür das passende Programm.', 'gut');
    } else if (decision === 'gleich') {
      this.tell('Das Teil liegt für die nächste Spannung bereit, dieselbe Seite vorn. Öffne dafür das passende Programm.', 'gut');
    } else if (decision === 'fertig') {
      this.tell('Teil fertig.', 'gut');
    } else {
      this.tell('Ausschuss. Korrigiere erst die Ursache, dann fertige das nächste Teil.', 'warnung');
    }
    this.render();
  }

  // ------------------------------------------------------------ Fenster: Crash und Rüstprotokoll

  private closeDialog(): void {
    const renderer = this.host.renderer();
    if (renderer) renderer.ghost = null;
    this.dialog?.remove();
    this.dialog = null;
    this.dialogKind = null;
  }

  private dialogButton(label: string, action: () => void, disabled = false): HTMLButtonElement {
    const b = el('button', 'mc-button', label);
    b.type = 'button';
    b.disabled = disabled;
    b.addEventListener('click', action);
    return b;
  }

  private showCrash(): void {
    const s = this.session;
    const crash = s.crash;
    if (!crash) return;
    this.closeDialog();
    const box = el('div', 'mc-dialog');
    const buttons = el('div', 'mc-buttons');
    buttons.append(
      this.dialogButton(s.freeTravel ? 'Zeitreise\n(im Tutorial frei)' : `Zeitreise\n(noch ${s.timeTravels})`, () => {
        this.closeDialog();
        this.act(s.timeTravel());
      }, !s.canTimeTravel),
      this.dialogButton(crash.euros > 0 ? `Reparieren\n(${fixed(crash.euros, 2)} €)` : 'Aufräumen', () => {
        this.closeDialog();
        s.repair();
        this.render();
      }),
    );
    box.append(
      el('div', 'mc-dialog-title', `CRASH · ${crash.title}`),
      el('div', undefined, `Heinz: ${crash.explanation}`),
      el('div', 'mc-cost', `${crash.loss === 'werkzeug' ? `${crash.toolId} ist zerstört und muss neu gekauft werden. ` : crash.loss === 'platte' ? `Die Platte von ${crash.toolId} ist hin, du brauchst eine neue aus dem Lager. ` : ''}Schaden: ${fixed(crash.euros, 2)} € und ${clock(crash.minutes)} Ausfall (Lernmodus: halbe Kosten).`),
      buttons,
    );
    this.dialog = box;
    this.dialogKind = 'crash';
    this.root.insertBefore(box, this.anchor);
  }

  private toggleLedger(): void {
    if (this.dialogKind === 'protokoll') {
      this.closeDialog();
      this.renderSoftkeys();
      return;
    }
    if (this.dialogKind === 'crash') return;
    this.closeDialog();
    const s = this.session;
    const box = el('div', 'mc-dialog mc-ledger');
    const table = el('table');
    const row = (label: string, minutes: number, euros: number) => {
      const tr = el('tr');
      tr.append(el('td', undefined, label), el('td', undefined, `${num(minutes, 1)} min`), el('td', undefined, euros > 0 ? `${fixed(euros, 2)} €` : ''));
      return tr;
    };
    for (const entry of s.ledger) table.append(row(entry.label, entry.minutes, entry.euros));
    const total = s.ledgerTotal;
    table.append(row('Summe', total.minutes, total.euros));
    box.append(
      el('div', 'mc-dialog-title', 'Rüstprotokoll'),
      s.ledger.length === 0 ? el('div', 'mc-dim', 'Noch nichts gebucht.') : table,
      el('div', 'mc-dim', 'Zeit und Schäden sind auf Uhr und Konto gebucht.'),
    );
    const buttons = el('div', 'mc-buttons');
    buttons.append(this.dialogButton('Schließen (Esc)', () => this.toggleLedger()));
    box.append(buttons);
    this.dialog = box;
    this.dialogKind = 'protokoll';
    this.session.onAction('protokoll');
    this.root.insertBefore(box, this.anchor);
    this.renderSoftkeys();
  }

  // ------------------------------------------------------------ Tastatur

  /** true, wenn die Taste hier verarbeitet wurde */
  handleKey(event: KeyboardEvent): boolean {
    // Im Werkzeugfenster gelten nur seine Tasten und die rechten Softkeys (Umschalt + Ziffer)
    if (this.picker) return this.picker.handleKey(event) || !event.shiftKey;
    const target = event.target as HTMLElement | null;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLSelectElement;
    if (event.key === 'Escape') {
      if (this.dialogKind === 'protokoll') this.toggleLedger();
      else if (this.dialogKind === 'rohteil') this.closeClampDialog();
      else if (this.rulerOn) this.toggleRuler();
      else if (this.bench) this.leaveBench();
      else if (this.panelMode !== 'start') this.backToStart();
      else if (!this.session.busy && !this.bench && !this.session.crash) this.host.leave();
      return true;
    }
    const action = keyAction(event, 'maschine');
    // Enter bestätigt zuerst ein offenes Fenster oder eine Eingabe, erst dann zählt die Belegung
    if (event.key === 'Enter') {
      const confirm = this.dialogKind === 'rohteil' ? () => this.acceptClamp() : this.panelMode === 'tsm' ? () => this.acceptTsm() : this.panelMode === 'werkstueck' && typing ? () => this.setZeroManual() : null;
      if (confirm) {
        event.preventDefault();
        confirm();
        return true;
      }
    }
    if (typing || action === null) return false;
    const jog = JOG_KEYS[action];
    if (jog) {
      event.preventDefault();
      if (!this.heldKeys.has(event.code)) {
        this.heldKeys.add(event.code);
        this.startJog(jog[0], jog[1], event.shiftKey);
      }
      return true;
    }
    if (action === 'm-radplus' || action === 'm-radminus') {
      event.preventDefault();
      this.turnWheel(action === 'm-radplus' ? 1 : -1);
      return true;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return false;
    const commands: Partial<Record<KeyActionId, () => void>> = {
      'm-ncstart': () => this.ncStart(),
      'm-ncstopp': () => this.ncStop(),
      'm-reset': () => this.act(this.session.reset()),
      'm-tuer': () => this.toggleDoor(),
    };
    const run = commands[action];
    if (!run) return false;
    event.preventDefault();
    if (!event.repeat) run();
    return true;
  }

  handleKeyUp(event: KeyboardEvent): void {
    if (this.heldKeys.delete(event.code)) this.session.jogKey = null;
  }

  /** Beim Wechsel in einen anderen Bereich: kein Fenster der Maschine bleibt darüber stehen. */
  closeWindows(): void {
    this.closePicker();
    if (this.dialogKind !== 'crash') this.closeDialog();
    this.closeBench();
  }

  /** Nach OFS: Werkzeuge oder Nullpunkte können sich geändert haben. */
  refreshAll(): void {
    this.slowKey = '';
    this.render();
  }
}

/** Kurz fürs Protokoll: was die Gewindelehre über das Gewinde sagt */
function gaugeShort(inner: boolean, status: ProtocolRow['status']): string {
  if (status === null) return '–';
  if (status === 'passend') return 'passt';
  if (status === 'nicht messbar') return 'fehlt';
  const tight = inner ? status === 'untermaß' : status === 'uebermass';
  return tight ? (inner ? 'zu eng' : 'zu dick') : inner ? 'zu weit' : 'zu dünn';
}
