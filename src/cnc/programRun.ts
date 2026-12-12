import { formatDecimal } from '../core/decimal';
import { HALT_MINUTES } from '../data/setupCosts';
import type { MachineData } from '../data/machines';
import type { MaterialData } from '../data/materials';
import { cuttingPower, cuttingSpeed } from './formulas';
import type { Program } from './program';
import { CRASH_DEPTH, cuttingDiameter, effectiveRpm, feedRateAt, rapidMoveTime, spanJam } from './simulator';
import { collides, sweepMove, type StockProfile } from './stock';
import { overhangFactor } from './toolOverhang';
import { roughnessRa, surfaceSpeed } from './surface';
import { buildToolShape, type ToolShape } from './toolShape';
import { generateToolpath, type Move, type PathPoint } from './toolpath';
import type { ToolEntry } from './toolTable';
import { taylorConstants, wearIncrement } from './wear';

/**
 * Programmlauf an der wirklichen Maschine. Anders als die Simulation fährt er das
 * Werkzeug dorthin, wo es mit den eingetragenen Werkzeuglängen und dem Nullpunkt
 * WIRKLICH landet. Crashs und Maßfehler entstehen dadurch von selbst.
 *
 * Positionen: „wks“ = wie programmiert, „phys“ = Maschinenkoordinaten (z = 0 an den Backen).
 * Beide beschreiben den Mittelpunkt der Schneidenrundung.
 */

export type RunState = 'bereit' | 'laeuft' | 'halt' | 'stopp' | 'fertig' | 'crash';
/** aus = durchlaufen, satz = Halt 1 (jede Bewegung), schritt = Halt 2 (Prüfpunkt und jeder Zyklus) */
export type SingleBlock = 'aus' | 'schritt' | 'satz';
export type HaltKind = 'pruefpunkt' | 'schritt' | 'satz';
export type CrashKind = 'eilgang' | 'futter' | 'halter' | 'tiefe' | 'bruch' | 'spindel' | 'stillstand' | 'drehrichtung' | 'vorschub' | 'spaene';

export interface RunCrash {
  kind: CrashKind;
  stepIndex: number;
  toolId: string | null;
  point: PathPoint;
  /** Stellung des Vorschubreglers beim Crash (1 = 100 %) */
  override: number;
  rapid: boolean;
  /** true: Nicht die Schneide, sondern die Werkzeugaufnahme ist angestoßen */
  block: boolean;
}

/** Was die Schneide gerade tut (für Späne, Funken und Anzeige) */
export interface CutInfo {
  toolId: string;
  /** Spanstelle in Maschinenkoordinaten */
  point: PathPoint;
  ap: number;
  vc: number;
  rpm: number;
  power: number;
  /** Auslastung: 1 = Grenze, darüber fliegen Funken */
  load: number;
  reason: string;
  /** Wert und Grenze, z. B. „ap 4,6 mm, erlaubt 4 mm“ */
  detail: string;
}

/** Überlastung in einem Arbeitsschritt (schlimmste Stelle) */
export interface Overload {
  stepIndex: number;
  toolId: string;
  load: number;
  reason: string;
  detail: string;
}

export interface RunOptions {
  override: number;
  single: SingleBlock;
  /** Zeitraffer, wirkt im Vorschub und beim Werkzeugwechsel */
  tempo: number;
  /** freigegebenes Programm: Zeitraffer auch im Eilgang */
  fastRapids?: boolean;
}

/** Ab dieser Auslastung bricht die Schneide sofort (Schnitttiefe oder Vorschub). */
export const BREAK_LOAD = 1.6;
/** Ab dieser Überlast bleibt die Spindel stehen. */
export const STALL_LOAD = 1.3;
/** Ab dieser Auslastung fliegen Funken und der Schritt gilt als überlastet. */
export const SPARK_LOAD = 1.02;
/** Die Schnitttiefe wird über diesen Weg (mm) gemittelt, damit kurze Berührungen einer Schulter nicht zählen. */
const AP_WINDOW = 0.8;
/** Restweg in mm (radial bzw. in Z), bei dem der Prüfpunkt anhält */
export const CHECK_DISTANCE = 10;

