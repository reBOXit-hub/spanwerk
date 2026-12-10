import { cue } from '../audio/cues';
import { threadName } from '../data/norms';
import { emptyElement, resolveContour, type ContourElement, type ContourKind } from '../cnc/contour';
import {
  createDefaultAbspanen,
  createDefaultBohren,
  createDefaultFreistich,
  createDefaultGewinde,
  createDefaultGewindeBohren,
  createDefaultKontur,
  createDefaultKonturAbspanen,
  createDefaultKonturStechen,
  createDefaultStechen,
  contourFor,
  contourLinks,
  nextContourName,
  threadDepth,
  describeStep,
  validateProgram,
  type ContourLink,
  type EdgeMode,
  type EdgeTreatment,
  type Issue,
  type KonturStep,
  type Program,
  type ProgramHeader,
  type ProgramStep,
  type StechenStep,
} from '../cnc/program';
import type { SimulationResult } from '../cnc/simulator';
import { formatDecimal, parseDecimal } from '../core/decimal';
import { EXAMPLE_MATERIAL_ID } from '../data/examplePrograms';
import { findPart, type PartDefinition } from '../data/parts';
import { measurePart } from '../cnc/measurement';
import { measureSurfaces, surfacesForSetup } from '../cnc/surface';
import { backDimensions, dimensionsForSetup, partedPart, turnAround } from '../cnc/workpiece';
import { BAUER_DL180 } from '../data/machines';
import { findMaterial } from '../data/materials';
import { ABSPANEN_HELP, ABSPANEN_INNEN_HELP, BOHREN_HELP, FREISTICH_HELP, GEWINDE_HELP, GEWINDEBOHREN_HELP, HEADER_HELP, KONTUR_ABSPANEN_HELP, KONTUR_ABSPANEN_INNEN_HELP, KONTUR_HELP, KONTUR_STECHEN_HELP, KONTUR_INNEN_HELP } from '../data/texts';
import { DRILL_KINDS, isDrillKind, type ToolCatalog, type ToolData, type ToolKind } from '../data/tools';
import { findTool, loadedToolIds, toolCatalog } from '../cnc/toolTable';
import { copySteps, insertSteps, markedRange, removeSteps } from '../cnc/programEdit';
import type { ManagedProgram, TestbenchState } from '../core/programStore';
import { TESTBENCH_CSS } from './testbenchStyles';
import { THEME_CSS } from './theme';
import { renderPartDrawing } from './partDrawing';
import type { KeyActionId } from '../core/keys';
import { el, EMPTY, keyName, NO_KEYS, type Softkey } from './dom';
import { actionKey, keyAction, softkeyIndex } from './keyBindings';
import type { ControlView } from '../core/tutorial';
import { modeIcon } from './modeIcons';
import { toolIcon } from './toolIcons';
import { closeDropdowns, dropdown, type DropdownOption } from './dropdown';
import type { MachineSetup } from './toolStorage';
import { ProgramManager } from './programManager';
import { OffsetWindow, ToolPicker, type WindowHost } from './toolWindows';
import type { MachineMode, MachineSession } from '../cnc/machineSession';
import { formatMoney } from '../core/economy';
import type { Game } from '../core/game';
import { partLength, type Order } from '../core/orders';
import { suggestNext, summarizeLot } from '../cnc/inspection';
import type { StockProfile } from '../cnc/stock';
import { plateType } from '../core/toolStore';
import type { MachineRenderer } from '../scenes/machineRenderer';
import { MACHINE_CSS } from './machineStyles';
import { PROGRESS_CSS } from './orderProgress';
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
  tutorial: boolean;
  /** hervorgehobener Schritt (Index) oder Programmkopf */
  focusStep: FocusTarget;
  /** Parameter mit Eingabefokus, z. B. 'X1' */
  focusField: string | null;
  /** alle Werkzeuge der Werkzeugtabelle und die im Revolver eingebauten */
  tools: ToolCatalog;
  loadedTools: ReadonlySet<string>;
  /** Halbteil für eine weitere Spannung in der Lage, in der es gespannt wird (sonst Rohteil laut Programmkopf) */
  initialStock?: StockProfile;
}

/** single = Einzelsatz an/aus, path = Bahn zeigen an/aus, tool = Werkzeug zeigen an/aus */
export type SimCommand = 'toggle' | 'slower' | 'faster' | 'finish' | 'restart' | 'single' | 'path' | 'tool';

export interface TestbenchEvents {
  /** Vorschau zeichnen; liefert das Simulationsergebnis für Meldungen zurück */
  preview(request: PreviewRequest): SimulationResult;
  startSimulation(program: Program, materialId: string, partId: string, initialStock?: StockProfile): void;
  simCommand(command: SimCommand): void;
  leaveSimulation(): void;
  /** Maschinenansicht betreten (true) oder verlassen (false) */
  machineView(active: boolean): void;
  machineRenderer(): MachineRenderer | null;
  /** Mauszeiger über dem Spielbild */
  setCursor(cursor: string): void;
  /** von der Maschine weg, zurück in die Werkstatt */
  toWorkshop(): void;
  /** Pausenmenü öffnen */
  openMenu(): void;
  /** Meister Heinz führt durchs Tutorial (dann schweigt er hier) */
  teaching(): boolean;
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
  options?: readonly DropdownOption[];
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
      { value: 'V', label: 'V: konstante Schnittgeschw. (G96)', short: 'V (konst. vc)' },
      { value: 'S', label: 'S: feste Drehzahl (G97)', short: 'S (Drehzahl)' },
    ],
  },
  { key: 'speed', label: 'V', title: 'Schnittgeschw.', kind: 'number', unit: 'm/min' },
  {
    key: 'position',
    label: 'Lage',
    title: '',
    kind: 'select',
    options: [
      { value: 'aussen', label: 'außen: Drehmeißel am Außen-Ø', short: 'außen' },
      { value: 'innen', label: 'innen: Bohrstange in der Bohrung', short: 'innen' },
    ],
  },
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

/** Gemeinsamer Anfang von Einstich und Abstich; die Art (operation) steht fest und ist kein Feld der Maske */
const STECHEN_START: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Abstechmeißel', kind: 'tool' },
  { key: 'edge', label: 'D', title: 'Schneide', kind: 'number' },
  { key: 'F', label: 'F', title: 'Vorschub', kind: 'number', unit: 'mm/U' },
  {
    key: 'speedMode',
    label: 'V / S',
    title: '',
    kind: 'select',
    options: [
      { value: 'V', label: 'V: konstante Schnittgeschw. (G96)', short: 'V (konst. vc)' },
      { value: 'S', label: 'S: feste Drehzahl (G97)', short: 'S (Drehzahl)' },
    ],
  },
  { key: 'speed', label: 'V', title: 'Schnittgeschw.', kind: 'number', unit: 'm/min' },
  { key: 'X1', label: 'X1', title: 'Außen-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'X2', label: 'X2', title: 'Ziel-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'Z0', label: 'Z0', title: 'Kante', kind: 'number', unit: 'mm' },
];

const EINSTICH_FIELDS: readonly FieldSpec[] = [
  ...STECHEN_START,
  { key: 'B', label: 'B', title: 'Einstichbreite', kind: 'number', unit: 'mm' },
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
  { key: 'infeed', label: 'D', title: 'Tiefe je Stich', kind: 'number', unit: 'mm (0 = in einem Zug)' },
  { key: 'UX', label: 'UX', title: 'Aufmaß Grund', kind: 'number', unit: 'mm (Radius)' },
  { key: 'UZ', label: 'UZ', title: 'Aufmaß Wände', kind: 'number', unit: 'mm' },
];

const ABSTICH_FIELDS: readonly FieldSpec[] = [
  ...STECHEN_START,
  { key: 'XR', label: 'XR', title: 'Ø Drehzahlreduz.', kind: 'number', unit: 'mm Ø' },
  { key: 'SR', label: 'SR', title: 'reduz. Drehzahl', kind: 'number', unit: '1/min' },
];

const GEWINDE_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Gewindedrehmeißel', kind: 'tool' },
  { key: 'edge', label: 'D', title: 'Schneide', kind: 'number' },
  {
    key: 'position',
    label: 'Lage',
    title: '',
    kind: 'select',
    options: [
      { value: 'aussen', label: 'außen: Bolzengewinde', short: 'außen' },
      { value: 'innen', label: 'innen: Muttergewinde in der Bohrung', short: 'innen' },
    ],
  },
  { key: 'speed', label: 'S', title: 'Drehzahl', kind: 'number', unit: '1/min' },
  { key: 'P', label: 'P', title: 'Steigung', kind: 'number', unit: 'mm/U' },
  { key: 'X0', label: 'X0', title: 'Nenn-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'Z0', label: 'Z0', title: 'Anfang', kind: 'number', unit: 'mm' },
  { key: 'Z1', label: 'Z1', title: 'Ende', kind: 'number', unit: 'mm abs' },
  { key: 'H1', label: 'H1', title: 'Gewindetiefe', kind: 'number', unit: 'mm (Radius)' },
  { key: 'cuts', label: 'NR', title: 'Schnitte', kind: 'number' },
  {
    key: 'infeedMode',
    label: 'Zustellung',
    title: '',
    kind: 'select',
    options: [
      { value: 'degressiv', label: 'degressiv: jeder Schnitt gleich viel Span', short: 'degressiv' },
      { value: 'linear', label: 'linear: jeder Schnitt gleich tief', short: 'linear' },
    ],
  },
  { key: 'idle', label: 'NN', title: 'Leerschnitte', kind: 'number' },
];

