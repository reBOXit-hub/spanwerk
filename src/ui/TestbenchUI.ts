import {
  createDefaultAbspanen,
  createDefaultStechen,
  describeStep,
  validateProgram,
  type EdgeMode,
  type EdgeTreatment,
  type Issue,
  type Program,
  type ProgramStep,
} from '../cnc/program';
import type { SimulationResult } from '../cnc/simulator';
import { formatDecimal, parseDecimal } from '../core/decimal';
import { EXAMPLE_MATERIAL_ID } from '../data/examplePrograms';
import { findPart, type PartDefinition } from '../data/parts';
import { measurePart } from '../cnc/measurement';
import { BAUER_DL180 } from '../data/machines';
import { findMaterial } from '../data/materials';
import { ABSPANEN_HELP, HEADER_HELP } from '../data/texts';
import type { ToolCatalog, ToolKind } from '../data/tools';
import { findTool, loadedToolIds, toolCatalog } from '../cnc/toolTable';
import { copySteps, insertSteps, markedRange, removeSteps } from '../cnc/programEdit';
import {
  saveTestbench,
  type ManagedProgram,
  type TestbenchState,
} from './testbenchStorage';
import { TESTBENCH_CSS } from './testbenchStyles';
import { renderPartDrawing } from './partDrawing';
import { el, EMPTY, NO_KEYS, type Softkey } from './dom';
import { toolIcon } from './toolIcons';
import { loadMachineSetup, saveMachineSetup, type MachineSetup } from './toolStorage';
import { OffsetWindow, ToolPicker, type WindowHost } from './toolWindows';
import { MachineSession, type MachineMode } from '../cnc/machineSession';
import type { MachineRenderer } from '../scenes/machineRenderer';
import { MACHINE_CSS } from './machineStyles';
import { MachineUI } from './machineUI';
import type { SpeedMode } from '../cnc/program';

/**
 * Oberfläche der DIALOG-T-Testbank (M2): Arbeitsplan, Eingabemasken und
 * Simulationsanzeige als HTML über dem Spiel-Canvas. Die Spielregeln
 * (Prüfung, Simulation) stecken im CNC-Kern; hier wird nur angezeigt und eingegeben.
 */

export type FocusTarget = number | 'kopf' | null;

export interface PreviewRequest {
  program: Program;
  materialId: string;
  partId: string;
  setup: 1 | 2;
  tutorial: boolean;
  /** hervorgehobener Schritt (Index) oder Programmkopf */
  focusStep: FocusTarget;
  /** Parameter mit Eingabefokus, z. B. 'X1' */
  focusField: string | null;
  /** alle Werkzeuge der Werkzeugtabelle und die im Revolver eingebauten */
  tools: ToolCatalog;
  loadedTools: ReadonlySet<string>;
}

/** single = Einzelsatz an/aus, path = Bahn zeigen an/aus, tool = Werkzeug zeigen an/aus */
export type SimCommand = 'toggle' | 'slower' | 'faster' | 'finish' | 'restart' | 'single' | 'path' | 'tool';

export interface TestbenchEvents {
  /** Vorschau zeichnen; liefert das Simulationsergebnis für Meldungen zurück */
  preview(request: PreviewRequest): SimulationResult;
  startSimulation(program: Program, materialId: string, partId: string, setup: 1 | 2): void;
  simCommand(command: SimCommand): void;
  leaveSimulation(): void;
  /** Maschinenansicht betreten (true) oder verlassen (false) */
  machineView(active: boolean): void;
  machineRenderer(): MachineRenderer | null;
  /** Mauszeiger über dem Spielbild */
  setCursor(cursor: string): void;
}

export interface ViewLabel {
  x: number;
  y: number;
  text: string;
  color: string;
  /** Verankerung: 'left' = Text beginnt bei x, 'right' = endet bei x, 'center' = mittig */
  align?: 'left' | 'right' | 'center';
  /** ohne dunklen Hintergrund (z. B. Zahlen auf dem Lineal) */
  plain?: boolean;
}

export interface SimStatus {
  state: 'laeuft' | 'pause' | 'fertig' | 'crash';
  /** Faktor gegenüber Echtzeit (1 = so schnell wie die echte Maschine) */
  tempo: number;
  /** vergangene und gesamte Maschinenzeit in min */
  time: number;
  totalTime: number;
  stepText: string;
  moveKind: 'eilgang' | 'vorschub' | 'ruhe';
  moveText: string;
  /** Vorschub in mm/U */
  feed: number | null;
  /** Drehzahl in 1/min */
  rpm: number | null;
  /** Grund, falls die Drehzahl begrenzt ist ('S1' oder 'Maschine') */
  rpmLimit: string | null;
  /** Schnittgeschwindigkeit in m/min */
  vc: number | null;
  /** realer Vorschub (Bahngeschwindigkeit) in mm/min */
  vf: number | null;
  /** Position der Schneidenspitze (X als Durchmesser) */
  X: number | null;
  Z: number | null;
}

interface FieldSpec {
  key: string;
  label: string;
  title: string;
  /** tool = Knopf, der die Werkzeugauswahl öffnet */
  kind: 'number' | 'select' | 'text' | 'tool';
  unit?: string;
  options?: readonly { value: string; label: string }[];
}

type MaskState =
  | { context: 'kopf' }
  | { context: 'step'; index: number; isNew: boolean; kind: ProgramStep['kind'] };

const HEADER_FIELDS: readonly FieldSpec[] = [
  { key: 'name', label: 'Name', title: '', kind: 'text' },
  {
    key: 'workOffset',
    label: 'Nullpunkt',
    title: '',
    kind: 'select',
    options: ['G54', 'G55', 'G56', 'G57'].map((v) => ({ value: v, label: v })),
  },
  {
    key: 'blank',
    label: 'Rohteil',
    title: '',
    kind: 'select',
    options: [
      { value: 'zylinder', label: 'Zylinder' },
      { value: 'rohr', label: 'Rohr' },
    ],
  },
  { key: 'XA', label: 'XA', title: 'Außen-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'XI', label: 'XI', title: 'Innen-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'ZA', label: 'ZA', title: 'Rohteilbeginn', kind: 'number', unit: 'mm' },
  { key: 'ZI', label: 'ZI', title: 'Rohteilende', kind: 'number', unit: 'mm abs' },
  { key: 'ZB', label: 'ZB', title: 'Bearb.-Maß', kind: 'number', unit: 'mm abs' },
  { key: 'retract', label: 'Rückzug', title: '', kind: 'select', options: [{ value: 'einfach', label: 'einfach' }] },
  { key: 'XRA', label: 'XRA', title: 'Rückzug X', kind: 'number', unit: 'mm Ø' },
  { key: 'ZRA', label: 'ZRA', title: 'Rückzug Z', kind: 'number', unit: 'mm' },
  { key: 'XT', label: 'XT', title: 'WZW-Punkt X', kind: 'number', unit: 'mm Ø' },
  { key: 'ZT', label: 'ZT', title: 'WZW-Punkt Z', kind: 'number', unit: 'mm' },
  { key: 'SC', label: 'SC', title: 'Sicherheit', kind: 'number', unit: 'mm' },
  { key: 'S1', label: 'S1', title: 'Drehzahlgrenze', kind: 'number', unit: '1/min' },
];

const STEP_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Werkzeug', kind: 'tool' },
  { key: 'edge', label: 'D', title: 'Schneide', kind: 'number' },
  { key: 'F', label: 'F', title: 'Vorschub', kind: 'number', unit: 'mm/U' },
  {
    key: 'speedMode',
    label: 'V / S',
    title: '',
    kind: 'select',
    options: [
      { value: 'V', label: 'V (konst. vc)' },
      { value: 'S', label: 'S (Drehzahl)' },
    ],
  },
  { key: 'speed', label: 'V', title: 'Schnittgeschw.', kind: 'number', unit: 'm/min' },
  {
    key: 'machining',
    label: 'Bearbeitung',
    title: '',
    kind: 'select',
    options: [
      { value: 'schruppen', label: '▽ Schruppen' },
      { value: 'schlichten', label: '▽▽▽ Schlichten' },
    ],
  },
  {
    key: 'direction',
    label: 'Richtung',
    title: '',
    kind: 'select',
    options: [
      { value: 'laengs', label: 'längs' },
      { value: 'plan', label: 'plan' },
    ],
  },
  { key: 'X0', label: 'X0', title: 'Start-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'Z0', label: 'Z0', title: 'Start Z', kind: 'number', unit: 'mm' },
  { key: 'X1', label: 'X1', title: 'Fertig-Ø', kind: 'number', unit: 'mm Ø abs' },
  { key: 'Z1', label: 'Z1', title: 'Ende Z', kind: 'number', unit: 'mm abs' },
  { key: 'infeed', label: 'D', title: 'Zustellung', kind: 'number', unit: 'mm (Radius)' },
  { key: 'UX', label: 'UX', title: 'Aufmaß X', kind: 'number', unit: 'mm (Radius)' },
  { key: 'UZ', label: 'UZ', title: 'Aufmaß Z', kind: 'number', unit: 'mm' },
];

const STECHEN_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Abstechmeißel', kind: 'tool' },
  { key: 'edge', label: 'D', title: 'Schneide', kind: 'number' },
  { key: 'F', label: 'F', title: 'Vorschub', kind: 'number', unit: 'mm/U' },
  {
    key: 'speedMode',
    label: 'V / S',
    title: '',
    kind: 'select',
    options: [
      { value: 'V', label: 'V (konst. vc)' },
      { value: 'S', label: 'S (Drehzahl)' },
    ],
  },
  { key: 'speed', label: 'V', title: 'Schnittgeschw.', kind: 'number', unit: 'm/min' },
  {
    key: 'operation',
    label: 'Stechen',
    title: '',
    kind: 'select',
    options: [
      { value: 'abstechen', label: 'Abstechen' },
      { value: 'einstechen', label: 'Einstechen' },
    ],
  },
  { key: 'X1', label: 'X1', title: 'Außen-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'X2', label: 'X2', title: 'Ziel-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'Z0', label: 'Z0', title: 'Kante', kind: 'number', unit: 'mm' },
  { key: 'B', label: 'B', title: 'Einstichbreite', kind: 'number', unit: 'mm' },
];