const lerp = (a: PathPoint, b: PathPoint, t: number): PathPoint => ({ z: a.z + (b.z - a.z) * t, r: a.r + (b.r - a.r) * t });
const dist = (a: PathPoint, b: PathPoint) => Math.hypot(b.z - a.z, b.r - a.r);

export interface RunConfig {
  program: Program;
  tools: ReadonlyMap<string, ToolEntry>;
  machine: MachineData;
  material: MaterialData;
  stock: StockProfile;
  jaws: StockProfile;
  /** Verschiebung wks → phys je Werkzeug (Nullpunkt, Längenfehler, Verschleiß) */
  shiftOf(tool: ToolEntry): PathPoint;
  /** Werkzeug und Lage, aus der gestartet wird (null = kein Werkzeug eingewechselt) */
  start: { toolId: string; phys: PathPoint } | null;
  /** Ausspannlänge geteilt durch Durchmesser (Rattern) */
  overhang?: number;
  /** Wirkung des Kühlschmierstoffs: Faktoren auf Verschleiß und Rauheit (1 = gut) */
  coolant?: { wear: number; roughness: number };
  /** Steckt das Werkzeug im Revolver? Sonst hält das Programm beim Wechsel an. Fehlt die Angabe, ist alles da. */
  inRevolver?(toolId: string): boolean;
}

interface RunMove extends Move {
  physFrom: PathPoint;
  physTo: PathPoint;
}

/** Auslastung der Schneide: größter Anteil an einer Grenze. */
export function cutLoad(
  tool: ToolEntry,
  material: MaterialData,
  machine: MachineData,
  cut: { ap: number; feed: number; vc: number; power: number },
): { load: number; reason: string; detail: string; mechanical: number; spindle: number } {
  const range = tool.cuttingMaterial === 'HM' ? material.vcCarbide : material.vcHss;
  const f = (v: number, digits = 1) => formatDecimal(v, digits);
  const ratios: [number, string, string][] = [
    [
      range ? cut.vc / range[1] : 2,
      'Schnittgeschwindigkeit zu hoch',
      range ? `vc ${f(cut.vc, 0)} m/min, erlaubt ${range[1]}` : `${tool.cuttingMaterial} ist für ${material.name} ungeeignet`,
    ],
    [cut.feed / tool.feedRange[1], 'Vorschub zu hoch', `F ${f(cut.feed, 2)} mm/U, erlaubt ${f(tool.feedRange[1], 2)}`],
    [cut.ap / tool.maxDepth, 'Schnitttiefe zu groß', `ap ${f(cut.ap)} mm, erlaubt ${f(tool.maxDepth)}`],
    [cut.power / machine.powerKw, 'Spindel überlastet', `Pc ${f(cut.power)} kW, die Maschine hat ${f(machine.powerKw)}`],
  ];
  const long = overhangFactor(tool);
  if (long > 1) {
    // zu weit ausgespannt: Vorschub und Schnitttiefe belasten das Werkzeug stärker
    for (const i of [1, 2]) {
      const r = ratios[i]!;
      ratios[i] = [r[0] * long, r[0] > 1 ? r[1] : 'Werkzeug zu weit ausgespannt', r[0] > 1 ? r[2] : `${f(tool.overhang, 0)} mm ausgespannt, ${r[2]}`];
    }
  }
  const [load, reason, detail] = ratios.reduce((worst, r) => (r[0] > worst[0] ? r : worst));
  return { load, reason, detail, mechanical: Math.max(ratios[1]![0], ratios[2]![0]), spindle: ratios[3]![0] };
}

/** Berührt der Werkzeugweg das Werkstück oder die Backen überhaupt? (schnelle Vorprüfung) */
export function mayTouch(from: PathPoint, to: PathPoint, shape: ToolShape, frontZ: number, maxR: number): boolean {
  let left = -shape.noseRadius;
  for (const p of shape.cutting) left = Math.min(left, p.z);
  for (const p of shape.block ?? []) left = Math.min(left, p.z);
  return Math.min(from.r, to.r) - shape.noseRadius <= maxR + 0.01 && Math.min(from.z, to.z) + left <= frontZ + 0.01;
}

