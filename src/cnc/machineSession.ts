import { formatDecimal } from '../core/decimal';
import { JAW_DEPTH, type MachineData } from '../data/machines';
import type { BarLoaderData } from '../data/automation';
import { DIFFICULTIES } from '../data/difficulty';
import { findMaterial, type MaterialData } from '../data/materials';
import { isDrillKind, type ToolKind } from '../data/tools';
import type { PartDefinition } from '../data/parts';
import {
  ACTION_MINUTES,
  DAMAGES,
  DAMAGE_ORDER,
  GENTLE_OVERRIDE,
  PROBE_DAMAGE,
  type DamageLevel,
} from '../data/setupCosts';
import { cuttingSpeed } from './formulas';
import { coolantRoughness, coolantWear, consume, crashDamage, createUpkeep, type Upkeep } from './upkeep';
import { CONDITION_LOW, COOLANT_LOW } from '../data/upkeep';
import { createInspection, judgeFinished, measuredAllowance, readingsOf, type PartInspection } from './inspection';
import { loadInspection, saveInspection, type SavedHalf, type SavedMachine } from './machineState';
import { BUTTON, buttonFor, hitsProbe, leftReach, PROBE, PROBE_FEED, PROBE_RETRACT, probePosition, probeRadius, probeReach, type ProbeAxis, type ProbeButton, type ProbePosition } from './probe';
import { describeStep, hasErrors, machiningSteps, validateProgram, type Program } from './program';
import { ProgramRun, cutLoad, mayTouch, type CrashKind, type CutInfo, type Overload, type SingleBlock } from './programRun';
import { CRASH_DEPTH, explainJam, simulateProgram, type SimulationResult } from './simulator';
import { collides, StockProfile } from './stock';
import { BAR_FINISHES, finishOf } from '../data/barFinishes';
import { giveBack, longestPiece, bestPiece, MIN_GRIP, MIN_PIECE, takeLongest, takePiece, type Bar, type MachineSupply, type SupplyPiece } from './supply';
import { buildToolShape, type ToolShape } from './toolShape';
import type { PathPoint } from './toolpath';
import { findTool, isAxialTool, loadedToolIds, removeTool, slotOf, toolCatalog, unloadTool, updateTool, type ToolEntry, type ToolTable, type WorkOffsetName, type WorkOffsets } from './toolTable';
import { lengthError, trueToolLengths } from './toolTruth';
import { diameterDrift } from './wear';
import {
  canPullOut,
  clampBlank,
  clampHalfPart,
  extractPart,
  makeJaws,
  NUB,
  requiredProtrusion,
  sampleHalfPart,
  SAW_CUT,
  turnAround,
  type BlankKind,
  type Clamp,
  type MadePart,
} from './workpiece';

/**
 * Die Maschine im Spiel (Konzept Abschnitt 11): Zustand und alle Bedienhandlungen in
 * JOG und AUTO. Reines TypeScript; die Oberfläche liest den Zustand und ruft Befehle auf.
 *
 * Maschinenkoordinaten: z = 0 an der Backenvorderkante, X als Durchmesser. `pos` ist die
 * Lage des Revolvers; die Werkzeugspitze steht um die WIRKLICHE Werkzeuglänge versetzt.
 */

export { PROBE } from './probe';
export type MachineMode = 'JOG' | 'AUTO';
export type Axis = 'X' | 'Z';
/** M3 = Spindel rechts (dafür sind die Werkzeuge gemacht), M4 = Spindel links */
export type SpindleDirection = 'M3' | 'M4';
export type CommandResult = { ok: true; message?: string } | { ok: false; message: string };

export interface LedgerEntry {
  label: string;
  minutes: number;
  euros: number;
}

export interface ActiveCrash {
  kind: CrashKind;
  level: DamageLevel;
  euros: number;
  minutes: number;
  timeText: string;
  title: string;
  explanation: string;
  stepIndex: number;
  toolId: string | null;
  point: PathPoint;
  /** Was am Werkzeug kaputt ist und ersetzt werden muss */
  loss: 'platte' | 'werkzeug' | null;
}

export interface CheckItem {
  ok: boolean;
  text: string;
  /** nur ein Hinweis, hält den Start nicht auf */
  hint?: boolean;
}

/** Programm, das gerade an der Maschine liegt */
export interface MachineJob {
  id: string;
  program: Program;
  materialId: string;
  part: PartDefinition | undefined;
}

/** Nullpunkt, den der Spieler für ein Programm gesetzt hat (bleibt gemerkt, bis er neu gesetzt wird) */
export interface ZeroRecord {
  workOffset: WorkOffsetName;
  source: 'auto' | 'manuell';
  /** Aufspannung beim Setzen */
  clampId: number;
  /** so weit stand das Teil dabei aus den Backen (mm) */
  front: number;
  /** Bearbeitungsmaß im Programm beim Setzen */
  ZB: number;
}

export interface SavedZeros {
  zeros: (ZeroRecord & { jobId: string })[];
  owners: { workOffset: WorkOffsetName; jobId: string; name: string }[];
}

/** fehlt = noch nie gesetzt, fremd = inzwischen für ein anderes Programm überschrieben */
export type ZeroState = 'fehlt' | 'fremd' | 'ok';

/** Entscheidung am Messplatz: nach dieser Spannung umspannen, ganz fertig oder Ausschuss */
/** spannung1 = neu spannen, umgedreht; gleich = neu spannen, gleiche Seite vorn */
export type PartDecision = 'spannung1' | 'gleich' | 'fertig' | 'ausschuss';

/** Halbfertiges Teil für die 2. Spannung: Profil, gemessenes Aufmaß und die Messwerte der 1. Spannung */
export interface HalfPartData {
  /** in der Lage der Zeichnung, Planfläche bei z = 0 */
  stock: StockProfile;
  allowance: number | null;
  measured?: Record<string, number>;
  /** Beim nächsten Spannen umgedreht zur Zeichnung (Rückseite vorn); fehlt bei älteren Ständen = umgedreht */
  turned: boolean;
  /** Spannungen, die das Teil schon hinter sich hat */
  setups: number;
}

/** Ein Halbteil in der Lage, in der es gespannt wird (Planfläche vorn bei z = 0) */
export function halfInClamp(half: Pick<HalfPartData, 'stock' | 'turned'>): StockProfile {
  return half.turned ? turnAround(half.stock) : half.stock.shifted(-(half.stock.faceFront() ?? half.stock.zEnd));
}

export type SessionEvent =
  | { type: 'meldung'; text: string; tone: 'info' | 'gut' | 'warnung' }
  | { type: 'crash' }
  | { type: 'kontakt' }
  | { type: 'taster'; axis: Axis };

/** +1: Die Schneide schneidet unter dem Rundungsmittelpunkt (außen), −1: darüber (Bohrstange) */
export function cuttingSide(tool: { kind: ToolKind }): 1 | -1 {
  return tool.kind === 'drehen-innen' || tool.kind === 'gewinde-innen' ? -1 : 1;
}

/** Verfahrbereich des Revolvers (Maschinenkoordinaten, X als Ø); in Z lang genug, dass auch lange Bohrer an den Messtaster kommen */
export const LIMITS = { xMin: -10, xMax: 260, zMin: 5, zMax: 330 } as const;
export const HOME = { x: 140, z: 180 } as const;
/** So weit schaut die Stange im Ruhezustand aus den Backen (mm) */
export const BAR_REST = 3;
/** Tastenvorschub in mm/min (bei 100 %) */
export const JOG_FEED = 1500;
/** größter Vorschub je Umdrehung beim Ankratzen im JOG, darüber bricht die Platte */
export const JOG_MAX_FEED = 0.6;
export const HANDWHEEL_STEPS = [0.001, 0.01, 0.1, 1] as const;
/** freier Abstand zum Werkstück, den der Revolver zum Drehen braucht */
const TURRET_CLEARANCE = 15;

/** So oft wird ein Serienteil ohne Bediener wiederholt, bevor wieder genau gerechnet wird */
const TEMPLATE_USES = 50;

/** So viele Teile haben auf dem Messplatz Platz */
export const BENCH_PLACES = 6;

/** Ein Teil auf dem Messplatz und woher es kam */
export interface BenchItem {
  inspection: PartInspection;
  /** Programm, aus dem das Teil kam */
  job: string;
  /** kam aus einem vollständigen Programmlauf */
  complete: boolean;
  /** war umgedreht zur Zeichnung gespannt (fehlt bei älteren Ständen: aus der Spannung geschlossen) */
  turned?: boolean;
  /** Stichprobe aus dem Teilefänger: zählt schon beim Auftrag */
  sample?: boolean;
}

/** Serienbetrieb mit Stangenlader und Teilefänger */
export interface SeriesState {
  on: boolean;
  /** so viele Teile sollen es werden */
  target: number;
  /** so viele sind in dieser Serie schon im Teilefänger */
  made: number;
}
/** freier Abstand zum ausgeklappten Messtaster beim Schwenken */
const PROBE_CLEARANCE = 6;

/** Dünner als das trägt die Verbindung zur Stange nicht mehr, der Butzen bricht (mm Radius) */
const NECK_RADIUS = 0.4;

const BROKEN_TEXT = 'Die Maschine hat eine Störung. Beheb sie in der Werkstatt an der Werkbank.';

const fmt = (v: number, digits = 2) => formatDecimal(v, digits);

export class MachineSession {
  mode: MachineMode = 'JOG';
  job: MachineJob | null = null;
  pos = { x: HOME.x as number, z: HOME.z as number };
  toolId: string | null = null;
  spindle: { on: boolean; rpm: number; dir: SpindleDirection } = { on: false, rpm: 0, dir: 'M3' };
  door: 'zu' | 'offen' = 'zu';
  emergency = false;
  clamp: Clamp | null = null;
  run: ProgramRun | null = null;
  crash: ActiveCrash | null = null;
  /** gesetzte Nullpunkte je Programm */
  private readonly zeros = new Map<string, ZeroRecord>();
  /** Programm, das eine Nullpunktverschiebung zuletzt gesetzt hat */
  private readonly offsetOwner = new Map<WorkOffsetName, { jobId: string; name: string }>();
  /** Planfläche des gespannten Teils beim Spannen (mm vor den Backen) */
  private clampFront = 0;
  probeOut = false;
  probeTouched: { X: boolean; Z: boolean } = { X: false, Z: false };
  /** gewählte Achse zum Vermessen; null = noch keine */
  probeAxis: ProbeAxis | null = null;
  /** Messfahrt: erst zum Knopf, dann ein Stück zurück */
  probeRun: { axis: ProbeAxis; dir: 1 | -1; rest: number; phase: 'hin' | 'zurueck' } | null = null;
  /** Der Taster wurde eben von Hand berührt (Meldung nur einmal) */
  private probeWarned = false;
  /** letzte Bewegung endete im Werkstück (Ankratzen) */
  contact: { axis: Axis; z: number; start: number } | null = null;
  cut: CutInfo | null = null;
  override = 1;
  single: SingleBlock = 'schritt';
  tempo = 1;
  /** Programm eingefahren und freigegeben */
  released = false;
  timeTravels: number = DIFFICULTIES[0]!.timeTravels;
  /** Schadenskosten und Ausfallzeit je nach Schwierigkeitsgrad (Anteil) */
  damageRules = { cost: DIFFICULTIES[0]!.cost, downtime: DIFFICULTIES[0]!.downtime };
  /** Im Tutorial sind Zeitreisen frei und zählen nicht */
  freeTravel = false;
  /** Was der Spieler gerade getan hat (fürs Tutorial), z. B. „handrad“ */
  onAction: (name: string) => void = () => {};
  /** Zeichnung zu einer Teilenummer (die Session kennt nur die des offenen Programms) */
  partLookup: (partId: string) => PartDefinition | null = () => null;
  ledger: LedgerEntry[] = [];
  /** Teile auf dem Messplatz (höchstens BENCH_PLACES); benchIndex = das Teil, das gerade vorn liegt */
  bench: BenchItem[] = [];
  benchIndex = 0;
  /** abgestochenes Teil, das in den Spänen liegt; z = Lage der Rückseite beim Abfallen */
  fallen: { stock: StockProfile; z: number } | null = null;
  /** Zerspante Fläche seit dem Einrichten, für den Spänehaufen */
  chips = 0;
  /** mit dem Lineal gemessene Abstände am aktuellen Halt (mm), null = noch nicht gemessen */
  ruler: { X: number | null; Z: number | null } = { X: null, Z: null };
  parts: PartInspection[] = [];
  jogKey: { axis: Axis; dir: 1 | -1; rapid: boolean } | null = null;
  readonly events: SessionEvent[] = [];
  /** Zeit ist vergangen (min): Handlungen und echte Programmlaufzeit */
  onTime: (minutes: number) => void = () => {};
  /** Ein Schaden ist zu bezahlen */
  onCost: (label: string, euros: number) => void = () => {};
  /** Werkzeugtabelle oder Nullpunkte haben sich geändert (speichern) */
  onTablesChanged: (toolTable: ToolTable, workOffsets: WorkOffsets) => void = () => {};
  /** Ein Teil wurde als verwendbar angenommen; finished = fertig (sonst nur Seite 1) */
  onPart: (inspection: PartInspection, finished: boolean) => void = () => {};
  /** Ein Teil wurde als Ausschuss erklärt */
  /** Ein Teil wurde zu Ausschuss erklärt (Zeichnung des Teils) */
  onScrap: (partId: string) => void = () => {};
  /** Material des laufenden Auftrags; null = freies Üben mit Material ohne Ende */
  supply: MachineSupply | null = null;
  /** Gehört das Programm zu einem Auftrag ohne Material an der Maschine, steht hier, warum nichts gespannt werden kann */
  missingMaterial: string | null = null;
  /** Stange, die gerade nicht gespannt ist, aber in der Spindel steckt */
  private bar: Bar | null = null;
  private nextClampId = 1;
  private clampKey = '';
  /** letzte Spannung: In der Serie wird genauso wieder gespannt. required = Ausspannlänge im Programm dabei */
  private lastClamp: { kind: BlankKind; protrusion: number; back: number; required: number } | null = null;
  private lastClampId = 0;
  /** eingefahrene Programme (Kennung → Programmtext) */
  private readonly proven = new Map<string, string>();
  /** Das Teil, das gerade entnommen wird, kam aus der 1. oder der 2. Spannung */
  private benchSide = 1;
  /** Das Teil, das gerade entnommen wird, war umgedreht zur Zeichnung gespannt */
  private benchTurned = false;
  private cutAge = 0;
  private lastFree = { x: HOME.x as number, z: HOME.z as number };
  private runSnapshot: { stock: StockProfile; touched: boolean; pos: { x: number; z: number }; toolId: string | null } | null = null;
  private startConfirmed = '';
  /** Das Teil, das gerade entnommen wird, kam aus einem vollständigen Programmlauf */
  private partComplete = false;
  private nominalCache: { key: string; result: SimulationResult; expected: Map<number, { front: number; maxR: number }> } | null = null;
  private shapeCache = new Map<string, ToolShape>();
  /** Kühlschmierstoff, Zustand und Störung */
  upkeep: Upkeep = createUpkeep();
  /** Späne in der Spänewanne je Werkstoff (kg); mit Späneförderer gehen sie gleich in den Container */
  chipPan: Record<string, number> = {};
  /** Späne aus dem Förderer (kg) */
  onChips: (materialId: string, kg: number) => void = () => {};
  /** Stückschrott: Reste, abgetrennte Ringe, Ausschuss (kg) */
  onScrapMetal: (materialId: string, kg: number) => void = () => {};
  /** Eine Stichprobe aus dem Teilefänger war Ausschuss: Sie zählt nicht mehr beim Auftrag */
  onSampleScrap: (partId: string) => void = () => {};
  /** Stangenlader an der Maschine (null = keiner) */
  loader: BarLoaderData | null = null;
  /** Teilefänger an der Maschine */
  catcher = false;
  series: SeriesState = { on: false, target: 0, made: 0 };
  /** Stangen, die noch im Magazin des Laders liegen */
  magazine = 0;
  /** Teile im Teilefänger seit dem letzten Leeren (sie zählen schon beim Auftrag); die letzten fünf liegen oben */
  caught: PartInspection[] = [];
  caughtCount = 0;
  /** Warum die Serie zuletzt aufgehört hat */
  seriesNote: string | null = null;
  /** Der Lader schiebt gerade nach (s) */
  private loaderWait = 0;
  /** Kennung des Rohteils, an dem der laufende Serienteil-Lauf begann (zum schnellen Durchrechnen) */
  private runKey: string | null = null;
  /**
   * Vorlage für gleiche Serienteile ohne Bediener: Läuft die Maschine lange allein (Feierabend),
   * wird nicht jedes Teil neu durchgerechnet, sondern das zuletzt gerechnete wiederholt. Alle
   * TEMPLATE_USES Teile wird wieder genau gerechnet, damit sich der Verschleiß auswirkt.
   */
  private template: { key: string; seconds: number; minutes: number; volume: number; wear: [string, { wear: number; minutes: number }][]; after: StockProfile; part: StockProfile; z: number; uses: number } | null = null;
  /** Zufall für Störungen (in Tests ersetzbar) */
  random: () => number = Math.random;
  /** selbst gefertigte halbfertige Teile je Bauteil (für die zweite Aufspannung) */
  private readonly halfParts = new Map<string, HalfPartData[]>();