const num = (v: number, digits = 3) => formatDecimal(v, digits);

function formatInt(value: number): string {
  return Math.round(value).toLocaleString('de-DE');
}

function formatTime(minutes: number): string {
  const total = Math.round(minutes * 60);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function issueMatches(issue: Issue, target: FocusTarget): boolean {
  return target === null ? issue.step === null : issue.step === target;
}

function uniqueProgramId(programs: readonly ManagedProgram[]): string {
  const ids = new Set(programs.map((program) => program.id));
  const base = `program-${Date.now()}`;
  let id = base;
  let suffix = 1;
  while (ids.has(id)) id = `${base}-${suffix++}`;
  return id;
}

export function speedUnit(mode: SpeedMode): '1/min' | 'm/min' {
  return mode === 'S' ? '1/min' : 'm/min';
}

export class TestbenchUI {
  private readonly root: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly left: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly labels: HTMLDivElement;
  private readonly softkeyBar: HTMLDivElement;
  private readonly vSoftkeyBar: HTMLDivElement;
  private readonly machineKeyBar: HTMLDivElement;
  private readonly clipboardMini: HTMLDivElement;
  private readonly style: HTMLStyleElement;
  private clipboardWindow: HTMLDivElement | null = null;
  private managerWindow: HTMLDivElement | null = null;
  /** Werkzeugtabelle und Nullpunkte der Maschine */
  private machineSetup: MachineSetup;
  private toolPicker: ToolPicker | null = null;
  private offsetWindow: OffsetWindow | null = null;
  private readonly windowHost: WindowHost = {
    setSoftkeys: (keys, vertical) => this.setSoftkeys(keys, vertical),
  };
  private clipboardZoom = 1;
  private clipboardPan = { x: 0, y: 0 };
  private selectedDimension: string | null = null;
  private lastPreview: SimulationResult | null = null;
  private managerSelectedId: string | null = null;
  private managerClipboard: { action: 'copy' | 'cut'; file: ManagedProgram } | null = null;
  private softkeys: Softkey[] = [];
  private vSoftkeys: Softkey[] = [];
  /** Anker der Markierung (Zeilenindex) oder null, wenn nicht markiert wird */
  private markAnchor: number | null = null;
  /** Zwischenablage für Kopieren/Ausschneiden */
  private clipboard: ProgramStep[] = [];
  /** Rückmeldung der letzten Aktion im Arbeitsplan, z. B. „2 Schritte kopiert“ */
  private planNote = '';
  /** Ansicht der Simulation (Spiegel der Einstellungen in der Szene) */
  private simView = { single: false, path: true, tool: true };
  /** Maskenwerte beim Öffnen, für „Eingabe zurücksetzen“ */
  private draftOriginal: Record<string, string> = {};

  private program: Program;
  private materialId: string;
  private partId: string;
  private setup: 1 | 2;
  private tutorial: boolean;
  private activeProgramId: string;
  private managerPrograms: ManagedProgram[];
  private cycleMenu: 'main' | 'drehen' = 'main';
  /** −1 = Programmkopf, 0…n−1 = Schritte, n = Programmende */
  private selected = -1;
  private mode: 'plan' | 'mask' | 'sim' | 'manager' | 'offset' | 'machine' = 'plan';
  /** Maschine vor der man in JOG/AUTO steht, und ihr Bedienpult */
  readonly session: MachineSession;
  readonly machineUi: MachineUI;
  /** OFS wurde von der Maschine aus geöffnet */
  private offsetFromMachine = false;
  private mask: MaskState | null = null;
  private draft: Record<string, string> = {};
  private inputs = new Map<string, HTMLInputElement | HTMLSelectElement | HTMLButtonElement>();
  private focusField: string | null = null;
  private helpText = '';
  private measureText = '';
  private simStatusBox: HTMLDivElement | null = null;
  private resultWindow: HTMLDivElement | null = null;
  private lastFileClick: { id: string; time: number } | null = null;
  private lastRowClick: { index: number; time: number } | null = null;

  private readonly onKeyDown = (event: KeyboardEvent) => this.handleKey(event);
  private readonly onKeyUp = (event: KeyboardEvent) => this.machineUi.handleKeyUp(event);

  constructor(
    parent: HTMLElement,
    private readonly events: TestbenchEvents,
    initial: TestbenchState,
  ) {
    this.program = initial.program;
    this.materialId = findMaterial(initial.materialId) ? initial.materialId : EXAMPLE_MATERIAL_ID;
    this.partId = initial.partId;
    this.setup = initial.setup === 2 ? 2 : 1;
    this.tutorial = initial.tutorial ?? true;
    this.activeProgramId = initial.activeProgramId;
    this.managerPrograms = initial.managerPrograms;
    this.machineSetup = loadMachineSetup(BAUER_DL180.turretSlots);

    this.style = el('style');
    this.style.textContent = TESTBENCH_CSS + MACHINE_CSS;
    document.head.appendChild(this.style);

    this.root = el('div', 'dt-root');
    this.status = el('div', 'dt-status');
    this.left = el('div', 'dt-left');
    this.hint = el('div', 'dt-hint');
    this.labels = el('div', 'dt-labels');
    this.softkeyBar = el('div', 'dt-softkeys');
    this.vSoftkeyBar = el('div', 'dt-vsoftkeys');
    this.machineKeyBar = el('div', 'dt-machine-keys');
    this.clipboardMini = el('div', 'dt-clipboard-mini');
    this.clipboardMini.addEventListener('click', () => this.renderClipboard());
    this.clipboardMini.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.clipboardZoom = Math.min(2.5, Math.max(0.7, this.clipboardZoom + (event.deltaY < 0 ? 0.1 : -0.1)));
        this.renderMiniClipboard();
      },
      { passive: false },
    );
    this.root.append(
      el('div', 'dt-view-frame'),
      this.labels,
      this.status,
      this.left,
      this.hint,
      this.clipboardMini,
      this.vSoftkeyBar,
      this.softkeyBar,
      this.machineKeyBar,
    );
    parent.appendChild(this.root);

    this.session = new MachineSession(
      BAUER_DL180,
      this.machineSetup.toolTable,
      this.machineSetup.workOffsets,
      (toolTable, workOffsets) => {
        this.machineSetup = { toolTable, workOffsets };
        saveMachineSetup(this.machineSetup);
      },
    );
    this.machineUi = new MachineUI(this.root, this.softkeyBar, this.session, {
      setSoftkeys: (keys, vertical) => this.setSoftkeys(keys, vertical),
      renderer: () => this.events.machineRenderer(),
      setCursor: (cursor) => this.events.setCursor(cursor),
      leave: () => this.leaveMachine(),
      refresh: () => this.renderStatus(),
    });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderMachineKeys();
    this.renderPlan();
  }

  /** Werkzeuge für Vorschau und Simulation: alle aus der Tabelle, eingebaut nur die im Revolver */
  private toolInfo(): { tools: ToolCatalog; loadedTools: ReadonlySet<string> } {
    return { tools: toolCatalog(this.machineSetup.toolTable), loadedTools: loadedToolIds(this.machineSetup.toolTable) };
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.machineUi.destroy();
    this.root.remove();
    this.style.remove();
  }

  /** Legt die Oberfläche genau über den Canvas (Position in CSS-Pixeln, ganzzahliger Zoom). */
  sync(left: number, top: number, zoom: number): void {
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
    this.root.style.transform = `scale(${zoom})`;
  }

  setViewLabels(labels: readonly ViewLabel[]): void {
    this.labels.replaceChildren(
      ...labels.map((l) => {
        const span = el('span', 'dt-label', l.text);
        span.style.left = `${Math.round(l.x)}px`;
        span.style.top = `${Math.round(l.y - 4)}px`;
        span.style.color = l.color;
        if (l.plain) span.style.background = 'none';
        if (l.align === 'right') span.style.transform = 'translateX(-100%)';
        if (l.align === 'center') span.style.transform = 'translateX(-50%)';
        return span;
      }),
    );
  }

  /** Messanzeige unter der Ansicht (Maus über dem Werkstück) */
  setMeasure(text: string | null): void {
    this.measureText = text ?? '';
    this.renderHint();
  }

  private toggleClipboard(): void {
    if (this.clipboardWindow) {
      this.clipboardWindow.remove();
      this.clipboardWindow = null;
      return;
    }
    this.renderClipboard();
  }

  private renderMiniClipboard(): void {
    const part = findPart(this.partId);
    this.clipboardMini.replaceChildren();
    this.clipboardMini.hidden = !part || this.mode === 'sim' || this.mode === 'manager' || this.mode === 'offset';
    if (!part || this.clipboardMini.hidden) return;

    const heading = el('div', 'dt-mini-heading', `Klemmbrett · ${part.name}`);
    const controls = el('div', 'dt-mini-controls');
    const zoomButton = (label: string, delta: number) => {
      const button = el('button', 'dt-mini-control', label);
      button.type = 'button';
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        this.clipboardZoom = Math.min(2.5, Math.max(0.7, this.clipboardZoom + delta));
        this.renderMiniClipboard();
      });
      return button;
    };
    controls.append(zoomButton('−', -0.15), zoomButton('+', 0.15));
    const frame = el('div', 'dt-mini-paper');
    const drawing = this.renderDrawing(part, true);
    drawing.classList.add('dt-mini-drawing');
    drawing.style.transform = `translate(${this.clipboardPan.x}px, ${this.clipboardPan.y}px) scale(${this.clipboardZoom})`;
    frame.append(drawing);
    frame.addEventListener('click', (event) => {
      event.stopPropagation();
      this.renderClipboard();
    });
    this.clipboardMini.append(heading, controls, frame);
  }

  private renderClipboard(): void {
    const part = findPart(this.partId);
    if (!part) return;
    this.clipboardWindow?.remove();
    this.clipboardWindow = null;
    const window = el('div', 'dt-clipboard-window');
    const heading = el('div', 'dt-clipboard-heading');
    heading.append(
      el('b', undefined, `Klemmbrett · ${part.name} · ${part.drawingNumber}`),
      document.createTextNode(`  Werkstoff ${part.material} · ${part.generalTolerance}`),
    );
    const controls = el('div', 'dt-clipboard-controls');
    const button = (label: string, action: () => void) => {
      const control = el('button', 'dt-clipboard-control', label);
      control.type = 'button';
      control.addEventListener('click', action);
      return control;
    };
    controls.append(
      button('−', () => {
        this.clipboardZoom = Math.max(0.7, this.clipboardZoom - 0.15);
        this.renderClipboard();
      }),
      button('+', () => {
        this.clipboardZoom = Math.min(2.5, this.clipboardZoom + 0.15);
        this.renderClipboard();
      }),
      button('Ansicht zurücksetzen', () => {
        this.clipboardZoom = 1;
        this.clipboardPan = { x: 0, y: 0 };
        this.renderClipboard();
      }),
      button('Schließen', () => this.toggleClipboard()),
    );
    const viewport = el('div', 'dt-drawing-viewport');
    const drawing = this.renderDrawing(part);
    const applyTransform = () => {
      drawing.style.transform = `translate(${this.clipboardPan.x}px, ${this.clipboardPan.y}px) scale(${this.clipboardZoom})`;
    };
    applyTransform();
    let drag: { x: number; y: number; panX: number; panY: number } | null = null;
    viewport.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, panX: this.clipboardPan.x, panY: this.clipboardPan.y };
      viewport.setPointerCapture(event.pointerId);
    });
    viewport.addEventListener('pointermove', (event) => {
      if (!drag) return;
      this.clipboardPan = {
        x: drag.panX + event.clientX - drag.x,
        y: drag.panY + event.clientY - drag.y,
      };
      applyTransform();
    });
    viewport.addEventListener('pointerup', () => {
      drag = null;
    });
    viewport.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        this.clipboardZoom = Math.min(2.5, Math.max(0.7, this.clipboardZoom + (event.deltaY < 0 ? 0.1 : -0.1)));
        applyTransform();
      },
      { passive: false },
    );

    const measurements = el('div', 'dt-drawing-measurements');
    measurements.append(el('div', 'dt-title', 'Prüfmaße · simuliertes Ergebnis'));
    if (!this.lastPreview?.valid) {
      measurements.append(el('div', 'dt-issue fehler', 'Programm zuerst fehlerfrei simulieren.'));
    } else {
      const cutoff = [...this.program.steps].reverse().find((step) => step.kind === 'stechen' && step.operation === 'abstechen');
      const results = measurePart(part, this.lastPreview.stock, cutoff?.Z0);
      for (const result of results) {
        const row = el('div', 'dt-measurement-row');
        row.dataset.dimension = result.dimension.id;
        if (this.selectedDimension === result.dimension.id) row.classList.add('dt-dimension-selected');
        const actual = result.actual === null ? '—' : `${num(result.actual, 2)} mm`;
        const tolerance = `${num(result.lowerLimit, 2)}–${num(result.upperLimit, 2)} mm`;
        const state = {
          passend: 'OK',
          uebermass: 'Übermaß',
          untermaß: 'Untermaß',
          'nicht messbar': 'nicht messbar',
        }[result.status];
        const statusClass = {
          passend: 'dt-measure-passend',
          uebermass: 'dt-measure-uebermass',
          untermaß: 'dt-measure-untermaß',
          'nicht messbar': 'dt-measure-nichtmessbar',
        }[result.status];
        row.append(
          el('span', undefined, result.dimension.label),
          el('span', undefined, `${actual} · ${tolerance}`),
          el('b', statusClass, state),
        );
        row.addEventListener('click', () => {
          this.selectedDimension = result.dimension.id;
          this.renderClipboard();
        });
        measurements.append(row);
      }
    }
    const hint = el('div', 'dt-tutorial-hint', part.tutorialHint);
    window.append(heading, controls, viewport, measurements, hint);
    viewport.append(drawing);
    this.clipboardWindow = window;
    this.root.insertBefore(window, this.softkeyBar);
  }

  private renderDrawing(part: PartDefinition, cropToPart = false): SVGSVGElement {
    return renderPartDrawing(part, {
      selectedDimension: this.selectedDimension,
      cropToPart,
      onSelect: (id) => {
        this.selectedDimension = id;
        this.renderClipboard();
      },
    });
  }

  // ------------------------------------------------------------ Statuszeile & Hinweis

  private renderStatus(): void {
    const material = findMaterial(this.materialId);
    const part = findPart(this.partId);
    const area =
      this.mode === 'sim'
        ? 'Simulation'
        : this.mode === 'mask'
          ? 'Programm · Maske'
          : this.mode === 'manager'
            ? 'Programm-Manager'
            : this.mode === 'offset'
              ? 'Parameter · Offset'
              : this.mode === 'machine'
                ? `Maschine · ${this.session.mode}`
                : 'Programm · Arbeitsplan';
    this.status.replaceChildren(
      el('b', undefined, 'DIALOG-T'),
      document.createTextNode(
        `  Testbank M3  │  ${area}  │  ${this.program.name}  │  ${part?.name ?? 'Freies Programm'} · Aufspannung ${this.setup}  │  ${material?.name ?? '?'}`,
      ),
    );
    this.clipboardMini.hidden = !part || this.mode === 'sim' || this.mode === 'manager' || this.mode === 'offset';
    this.renderMachineKeys();
  }

  private renderHint(): void {
    const children: Node[] = [];
    if (this.measureText) children.push(el('div', 'dt-measure', this.measureText));
    if (this.helpText) children.push(el('div', undefined, this.helpText));
    this.hint.replaceChildren(...children);
  }

  /** Waagerechte Softkeys (unten, Tasten 1–8) und senkrechte (rechts, Umschalt + 1–8) setzen. */
  private setSoftkeys(keys: Softkey[], vertical: Softkey[] = NO_KEYS): void {
    this.softkeys = keys;
    this.vSoftkeys = vertical;
    this.softkeyBar.replaceChildren(...this.makeButtons(keys, false));
    this.vSoftkeyBar.replaceChildren(...this.makeButtons(vertical, true));
  }

  private makeButtons(keys: Softkey[], vertical: boolean): HTMLButtonElement[] {
    return Array.from({ length: 8 }, (_, i) => {
      const key = keys[i];
      const button = el('button', 'dt-softkey');
      button.type = 'button';
      if (!key || !key.label) {
        button.classList.add('dt-empty');
        return button;
      }
      button.append(el('span', 'dt-key', vertical ? `⇧${i + 1}` : String(i + 1)), document.createTextNode(key.label));
      button.disabled = key.disabled === true || !key.action;
      if (key.active) button.classList.add('dt-active');
      button.addEventListener('click', () => this.pressSoftkey(i, vertical));
      return button;
    });
  }

  private pressSoftkey(index: number, vertical = false): void {
    const key = (vertical ? this.vSoftkeys : this.softkeys)[index];
    if (key && key.action && !key.disabled) key.action();
  }

  private renderMachineKeys(): void {
    const machine = this.mode === 'machine';
    const blocked = this.mode === 'mask' || this.mode === 'offset';
    // Läuft an der Maschine ein Programm (oder steht ein Crash an), bleibt man davor stehen
    const held = machine && (this.session.busy || this.session.crash !== null);
    const buttons = [
      { label: 'JOG', title: 'JOG: vor die Maschine treten und einrichten', disabled: this.mode === 'mask' || held, action: () => this.enterMachine('JOG') },
      {
        label: '1S',
        title: 'Einzelsatz',
        disabled: this.mode !== 'sim' && !machine,
        action: () => (machine ? this.machineUi.toggleSingle() : this.events.simCommand('single')),
      },
      { label: 'AUTO', title: 'AUTO: Programm an der Maschine fahren', disabled: this.mode === 'mask' || held, action: () => this.enterMachine('AUTO') },
      {
        label: 'PM',
        title: 'Programm-Manager',
        disabled: blocked || held,
        action: () => {
          if (this.mode === 'manager') {
            this.closeProgramManager();
            return;
          }
          if (machine) this.closeMachine();
          if (this.mode === 'sim') this.events.leaveSimulation();
          this.openProgramManager();
        },
      },
      {
        label: 'PRG',
        title: 'Programm',
        disabled: this.mode === 'plan' || held,
        action: () => {
          // „Programm“ führt immer zum Arbeitsplan, auch aus dem OFS-Fenster an der Maschine
          if (this.offsetFromMachine) this.closeOffset();
          if (this.mode === 'machine') this.leaveMachine();
          else if (this.mode === 'sim') this.leaveSimulation();
          else if (this.mode === 'manager') this.closeProgramManager();
          else if (this.mode === 'offset') this.closeOffset();
          else this.renderPlan();
        },
      },
      {
        label: 'OFS',
        title: 'Offset: Werkzeugliste, Verschleiß, Nullpunkte',
        disabled: this.mode === 'mask' || this.mode === 'sim' || held,
        action: () => (this.mode === 'offset' ? this.closeOffset() : this.openOffset()),
      },
    ];
    const single = machine && this.session.mode === 'AUTO' && this.session.single !== 'aus';
    const activeLabel = machine
      ? this.session.mode
      : this.mode === 'manager'
        ? 'PM'
        : this.mode === 'offset'
          ? 'OFS'
          : this.mode === 'sim'
            ? ''
            : 'PRG';
    this.machineKeyBar.replaceChildren(
      ...buttons.map(({ label, title, disabled, action }) => {
        const button = el('button', 'dt-mode-key', label);
        if (label === activeLabel || (label === '1S' && single)) button.classList.add('dt-active');
        button.type = 'button';
        button.title = title;
        button.setAttribute('aria-label', title);
        button.disabled = disabled;
        if (action) button.addEventListener('click', action);
        return button;
      }),
    );
  }

  // ------------------------------------------------------------ Maschine (JOG und AUTO)

  get atMachine(): boolean {
    return this.mode === 'machine';
  }

  private enterMachine(mode: MachineMode): void {
    if (this.mode === 'sim') {
      this.simStatusBox = null;
      this.closeResultWindow();
      this.events.leaveSimulation();
    }
    this.offsetWindow?.element.remove();
    this.offsetWindow = null;
    this.offsetFromMachine = false;
    this.managerWindow?.remove();
    this.managerWindow = null;
    this.clipboardWindow?.remove();
    this.clipboardWindow = null;
    this.markAnchor = null;
    this.mode = 'machine';
    this.events.machineView(true);
    this.setViewLabels([]);
    this.session.setTables(this.machineSetup.toolTable, this.machineSetup.workOffsets);
    this.session.loadJob({
      id: this.activeProgramId,
      program: this.program,
      materialId: this.materialId,
      part: findPart(this.partId),
      setup: this.setup,
    });
    this.machineUi.show(mode);
    this.machineUi.refreshAll();
    this.renderStatus();
  }

  private closeMachine(): void {
    this.machineUi.hide();
    this.events.machineView(false);
    this.setViewLabels([]);
    this.mode = 'plan';
  }

  private leaveMachine(): void {
    this.closeMachine();
    this.renderPlan();
  }

  // ------------------------------------------------------------ Arbeitsplan

  private changed(): void {
    const current = this.managerPrograms.findIndex((file) => file.id === this.activeProgramId);
    if (current >= 0) {
      this.managerPrograms[current] = {
        id: this.activeProgramId,
        program: this.program,
        materialId: this.materialId,
        partId: this.partId,
        setup: this.setup,
        tutorial: this.tutorial,
      };
    }
    saveTestbench({
      program: this.program,
      materialId: this.materialId,
      partId: this.partId,
      setup: this.setup,
      tutorial: this.tutorial,
      activeProgramId: this.activeProgramId,
      managerPrograms: this.managerPrograms,
    });
  }

  private focusTargetOfSelection(): FocusTarget {
    if (this.selected < 0) return 'kopf';
    if (this.selected >= this.program.steps.length) return null;
    return this.selected;
  }

  private renderPlan(): void {
    this.mode = 'plan';
    this.mask = null;
    this.inputs.clear();
    this.focusField = null;
    this.selected = Math.min(Math.max(this.selected, -1), this.program.steps.length);

    const result = this.events.preview({
      program: this.program,
      materialId: this.materialId,
      partId: this.partId,
      setup: this.setup,
      tutorial: this.tutorial,
      focusStep: this.focusTargetOfSelection(),
      focusField: null,
      ...this.toolInfo(),
    });
    this.lastPreview = result;

    const marked = new Set(this.markAnchor === null ? [] : this.targetIndices());
    const list = el('div', 'dt-list');
    const addRow = (index: number, nr: string, title: string, sub: string, issues: Issue[]) => {
      const row = el('div', 'dt-row');
      if (index === this.selected) row.classList.add('dt-selected');
      if (marked.has(index)) row.classList.add('dt-marked');
      const worst = issues.some((i) => i.severity === 'fehler') ? 'fehler' : issues.some((i) => i.severity === 'warnung') ? 'warnung' : null;
      row.append(el('span', undefined, nr), el('span', undefined, title), el('span', worst ? `dt-mark-${worst}` : undefined, worst === 'fehler' ? '✖' : worst ? '!' : ''));
      if (sub) row.append(el('span', 'dt-sub', sub));
      // Ein Klick zeichnet den Arbeitsplan neu, darum erkennen wir den Doppelklick
      // selbst: zweimal dieselbe Zeile innerhalb von 400 ms.
      row.addEventListener('click', () => {
        const now = performance.now();
        const isDouble = this.lastRowClick?.index === index && now - this.lastRowClick.time < 400;
        this.lastRowClick = isDouble ? null : { index, time: now };
        this.selected = index;
        if (isDouble) this.editSelected();
        else this.renderPlan();
      });
      list.append(row);
    };

    const h = this.program.header;
    const blankText = h.blank === 'rohr' ? `Rohr Ø${num(h.XA)}/Ø${num(h.XI)}` : `Zylinder Ø${num(h.XA)}`;
    addRow(-1, 'P', 'Programmkopf', `${h.workOffset} · ${blankText} · ZA ${num(h.ZA)} · ZI ${num(h.ZI)} · ZB ${num(h.ZB)}`,
      result.issues.filter((i) => i.step === 'kopf'));
    this.program.steps.forEach((step, i) => {
      const speed = `${step.speedMode}${num(step.speed)}`;
      const measures =
        step.kind === 'abspanen'
          ? `X0 ${num(step.X0)} Z0 ${num(step.Z0)} → X1 ${num(step.X1)} Z1 ${num(step.Z1)}`
          : step.operation === 'abstechen'
            ? `X1 ${num(step.X1)} → X2 ${num(step.X2)} · Z0 ${num(step.Z0)}`
            : `X1 ${num(step.X1)} → X2 ${num(step.X2)} · Z0 ${num(step.Z0)} · B ${num(step.B)}`;
      addRow(i, `N${i + 1}`, describeStep(step),
        `${step.tool} F${num(step.F)} ${speed} · ${measures}`,
        result.issues.filter((iss) => iss.step === i));
    });
    addRow(this.program.steps.length, 'E', 'Programmende', '', []);

    this.left.replaceChildren(el('div', 'dt-title', `Arbeitsplan · ${this.program.name}`), list, this.renderIssues(result, this.focusTargetOfSelection()));

    if (this.markAnchor !== null) {
      this.helpText = `Markieren: ${marked.size} ${marked.size === 1 ? 'Schritt' : 'Schritte'} markiert. Bereich mit Pfeiltasten oder Klick ändern, dann Kopieren, Ausschneiden oder Löschen.`;
    } else {
      this.helpText =
        (this.planNote ? `${this.planNote} ` : '') +
        'Doppelklick oder Enter: ändern. Tasten 1–8: untere Softkeys, Umschalt + 1–8: rechte Softkeys.';
    }
    this.planNote = '';
    this.renderHint();
    this.renderStatus();
    this.renderMiniClipboard();
    if (this.clipboardWindow) this.renderClipboard();

    const onStep = this.selected >= 0 && this.selected < this.program.steps.length;
    const hasTargets = this.targetIndices().length > 0;
    const marking = this.markAnchor !== null;
    const vertical: Softkey[] = [
      { label: 'Markieren', action: () => this.toggleMarking(), active: marking, disabled: this.program.steps.length === 0 },
      { label: 'Kopieren', action: () => this.copyTargets(), disabled: !hasTargets },
      { label: 'Aus-\nschneiden', action: () => this.cutTargets(), disabled: !hasTargets },
      { label: 'Einfügen', action: () => this.pasteClipboard(), disabled: this.clipboard.length === 0 },
      { label: 'Löschen', action: () => this.deleteTargets(), disabled: !hasTargets },
      EMPTY,
      EMPTY,
      EMPTY,
    ];
    this.setSoftkeys([
      this.cycleMenu === 'main'
        ? { label: 'Drehen', action: () => this.openCycleGroup('drehen') }
        : { label: 'Abspannen', action: () => this.newAbspanenCycle(), disabled: marking },
      this.cycleMenu === 'main'
        ? { label: 'Kontur\ndrehen', disabled: true }
        : { label: 'Stechen', action: () => this.newStechenCycle(), disabled: marking },
      this.cycleMenu === 'main'
        ? { label: 'Bohren', disabled: true }
        : { label: 'Gewinde', disabled: true },
      this.cycleMenu === 'main'
        ? { label: 'Fräsen', disabled: true }
        : { label: 'Freistich', disabled: true },
      this.cycleMenu === 'main'
        ? { label: 'Simulation', action: () => this.startSimulation(), disabled: marking || this.program.steps.length === 0 }
        : { label: 'Zurück', action: () => this.closeCycleGroup() },
      this.cycleMenu === 'main' ? { label: 'Diverses', disabled: true } : EMPTY,
      { label: 'Ändern', action: () => this.editSelected(), disabled: marking || this.selected >= this.program.steps.length },
      { label: 'Schritt\nlöschen', action: () => this.deleteTargets(), disabled: marking ? !hasTargets : !onStep },
    ], vertical);
  }

  private openCycleGroup(group: 'drehen'): void {
    this.cycleMenu = group;
    this.renderPlan();
  }

  private closeCycleGroup(): void {
    this.cycleMenu = 'main';
    this.renderPlan();
  }

  // ------------------------------------------------------------ Markieren, Kopieren, Einfügen

  /** Schritte, auf die Kopieren/Ausschneiden/Löschen wirken: Markierung oder aktueller Schritt. */
  private targetIndices(): number[] {
    const count = this.program.steps.length;
    if (this.markAnchor !== null) return markedRange(this.markAnchor, this.selected, count);
    return this.selected >= 0 && this.selected < count ? [this.selected] : [];
  }

  private toggleMarking(): void {
    this.markAnchor = this.markAnchor === null ? Math.min(Math.max(this.selected, 0), this.program.steps.length - 1) : null;
    if (this.markAnchor !== null) this.selected = this.markAnchor;
    this.renderPlan();
  }

  private stepWord(n: number): string {
    return n === 1 ? '1 Schritt' : `${n} Schritte`;
  }

  private copyTargets(): void {
    const targets = this.targetIndices();
    if (targets.length === 0) return;
    this.clipboard = copySteps(this.program.steps, targets);
    this.markAnchor = null;
    this.planNote = `${this.stepWord(targets.length)} kopiert.`;
    this.renderPlan();
  }

  private cutTargets(): void {
    const targets = this.targetIndices();
    if (targets.length === 0) return;
    this.clipboard = copySteps(this.program.steps, targets);
    this.program.steps = removeSteps(this.program.steps, targets);
    this.selected = Math.min(...targets) - 1;
    this.markAnchor = null;
    this.planNote = `${this.stepWord(targets.length)} ausgeschnitten.`;
    this.changed();
    this.renderPlan();
  }

  /** Fügt die Zwischenablage hinter der aktuellen Zeile ein (auf dem Programmkopf: ganz vorne). */
  private pasteClipboard(): void {
    if (this.clipboard.length === 0) return;
    const at = Math.min(this.selected + 1, this.program.steps.length);
    this.program.steps = insertSteps(this.program.steps, at, this.clipboard);
    this.selected = at + this.clipboard.length - 1;
    this.markAnchor = null;
    this.planNote = `${this.stepWord(this.clipboard.length)} eingefügt.`;
    this.changed();
    this.renderPlan();
  }

  private deleteTargets(): void {
    const targets = this.targetIndices();
    if (targets.length === 0) return;
    this.program.steps = removeSteps(this.program.steps, targets);
    this.selected = Math.min(...targets) - 1;
    if (this.selected < 0 && this.program.steps.length > 0) this.selected = 0;
    this.markAnchor = null;
    this.planNote = `${this.stepWord(targets.length)} gelöscht.`;
    this.changed();
    this.renderPlan();
  }

  private renderIssues(result: SimulationResult | null, target: FocusTarget): HTMLDivElement {
    const box = el('div', 'dt-issues');
    if (!result) return box;
    const all = result.issues;
    const counts = (s: string) => all.filter((i) => i.severity === s).length;
    const summary = el('div', undefined, `Prüfung: ${counts('fehler')} Fehler, ${counts('warnung')} Warnungen, ${counts('hinweis')} Hinweise`);
    if (counts('fehler') === 0 && counts('warnung') === 0) summary.classList.add('dt-ok');
    box.append(summary);
    // Die Crash-Meldung steht unten ausführlich im roten Kasten
    const shown = all.filter((i) => (issueMatches(i, target) || i.step === null) && i.message !== result.crash?.message);
    for (const issue of shown) {
      box.append(el('div', `dt-issue ${issue.severity}`, `${issue.severity === 'fehler' ? '✖' : issue.severity === 'warnung' ? '!' : 'i'} ${issue.message}`));
    }
    if (result.crash && (target === null || target === result.crash.stepIndex)) {
      const crash = el('div', 'dt-crash');
      crash.append(el('b', undefined, result.crash.message), el('div', undefined, result.crash.explanation));
      box.append(crash);
    }
    return box;
  }

  private newAbspanenCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const previous = this.program.steps[index - 1];
    const step = createDefaultAbspanen(this.program.header);
    if (previous?.kind === 'abspanen') {
      step.tool = previous.tool;
      step.F = previous.F;
      step.speedMode = previous.speedMode;
      step.speed = previous.speed;
    }
    this.openMask({ context: 'step', index, isNew: true, kind: 'abspanen' }, step);
  }

  private newStechenCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    this.openMask(
      { context: 'step', index, isNew: true, kind: 'stechen' },
      createDefaultStechen(this.program.header),
    );
  }

  private editSelected(): void {
    if (this.selected < 0) {
      this.openMask({ context: 'kopf' }, null);
      return;
    }
    const step = this.program.steps[this.selected];
    if (step) this.openMask({ context: 'step', index: this.selected, isNew: false, kind: step.kind }, step);
  }

  // ------------------------------------------------------------ Offset (OFS) und Werkzeugauswahl

  private openOffset(): void {
    this.managerWindow?.remove();
    this.managerWindow = null;
    this.markAnchor = null;
    this.offsetFromMachine = this.mode === 'machine';
    this.machineUi.closePicker();
    this.mode = 'offset';
    this.offsetWindow = new OffsetWindow(this.windowHost, {
      setup: this.machineSetup,
      materialId: this.materialId,
      activeOffset: this.program.header.workOffset,
      onChange: (setup) => {
        this.machineSetup = setup;
        saveMachineSetup(setup);
        this.session.setTables(setup.toolTable, setup.workOffsets);
      },
      onClose: () => this.closeOffset(),
    });
    this.root.insertBefore(this.offsetWindow.element, this.softkeyBar);
    this.helpText = 'Pfeiltasten wählen, Enter ändert, Esc schließt. Softkeys 1–3 wechseln den Reiter.';
    this.renderHint();
    this.renderStatus();
    this.renderMiniClipboard();
  }

  private closeOffset(): void {
    this.offsetWindow?.element.remove();
    this.offsetWindow = null;
    if (this.offsetFromMachine) {
      this.offsetFromMachine = false;
      this.mode = 'machine';
      this.machineUi.refreshAll();
      this.renderStatus();
      return;
    }
    this.mode = 'plan';
    this.renderPlan();
  }

  private openToolPicker(): void {
    if (this.mask?.context !== 'step') return;
    const stechen = this.mask.kind === 'stechen';
    const allowedKinds: ToolKind[] = stechen ? ['abstecher'] : ['drehen-aussen'];
    this.closeToolPicker();
    this.toolPicker = new ToolPicker(this.windowHost, {
      table: this.machineSetup.toolTable,
      current: this.draft.tool ?? '',
      allowedKinds,
      cycleName: stechen ? 'Stechen' : 'Abspanen',
      onPick: (id) => {
        this.draft.tool = id;
        this.closeToolPicker();
        this.renderMask('tool');
      },
      onCancel: () => {
        this.closeToolPicker();
        this.renderMask('tool');
      },
    });
    this.root.insertBefore(this.toolPicker.element, this.softkeyBar);
  }

  private closeToolPicker(): void {
    this.toolPicker?.element.remove();
    this.toolPicker = null;
  }

  private openProgramManager(): void {
    this.mode = 'manager';
    this.managerSelectedId = this.activeProgramId || this.managerPrograms[0]?.id || null;
    this.renderStatus();
    this.renderMiniClipboard();
    this.renderProgramManager();
  }

  private setManagerSoftkeys(): void {
    this.setSoftkeys([
      { label: 'Öffnen', action: () => this.openSelectedProgram(), disabled: !this.managerSelectedId },
      { label: 'Kopieren', action: () => this.copyManagedProgram(), disabled: !this.managerSelectedId },
      { label: 'Ausschneiden', action: () => this.cutManagedProgram(), disabled: !this.managerSelectedId || this.managerPrograms.length <= 1 },
      { label: 'Einfügen', action: () => this.pasteManagedProgram(), disabled: !this.managerClipboard },
      { label: 'Löschen', action: () => this.deleteManagedProgram(), disabled: !this.managerSelectedId || this.managerPrograms.length <= 1 },
      EMPTY,
      { label: 'Schließen', action: () => this.closeProgramManager() },
    ]);
  }

  private renderProgramManager(): void {
    this.managerWindow?.remove();
    const window = el('div', 'dt-program-manager');
    const title = el('div', 'dt-window-title', 'Programm-Manager');
    const content = el('div', 'dt-manager-content');
    const tree = el('div', 'dt-manager-tree');
    tree.append(
      el('div', 'dt-manager-machine', `▾ ${BAUER_DL180.name}`),
      el('div', 'dt-manager-folder', '└ Tutorials'),
    );
    const files = el('div', 'dt-manager-files');
    files.append(el('div', 'dt-manager-path', `${BAUER_DL180.name} / Tutorials`));
    if (this.managerPrograms.length === 0) {
      files.append(el('div', 'dt-manager-empty', 'Der Ordner Tutorials ist leer.'));
    }
    for (const file of this.managerPrograms) {
      const row = el('button', 'dt-manager-file', file.program.name);
      row.type = 'button';
      row.classList.toggle('dt-selected', file.id === this.managerSelectedId);
      // Das Neuzeichnen verschluckt den Doppelklick des Browsers, darum selbst erkennen
      row.addEventListener('click', () => {
        const now = performance.now();
        const isDouble = this.lastFileClick?.id === file.id && now - this.lastFileClick.time < 400;
        this.lastFileClick = isDouble ? null : { id: file.id, time: now };
        this.managerSelectedId = file.id;
        if (isDouble) this.openSelectedProgram();
        else this.renderProgramManager();
      });
      files.append(row);
    }
    content.append(tree, files);
    window.append(title, content);
    this.managerWindow = window;
    this.root.insertBefore(window, this.softkeyBar);
    this.setManagerSoftkeys();
  }

  private selectedManagedProgram(): ManagedProgram | undefined {
    return this.managerPrograms.find((file) => file.id === this.managerSelectedId);
  }

  private openSelectedProgram(): void {
    const file = this.selectedManagedProgram();
    if (!file) return;
    this.activateManagedProgram(file);
  }

  private activateManagedProgram(file: ManagedProgram): void {
    this.activeProgramId = file.id;
    this.program = structuredClone(file.program);
    this.materialId = file.materialId;
    this.partId = file.partId;
    this.setup = file.setup;
    this.tutorial = file.tutorial;
    this.selected = -1;
    this.markAnchor = null;
    this.managerWindow?.remove();
    this.managerWindow = null;
    this.mode = 'plan';
    this.changed();
    this.renderPlan();
  }

  private closeProgramManager(): void {
    this.managerWindow?.remove();
    this.managerWindow = null;
    this.mode = 'plan';
    this.renderPlan();
  }

  private copyManagedProgram(): void {
    const file = this.selectedManagedProgram();
    if (!file) return;
    this.managerClipboard = { action: 'copy', file: structuredClone(file) };
    this.renderProgramManager();
  }

  private cutManagedProgram(): void {
    const file = this.selectedManagedProgram();
    if (this.managerPrograms.length <= 1 || !file) return;
    this.managerClipboard = { action: 'cut', file: structuredClone(file) };
    this.removeManagedProgram(file);
  }

  private pasteManagedProgram(): void {
    if (!this.managerClipboard) return;
    const { action, file } = this.managerClipboard;
    const duplicate = action === 'copy';
    const id = duplicate || this.managerPrograms.some((existing) => existing.id === file.id)
      ? uniqueProgramId(this.managerPrograms)
      : file.id;
    const pasted: ManagedProgram = {
      ...structuredClone(file),
      id,
      program: {
        ...structuredClone(file.program),
        name: duplicate ? `${file.program.name}_KOPIE` : file.program.name,
      },
    };
    this.managerPrograms.push(pasted);
    this.managerSelectedId = pasted.id;
    this.managerClipboard = null;
    this.changed();
    this.renderProgramManager();
  }

  private deleteManagedProgram(): void {
    const file = this.selectedManagedProgram();
    if (this.managerPrograms.length <= 1 || !file || !window.confirm(`„${file.program.name}“ aus Tutorials löschen?`)) return;
    this.removeManagedProgram(file);
  }

  private removeManagedProgram(file: ManagedProgram): void {
    if (this.managerPrograms.length <= 1) return;
    this.managerPrograms = this.managerPrograms.filter((candidate) => candidate.id !== file.id);
    this.managerSelectedId = this.managerPrograms[0]?.id ?? null;
    if (file.id === this.activeProgramId) {
      const next = this.managerPrograms[0];
      if (next) {
        this.activateManagedProgram(next);
        this.openProgramManager();
        return;
      }
    }
    this.changed();
    this.renderProgramManager();
  }

  // ------------------------------------------------------------ Eingabemasken

  private openMask(state: MaskState, step: ProgramStep | null): void {
    this.mode = 'mask';
    this.mask = state;
    const defaultStep =
      state.context === 'step'
        ? state.kind === 'abspanen'
          ? createDefaultAbspanen(this.program.header)
          : createDefaultStechen(this.program.header)
        : null;
    const source: Record<string, unknown> = state.context === 'kopf'
      ? { ...this.program.header, name: this.program.name }
      : { ...(step ?? defaultStep) };
    const fields = state.context === 'kopf' ? HEADER_FIELDS : this.currentFields();
    this.draft = {};
    for (const f of fields) {
      const value = source[f.key];
      this.draft[f.key] = typeof value === 'number' ? num(value, 4) : String(value ?? '');
    }
    if (state.context === 'step') {
      const edges = (step ?? defaultStep)?.edges ?? [];
      for (let index = 0; index < this.edgeCount(); index++) {
        const edge = edges[index];
        this.draft[`edge${index}Mode`] = edge?.mode === 'radius' ? 'radius' : 'chamfer';
        this.draft[`edge${index}Value`] = num(edge?.value ?? 0, 4);
      }
    }
    this.draftOriginal = { ...this.draft };
    this.renderMask(fields[0]?.key ?? null);
  }

  private currentFields(): readonly FieldSpec[] {
    if (this.mask?.context !== 'step') return HEADER_FIELDS;
    return this.mask.kind === 'stechen' ? STECHEN_FIELDS : STEP_FIELDS;
  }

  private edgeCount(): number {
    if (this.mask?.context !== 'step') return 0;
    if (this.mask.kind === 'abspanen') return 3;
    return this.draft.operation === 'einstechen' ? 4 : 2;
  }

  private isDisabled(key: string): boolean {
    if (this.mask?.context === 'kopf') return key === 'XI' && this.draft.blank !== 'rohr';
    if (this.mask?.context === 'step' && this.mask.kind === 'stechen') {
      if (key === 'B') return this.draft.operation !== 'einstechen';
      return false;
    }
    return (key === 'infeed' || key === 'UX' || key === 'UZ') && this.draft.machining === 'schlichten';
  }

  /** Baut aus dem Entwurf ein vollständiges Programm (für Vorschau und Übernehmen). */
  private buildDraft(): { program: Program; bad: string[] } {
    const bad: string[] = [];
    const fields = this.currentFields();
    const program: Program = { ...this.program, header: { ...this.program.header }, steps: [...this.program.steps] };
    const state = this.mask;
    const defaultStep =
      state?.context === 'step'
        ? state.kind === 'abspanen'
          ? createDefaultAbspanen(this.program.header)
          : createDefaultStechen(this.program.header)
        : null;
    const target: Record<string, unknown> = state?.context === 'kopf'
      ? (program.header as unknown as Record<string, unknown>)
      : { ...(state && !state.isNew ? this.program.steps[state.index] : defaultStep) };

    for (const f of fields) {
      const text = this.draft[f.key] ?? '';
      if (f.kind === 'number') {
        const value = parseDecimal(text);
        if (value === null) {
          if (!this.isDisabled(f.key)) bad.push(f.key);
        } else {
          target[f.key] = value;
        }
      } else if (f.key === 'name') {
        program.name = text.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'OHNE_NAME';
      } else {
        target[f.key] = text;
      }
    }

    if (state?.context === 'step') {
      const count = this.edgeCount();
      const edges: EdgeTreatment[] = [];
      for (let index = 0; index < count; index++) {
        const chosen = (this.draft[`edge${index}Mode`] ?? 'chamfer') as EdgeMode;
        const value = parseDecimal(this.draft[`edge${index}Value`] ?? '0');
        if (value === null) bad.push(`edge${index}Value`);
        // 0 heißt: scharfe Kante, weder Fase noch Radius
        edges.push(value ? { mode: chosen, value } : { mode: 'none', value: 0 });
      }
      target.edges = edges;
      const step = target as unknown as ProgramStep;
      if (state.isNew) program.steps.splice(state.index, 0, step);
      else program.steps[state.index] = step;
    }
    return { program, bad };
  }

  private maskTarget(): FocusTarget {
    return this.mask?.context === 'step' ? this.mask.index : 'kopf';
  }

  private renderMask(focusKey: string | null): void {
    const state = this.mask;
    if (!state) return;
    const fields = this.currentFields();
    const form = el('div', 'dt-form');
    this.inputs.clear();

    for (const f of fields) {
      const label = el('label');
      const shownLabel = f.key === 'speed' ? (this.draft.speedMode === 'S' ? 'S' : 'V') : f.label;
      const shownTitle = f.key === 'speed' ? (this.draft.speedMode === 'S' ? 'Drehzahl' : 'Schnittgeschw.') : f.title;
      label.append(el('b', undefined, shownLabel), document.createTextNode(shownTitle ? ` ${shownTitle}` : ''));
      let input: HTMLInputElement | HTMLSelectElement | HTMLButtonElement;
      if (f.kind === 'tool') {
        const button = el('button', 'dt-input dt-tool-button');
        button.type = 'button';
        button.dataset.field = 'tool';
        const id = this.draft[f.key] ?? '';
        const tool = findTool(this.machineSetup.toolTable, id);
        if (tool) button.append(toolIcon(tool));
        button.append(el('span', undefined, id || '—'), el('span', 'dt-tool-button-arrow', '▸'));
        button.title = 'Werkzeug auswählen (Klick oder Enter)';
        button.addEventListener('click', () => this.openToolPicker());
        input = button;
      } else if (f.kind === 'select') {
        const select = el('select', 'dt-input');
        for (const o of f.options ?? []) {
          const option = el('option', undefined, o.label);
          option.value = o.value;
          select.append(option);
        }
        select.value = this.draft[f.key] ?? '';
        select.addEventListener('change', () => {
          this.draft[f.key] = select.value;
          if (f.key === 'operation') {
            this.draft.B = select.value === 'einstechen' ? '3' : '0';
          }
          // Auswahl kann andere Felder (de)aktivieren oder Beschriftungen ändern
          this.renderMask(f.key);
        });
        input = select;
      } else {
        const text = el('input', 'dt-input');
        text.type = 'text';
        text.spellcheck = false;
        text.autocomplete = 'off';
        text.value = this.draft[f.key] ?? '';
        text.addEventListener('input', () => {
          this.draft[f.key] = text.value;
          this.updatePreview();
        });
        input = text;
      }
      input.disabled = this.isDisabled(f.key);
      input.addEventListener('focus', () => {
        this.focusField = f.key;
        this.updatePreview();
      });
      label.addEventListener('click', () => input.focus());
      this.inputs.set(f.key, input);
      const unit =
        f.key === 'speed'
          ? speedUnit(this.draft.speedMode === 'S' ? 'S' : 'V')
          : (f.unit ?? '');
      form.append(label, input, el('span', 'dt-unit', unit));
    }
    if (state.context === 'step') this.renderEdgeFields(form);

    const title =
      state.context === 'kopf'
        ? 'Programmkopf'
        : `${state.isNew ? 'Neuer Zyklus' : `Schritt N${state.index + 1}`}: ${state.kind === 'stechen' ? (this.draft.operation === 'einstechen' ? 'Einstechen' : 'Abstechen') : `Abspannen · ${this.draft.direction === 'plan' ? 'Planen' : 'Längsdrehen'}`}`;
    this.left.replaceChildren(el('div', 'dt-title', title), form, el('div', 'dt-issues'));
    this.renderStatus();
    // Wie an der Steuerung: Abbrechen und Übernehmen unten in der rechten Leiste
    this.setSoftkeys(NO_KEYS, [
      {
        label: 'Eingabe\nzurück-\nsetzen',
        action: () => {
          this.draft = { ...this.draftOriginal };
          this.renderMask(this.focusField);
        },
      },
      state.context === 'step' ? { label: 'Werkzeug\nwählen', action: () => this.openToolPicker() } : EMPTY,
      state.context === 'step' ? { label: 'Fase /\nRadius', action: () => this.toggleFocusedEdge() } : EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
      { label: 'Ab-\nbrechen\n(Esc)', action: () => this.renderPlan() },
      { label: 'Über-\nnehmen\n(Enter)', action: () => this.acceptMask() },
    ]);

    const toFocus = (focusKey && this.inputs.get(focusKey)) || this.inputs.values().next().value;
    if (toFocus) {
      this.focusField = null;
      toFocus.focus();
      if (toFocus instanceof HTMLInputElement) toFocus.select();
    }
    this.updatePreview();
  }

  /** Je Kante eine Zeile: Der Knopf vorne schaltet zwischen Fase und Radius um, Maß 0 = scharfe Kante. */
  private renderEdgeFields(form: HTMLDivElement): void {
    for (let index = 0; index < this.edgeCount(); index++) {
      const valueKey = `edge${index}Value`;
      const isRadius = this.draft[`edge${index}Mode`] === 'radius';
      const toggle = el('button', 'dt-edge-toggle', `${index + 1} ${isRadius ? 'Radius' : 'Fase'}`);
      toggle.type = 'button';
      toggle.title = 'Klick wechselt zwischen Fase und Radius';
      toggle.append(el('span', 'dt-edge-swap', '⇄'));
      toggle.addEventListener('click', () => this.toggleEdge(index));

      const value = el('input', 'dt-input');
      value.type = 'text';
      value.spellcheck = false;
      value.autocomplete = 'off';
      value.value = this.draft[valueKey] ?? '0';
      value.addEventListener('input', () => {
        this.draft[valueKey] = value.value;
        this.updatePreview();
      });
      value.addEventListener('focus', () => {
        this.focusField = valueKey;
        this.updatePreview();
      });
      this.inputs.set(valueKey, value);
      form.append(toggle, value, el('span', 'dt-unit', 'mm (0 = keine)'));
    }
  }

  private toggleEdge(index: number): void {
    const key = `edge${index}Mode`;
    this.draft[key] = this.draft[key] === 'radius' ? 'chamfer' : 'radius';
    this.renderMask(`edge${index}Value`);
  }

  /** Softkey „Fase / Radius“: schaltet die Kante um, in deren Feld der Cursor steht. */
  private toggleFocusedEdge(): void {
    const index = /^edge(d)/.exec(this.focusField ?? '')?.[1];
    this.toggleEdge(index === undefined ? 0 : Number(index));
  }

  private updatePreview(): void {
    const { program, bad } = this.buildDraft();
    for (const [key, input] of this.inputs) input.classList.toggle('dt-bad', bad.includes(key));

    const result = this.events.preview({
      program,
      materialId: this.materialId,
      partId: this.partId,
      setup: this.setup,
      tutorial: this.tutorial,
      focusStep: this.maskTarget(),
      focusField: this.focusField,
      ...this.toolInfo(),
    });
    this.lastPreview = result;

    const issuesBox = this.left.querySelector('.dt-issues');
    if (issuesBox) {
      const fresh = this.renderIssues(result, this.maskTarget());
      if (bad.length > 0) {
        fresh.prepend(el('div', 'dt-issue fehler', `✖ Keine gültige Zahl: ${bad.join(', ')} (Komma oder Punkt sind erlaubt).`));
      }
      issuesBox.replaceWith(fresh);
    }

    const key = this.focusField;
    if (key) {
      const helpKey =
        key === 'speed'
          ? this.draft.speedMode === 'S' ? 'S' : 'V'
          : key;
      const help =
        this.mask?.context === 'kopf'
          ? HEADER_HELP[helpKey]
          : this.mask?.context === 'step' && this.mask.kind === 'stechen'
            ? ({
                tool: 'Abstechmeißel (T). Klick oder Softkey „Werkzeug wählen“ öffnet die Liste der Werkzeuge im Revolver.',
                X1: 'X1 ist der Außendurchmesser, an dem der Abstechmeißel beginnt.',
                X2: 'X2 ist der Zieldurchmesser. Beim Abstechen bis zur Mitte ist X2 = 0.',
                Z0: 'Z0 legt die vordere Kante des Abstichs oder Einstichs fest.',
                B: 'B ist die Einstichbreite. Sie muss mindestens so groß wie die Schneidenbreite sein.',
                operation: 'Wähle Abstechen bis zur Mitte oder einen Einstich mit Breite B.',
              } satisfies Record<string, string>)[helpKey]
            : ABSPANEN_HELP[helpKey];
      const edgeNumber = /^edge(\d)/.exec(key)?.[1];
      this.helpText = edgeNumber !== undefined
        ? `Ecke ${Number(edgeNumber) + 1} in der Vorschau. Klick auf „Fase“ oder „Radius“ wechselt zwischen beidem, 0 = scharfe Kante.`
        : help ?? '';
    } else {
      this.helpText = 'Enter übernimmt die Maske, Esc bricht ab.';
    }
    this.renderHint();
  }

  private acceptMask(): void {
    const state = this.mask;
    if (!state) return;
    const { program, bad } = this.buildDraft();
    if (bad.length > 0) {
      this.updatePreview();
      this.inputs.get(bad[0] ?? '')?.focus();
      return;
    }
    const target = this.maskTarget();
    const errors = validateProgram(program).filter((i) => i.severity === 'fehler' && issueMatches(i, target));
    if (errors.length > 0) {
      this.updatePreview();
      const field = errors[0]?.field;
      const fieldKey = field === 'D' && state.context === 'step' ? 'infeed' : field === 'T' ? 'tool' : field;
      if (fieldKey) this.inputs.get(fieldKey)?.focus();
      return;
    }
    this.program = program;
    this.selected = state.context === 'kopf' ? -1 : state.index;
    this.changed();
    this.renderPlan();
  }

  // ------------------------------------------------------------ Simulation

  private startSimulation(): void {
    this.events.startSimulation(this.program, this.materialId, this.partId, this.setup);
  }

  /** Wird von der Szene aufgerufen, wenn die Simulation beginnt. */
  showSimulation(result: SimulationResult): void {
    this.lastPreview = result;
    this.mode = 'sim';
    this.closeResultWindow();
    this.renderStatus();
    this.helpText = 'Leertaste = Start/Pause, + / − = Tempo, Esc = zurück. Maus über das Werkstück zeigt den Ø.';
    this.renderHint();

    if (!result.valid) {
      this.left.replaceChildren(
        el('div', 'dt-title', 'Simulation nicht möglich'),
        el('div', undefined, 'Das Programm enthält Fehler. Bitte zuerst im Arbeitsplan korrigieren.'),
        this.renderIssues(result, null),
        ...result.issues.filter((i) => i.severity === 'fehler').map((i) => el('div', 'dt-issue fehler', `✖ ${i.message}`)),
      );
      this.setSoftkeys([{ label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: '' }, { label: 'Zurück\n(Esc)', action: () => this.leaveSimulation() }]);
      return;
    }

    this.simStatusBox = el('div', 'dt-sim');
    this.left.replaceChildren(el('div', 'dt-title', 'Simulation'), this.simStatusBox);
    this.setSimSoftkeys();
  }

  updateSimStatus(s: SimStatus): void {
    if (!this.simStatusBox) return;
    const stateText = { laeuft: 'läuft', pause: 'Pause', fertig: 'fertig', crash: 'CRASH' }[s.state];
    const tempoText =
      s.tempo === 1 ? '×1 (Echtzeit)' : s.tempo < 1 ? `×${num(s.tempo, 2)} (Zeitlupe)` : `×${num(s.tempo, 2)} schneller als echt`;
    const share = s.totalTime > 0 ? Math.min(1, s.time / s.totalTime) : 0;

    const row = (label: string, value: string, cls?: string) => {
      const line = el('div', 'dt-sim-row');
      line.append(el('span', 'dt-sim-label', label), el('span', cls, value));
      return line;
    };
    const bar = el('div', 'dt-progress');
    const fill = el('div', 'dt-progress-fill');
    fill.style.width = `${(share * 100).toFixed(1)}%`;
    bar.append(fill);

    const machine: Node[] = [];
    if (s.moveKind === 'vorschub') {
      machine.push(
        row('F', `${num(s.feed ?? 0, 3)} mm/U`),
        row('n', `${formatInt(s.rpm ?? 0)} 1/min${s.rpmLimit ? `  (Grenze ${s.rpmLimit})` : ''}`, s.rpmLimit ? 'dt-mark-warnung' : undefined),
        row('vc', `${formatInt(s.vc ?? 0)} m/min`),
        row('vf', `${formatInt(s.vf ?? 0)} mm/min  = f · n`, 'dt-big'),
      );
    } else if (s.moveKind === 'eilgang') {
      machine.push(row('F', '–'), row('n', '–'), row('vc', '–'), row('vf', `${formatInt(s.vf ?? 0)} mm/min  Eilgang`, 'dt-big'));
    } else {
      machine.push(row('F', '–'), row('n', '–'), row('vc', '–'), row('vf', '0 mm/min'));
    }

    this.simStatusBox.replaceChildren(
      row('Zustand', stateText, s.state === 'crash' ? 'dt-mark-fehler' : s.state === 'fertig' ? 'dt-ok' : undefined),
      row('Tempo', tempoText, 'dt-big'),
      row('Zeit', `${formatTime(s.time)} von ${formatTime(s.totalTime)}  (Maschinenzeit)`),
      bar,
      el('div', 'dt-sim-sep'),
      row('Schritt', s.stepText),
      row('Bewegung', s.moveText),
      ...machine,
      el('div', 'dt-sim-sep'),
      row('Position', s.X === null || s.Z === null ? '–' : `X ${num(s.X, 3)}   Z ${num(s.Z, 3)}`),
    );
  }

  /** Auswertungsfenster am Ende der Simulation. */
  showSimResults(result: SimulationResult): void {
    this.closeResultWindow();
    const win = el('div', 'dt-window');
    const crash = result.crash;
    const warnings = result.issues.filter((i) => i.severity === 'warnung').length;

    win.append(el('div', 'dt-window-title', `AUSWERTUNG  ·  ${this.program.name}`));
    const verdict = crash
      ? el('div', 'dt-verdict crash', `✖ ${crash.message}`)
      : warnings > 0
        ? el('div', 'dt-verdict warn', `! Programm läuft durch, aber mit ${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}.`)
        : el('div', 'dt-verdict ok', '✔ Programm läuft fehlerfrei durch.');
    win.append(verdict);
    if (crash) win.append(el('div', 'dt-crash-text', crash.explanation));

    // Kennzahlen
    const cutting = result.steps.reduce((sum, s) => sum + s.cuttingTime, 0);
    const idle = Math.max(0, result.totalTime - cutting);
    const maxPower = result.steps.reduce((m, s) => Math.max(m, s.maxPower), 0);
    const powerShare = Math.min(1, maxPower / BAUER_DL180.powerKw);
    const tile = (label: string, value: string, sub: string, barShare?: number, barAlarm = false) => {
      const t = el('div', 'dt-tile');
      t.append(el('div', 'dt-tile-label', label), el('div', 'dt-tile-value', value));
      if (barShare !== undefined) {
        const b = el('div', 'dt-tile-bar');
        const f = el('div', barAlarm ? 'dt-tile-fill alarm' : 'dt-tile-fill');
        f.style.width = `${(barShare * 100).toFixed(0)}%`;
        b.append(f);
        t.append(b);
      }
      t.append(el('div', 'dt-tile-sub', sub));
      return t;
    };
    const tiles = el('div', 'dt-tiles');
    tiles.append(
      tile('Gesamtzeit', formatTime(result.totalTime), crash ? 'bis zum Crash' : 'je Teil (Seite 1)'),
      tile('Hauptzeit', `${num(cutting * 60, 1)} s`, 'Vorschub (Span)', result.totalTime > 0 ? cutting / result.totalTime : 0),
      tile('Nebenzeit', `${num(idle * 60, 1)} s`, 'Eilgang + Werkzeugwechsel', result.totalTime > 0 ? idle / result.totalTime : 0),
      tile('Pc max', `${num(maxPower, 2)} kW`, `von ${num(BAUER_DL180.powerKw, 1)} kW Spindelleistung`, powerShare, maxPower > BAUER_DL180.powerKw),
    );
    win.append(tiles);

    // Schritte mit Zeitbalken
    const crashStep = crash?.stepIndex ?? Number.POSITIVE_INFINITY;
    const ran = result.steps.filter((s) => crashStep < 0 || s.stepIndex <= crashStep);
    const longest = Math.max(1e-9, ...ran.map((s) => s.cuttingTime + s.idleTime));
    const table = el('table', 'dt-steps');
    const head = el('tr');
    for (const h of ['Schritt', '', 'Zeit', 'ap mm', 'Pc kW', 'Rt µm']) head.append(el('th', undefined, h));
    table.append(head);
    for (const s of ran) {
      const step = this.program.steps[s.stepIndex];
      const tr = el('tr');
      if (crash && s.stepIndex === crash.stepIndex) tr.className = 'crash';
      const barCell = el('td', 'dt-bar-cell');
      const bar = el('div', 'dt-step-bar');
      const cut = el('div', 'dt-step-cut');
      const idl = el('div', 'dt-step-idle');
      cut.style.width = `${((s.cuttingTime / longest) * 100).toFixed(1)}%`;
      idl.style.width = `${((s.idleTime / longest) * 100).toFixed(1)}%`;
      bar.append(cut, idl);
      barCell.append(bar);
      tr.append(
        el('td', undefined, `N${s.stepIndex + 1} ${step ? describeStep(step).replace('Abspanen ', '') : ''}`),
        barCell,
        el('td', undefined, `${num((s.cuttingTime + s.idleTime) * 60, 1)} s`),
        el('td', undefined, crash && s.stepIndex === crash.stepIndex ? 'CRASH' : num(s.maxAp, 2)),
        el('td', s.maxPower > BAUER_DL180.powerKw ? 'dt-mark-fehler' : undefined, num(s.maxPower, 2)),
        el('td', undefined, s.roughness === null ? '–' : num(s.roughness, 1)),
      );
      table.append(tr);
    }
    win.append(table);
    const legend = el('div', 'dt-legend');
    legend.append(el('span', 'dt-legend-cut', '■'), document.createTextNode(' Hauptzeit   '), el('span', 'dt-legend-idle', '■'), document.createTextNode(' Nebenzeit'));
    win.append(legend);

    // Meldungen
    const messages = result.issues.filter((i) => i.message !== crash?.message);
    win.append(el('div', 'dt-window-sub', 'Meldungen'));
    if (messages.length === 0) win.append(el('div', 'dt-ok', 'keine'));
    for (const issue of messages) {
      win.append(el('div', `dt-issue ${issue.severity}`, `${issue.severity === 'fehler' ? '✖' : issue.severity === 'warnung' ? '!' : 'i'} ${issue.message}`));
    }

    this.resultWindow = win;
    this.root.insertBefore(win, this.softkeyBar);
    this.setResultSoftkeys(true);
  }

  private setResultSoftkeys(windowOpen: boolean): void {
    this.setSoftkeys([
      {
        label: windowOpen ? 'Teil\nansehen' : 'Auswertung\nzeigen',
        action: () => {
          if (!this.resultWindow) return;
          const open = this.resultWindow.style.display === 'none';
          this.resultWindow.style.display = open ? '' : 'none';
          this.setResultSoftkeys(open);
        },
      },
      { label: '' },
      { label: '' },
      { label: '' },
      { label: 'Neu\nstarten', action: () => this.events.simCommand('restart') },
      { label: '' },
      { label: '' },
      { label: 'Zum\nProgramm', action: () => this.leaveSimulation() },
    ], this.simVerticalKeys(true));
  }

  /** Rechte Leiste in der Simulation: Ansicht und Einzelsatz (eingerastete Tasten). */
  private simVerticalKeys(finished: boolean): Softkey[] {
    const toggle = (key: 'single' | 'path' | 'tool') => () => {
      this.simView[key] = !this.simView[key];
      this.events.simCommand(key);
      if (this.resultWindow) this.setResultSoftkeys(this.resultWindow.style.display !== 'none');
      else this.setSimSoftkeys();
    };
    return [
      { label: 'Einzel-\nsatz', action: toggle('single'), active: this.simView.single, disabled: finished },
      { label: 'Bahn\nzeigen', action: toggle('path'), active: this.simView.path },
      { label: 'Werkzeug\nzeigen', action: toggle('tool'), active: this.simView.tool },
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
    ];
  }

  private setSimSoftkeys(): void {
    this.setSoftkeys([
      { label: 'Start /\nPause', action: () => this.events.simCommand('toggle') },
      { label: 'Langsamer\n( − )', action: () => this.events.simCommand('slower') },
      { label: 'Schneller\n( + )', action: () => this.events.simCommand('faster') },
      { label: 'Sofort\nfertig', action: () => this.events.simCommand('finish') },
      { label: 'Neu\nstarten', action: () => this.events.simCommand('restart') },
      EMPTY,
      EMPTY,
      { label: 'Zurück\n(Esc)', action: () => this.leaveSimulation() },
    ], this.simVerticalKeys(false));
  }

  private closeResultWindow(): void {
    this.resultWindow?.remove();
    this.resultWindow = null;
  }

  private leaveSimulation(): void {
    this.simStatusBox = null;
    this.closeResultWindow();
    this.events.leaveSimulation();
    this.renderPlan();
  }

  // ------------------------------------------------------------ Tastatur

  private handleKey(event: KeyboardEvent): void {
    if (this.clipboardWindow && event.key === 'Escape') {
      event.preventDefault();
      this.toggleClipboard();
      return;
    }
    const target = event.target as HTMLElement | null;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLSelectElement;
    // Softkey-Nummer aus der Taste (event.code, damit Umschalt + 1 auf jeder Tastaturbelegung klappt)
    const digit = /^(Digit|Numpad)([1-8])$/.exec(event.code)?.[2];
    const softkey = digit ? Number(digit) - 1 : null;

    if (this.toolPicker) {
      if (this.toolPicker.handleKey(event)) return;
      if (softkey !== null && event.shiftKey) {
        event.preventDefault();
        this.pressSoftkey(softkey, true);
      }
      return;
    }

    if (this.mode === 'offset' && this.offsetWindow) {
      if (this.offsetWindow.handleKey(event)) return;
      const editing = this.offsetWindow.editing;
      if (softkey !== null && !event.ctrlKey && !event.altKey && (event.shiftKey || !editing)) {
        event.preventDefault();
        this.pressSoftkey(softkey, event.shiftKey);
      }
      return;
    }

    if (this.mode === 'machine') {
      if (this.machineUi.handleKey(event)) return;
      if (!typing && softkey !== null && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        this.pressSoftkey(softkey, event.shiftKey);
      }
      return;
    }

    if (this.mode === 'manager') {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.closeProgramManager();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        this.openSelectedProgram();
      } else if (softkey !== null && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        this.pressSoftkey(softkey, event.shiftKey);
      } else if (event.key === 'Delete') {
        this.deleteManagedProgram();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        this.copyManagedProgram();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'x') {
        event.preventDefault();
        this.cutManagedProgram();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        this.pasteManagedProgram();
      }
      return;
    }

    if (this.mode === 'mask') {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.acceptMask();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        this.renderPlan();
      } else if (softkey !== null && event.shiftKey) {
        // Umschalt + Ziffer: rechte Softkeys, auch während der Eingabe
        event.preventDefault();
        this.pressSoftkey(softkey, true);
      } else if (!typing && softkey !== null) {
        this.pressSoftkey(softkey);
      }
      return;
    }

    if (typing) return;
    if (softkey !== null && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      this.pressSoftkey(softkey, event.shiftKey);
      return;
    }

    if (this.mode === 'plan') {
      const ctrl = event.ctrlKey || event.metaKey;
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        this.selected += event.key === 'ArrowUp' ? -1 : 1;
        this.renderPlan();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (this.markAnchor === null) this.editSelected();
      } else if (event.key === 'Delete') {
        this.deleteTargets();
      } else if (event.key === 'Escape' && this.markAnchor !== null) {
        this.toggleMarking();
      } else if (ctrl && event.key.toLowerCase() === 'c') {
        event.preventDefault();
        this.copyTargets();
      } else if (ctrl && event.key.toLowerCase() === 'x') {
        event.preventDefault();
        this.cutTargets();
      } else if (ctrl && event.key.toLowerCase() === 'v') {
        event.preventDefault();
        this.pasteClipboard();
      }
    } else if (this.mode === 'sim') {
      if (event.key === ' ') {
        event.preventDefault();
        this.events.simCommand('toggle');
      } else if (event.key === '+') {
        this.events.simCommand('faster');
      } else if (event.key === '-') {
        this.events.simCommand('slower');
      } else if (event.key === 'Escape') {
        this.leaveSimulation();
      }
    }
  }

}