export class ProgramRun {
  state: RunState = 'bereit';
  halt: HaltKind | null = null;
  crash: RunCrash | null = null;
  moveIndex = 0;
  /** Laufzeit in min (ohne Halte) */
  minutes = 0;
  halts = 0;
  cut: CutInfo | null = null;
  /** überlastete Arbeitsschritte mit der schlimmsten Stelle */
  readonly overloads = new Map<number, Overload>();
  /** bisher zerspante Fläche im Z-R-Schnitt, mm² */
  removed = 0;
  /** zerspantes Volumen in mm³ (Fläche im Halbschnitt mal Umfang an der Schneide, Näherung) */
  removedVolume = 0;
  /** Restdauer des laufenden Werkzeugwechsels in s */
  toolChangeLeft: number | null = null;
  /** Werkzeug, das beim Wechsel nicht im Revolver war: Das Programm steht und muss abgebrochen werden. */
  missingTool: string | null = null;
  readonly moves: RunMove[] = [];
  readonly shapes = new Map<string, ToolShape>();
  /** Verschleiß, der in diesem Lauf dazukommt */
  readonly wearAdded = new Map<string, { minutes: number; wear: number }>();
  private progress = 0;
  private blockHit = false;
  private readonly changeBefore = new Set<number>();
  private readonly changesDone = new Set<number>();
  /** Prüfpunkte: Bewegung → zurückgelegter Weg, bei dem gehalten wird */
  private readonly checkpoints = new Map<number, number>();
  private readonly checkpointsDone = new Set<number>();
  private haltedBefore = -1;
  /** Abtrag der letzten AP_WINDOW Millimeter der laufenden Bewegung */
  private recent: { move: number; pieces: { step: number; area: number }[] } = { move: -1, pieces: [] };

  constructor(readonly config: RunConfig) {
    const { program, tools, start } = config;
    const path = generateToolpath(program, tools);
    const h = program.header;
    const shifts = new Map<string, PathPoint>();
    const shift = (toolId: string | null): PathPoint => {
      const tool = toolId ? tools.get(toolId) : undefined;
      if (!tool) return { z: 0, r: 0 };
      let s = shifts.get(tool.id);
      if (!s) {
        s = config.shiftOf(tool);
        shifts.set(tool.id, s);
        this.shapes.set(tool.id, buildToolShape(tool));
      }
      return s;
    };

    // Anfahrt aus der aktuellen Lage zum Werkzeugwechselpunkt: erst X nach außen, dann Z
    if (start) {
      const tool = tools.get(start.toolId);
      const s = shift(start.toolId);
      let from = { z: start.phys.z - s.z, r: start.phys.r - s.r };
      const rT = h.XT / 2;
      const targets = [
        { z: from.z, r: Math.max(from.r, rT) },
        { z: h.ZT, r: Math.max(from.r, rT) },
        { z: h.ZT, r: rT },
      ];
      for (const to of targets) {
        if (dist(from, to) < 1e-6) continue;
        this.moves.push({
          type: 'eilgang', from, to, stepIndex: -1, toolId: start.toolId, noseRadius: tool?.noseRadius ?? 0,
          feed: 0, speedMode: 'V', speed: 0,
          physFrom: { z: from.z + s.z, r: from.r + s.r }, physTo: { z: to.z + s.z, r: to.r + s.r },
        });
        from = to;
      }
    }
    const lead = this.moves.length;
    for (const move of path.moves) {
      const s = shift(move.toolId);
      this.moves.push({
        ...move,
        physFrom: { z: move.from.z + s.z, r: move.from.r + s.r },
        physTo: { z: move.to.z + s.z, r: move.to.r + s.r },
      });
    }
    for (const change of path.toolChanges) {
      const index = change.beforeMove + lead;
      // Steckt das erste Werkzeug schon in Arbeitsstellung, wird nicht gewechselt
      if (!(change.beforeMove === 0 && start?.toolId === change.toolId)) this.changeBefore.add(index);
      this.addCheckpoint(index);
    }
  }