const FREISTICH_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Drehmeißel', kind: 'tool' },
  ...STECHEN_START.slice(1, 5),
  {
    key: 'form',
    label: 'Form',
    title: '',
    kind: 'select',
    options: [
      { value: 'E', label: 'DIN 509 Form E: in den Absatz', short: 'DIN 509-E' },
      { value: 'F', label: 'DIN 509 Form F: auch in die Schulter', short: 'DIN 509-F' },
      { value: 'DIN76', label: 'DIN 76: Gewindefreistich', short: 'DIN 76' },
    ],
  },
  { key: 'X0', label: 'X0', title: 'Ø am Freistich', kind: 'number', unit: 'mm Ø' },
  { key: 'Z0', label: 'Z0', title: 'Planschulter', kind: 'number', unit: 'mm' },
  { key: 'P', label: 'P', title: 'Gewindesteigung', kind: 'number', unit: 'mm (nur DIN 76)' },
  {
    key: 'machining',
    label: 'Bearbeitung',
    title: '',
    kind: 'select',
    options: [
      { value: 'schlichten', label: '▽▽▽ Schlichten' },
      { value: 'schruppen', label: '▽ Schruppen' },
    ],
  },
  { key: 'infeed', label: 'D', title: 'Zustellung', kind: 'number', unit: 'mm (Radius)' },
  { key: 'U', label: 'U', title: 'Aufmaß', kind: 'number', unit: 'mm' },
];

/** Kontur: Name, Lage, Startpunkt; die Elemente stehen darunter in einer Tabelle */
const KONTUR_FIELDS: readonly FieldSpec[] = [
  { key: 'name', label: 'Name', title: 'der Kontur', kind: 'text' },
  {
    key: 'position',
    label: 'Lage',
    title: '',
    kind: 'select',
    options: [
      { value: 'aussen', label: 'außen: am Außen-Ø', short: 'außen' },
      { value: 'innen', label: 'innen: in der Bohrung', short: 'innen' },
    ],
  },
  { key: 'X0', label: 'X0', title: 'Start-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'Z0', label: 'Z0', title: 'Start Z', kind: 'number', unit: 'mm' },
];

/** Abspanen Kontur: Werkzeug und Schnittwerte; die Kontur kommt aus dem Satz darüber */
const KONTUR_ABSPANEN_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Drehmeißel', kind: 'tool' },
  ...STECHEN_START.slice(1, 5),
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
  { key: 'XA', label: 'XA', title: 'Rohteil-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'infeed', label: 'D', title: 'Zustellung', kind: 'number', unit: 'mm (Radius)' },
  { key: 'UX', label: 'UX', title: 'Aufmaß X', kind: 'number', unit: 'mm (Radius)' },
  { key: 'UZ', label: 'UZ', title: 'Aufmaß Z', kind: 'number', unit: 'mm' },
];

/** Stechen Kontur: Stechmeißel und Schnittwerte; die Kontur kommt aus dem Satz darüber */
const KONTUR_STECHEN_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Stechmeißel', kind: 'tool' },
  ...KONTUR_ABSPANEN_FIELDS.slice(1, 7),
  { key: 'infeed', label: 'D', title: 'Tiefe je Stich', kind: 'number', unit: 'mm (0 = in einem Zug)' },
  ...KONTUR_ABSPANEN_FIELDS.slice(8),
];

/** Kontur-Elemente in der Maske: höchstens so viele */
const MAX_ELEMENTS = 12;
const ELEMENT_KINDS: readonly DropdownOption[] = [
  { value: 'gerade', label: 'Gerade', short: 'Gerade' },
  { value: 'konvex', label: 'Kreis konvex (nach außen gewölbt)', short: 'Kreis ⌒' },
  { value: 'konkav', label: 'Kreis konkav (Hohlkehle)', short: 'Kreis ⌣' },
];

/** Hilfe zu einem Feld der Kontur: e3X → elementX, e2tValue → elementTransition */
function contourHelpKey(key: string): string {
  const part = /^e\d+(\w+)$/.exec(key)?.[1];
  if (!part) return key;
  const names: Record<string, string> = { kind: 'Kind', X: 'X', Z: 'Z', A: 'A', R: 'R', tValue: 'Transition', tMode: 'Transition' };
  return `element${names[part] ?? ''}`;
}

const GEWINDEBOHREN_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Gewindebohrer', kind: 'tool' },
  { key: 'edge', label: 'D', title: 'Schneide', kind: 'number' },
  { key: 'speed', label: 'S', title: 'Drehzahl', kind: 'number', unit: '1/min' },
  { key: 'P', label: 'P', title: 'Steigung', kind: 'number', unit: 'mm/U (vom Gewindebohrer)' },
  { key: 'Z0', label: 'Z0', title: 'Planfläche', kind: 'number', unit: 'mm' },
  { key: 'Z1', label: 'Z1', title: 'Gewindetiefe', kind: 'number', unit: 'mm abs (Ende volles Gewinde)' },
];

const BOHREN_FIELDS: readonly FieldSpec[] = [
  { key: 'tool', label: 'T', title: 'Bohrwerkzeug', kind: 'tool' },
  { key: 'edge', label: 'D', title: 'Schneide', kind: 'number' },
  { key: 'F', label: 'F', title: 'Vorschub', kind: 'number', unit: 'mm/U' },
  {
    key: 'speedMode',
    label: 'V / S',
    title: '',
    kind: 'select',
    options: [
      { value: 'V', label: 'V: Schnittgeschw. am Werkzeug-Ø', short: 'V (vc)' },
      { value: 'S', label: 'S: feste Drehzahl', short: 'S (Drehzahl)' },
    ],
  },
  { key: 'speed', label: 'V', title: 'Schnittgeschw.', kind: 'number', unit: 'm/min' },
  { key: 'Z0', label: 'Z0', title: 'Planfläche', kind: 'number', unit: 'mm' },
  {
    key: 'depthMode',
    label: 'Tiefe',
    title: '',
    kind: 'select',
    options: [
      { value: 'tiefe', label: 'Tiefe Z1 eingeben', short: 'Tiefe Z1' },
      { value: 'durchmesser', label: 'Fasen-Ø eingeben (Anbohrer, Senker)', short: 'Fasen-Ø' },
    ],
  },
  {
    key: 'depthRef',
    label: 'Bezug',
    title: '',
    kind: 'select',
    options: [
      { value: 'spitze', label: 'Spitze: Z1 ist die Bohrerspitze', short: 'Spitze' },
      { value: 'schaft', label: 'Schaft: bis Z1 voller Ø', short: 'Schaft' },
    ],
  },
  { key: 'Z1', label: 'Z1', title: 'Endtiefe', kind: 'number', unit: 'mm abs' },
  { key: 'diameter', label: 'ØF', title: 'Fasen-Ø', kind: 'number', unit: 'mm Ø' },
  { key: 'infeed', label: 'D', title: 'Zustellung', kind: 'number', unit: 'mm (0 = in einem Zug)' },
  {
    key: 'peck',
    label: 'Zwischen',
    title: '',
    kind: 'select',
    options: [
      { value: 'entspaenen', label: 'Entspänen: ganz heraus, Späne fallen raus', short: 'Entspänen' },
      { value: 'spanbruch', label: 'Spanbruch: 1 mm zurück, Späne brechen', short: 'Spanbruch' },
    ],
  },
];

/** belegte Taste → Bedientaste unten rechts */
const MODE_KEYS: Readonly<Partial<Record<KeyActionId, string>>> = { 'm-jog': 'JOG', 'm-auto': 'AUTO', 'm-einzelsatz': '1S', 'm-pm': 'PM', 'm-prg': 'PRG', 'm-ofs': 'OFS' };

