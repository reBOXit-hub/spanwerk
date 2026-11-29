import { formatDecimal } from '../core/decimal';
import { JAW_DEPTH, type MachineData } from '../data/machines';
import { findMaterial, type MaterialData } from '../data/materials';
import type { PartDefinition } from '../data/parts';
import {
  ACTION_MINUTES,
  DAMAGES,
  DAMAGE_ORDER,
  GENTLE_OVERRIDE,
  LEARN_MODE,
  PROBE_DAMAGE,
  type DamageLevel,
} from '../data/setupCosts';
import { cuttingSpeed } from './formulas';
import { createInspection, measuredAllowance, type PartInspection } from './inspection';
import { describeStep, hasErrors, validateProgram, type Program } from './program';
import { ProgramRun, cutLoad, mayTouch, type CrashKind, type CutInfo, type Overload, type SingleBlock } from './programRun';
import { CRASH_DEPTH, simulateProgram, type SimulationResult } from './simulator';
import { collides, StockProfile } from './stock';
import { giveBack, longestPiece, bestPiece, MIN_GRIP, takeBest, takeLongest, type Bar, type MachineSupply } from './supply';
import { buildToolShape, type ToolShape } from './toolShape';
import type { PathPoint } from './toolpath';
import { findTool, loadedToolIds, removeTool, slotOf, toolCatalog, unloadTool, updateTool, type ToolEntry, type ToolTable, type WorkOffsets } from './toolTable';
import { lengthError, trueToolLengths } from './toolTruth';
import { diameterDrift, effectiveDiameterOffset } from './wear';
import {
  canPullOut,
  clampBlank,
  clampHalfPart,
  extractPart,
  requiredProtrusion,
  sampleHalfPart,
  SAW_CUT,
  setup2Outline,
  turnAround,
  usualSetups,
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
}

/** Programm, das gerade an der Maschine liegt */
export interface MachineJob {
  id: string;
  program: Program;
  materialId: string;
  part: PartDefinition | undefined;
  setup: 1 | 2;
  /** In so vielen Aufspannungen soll das Teil fertig werden (Standard: wie üblich) */
  setups?: 1 | 2;
}

export type SessionEvent =
  | { type: 'meldung'; text: string; tone: 'info' | 'gut' | 'warnung' }
  | { type: 'crash' }
  | { type: 'kontakt' }
  | { type: 'taster'; axis: Axis };

/** Messtaster (Würfel), ausgeklappt vor dem Werkstück; Maschinenkoordinaten in mm (r = Radius) */
export const PROBE = { zMin: 96, zMax: 104, rMin: 26, rMax: 34 } as const;
/** Verfahrbereich des Revolvers (X als Durchmesser) */
export const LIMITS = { xMin: -10, xMax: 260, zMin: 5, zMax: 200 } as const;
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
/** freier Abstand zum ausgeklappten Messtaster beim Schwenken */
const PROBE_CLEARANCE = 6;