  /** Prüfpunkt auf der letzten langen Zustellbewegung in X vor dem ersten Span des Werkzeugs */
  private addCheckpoint(index: number): void {
    let feed = index;
    while (feed < this.moves.length && this.moves[feed]!.type !== 'vorschub') feed++;
    let best = -1;
    for (let i = index; i < feed; i++) {
      const m = this.moves[i]!;
      if (m.to.r < m.from.r - 1e-6 && (best < 0 || dist(m.from, m.to) > dist(this.moves[best]!.from, this.moves[best]!.to))) best = i;
    }
    if (best < 0) best = feed - 1;
    if (best < index) return;
    const m = this.moves[best]!;
    this.checkpoints.set(best, Math.max(0, dist(m.from, m.to) - CHECK_DISTANCE));
  }

  get currentMove(): RunMove | undefined {
    return this.moves[Math.min(this.moveIndex, this.moves.length - 1)];
  }

  get toolId(): string | null {
    if (this.missingTool) return this.moveIndex > 0 ? this.moves[this.moveIndex - 1]!.toolId : (this.config.start?.toolId ?? null);
    if (this.toolChangeLeft !== null && this.moveIndex > 0) return this.moves[this.moveIndex - 1]!.toolId;
    return this.currentMove?.toolId ?? null;
  }

  private point(which: 'wks' | 'phys'): PathPoint {
    const move = this.currentMove;
    if (!move) return { z: 0, r: 0 };
    if (this.state === 'fertig') return which === 'wks' ? move.to : move.physTo;
    const length = dist(move.from, move.to);
    const t = length > 0 ? Math.min(1, this.progress / length) : 1;
    return which === 'wks' ? lerp(move.from, move.to, t) : lerp(move.physFrom, move.physTo, t);
  }

  get wks(): PathPoint {
    return this.point('wks');
  }

  get phys(): PathPoint {
    return this.point('phys');
  }

  /** Restweg der laufenden Bewegung (X als Durchmesser) */
  get distanceToGo(): { X: number; Z: number } {
    const move = this.currentMove;
    if (!move || this.state === 'fertig') return { X: 0, Z: 0 };
    const p = this.wks;
    return { X: 2 * (move.to.r - p.r), Z: move.to.z - p.z };
  }

  /** Fortschritt 0 … 1 nach gefahrenen Bewegungen */
  get progressShare(): number {
    if (this.state === 'fertig' || this.moves.length === 0) return 1;
    const move = this.currentMove;
    const length = move ? dist(move.from, move.to) : 0;
    return Math.min(1, (this.moveIndex + (length > 0 ? Math.min(1, this.progress / length) : 0)) / this.moves.length);
  }

  get stepIndex(): number {
    return this.state === 'fertig' ? -1 : (this.currentMove?.stepIndex ?? -1);
  }

  /** NC-Start */
  start(): void {
    if (this.missingTool) return;
    if (this.state !== 'bereit' && this.state !== 'stopp' && this.state !== 'halt') return;
    this.state = 'laeuft';
    this.halt = null;
  }

  /** NC-Stopp */
  stop(): void {
    if (this.state === 'laeuft' || this.state === 'halt') this.state = 'stopp';
    this.cut = null;
  }

  private pause(kind: HaltKind): void {
    this.state = 'halt';
    this.halt = kind;
    this.halts++;
    this.minutes += HALT_MINUTES;
    this.cut = null;
  }