  constructor(
    readonly machine: MachineData,
    public toolTable: ToolTable,
    public workOffsets: WorkOffsets,
  ) {
    // Ein Platz steht immer in Arbeitsstellung, am Anfang Platz 1
    this.toolId = toolTable.slots[0] ?? null;
  }

  // ---------------------------------------------------------------- Auftrag an der Maschine

  /** Programm an die Maschine holen. Anderes Rohteil oder andere Aufspannung: neu spannen. */
  loadJob(job: MachineJob): void {
    const h = job.program.header;
    // Ändern sich nur Zyklen oder Grenzen im Programm, bleibt das Werkstück gespannt
    const blank = this.supply ? this.supply.diameter : `${h.XA}/${h.XI}/${h.blank}`;
    const key = JSON.stringify([job.part?.id ?? job.id, job.materialId, blank, this.supply !== null]);
    const sameProgram = this.job !== null && this.job.id === job.id && JSON.stringify(this.job.program) === JSON.stringify(job.program);
    this.job = { ...job, program: structuredClone(job.program) };
    if (!sameProgram) {
      this.released = this.proven.get(job.id) === JSON.stringify(job.program);
      this.run = null;
      this.startConfirmed = '';
      this.nominalCache = null;
    }
    if (key === this.clampKey) return;
    this.clampKey = key;
    this.unclamp();
    this.parts = [];
    this.ledger = [];
    this.bench = [];
    this.contact = null;
    this.stopSpindle();
    this.endToolMeasure();
    this.pos = { x: HOME.x, z: HOME.z };
    this.lastFree = { ...this.pos };
    this.fallen = null;
    this.chips = 0;
    this.lastClamp = null;
    this.ruler = { X: null, Z: null };
  }

  /** Neue Werkzeugtabelle aus dem OFS-Bereich übernehmen. */
  setTables(toolTable: ToolTable, workOffsets: WorkOffsets): void {
    this.toolTable = toolTable;
    this.workOffsets = workOffsets;
    this.shapeCache.clear();
    if (this.toolId && !toolTable.slots.includes(this.toolId)) this.toolId = null;
  }

  private saveTables(): void {
    this.shapeCache.clear();
    this.onTablesChanged(this.toolTable, this.workOffsets);
  }

  get material(): MaterialData | undefined {
    return this.job ? findMaterial(this.job.materialId) : undefined;
  }

  get tool(): ToolEntry | undefined {
    return this.toolId ? findTool(this.toolTable, this.toolId) : undefined;
  }

  private get offsetZ(): number {
    return this.job ? this.workOffsets[this.job.program.header.workOffset].Z : 0;
  }

  say(text: string, tone: 'info' | 'gut' | 'warnung' = 'info'): void {
    this.events.push({ type: 'meldung', text, tone });
  }

  private book(label: string, minutes: number, euros = 0): void {
    this.ledger.push({ label, minutes, euros });
    if (minutes > 0) this.onTime(minutes);
    if (euros > 0) this.onCost(label, euros);
  }

  get ledgerTotal(): { minutes: number; euros: number } {
    return this.ledger.reduce((sum, e) => ({ minutes: sum.minutes + e.minutes, euros: sum.euros + e.euros }), { minutes: 0, euros: 0 });
  }

  // ---------------------------------------------------------------- Lage der Schneide

  shapeOf(tool: ToolEntry): ToolShape {
    let shape = this.shapeCache.get(tool.id);
    if (!shape) {
      shape = buildToolShape(tool);
      this.shapeCache.set(tool.id, shape);
    }
    return shape;
  }

  /** Mittelpunkt der Schneidenrundung in Maschinenkoordinaten (wirkliche Lage) */
  noseCenter(): PathPoint | null {
    const tool = this.tool;
    if (!tool) return null;
    if (this.run && this.run.state !== 'bereit' && this.mode === 'AUTO') return this.run.phys;
    return this.centerFor(tool, this.pos);
  }

  /** Lage des Revolvers; beim Werkzeugwechsel im Programm gleitet er zur Lage des neuen Werkzeugs. */
  carriage(): { x: number; z: number } {
    const run = this.run;
    if (!run || run.state === 'bereit' || this.mode !== 'AUTO') return this.pos;
    const tool = run.toolId ? findTool(this.toolTable, run.toolId) : undefined;
    const change = this.toolChange();
    if (change) {
      const next = change.to ? findTool(this.toolTable, change.to) : undefined;
      const move = run.currentMove;
      const before = run.moves[run.moveIndex - 1];
      const a = tool && before ? this.posFromCenter(tool, before.physTo) : this.pos;
      const b = next && move ? this.posFromCenter(next, move.physFrom) : a;
      return { x: a.x + (b.x - a.x) * change.t, z: a.z + (b.z - a.z) * change.t };
    }
    return tool ? this.posFromCenter(tool, run.phys) : this.pos;
  }

  /** Laufender Werkzeugwechsel im Programm: von, nach und Fortschritt 0 … 1 */
  toolChange(): { from: string | null; to: string | null; t: number } | null {
    const run = this.run;
    if (!run || this.mode !== 'AUTO' || run.toolChangeLeft === null) return null;
    return {
      from: run.moveIndex > 0 ? (run.moves[run.moveIndex - 1]?.toolId ?? null) : null,
      to: run.currentMove?.toolId ?? null,
      t: 1 - run.toolChangeLeft / this.machine.toolChangeSeconds,
    };
  }

  /** Schneidenmittelpunkt eines Werkzeugs, wenn der Revolver bei `pos` steht und es in Arbeitsstellung wäre */
  centerFor(tool: ToolEntry, pos: { x: number; z: number }): PathPoint {
    const truth = trueToolLengths(tool);
    // Bohrstange: Länge X gilt für die obere Schneidenkante, der Verschleiß macht die Bohrung kleiner
    const sign = cuttingSide(tool);
    return {
      z: pos.z - truth.Z + tool.noseRadius,
      r: (pos.x - truth.X + sign * diameterDrift(tool.wear)) / 2 + sign * tool.noseRadius,
    };
  }

  private posFromCenter(tool: ToolEntry, c: PathPoint): { x: number; z: number } {
    const truth = trueToolLengths(tool);
    const sign = cuttingSide(tool);
    return { z: c.z - tool.noseRadius + truth.Z, x: 2 * (c.r - sign * tool.noseRadius) + truth.X - sign * diameterDrift(tool.wear) };
  }

  /** So tief wurde beim Ankratzen in Z schon geschnitten (mm) */
  get scratchDepth(): number {
    return this.contact ? Math.max(0, this.contact.start - this.contact.z) : 0;
  }

  /** Anzeige der Steuerung im Werkstückkoordinatensystem (was sie GLAUBT) */
  displayPosition(): { X: number; Z: number } {
    if (this.run && this.mode === 'AUTO' && this.run.state !== 'bereit') {
      const p = this.run.wks;
      const rho = this.run.currentMove?.noseRadius ?? 0;
      return { X: 2 * (p.r - rho), Z: p.z - rho };
    }
    const tool = this.tool;
    if (!tool) return { X: this.pos.x, Z: this.pos.z - this.offsetZ };
    return { X: this.pos.x - tool.lengthX - tool.wearX, Z: this.pos.z - tool.lengthZ - tool.wearZ - this.offsetZ };
  }

  /** Verschiebung „programmiert → wirklich“ für ein Werkzeug */
  shiftOf(tool: ToolEntry): PathPoint {
    const error = lengthError(tool);
    return {
      z: error.Z + tool.wearZ + this.offsetZ,
      // ΔX hebt die Schneide immer an; der Verschleiß macht außen den Ø größer, innen die Bohrung kleiner
      r: (error.X + tool.wearX + cuttingSide(tool) * diameterDrift(tool.wear)) / 2,
    };
  }

  // ---------------------------------------------------------------- T, S, M

  private ready(): CommandResult {
    if (this.crash) return { ok: false, message: 'Erst den Crash abschließen.' };
    if (this.emergency) return { ok: false, message: 'Not-Aus ist gedrückt. Löse ihn mit Reset.' };
    if (this.upkeep.broken) return { ok: false, message: BROKEN_TEXT };
    if (this.probeRun) return { ok: false, message: 'Die Messfahrt läuft noch.' };
    if (this.run && this.run.state !== 'bereit' && this.run.state !== 'fertig' && this.run.state !== 'crash') {
      return { ok: false, message: 'Ein Programm läuft noch. Erst NC-Stopp und Reset drücken.' };
    }
    return { ok: true };
  }

  /** Bei offener Tür bewegt sich nichts: keine Achse, kein Revolver, kein Messtaster. */
  get doorLock(): CommandResult & { message: string } {
    if (this.door !== 'offen') return { ok: true, message: '' };
    return { ok: false, message: 'Die Tür ist offen. Schließ sie, dann bewegt sich die Maschine wieder.' };
  }

  // ---------------------------------------------------------------- Material

  /** Rauheit des Stangenmantels nach Lieferzustand; freies Übungsmaterial bleibt wie ein Rohling ohne Angabe */
  private shellSurface(): { shellRa?: number } {
    return this.supply ? { shellRa: BAR_FINISHES[finishOf(this.supply.finish)].ra } : {};
  }

  /** wirklicher Durchmesser des Materials */
  get blankDiameter(): number {
    return this.supply?.diameter ?? this.job?.program.header.XA ?? 0;
  }

  /** Anderes Material an der Maschine: Das alte (samt Stange) geht zurück. */
  setSupply(supply: MachineSupply | null): void {
    if (supply === this.supply) return;
    this.releaseMaterial();
    this.supply = supply;
    this.clampKey = '';
    this.halfParts.clear();
  }

  /** Stange und unbenutzte Stücke zurück zum Material legen, das Futter ist danach leer. */
  releaseMaterial(): void {
    this.unclamp();
    if (this.bar && this.supply) giveBack(this.supply, this.bar.length, this.bar.end);
    this.bar = null;
    this.fallen = null;
    this.run = null;
    this.lastClamp = null;
  }

  /** Material, das gerade an der Maschine steckt (zum Speichern) */
  materialInside(): { length: number; end: StockProfile | null } | null {
    const bar = this.currentBar();
    if (bar) return { length: bar.length, end: bar.end };
    const c = this.clamp;
    if (c?.kind === 'gesaegt' && !c.touched) return { length: (c.stock.materialFront() ?? 0) - (c.stock.materialBack() ?? 0), end: null };
    return null;
  }

  private currentBar(): Bar | null {
    const c = this.clamp;
    if (c?.kind === 'stange') {
      return { materialId: this.barMaterial, diameter: c.gripDiameter, length: c.behind + (c.stock.materialFront() ?? 0), end: c.stock };
    }
    return this.bar;
  }

  private barMaterial = '';

  /** Futter leeren: Die Stange rutscht in die Spindel zurück, unbenutzte Stücke ins Lager. */
  private unclamp(): void {
    const c = this.clamp;
    if (c?.kind === 'stange') this.bar = this.currentBar();
    else if (c?.kind === 'gesaegt' && this.supply && (!c.touched || c.remainder)) {
      const length = (c.stock.materialFront() ?? 0) - (c.stock.materialBack() ?? 0);
      giveBack(this.supply, length, c.touched ? c.stock : null);
    } else if (c?.kind === 'halbfertig' && !c.touched && this.ownHalf) {
      this.ownHalf.list.unshift(this.ownHalf.part);
    }
    this.ownHalf = null;
    this.clamp = null;
  }

  /** selbst gefertigtes halbes Teil, das gerade gespannt ist */
  private ownHalf: { list: HalfPartData[]; part: HalfPartData } | null = null;

  /** Stange für diese Ausspannlänge bereitstellen: die alte oder eine neue */
  private fetchBar(need: number): Bar | string {
    const materialId = this.job?.materialId ?? '';
    const diameter = this.blankDiameter;
    const old = this.currentBar();
    const fits = old && old.materialId === materialId && old.diameter === diameter;
    if (fits && old.length >= need) return old;
    if (!this.supply) return { materialId, diameter, length: 3000, end: null };
    const longest = longestPiece(this.supply);
    const best = Math.max(longest?.length ?? 0, fits ? old.length : 0);
    if (best < need) return best > 0 ? `Das längste Stück ist noch ${fmt(best, 1)} mm lang, hier braucht es ${fmt(need, 1)} mm. Kauf Material nach oder spann kürzer aus.` : 'Für diesen Auftrag liegt kein Material mehr an der Maschine. Buch im ERP neues an die Maschine.';
    if (old && this.clamp?.kind !== 'stange') giveBack(this.supply, old.length, old.end);
    else if (old) giveBack(this.supply, old.length, old.end);
    const piece = takeLongest(this.supply)!;
    return { materialId, diameter, length: piece.length, end: piece.end ? StockProfile.loadEnd(piece.end) : null };
  }

  get busy(): boolean {
    return this.loaderWait > 0 || (this.run !== null && (this.run.state === 'laeuft' || this.run.state === 'halt' || this.run.state === 'stopp'));
  }

  // ---------------------------------------------------------------- Späne und Schrott

  /** Gewicht eines Volumens (mm³) aus dem Werkstoff des Programms in kg */
  private kg(volume: number, materialId = this.job?.materialId ?? this.barMaterial): number {
    return (volume * (findMaterial(materialId)?.density ?? 7.85)) / 1e6;
  }

  /** Zerspantes Volumen (mm³) landet in der Wanne oder auf dem Förderer */
  private addChips(volume: number): void {
    const materialId = this.job?.materialId ?? this.barMaterial;
    const kg = this.kg(volume, materialId);
    if (!(kg > 0) || !materialId) return;
    if (this.machine.chipConveyor) this.onChips(materialId, kg);
    else this.chipPan[materialId] = (this.chipPan[materialId] ?? 0) + kg;
  }

  /** Späne in der Wanne (kg) */
  get chipKg(): number {
    return Object.values(this.chipPan).reduce((a, b) => a + b, 0);
  }

  /** Wanne voll: Es startet kein Programm mehr. */
  get chipsFull(): boolean {
    return !this.machine.chipConveyor && this.chipKg >= this.machine.chipPan;
  }

  /** Wanne leeren: was drin war, je Werkstoff */
  emptyChipPan(): Record<string, number> {
    const content = this.chipPan;
    this.chipPan = {};
    this.chips = 0;
    return content;
  }

  /** Stück Schrott aus einem Profil */
  private scrapStock(stock: StockProfile, materialId?: string): void {
    const id = materialId ?? this.job?.materialId ?? this.barMaterial;
    const kg = this.kg(stock.volume(), id);
    if (kg > 0 && id) this.onScrapMetal(id, kg);
  }

  // ---------------------------------------------------------------- Stangenlader, Teilefänger, Serie

  /** Warum die Serie gerade nicht geht (null = geht) */
  get seriesProblem(): string | null {
    if (!this.loader) return 'Für die Serie braucht die Maschine einen Stangenlader.';
    if (!this.catcher) return 'Für die Serie braucht die Maschine einen Teilefänger, sonst fallen die Teile in die Späne.';
    if (!this.job) return 'Öffne zuerst ein Programm.';
    if (!this.job.program.steps.some((st) => st.kind === 'stechen' && st.operation === 'abstechen')) return 'Ohne Abstich im Programm fällt kein Teil in den Teilefänger.';
    if (!this.released) return 'Erst einfahren: das erste Teil messen und verwenden. Dann ist das Programm freigegeben.';
    if (this.lastClamp?.kind !== 'stange') return 'Spann eine Stange: Der Lader schiebt nur Stangen nach.';
    const d = this.blankDiameter;
    if (d < this.loader.minDiameter || d > this.loader.maxDiameter) return `Der ${this.loader.name} nimmt Stangen von Ø ${this.loader.minDiameter} bis Ø ${this.loader.maxDiameter}.`;
    return null;
  }

  /** Serie ein- oder ausschalten; target = so viele Teile sollen es werden */
  toggleSeries(target: number): CommandResult {
    if (this.series.on) {
      this.series = { ...this.series, on: false };
      this.seriesNote = 'Serie aus: Das laufende Teil wird noch fertig.';
      this.onAction('serie-aus');
      return { ok: true, message: this.seriesNote };
    }
    const problem = this.seriesProblem;
    if (problem) return { ok: false, message: problem };
    if (!(target >= 1)) return { ok: false, message: 'Für diesen Auftrag fehlen keine Teile mehr.' };
    this.series = { on: true, target: Math.floor(target), made: 0 };
    this.seriesNote = null;
    this.onAction('serie-an');
    return { ok: true, message: `Serie an: ${Math.floor(target)} Teile. NC-Start, dann läuft sie allein, auch wenn du weggehst.` };
  }