/** Dünner als das trägt die Verbindung zur Stange nicht mehr, der Butzen bricht (mm Radius) */
const NECK_RADIUS = 0.4;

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
  /** gültiger Nullpunkt: für welche Aufspannung und wie gesetzt */
  zero: { clampId: number; source: 'auto' | 'manuell' } | null = null;
  probeOut = false;
  probeTouched: { X: boolean; Z: boolean } = { X: false, Z: false };
  /** letzte Bewegung endete im Werkstück (Ankratzen) */
  contact: { axis: Axis; z: number; start: number } | null = null;
  cut: CutInfo | null = null;
  override = 1;
  single: SingleBlock = 'schritt';
  tempo = 1;
  /** Programm eingefahren und freigegeben */
  released = false;
  timeTravels: number = LEARN_MODE.timeTravels;
  ledger: LedgerEntry[] = [];
  inspection: PartInspection | null = null;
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
  /** Material des laufenden Auftrags; null = freies Üben mit Material ohne Ende */
  supply: MachineSupply | null = null;
  /** Stange, die gerade nicht gespannt ist, aber in der Spindel steckt */
  private bar: Bar | null = null;
  private nextClampId = 1;
  private clampKey = '';
  /** letzte Spannung: In der Serie wird genauso wieder gespannt */
  private lastClamp: { kind: BlankKind; protrusion: number; back: number } | null = null;
  private cutAge = 0;
  private lastFree = { x: HOME.x as number, z: HOME.z as number };
  private runSnapshot: { stock: StockProfile; touched: boolean; pos: { x: number; z: number }; toolId: string | null } | null = null;
  private startConfirmed = '';
  /** Das Teil auf dem Messplatz kam aus einem vollständigen Programmlauf */
  private partComplete = false;
  private nominalCache: { key: string; result: SimulationResult; expected: Map<number, { front: number; maxR: number }> } | null = null;
  private shapeCache = new Map<string, ToolShape>();
  /** selbst gefertigte halbfertige Teile je Bauteil (für die zweite Aufspannung) */
  private readonly halfParts = new Map<string, { stock: StockProfile; allowance: number | null }[]>();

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
    const key = JSON.stringify([job.part?.id ?? job.id, job.setup, job.materialId, this.supply ? this.supply.diameter : h.XA, h.XI, h.blank, this.supply !== null]);
    const oldZ = this.job ? [this.job.program.header.ZB, this.job.program.header.workOffset].join() : '';
    const sameProgram = this.job !== null && this.job.id === job.id && JSON.stringify(this.job.program) === JSON.stringify(job.program);
    this.job = { ...job, program: structuredClone(job.program) };
    if (!sameProgram) {
      this.released = false;
      this.run = null;
      this.startConfirmed = '';
      this.nominalCache = null;
    }
    // „Nullpunkt Auto“ rechnet mit ZB: ein anderes ZB braucht einen neuen Nullpunkt
    if (oldZ !== [h.ZB, h.workOffset].join() && this.zero?.source === 'auto') this.zero = null;
    if (key === this.clampKey) return;
    this.clampKey = key;
    this.unclamp();
    this.parts = [];
    this.ledger = [];
    this.inspection = null;
    this.zero = null;
    this.contact = null;
    this.stopSpindle();
    this.probeOut = false;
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
    return {
      z: pos.z - truth.Z + tool.noseRadius,
      r: (pos.x - truth.X + diameterDrift(tool.wear)) / 2 + tool.noseRadius,
    };
  }

  private posFromCenter(tool: ToolEntry, c: PathPoint): { x: number; z: number } {
    const truth = trueToolLengths(tool);
    return { z: c.z - tool.noseRadius + truth.Z, x: 2 * (c.r - tool.noseRadius) + truth.X - diameterDrift(tool.wear) };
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
      r: (error.X + effectiveDiameterOffset(tool)) / 2,
    };
  }

  // ---------------------------------------------------------------- T, S, M

  private ready(): CommandResult {
    if (this.crash) return { ok: false, message: 'Erst den Crash abschließen.' };
    if (this.emergency) return { ok: false, message: 'Not-Aus ist gedrückt. Löse ihn mit Reset.' };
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
    this.zero = null;
    this.lastClamp = null;
    this.inspection = null;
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
  private ownHalf: { list: { stock: StockProfile; allowance: number | null }[]; part: { stock: StockProfile; allowance: number | null } } | null = null;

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
    if (best < need) return best > 0 ? `Das längste Stück ist noch ${fmt(best, 1)} mm lang, hier braucht es ${fmt(need, 1)} mm. Kauf Material nach oder spann kürzer aus.` : 'Für diesen Auftrag liegt kein Material mehr bereit. Teil im ERP neues zu.';
    if (old && this.clamp?.kind !== 'stange') giveBack(this.supply, old.length, old.end);
    else if (old) giveBack(this.supply, old.length, old.end);
    const piece = takeLongest(this.supply)!;
    return { materialId, diameter, length: piece.length, end: piece.end ? StockProfile.loadEnd(piece.end) : null };
  }

  get busy(): boolean {
    return this.run !== null && (this.run.state === 'laeuft' || this.run.state === 'halt' || this.run.state === 'stopp');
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
      this.probeTouched = { X: false, Z: false };
      this.contact = null;
      this.keepInside();
    }
    if (rpm !== null) this.spindle = { on: true, rpm, dir };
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
      if (this.probeOut && c.z < PROBE.zMax + PROBE_CLEARANCE && c.r < PROBE.rMax + PROBE_CLEARANCE) {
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
      this.probeTouched = { X: false, Z: false };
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
    if (this.mode === 'AUTO') {
      this.updateRun(dt);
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
    if (this.mode !== 'JOG' || !this.ready().ok || this.door === 'offen') return;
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
      if (this.probeOut && !this.checkProbe(tool, shape, axis, delta, a, b, rapid)) return false;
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
            if (!this.contact) this.events.push({ type: 'kontakt' });
            this.contact = { axis, z: next.z, start: this.contact?.start ?? this.pos.z };
            this.showJogCut(tool, b, Math.abs(axis === 'X' ? delta / 2 : delta), hit.removedArea);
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
    if (c.z < PROBE.zMax + 5 && c.r < PROBE.rMax + 5) {
      return { ok: false, message: 'Das Werkzeug steht dem Taster im Weg. Fahre nach +X und +Z weg.' };
    }
    this.probeOut = true;
    this.probeTouched = { X: false, Z: false };
    return { ok: true, message: 'Messtaster ist ausgeklappt. Fahre seine Oberseite in −X und seine rechte Seite in −Z an.' };
  }

  endToolMeasure(): void {
    this.probeOut = false;
  }

  /** true = Bewegung frei; false = Taster hat geschaltet oder blockiert */
  private checkProbe(tool: ToolEntry, shape: ToolShape, axis: Axis, delta: number, a: PathPoint, b: PathPoint, rapid: boolean): boolean {
    const rho = tool.noseRadius;
    const left = shape.cutting.reduce((m, p) => Math.min(m, p.z), -rho);
    const halfLeft = tool.kind === 'abstecher' ? -left : rho;
    const overlapsZ = (c: PathPoint) => c.z + halfLeft > PROBE.zMin && c.z - halfLeft < PROBE.zMax - 0.0005;
    const overlapsR = (c: PathPoint) => c.r + rho > PROBE.rMin && c.r - rho < PROBE.rMax - 0.0005;
    if (!(overlapsZ(b) && overlapsR(b))) return true;
    const wasAbove = a.r - rho >= PROBE.rMax - 0.001;
    const wasRight = a.z - halfLeft >= PROBE.zMax - 0.001;
    if (rapid) {
      const euros = PROBE_DAMAGE.euros * LEARN_MODE.costFactor;
      this.book(PROBE_DAMAGE.label, PROBE_DAMAGE.minutes, euros);
      this.probeOut = false;
      this.say(`Im Eilgang in den Messtaster gefahren: ${fmt(euros)} € Schaden. Nimm zum Antasten die Taste ohne Eilgang oder das Handrad.`, 'warnung');
      this.jogKey = null;
      return false;
    }
    if (axis === 'X' && delta < 0 && wasAbove) {
      this.pos = { ...this.pos, x: this.posFromCenter(tool, { z: a.z, r: PROBE.rMax + rho }).x };
      this.touchProbe('X');
      return false;
    }
    if (axis === 'Z' && delta < 0 && wasRight) {
      this.pos = { ...this.pos, z: this.posFromCenter(tool, { z: PROBE.zMax + halfLeft, r: a.r }).z };
      this.touchProbe('Z');
      return false;
    }
    this.jogKey = null;
    return false;
  }

  private touchProbe(axis: Axis): void {
    const tool = this.tool;
    this.jogKey = null;
    this.lastFree = { ...this.pos };
    if (!tool || this.probeTouched[axis]) return;
    const truth = trueToolLengths(tool);
    this.probeTouched[axis] = true;
    const both = this.probeTouched.X && this.probeTouched.Z;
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
      `Länge ${axis} von ${tool.id}: ${fmt(now, 3)} mm (vorher ${fmt(old, 3)}).` +
        (both ? ' Werkzeug ist vermessen.' : ` Jetzt noch ${axis === 'X' ? 'Z: rechts neben den Taster und in −Z' : 'X: über den Taster und in −X'} antasten.`),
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

  /** Von Hand: Die Schneide steht am angekratzten Werkstück, value = Aufmaß an dieser Stelle. */
  setZeroManual(value: number): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    const tool = this.tool;
    if (!this.job || !this.clamp) return { ok: false, message: 'Es ist kein Werkstück gespannt.' };
    if (!tool) return { ok: false, message: 'Wähle zuerst mit T, S, M ein Werkzeug.' };
    if (!Number.isFinite(value)) return { ok: false, message: 'Trage den Z-Wert als Zahl ein, z. B. 0,5.' };
    if (!this.contact || Math.abs(this.contact.z - this.pos.z) > 1e-6) {
      return { ok: false, message: 'Noch nicht angekratzt: Fahre mit dem Handrad in −Z an die Planfläche, bis Späne fliegen. Danach Z nicht mehr bewegen.' };
    }
    this.storeZero(this.pos.z - tool.lengthZ - tool.wearZ - value, 'manuell');
    this.book('Nullpunkt angekratzt', ACTION_MINUTES.nullpunktManuell);
    const note = tool.measured ? '' : ` Achtung: ${tool.id} ist nicht vermessen, der Nullpunkt stimmt nur für dieses Werkzeug.`;
    return { ok: true, message: `Nullpunkt gesetzt: Hier ist Z = ${fmt(value)}.${note}` };
  }

  private storeZero(z: number, source: 'auto' | 'manuell'): void {
    if (!this.job || !this.clamp) return;
    const name = this.job.program.header.workOffset;
    this.workOffsets = { ...this.workOffsets, [name]: { ...this.workOffsets[name], Z: Math.round(z * 1000) / 1000 } };
    this.zero = { clampId: this.clamp.id, source };
    this.startConfirmed = '';
    this.saveTables();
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
    this.probeOut = false;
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

  /** Was beim Klick aufs Futter gespannt werden kann */
  get clampKinds(): BlankKind[] {
    if (this.job?.setup === 2) return ['halbfertig'];
    return this.fitsSpindle ? ['stange', 'gesaegt'] : ['gesaegt'];
  }

  /** Steckt im Futter etwas, das man mit der Hand herausnimmt (statt neu zu spannen)? */
  get partInChuck(): boolean {
    return this.clamp !== null && this.clamp.touched && !this.clamp.remainder;
  }

  /** Womit zuletzt gespannt wurde: Der Anschlag steht noch dort (back = Lage der Teilrückseite). */
  get stop(): { kind: BlankKind; protrusion: number; back: number } | null {
    return this.lastClamp;
  }

  /** Kommt das Rohteil von der Stange? Dann liegt sie auch bei leerem Futter in der Spindel. */
  get barInSpindle(): boolean {
    return this.job?.setup === 1 && this.fitsSpindle && this.lastClamp?.kind !== 'gesaegt';
  }

  /** Länge des einzulegenden Teils in mm (null = Stange) */
  blankLength(kind: BlankKind): number | null {
    if (!this.job || kind === 'stange') return null;
    const h = this.job.program.header;
    if (kind === 'gesaegt') return this.supply ? (bestPiece(this.supply, h.ZA - h.ZI)?.length ?? 0) : h.ZA - h.ZI;
    const own = this.job.part ? this.halfParts.get(this.job.part.id)?.[0]?.stock : undefined;
    const part = own ?? sampleHalfPart(this.job.part, h);
    return -(part.materialBack() ?? part.zStart);
  }

  /**
   * Rohteil einlegen: Tür auf, Futter anklicken, Ausspannlänge angeben. Bei gleicher Art und
   * Länge sitzt es am selben Anschlag, der Nullpunkt gilt weiter. Beim Nullpunkt „Auto“ zählt
   * nur die Backenvorderkante, darum gilt er auch bei anderer Länge.
   */
  clampBlank(kind: BlankKind, protrusion = this.requiredProtrusion): CommandResult {
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (!this.job) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (this.door !== 'offen') return { ok: false, message: 'Öffne zuerst die Tür.' };
    if (this.fallen) return { ok: false, message: 'Nimm zuerst das Teil aus den Spänen.' };
    if (this.partInChuck) return { ok: false, message: 'Im Futter steckt noch ein bearbeitetes Teil. Nimm es zuerst heraus.' };
    if ((kind === 'halbfertig') !== (this.job.setup === 2)) return { ok: false, message: 'Das passt nicht zu dieser Aufspannung.' };
    const h = this.job.program.header;
    const diameter = this.blankDiameter;
    if (diameter > this.machine.maxClampDiameter) return { ok: false, message: `Das Futter spannt höchstens Ø ${this.machine.maxClampDiameter}.` };
    if (!this.clampKinds.includes(kind)) return { ok: false, message: `Ø ${fmt(diameter)} passt nicht durch den Spindeldurchlass (Ø ${this.machine.spindleBore}). Spann ein gesägtes Stück.` };
    if (!Number.isFinite(protrusion) || protrusion < 5) return { ok: false, message: 'Die Ausspannlänge muss mindestens 5 mm sein.' };
    if (protrusion > this.machine.maxLength) return { ok: false, message: `Mehr als ${this.machine.maxLength} mm passen nicht in die Maschine.` };
    const last = this.lastClamp;
    const sameStop = last !== null && last.kind === kind && Math.abs(last.protrusion - protrusion) < 1e-9;
    const keepsZero = this.zero !== null && last !== null && (sameStop || (kind === 'stange' && last.kind === 'stange' && this.zero.source === 'auto'));
    const own = kind === 'halbfertig' && this.job.part ? this.halfParts.get(this.job.part.id)?.[0] : undefined;
    if (kind === 'halbfertig' && this.supply && !own) return { ok: false, message: 'Für Seite 2 liegt noch kein Teil bereit. Fertige zuerst Seite 1 und verwende das Teil.' };
    const half = kind === 'halbfertig' ? (own ? turnAround(own.stock) : sampleHalfPart(this.job.part, h)) : null;
    const length = this.blankLength(kind) ?? 0;
    if (kind !== 'stange' && protrusion > length - 5) {
      return { ok: false, message: `Das Teil ist nur ${fmt(length, 1)} mm lang. Es müssen mindestens 5 mm in den Backen stecken.` };
    }
    if (kind !== 'stange' && protrusion < this.minProtrusion(kind) - 1e-9) {
      return { ok: false, message: `Ø ${fmt(diameter)} passt nicht durch das Spindelrohr: Das Stück steckt höchstens ${JAW_DEPTH} mm tief, es müssen mindestens ${fmt(this.minProtrusion(kind), 1)} mm herausstehen.` };
    }
    let bar: Bar | null = null;
    if (kind === 'stange') {
      const found = this.fetchBar(protrusion + MIN_GRIP);
      if (typeof found === 'string') return { ok: false, message: found };
      bar = found;
    }
    if (kind === 'gesaegt' && this.supply && length <= 0) return { ok: false, message: 'Für diesen Auftrag liegt kein Material mehr bereit. Teil im ERP neues zu.' };
    const id = keepsZero && this.zero ? this.zero.clampId : this.nextClampId++;
    if (half) {
      this.unclamp();
      this.clamp = clampHalfPart(h, half, id, protrusion, sameStop ? last.back : null);
      if (own) {
        const list = this.halfParts.get(this.job.part!.id)!;
        list.shift();
        this.ownHalf = { list, part: own };
        this.clamp.knownAllowance = own.allowance;
      }
    } else if (bar) {
      this.barMaterial = bar.materialId;
      this.bar = null;
      this.clamp = clampBlank(h, 'stange', id, protrusion, { diameter, length: bar.length, end: bar.end });
    } else {
      this.unclamp();
      const piece = this.supply ? takeBest(this.supply, h.ZA - h.ZI) : null;
      this.clamp = clampBlank(h, 'gesaegt', id, protrusion, { diameter, ...(piece ? { length: piece.length, end: piece.end ? StockProfile.loadEnd(piece.end) : null } : {}) });
    }
    this.lastClamp = { kind, protrusion, back: this.clamp.stock.materialBack() ?? 0 };
    this.contact = null;
    this.run = null;
    this.book(sameStop ? 'Rohteil gewechselt' : `Rohteil gespannt (${fmt(protrusion, 1)} mm)`, sameStop ? ACTION_MINUTES.rohteilwechsel : ACTION_MINUTES.spannen);
    const long = protrusion > 3 * this.clamp.gripDiameter ? ' Mehr als 3 × Ø ausgespannt: ohne Reitstock wird das wackelig.' : '';
    return { ok: true, message: (keepsZero ? 'Rohteil gespannt. Der Nullpunkt gilt weiter.' : 'Rohteil gespannt. Jetzt den Nullpunkt setzen.') + long };
  }

  /** Teil herausnehmen und an den Messplatz legen. */
  takePart(): CommandResult & { part?: MadePart } {
    const ready = this.ready();
    if (!ready.ok) return ready;
    if (this.door !== 'offen') return { ok: false, message: 'Öffne zuerst die Tür.' };
    if (!this.job) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (this.inspection) return { ok: false, message: 'Auf dem Messplatz liegt noch das letzte Teil. Entscheide zuerst darüber.' };
    let made: MadePart | null;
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
      made = extractPart(this.clamp.stock);
      this.ownHalf = null;
      this.bar = null;
      this.clamp = null;
    }
    return this.toBench(made);
  }

  /** Kann man das Teil von der Stange absägen? (Tür offen, bearbeitet, noch nicht abgetrennt) */
  get canSawOff(): boolean {
    const c = this.clamp;
    return this.door === 'offen' && this.ready().ok && c !== null && c.kind === 'stange' && c.touched && !c.remainder && !this.fallen && this.inspection === null && !canPullOut(c);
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
    this.book('Teil abgesägt', ACTION_MINUTES.absaegen);
    return this.toBench({ stock: part.shifted(-part.zEnd), separated: true });
  }

  /** Teil auf den Messplatz legen */
  private toBench(made: MadePart | null): CommandResult & { part?: MadePart } {
    if (!this.job) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (!made) return { ok: false, message: 'Im Futter steckt kein Teil.' };
    this.book('Teil entnommen', ACTION_MINUTES.entnehmen);
    this.run = null;
    this.contact = null;
    const part = this.job.part;
    if (!part || part.dimensions.length === 0) {
      // Ohne Zeichnung gibt es nichts zu prüfen: ein durchgelaufenes Programm gilt als eingefahren
      if (!part && this.partComplete) this.released = true;
      return { ok: true, message: 'Teil entnommen. Für dieses Programm gibt es keine Prüfmaße.', part: made };
    }
    // Seite 2 wurde umgedreht gespannt; gemessen wird in der Lage der Zeichnung
    const asDrawn = this.job.setup === 2 ? turnAround(made.stock) : made.stock;
    this.inspection = createInspection(this.parts.length + 1, part, this.job.setup, asDrawn, this.setups);
    return { ok: true, part: made, message: 'Teil liegt am Messplatz.' };
  }

  /** Ein Merkmal wurde gemessen (Zeit buchen). */
  bookMeasurement(label: string): void {
    this.book(`Gemessen: ${label}`, ACTION_MINUTES.messen);
  }

  /**
   * Über das Teil entscheiden. Ein verwendetes Teil gibt das Programm für die Serie frei.
   * @returns true, wenn das Programm (jetzt) für die Serie freigegeben ist
   */
  decide(decision: 'verwendet' | 'ausschuss'): boolean {
    const inspection = this.inspection;
    if (!inspection || !this.job) return false;
    inspection.decision = decision;
    this.parts.push(inspection);
    this.inspection = null;
    if (decision === 'verwendet') {
      // nur ein ganz durchgelaufenes Programm gilt als eingefahren
      if (this.partComplete) this.released = true;
      const half = this.job.setup === 1 && this.setups === 2 && this.job.part !== undefined;
      if (half && this.job.part) {
        const list = this.halfParts.get(this.job.part.id) ?? [];
        list.push({ stock: inspection.stock, allowance: measuredAllowance(inspection) });
        this.halfParts.set(this.job.part.id, list);
      }
      this.onPart(inspection, !half);
    }
    return this.released;
  }

  /** In wie vielen Aufspannungen das Teil fertig werden soll */
  get setups(): 1 | 2 {
    return this.job?.setups ?? (this.job?.setup === 2 ? 2 : usualSetups(this.job?.part));
  }

  /** Halbfertige Teile eines Auftrags (zum Speichern und Wiederherstellen) */
  halfPartsOf(partId: string): { stock: StockProfile; allowance: number | null }[] {
    const list = this.halfParts.get(partId) ?? [];
    return this.ownHalf && this.ownHalf.list === list && this.clamp && !this.clamp.touched ? [this.ownHalf.part, ...list] : list;
  }

  setHalfParts(partId: string, list: { stock: StockProfile; allowance: number | null }[]): void {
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
      this.probeOut = false;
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
    const key = JSON.stringify([job.program, job.materialId, job.setup, this.toolTable.slots]);
    if (this.nominalCache?.key === key) return this.nominalCache;
    const blank = job.setup === 2 && job.part ? StockProfile.fromOutline(setup2Outline(job.part)) : undefined;
    const result = simulateProgram(job.program, {
      materialId: job.materialId,
      tools: toolCatalog(this.toolTable),
      loadedTools: loadedToolIds(this.toolTable),
      initialStock: blank,
    });
    const expected = new Map<number, { front: number; maxR: number }>();
    const note = (step: number, stock: StockProfile) => expected.set(step, { front: stock.materialFront() ?? 0, maxR: stock.maxRadius() });
    note(0, result.blank);
    let last: string | null = null;
    job.program.steps.forEach((step, index) => {
      if (index > 0 && step.tool !== last) {
        const before = simulateProgram({ ...job.program, steps: job.program.steps.slice(0, index) }, {
          materialId: job.materialId, tools: toolCatalog(this.toolTable), initialStock: blank,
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
    const front = clamp.stock.materialFront();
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
    const front = this.clamp?.stock.materialFront();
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

  /** Lineal anlegen: liest auf 0,5 mm genau ab und merkt sich den Wert. */
  readRuler(axis: Axis): number | null {
    const gap = this.canUseRuler ? this.realGap() : null;
    if (!gap) return null;
    const value = Math.round(gap[axis] * 2) / 2;
    if (this.ruler.X === null && this.ruler.Z === null) this.book('Mit dem Lineal geprüft', ACTION_MINUTES.messen);
    this.ruler[axis] = value === 0 ? 0 : value;
    return this.ruler[axis];
  }

  /** Was vor dem Start zu prüfen ist (Programm, Werkzeuge, Nullpunkt, Simulation). */
  checklist(): CheckItem[] {
    const job = this.job;
    if (!job) return [];
    const items: CheckItem[] = [];
    items.push({ ok: this.clamp !== null && !this.clamp.remainder, text: this.clamp && !this.clamp.remainder ? `Rohteil gespannt (${fmt(this.clamp.protrusion, 1)} mm)` : 'Rohteil nicht gespannt' });
    if (this.supply && this.supply.diameter !== job.program.header.XA && job.setup === 1) {
      items.push({ ok: false, text: `XA ${fmt(job.program.header.XA)} im Programm, das Material hat Ø ${fmt(this.supply.diameter)}` });
    }
    const used = [...new Set(job.program.steps.map((s) => s.tool))];
    for (const id of used) {
      const tool = findTool(this.toolTable, id);
      if (!tool || !this.toolTable.slots.includes(id)) items.push({ ok: false, text: `${id} fehlt im Revolver` });
      else if (tool.broken) items.push({ ok: false, text: `${id}: Schneide gebrochen` });
      else items.push({ ok: tool.measured, text: tool.measured ? `${id} vermessen` : `${id} nicht vermessen` });
    }
    const zeroOk = this.clamp !== null && this.zero?.clampId === this.clamp.id;
    items.push({ ok: zeroOk, text: zeroOk ? `Nullpunkt ${job.program.header.workOffset} gesetzt` : `Nullpunkt ${job.program.header.workOffset} nicht gesetzt` });
    const result = this.nominal()?.result;
    items.push({ ok: !!result && result.valid && !result.crash, text: result?.crash ? 'Simulation: Crash!' : result?.valid ? 'Simulation ohne Crash' : 'Programm hat Fehler' });
    return items;
  }

  /** NC-Start in AUTO */
  ncStart(): CommandResult {
    if (this.crash) return { ok: false, message: 'Erst den Crash abschließen.' };
    if (this.emergency) return { ok: false, message: 'Not-Aus ist gedrückt. Löse ihn mit Reset.' };
    if (this.mode !== 'AUTO') return { ok: false, message: 'Programme laufen nur in AUTO.' };
    if (this.door === 'offen') return { ok: false, message: 'Die Tür ist offen.' };
    if (this.run && (this.run.state === 'halt' || this.run.state === 'stopp')) {
      this.run.start();
      this.ruler = { X: null, Z: null };
      return { ok: true };
    }
    if (this.run?.state === 'laeuft') return { ok: true };
    const job = this.job;
    const material = this.material;
    if (!job || !material) return { ok: false, message: 'Öffne zuerst ein Programm.' };
    if (this.inspection && !this.released) return { ok: false, message: 'Miss zuerst das Teil auf dem Messplatz und entscheide darüber. Erst danach ist das Programm eingefahren.' };
    if (this.fallen) return { ok: false, message: 'Das Teil liegt noch in den Spänen. Tür auf und herausnehmen.' };
    if (!this.clamp) return { ok: false, message: 'Es ist kein Rohteil gespannt. Tür auf und das Futter anklicken.' };
    if (this.clamp.remainder) return { ok: false, message: 'Im Futter steckt nur der Rest der Stange. Tür auf, Futter anklicken und nachschieben.' };
    const tools = toolCatalog(this.toolTable) as ReadonlyMap<string, ToolEntry>;
    const issues = validateProgram(job.program, tools, this.machine);
    const missing = job.program.steps.find((s) => !this.toolTable.slots.includes(s.tool));
    if (hasErrors(issues)) return { ok: false, message: `Programmfehler: ${issues.find((i) => i.severity === 'fehler')!.message}` };
    if (job.program.steps.length === 0) return { ok: false, message: 'Das Programm hat keine Arbeitsschritte.' };
    if (missing) return { ok: false, message: `${missing.tool} ist nicht im Revolver (OFS → Werkzeugliste).` };

    const broken = job.program.steps.find((s) => findTool(this.toolTable, s.tool)?.broken);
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
    this.clamp.finished = false;
    const tool = this.tool;
    this.runSnapshot = { stock: this.clamp.stock.clone(), touched: this.clamp.touched, pos: { ...this.pos }, toolId: this.toolId };
    this.run = new ProgramRun({
      program: job.program,
      tools,
      machine: this.machine,
      material,
      stock: this.clamp.stock,
      jaws: this.clamp.jaws,
      overhang: this.clamp.protrusion / Math.max(1, this.clamp.gripDiameter),
      shiftOf: (t) => this.shiftOf(t),
      start: tool ? { toolId: tool.id, phys: this.centerFor(tool, this.pos) } : null,
    });
    this.run.start();
    this.ruler = { X: null, Z: null };
    this.clamp.touched = true;
    this.contact = null;
    return { ok: true };
  }

  /** NC-Stopp hält Achsen und Spindel an; NC-Start fährt weiter. */
  ncStop(): void {
    this.run?.stop();
    if (this.run?.state === 'stopp') this.stopSpindle();
    this.jogKey = null;
  }

  /** Reset: Spindel aus, Not-Aus lösen bzw. das angehaltene Programm abbrechen. */
  reset(): CommandResult {
    const wasOn = this.spindle.on;
    this.emergency = false;
    this.jogKey = null;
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
    this.emergency = true;
    this.jogKey = null;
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
    this.probeOut = false;
    if (this.mode === 'JOG') this.stopSpindle();
    if (this.run?.state === 'laeuft' && !this.released) {
      this.ncStop();
      this.say('Beim Einfahren bleibt man an der Maschine: Das Programm wurde angehalten. NC-Start fährt weiter.', 'warnung');
    }
  }

  /** Programm ohne Bediener um dt Sekunden Maschinenzeit weiterlaufen lassen. */
  runUnattended(dt: number): void {
    if (dt <= 0 || this.crash || this.emergency || this.mode !== 'AUTO') return;
    this.cutAge += dt;
    this.updateRun(dt, true);
  }

  private updateRun(dt: number, unattended = false): void {
    const run = this.run;
    if (!run || run.state !== 'laeuft') return;
    const before = run.removed;
    const minutesBefore = run.minutes;
    run.advance(dt, {
      override: this.override,
      single: unattended ? 'aus' : this.single,
      tempo: unattended ? 1 : this.tempo,
      fastRapids: this.released,
    });
    if (run.minutes > minutesBefore) this.onTime(run.minutes - minutesBefore);
    if (run.toolId) this.toolId = run.toolId;
    if (run.cut) {
      this.cut = run.cut;
      this.cutAge = 0;
    }
    this.chips += run.removed - before;
    this.dropLoose(run);
    const move = run.currentMove;
    this.spindle = { on: true, dir: 'M3', rpm: run.cut?.rpm ?? (this.spindle.rpm || (move?.speedMode === 'S' ? move.speed : 1500)) };
    const state = run.state as ProgramRun['state'];
    if (state === 'fertig') {
      this.parkAtRun(run);
      this.closeRun(run, 'gelaufen');
      if (this.clamp) this.clamp.finished = true;
      const stuck = !this.fallen && this.clamp !== null && !canPullOut(this.clamp);
      const where = this.fallen ? 'aus den Spänen' : 'aus dem Futter';
      const worst = [...run.overloads.values()].sort((a, b) => b.load - a.load)[0];
      if (worst) this.say(`Programm fertig, aber es flogen Funken. ${this.describeOverload(worst)}. Das kostet Standzeit.`, 'warnung');
      else if (stuck) this.say('Programm fertig, aber das Teil hängt noch an der Stange. Ergänze den Abstich und starte noch einmal, oder öffne die Tür und säg es ab.', 'warnung');
      else this.say(`Programm fertig. Öffne die Tür und nimm das Teil ${where}.`, 'gut');
    } else if (state === 'crash' && run.crash) {
      this.parkAtRun(run);
      this.closeRun(run, 'mit Crash');
      const c = run.crash;
      this.raiseCrash(c.kind, c.point, c.stepIndex, c.toolId, c.rapid || c.kind === 'futter' ? c.override : 1);
    }
  }

  /**
   * Was nicht mehr am Futter hängt, fällt herunter: beim Abstechen das Teil, sonst ein
   * abgetrennter Ring oder Deckel, der zu den Spänen zählt.
   */
  private dropLoose(run: ProgramRun): void {
    const clamp = this.clamp;
    if (!clamp) return;
    clamp.stock.breakNecks(NECK_RADIUS);
    const pieces = clamp.stock.pieces();
    if (pieces.length < 2) return;
    // Im Zeitraffer kann der Abstich schon vorbei sein: dann zählt, ob er gelaufen ist
    const reached = run.state === 'fertig' || run.stepIndex < 0 ? Number.POSITIVE_INFINITY : run.stepIndex;
    const parted = run.config.program.steps.some((step, i) => i <= reached && step.kind === 'stechen' && step.operation === 'abstechen');
    const parting = parted && !clamp.remainder && !this.fallen;
    const loose = pieces.slice(1);
    if (parting) {
      const part = loose.reduce((a, b) => (b.last - b.first > a.last - a.first ? b : a));
      const made = clamp.stock.section(part.first, part.last);
      this.fallen = { stock: made.shifted(-made.zEnd), z: clamp.stock.zAt(part.first) };
      clamp.remainder = true;
    } else {
      this.chips += 4;
      this.say('Ein abgetrenntes Stück ist in die Späne gefallen. Das Rohteil stand wohl weiter heraus als im Programm.', 'info');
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
      eilgang: 'revolver', futter: 'futter', halter: 'halter', tiefe: 'halter', bruch: 'platte', spindel: 'platte', stillstand: 'platte', drehrichtung: 'platte', vorschub: 'platte',
    };
    let index = DAMAGE_ORDER.indexOf(base[kind]);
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
    };
    this.stopSpindle();
    this.cut = null;
    this.crash = {
      kind,
      level,
      euros: damage.euros * LEARN_MODE.costFactor,
      minutes: damage.minutes * LEARN_MODE.costFactor,
      timeText: damage.timeText,
      title: stepIndex >= 0 ? `${this.stepName(stepIndex, toolId)}: ${titles[kind]}` : titles[kind],
      explanation: this.mode === 'AUTO' ? this.explain(kind, toolId) : this.explainJog(kind),
      stepIndex,
      toolId,
      point,
      loss: !toolId ? null : level === 'platte' && findTool(this.toolTable, toolId)?.kind !== 'bohrer' ? 'platte' : 'werkzeug',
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
    const front = stock?.materialFront();
    if (!this.job || front === null || front === undefined) return 0;
    return front - this.offsetZ - this.job.program.header.ZA;
  }

  get canTimeTravel(): boolean {
    return this.crash !== null && this.timeTravels > 0;
  }

  /** Lernmodus: den Crash rückgängig machen. */
  timeTravel(): CommandResult {
    if (!this.crash) return { ok: true };
    if (this.timeTravels <= 0) return { ok: false, message: 'Keine Zeitreise mehr übrig.' };
    this.timeTravels--;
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
    this.say(`Zeitreise: Alles ist wie vor dem Crash. Noch ${this.timeTravels} übrig.`, 'info');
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
    const severe = DAMAGE_ORDER.indexOf(crash.level) >= DAMAGE_ORDER.indexOf('revolver');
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
    this.say(`${severe ? 'Repariert. Alle Werkzeuge müssen neu vermessen werden.' : 'Aufgeräumt, das Rohteil ist Ausschuss.'} ${lost}`, 'warnung');
  }
}