  advance(seconds: number, options: RunOptions): void {
    if (this.state !== 'laeuft') return;
    this.cut = null;
    const { machine, program, stock, jaws } = this.config;
    if (options.override <= 0) return;
    const bounds = { front: stock.materialFront() ?? -1e9, maxR: stock.maxRadius(), jawR: jaws.maxRadius() };
    let budget = seconds;

    while (budget > 1e-9 && this.state === 'laeuft') {
      const move = this.moves[this.moveIndex];
      if (!move) {
        this.state = 'fertig';
        break;
      }

      if (this.progress === 0) {
        // Halt 1: vor jedem neuen Arbeitsschritt (nach einem Werkzeugwechsel übernimmt das der Prüfpunkt)
        const before = this.moves[this.moveIndex - 1];
        if (
          options.single !== 'aus' && before && before.stepIndex >= 0 && move.stepIndex >= 0 &&
          before.stepIndex !== move.stepIndex && !this.changeBefore.has(this.moveIndex) && this.haltedBefore !== this.moveIndex &&
          options.single === 'schritt'
        ) {
          this.haltedBefore = this.moveIndex;
          this.pause('schritt');
          break;
        }
        if (this.changeBefore.has(this.moveIndex) && !this.changesDone.has(this.moveIndex)) {
          // Wie an der echten Steuerung: Das Werkzeug fehlt erst beim Wechsel auf
          const wanted = move.toolId;
          if (this.toolChangeLeft === null && wanted && this.config.inRevolver && !this.config.inRevolver(wanted)) {
            this.missingTool = wanted;
            this.state = 'stopp';
            this.cut = null;
            break;
          }
          this.toolChangeLeft ??= machine.toolChangeSeconds;
          const used = Math.min(this.toolChangeLeft, budget * options.tempo);
          this.toolChangeLeft -= used;
          budget -= used / options.tempo;
          this.minutes += used / 60;
          if (this.toolChangeLeft <= 1e-9) {
            this.changesDone.add(this.moveIndex);
            this.toolChangeLeft = null;
          }
          continue;
        }
      }

      const length = dist(move.from, move.to);
      const checkAt = this.checkpoints.get(this.moveIndex);
      const stopHere = options.single !== 'aus' && checkAt !== undefined && !this.checkpointsDone.has(this.moveIndex);
      const limit = stopHere ? Math.max(checkAt, this.progress) : length;
      const remaining = limit - this.progress;
      const here = this.wks;
      let speed: number;
      let maxStep: number;
      const tempo = move.type === 'vorschub' || options.fastRapids ? options.tempo : 1;
      if (move.type === 'eilgang') {
        const axisTime = rapidMoveTime(move, machine) * 60;
        speed = (axisTime > 0 ? length / axisTime : 1e9) * options.override * tempo;
        maxStep = 2;
      } else {
        speed = (feedRateAt(move, here, program.header.S1, machine) / 60) * options.override * tempo;
        maxStep = 0.25;
      }
      const step = Math.max(0, Math.min(remaining, speed * budget, maxStep));
      const a = lerp(move.physFrom, move.physTo, length > 0 ? this.progress / length : 1);
      const b = lerp(move.physFrom, move.physTo, length > 0 ? (this.progress + step) / length : 1);
      const used = speed > 0 ? step / speed : 0;
      // Zeitraffer läuft nur schneller ab, die Maschinenzeit bleibt echt
      this.minutes += (used * tempo) / 60;
      budget -= used;
      this.progress += step;

      const kind = this.collide(move, a, b, bounds);
      if (kind) {
        this.fail(kind, move, b, options.override);
        break;
      }
      if (move.type === 'vorschub' && step > 1e-9 && this.work(move, here, a, b, step, bounds, options.override)) break;

      if (stopHere && this.progress >= limit - 1e-9) {
        this.checkpointsDone.add(this.moveIndex);
        this.pause('pruefpunkt');
        break;
      }
      if (this.progress >= length - 1e-9) {
        if (this.moveIndex >= this.moves.length - 1) {
          this.state = 'fertig';
          this.cut = null;
          break;
        }
        this.moveIndex++;
        this.progress = 0;
        if (options.single === 'satz') {
          this.pause('satz');
          break;
        }
      }
    }
  }