  /** Magazin des Laders auffüllen */
  fillMagazine(): void {
    if (this.loader) this.magazine = this.loader.magazine;
  }

  /** Teilefänger leeren (die Teile zählen schon beim Auftrag) */
  emptyCatcher(): number {
    const n = this.caughtCount;
    this.caughtCount = 0;
    this.caught = [];
    return n;
  }

  /** Der Lader schiebt die Stange auf die alte Ausspannlänge nach, wenn nötig mit einer neuen Stange. */
  private loaderFeed(): CommandResult {
    const loader = this.loader;
    const job = this.job;
    const last = this.lastClamp;
    if (!loader || !job) return { ok: false, message: 'An der Maschine ist kein Stangenlader.' };
    if (!last || last.kind !== 'stange') return { ok: false, message: 'Der Stangenlader schiebt nur Stangen nach.' };
    const diameter = this.blankDiameter;
    const protrusion = last.protrusion;
    const need = protrusion + MIN_GRIP;
    const old = this.currentBar();
    let bar: Bar | null = old && old.materialId === job.materialId && old.length >= need ? old : null;
    let wait = loader.feedSeconds;
    if (!bar) {
      if (this.magazine <= 0) return { ok: false, message: 'Das Magazin des Stangenladers ist leer. Füll es in der Werkstatt an der Maschine nach.' };
      if (this.supply) {
        const fitting = this.supply.pieces.filter((p) => p.length >= need && p.length <= loader.barLength).sort((a, b) => b.length - a.length)[0];
        if (!fitting) {
          const long = this.supply.pieces.some((p) => p.length > loader.barLength);
          return { ok: false, message: long ? `Die Stangen sind länger als ${fmt(loader.barLength, 0)} mm. Säg sie an der Bandsäge ab und buch sie an die Maschine.` : 'Für diesen Auftrag liegt keine Stange mehr an der Maschine. Buch im ERP neues Material an die Maschine.' };
        }
        const piece = takePiece(this.supply, fitting)!;
        bar = { materialId: job.materialId, diameter, length: piece.length, end: piece.end ? StockProfile.loadEnd(piece.end) : null };
      } else {
        bar = { materialId: job.materialId, diameter, length: Math.min(3000, loader.barLength), end: null };
      }
      // der Rest der alten Stange fällt in die Schrottkiste
      if (old && old.length > 0) this.onScrapMetal(old.materialId, this.kg(Math.PI * (old.diameter / 2) ** 2 * old.length, old.materialId));
      this.magazine--;
      wait += loader.changeSeconds;
    }
    const h = job.program.header;
    this.barMaterial = bar.materialId;
    this.bar = null;
    this.clamp = clampBlank(h, 'stange', this.lastClampId, protrusion, { diameter, length: bar.length, end: bar.end, ...this.shellSurface() });
    this.lastClamp = { kind: 'stange', protrusion, back: this.clamp.stock.faceBack() ?? 0, required: this.requiredProtrusion };
    this.clampFront = this.clamp.stock.faceFront() ?? protrusion;
    this.contact = null;
    this.run = null;
    this.loaderWait = wait;
    this.onAction('nachgeschoben');
    return { ok: true, message: '' };
  }

  /** Abgestochenes Teil in den Teilefänger: Es zählt gleich beim Auftrag. */
  private catchPart(): void {
    const fallen = this.fallen;
    const part = this.job?.part;
    this.fallen = null;
    if (!fallen || !part) return;
    const inspection = createInspection(this.parts.length + this.bench.length + 1, part, 1, fallen.stock);
    inspection.decision = 'verwendet';
    inspection.finished = true;
    judgeFinished(inspection, part);
    this.parts.push(inspection);
    if (this.parts.length > 80) this.parts.splice(0, this.parts.length - 80);
    this.caught.push(inspection);
    if (this.caught.length > 5) this.caught.shift();
    this.caughtCount++;
    this.series.made++;
    this.onAction('gefangen');
    this.onPart(inspection, true);
  }

  /** Nach jedem Teil der Serie: fangen, nachschieben, weiter oder anhalten */
  private seriesStep(): void {
    const stop = (text: string) => {
      this.series = { ...this.series, on: false };
      this.seriesNote = text;
      this.say(text, 'warnung');
    };
    if (!this.fallen) return stop('Serie angehalten: Das Teil wurde nicht abgestochen.');
    if (!this.catcher) return stop('Serie angehalten: Ohne Teilefänger ist das Teil in die Späne gefallen.');
    this.catchPart();
    if (this.series.made >= this.series.target) {
      this.series = { ...this.series, on: false };
      this.seriesNote = `Serie fertig: ${this.series.made} Teile im Teilefänger.`;
      this.say(this.seriesNote, 'gut');
      return;
    }
    if (this.upkeep.broken) return stop('Serie angehalten: Störung.');
    if (this.chipsFull) return stop(`Serie angehalten: Die Spänewanne ist voll (${fmt(this.machine.chipPan, 0)} kg). Leer sie am Spänecontainer.`);
    const broken = this.job ? machiningSteps(this.job.program).find(({ step }) => findTool(this.toolTable, step.tool)?.broken)?.step : undefined;
    if (broken) return stop(`Serie angehalten: Die Schneide von ${broken.tool} ist gebrochen.`);
    const fed = this.loaderFeed();
    if (!fed.ok) stop(`Serie angehalten: ${fed.message}`);
  }

  /** Wartezeit des Laders abarbeiten; danach startet das nächste Teil. Gibt die übrige Zeit (s) zurück. */
  private advanceLoader(dt: number, tellTime: boolean): number {
    if (this.loaderWait <= 0) return dt;
    const used = Math.min(dt, this.loaderWait);
    this.loaderWait -= used;
    if (tellTime) this.onTime(used / 60);
    if (this.loaderWait > 1e-9) return 0;
    this.loaderWait = 0;
    const rest = dt - used;
    const job = this.job;
    const material = this.material;
    if (!this.series.on || !job || !material || !this.clamp || this.crash || this.emergency || this.upkeep.broken) return rest;
    if (!tellTime) {
      const copied = this.replicate(rest);
      if (copied !== null) return rest - copied;
    }
    this.beginRun(job, material);
    return rest;
  }

  /** Kennung des gespannten Rohteils samt Programm: Gleiche Kennung gibt das gleiche Teil. */
  private seriesKey(): string | null {
    if (!this.clamp || !this.job) return null;
    return JSON.stringify([this.clamp.stock.saveRaw(), this.clamp.protrusion, this.job.program]);
  }

  /** Gleiches Serienteil wie zuletzt ohne neue Rechnung; gibt die Laufzeit (s) zurück oder null */
  private replicate(rest: number): number | null {
    const t = this.template;
    const clamp = this.clamp;
    if (!t || !clamp || t.uses >= TEMPLATE_USES || rest < t.seconds || this.seriesKey() !== t.key) return null;
    t.uses++;
    clamp.stock = t.after.clone();
    clamp.touched = true;
    clamp.remainder = true;
    clamp.finished = true;
    this.fallen = { stock: t.part.clone(), z: t.z };
    this.addChips(t.volume);
    this.ledger.push({ label: 'Programm gelaufen', minutes: t.minutes, euros: 0 });
    for (const [id, added] of t.wear) {
      const tool = findTool(this.toolTable, id);
      if (!tool) continue;
      const result = updateTool(this.toolTable, { ...tool, wear: tool.wear + added.wear, cuttingMinutes: tool.cuttingMinutes + added.minutes });
      if (result.ok) this.toolTable = result.table;
    }
    this.saveTables();
    this.run = null;
    if (consume(this.upkeep, t.minutes, this.random)) {
      this.series = { ...this.series, on: false };
      this.seriesNote = `Störung! Die Maschine ist stehen geblieben. ${BROKEN_TEXT}`;
      this.say(this.seriesNote, 'warnung');
      return t.seconds;
    }
    this.seriesStep();
    return t.seconds;
  }

  /** Programmlauf am gespannten Rohteil beginnen */
  private beginRun(job: MachineJob, material: MaterialData): void {
    const clamp = this.clamp!;
    this.runKey = this.series.on ? this.seriesKey() : null;
    clamp.finished = false;
    const tool = this.tool;
    const tools = toolCatalog(this.toolTable) as ReadonlyMap<string, ToolEntry>;
    this.runSnapshot = { stock: clamp.stock.clone(), touched: clamp.touched, pos: { ...this.pos }, toolId: this.toolId };
    this.run = new ProgramRun({
      program: job.program,
      tools,
      machine: this.machine,
      material,
      stock: clamp.stock,
      jaws: clamp.jaws,
      overhang: clamp.protrusion / Math.max(1, clamp.gripDiameter),
      coolant: { wear: coolantWear(this.upkeep.coolant), roughness: coolantRoughness(this.upkeep.coolant) },
      shiftOf: (t) => this.shiftOf(t),
      inRevolver: (id) => this.toolTable.slots.includes(id),
      start: tool ? { toolId: tool.id, phys: this.centerFor(tool, this.pos) } : null,
    });
    this.run.start();
    this.ruler = { X: null, Z: null };
    clamp.touched = true;
    this.contact = null;
  }