const MODE_ACTIONS: Readonly<Record<string, KeyActionId>> = { JOG: 'm-jog', AUTO: 'm-auto', '1S': 'm-einzelsatz', PM: 'm-pm', PRG: 'm-prg', OFS: 'm-ofs' };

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
  private readonly clockText = el('span', 'dt-clock');
  private clipboardWindow: HTMLDivElement | null = null;
  private manager: ProgramManager | null = null;
  private toolPicker: ToolPicker | null = null;
  private offsetWindow: OffsetWindow | null = null;
  private readonly windowHost: WindowHost = {
    setSoftkeys: (keys, vertical) => this.setSoftkeys(keys, vertical),
  };
  private clipboardZoom = 1;
  private clipboardPan = { x: 0, y: 0 };
  private selectedDimension: string | null = null;
  private lastPreview: SimulationResult | null = null;
  private active = true;
  private clockKey = '';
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
  private tutorial: boolean;
  private activeProgramId: string;
  private managerPrograms: ManagedProgram[];
  private folders: string[];
  private cycleMenu: 'main' | 'drehen' | 'kontur' | 'bohren' = 'main';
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
  private lastRowClick: { index: number; time: number } | null = null;
  /** Stand der Bibliothek, der hier angezeigt wird */
  private libraryVersion = 0;

  private readonly onKeyDown = (event: KeyboardEvent) => this.handleKey(event);
  private readonly onKeyUp = (event: KeyboardEvent) => this.machineUi.handleKeyUp(event);

  constructor(
    parent: HTMLElement,
    private readonly events: TestbenchEvents,
    initial: TestbenchState,
    private readonly game: Game,
  ) {
    this.session = game.session;
    this.program = initial.program;
    this.materialId = findMaterial(initial.materialId) ? initial.materialId : EXAMPLE_MATERIAL_ID;
    this.partId = initial.partId;
    this.tutorial = initial.tutorial ?? true;
    this.activeProgramId = initial.activeProgramId;
    this.managerPrograms = initial.managerPrograms;
    this.folders = initial.folders;
    this.libraryVersion = game.libraryVersion;

    this.style = el('style');
    this.style.textContent = TESTBENCH_CSS + MACHINE_CSS + PROGRESS_CSS + THEME_CSS;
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
    this.clipboardMini.addEventListener('click', () => this.openClipboard());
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

    this.machineUi = new MachineUI(this.root, this.softkeyBar, this.session, {
      setSoftkeys: (keys, vertical) => this.setSoftkeys(keys, vertical),
      renderer: () => this.events.machineRenderer(),
      setCursor: (cursor) => this.events.setCursor(cursor),
      leave: () => this.leaveMachine(),
      simulate: () => {
        this.leaveMachine();
        this.startSimulation();
      },
      refresh: () => this.renderStatus(),
      quiet: () => this.events.teaching(),
      order: () => {
        const order = this.game.attachedOrder;
        return order ? { title: `${order.number} ${findPart(order.partId)?.name ?? ''}`, progress: this.game.progress(order) } : null;
      },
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

  /** Werkzeugtabelle und Nullpunkte der Maschine */
  private get machineSetup(): MachineSetup {
    return { toolTable: this.session.toolTable, workOffsets: this.session.workOffsets };
  }

  /** Steuerung ein- oder ausblenden (Spieler steht an der Maschine oder in der Werkstatt) */
  setActive(active: boolean): void {
    this.active = active;
    this.root.hidden = !active;
    if (!active) {
      this.machineUi.letGo();
      return;
    }
    this.renderStatus();
    // Während man weg war, kann ein Programm fertig geworden sein
    if (this.mode === 'machine') this.machineUi.refreshAll();
  }

  /** Solange ein Crash offen ist oder eine Maske ausgefüllt wird, bleibt man an der Steuerung. */
  private get canLeave(): boolean {
    return this.mode !== 'mask' && this.session.crash === null;
  }

  private toWorkshop(): void {
    if (!this.canLeave) return;
    if (this.mode === 'sim') this.leaveSimulation();
    this.events.toWorkshop();
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.machineUi.destroy();
    this.root.remove();
    this.style.remove();
  }

  /** Legt die Oberfläche genau über den Canvas (Position in CSS-Pixeln und Zoom). */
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

  private openClipboard(): void {
    this.game.track('klemmbrett');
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
      this.openClipboard();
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
    const surfaceRows: HTMLElement[] = [];
    if (!this.lastPreview?.valid) {
      measurements.append(el('div', 'dt-issue fehler', 'Programm zuerst fehlerfrei simulieren.'));
    } else {
      const raw = partedPart(this.lastPreview.stock)?.stock ?? this.lastPreview.stock;
      const second = this.looksLikeSecondSide(part, raw);
      // Seite 2 liegt umgedreht in der Maschine; verglichen wird in der Lage der Zeichnung
      const stock = second ? turnAround(raw) : raw;
      const setups = second || suggestNext(part, stock).finished ? 1 : 2;
      const shown = { ...part, dimensions: second ? backDimensions(part) : dimensionsForSetup(part, 1, setups) };
      if (second) measurements.append(el('div', 'dt-title', 'Rückseite (2. Spannung)'));
      const results = measurePart(shown, stock);
      for (const s of measureSurfaces(second ? (part.surfaces ?? []).filter((x) => x.kind === 'stirn-hinten') : surfacesForSetup(part, 1, setups), stock)) {
        const row = el('div', 'dt-measurement-row');
        row.append(el('span', undefined, s.surface.label), el('span', undefined, `Ra ${s.ra === null ? '—' : num(s.ra, 1)} · höchstens ${num(s.surface.ra, 1)} µm`), el('b', s.ok ? 'dt-measure-passend' : 'dt-measure-uebermass', s.ok ? 'OK' : s.nub ? 'Butzen' : s.raw ? 'roh, nicht überdreht' : 'zu rau'));
        surfaceRows.push(row);
      }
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
    measurements.append(...surfaceRows);
    const hint = el('div', 'dt-tutorial-hint', part.tutorialHint);
    hint.hidden = part.tutorialHint === '';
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
        `  │  ${area}  │  ${this.program.name || 'kein Programm'}  │  ${part?.name ?? (this.activeProgramId === '' ? 'JOG' : 'Freies Programm')}  │  ${material?.name ?? '?'}${this.game.attachedOrder && this.mode === 'machine' ? `  │  ${this.game.attachedOrder.number}: ${this.game.attachedOrder.parts.length}/${this.game.attachedOrder.quantity}` : ''}`,
      ),
    );
    const leave = el('button', 'dt-leave', '◂ Werkstatt');
    leave.type = 'button';
    leave.tabIndex = -1;
    leave.title = 'Von der Maschine weggehen. Nur ein eingefahrenes Programm läuft allein zu Ende.';
    leave.disabled = !this.canLeave;
    leave.addEventListener('click', () => this.toWorkshop());
    const menu = el('button', 'dt-leave dt-menu', '☰ Menü');
    menu.type = 'button';
    menu.tabIndex = -1;
    menu.title = 'Pausenmenü: speichern, Optionen, Tutorial';
    menu.addEventListener('click', () => this.events.openMenu());
    const info = el('span', 'dt-status-info');
    info.append(this.clockText, menu, leave);
    this.status.append(info);
    this.clockKey = '';
    this.updateClock();
    this.clipboardMini.hidden = !part || this.mode === 'sim' || this.mode === 'manager' || this.mode === 'offset';
    this.renderMachineKeys();
  }

  /** Das letzte Teil ist angenommen: Auftrag fertig */
  private showCompleted(order: Order): void {
    const part = findPart(order.partId);
    const onTime = this.game.clock.day <= order.dueDay;
    const unchecked = summarizeLot(this.session.parts).unchecked;
    const box = el('div', 'mc-dialog mc-clamp mc-done');
    const row = (label: string, value: string, cls = '') => {
      const line = el('div', 'mc-line');
      line.append(el('span', undefined, label), el('b', cls, value));
      return line;
    };
    const buttons = el('div', 'mc-buttons');
    const button = (label: string, action: () => void) => {
      const b = el('button', 'mc-button', label);
      b.type = 'button';
      b.addEventListener('click', () => {
        box.remove();
        action();
      });
      return b;
    };
    buttons.append(button('Zur Werkstatt', () => this.toWorkshop()), button('An der Maschine bleiben', () => {}));
    box.append(
      el('div', 'mc-dialog-title', `Auftrag ${order.number} ist fertig!`),
      row('Teil', `${order.quantity} × ${part?.name ?? ''}`),
      row('Fertige Teile', `${order.parts.length} von ${order.quantity}`, 'mc-ok'),
      row('Liefertermin', onTime ? `Tag ${order.dueDay}, du bist pünktlich` : `war Tag ${order.dueDay}, du bist zu spät`, onTime ? 'mc-ok' : 'mc-bad'),
      row('Nicht ganz geprüft', unchecked === 0 ? 'keins' : `${unchecked} Teile`, unchecked === 0 ? 'mc-ok' : 'mc-bad'),
      row('Ausschuss', String(order.scrap)),
      el('div', 'mc-dim', 'Das Restmaterial liegt wieder im Lager, die Maschine ist frei. Verschickt wird am Versandtisch.'),
      buttons,
    );
    this.root.insertBefore(box, this.softkeyBar);
  }

  /** Hat das Tutorial ein Programm bereitgelegt, zeigt die Steuerung es an. */
  private syncLibrary(): void {
    if (this.libraryVersion === this.game.libraryVersion || this.mode === 'mask') return;
    this.libraryVersion = this.game.libraryVersion;
    const library = this.game.library;
    const other = library.activeProgramId !== this.activeProgramId;
    this.managerPrograms = library.managerPrograms;
    this.folders = library.folders;
    if (!other) {
      // dasselbe Programm, aber mit geänderten Werten
      if (library.program !== this.program) {
        this.program = library.program;
        if (this.mode === 'plan') this.renderPlan();
      }
      return;
    }
    if (this.mode === 'machine') this.closeMachine();
    if (this.mode === 'sim') this.events.leaveSimulation();
    if (this.mode === 'offset') {
      this.offsetWindow?.element.remove();
      this.offsetWindow = null;
      this.offsetFromMachine = false;
    }
    this.dropManager();
    this.activeProgramId = library.activeProgramId;
    this.program = library.program;
    this.materialId = library.materialId;
    this.partId = library.partId;
    this.tutorial = library.tutorial;
    this.selected = -1;
    this.markAnchor = null;
    this.renderPlan();
  }

  /** Was gerade offen ist (fürs Tutorial) */
  get view(): ControlView {
    const machine = this.machineUi.view;
    const mask = this.mask;
    return {
      mode: this.mode,
      menu: this.cycleMenu,
      selected: this.selected,
      marking: this.markAnchor !== null,
      copied: this.clipboard.length,
      clipboardOpen: this.clipboardWindow !== null,
      mask: this.mode === 'mask' && mask
        ? { context: mask.context, kind: mask.context === 'step' ? mask.kind : null, index: mask.context === 'step' ? mask.index : -1, isNew: mask.context === 'step' && mask.isNew, draft: this.draft, errors: this.maskErrors(), picker: this.toolPicker !== null }
        : null,
      sim: this.mode === 'sim' ? { done: this.resultWindow !== null, valid: this.lastPreview?.valid ?? false } : null,
      manager: this.mode === 'manager' ? (this.manager?.view ?? null) : null,
      offset: this.mode === 'offset' ? (this.offsetWindow?.view ?? null) : null,
      ...machine,
    };
  }

  /** Meldungen, mit denen sich die offene Maske nicht übernehmen lässt */
  private maskErrors(): string[] {
    const target = this.maskTarget();
    return (this.lastPreview?.issues ?? []).filter((i) => i.severity === 'fehler' && issueMatches(i, target)).map((i) => i.message);
  }

  /** Uhr und Konto in der Statuszeile nachführen */
  updateClock(): void {
    this.syncLibrary();
    const done = this.game.justCompleted;
    if (done) {
      this.game.justCompleted = null;
      this.showCompleted(done);
    }
    const { clock, economy } = this.game;
    const key = `Tag ${clock.day} · ${clock.text} · ${formatMoney(economy.balance)}`;
    if (key === this.clockKey) return;
    this.clockKey = key;
    this.clockText.textContent = key;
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
        // unbelegte Taste: Sie ist da, hat aber gerade keine Aufgabe
        button.classList.add('dt-empty');
        button.disabled = true;
        button.tabIndex = -1;
        return button;
      }
      button.append(el('span', 'dt-key', `${vertical ? '⇧' : ''}${actionKey(`m-soft${i + 1}` as KeyActionId)}`), document.createTextNode(key.label));
      button.dataset.key = keyName(key.label);
      button.disabled = key.disabled === true || !key.action;
      if (key.active) button.classList.add('dt-active');
      button.addEventListener('click', () => this.pressSoftkey(i, vertical));
      return button;
    });
  }

  private pressSoftkey(index: number, vertical = false): void {
    const key = (vertical ? this.vSoftkeys : this.softkeys)[index];
    if (!key || !key.action || key.disabled) return;
    cue('softkey');
    key.action();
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
        const button = el('button', 'dt-mode-key');
        button.append(modeIcon(label), el('span', undefined, label));
        button.dataset.mode = label;
        if (label === activeLabel || (label === '1S' && single)) button.classList.add('dt-active');
        button.type = 'button';
        const key = actionKey(MODE_ACTIONS[label]!);
        button.title = `${title} (Taste ${key})`;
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
    this.dropManager();
    this.clipboardWindow?.remove();
    this.clipboardWindow = null;
    this.markAnchor = null;
    this.mode = 'machine';
    this.events.machineView(true);
    this.setViewLabels([]);
    this.session.setTables(this.machineSetup.toolTable, this.machineSetup.workOffsets);
    this.game.prepareJob(this.partId, this.managerPrograms.find((f) => f.id === this.activeProgramId)?.orderId ?? null);
    this.session.loadJob({
      id: this.activeProgramId,
      program: this.program,
      materialId: this.materialId,
      part: findPart(this.partId),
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
        ...this.managerPrograms[current]!,
        id: this.activeProgramId,
        program: this.program,
        materialId: this.materialId,
        partId: this.partId,
        tutorial: this.tutorial,
        folder: this.managerPrograms[current]!.folder,
      };
    }
    this.game.library = {
      program: this.program,
      materialId: this.materialId,
      partId: this.partId,
      tutorial: this.tutorial,
      activeProgramId: this.activeProgramId,
      managerPrograms: this.managerPrograms,
      folders: this.folders,
    };
  }

  private focusTargetOfSelection(): FocusTarget {
    if (this.selected < 0) return 'kopf';
    if (this.selected >= this.program.steps.length) return null;
    return this.selected;
  }

  private renderPlan(): void {
    closeDropdowns();
    this.mode = 'plan';
    this.mask = null;
    this.inputs.clear();
    this.focusField = null;
    this.selected = Math.min(Math.max(this.selected, -1), this.program.steps.length);

    const result = this.previewWithHints({
      program: this.program,
      materialId: this.materialId,
      partId: this.partId,
      tutorial: this.tutorial,
      focusStep: this.focusTargetOfSelection(),
      focusField: null,
      ...this.toolInfo(),
    });
    this.lastPreview = result;

    if (this.activeProgramId === '') {
      this.renderNoProgram();
      return;
    }
    const marked = new Set(this.markAnchor === null ? [] : this.targetIndices());
    const list = el('div', 'dt-list');
    const addRow = (index: number, nr: string, title: string, sub: string, issues: Issue[], link?: ContourLink) => {
      const row = el('div', 'dt-row');
      // Klammer links: Kontur und die Zyklen, die sich auf sie beziehen
      if (link) row.classList.add('dt-link', `dt-link-${link}`);
      row.dataset.row = nr;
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
    const links = contourLinks(this.program.steps);
    this.program.steps.forEach((step, i) => {
      if (step.kind === 'kontur') {
        addRow(i, `N${i + 1}`, describeStep(step),
          `${step.position === 'innen' ? 'innen' : 'außen'} · X0 ${num(step.X0)} Z0 ${num(step.Z0)} · ${step.elements.length} ${step.elements.length === 1 ? 'Element' : 'Elemente'}`,
          result.issues.filter((iss) => iss.step === i), links[i]);
        return;
      }
      const speed = `${step.speedMode}${num(step.speed)}`;
      const measures =
        step.kind === 'abspanen'
          ? `X0 ${num(step.X0)} Z0 ${num(step.Z0)} → X1 ${num(step.X1)} Z1 ${num(step.Z1)}`
          : step.kind === 'bohren'
            ? `Z0 ${num(step.Z0)} → ${step.depthMode === 'durchmesser' ? `Fase Ø ${num(step.diameter)}` : `Z1 ${num(step.Z1)} (${step.depthRef === 'schaft' ? 'Schaft' : 'Spitze'})`}${step.infeed > 0 ? ` · D ${num(step.infeed)} ${step.peck === 'spanbruch' ? 'Spanbruch' : 'Entspänen'}` : ''}`
          : step.kind === 'gewinde'
            ? `${threadName(step.X0, step.P)} · Z0 ${num(step.Z0)} → Z1 ${num(step.Z1)} · H1 ${num(step.H1)} · ${num(step.cuts)} Schnitte`
          : step.kind === 'freistich'
            ? `X0 ${num(step.X0)} · Z0 ${num(step.Z0)}${step.form === 'DIN76' ? ` · P ${num(step.P)}` : ''}`
          : step.kind === 'konturabspanen' || step.kind === 'konturstechen'
            ? `${contourFor(this.program.steps, i)?.name ?? 'Konturreferenz fehlt'}${step.machining === 'schruppen' ? ` · XA ${num(step.XA)}${step.kind === 'konturabspanen' || step.infeed > 0 ? ` D ${num(step.infeed)}` : ''}` : ''}`
          : step.kind === 'gewindebohren'
            ? `P ${num(step.P)} · Z0 ${num(step.Z0)} → Z1 ${num(step.Z1)}`
          : step.operation === 'abstechen'
            ? `X1 ${num(step.X1)} → X2 ${num(step.X2)} · Z0 ${num(step.Z0)}${step.XR > 0 ? ` · XR ${num(step.XR)} SR ${num(step.SR)}` : ''}`
            : `X1 ${num(step.X1)} → X2 ${num(step.X2)} · Z0 ${num(step.Z0)} · B ${num(step.B)}`;
      addRow(i, `N${i + 1}`, describeStep(step),
        `${step.tool} F${num(step.F)} ${speed} · ${measures}`,
        result.issues.filter((iss) => iss.step === i), links[i]);
    });
    addRow(this.program.steps.length, 'E', 'Programmende', '', []);

    this.left.replaceChildren(el('div', 'dt-title', `Arbeitsplan · ${this.program.name}`), list, this.renderIssues(result, this.focusTargetOfSelection()));

    if (this.markAnchor !== null) {
      this.helpText = `Markieren: ${marked.size} ${marked.size === 1 ? 'Schritt' : 'Schritte'} markiert. Bereich mit Pfeiltasten oder Klick ändern, dann Kopieren, Ausschneiden oder Löschen.`;
    } else {
      this.helpText =
        (this.planNote ? `${this.planNote} ` : '') +
        'Doppelklick oder Enter: ändern. Die kleinen Zeichen auf den Softkeys sind ihre Tasten, rechts mit Umschalt (⇧).';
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
    const simulation: Softkey = { label: 'Simu-\nlation', action: () => this.startSimulation(), disabled: marking || this.program.steps.length === 0 };
    const groupKeys: Record<typeof this.cycleMenu, Softkey[]> = {
      main: [
        { label: 'Drehen', action: () => this.openCycleGroup('drehen') },
        { label: 'Kontur\ndrehen', action: () => this.openCycleGroup('kontur') },
        { label: 'Bohren', action: () => this.openCycleGroup('bohren') },
        { label: 'Fräsen', disabled: true },
        simulation,
        { label: 'Diverses', disabled: true },
      ],
      drehen: [
        { label: 'Abspannen', action: () => this.newAbspanenCycle(), disabled: marking },
        { label: 'Einstich', action: () => this.newStechenCycle('einstechen'), disabled: marking },
        { label: 'Freistich', action: () => this.newFreistichCycle(), disabled: marking },
        { label: 'Gewinde', action: () => this.newGewindeCycle(), disabled: marking },
        { label: 'Abstich', action: () => this.newStechenCycle('abstechen'), disabled: marking },
        simulation,
        { label: 'Zurück', action: () => this.closeCycleGroup() },
      ],
      kontur: [
        { label: 'Neue\nKontur', action: () => this.newContour(), disabled: marking },
        { label: 'Abspanen', action: () => this.newContourCycle(), disabled: marking },
        { label: 'Stechen', action: () => this.newContourGroove(), disabled: marking },
        EMPTY,
        simulation,
        { label: 'Zurück', action: () => this.closeCycleGroup() },
      ],
      bohren: [
        { label: 'Bohren\nmittig', action: () => this.newBohrenCycle(), disabled: marking },
        { label: 'Zentrieren', disabled: true },
        { label: 'Tiefloch-\nbohren', disabled: true },
        { label: 'Gewinde\nmittig', action: () => this.newGewindeBohrenCycle(), disabled: marking },
        simulation,
        { label: 'Zurück', action: () => this.closeCycleGroup() },
      ],
    };
    // „Schritt löschen“ steht rechts, damit unten Platz für sieben Zyklen ist
    vertical[5] = { label: 'Schritt\nlöschen', action: () => this.deleteTargets(), disabled: marking ? !hasTargets : !onStep };
    const group = groupKeys[this.cycleMenu];
    this.setSoftkeys([
      ...group,
      ...Array.from({ length: Math.max(0, 7 - group.length) }, () => EMPTY),
      { label: 'Ändern', action: () => this.editSelected(), disabled: marking || this.selected >= this.program.steps.length },
    ], vertical);
  }

  /** Es ist kein Programm geöffnet: nur der Hinweis, wie man eins bekommt */
  private renderNoProgram(): void {
    this.left.replaceChildren(
      el('div', 'dt-title', 'Kein Programm geöffnet'),
      el('div', undefined, 'Öffne mit PM den Programm-Manager. Dort legst du mit „Neu“ ein Programm an oder öffnest ein vorhandenes.'),
      el('div', 'dt-issue', 'In JOG kannst du die Maschine auch ohne Programm von Hand bedienen.'),
    );
    this.helpText = '';
    this.renderHint();
    this.renderStatus();
    this.renderMiniClipboard();
    this.setSoftkeys([{ label: 'Programm-\nManager', action: () => this.openProgramManager() }]);
  }

  private openCycleGroup(group: 'drehen' | 'kontur' | 'bohren'): void {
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

  private newStechenCycle(operation: StechenStep['operation']): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    this.openMask(
      { context: 'step', index, isNew: true, kind: 'stechen' },
      createDefaultStechen(this.program.header, operation),
    );
  }

  /**
   * Lage außen/innen gewechselt: passendes Werkzeug aus dem Revolver nehmen und Startwerte, die zur
   * neuen Lage passen (innen ist X0 die vorhandene Bohrung und X1 der größere Fertig-Ø).
   */
  private switchPosition(inner: boolean): void {
    const table = this.machineSetup.toolTable;
    const wanted = inner ? 'drehen-innen' : 'drehen-aussen';
    const current = findTool(table, this.draft.tool ?? '');
    if (current?.kind !== wanted) {
      const loaded = table.slots.map((id) => (id ? findTool(table, id) : undefined)).find((t) => t?.kind === wanted);
      const any = table.tools.find((t) => t.kind === wanted);
      const pick = loaded ?? any;
      if (pick) this.draft.tool = pick.id;
    }
    const X0 = parseDecimal(this.draft.X0 ?? '') ?? 0;
    const X1 = parseDecimal(this.draft.X1 ?? '') ?? 0;
    if (inner && !(X1 > X0)) {
      // Startwerte: hinter der ersten Bohrung im Programm, sonst Ø 10
      const drill = this.program.steps.find((st) => st.kind === 'bohren');
      const bore = drill ? (findTool(table, drill.tool)?.diameter ?? 10) : 10;
      this.draft.X0 = num(bore, 3);
      this.draft.X1 = num(bore + 4, 3);
      this.draft.Z1 = '-10';
      this.draft.infeed = '1';
      this.draft.speed = this.draft.speedMode === 'S' ? this.draft.speed ?? '1500' : '200';
      this.draft.F = '0,1';
    } else if (!inner && !(X0 > X1)) {
      const XA = this.program.header.XA;
      this.draft.X0 = num(XA, 3);
      this.draft.X1 = num(Math.max(0, XA - 5), 3);
    }
  }

  /** Erstes passendes Werkzeug: erst im Revolver, dann im Magazin */
  private toolOfKind(kinds: readonly ToolKind[], prefer?: (t: ToolData) => boolean): string | null {
    const table = this.machineSetup.toolTable;
    const loaded = table.slots.map((id) => (id ? findTool(table, id) : undefined)).filter((t): t is NonNullable<typeof t> => t !== undefined && kinds.includes(t.kind));
    const all = [...loaded, ...table.tools.filter((t) => kinds.includes(t.kind))];
    return (all.find((t) => prefer?.(t) ?? false) ?? all[0])?.id ?? null;
  }

  private newGewindeBohrenCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const step = createDefaultGewindeBohren();
    const id = this.toolOfKind(['gewindebohrer']);
    const tool = id ? findTool(this.machineSetup.toolTable, id) : undefined;
    if (tool) {
      step.tool = tool.id;
      step.P = tool.pitch ?? step.P;
      step.F = step.P;
      // etwa 10 m/min am Nenn-Ø
      step.speed = Math.round(10000 / (Math.PI * (tool.diameter ?? 8)) / 10) * 10;
    }
    this.openMask({ context: 'step', index, isNew: true, kind: 'gewindebohren' }, step);
  }

  private newGewindeCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const step = createDefaultGewinde('aussen');
    step.tool = this.toolOfKind(['gewinde-aussen']) ?? step.tool;
    this.openMask({ context: 'step', index, isNew: true, kind: 'gewinde' }, step);
  }

  private newFreistichCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const step = createDefaultFreistich(this.program.header);
    step.tool = this.toolOfKind(['drehen-aussen'], (t) => t.insertAngle === 35) ?? step.tool;
    this.openMask({ context: 'step', index, isNew: true, kind: 'freistich' }, step);
  }

  /** Neue Kontur: erst der Name, dann die Elemente */
  private newContour(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    this.openMask({ context: 'step', index, isNew: true, kind: 'kontur' }, createDefaultKontur(this.program.header, nextContourName(this.program.steps)));
  }

  /**
   * Abspanen an der Kontur darüber. Steht dort schon ein Schruppzyklus, ist der nächste das Schlichten,
   * mit einer spitzen Schlichtplatte.
   */
  private newContourCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const ref = contourFor(this.program.steps, index);
    const inner = ref?.position === 'innen';
    const step = createDefaultKonturAbspanen(this.program.header, inner);
    const previous = this.program.steps[index - 1];
    if (previous?.kind === 'konturabspanen' && previous.machining === 'schruppen') {
      step.machining = 'schlichten';
      step.F = inner ? 0.08 : 0.1;
      step.speed = inner ? 180 : 240;
      step.tool = this.toolOfKind([inner ? 'drehen-innen' : 'drehen-aussen'], (t) => (t.insertAngle ?? 80) <= 55) ?? step.tool;
    } else {
      step.tool = this.toolOfKind([inner ? 'drehen-innen' : 'drehen-aussen'], (t) => inner || ((t.insertAngle ?? 80) >= 55 && t.noseRadius >= 0.8)) ?? step.tool;
    }
    if (inner) {
      const drill = this.program.steps.find((st) => st.kind === 'bohren');
      step.XA = drill ? (findTool(this.machineSetup.toolTable, drill.tool)?.diameter ?? 10) : 10;
    }
    this.openMask({ context: 'step', index, isNew: true, kind: 'konturabspanen' }, step);
  }

  /** Stechen an der Kontur darüber: nach dem Schruppen kommt das Schlichten */
  private newContourGroove(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const step = createDefaultKonturStechen(this.program.header);
    step.tool = this.toolOfKind(['abstecher']) ?? step.tool;
    const previous = this.program.steps[index - 1];
    if (previous?.kind === 'konturstechen' && previous.machining === 'schruppen') {
      step.machining = 'schlichten';
      step.tool = previous.tool;
      step.F = 0.05;
    }
    this.openMask({ context: 'step', index, isNew: true, kind: 'konturstechen' }, step);
  }

  /** Kontur, auf die sich der Zyklus in der Maske bezieht */
  private maskContour(): KonturStep | null {
    const state = this.mask;
    if (state?.context !== 'step') return null;
    return contourFor(this.program.steps, state.index);
  }

  /** Gewinde außen/innen gewechselt: passendes Werkzeug und Normtiefe */
  private switchThreadPosition(inner: boolean): void {
    const id = this.toolOfKind([inner ? 'gewinde-innen' : 'gewinde-aussen']);
    if (id) this.draft.tool = id;
    const P = parseDecimal(this.draft.P ?? '') ?? 1.5;
    this.draft.H1 = num(threadDepth(P, inner ? 'innen' : 'aussen'), 3);
  }

  /** Neuer Bohrschritt: am besten mit einem Bohrwerkzeug, das schon im Revolver steckt */
  private newBohrenCycle(): void {
    const index = Math.min(Math.max(this.selected + 1, 0), this.program.steps.length);
    const step = createDefaultBohren();
    const table = this.machineSetup.toolTable;
    const loaded = table.slots.map((id) => (id ? findTool(table, id) : undefined)).filter((t) => t !== undefined && isDrillKind(t.kind));
    const drill = loaded.find((t) => t!.kind === 'bohrer') ?? loaded[0];
    if (drill) {
      step.tool = drill.id;
      if (drill.kind !== 'bohrer') {
        step.depthMode = 'durchmesser';
        step.diameter = Math.min(drill.diameter ?? 6, 6);
        step.infeed = 0;
        step.speed = 80;
        step.F = 0.08;
      }
    }
    this.openMask({ context: 'step', index, isNew: true, kind: 'bohren' }, step);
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
    this.dropManager();
    this.markAnchor = null;
    this.offsetFromMachine = this.mode === 'machine';
    this.machineUi.closeWindows();
    this.mode = 'offset';
    this.offsetWindow = new OffsetWindow(this.windowHost, {
      setup: this.machineSetup,
      materialId: this.materialId,
      activeOffset: this.program.header.workOffset,
      onChange: (setup) => {
        this.session.setTables(setup.toolTable, setup.workOffsets);
      },
      changePlate: (id) => this.game.changePlate(id),
      rotateCorner: (id) => this.game.rotateCorner(id),
      plateStock: (tool) => {
        const type = plateType(tool);
        return type ? this.game.plateCount(type.key) : null;
      },
      currentSetup: () => this.machineSetup,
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
    const bohren = this.mask.kind === 'bohren';
    const gewinde = this.mask.kind === 'gewinde';
    const innen = (this.mask.kind === 'abspanen' || gewinde) && this.draft.position === 'innen';
    const allowedKinds: ToolKind[] = this.mask.kind === 'gewindebohren' ? ['gewindebohrer'] : this.mask.kind === 'konturstechen' ? ['abstecher'] : this.mask.kind === 'konturabspanen' ? [this.maskContour()?.position === 'innen' ? 'drehen-innen' : 'drehen-aussen'] : gewinde ? [innen ? 'gewinde-innen' : 'gewinde-aussen'] : stechen ? ['abstecher'] : bohren ? [...DRILL_KINDS] : innen ? ['drehen-innen'] : ['drehen-aussen'];
    const names: Partial<Record<ProgramStep['kind'], string>> = { gewinde: innen ? 'Gewinde innen' : 'Gewinde außen', freistich: 'Freistich', konturabspanen: `Abspanen Kontur${this.maskContour()?.position === 'innen' ? ' innen' : ''}`, konturstechen: 'Stechen Kontur', gewindebohren: 'Gewinde mittig' };
    this.closeToolPicker();
    this.toolPicker = new ToolPicker(this.windowHost, {
      table: this.machineSetup.toolTable,
      current: this.draft.tool ?? '',
      allowedKinds,
      fromMagazine: true,
      cycleName: names[this.mask.kind] ?? (stechen ? (this.draft.operation === 'einstechen' ? 'Einstich' : 'Abstich') : bohren ? 'Bohren mittig' : innen ? 'Abspanen innen' : 'Abspanen'),
      onPick: (id) => {
        this.draft.tool = id;
        // Ein Spiralbohrer bohrt immer seinen eigenen Ø: dann gilt die Tiefe
        if (bohren && findTool(this.machineSetup.toolTable, id)?.kind === 'bohrer') this.draft.depthMode = 'tiefe';
        // Gewindebohrer: Steigung kommt vom Werkzeug
        const picked = findTool(this.machineSetup.toolTable, id);
        if (this.mask?.context === 'step' && this.mask.kind === 'gewindebohren' && picked?.pitch) this.draft.P = num(picked.pitch, 3);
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
    this.renderStatus();
    this.renderMiniClipboard();
    this.manager = new ProgramManager(
      {
        setSoftkeys: (keys, vertical) => this.setSoftkeys(keys, vertical),
        activeId: () => this.activeProgramId,
        drawings: this.game.drawings,
        directory: () => this.game.drawings.directory(this.game.orders.orders),
        blankFor: (partId, orderId) => this.blankFor(partId, orderId),
        orderNumber: (orderId) => this.game.orders.find(orderId)?.number ?? null,
        close: () => this.closeProgramManager(),
        open: (file) => this.activateManagedProgram(file),
        changed: (library) => {
          this.managerPrograms = library.programs;
          this.folders = library.folders;
          const active = this.managerPrograms.find((file) => file.id === this.activeProgramId);
          if (active) {
            this.program.name = active.program.name;
            this.partId = active.partId;
            this.materialId = active.materialId;
          }
          this.changed();
          this.renderStatus();
        },
      },
      { programs: this.managerPrograms, folders: this.folders },
    );
    this.root.insertBefore(this.manager.element, this.softkeyBar);
  }

  /** Startwerte für den Programmkopf: Rohteil aus dem zugewiesenen Material, sonst das übliche */
  private blankFor(partId: string, orderId: number | null): Partial<ProgramHeader> {
    const part = findPart(partId);
    if (!part) return {};
    // Den Rohteil-Ø trägt der Programmierer selbst ein: Er steht auf dem Material an der Maschine, nicht im Kopf
    void orderId;
    const ZB = -(Math.ceil(partLength(part)) + 8);
    return { workOffset: 'G54', ZA: 1, ZB, ZI: ZB - 20 };
  }

  /** Vorschau der Steuerung, ergänzt um die Hinweise zum Rohteil */
  private previewWithHints(request: Parameters<TestbenchEvents['preview']>[0]): SimulationResult {
    const result = this.events.preview(request);
    const hints = this.game.blankHints(request.program, this.partId);
    return hints.length > 0 ? { ...result, issues: [...result.issues, ...hints] } : result;
  }

  /** Bearbeitet das Programm die Rückseite? Ohne Abstich entscheidet, welche Lage besser zur Zeichnung passt. */
  private looksLikeSecondSide(part: PartDefinition, raw: StockProfile): boolean {
    if (this.program.steps.length === 0 || this.program.steps.some((s) => s.kind === 'stechen' && s.operation === 'abstechen')) return false;
    const share = (dimensions: PartDefinition['dimensions'], stock: StockProfile) => {
      if (dimensions.length === 0) return 0;
      return measurePart({ ...part, dimensions }, stock).filter((r) => r.status === 'passend').length / dimensions.length;
    };
    return share(backDimensions(part), turnAround(raw)) > share(dimensionsForSetup(part, 1, 2), raw);
  }

  private dropManager(): void {
    this.manager?.element.remove();
    this.manager = null;
  }

  private activateManagedProgram(file: ManagedProgram): void {
    this.game.track('programm-offen');
    this.activeProgramId = file.id;
    this.program = structuredClone(file.program);
    this.materialId = file.materialId;
    this.partId = file.partId;
    this.tutorial = file.tutorial;
    this.selected = -1;
    this.markAnchor = null;
    this.dropManager();
    this.mode = 'plan';
    this.changed();
    this.renderPlan();
  }

  private closeProgramManager(): void {
    this.dropManager();
    this.mode = 'plan';
    this.renderPlan();
  }

  // ------------------------------------------------------------ Eingabemasken

  private openMask(state: MaskState, step: ProgramStep | null): void {
    this.mode = 'mask';
    this.mask = state;
    // Zurück aus der Maske (Übernehmen oder Abbrechen) geht es immer zur obersten Ebene: Drehen, Kontur, Bohren …
    this.cycleMenu = 'main';
    const defaultStep = state.context === 'step' ? this.defaultStepFor(state.kind) : null;
    const source: Record<string, unknown> = state.context === 'kopf'
      ? { ...this.program.header, name: this.program.name }
      : { ...(step ?? defaultStep) };
    this.draft = {};
    // Einstich oder Abstich steht mit dem Zyklus fest; die Maske hängt davon ab
    if (source.kind === 'stechen') {
      this.draft.operation = String(source.operation);
      // ältere Einstiche kennen keine Bearbeitung: Sie wurden in einem Zug ohne Aufmaß gestochen
      if (source.operation === 'einstechen' && source.machining === undefined) Object.assign(source, { machining: 'schruppen', infeed: 0, UX: 0, UZ: 0 });
    }
    // Gewinde immer mit fester Drehzahl
    if (source.kind === 'gewinde' || source.kind === 'gewindebohren') this.draft.speedMode = 'S';
    if (source.kind === 'kontur') {
      this.loadElements(source.elements as ContourElement[]);
      if (!source.position) source.position = 'aussen';
    }
    const fields = state.context === 'kopf' ? HEADER_FIELDS : this.currentFields();
    for (const f of fields) {
      const value = source[f.key];
      this.draft[f.key] = typeof value === 'number' ? num(value, 4) : String(value ?? '');
    }
    const edged = step ?? defaultStep;
    if (state.context === 'step' && edged && (edged.kind === 'abspanen' || edged.kind === 'stechen')) {
      const edges = edged.edges;
      for (let index = 0; index < this.edgeCount(); index++) {
        const edge = edges[index];
        this.draft[`edge${index}Mode`] = edge?.mode === 'radius' ? 'radius' : 'chamfer';
        this.draft[`edge${index}Value`] = num(edge?.value ?? 0, 4);
      }
    }
    if (state.context === 'step' && state.kind === 'abspanen' && !this.draft.position) this.draft.position = 'aussen';
    this.draftOriginal = { ...this.draft };
    this.renderMask(fields[0]?.key ?? null);
  }

  private defaultStepFor(kind: ProgramStep['kind']): ProgramStep {
    if (kind === 'abspanen') return createDefaultAbspanen(this.program.header);
    if (kind === 'bohren') return createDefaultBohren();
    if (kind === 'gewinde') return createDefaultGewinde(this.draft.position === 'innen' ? 'innen' : 'aussen');
    if (kind === 'gewindebohren') return createDefaultGewindeBohren();
    if (kind === 'freistich') return createDefaultFreistich(this.program.header);
    if (kind === 'kontur') return createDefaultKontur(this.program.header, nextContourName(this.program.steps));
    if (kind === 'konturabspanen') return createDefaultKonturAbspanen(this.program.header);
    if (kind === 'konturstechen') return createDefaultKonturStechen(this.program.header);
    return createDefaultStechen(this.program.header, this.draft.operation === 'einstechen' ? 'einstechen' : 'abstechen');
  }

  private currentFields(): readonly FieldSpec[] {
    if (this.mask?.context !== 'step') return HEADER_FIELDS;
    if (this.mask.kind === 'bohren') return BOHREN_FIELDS;
    if (this.mask.kind === 'gewinde') return GEWINDE_FIELDS;
    if (this.mask.kind === 'gewindebohren') return GEWINDEBOHREN_FIELDS;
    if (this.mask.kind === 'freistich') return FREISTICH_FIELDS;
    if (this.mask.kind === 'kontur') return KONTUR_FIELDS;
    if (this.mask.kind === 'konturabspanen') return KONTUR_ABSPANEN_FIELDS;
    if (this.mask.kind === 'konturstechen') return KONTUR_STECHEN_FIELDS;
    if (this.mask.kind === 'stechen') return this.draft.operation === 'einstechen' ? EINSTICH_FIELDS : ABSTICH_FIELDS;
    return STEP_FIELDS;
  }

  private edgeCount(): number {
    if (this.mask?.context !== 'step') return 0;
    if (this.mask.kind === 'abspanen') return 3;
    if (this.mask.kind !== 'stechen') return 0;
    return this.draft.operation === 'einstechen' ? 4 : 2;
  }

  private isDisabled(key: string): boolean {
    if (this.mask?.context === 'kopf') return key === 'XI' && this.draft.blank !== 'rohr';
    if (this.mask?.context === 'step' && this.mask.kind === 'stechen') return (key === 'infeed' || key === 'UX' || key === 'UZ') && this.draft.machining === 'schlichten';
    if (this.mask?.context === 'step' && (this.mask.kind === 'gewinde' || this.mask.kind === 'gewindebohren')) return false;
    if (this.mask?.context === 'step' && this.mask.kind === 'freistich') return (key === 'P' && this.draft.form !== 'DIN76') || ((key === 'infeed' || key === 'U') && this.draft.machining !== 'schruppen');
    if (this.mask?.context === 'step' && this.mask.kind === 'kontur') return false;
    if (this.mask?.context === 'step' && (this.mask.kind === 'konturabspanen' || this.mask.kind === 'konturstechen')) return (key === 'infeed' || key === 'UX' || key === 'UZ' || key === 'XA') && this.draft.machining === 'schlichten';
    if (this.mask?.context === 'step' && this.mask.kind === 'bohren') {
      const spiral = findTool(this.machineSetup.toolTable, this.draft.tool ?? '')?.kind === 'bohrer';
      const byDiameter = this.draft.depthMode === 'durchmesser' && !spiral;
      if (key === 'depthMode') return spiral;
      if (key === 'depthRef' || key === 'Z1') return byDiameter;
      if (key === 'diameter') return !byDiameter;
      if (key === 'peck') return !((parseDecimal(this.draft.infeed ?? '') ?? 0) > 0);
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
    const defaultStep = state?.context === 'step' ? this.defaultStepFor(state.kind) : null;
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
      } else if (f.key === 'name' && state?.context === 'kopf') {
        program.name = text.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_') || 'OHNE_NAME';
      } else if (f.key === 'name') {
        target.name = text.trim().toUpperCase();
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
      if (state.kind === 'abspanen' || state.kind === 'stechen') target.edges = edges;
      if (state.kind === 'gewinde' || state.kind === 'gewindebohren') {
        target.F = target.P;
        target.speedMode = 'S';
      }
      if (state.kind === 'kontur') target.elements = this.draftElements(bad);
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
    closeDropdowns();
    const state = this.mask;
    if (!state) return;
    const fields = this.currentFields();
    const form = el('div', 'dt-form');
    this.inputs.clear();

    for (const f of fields) {
      const label = el('label');
      const shownLabel = f.key === 'speed' ? (this.draft.speedMode === 'S' ? 'S' : 'V') : f.label;
      const contourCycle = state.context === 'step' && state.kind === 'konturabspanen';
      const innerTitles: Record<string, string> = contourCycle ? { tool: 'Bohrstange', XA: 'Bohrungs-Ø' } : { tool: 'Bohrstange', X0: 'Bohrungs-Ø', X1: 'Innen-Ø' };
      const shownTitle = f.key === 'speed'
        ? (this.draft.speedMode === 'S' ? 'Drehzahl' : 'Schnittgeschw.')
        : state.context === 'step' && ((state.kind === 'abspanen' && this.draft.position === 'innen') || (contourCycle && this.maskContour()?.position === 'innen'))
          ? (innerTitles[f.key] ?? f.title)
          : f.title;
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
        input = dropdown(f.options ?? [], this.draft[f.key] ?? '', (value) => {
          this.draft[f.key] = value;
          if (f.key === 'position' && state.context === 'step' && state.kind === 'gewinde') this.switchThreadPosition(value === 'innen');
          else if (f.key === 'position' && state.context === 'step' && state.kind === 'kontur') { /* nur die Lage der Kontur */ }
          else if (f.key === 'position') this.switchPosition(value === 'innen');
          // Auswahl kann andere Felder (de)aktivieren oder Beschriftungen ändern
          this.renderMask(f.key);
        });
      } else {
        const text = el('input', 'dt-input');
        text.type = 'text';
        text.spellcheck = false;
        text.autocomplete = 'off';
        text.value = this.draft[f.key] ?? '';
        text.addEventListener('input', () => {
          this.draft[f.key] = text.value;
          // Gewinde: neue Steigung, neue Normtiefe
          if (f.key === 'P' && state.context === 'step' && state.kind === 'gewinde') {
            const P = parseDecimal(text.value);
            const h1 = this.inputs.get('H1');
            if (P !== null && P > 0) {
              this.draft.H1 = num(threadDepth(P, this.draft.position === 'innen' ? 'innen' : 'aussen'), 3);
              if (h1 instanceof HTMLInputElement) h1.value = this.draft.H1;
            }
          }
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
      input.dataset.field = f.key;
      this.inputs.set(f.key, input);
      const unit =
        f.key === 'speed'
          ? speedUnit(this.draft.speedMode === 'S' ? 'S' : 'V')
          : (f.unit ?? '');
      form.append(label, input, el('span', 'dt-unit', unit));
    }
    if (state.context === 'step') this.renderEdgeFields(form);
    if (state.context === 'step' && state.kind === 'kontur') this.renderContourFields(form);

    const title =
      state.context === 'kopf'
        ? 'Programmkopf'
        : `${state.isNew ? 'Neuer Zyklus' : `Schritt N${state.index + 1}`}: ${state.kind === 'bohren' ? 'Bohren mittig' : state.kind === 'gewindebohren' ? 'Gewinde mittig' : state.kind === 'gewinde' ? `Gewinde ${this.draft.position === 'innen' ? 'innen' : 'außen'}` : state.kind === 'freistich' ? 'Freistich' : state.kind === 'kontur' ? `Kontur ${this.draft.name ?? ''} ${this.draft.position === 'innen' ? 'innen' : 'außen'}` : state.kind === 'konturabspanen' || state.kind === 'konturstechen' ? `${state.kind === 'konturstechen' ? 'Stechen' : 'Abspanen'} Kontur ${this.maskContour()?.name ?? '(Konturreferenz fehlt)'} · ${this.draft.machining === 'schlichten' ? 'Schlichten' : 'Schruppen'}` : state.kind === 'stechen' ? (this.draft.operation === 'einstechen' ? 'Einstechen' : 'Abstechen') : `Abspannen ${this.draft.position === 'innen' ? 'innen' : 'außen'} · ${this.draft.direction === 'plan' ? 'Planen' : 'Längsdrehen'}`}`;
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
      state.context === 'step' && state.kind !== 'kontur' ? { label: 'Werkzeug\nwählen', action: () => this.openToolPicker() } : EMPTY,
      state.context === 'step' && (state.kind === 'abspanen' || state.kind === 'stechen')
        ? { label: 'Fase /\nRadius', action: () => this.toggleFocusedEdge() }
        : state.context === 'step' && state.kind === 'kontur'
          ? { label: 'Element\nneu', action: () => this.addElement(), disabled: Number(this.draft.elementCount ?? 0) >= MAX_ELEMENTS }
          : EMPTY,
      state.context === 'step' && state.kind === 'kontur' ? { label: 'Element\nlöschen', action: () => this.removeElement(), disabled: Number(this.draft.elementCount ?? 0) <= 1 } : EMPTY,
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
      value.dataset.field = valueKey;
      toggle.dataset.field = `edge${index}Mode`;
      this.inputs.set(valueKey, value);
      form.append(toggle, value, el('span', 'dt-unit', 'mm (0 = keine)'));
    }
  }

  // ------------------------------------------------------------ Kontur-Elemente

  private loadElements(elements: readonly ContourElement[]): void {
    const text = (v: number | null) => (v === null ? '' : num(v, 4));
    this.draft.elementCount = String(elements.length);
    elements.forEach((e, i) => {
      const k = i + 1;
      this.draft[`e${k}kind`] = e.kind;
      this.draft[`e${k}X`] = text(e.X);
      this.draft[`e${k}Z`] = text(e.Z);
      this.draft[`e${k}A`] = text(e.A);
      this.draft[`e${k}R`] = num(e.R, 4);
      this.draft[`e${k}tMode`] = e.transition.mode === 'radius' ? 'radius' : 'chamfer';
      this.draft[`e${k}tValue`] = num(e.transition.mode === 'none' ? 0 : e.transition.value, 4);
    });
  }

  /** Elemente aus dem Entwurf; leere X, Z, A bedeuten „rechnet der Konturrechner“ */
  private draftElements(bad: string[]): ContourElement[] {
    const count = Number(this.draft.elementCount ?? 0);
    const list: ContourElement[] = [];
    for (let k = 1; k <= count; k++) {
      const read = (key: string): number | null => {
        const text = (this.draft[`e${k}${key}`] ?? '').trim();
        if (text === '') return null;
        const v = parseDecimal(text);
        if (v === null) bad.push(`e${k}${key}`);
        return v;
      };
      const kind = (this.draft[`e${k}kind`] ?? 'gerade') as ContourKind;
      const value = read('tValue') ?? 0;
      list.push({
        kind,
        X: read('X'),
        Z: read('Z'),
        A: kind === 'gerade' ? read('A') : null,
        R: kind === 'gerade' ? 0 : (read('R') ?? 0),
        transition: value > 0 ? { mode: this.draft[`e${k}tMode`] === 'radius' ? 'radius' : 'chamfer', value } : { mode: 'none', value: 0 },
      });
    }
    return list;
  }

  /** Neues Element hinter dem, in dem der Cursor steht (sonst am Ende) */
  private addElement(): void {
    const elements = this.draftElements([]);
    if (elements.length >= MAX_ELEMENTS) return;
    const at = Number(/^e(\d+)/.exec(this.focusField ?? '')?.[1] ?? elements.length);
    elements.splice(at, 0, emptyElement('gerade'));
    this.loadElements(elements);
    this.renderMask(`e${at + 1}X`);
  }

  private removeElement(): void {
    const elements = this.draftElements([]);
    if (elements.length <= 1) return;
    const at = Number(/^e(\d+)/.exec(this.focusField ?? '')?.[1] ?? elements.length) - 1;
    elements.splice(Math.max(0, Math.min(at, elements.length - 1)), 1);
    this.loadElements(elements);
    this.renderMask(`e${Math.max(1, at)}X`);
  }

  /** Je Element eine Zeile: Art, X, Z, Winkel bzw. Radius, Übergang zum nächsten */
  private renderContourFields(form: HTMLDivElement): void {
    const count = Number(this.draft.elementCount ?? 0);
    const table = el('div', 'dt-contour');
    table.append(...['', 'Art', 'X Ø', 'Z', 'A° / R', 'Übergang'].map((t) => el('span', 'dt-contour-head', t)));
    const field = (key: string, placeholder: string): HTMLInputElement => {
      const input = el('input', 'dt-input');
      input.type = 'text';
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.placeholder = placeholder;
      input.value = this.draft[key] ?? '';
      input.addEventListener('input', () => {
        this.draft[key] = input.value;
        this.updatePreview();
      });
      input.addEventListener('focus', () => {
        this.focusField = key;
        this.updatePreview();
      });
      input.dataset.field = key;
      this.inputs.set(key, input);
      return input;
    };
    for (let k = 1; k <= count; k++) {
      const kind = this.draft[`e${k}kind`] ?? 'gerade';
      const select = dropdown(ELEMENT_KINDS, kind, (value) => {
        this.draft[`e${k}kind`] = value;
        if (value !== 'gerade' && !(parseDecimal(this.draft[`e${k}R`] ?? '') ?? 0)) this.draft[`e${k}R`] = '2';
        this.renderMask(`e${k}X`);
      });
      select.dataset.field = `e${k}kind`;
      this.inputs.set(`e${k}kind`, select);
      const isRadius = this.draft[`e${k}tMode`] === 'radius';
      const toggle = el('button', 'dt-edge-toggle', isRadius ? 'R' : 'F');
      toggle.type = 'button';
      toggle.title = 'Übergang: Klick wechselt zwischen Fase und Radius';
      toggle.dataset.field = `e${k}tMode`;
      toggle.addEventListener('click', () => {
        this.draft[`e${k}tMode`] = isRadius ? 'chamfer' : 'radius';
        this.renderMask(`e${k}tValue`);
      });
      const transition = el('span', 'dt-contour-transition');
      transition.append(toggle, field(`e${k}tValue`, '0'));
      table.append(
        el('b', undefined, `E${k}`),
        select,
        field(`e${k}X`, 'rechnen'),
        field(`e${k}Z`, 'rechnen'),
        kind === 'gerade' ? field(`e${k}A`, '—') : field(`e${k}R`, 'R'),
        transition,
      );
    }
    form.append(table);
  }

  /** Kontur: In leeren X- und Z-Feldern steht grau, was der Konturrechner daraus gemacht hat */
  private showComputedEndpoints(): void {
    if (this.mask?.context !== 'step' || this.mask.kind !== 'kontur') return;
    const X0 = parseDecimal(this.draft.X0 ?? '');
    const Z0 = parseDecimal(this.draft.Z0 ?? '');
    const elements = this.draftElements([]);
    const resolved = X0 === null || Z0 === null ? null : resolveContour(X0, Z0, elements, this.draft.position === 'innen');
    elements.forEach((_, i) => {
      const k = i + 1;
      // Eckpunkte gibt es nur bis zum ersten Fehler
      const corner = resolved?.corners[k];
      for (const axis of ['X', 'Z'] as const) {
        const input = this.inputs.get(`e${k}${axis}`);
        if (!(input instanceof HTMLInputElement)) continue;
        input.placeholder = corner ? `= ${num(axis === 'X' ? Math.abs(2 * corner.r) : corner.z, 3)}` : 'rechnen';
      }
    });
  }

  private toggleEdge(index: number): void {
    const key = `edge${index}Mode`;
    this.draft[key] = this.draft[key] === 'radius' ? 'chamfer' : 'radius';
    this.renderMask(`edge${index}Value`);
  }

  /** Softkey „Fase / Radius“: schaltet die Kante um, in deren Feld der Cursor steht. */
  private toggleFocusedEdge(): void {
    const index = /^edge(\d)/.exec(this.focusField ?? '')?.[1];
    this.toggleEdge(index === undefined ? 0 : Number(index));
  }

  private updatePreview(): void {
    const { program, bad } = this.buildDraft();
    for (const [key, input] of this.inputs) input.classList.toggle('dt-bad', bad.includes(key));
    this.showComputedEndpoints();

    const result = this.previewWithHints({
      program,
      materialId: this.materialId,
      partId: this.partId,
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
          : this.mask?.context === 'step' && this.mask.kind === 'bohren'
            ? BOHREN_HELP[helpKey]
          : this.mask?.context === 'step' && this.mask.kind === 'gewinde'
            ? GEWINDE_HELP[key]
          : this.mask?.context === 'step' && this.mask.kind === 'gewindebohren'
            ? GEWINDEBOHREN_HELP[key]
          : this.mask?.context === 'step' && this.mask.kind === 'freistich'
            ? (FREISTICH_HELP[key] ?? ABSPANEN_HELP[helpKey])
          : this.mask?.context === 'step' && this.mask.kind === 'kontur'
            ? ((this.draft.position === 'innen' ? KONTUR_INNEN_HELP[key] : undefined) ?? KONTUR_HELP[contourHelpKey(key)])
          : this.mask?.context === 'step' && this.mask.kind === 'konturstechen'
            ? (KONTUR_STECHEN_HELP[key] ?? ABSPANEN_HELP[helpKey])
          : this.mask?.context === 'step' && this.mask.kind === 'konturabspanen'
            ? ((this.maskContour()?.position === 'innen' ? KONTUR_ABSPANEN_INNEN_HELP[key] : undefined) ?? KONTUR_ABSPANEN_HELP[key] ?? ABSPANEN_HELP[helpKey])
          : this.mask?.context === 'step' && this.mask.kind === 'stechen'
            ? ({
                tool: 'Abstechmeißel (T). Klick oder Softkey „Werkzeug wählen“ öffnet die Werkzeugliste.',
                X1: 'X1 ist der Außendurchmesser (Ø), an dem der Meißel beginnt. Die Fasen gehen von hier aus, also den fertigen Ø des Teils eingeben.',
                X2: 'X2 ist der Zieldurchmesser. Beim Abstechen bis zur Mitte ist X2 = 0.',
                Z0: this.draft.operation === 'einstechen'
                  ? 'Z0 ist die vordere (rechte) Kante des Einstichs; nach links kommt die Breite B dazu.'
                  : 'Z0 ist die fertige Teilseite. Die Schneide sticht links davon, also auf der Stangenseite.',
                B: 'B ist die Einstichbreite. Sie muss mindestens so groß wie die Schneidenbreite sein.',
                machining: '▽ Schruppen sticht mit Aufmaß an Grund und Wänden. ▽▽▽ Schlichten fährt danach jede Wand hinunter und den Grund bis zur Mitte, auf Fertigmaß.',
                infeed: 'Tiefe je Stich (Radius). Dazwischen fährt der Meißel kurz zurück, damit der Span bricht; 0 = in einem Zug.',
                UX: 'Aufmaß am Grund (Radius): So viel bleibt fürs Schlichten stehen.',
                UZ: 'Aufmaß an beiden Wänden. Zwischen den Wänden muss danach noch die Schneide Platz haben.',
                XR: 'Ab diesem Ø dreht die Spindel nur noch mit SR. Mit konstanter vc würde sie zur Mitte hin immer schneller; 0 = keine Reduzierung.',
                SR: 'Reduzierte Drehzahl in 1/min unterhalb von XR. Langsam genug, damit das Teil beim Abfallen nicht herumgeschleudert wird.',
              } satisfies Record<string, string>)[helpKey]
            : this.draft.position === 'innen'
              ? (ABSPANEN_INNEN_HELP[helpKey] ?? ABSPANEN_HELP[helpKey])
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
    // gegen die Werkzeuge dieser Maschine prüfen (auch gekaufte), wie die Vorschau
    const errors = validateProgram(program, this.toolInfo().tools, this.session.machine).filter((i) => i.severity === 'fehler' && issueMatches(i, target));
    if (errors.length > 0) {
      this.updatePreview();
      const field = errors[0]?.field;
      const fieldKey = field === 'D' && state.context === 'step' && state.kind !== 'bohren' ? 'infeed' : field === 'D' ? 'edge' : field === 'T' ? 'tool' : field;
      if (fieldKey) this.inputs.get(fieldKey)?.focus();
      return;
    }
    this.program = program;
    this.game.track(state.context === 'kopf' ? 'kopf-ok' : 'zyklus-ok');
    this.selected = state.context === 'kopf' ? -1 : state.index;
    this.changed();
    this.renderPlan();
  }

  // ------------------------------------------------------------ Simulation

  private startSimulation(): void {
    // Die Simulation kennt nur den Programmkopf: In der 2. Spannung muss das Rohteil darin zum Halbteil passen
    this.events.startSimulation(this.program, this.materialId, this.partId);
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
    this.game.track(result.valid && !result.crash ? 'sim-gut' : 'sim-schlecht');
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
      tile('Gesamtzeit', formatTime(result.totalTime), crash ? 'bis zum Crash' : 'je Teil'),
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
    for (const h of ['Schritt', '', 'Zeit', 'ap mm', 'Pc kW', 'Rt µm', 'Ra µm']) head.append(el('th', undefined, h));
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
        el('td', undefined, s.ra === null ? '–' : num(s.ra, 1)),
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
    if (!this.active) return;
    if (this.clipboardWindow && event.key === 'Escape') {
      event.preventDefault();
      this.toggleClipboard();
      return;
    }
    const target = event.target as HTMLElement | null;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLSelectElement;
    const softkey = softkeyIndex(event);
    const modeKey = MODE_KEYS[keyAction(event, 'maschine') ?? 'm-heinz'];
    if (modeKey && !typing && !event.ctrlKey && !event.altKey && !event.metaKey && !this.toolPicker) {
      event.preventDefault();
      if (!event.repeat) this.machineKeyBar.querySelector<HTMLButtonElement>(`[data-mode="${modeKey}"]:not(:disabled)`)?.click();
      return;
    }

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

    if (this.mode === 'manager' && this.manager) {
      if (this.manager.handleKey(event)) return;
      if (softkey !== null && !event.ctrlKey && !event.altKey && !(this.manager.editing && !event.shiftKey)) {
        event.preventDefault();
        this.pressSoftkey(softkey, event.shiftKey);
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