  private collide(move: RunMove, a: PathPoint, b: PathPoint, bounds: { front: number; maxR: number; jawR: number }): CrashKind | null {
    const shape = move.toolId ? this.shapes.get(move.toolId) : undefined;
    if (!shape) return null;
    const { stock, jaws } = this.config;
    if (mayTouch(a, b, shape, 0, bounds.jawR)) {
      const hit = jaws.sweep(a, b, shape, false);
      if (collides(hit, CRASH_DEPTH)) {
        this.blockHit = hit.maxDepth <= CRASH_DEPTH && hit.bodyContact <= CRASH_DEPTH;
        return 'futter';
      }
    }
    if (move.type === 'eilgang' && mayTouch(a, b, shape, bounds.front, bounds.maxR)) {
      const hit = stock.sweep(a, b, shape, false);
      if (hit.maxDepth > CRASH_DEPTH || hit.bodyContact > CRASH_DEPTH) return 'eilgang';
      if (hit.blockContact > CRASH_DEPTH) {
        this.blockHit = true;
        return 'halter';
      }
    }
    return null;
  }

  /** Vorschubstück: Material abtragen, Auslastung und Verschleiß rechnen. true = Crash. */
  private work(move: RunMove, wks: PathPoint, a: PathPoint, b: PathPoint, step: number, bounds: { front: number; maxR: number }, override: number): boolean {
    const tool = move.toolId ? this.config.tools.get(move.toolId) : undefined;
    const shape = move.toolId ? this.shapes.get(move.toolId) : undefined;
    if (!tool || !shape || !mayTouch(a, b, shape, bounds.front, bounds.maxR)) return false;
    const { stock, machine, material, program } = this.config;
    const ra = this.surfaceOf(move, tool);
    const hit = sweepMove(stock, { from: move.physFrom, ...(move.pitch ? { pitch: move.pitch } : {}) }, a, b, shape, true, ra);
    if (hit.blockContact > CRASH_DEPTH) {
      this.blockHit = true;
      this.fail('halter', move, b, override);
      return true;
    }
    if (hit.bodyContact > CRASH_DEPTH) {
      this.fail('tiefe', move, b, override);
      return true;
    }
    if (hit.removedArea <= 1e-6) return false;
    // Spiralbohrer ohne Innenkühlung: zu tief am Stück, die Späne verklemmen
    const jam = spanJam(move, tool);
    if (jam) {
      const length = Math.abs(move.to.z - move.from.z);
      const t = length > 1e-9 ? Math.abs(wks.z - move.from.z) / length : 1;
      if (t >= jam.t) {
        this.fail('spaene', move, b, override);
        return true;
      }
    }
    this.removed += hit.removedArea;

    const ap = this.averageDepth(step, hit.removedArea);
    const d = Math.max(cuttingDiameter(b, move.noseRadius), 0.5);
    this.removedVolume += hit.removedArea * Math.PI * Math.max(d, 1);
    const rpm = effectiveRpm(move, cuttingDiameter(wks, move.noseRadius), program.header.S1, machine);
    const vc = cuttingSpeed(rpm, move.toolDiameter ?? d);
    // Bohren: Pc = f · vc · D · kc / 240000 (wie Drehen mit ap = D / 4)
    const power = cuttingPower(move.toolDiameter !== undefined ? move.toolDiameter / 4 : ap, move.feed, vc, material.kc);
    const result = cutLoad(tool, material, machine, { ap, feed: move.feed, vc, power });
    this.cut = { toolId: tool.id, point: b, ap, vc, rpm, power, load: result.load, reason: result.reason, detail: result.detail };
    if (result.load > SPARK_LOAD && result.load > (this.overloads.get(move.stepIndex)?.load ?? 0)) {
      this.overloads.set(move.stepIndex, {
        stepIndex: move.stepIndex, toolId: tool.id, load: result.load, reason: result.reason, detail: result.detail,
      });
    }

    const minutes = step / Math.max(1e-6, move.feed * rpm);
    const constants = taylorConstants(material, tool.cuttingMaterial);
    const factor = (result.mechanical > 1 ? result.mechanical ** 4 : 1) * overhangFactor(tool) ** 2 * (this.config.coolant?.wear ?? 1);
    const added = this.wearAdded.get(tool.id) ?? { minutes: 0, wear: 0 };
    added.minutes += minutes;
    added.wear += (constants ? wearIncrement(minutes, vc, constants) : minutes) * factor;
    this.wearAdded.set(tool.id, added);

    if (result.mechanical > BREAK_LOAD || tool.wear + added.wear >= 1) {
      this.fail('bruch', move, b, override);
      return true;
    }
    if (result.spindle > STALL_LOAD) {
      this.fail('spindel', move, b, override);
      return true;
    }
    return false;
  }