  /**
   * Werkzeug einwechseln und Spindel starten (Softkey T, S, M). rpm = null (S leer) wechselt
   * nur das Werkzeug. Ausgeschaltet wird die Spindel mit Reset.
   */
  applyTsm(toolId: string | null, rpm: number | null, dir: SpindleDirection): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (toolId && !this.toolTable.slots.includes(toolId)) return { ok: false, message: `${toolId} ist nicht im Revolver.` };
    if (rpm !== null && !(Number.isFinite(rpm) && rpm > 0)) {
      return { ok: false, message: 'S muss größer als 0 sein. Leer lassen wechselt nur das Werkzeug, Reset schaltet die Spindel aus.' };
    }
    if (rpm !== null && rpm > this.machine.maxRpm) return { ok: false, message: `Die Maschine schafft höchstens ${this.machine.maxRpm} 1/min.` };
    if (rpm !== null && this.door === 'offen') return { ok: false, message: 'Die Tür ist offen. Die Spindel startet nur bei geschlossener Tür.' };
    if (toolId && toolId !== this.toolId) {
      const lock = this.doorLock;
      if (!lock.ok) return lock;
      const clear = this.turretClear(toolId);
      if (!clear.ok) return clear;
      this.toolId = toolId;
      this.resetProbe();
      this.contact = null;
      this.keepInside();
    }
    if (rpm !== null) this.spindle = { on: true, rpm, dir };
    this.onAction('tsm');
    const parts = [this.toolId ? `T ${this.toolId}` : 'kein Werkzeug', this.spindle.on ? `S ${this.spindle.rpm} ${this.spindle.dir}` : 'Spindel steht'];
    return { ok: true, message: parts.join(' · ') };
  }

  /** Der Revolver darf nur drehen, wenn die Schneide weit genug weg ist. */
  private turretClear(nextId: string): CommandResult {
    const next = findTool(this.toolTable, nextId);
    const points = [this.noseCenter(), next ? this.centerFor(next, this.pos) : null];
    const front = this.clamp?.stock.materialFront() ?? 0;
    const maxR = this.clamp?.stock.maxRadius() ?? 0;
    for (const c of points) {
      if (!c) continue;
      if (this.clamp && c.z < front + TURRET_CLEARANCE && c.r < maxR + TURRET_CLEARANCE) {
        return { ok: false, message: 'Zu nah am Werkstück: Fahre erst nach +X oder +Z weg, sonst rammt der Revolver das Teil.' };
      }
      if (this.probeOut && c.z < PROBE.zMax + BUTTON.height + PROBE_CLEARANCE && c.r < PROBE.rMax + BUTTON.height + PROBE_CLEARANCE) {
        return { ok: false, message: 'Zu nah am Messtaster: Fahre erst nach +X oder +Z weg, dann schwenkt der Revolver.' };
      }
    }
    return { ok: true };
  }

  /** Revolver im JOG schwenken: nächstes (+1) oder voriges (−1) Werkzeug der Reihe nach. */
  swivelTurret(dir: 1 | -1): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    const lock = this.doorLock;
    if (!lock.ok) return lock;
    if (this.mode !== 'JOG') return { ok: false, message: 'Der Revolver schwenkt von Hand nur in JOG.' };
    if (this.spindle.on) return { ok: false, message: 'Die Spindel dreht noch. Drück erst Reset.' };
    const slots = this.toolTable.slots;
    const now = this.toolId ? slots.indexOf(this.toolId) : dir > 0 ? -1 : 0;
    for (let i = 1; i <= slots.length; i++) {
      const index = (now + dir * i + slots.length * 2) % slots.length;
      const id = slots[index];
      if (!id) continue;
      if (id === this.toolId) break;
      const clear = this.turretClear(id);
      if (!clear.ok) return clear;
      this.toolId = id;
      this.onAction('revolver');
      this.resetProbe();
      this.contact = null;
      this.keepInside();
      this.lastFree = { ...this.pos };
      return { ok: true, message: `Platz ${index + 1}: ${id} in Arbeitsstellung.` };
    }
    return { ok: false, message: 'Im Revolver steckt kein anderes Werkzeug.' };
  }

  private keepInside(): void {
    this.pos.x = Math.min(LIMITS.xMax, Math.max(LIMITS.xMin, this.pos.x));
    this.pos.z = Math.min(LIMITS.zMax, Math.max(LIMITS.zMin, this.pos.z));
  }

  stopSpindle(): void {
    this.spindle = { ...this.spindle, on: false, rpm: 0 };
  }

  // ---------------------------------------------------------------- Achsen fahren

  /** Alle Vorgänge um dt Sekunden weiterrechnen. */
  update(dt: number): void {
    this.cutAge += dt;
    if (this.cutAge > 0.15) this.cut = null;
    if (this.crash || this.emergency) return;
    if (this.probeRun) {
      this.updateProbe(dt);
      return;
    }
    if (this.mode === 'AUTO') {
      const rest = this.advanceLoader(dt * this.tempo, true) / this.tempo;
      if (rest > 0) this.updateRun(rest);
      return;
    }
    const key = this.jogKey;
    if (!key || this.override <= 0 || this.door === 'offen') return;
    const speed = ((key.rapid ? this.machine.rapidRate : JOG_FEED) / 60) * this.override;
    const way = speed * dt * key.dir;
    this.moveAxis(key.axis, key.axis === 'X' ? way * 2 : way, key.rapid, speed * 60);
  }

  /** Handrad: `clicks` Rasten in Schritten von `step` mm (X als Durchmesser). */
  handwheel(axis: Axis, clicks: number, step: number): void {
    if (this.mode !== 'JOG' || !this.ready().ok || this.door === 'offen' || this.probeRun) return;
    this.onAction('handrad');
    for (let i = 0; i < Math.min(40, Math.abs(clicks)); i++) {
      if (this.crash) return;
      this.moveAxis(axis, Math.sign(clicks) * step, false, null);
    }
  }

  /**
   * Eine Achse verfahren. delta in mm (X als Durchmesser). feed = Vorschub in mm/min
   * bei Tastenbedienung, null beim Handrad.
   */
  private moveAxis(axis: Axis, delta: number, rapid: boolean, feed: number | null): void {
    if (!this.ready().ok) return;
    const total = Math.abs(delta);
    const piece = 0.2;
    const count = Math.max(1, Math.ceil(total / piece));
    for (let i = 0; i < count; i++) {
      if (!this.moveStep(axis, delta / count, rapid, feed, total)) return;
    }
  }

  private moveStep(axis: Axis, delta: number, rapid: boolean, feed: number | null, total: number): boolean {
    const next = { ...this.pos };
    if (axis === 'X') next.x += delta;
    else next.z += delta;
    const min = axis === 'X' ? LIMITS.xMin : LIMITS.zMin;
    const max = axis === 'X' ? LIMITS.xMax : LIMITS.zMax;
    const value = axis === 'X' ? next.x : next.z;
    if ((value < min && delta < 0) || (value > max && delta > 0)) return false;

    const tool = this.tool;
    if (tool) {
      const shape = this.shapeOf(tool);
      const a = this.centerFor(tool, this.pos);
      const b = this.centerFor(tool, next);
      if (this.probeOut && !this.checkProbe(tool, shape, a, b, rapid)) return false;
      if (this.clamp) {
        const { stock, jaws } = this.clamp;
        if (mayTouch(a, b, shape, 0, jaws.maxRadius())) {
          const hit = jaws.sweep(a, b, shape, false);
          if (collides(hit, CRASH_DEPTH)) {
            this.jogCrash('futter', b, rapid, feed);
            return false;
          }
        }
        if (mayTouch(a, b, shape, stock.materialFront() ?? -1e9, stock.maxRadius())) {
          const test = stock.sweep(a, b, shape, false);
          if (collides(test, CRASH_DEPTH)) {
            const kind = test.blockContact > CRASH_DEPTH ? 'halter' : this.jogContactProblem(test.bodyContact > CRASH_DEPTH, rapid, feed, total);
            if (kind) {
              this.jogCrash(kind, b, rapid, feed);
              return false;
            }
            const hit = stock.sweep(a, b, shape, true);
            this.clamp.touched = true;
            if (!this.contact) {
              this.events.push({ type: 'kontakt' });
              this.onAction(`kontakt-${axis}`);
            }
            this.contact = { axis, z: next.z, start: this.contact?.start ?? this.pos.z };
            this.showJogCut(tool, b, Math.abs(axis === 'X' ? delta / 2 : delta), hit.removedArea);
            this.addChips(hit.removedArea * Math.PI * Math.max(1, 2 * b.r));
            this.pos = next;
            return true;
          }
        }
      }
    }
    // Wegfahren in der angekratzten Achse hebt den Kontakt auf
    if (this.contact && axis === this.contact.axis) this.contact = null;
    this.pos = next;
    this.lastFree = { ...next };
    return true;
  }

  private jogContactProblem(body: boolean, rapid: boolean, feed: number | null, total: number): CrashKind | null {
    if (rapid) return 'eilgang';
    if (!this.spindle.on) return 'stillstand';
    if (this.spindle.dir === 'M4') return 'drehrichtung';
    if (body) return 'tiefe';
    if (feed !== null && feed / this.spindle.rpm > JOG_MAX_FEED) return 'vorschub';
    if (feed === null && total >= 0.5) return 'vorschub';
    return null;
  }

  private showJogCut(tool: ToolEntry, point: PathPoint, way: number, removedArea: number): void {
    const material = this.material;
    if (!material || removedArea <= 0) return;
    const d = Math.max(0.5, 2 * (point.r - tool.noseRadius));
    const vc = cuttingSpeed(this.spindle.rpm, d);
    const ap = Math.min(tool.maxDepth, removedArea / Math.max(0.001, way));
    const { load, reason, detail } = cutLoad(tool, material, this.machine, { ap, feed: tool.feedRange[0], vc, power: 0 });
    this.cut = { toolId: tool.id, point, ap, vc, rpm: this.spindle.rpm, power: 0, load, reason, detail };
    this.cutAge = 0;
  }

  // ---------------------------------------------------------------- Werkzeug vermessen (Messtaster)

  startToolMeasure(): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    const lock = this.doorLock;
    if (!lock.ok) return lock;
    if (!this.tool) return { ok: false, message: 'Wähle zuerst mit T, S, M ein Werkzeug.' };
    if (this.spindle.on) return { ok: false, message: 'Die Spindel dreht noch. Drück Reset, dann klappt der Taster aus.' };
    const c = this.noseCenter()!;
    if (c.z < PROBE.zMax + BUTTON.height + 4 && c.r < PROBE.rMax + BUTTON.height + 4) {
      return { ok: false, message: 'Das Werkzeug steht dem Taster im Weg. Fahre nach +X und +Z weg.' };
    }
    this.probeOut = true;
    this.resetProbe();
    this.onAction('taster-aus');
    return { ok: true, message: 'Messtaster ist ausgeklappt. Stell die Schneide vor einen Knopf, wähl die Achse und drück NC-Start.' };
  }

  endToolMeasure(): void {
    this.probeOut = false;
    this.probeRun = null;
    this.probeAxis = null;
  }

  private resetProbe(): void {
    this.probeTouched = { X: false, Z: false };
    this.probeAxis = null;
    this.probeRun = null;
    this.probeWarned = false;
  }

  /** Achse zum Vermessen wählen (Softkeys am ausgeklappten Taster) */
  selectProbeAxis(axis: ProbeAxis): CommandResult {
    if (!this.probeOut || !this.tool) return { ok: false, message: 'Klapp zuerst mit „Werkzeug vermessen“ den Messtaster aus.' };
    if (axis === 'X' && isDrillKind(this.tool.kind)) {
      return { ok: false, message: 'Bohrwerkzeuge sitzen in der Drehmitte: Länge X ist immer 0. Vermiss nur Z am Knopf rechts.' };
    }
    this.probeAxis = axis;
    this.onAction(`achse-${axis}`);
    return { ok: true };
  }

  /** Achse, die als Nächstes dran ist: die gewählte, sonst die noch fehlende */
  get nextProbeAxis(): ProbeAxis | null {
    if (!this.probeOut) return null;
    const zOnly = this.tool ? isDrillKind(this.tool.kind) : false;
    return this.probeAxis ?? (!this.probeTouched.X && !zOnly ? 'X' : !this.probeTouched.Z ? 'Z' : null);
  }

  /** Sind am Taster alle Längen gemessen, die das aktuelle Werkzeug braucht? */
  get probeDone(): boolean {
    return !!this.tool && this.probeAxesFor(this.tool).every((a) => this.probeTouched[a]);
  }

  /** Achsen, die dieses Werkzeug zum Vermessen braucht: Bohrwerkzeuge nur Z */
  probeAxesFor(tool: ToolEntry): readonly ProbeAxis[] {
    return isDrillKind(tool.kind) ? ['Z'] : ['X', 'Z'];
  }

  /** Knopf, der berührt werden muss */
  get probeButton(): ProbeButton | null {
    const axis = this.nextProbeAxis;
    return axis && this.tool ? buttonFor(this.tool, axis) : null;
  }

  /** Steht die Schneide richtig vor dem Knopf? */
  probeCheck(axis: ProbeAxis | null = this.nextProbeAxis): ProbePosition | null {
    const tool = this.tool;
    if (!this.probeOut || !tool || !axis) return null;
    return probePosition(buttonFor(tool, axis), this.centerFor(tool, this.pos), probeRadius(tool), leftReach(tool, this.shapeOf(tool)));
  }

  /** NC-Start am Messtaster: Die Maschine fährt die Schneide selbst gegen den Knopf. */
  startProbing(): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    const lock = this.doorLock;
    if (!lock.ok) return lock;
    const tool = this.tool;
    if (!this.probeOut || !tool) return { ok: false, message: 'Klapp zuerst mit „Werkzeug vermessen“ den Messtaster aus.' };
    if (!this.probeAxis) return { ok: false, message: 'Wähl zuerst rechts die Achse, X oder Z.' };
    if (this.override <= 0) return { ok: false, message: 'Der Vorschubregler steht auf 0 %, so bewegt sich nichts.' };
    const check = this.probeCheck()!;
    if (!check.ready) return { ok: false, message: `So trifft die Schneide den Knopf nicht. ${check.text}` };
    this.jogKey = null;
    this.probeRun = { axis: this.probeAxis, dir: buttonFor(tool, this.probeAxis) === 'unten' ? 1 : -1, rest: check.gap, phase: 'hin' };
    this.onAction('messfahrt');
    return { ok: true };
  }

  private updateProbe(dt: number): void {
    const run = this.probeRun;
    if (!run || this.override <= 0 || this.door === 'offen') return;
    const way = Math.min(run.rest, (PROBE_FEED / 60) * this.override * dt);
    run.rest -= way;
    const sign = run.phase === 'hin' ? run.dir : -run.dir;
    if (run.axis === 'X') this.pos.x += 2 * sign * way;
    else this.pos.z += sign * way;
    if (run.rest > 1e-9) return;
    if (run.phase === 'hin') {
      this.touchProbe(run.axis);
      run.phase = 'zurueck';
      run.rest = PROBE_RETRACT;
      return;
    }
    this.probeRun = null;
    this.probeAxis = null;
    this.lastFree = { ...this.pos };
  }

  /** true = Bewegung frei; false = der Taster steht im Weg */
  private checkProbe(tool: ToolEntry, shape: ToolShape, a: PathPoint, b: PathPoint, rapid: boolean): boolean {
    const rho = probeRadius(tool);
    const left = leftReach(tool, shape);
    const reach = probeReach(tool, shape);
    if (!hitsProbe(b, rho, left, reach) || hitsProbe(a, rho, left, reach)) return true;
    this.jogKey = null;
    if (rapid) {
      const euros = PROBE_DAMAGE.euros * this.damageRules.cost;
      this.book(PROBE_DAMAGE.label, PROBE_DAMAGE.minutes, euros);
      this.endToolMeasure();
      this.say(`Im Eilgang in den Messtaster gefahren: ${fmt(euros)} € Schaden. Schalt den Eilgang aus, bevor du in seine Nähe kommst.`, 'warnung');
      return false;
    }
    this.onAction('taster-hand');
    if (!this.probeWarned) this.say('Halt, da ist der Messtaster. Von Hand wird er nicht berührt: Stell die Schneide vor den Knopf, wähl die Achse und drück NC-Start.', 'warnung');
    this.probeWarned = true;
    return false;
  }

  private touchProbe(axis: ProbeAxis): void {
    const tool = this.tool;
    if (!tool) return;
    const truth = trueToolLengths(tool);
    this.probeTouched[axis] = true;
    const both = this.probeAxesFor(tool).every((a) => this.probeTouched[a]);
    const changed: ToolEntry = {
      ...tool,
      ...(axis === 'X' ? { lengthX: truth.X } : { lengthZ: truth.Z }),
      ...(both ? { measured: true } : {}),
    };
    const result = updateTool(this.toolTable, changed);
    if (!result.ok) {
      this.say(result.message, 'warnung');
      return;
    }
    const old = axis === 'X' ? tool.lengthX : tool.lengthZ;
    const now = axis === 'X' ? truth.X : truth.Z;
    this.toolTable = result.table;
    this.saveTables();
    this.events.push({ type: 'taster', axis });
    if (both) this.book(`${tool.id} vermessen`, ACTION_MINUTES.werkzeugMessen);
    this.say(
      `Länge ${axis} von ${tool.id}: ${fmt(now, 3)} mm (vorher ${fmt(old, 3)}).` + (both ? (isDrillKind(tool.kind) ? ' Bohrer brauchen nur Z: Werkzeug ist vermessen.' : ' Werkzeug ist vermessen.') : ` Jetzt fehlt noch ${axis === 'X' ? 'Z am Knopf rechts' : 'X am Knopf oben'}.`),
      both ? 'gut' : 'info',
    );
  }

  // ---------------------------------------------------------------- Werkstück: Nullpunkt, Tür, Spannen

  get autoZeroPossible(): boolean {
    return this.clamp?.kind === 'stange';
  }

  /** Die Maschine rechnet den Nullpunkt aus der Backenvorderkante und dem Bearbeitungsmaß ZB. */
  setZeroAuto(): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (!this.job || !this.clamp) return { ok: false, message: 'Es ist kein Werkstück gespannt.' };
    if (!this.autoZeroPossible) {
      return { ok: false, message: 'Auto geht nur beim Rohteil von der Stange. Hier weiß die Maschine nicht, wie viel Aufmaß das Teil hat: Z von Hand ankratzen.' };
    }
    const zb = this.job.program.header.ZB;
    this.storeZero(-zb, 'auto');
    this.book('Nullpunkt automatisch', ACTION_MINUTES.nullpunktAuto);
    return { ok: true, message: `Nullpunkt gesetzt: Z0 liegt um das Bearbeitungsmaß ${fmt(Math.abs(zb))} mm vor den Backen.` };
  }

  /**
   * Von Hand: value = Z-Wert, an dem die Schneide gerade steht. Angekratzt ist das das Aufmaß, das noch
   * übersteht; ohne Ankratzen der mit dem Lineal gemessene Abstand zur Planfläche plus Aufmaß.
   */
  setZeroManual(value: number): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    const tool = this.tool;
    if (!this.job || !this.clamp) return { ok: false, message: 'Es ist kein Werkstück gespannt.' };
    if (!tool) return { ok: false, message: 'Wähle zuerst mit T, S, M ein Werkzeug.' };
    if (!Number.isFinite(value)) return { ok: false, message: 'Trage den Z-Wert als Zahl ein, z. B. 0,5.' };
    const scratched = this.contact !== null && Math.abs(this.contact.z - this.pos.z) < 1e-6;
    this.storeZero(this.pos.z - tool.lengthZ - tool.wearZ - value, 'manuell');
    this.book(scratched ? 'Nullpunkt angekratzt' : 'Nullpunkt eingegeben', ACTION_MINUTES.nullpunktManuell);
    const note = tool.measured ? '' : ` Achtung: ${tool.id} ist nicht vermessen, der Nullpunkt stimmt nur für dieses Werkzeug.`;
    // Ohne Ankratzen ist der Wert nur so genau wie das Lineal (0,5 mm): Planen holt das wieder ein
    const coarse = scratched ? '' : ' Ohne Ankratzen ist er nur so genau wie dein Messwert; beim Lineal sind das 0,5 mm. Plane mit etwas Aufmaß, dann stimmt die Länge.';
    return { ok: true, message: `Nullpunkt gesetzt: Hier ist Z = ${fmt(value)}.${coarse}${note}` };
  }

  private storeZero(z: number, source: 'auto' | 'manuell'): void {
    if (!this.job || !this.clamp) return;
    const name = this.job.program.header.workOffset;
    this.workOffsets = { ...this.workOffsets, [name]: { ...this.workOffsets[name], Z: Math.round(z * 1000) / 1000 } };
    this.zeros.set(this.job.id, { workOffset: name, source, clampId: this.clamp.id, front: this.clampFront, ZB: this.job.program.header.ZB });
    this.offsetOwner.set(name, { jobId: this.job.id, name: this.job.program.name });
    this.onAction(`nullpunkt-${source}`);
    this.startConfirmed = '';
    this.saveTables();
  }

  /** Nullpunkt des aktuellen Programms oder null, wenn er noch nie gesetzt wurde */
  get zero(): ZeroRecord | null {
    const record = this.job ? this.zeros.get(this.job.id) : undefined;
    return record && record.workOffset === this.job!.program.header.workOffset ? record : null;
  }

  get zeroState(): ZeroState {
    const zero = this.zero;
    if (!zero) return 'fehlt';
    const owner = this.offsetOwner.get(zero.workOffset);
    return owner && owner.jobId !== this.job!.id ? 'fremd' : 'ok';
  }

  /** Programm, das die Nullpunktverschiebung zuletzt gesetzt hat */
  get zeroOwner(): string {
    return this.job ? (this.offsetOwner.get(this.job.program.header.workOffset)?.name ?? '') : '';
  }

  /** Der Nullpunkt ist gesetzt, könnte aber nicht mehr zur Spannung passen: nur ein Hinweis. */
  get zeroHint(): string | null {
    const zero = this.zero;
    const clamp = this.clamp;
    if (!zero || !clamp || clamp.remainder || clamp.touched || this.zeroState !== 'ok') return null;
    const name = zero.workOffset;
    if (zero.source === 'auto' && clamp.kind === 'stange') {
      const ZB = this.job!.program.header.ZB;
      return ZB === zero.ZB ? null : `${name} wurde mit ZB ${fmt(Math.abs(zero.ZB))} gesetzt, im Programm steht jetzt ${fmt(Math.abs(ZB))}`;
    }
    const delta = this.clampFront - zero.front;
    if (zero.clampId !== clamp.id) return `Neu gespannt seit ${name}: Das Teil steht ${fmt(this.clampFront, 1)} mm heraus, beim Setzen waren es ${fmt(zero.front, 1)} mm`;
    if (Math.abs(delta) > 0.5) return `Dieses Teil steht ${fmt(Math.abs(delta), 1)} mm ${delta > 0 ? 'weiter heraus' : 'weiter drin'} als beim Setzen von ${name}`;
    return null;
  }

  /** Nullpunkte zum Speichern. Nach dem Laden ist neu gespannt, die Aufspannung zählt dann nicht mehr. */
  saveZeros(): SavedZeros {
    return {
      zeros: [...this.zeros].map(([jobId, z]) => ({ jobId, ...z, clampId: -1 })),
      owners: [...this.offsetOwner].map(([workOffset, o]) => ({ workOffset, ...o })),
    };
  }

  loadZeros(saved: SavedZeros): void {
    for (const { jobId, ...zero } of saved.zeros) this.zeros.set(jobId, zero);
    for (const { workOffset, ...owner } of saved.owners) this.offsetOwner.set(workOffset, owner);
  }

  // ---------------------------------------------------------------- Spielstand

  /** Ganzer Zustand der Maschine. Ein laufendes Programm wird so gesichert, wie es vor NC-Start war. */
  saveState(): SavedMachine {
    const half = (h: HalfPartData): SavedHalf => ({ stock: h.stock.saveRaw(), allowance: h.allowance, turned: h.turned, setups: h.setups, ...(h.measured ? { measured: { ...h.measured } } : {}) });
    const snap = this.runSnapshot;
    const before = this.busy ? snap : null;
    const c = this.clamp;
    return {
      jobId: this.job?.id ?? '',
      clampKey: this.clampKey,
      toolId: before ? before.toolId : this.toolId,
      pos: { ...(before ? before.pos : this.pos) },
      door: this.door,
      emergency: this.emergency,
      override: this.override,
      single: this.single,
      proven: [...this.proven],
      timeTravels: this.timeTravels,
      chips: Math.round(this.chips * 100) / 100,
      chipPan: { ...this.chipPan },
      series: { ...this.series },
      magazine: this.magazine,
      caughtCount: this.caughtCount,
      caught: this.caught.map(saveInspection),
      loaderWait: this.loaderWait,
      clamp: c && {
        kind: c.kind,
        id: c.id,
        gripDiameter: c.gripDiameter,
        protrusion: c.protrusion,
        knownAllowance: c.knownAllowance,
        behind: c.behind,
        stock: (before ? before.stock : c.stock).saveRaw(),
        touched: before ? before.touched : c.touched,
        finished: before ? false : c.finished,
        remainder: before ? false : c.remainder,
      },
      ownHalf: this.ownHalf ? half(this.ownHalf.part) : null,
      bar: this.bar ? { materialId: this.bar.materialId, diameter: this.bar.diameter, length: this.bar.length, end: this.bar.end?.saveRaw() ?? null } : null,
      barMaterial: this.barMaterial,
      lastClamp: this.lastClamp ? { ...this.lastClamp } : null,
      lastClampId: this.lastClampId,
      nextClampId: this.nextClampId,
      clampFront: this.clampFront,
      fallen: !before && this.fallen ? { stock: this.fallen.stock.saveRaw(), z: this.fallen.z } : null,
      bench: null,
      benchJob: '',
      benchSide: this.benchSide,
      partComplete: this.partComplete,
      benchList: this.bench.map((b) => ({ inspection: saveInspection(b.inspection), job: b.job, complete: b.complete, turned: b.turned ?? b.inspection.side >= 2, ...(b.sample ? { sample: true } : {}) })),
      benchIndex: this.benchIndex,
      parts: this.parts.slice(-60).map(saveInspection),
      halves: [...this.halfParts].filter(([, list]) => list.length > 0).map(([partId, list]) => ({ partId, list: list.map(half) })),
      crash: this.crash ? structuredClone(this.crash) : null,
      snapshot: this.crash && snap ? { stock: snap.stock.saveRaw(), touched: snap.touched, pos: { ...snap.pos }, toolId: snap.toolId } : null,
      zeros: {
        zeros: [...this.zeros].map(([jobId, z]) => ({ jobId, ...z })),
        owners: [...this.offsetOwner].map(([workOffset, o]) => ({ workOffset, ...o })),
      },
    };
  }

  /** Gespeicherten Zustand wiederherstellen; `supply` ist das Material des Auftrags an der Maschine. */
  restoreState(saved: SavedMachine, supply: MachineSupply | null, job: MachineJob | null): void {
    const halfOf = (h: SavedHalf) => {
      const stock = StockProfile.loadRaw(h.stock);
      return stock ? [{ stock, allowance: h.allowance, turned: h.turned ?? true, setups: h.setups ?? 1, ...(h.measured ? { measured: { ...h.measured } } : {}) }] : [];
    };
    this.supply = supply;
    this.clampKey = saved.clampKey;
    this.toolId = saved.toolId && this.toolTable.slots.includes(saved.toolId) ? saved.toolId : (this.toolTable.slots.find((id) => id !== null) ?? null);
    this.pos = { ...saved.pos };
    this.lastFree = { ...saved.pos };
    this.door = saved.door;
    this.emergency = saved.emergency;
    this.override = saved.override;
    this.single = saved.single;
    this.proven.clear();
    for (const [id, text] of saved.proven) this.proven.set(id, text);
    this.timeTravels = saved.timeTravels;
    this.chips = saved.chips;
    this.chipPan = { ...(saved.chipPan ?? {}) };
    this.series = saved.series ? { ...saved.series } : { on: false, target: 0, made: 0 };
    this.magazine = saved.magazine ?? 0;
    this.caughtCount = saved.caughtCount ?? 0;
    this.caught = (saved.caught ?? []).map(loadInspection).filter((p): p is PartInspection => p !== null);
    this.loaderWait = saved.loaderWait ?? 0;
    this.halfParts.clear();
    for (const { partId, list } of saved.halves) this.halfParts.set(partId, list.flatMap(halfOf));
    this.clamp = null;
    this.ownHalf = null;
    const stock = saved.clamp ? StockProfile.loadRaw(saved.clamp.stock) : null;
    if (saved.clamp && stock) {
      this.clamp = { ...saved.clamp, stock, jaws: makeJaws(saved.clamp.gripDiameter) };
      const own = saved.ownHalf ? halfOf(saved.ownHalf)[0] : undefined;
      if (own && job?.part) {
        const list = this.halfParts.get(job.part.id) ?? [];
        this.halfParts.set(job.part.id, list);
        this.ownHalf = { list, part: own };
      }
    }
    this.bar = saved.bar ? { ...saved.bar, end: saved.bar.end ? StockProfile.loadRaw(saved.bar.end) : null } : null;
    this.barMaterial = saved.barMaterial;
    this.lastClamp = saved.lastClamp ? { ...saved.lastClamp } : null;
    this.lastClampId = saved.lastClampId;
    this.nextClampId = saved.nextClampId;
    this.clampFront = saved.clampFront;
    const fallen = saved.fallen ? StockProfile.loadRaw(saved.fallen.stock) : null;
    this.fallen = saved.fallen && fallen ? { stock: fallen, z: saved.fallen.z } : null;
    const old = saved.bench ? loadInspection(saved.bench) : null;
    this.bench = old ? [{ inspection: old, job: saved.benchJob, complete: saved.partComplete, turned: old.side >= 2 }] : [];
    for (const b of saved.benchList ?? []) {
      const inspection = loadInspection(b.inspection);
      if (inspection) this.bench.push({ inspection, job: b.job, complete: b.complete, turned: b.turned ?? inspection.side >= 2, ...(b.sample ? { sample: true } : {}) });
    }
    this.benchIndex = Math.min(saved.benchIndex ?? 0, Math.max(0, this.bench.length - 1));
    this.benchSide = saved.benchSide;
    this.partComplete = saved.partComplete;
    this.parts = saved.parts.map(loadInspection).filter((p): p is PartInspection => p !== null);
    this.crash = saved.crash ? structuredClone(saved.crash) : null;
    const before = saved.snapshot ? StockProfile.loadRaw(saved.snapshot.stock) : null;
    this.runSnapshot = saved.snapshot && before ? { ...saved.snapshot, stock: before } : null;
    if (this.crash && this.runSnapshot) this.mode = 'AUTO';
    this.zeros.clear();
    this.offsetOwner.clear();
    this.loadZeros(saved.zeros);
    this.job = job ? { ...job, program: structuredClone(job.program) } : null;
    if (this.job) this.released = this.proven.get(this.job.id) === JSON.stringify(this.job.program);
  }

  toggleDoor(): CommandResult {
    if (this.door === 'offen') {
      this.door = 'zu';
      return { ok: true };
    }
    if (this.crash) return { ok: false, message: 'Erst den Crash abschließen.' };
    if (this.run?.state === 'laeuft') return { ok: false, message: 'Die Maschine läuft. Die Tür ist verriegelt.' };
    if (this.run?.state === 'halt') return { ok: false, message: 'Die Maschine wartet nur auf den nächsten Satz. Drück erst NC-Stopp, dann öffnet die Tür.' };
    if (this.spindle.on) return { ok: false, message: 'Die Spindel dreht noch. Drück Reset, dann öffnet die Tür.' };
    this.door = 'offen';
    this.jogKey = null;
    this.endToolMeasure();
    return { ok: true };
  }

  /** Ausspannlänge laut Programm: Bearbeitungsmaß ZB plus Planaufmaß ZA */
  get requiredProtrusion(): number {
    return this.job ? requiredProtrusion(this.job.program.header) : 0;
  }

  /** Passt das Rohteil durch den Spindeldurchlass? */
  get fitsSpindle(): boolean {
    return this.job === null || this.blankDiameter <= this.machine.spindleBore;
  }

  /** Kürzeste mögliche Ausspannlänge: Dickes Material steckt nur so tief, wie die Backen breit sind. */
  minProtrusion(kind: BlankKind): number {
    const length = this.blankLength(kind);
    if (length === null || this.fitsSpindle) return 5;
    return Math.max(5, Math.round((length - JAW_DEPTH) * 100) / 100);
  }

  /** Lang genug für mehrere Teile: Das Stück liegt als Stange im Spindelrohr. */
  private isBar(length: number): boolean {
    return this.fitsSpindle && length >= 2 * this.requiredProtrusion;
  }

  /** Stücke zum Einlegen; gibt es nur Stangen, geht auch eine davon */
  private loosePieces(pieces: readonly SupplyPiece[]): SupplyPiece[] {
    const short = pieces.filter((p) => !this.isBar(p.length));
    return short.length > 0 ? short : [...pieces];
  }

  /** Was beim Klick aufs Futter gespannt werden kann: nur was für den Auftrag wirklich daliegt */
  get clampKinds(): BlankKind[] {
    if (!this.job) return [];
    const kinds: BlankKind[] = [];
    const pieces = this.supply ? [...this.supply.pieces, ...this.materialReturning()] : null;
    if (this.fitsSpindle && (!pieces || pieces.some((p) => this.isBar(p.length)) || this.barLeft)) kinds.push('stange');
    if (!pieces || pieces.some((p) => !this.isBar(p.length))) kinds.push('gesaegt');
    if (this.job.part && this.halfPartCount(this.job.part.id) > 0) kinds.push('halbfertig');
    return kinds;
  }

  /** Steckt noch eine Stange in der Maschine, die für ein Teil reicht? */
  private get barLeft(): boolean {
    const bar = this.currentBar();
    return bar !== null && bar.diameter === this.blankDiameter && bar.length >= this.requiredProtrusion + MIN_GRIP;
  }

  /** Vorschlag im Spannfenster: zur 2. Spannung, wenn Halbteile daliegen und das Programm nichts absticht */
  get suggestedKind(): BlankKind | null {
    const kinds = this.clampKinds;
    const parts = this.job?.program.steps.some((s) => s.kind === 'stechen' && s.operation === 'abstechen');
    if (kinds.includes('halbfertig') && this.job!.program.steps.length > 0 && !parts) return 'halbfertig';
    const last = this.lastClamp?.kind;
    return last && kinds.includes(last) ? last : (kinds[0] ?? null);
  }

  /** Was von dieser Art daliegt, z. B. „1 × 300 mm“ (null = beliebig viel, freies Üben) */
  stockText(kind: BlankKind): string | null {
    if (!this.job) return null;
    if (kind === 'halbfertig') {
      const n = this.job.part ? this.halfPartCount(this.job.part.id) : 0;
      return `${n} ${n === 1 ? 'Teil' : 'Teile'}`;
    }
    if (!this.supply) return null;
    const counts = new Map<number, number>();
    for (const p of [...this.supply.pieces, ...this.materialReturning()]) {
      if (this.isBar(p.length) === (kind === 'stange')) counts.set(p.length, (counts.get(p.length) ?? 0) + p.count);
    }
    const list = [...counts].sort((a, b) => b[0] - a[0]).map(([length, count]) => `${count} × ${fmt(length, 1)} mm`);
    if (kind === 'stange' && list.length === 0) return `Rest ${fmt(this.currentBar()?.length ?? 0, 1)} mm`;
    return list.slice(0, 3).join(', ') + (list.length > 3 ? ' …' : '');
  }

  /** Form des Halbteils, wie es nach dem Einlegen im Futter sitzt (Vorschau im Spannfenster) */
  halfPreview(): StockProfile | null {
    const own = this.job?.part ? this.halfParts.get(this.job.part.id)?.[0] : undefined;
    if (!this.job || !own) return null;
    return clampHalfPart(this.job.program.header, halfInClamp(own), 0, this.insertProtrusion('halbfertig'), this.stopFor('halbfertig')?.back ?? null).stock;
  }

  /** Steckt im Futter etwas, das man mit der Hand herausnimmt (statt neu zu spannen)? */
  get partInChuck(): boolean {
    return this.clamp !== null && this.clamp.touched && !this.clamp.remainder;
  }

  /** Ist gerade ein Teil in Arbeit (angeschnitten im Futter oder abgestochen in den Spänen)? */
  get partInWork(): boolean {
    return this.fallen !== null || this.partInChuck;
  }

  /** Ein Halbteil ist gespannt, aber noch nicht angeschnitten */
  get halfWaiting(): boolean {
    return this.clamp?.kind === 'halbfertig' && !this.clamp.touched && this.ownHalf !== null;
  }

  /** Womit zuletzt gespannt wurde: Der Anschlag steht noch dort (back = Lage der Teilrückseite). */
  get stop(): { kind: BlankKind; protrusion: number; back: number } | null {
    return this.lastClamp;
  }

  /** Kommt das Rohteil von der Stange? Dann liegt sie auch bei leerem Futter in der Spindel. */
  get barInSpindle(): boolean {
    return this.clampKinds.includes('stange') && (this.lastClamp === null || this.lastClamp.kind === 'stange');
  }

  /** Material in der Maschine, das beim Wechsel auf ein gesägtes Stück zuerst zurückkommt */
  private materialReturning(): { length: number; count: number }[] {
    const c = this.clamp;
    const bar = this.currentBar();
    const length = bar ? bar.length : c?.kind === 'gesaegt' && (!c.touched || c.remainder) ? (c.stock.materialFront() ?? 0) - (c.stock.materialBack() ?? 0) : 0;
    const rounded = Math.floor(length * 10 + 1e-6) / 10;
    return rounded >= MIN_PIECE ? [{ length: rounded, count: 1 }] : [];
  }

  /** Länge des einzulegenden Teils in mm (null = Stange) */
  blankLength(kind: BlankKind): number | null {
    if (!this.job || kind === 'stange') return null;
    const h = this.job.program.header;
    if (kind === 'gesaegt') return this.supply ? (bestPiece(this.loosePieces([...this.supply.pieces, ...this.materialReturning()]), h.ZA - h.ZI)?.length ?? 0) : h.ZA - h.ZI;
    const own = this.job.part ? this.halfParts.get(this.job.part.id)?.[0]?.stock : undefined;
    const part = own ?? sampleHalfPart(this.job.part, h);
    return -(part.faceBack() ?? part.zStart);
  }

  /**
   * Ausspannlänge eines eingelegten Stücks: Es liegt hinten am Anschlag im Spindelrohr an. Den
   * Anschlag stellt man einmal so ein, dass das Teil so weit herausschaut, wie das Programm will.
   */
  insertProtrusion(kind: BlankKind): number {
    const length = this.blankLength(kind) ?? 0;
    const stop = this.stopFor(kind);
    const wanted = stop ? stop.back + length : this.requiredProtrusion;
    return Math.round(Math.max(5, this.minProtrusion(kind), Math.min(length - 5, wanted)) * 100) / 100;
  }

  /** Steht der Anschlag noch von der letzten Spannung richtig? */
  private stopFor(kind: BlankKind): { back: number } | null {
    const last = this.lastClamp;
    return kind !== 'stange' && last !== null && last.kind === kind && Math.abs(last.required - this.requiredProtrusion) < 1e-9 ? last : null;
  }

  /**
   * Rohteil einlegen: Tür auf, Futter anklicken. Eine Stange zieht man von Hand auf Länge (length),
   * Stücke legt man nur ein, sie liegen hinten am Anschlag an. Beim Nullpunkt „Auto“ zählt nur die
   * Backenvorderkante, darum gilt er auch bei anderer Länge.
   */
  clampBlank(kind: BlankKind, length?: number): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (!this.job) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (this.door !== 'offen') return { ok: false, message: 'Öffne zuerst die Tür.' };
    if (this.fallen) return { ok: false, message: 'Nimm zuerst das Teil aus den Spänen.' };
    if (this.missingMaterial && kind !== 'halbfertig') return { ok: false, message: this.missingMaterial };
    if (this.partInChuck) return { ok: false, message: 'Im Futter steckt noch ein bearbeitetes Teil. Nimm es zuerst heraus.' };
    const h = this.job.program.header;
    const diameter = this.blankDiameter;
    if (diameter > this.machine.maxClampDiameter) return { ok: false, message: `Das Futter spannt höchstens Ø ${this.machine.maxClampDiameter}.` };
    if (kind === 'stange' && !this.fitsSpindle) return { ok: false, message: `Ø ${fmt(diameter)} passt nicht durch den Spindeldurchlass (Ø ${this.machine.spindleBore}). Spann ein gesägtes Stück.` };
    const half = kind === 'halbfertig';
    const owned = half && this.job.part ? this.halfParts.get(this.job.part.id)?.[0] : undefined;
    if (half && this.supply && !owned) return { ok: false, message: 'Für eine weitere Spannung liegt noch kein Teil bereit. Fertige zuerst ein Teil und leg es am Messplatz mit „Neu spannen“ zurück.' };
    const size = this.blankLength(kind) ?? 0;
    if (kind === 'gesaegt' && this.supply && size <= 0) return { ok: false, message: 'Für diesen Auftrag liegt kein Material mehr an der Maschine. Buch im ERP neues an die Maschine.' };
    if (kind !== 'stange' && size < 10) return { ok: false, message: `Das Teil ist nur ${fmt(size, 1)} mm lang, das lässt sich nicht spannen.` };
    const stop = this.stopFor(kind);
    const protrusion = kind === 'stange' ? (length ?? this.requiredProtrusion) : this.insertProtrusion(kind);
    if (!Number.isFinite(protrusion) || protrusion < 5) return { ok: false, message: 'Die Ausspannlänge muss mindestens 5 mm sein.' };
    if (protrusion > this.machine.maxLength) return { ok: false, message: `Mehr als ${this.machine.maxLength} mm passen nicht in die Maschine.` };
    const last = this.lastClamp;
    const sameStop = kind === 'stange' ? last !== null && last.kind === kind && Math.abs(last.protrusion - protrusion) < 1e-9 : stop !== null;
    const keepsZero = this.zero !== null && this.zero.clampId > 0 && kind === 'stange' && last?.kind === 'stange' && this.zero.source === 'auto';
    const halfStock = half ? (owned ? halfInClamp(owned) : sampleHalfPart(this.job.part, h)) : null;
    let bar: Bar | null = null;
    if (kind === 'stange') {
      // ein eingelegtes Stück kommt zuerst zurück zum Material
      if (this.clamp?.kind === 'gesaegt' && this.supply) this.unclamp();
      const found = this.fetchBar(protrusion + MIN_GRIP);
      if (typeof found === 'string') return { ok: false, message: found };
      bar = found;
    }
    const id = sameStop ? this.lastClampId : keepsZero && this.zero ? this.zero.clampId : this.nextClampId++;
    if (halfStock) {
      this.unclamp();
      this.clamp = clampHalfPart(h, halfStock, id, protrusion, stop?.back ?? null);
      if (owned) {
        const list = this.halfParts.get(this.job.part!.id)!;
        list.shift();
        this.ownHalf = { list, part: owned };
        this.clamp.knownAllowance = owned.allowance;
      }
    } else if (bar) {
      this.barMaterial = bar.materialId;
      this.bar = null;
      this.clamp = clampBlank(h, 'stange', id, protrusion, { diameter, length: bar.length, end: bar.end, ...this.shellSurface() });
    } else {
      this.unclamp();
      if (this.bar && this.supply) giveBack(this.supply, this.bar.length, this.bar.end);
      this.bar = null;
      const piece = this.supply ? takePiece(this.supply, bestPiece(this.loosePieces(this.supply.pieces), h.ZA - h.ZI)) : null;
      this.clamp = clampBlank(h, 'gesaegt', id, protrusion, { diameter, stopBack: stop?.back ?? null, ...this.shellSurface(), ...(piece ? { length: piece.length, end: piece.end ? StockProfile.loadEnd(piece.end) : null } : {}) });
    }
    this.lastClamp = { kind, protrusion, back: this.clamp.stock.faceBack() ?? 0, required: this.requiredProtrusion };
    this.lastClampId = id;
    this.onAction(`gespannt-${kind}`);
    this.clampFront = this.clamp.stock.faceFront() ?? protrusion;
    this.contact = null;
    this.run = null;
    this.book(sameStop ? (kind === 'stange' ? 'Rohteil gewechselt' : 'Teil eingelegt') : `Rohteil gespannt (${fmt(protrusion, 1)} mm)`, sameStop ? ACTION_MINUTES.rohteilwechsel : ACTION_MINUTES.spannen);
    const long = protrusion > 3 * this.clamp.gripDiameter ? ' Mehr als 3 × Ø ausgespannt: ohne Reitstock wird das wackelig.' : '';
    const what = kind === 'stange' ? 'Rohteil gespannt.' : `Teil eingelegt, es liegt am Anschlag an und steht ${fmt(this.clampFront, 1)} mm heraus.`;
    const short = kind !== 'stange' && this.requiredProtrusion > size - 5 ? ` Das Programm will ${fmt(this.requiredProtrusion, 1)} mm, so lang ist das Teil nicht: Prüf ZB.` : '';
    const zero = this.zeroState === 'fehlt' ? ' Jetzt den Nullpunkt setzen.' : this.zeroHint ? ` Hinweis: ${this.zeroHint}.` : this.zeroState === 'ok' ? ' Der Nullpunkt gilt weiter.' : '';
    return { ok: true, message: what + short + zero + long };
  }

  /** Teil herausnehmen und an den Messplatz legen. */
  takePart(): CommandResult & { part?: MadePart } {
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (this.door !== 'offen') return { ok: false, message: 'Öffne zuerst die Tür.' };
    if (!this.job) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (this.bench.length >= BENCH_PLACES) return { ok: false, message: `Auf dem Messplatz liegen schon ${BENCH_PLACES} Teile. Entscheide zuerst über eins davon.` };
    let made: MadePart | null;
    let carried: Record<string, number> | undefined;
    // Halbteil: eine Spannung mehr als bisher, in der Lage, in der es gespannt war (Musterteil: 2. Spannung, umgedreht)
    const own = this.clamp?.kind === 'halbfertig' ? (this.ownHalf?.part ?? { turned: true, setups: 1 }) : null;
    this.benchSide = own ? own.setups + 1 : 1;
    this.benchTurned = own?.turned ?? false;
    this.partComplete = this.clamp?.finished ?? false;
    if (this.fallen) {
      made = { stock: this.fallen.stock, separated: true };
      this.fallen = null;
    } else {
      if (!this.clamp) return { ok: false, message: 'Im Futter steckt kein Teil.' };
      if (!this.clamp.touched) return { ok: false, message: 'Das Rohteil ist noch unbearbeitet. Es kann im Futter bleiben.' };
      if (this.clamp.remainder) return { ok: false, message: 'Im Futter steckt nur noch der Rest der Stange.' };
      if (!canPullOut(this.clamp)) {
        return { ok: false, message: 'Das Teil hängt noch an der Stange. Ergänze den Abstich im Programm und starte noch einmal, oder säg es ab.' };
      }
      made = extractPart(this.clamp.stock, this.clamp.kind === 'halbfertig');
      // was in der 1. Spannung schon gemessen wurde, kommt mit auf den Messplatz
      carried = this.clamp.kind === 'halbfertig' ? this.ownHalf?.part.measured : undefined;
      this.ownHalf = null;
      // Nur das Teil kommt heraus. Eine Stange, die beim Einlegen eines Halbteils oder gesägten Stücks
      // in die Spindel zurückgerutscht ist, bleibt dort (bei einer gespannten Stange ist this.bar ohnehin leer).
      this.clamp = null;
    }
    return this.toBench(made, carried);
  }

  /** Kann man das Teil von der Stange absägen? (Tür offen, bearbeitet, noch nicht abgetrennt) */
  get canSawOff(): boolean {
    const c = this.clamp;
    return this.door === 'offen' && this.ready().ok && c !== null && c.kind === 'stange' && c.touched && !c.remainder && !this.fallen && this.bench.length < BENCH_PLACES && !canPullOut(c);
  }

  /** Nicht abgestochenes Teil dicht vor den Backen von der Stange sägen. */
  sawOff(): CommandResult & { part?: MadePart } {
    const clamp = this.clamp;
    if (!this.canSawOff || !clamp) return { ok: false, message: 'Hier gibt es nichts abzusägen. Öffne zuerst die Tür.' };
    const { stock } = clamp;
    const front = stock.materialFront() ?? 0;
    if (front < SAW_CUT.at + SAW_CUT.kerf + 1) return { ok: false, message: 'Es steht zu wenig Material aus den Backen.' };
    const first = stock.indexAt(SAW_CUT.at + SAW_CUT.kerf);
    const part = stock.section(first, stock.indexAt(front - stock.dz / 2));
    part.markSawnBack();
    stock.dropFrom(stock.indexAt(SAW_CUT.at));
    stock.markSawnFront();
    clamp.remainder = true;
    clamp.finished = false;
    this.partComplete = false;
    this.benchSide = 1;
    this.benchTurned = false;
    this.book('Teil abgesägt', ACTION_MINUTES.absaegen);
    this.onAction('absaegen');
    return this.toBench({ stock: part.shifted(-part.zEnd), separated: true });
  }

  /** Teil auf den Messplatz legen */
  private toBench(made: MadePart | null, carried?: Record<string, number>): CommandResult & { part?: MadePart } {
    if (!this.job) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (!made) return { ok: false, message: 'Im Futter steckt kein Teil.' };
    this.book('Teil entnommen', ACTION_MINUTES.entnehmen);
    this.onAction('entnommen');
    this.run = null;
    this.contact = null;
    const part = this.job.part;
    if (!part || part.dimensions.length === 0) {
      // Ohne Zeichnung gibt es nichts zu prüfen: ein durchgelaufenes Programm gilt als eingefahren
      if (!part && this.partComplete) this.prove();
      return { ok: true, message: 'Teil entnommen. Für dieses Programm gibt es keine Prüfmaße.', part: made };
    }
    // War das Teil umgedreht gespannt, wird es für die Messung zurückgedreht: gemessen wird in der Lage der Zeichnung
    const asDrawn = this.benchTurned ? turnAround(made.stock) : made.stock;
    const nr = this.parts.length + this.bench.length + 1;
    this.bench.push({ inspection: createInspection(nr, part, this.benchSide, asDrawn, carried), job: this.job.id, complete: this.partComplete, turned: this.benchTurned });
    this.benchIndex = this.bench.length - 1;
    const others = this.bench.length - 1;
    return { ok: true, part: made, message: others > 0 ? `Teil liegt am Messplatz (dort liegen jetzt ${this.bench.length} Teile).` : 'Teil liegt am Messplatz.' };
  }

  /** Das Teil, das gerade vorn auf dem Messplatz liegt */
  get inspection(): PartInspection | null {
    return this.bench[this.benchIndex]?.inspection ?? null;
  }

  /** Teil vorn auf dem Messplatz ersetzen; null nimmt es weg */
  set inspection(value: PartInspection | null) {
    if (value === null) {
      this.bench.splice(this.benchIndex, 1);
      this.benchIndex = Math.max(0, Math.min(this.benchIndex, this.bench.length - 1));
    } else if (this.bench[this.benchIndex]) {
      this.bench[this.benchIndex]!.inspection = value;
    } else {
      this.bench.push({ inspection: value, job: this.job?.id ?? '', complete: false });
      this.benchIndex = this.bench.length - 1;
    }
  }

  /** Stichprobe: das letzte Teil aus dem Teilefänger auf den Messplatz legen */
  takeSample(): CommandResult {
    if (!this.job?.part) return { ok: false, message: 'Öffne zuerst das Programm des Auftrags.' };
    const last = this.caught.at(-1);
    if (!last) return { ok: false, message: 'Im Teilefänger liegt kein Teil.' };
    if (this.bench.length >= BENCH_PLACES) return { ok: false, message: `Auf dem Messplatz liegen schon ${BENCH_PLACES} Teile.` };
    const part = this.partLookup(last.partId) ?? this.job.part;
    this.caught.pop();
    this.bench.push({ inspection: createInspection(this.parts.length + this.bench.length + 1, part, 1, last.stock), job: this.job.id, complete: true, turned: false, sample: true });
    this.benchIndex = this.bench.length - 1;
    this.book('Stichprobe genommen', ACTION_MINUTES.entnehmen);
    this.onAction('stichprobe');
    return { ok: true, message: 'Stichprobe liegt am Messplatz. Sie zählt schon beim Auftrag; nur Ausschuss nimmt sie wieder heraus.' };
  }

  /** Anderes Teil auf dem Messplatz nach vorn holen */
  selectBench(index: number): void {
    if (index >= 0 && index < this.bench.length) this.benchIndex = index;
  }

  /** Zeichnung zum Teil auf dem Messplatz: die des Programms, aus dem es kam */
  benchPart(item: BenchItem | undefined = this.bench[this.benchIndex]): PartDefinition | null {
    if (!item) return null;
    if (this.job?.part?.id === item.inspection.partId) return this.job.part;
    return this.partLookup(item.inspection.partId);
  }

  /** Ein Merkmal wurde gemessen (Zeit buchen). */
  bookMeasurement(label: string): void {
    this.book(`Gemessen: ${label}`, ACTION_MINUTES.messen);
    this.onAction('gemessen');
  }

  /**
   * Über das Teil entscheiden; ob es fertig ist oder umgespannt wird, wählt der Spieler frei.
   * Ein verwendetes Teil gibt das Programm für die Serie frei.
   * @returns true, wenn das Programm (jetzt) für die Serie freigegeben ist
   */
  decide(decision: PartDecision): boolean {
    const item = this.bench[this.benchIndex];
    if (!item || !this.job) return false;
    const { inspection } = item;
    const part = this.benchPart(item);
    this.onAction(`entschieden-${decision}`);
    if (item.sample) {
      // Stichprobe: zählt schon beim Auftrag; nur Ausschuss nimmt sie wieder heraus
      inspection.decision = decision === 'ausschuss' ? 'ausschuss' : 'verwendet';
      inspection.finished = decision !== 'ausschuss';
      if (part) judgeFinished(inspection, part);
      this.bench.splice(this.benchIndex, 1);
      this.benchIndex = Math.max(0, Math.min(this.benchIndex, this.bench.length - 1));
      if (decision === 'ausschuss') {
        this.scrapStock(inspection.stock);
        this.onSampleScrap(inspection.partId);
      }
      return this.released;
    }
    inspection.decision = decision === 'ausschuss' ? 'ausschuss' : 'verwendet';
    inspection.finished = decision === 'fertig';
    if (inspection.finished && part) judgeFinished(inspection, part);
    this.parts.push(inspection);
    this.bench.splice(this.benchIndex, 1);
    this.benchIndex = Math.max(0, Math.min(this.benchIndex, this.bench.length - 1));
    if (decision !== 'ausschuss') {
      // nur ein ganz durchgelaufenes Programm gilt als eingefahren
      if (item.complete && item.job === this.job.id) this.prove();
      if ((decision === 'spannung1' || decision === 'gleich') && part) {
        const list = this.halfParts.get(part.id) ?? [];
        // umdrehen: die andere Seite kommt nach vorn; gleiche Seite: wie zuletzt gespannt
        const turned = decision === 'spannung1' ? !(item.turned ?? false) : (item.turned ?? false);
        list.push({ stock: inspection.stock, allowance: measuredAllowance(inspection), measured: readingsOf(inspection), turned, setups: inspection.side });
        this.halfParts.set(part.id, list);
      }
      this.onPart(inspection, inspection.finished);
    } else {
      this.scrapStock(inspection.stock);
      this.onScrap(inspection.partId);
    }
    return this.released;
  }

  /** Programm ist eingefahren und freigegeben. */
  private prove(): void {
    this.released = true;
    if (this.job) this.proven.set(this.job.id, JSON.stringify(this.job.program));
  }

  /** Halbfertige Teile eines Auftrags (zum Speichern und Wiederherstellen) */
  halfPartsOf(partId: string): HalfPartData[] {
    const list = this.halfParts.get(partId) ?? [];
    return this.ownHalf && this.ownHalf.list === list && this.clamp && !this.clamp.touched ? [this.ownHalf.part, ...list] : list;
  }

  setHalfParts(partId: string, list: HalfPartData[]): void {
    this.halfParts.set(partId, [...list]);
  }

  /** Wie viele selbst gefertigte halbe Teile für Seite 2 bereitliegen */
  halfPartCount(partId: string): number {
    return this.halfParts.get(partId)?.length ?? 0;
  }

  // ---------------------------------------------------------------- AUTO

  setMode(mode: MachineMode): CommandResult {
    if (this.mode === mode) return { ok: true };
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (mode === 'AUTO') {
      this.endToolMeasure();
      this.jogKey = null;
      this.stopSpindle();
    }
    this.run = null;
    this.mode = mode;
    return { ok: true };
  }

  /** Programm ohne Abweichungen simuliert: so stellt es sich die Steuerung vor. */
  private nominal(): { result: SimulationResult; expected: Map<number, { front: number; maxR: number }> } | null {
    const job = this.job;
    if (!job) return null;
    const key = JSON.stringify([job.program, job.materialId, this.toolTable.slots]);
    if (this.nominalCache?.key === key) return this.nominalCache;
    const result = simulateProgram(job.program, {
      materialId: job.materialId,
      tools: toolCatalog(this.toolTable),
      loadedTools: loadedToolIds(this.toolTable),
    });
    const expected = new Map<number, { front: number; maxR: number }>();
    const note = (step: number, stock: StockProfile) => expected.set(step, { front: stock.faceFront() ?? 0, maxR: stock.maxRadius() });
    note(0, result.blank);
    let last: string | null = null;
    machiningSteps(job.program).forEach(({ step, index }) => {
      if (index > 0 && step.tool !== last) {
        const before = simulateProgram({ ...job.program, steps: job.program.steps.slice(0, index) }, {
          materialId: job.materialId, tools: toolCatalog(this.toolTable),
        });
        note(index, before.stock);
      }
      last = step.tool;
    });
    this.nominalCache = { key, result, expected };
    return this.nominalCache;
  }

  /** Abstand der Schneide zum Werkstück am Prüfpunkt: laut Steuerung und wirklich (mm). */
  gapCheck(): { soll: { X: number; Z: number }; ist: { X: number; Z: number } } | null {
    const run = this.run;
    const clamp = this.clamp;
    const move = run?.currentMove;
    if (!run || !clamp || !move || move.stepIndex < 0) return null;
    const expected = this.nominal()?.expected;
    let step = move.stepIndex;
    while (step > 0 && !expected?.has(step)) step--;
    const belief = expected?.get(step);
    const front = clamp.stock.faceFront();
    if (!belief || front === null) return null;
    const rho = move.noseRadius;
    const w = run.wks;
    const p = run.phys;
    return {
      soll: { X: w.r - rho - belief.maxR, Z: w.z - rho - belief.front },
      ist: { X: p.r - rho - clamp.stock.maxRadius(), Z: p.z - rho - front },
    };
  }

  /** Darf man jetzt mit dem Lineal an die Schneide? Maschine steht und die Tür ist offen. */
  get canUseRuler(): boolean {
    return this.door === 'offen' && !this.spindle.on && this.clamp !== null && this.noseCenter() !== null;
  }

  /** Wirklicher Abstand Schneide – Werkstück in mm (X radial zum Außen-Ø, Z zur Planfläche) */
  realGap(): { X: number; Z: number } | null {
    const c = this.noseCenter();
    const front = this.clamp?.stock.faceFront();
    if (!c || !this.clamp || front === null || front === undefined) return null;
    const rho = this.tool?.noseRadius ?? 0;
    return { X: c.r - rho - this.clamp.stock.maxRadius(), Z: c.z - rho - front };
  }

  /**
   * Abstand, den die Steuerung zum Werkstück glaubt (Soll fürs Lineal): am angehaltenen Programm
   * aus dem Sollzustand, sonst aus Positionsanzeige und Rohteil laut Programmkopf.
   */
  controlGap(): { X: number; Z: number } | null {
    const gap = this.gapCheck();
    if (gap) return gap.soll;
    const blank = this.nominal()?.expected.get(0);
    if (!blank || !this.clamp || this.clamp.remainder || this.clamp.finished || !this.tool) return null;
    const p = this.displayPosition();
    return { X: p.X / 2 - blank.maxR, Z: p.Z - blank.front };
  }

  /** Wo die Schneide beim letzten Ablesen des Lineals stand */
  private rulerAt: { x: number; z: number; toolId: string | null } | null = null;

  /** Lineal-Wert, der noch zur jetzigen Lage der Schneide passt (sonst null) */
  rulerHere(axis: Axis): number | null {
    const at = this.rulerAt;
    if (!at || at.toolId !== this.toolId || Math.abs(at.x - this.pos.x) > 1e-6 || Math.abs(at.z - this.pos.z) > 1e-6) return null;
    return this.ruler[axis];
  }

  /** Lineal anlegen: liest auf 0,5 mm genau ab und merkt sich den Wert. */
  readRuler(axis: Axis): number | null {
    const gap = this.canUseRuler ? this.realGap() : null;
    if (!gap) return null;
    const value = Math.round(gap[axis] * 2) / 2;
    if (this.ruler.X === null && this.ruler.Z === null) this.book('Mit dem Lineal geprüft', ACTION_MINUTES.messen);
    this.ruler[axis] = value === 0 ? 0 : value;
    this.rulerAt = { x: this.pos.x, z: this.pos.z, toolId: this.toolId };
    this.onAction(`lineal-${axis}`);
    return this.ruler[axis];
  }

  /** Was vor dem Start zu prüfen ist (Programm, Werkzeuge, Nullpunkt, Simulation). */
  checklist(): CheckItem[] {
    const job = this.job;
    if (!job) return [];
    const items: CheckItem[] = [];
    items.push({ ok: this.clamp !== null && !this.clamp.remainder, text: this.clamp && !this.clamp.remainder ? `Rohteil gespannt (${fmt(this.clamp.protrusion, 1)} mm)` : 'Rohteil nicht gespannt' });
    if (this.supply && this.supply.diameter !== job.program.header.XA && this.clamp?.kind !== 'halbfertig') {
      items.push({ ok: false, text: `XA ${fmt(job.program.header.XA)} im Programm, das Material hat Ø ${fmt(this.supply.diameter)}` });
    }
    const used = [...new Set(machiningSteps(job.program).map(({ step }) => step.tool))];
    for (const id of used) {
      const tool = findTool(this.toolTable, id);
      if (!tool) items.push({ ok: false, text: `${id} gibt es nicht` });
      else if (!this.toolTable.slots.includes(id)) items.push({ ok: false, text: `${id} fehlt im Revolver (dort hält das Programm an)` });
      else if (tool.broken) items.push({ ok: false, text: `${id}: Schneide gebrochen` });
      else items.push({ ok: tool.measured, text: tool.measured ? `${id} vermessen` : `${id} nicht vermessen` });
    }
    const offset = job.program.header.workOffset;
    const state = this.zeroState;
    items.push({ ok: state === 'ok', text: state === 'ok' ? `Nullpunkt ${offset} gesetzt` : state === 'fremd' ? `${offset} wurde zuletzt für ${this.zeroOwner} gesetzt` : `Nullpunkt ${offset} nicht gesetzt` });
    const hint = this.zeroHint;
    if (hint) items.push({ ok: true, hint: true, text: hint });
    const { coolant, condition } = this.upkeep;
    if (coolant < COOLANT_LOW) items.push({ ok: true, hint: true, text: `KSS nur ${Math.round(coolant * 100)} %: mehr Verschleiß, rauere Flächen` });
    if (condition < CONDITION_LOW) items.push({ ok: true, hint: true, text: `Zustand ${Math.round(condition * 100)} %: Ausfälle drohen` });
    const result = this.nominal()?.result;
    if (job.program.steps.length > 0) items.push({ ok: !!result && result.valid && !result.crash, text: result?.crash ? 'Simulation: Crash!' : result?.valid ? 'Simulation ohne Crash' : 'Programm hat Fehler' });
    return items;
  }

  /** NC-Start in AUTO */
  ncStart(): CommandResult {
    if (this.crash) return { ok: false, message: 'Erst den Crash abschließen.' };
    if (this.emergency) return { ok: false, message: 'Not-Aus ist gedrückt. Löse ihn mit Reset.' };
    if (this.upkeep.broken) return { ok: false, message: BROKEN_TEXT };
    if (this.mode !== 'AUTO') return { ok: false, message: 'Programme laufen nur in AUTO.' };
    if (this.door === 'offen') return { ok: false, message: 'Die Tür ist offen.' };
    if (this.run?.missingTool) return { ok: false, message: this.missingText(this.run.missingTool) };
    if (this.run && (this.run.state === 'halt' || this.run.state === 'stopp')) {
      this.onAction('nc-start');
      this.run.start();
      this.ruler = { X: null, Z: null };
      return { ok: true };
    }
    if (this.run?.state === 'laeuft') return { ok: true };
    const job = this.job;
    const material = this.material;
    if (!job || !material) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (this.bench.length > 0 && !this.released) return { ok: false, message: 'Miss zuerst das Teil auf dem Messplatz und entscheide darüber. Erst danach ist das Programm eingefahren.' };
    if (this.fallen) return { ok: false, message: 'Das Teil liegt noch in den Spänen. Tür auf und herausnehmen.' };
    if (this.chipsFull) return { ok: false, message: `Die Spänewanne ist voll (${fmt(this.machine.chipPan, 0)} kg). Leer sie in der Werkstatt am Spänecontainer.` };
    if (this.series.on && this.loader && (!this.clamp || this.clamp.remainder)) {
      const fed = this.loaderFeed();
      if (!fed.ok) return fed;
      this.loaderWait = 0;
    }
    if (!this.clamp) return { ok: false, message: 'Es ist kein Rohteil gespannt. Tür auf und das Futter anklicken.' };
    if (this.clamp.remainder) return { ok: false, message: 'Im Futter steckt nur der Rest der Stange. Tür auf, Futter anklicken und nachschieben.' };
    const tools = toolCatalog(this.toolTable) as ReadonlyMap<string, ToolEntry>;
    const issues = validateProgram(job.program, tools, this.machine);
    if (hasErrors(issues)) return { ok: false, message: `Programmfehler: ${issues.find((i) => i.severity === 'fehler')!.message}` };
    if (job.program.steps.length === 0) return { ok: false, message: 'Das Programm hat keine Arbeitsschritte.' };

    const broken = machiningSteps(job.program).find(({ step }) => findTool(this.toolTable, step.tool)?.broken)?.step;
    if (broken) return { ok: false, message: `Die Schneide von ${broken.tool} ist gebrochen. Setz unter OFS → Werkzeugverschleiß eine neue Platte ein.` };

    const open = this.checklist().filter((c) => !c.ok).map((c) => c.text);
    // Ein zweiter Lauf über dasselbe Teil ist erlaubt, etwa um den Abstich nachzuholen
    if (this.clamp.finished && canPullOut(this.clamp)) open.push('das Teil ist schon fertig');
    const key = open.join('|');
    if (open.length > 0 && this.startConfirmed !== key) {
      this.startConfirmed = key;
      return { ok: false, message: `Vorsicht: ${open.join(', ')}. Noch einmal NC-Start fährt trotzdem los.` };
    }
    this.startConfirmed = '';
    this.onAction('nc-start');
    const zeroHint = this.zeroHint;
    this.beginRun(job, material);
    return zeroHint ? { ok: true, message: `Hinweis: ${zeroHint}.` } : { ok: true };
  }

  /** Was zu tun ist, wenn ein Werkzeug beim Wechsel nicht im Revolver steckt */
  missingText(toolId: string): string {
    return `${toolId} ist nicht im Revolver. Drück Reset, lade es unter OFS → Werkzeugliste, vermiss es und starte neu.`;
  }

  /** NC-Stopp hält Achsen und Spindel an; NC-Start fährt weiter. */
  ncStop(): void {
    if (this.run?.state === 'laeuft' || this.run?.state === 'halt') this.onAction('nc-stopp');
    this.run?.stop();
    if (this.run?.state === 'stopp') this.stopSpindle();
    this.jogKey = null;
    this.probeRun = null;
  }

  /** Reset: Spindel aus, Not-Aus lösen bzw. das angehaltene Programm abbrechen. */
  reset(): CommandResult {
    const wasOn = this.spindle.on;
    this.onAction('reset');
    this.emergency = false;
    this.jogKey = null;
    this.probeRun = null;
    const run = this.run;
    if (!run || run.state === 'fertig' || run.state === 'crash') {
      this.stopSpindle();
      return wasOn ? { ok: true, message: 'Reset: Spindel aus.' } : { ok: true };
    }
    if (run.state === 'laeuft') run.stop();
    const prevented = this.released ? null : run.predictCrash();
    this.parkAtRun(run);
    this.closeRun(run, 'abgebrochen');
    this.run = null;
    if (prevented) {
      const cause = this.explain(prevented, run.toolId);
      this.say(`Gut aufgepasst, Crash verhindert! ${cause}`, 'gut');
    }
    return { ok: true };
  }

  emergencyStop(): void {
    this.onAction('not-aus');
    this.emergency = true;
    this.jogKey = null;
    this.probeRun = null;
    this.run?.stop();
    this.stopSpindle();
  }

  private parkAtRun(run: ProgramRun): void {
    if (run.toolId) this.toolId = run.toolId;
    const tool = this.tool;
    if (tool) this.pos = this.posFromCenter(tool, run.phys);
    this.lastFree = { ...this.pos };
    this.stopSpindle();
  }

  /** Laufzeit buchen und Verschleiß auf die Schneiden übertragen. */
  private closeRun(run: ProgramRun, how: string): void {
    // Die Laufzeit hat onTime schon während des Laufs gemeldet
    this.ledger.push({ label: `Programm ${how}`, minutes: run.minutes, euros: 0 });
    for (const [id, added] of run.wearAdded) {
      const tool = findTool(this.toolTable, id);
      if (!tool) continue;
      const result = updateTool(this.toolTable, { ...tool, wear: tool.wear + added.wear, cuttingMinutes: tool.cuttingMinutes + added.minutes });
      if (result.ok) this.toolTable = result.table;
    }
    run.wearAdded.clear();
    this.saveTables();
  }

  // ---------------------------------------------------------------- Ohne Bediener

  /** Der Bediener geht weg. Nur ein eingefahrenes Programm darf allein zu Ende laufen. */
  walkAway(): void {
    this.jogKey = null;
    this.endToolMeasure();
    if (this.run?.state === 'laeuft' && this.released) this.onAction('weggegangen');
    if (this.mode === 'JOG') this.stopSpindle();
    if (this.run?.state === 'laeuft' && !this.released) {
      this.ncStop();
      this.say('Beim Einfahren bleibt man an der Maschine: Das Programm wurde angehalten. NC-Start fährt weiter.', 'warnung');
    }
  }

  /** Läuft gerade ein Programm, das ohne Bediener weiterlaufen darf? */
  get running(): boolean {
    return (this.run?.state === 'laeuft' || (this.loaderWait > 0 && this.series.on)) && this.mode === 'AUTO' && !this.crash && !this.emergency;
  }

  /** Der Stangenlader schiebt gerade nach */
  get feeding(): boolean {
    return this.loaderWait > 0;
  }

  /**
   * Programm ohne Bediener um dt Sekunden Maschinenzeit weiterlaufen lassen. In der Serie folgt
   * Teil auf Teil, bis die Zeit um ist oder die Serie anhält.
   */
  runUnattended(dt: number): void {
    if (dt <= 0 || this.crash || this.emergency || this.mode !== 'AUTO') return;
    this.cutAge += dt;
    let rest = dt;
    for (let guard = 0; rest > 1e-6 && guard < 4000; guard++) {
      rest = this.advanceLoader(rest, false);
      const run = this.run;
      // schnell durchgerechnetes Teil: weiter mit dem nächsten Nachschieben
      if (!run && this.loaderWait > 0 && rest > 1e-6) continue;
      if (rest <= 1e-6 || !run || run.state !== 'laeuft') break;
      const before = run.minutes;
      this.updateRun(rest, true);
      const used = (run.minutes - before) * 60;
      rest = run.state === 'laeuft' ? 0 : Math.max(0, rest - used);
      if (this.loaderWait <= 0) break;
    }
  }

  private updateRun(dt: number, unattended = false): void {
    const run = this.run;
    if (!run || run.state !== 'laeuft') return;
    const before = run.removed;
    const volumeBefore = run.removedVolume;
    const minutesBefore = run.minutes;
    run.advance(dt, {
      override: this.override,
      single: unattended ? 'aus' : this.single,
      tempo: unattended ? 1 : this.tempo,
      fastRapids: this.released,
    });
    if (run.minutes > minutesBefore) this.onTime(run.minutes - minutesBefore);
    const failed = consume(this.upkeep, run.minutes - minutesBefore, this.random);
    if (run.toolId) this.toolId = run.toolId;
    if (run.cut) {
      this.cut = run.cut;
      this.cutAge = 0;
    }
    this.chips += run.removed - before;
    this.addChips(run.removedVolume - volumeBefore);
    this.dropLoose(run);
    const move = run.currentMove;
    this.spindle = { on: true, dir: 'M3', rpm: run.cut?.rpm ?? (this.spindle.rpm || (move?.speedMode === 'S' ? move.speed : 1500)) };
    const state = run.state as ProgramRun['state'];
    if (state === 'fertig') {
      this.parkAtRun(run);
      // Vorlage für die nächsten gleichen Serienteile (vor closeRun, das den Verschleiß überträgt)
      if (this.series.on && this.runKey && this.fallen && this.clamp && run.overloads.size === 0) {
        this.template = { key: this.runKey, seconds: run.minutes * 60, minutes: run.minutes, volume: run.removedVolume, wear: [...run.wearAdded].map(([id, w]) => [id, { ...w }]), after: this.clamp.stock.clone(), part: this.fallen.stock.clone(), z: this.fallen.z, uses: 0 };
      }
      this.runKey = null;
      this.closeRun(run, 'gelaufen');
      if (this.clamp) this.clamp.finished = true;
      const stuck = !this.fallen && this.clamp !== null && !canPullOut(this.clamp);
      const where = this.fallen ? 'aus den Spänen' : 'aus dem Futter';
      const worst = [...run.overloads.values()].sort((a, b) => b.load - a.load)[0];
      if (worst) this.say(`Programm fertig, aber es flogen Funken. ${this.describeOverload(worst)}. Das kostet Standzeit.`, 'warnung');
      else if (stuck) this.say('Programm fertig, aber das Teil hängt noch an der Stange. Ergänze den Abstich und starte noch einmal, oder öffne die Tür und säg es ab.', 'warnung');
      else if (!this.series.on) this.say(`Programm fertig. Öffne die Tür und nimm das Teil ${where}.`, 'gut');
      if (this.series.on) this.seriesStep();
    } else if (state === 'stopp' && run.missingTool) {
      this.stopSpindle();
      this.cut = null;
      this.say(`Stopp beim Werkzeugwechsel: ${this.missingText(run.missingTool)}`, 'warnung');
    } else if (state === 'crash' && run.crash) {
      this.parkAtRun(run);
      this.closeRun(run, 'mit Crash');
      const c = run.crash;
      this.raiseCrash(c.kind, c.point, c.stepIndex, c.toolId, c.rapid || c.kind === 'futter' ? c.override : 1);
    } else if (failed) {
      run.stop();
      this.stopSpindle();
      this.cut = null;
      this.say(`Störung! Die alte Maschine ist stehen geblieben, weil die Wartung fehlt. ${BROKEN_TEXT}`, 'warnung');
    }
  }

  /**
   * Was nicht mehr am Futter hängt, fällt herunter: beim Abstechen das Teil, sonst ein
   * abgetrennter Ring oder Deckel, der zu den Spänen zählt.
   */
  private dropLoose(run: ProgramRun): void {
    const clamp = this.clamp;
    if (!clamp) return;
    // Im Zeitraffer kann der Abstich schon vorbei sein: dann zählt, ob er gelaufen ist
    const reached = run.state === 'fertig' || run.stepIndex < 0 ? Number.POSITIVE_INFINITY : run.stepIndex;
    const parted = run.config.program.steps.some((step, i) => i <= reached && step.kind === 'stechen' && step.operation === 'abstechen');
    clamp.stock.dropNeedle();
    clamp.stock.breakNecks(parted ? NUB.radius : NECK_RADIUS);
    const pieces = clamp.stock.pieces();
    if (pieces.length < 2) return;
    const parting = parted && !clamp.remainder && !this.fallen;
    const loose = pieces.slice(1);
    if (parting) {
      const part = loose.reduce((a, b) => (b.last - b.first > a.last - a.first ? b : a));
      // kurz vor der Mitte bricht es ab und behält einen Butzen
      const made = clamp.stock.section(part.first, part.last).withBackNub(NUB.radius, NUB.length);
      this.fallen = { stock: made.shifted(-made.zEnd), z: clamp.stock.zAt(part.first) };
      clamp.remainder = true;
    } else {
      this.chips += 4;
      for (const p of loose) this.scrapStock(clamp.stock.section(p.first, p.last));
      const size = loose.reduce((sum, p) => sum + p.last - p.first + 1, 0) * clamp.stock.dz;
      if (size > 1) this.say('Ein abgetrenntes Stück ist in die Späne gefallen. Das Rohteil stand wohl weiter heraus als im Programm.', 'info');
    }
    clamp.stock.dropFrom(loose[0]!.first);
  }

  /** „N2 ▽ längs mit SCHRUPPER_80“ */
  stepName(stepIndex: number, toolId: string | null): string {
    const step = this.job?.program.steps[stepIndex];
    const cycle = step ? `N${stepIndex + 1} ${describeStep(step)}` : '';
    return [cycle, toolId].filter(Boolean).join(' mit ');
  }

  /** Überlast mit Zyklus, Werkzeug, Wert und Grenze */
  describeOverload(o: Overload): string {
    return `${this.stepName(o.stepIndex, o.toolId)}: ${o.reason} (${o.detail})`;
  }

  // ---------------------------------------------------------------- Crash

  private jogCrash(kind: CrashKind, point: PathPoint, rapid: boolean, feed: number | null): void {
    this.jogKey = null;
    // von Hand mit kleinem Vorschub ist der Schaden kleiner
    const force = feed === null ? 0.1 : rapid ? this.override : 0.2;
    this.raiseCrash(kind, point, -1, this.toolId, force);
  }

  private raiseCrash(kind: CrashKind, point: PathPoint, stepIndex: number, toolId: string | null, force: number): void {
    const base: Record<CrashKind, DamageLevel> = {
      eilgang: 'revolver', futter: 'futter', halter: 'halter', tiefe: 'halter', bruch: 'platte', spindel: 'platte', stillstand: 'platte', drehrichtung: 'platte', vorschub: 'platte', spaene: 'platte',
    };
    let index = DAMAGE_ORDER.indexOf(base[kind]);
    // Bohrer und Bohrstangen sind schlank: Im Eilgang bricht das Werkzeug, bevor der Revolver nachgibt
    const crashTool = toolId ? findTool(this.toolTable, toolId) : undefined;
    if (crashTool && isAxialTool(crashTool.kind)) index = Math.min(index, DAMAGE_ORDER.indexOf('halter'));
    if (force <= GENTLE_OVERRIDE) index = Math.max(0, index - 1);
    const level = DAMAGE_ORDER[index]!;
    const damage = DAMAGES[level];
    const titles: Record<CrashKind, string> = {
      eilgang: 'Im Eilgang ins Werkstück',
      futter: 'Kollision mit den Spannbacken',
      halter: 'Werkzeughalter am Werkstück angestoßen',
      tiefe: 'Schnitttiefe zu groß, der Halter saß im Material',
      bruch: 'Schneide gebrochen',
      spindel: 'Spindel ist stehen geblieben',
      stillstand: 'Mit stehender Spindel ins Werkstück gefahren',
      drehrichtung: 'Falsche Drehrichtung, die Schneide ist gebrochen',
      vorschub: 'Zu schnell ins Werkstück gefahren',
      spaene: 'Späne verklemmt, der Bohrer ist abgebrochen',
    };
    this.stopSpindle();
    this.cut = null;
    this.crash = {
      kind,
      level,
      euros: damage.euros * this.damageRules.cost,
      minutes: damage.minutes * this.damageRules.downtime,
      timeText: damage.timeText,
      title: stepIndex >= 0 ? `${this.stepName(stepIndex, toolId)}: ${titles[kind]}` : titles[kind],
      explanation: this.mode === 'AUTO' ? this.explain(kind, toolId) : this.explainJog(kind),
      stepIndex,
      toolId,
      point,
      loss: !toolId ? null : level === 'platte' && !isDrillKind(findTool(this.toolTable, toolId)?.kind ?? 'bohrer') ? 'platte' : 'werkzeug',
    };
    this.events.push({ type: 'crash' });
  }

  private explainJog(kind: CrashKind): string {
    switch (kind) {
      case 'eilgang':
        return 'Mit der Eilgang-Taste darf das Werkzeug nie ans Werkstück. Fahre nur grob heran und nimm für die letzten Millimeter das Handrad.';
      case 'stillstand':
        return 'Zum Ankratzen muss die Spindel drehen, sonst bricht die Platte. Schalte sie mit T, S, M und M3 ein.';
      case 'drehrichtung':
        return 'Mit M4 dreht die Spindel links herum, das Werkstück drückt dann von hinten gegen die Schneide. Unsere Werkzeuge schneiden mit M3.';
      case 'vorschub':
        return `Beim Ankratzen sind höchstens ${fmt(JOG_MAX_FEED)} mm je Umdrehung erlaubt. Nimm das Handrad mit 0,01 oder 0,1 mm, oder dreh den Vorschubregler weit herunter.`;
      case 'halter':
        return 'Der Werkzeughalter ist angestoßen, nicht die Schneide. Spann das Werkzeug unter OFS → Werkzeugliste weiter aus.';
      case 'futter':
        return 'Die Schneide ist in die Spannbacken gefahren. Z = 0 der Maschine liegt an der Backenvorderkante, weiter nach links geht es nicht.';
      default:
        return 'Plattenrest oder Halter saßen im Material. Nimm beim Ankratzen nur ein paar Hundertstel weg.';
    }
  }

  /** Ursache eines Crashs in AUTO: Programm, Werkzeuglänge, Nullpunkt oder Schnittwerte. */
  private explain(kind: CrashKind, toolId: string | null): string {
    const nominal = this.nominal()?.result;
    const worn = kind === 'bruch' || kind === 'spindel';
    if (kind === 'spaene') {
      const jammed = toolId ? findTool(this.toolTable, toolId) : undefined;
      const step = this.job?.program.steps[this.run?.crash?.stepIndex ?? -1];
      if (jammed) return explainJam(jammed, step?.kind === 'bohren' ? step.peck : 'entspaenen');
    }
    if (!worn && nominal?.crash) return `${nominal.crash.explanation} Die Simulation hätte das vorher gezeigt.`;
    const tool = toolId ? findTool(this.toolTable, toolId) : undefined;
    if (tool && (kind === 'halter' || (kind === 'futter' && this.run?.crash?.block))) {
      return `Nicht die Schneide, sondern der Halter von ${tool.id} ist angestoßen. Er ist nur ${fmt(tool.overhang, 0)} mm ausgespannt: Spann das Werkzeug unter OFS → Werkzeugliste weiter aus, nur so weit wie nötig, und vermiss es neu.`;
    }
    if (tool) {
      const e = lengthError(tool);
      const worst = Math.abs(e.X) / 2 > Math.abs(e.Z) ? 'X' : 'Z';
      const value = worst === 'X' ? e.X : e.Z;
      if (Math.abs(value) > 0.2) {
        return `Die Länge ${worst} von ${tool.id} stimmt nicht: In der Tabelle stehen ${fmt(Math.abs(value))} mm ${value > 0 ? 'zu viel' : 'zu wenig'}. ${tool.measured ? 'Prüfe die Werte unter OFS.' : 'Vermiss das Werkzeug vor dem ersten Einsatz mit dem Messtaster.'}`;
      }
    }
    const job = this.job;
    const zeroError = this.zeroError();
    if (job && this.clamp && this.zero?.clampId !== this.clamp.id) {
      return `Der Nullpunkt ${job.program.header.workOffset} gehört nicht zu dieser Aufspannung. Setze ihn nach jedem Umspannen neu.`;
    }
    if (job && this.zero?.source === 'auto' && Math.abs(zeroError) > 0.8) {
      return `Das Rohteil ist ${fmt(Math.abs(zeroError), 1)} mm zu ${zeroError > 0 ? 'weit' : 'kurz'} ausgespannt. Zum Programm passen ${fmt(this.requiredProtrusion, 1)} mm (Bearbeitungsmaß ZB plus Planaufmaß ZA).`;
    }
    if (job && Math.abs(zeroError) > 0.3) {
      return `Der Nullpunkt ${job.program.header.workOffset} liegt ${fmt(Math.abs(zeroError), 1)} mm zu weit ${zeroError > 0 ? 'links' : 'rechts'}. Prüfe beim Ankratzen den eingegebenen Z-Wert: Aufmaß vor der Planfläche ist positiv.`;
    }
    if (worn) {
      const overload = this.run ? [...this.run.overloads.values()].sort((a, b) => b.load - a.load)[0] : undefined;
      const what = overload ? `${this.describeOverload(overload)}.` : `Die Schneide von ${toolId ?? 'diesem Werkzeug'} war verschlissen.`;
      return `${what} Funken sind das Warnzeichen: Nimm Werte aus dem Richtwertbereich und prüfe den Verschleiß unter OFS.`;
    }
    if (job && kind === 'futter') {
      return `Der Nullpunkt ${job.program.header.workOffset} liegt zu weit links, dadurch fuhr das Werkzeug bis in die Backen. Prüfe beim Ankratzen den eingegebenen Z-Wert.`;
    }
    return `Programm und Werkzeug passen, aber der Nullpunkt ${job?.program.header.workOffset ?? ''} stimmt nicht. Prüfe beim Ankratzen den eingegebenen Z-Wert: Aufmaß vor der Planfläche ist positiv.`;
  }

  /** Wie weit liegt der eingetragene Nullpunkt zu weit links (+) oder rechts (−)? In mm. */
  private zeroError(): number {
    const stock = this.runSnapshot?.stock ?? this.clamp?.stock;
    const front = stock?.faceFront();
    if (!this.job || front === null || front === undefined) return 0;
    return front - this.offsetZ - this.job.program.header.ZA;
  }

  get canTimeTravel(): boolean {
    return this.crash !== null && (this.freeTravel || this.timeTravels > 0);
  }

  /** Lernmodus: den Crash rückgängig machen. */
  timeTravel(): CommandResult {
    if (!this.crash) return { ok: true };
    if (!this.canTimeTravel) return { ok: false, message: 'Keine Zeitreise mehr übrig.' };
    if (!this.freeTravel) this.timeTravels--;
    const snap = this.runSnapshot;
    if (this.mode === 'AUTO' && snap && this.clamp) {
      this.clamp.stock = snap.stock;
      this.clamp.touched = snap.touched;
      this.clamp.finished = false;
      this.clamp.remainder = false;
      this.fallen = null;
      this.toolId = snap.toolId;
      this.pos = { ...snap.pos };
    } else {
      // ein Stück von der letzten freien Stelle zurück, damit nichts mehr berührt
      this.pos = { x: Math.min(LIMITS.xMax, this.lastFree.x + 4), z: Math.min(LIMITS.zMax, this.lastFree.z + 4) };
    }
    this.lastFree = { ...this.pos };
    this.contact = null;
    this.run = null;
    this.crash = null;
    this.runSnapshot = null;
    this.onAction('zeitreise');
    this.say(`Zeitreise: Alles ist wie vor dem Crash. ${this.freeTravel ? 'Im Tutorial sind Zeitreisen frei.' : `Noch ${this.timeTravels} übrig.`}`, 'info');
    return { ok: true };
  }

  /** Zerstörtes Werkzeug aus Revolver und Magazin werfen */
  private scrapTool(id: string): void {
    const slot = slotOf(this.toolTable, id);
    if (slot !== null) {
      const out = unloadTool(this.toolTable, slot);
      if (out.ok) this.toolTable = out.table;
    }
    const gone = removeTool(this.toolTable, id);
    if (gone.ok) this.toolTable = gone.table;
    if (this.toolId === id) this.toolId = this.toolTable.slots.find((s) => s !== null) ?? null;
  }

  /** Schaden bezahlen: Werkzeug und Teil sind verloren. */
  repair(): void {
    const crash = this.crash;
    if (!crash) return;
    this.book(`Crash: ${DAMAGES[crash.level].label}`, crash.minutes, crash.euros);
    this.onAction('reparatur');
    crashDamage(this.upkeep, crash.level);
    // Nur wenn Futter und Revolver beschädigt sind, sitzen alle Werkzeuge anders. Sonst richtet die Reparatur
    // den Revolver wieder aus, und nur das Werkzeug, das gecrasht ist, muss neu vermessen werden.
    const severe = crash.level === 'futter';
    const broken = severe ? this.toolTable.slots.filter((id): id is string => id !== null) : crash.toolId ? [crash.toolId] : [];
    for (const id of broken) {
      const tool = findTool(this.toolTable, id);
      if (!tool) continue;
      const replaced = id === crash.toolId && crash.loss === 'platte' ? { wear: 1, broken: true } : {};
      const result = updateTool(this.toolTable, { ...tool, ...replaced, measured: false, plateNo: tool.plateNo + 1 });
      if (result.ok) this.toolTable = result.table;
    }
    if (crash.loss === 'werkzeug' && crash.toolId) this.scrapTool(crash.toolId);
    this.saveTables();
    // der beschädigte Teil der Stange ist Ausschuss, der Rest in der Spindel bleibt
    if (this.clamp?.kind === 'stange') this.bar = { materialId: this.barMaterial, diameter: this.clamp.gripDiameter, length: Math.max(0, this.clamp.behind), end: null };
    this.ownHalf = null;
    this.clamp = null;
    this.fallen = null;
    this.run = null;
    this.contact = null;
    this.crash = null;
    this.runSnapshot = null;
    this.released = false;
    this.pos = { x: HOME.x, z: HOME.z };
    this.lastFree = { ...this.pos };
    this.door = 'offen';
    const lost = crash.loss === 'werkzeug' ? `${crash.toolId} ist zerstört: Kauf am Büro-PC ein neues.` : crash.loss === 'platte' ? `Setz in ${crash.toolId} unter OFS eine neue Platte ein und vermiss es.` : '';
    const remeasure = !severe && crash.toolId && crash.loss !== 'werkzeug' ? ` Nur ${crash.toolId} muss neu vermessen werden.` : '';
    this.say(`${severe ? 'Repariert. Alle Werkzeuge müssen neu vermessen werden.' : crash.level === 'revolver' ? 'Der Revolver ist repariert und wieder ausgerichtet, das Rohteil ist Ausschuss.' : 'Aufgeräumt, das Rohteil ist Ausschuss.'}${remeasure} ${lost}`, 'warnung');
  }
}