  /** Rauheit, die diese Bewegung hinterlässt */
  private surfaceOf(move: RunMove, tool: ToolEntry): number {
    const { machine, material, program } = this.config;
    return roughnessRa({
      feed: move.feed,
      tool,
      material,
      vc: surfaceSpeed(move, (d) => effectiveRpm(move, d, program.header.S1, machine)),
      wear: tool.wear + (this.wearAdded.get(tool.id)?.wear ?? 0),
      overhang: this.config.overhang,
      coolant: this.config.coolant?.roughness,
      toolOverhang: overhangFactor(tool),
    });
  }

  /** Schnitttiefe, gemittelt über die letzten AP_WINDOW Millimeter dieser Bewegung */
  private averageDepth(step: number, area: number): number {
    if (this.recent.move !== this.moveIndex) this.recent = { move: this.moveIndex, pieces: [] };
    const pieces = this.recent.pieces;
    pieces.push({ step, area });
    let length = pieces.reduce((sum, p) => sum + p.step, 0);
    while (pieces.length > 1 && length - pieces[0]!.step >= AP_WINDOW) length -= pieces.shift()!.step;
    return pieces.reduce((sum, p) => sum + p.area, 0) / Math.max(AP_WINDOW, length);
  }

  private fail(kind: CrashKind, move: RunMove, point: PathPoint, override: number): void {
    this.state = 'crash';
    this.cut = null;
    this.crash = { kind, stepIndex: move.stepIndex, toolId: move.toolId, point, override, rapid: move.type === 'eilgang', block: this.blockHit };
  }

  /**
   * Was wäre passiert, wenn man weitergefahren wäre? Für den Lernerfolg nach NC-Stopp.
   * Rechnet mit einer Kopie, am Werkstück ändert sich nichts.
   */
  predictCrash(): CrashKind | null {
    if (this.state === 'fertig' || this.state === 'crash') return null;
    const stock = this.config.stock.clone();
    const { jaws } = this.config;
    for (let i = this.moveIndex; i < this.moves.length; i++) {
      const move = this.moves[i]!;
      const shape = move.toolId ? this.shapes.get(move.toolId) : undefined;
      if (!shape) continue;
      const a = i === this.moveIndex ? this.phys : move.physFrom;
      const b = move.physTo;
      const jawHit = jaws.sweep(a, b, shape, false);
      if (collides(jawHit, CRASH_DEPTH)) return 'futter';
      const hit = move.type === 'vorschub' ? sweepMove(stock, { from: move.physFrom, ...(move.pitch ? { pitch: move.pitch } : {}) }, a, b, shape, true) : stock.sweep(a, b, shape, false);
      if (move.type === 'eilgang' && (hit.maxDepth > CRASH_DEPTH || hit.bodyContact > CRASH_DEPTH)) return 'eilgang';
      if (hit.blockContact > CRASH_DEPTH) return 'halter';
      if (move.type !== 'vorschub') continue;
      if (hit.bodyContact > CRASH_DEPTH) return 'tiefe';
      const tool = move.toolId ? this.config.tools.get(move.toolId) : undefined;
      if (hit.removedArea > 1e-6 && spanJam(move, tool)) return 'spaene';
      if (!tool || hit.touchedWidth <= 0) continue;
      const alongZ = Math.abs(b.z - a.z) >= Math.abs(b.r - a.r);
      const ap = alongZ ? hit.removedArea / hit.touchedWidth : hit.touchedWidth;
      if (Math.max(ap / tool.maxDepth, move.feed / tool.feedRange[1]) > BREAK_LOAD) return 'bruch';
    }
    return null;
  }
}
