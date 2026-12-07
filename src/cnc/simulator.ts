import { formatDecimal } from '../core/decimal';
import { BAUER_DL180, JAWS, type MachineData } from '../data/machines';
import { findMaterial, type MaterialData } from '../data/materials';
import { TOOL_CATALOG, type ToolCatalog, type ToolData } from '../data/tools';
import { cuttingPower, cuttingSpeed, spindleSpeed, theoreticalRoughness } from './formulas';
import { activeTreatment, edgeCorners } from './edges';
import { hasErrors, isMachining, machiningSteps, validateProgram, type Issue, type Program } from './program';
import { collides, StockProfile, sweepMove } from './stock';
import { ISO_THREAD } from '../data/norms';
import { TAP_SIZES } from '../data/tools';
import { tapTipZ } from './toolpath';
import { overhangFactor } from './toolOverhang';
import { roughnessRa, surfaceSpeed } from './surface';
import { generateToolpath, type Move, type PathPoint, type Toolpath } from './toolpath';
import { buildToolShape, circleShape, cuttingCapacity, type ToolShape } from './toolShape';
import { boringBarGeometry } from '../data/tools';

/**
 * Simulator und Prüfer (Konzept Abschnitt 20, „Der CNC-Kern“ Punkte 3 und 4):
 * fährt die Werkzeugbahn ab, trägt Material ab, erkennt Crashs und
 * berechnet Zeiten und Schnittleistung.
 */

/** Ab dieser Eindringtiefe (mm) gilt ein Eilgang als Crash. */
export const CRASH_DEPTH = 0.001;

export interface Crash {
  /** eilgang = Eilgang ins Material, schnitttiefe = Halter/Plattenrest im Material, spaene = Späne im Bohrloch verklemmt */
  kind: 'eilgang' | 'schnitttiefe' | 'futter' | 'halter' | 'spaene';
  stepIndex: number;
  moveIndex: number;
  /** Mittelpunkt der Schneidenrundung beim ersten Materialkontakt */
  point: PathPoint;
  /** Schnitttiefe, die das Werkzeug hätte nehmen müssen (nur bei kind = schnitttiefe), in mm */
  ap?: number;
  message: string;
  explanation: string;
}

export interface StepStats {
  stepIndex: number;
  /** Hauptzeit: Vorschubbewegungen, in min */
  cuttingTime: number;
  /** Nebenzeit: Eilgänge und Werkzeugwechsel, in min */
  idleTime: number;
  /** größte Schnittleistung in kW */
  maxPower: number;
  /** größte Schnitttiefe ap in mm */
  maxAp: number;
  /** theoretische Rautiefe Rt in µm (nur beim Schlichten) */
  roughness: number | null;
  /** erwarteter Mittenrauwert Ra in µm mit scharfer Schneide */
  ra: number | null;
  /** abgetragene Fläche im Z-R-Schnitt, mm² (0 = nichts zerspant) */
  removedArea: number;
}

export interface SimulationOptions {
  materialId: string;
  tools?: ToolCatalog;
  machine?: MachineData;
  /** Scheibenbreite des Materialmodells in mm */
  dz?: number;
  /** Bereits vorgedrehtes Teil für eine zweite Aufspannung. */
  initialStock?: StockProfile;
  /** Werkzeuge im Revolver (fehlende geben eine Warnung). Fehlt die Angabe, gelten alle Werkzeuge als eingebaut. */
  loadedTools?: ReadonlySet<string>;
}

export interface SimulationResult {
  /** false, wenn die Programmprüfung Fehler gefunden hat (dann wurde nicht simuliert) */
  valid: boolean;
  issues: Issue[];
  toolpath: Toolpath | null;
  /** Dauer jeder Bewegung in min (gleiche Reihenfolge wie toolpath.moves) */
  moveTimes: number[];
  /** Rohteil vor der Bearbeitung */
  blank: StockProfile;
  /** Werkstück nach der Simulation (bei Crash: Stand vor dem Crash) */
  stock: StockProfile;
  crash: Crash | null;
  steps: StepStats[];
  /** Gesamtlaufzeit in min */
  totalTime: number;
}

const fmt = (v: number, digits = 2) => formatDecimal(v, digits);

/** Drehzahl an einem Durchmesser, begrenzt durch S1 und die Maschine. */
export function effectiveRpm(move: Move, diameter: number, s1: number, machine: MachineData): number {
  const limit = Math.min(s1, machine.maxRpm);
  // Abstechen: ab XR nur noch die reduzierte Drehzahl SR, damit das Teil am Ende nicht herumgeschleudert wird
  if (move.reduce && diameter <= move.reduce.diameter + 1e-9) return Math.min(move.reduce.rpm, machine.maxRpm);
  if (move.speedMode === 'S') return Math.min(move.speed, machine.maxRpm);
  // Bohrwerkzeuge in der Mitte: vc gilt am Werkzeug-Ø, die Drehzahl bleibt fest
  const d = move.toolDiameter ?? diameter;
  if (d <= 1e-6) return limit;
  return Math.min(spindleSpeed(move.speed, d), limit);
}

function length(a: PathPoint, b: PathPoint): number {
  return Math.hypot(b.z - a.z, b.r - a.r);
}

function lerp(a: PathPoint, b: PathPoint, t: number): PathPoint {
  return { z: a.z + (b.z - a.z) * t, r: a.r + (b.r - a.r) * t };
}

/** Durchmesser, an dem die Schneide gerade schneidet (für Drehzahl und vc) */
export function cuttingDiameter(point: PathPoint, noseRadius: number): number {
  return 2 * Math.max(0, point.r - noseRadius);
}

/** Realer Vorschub vf = f · n in mm/min an einer Stelle der Bahn. */
export function feedRateAt(move: Move, point: PathPoint, s1: number, machine: MachineData): number {
  return move.feed * effectiveRpm(move, cuttingDiameter(point, move.noseRadius), s1, machine);
}

/** Zeit einer Vorschubbewegung in min; bei konstanter vc ändert sich n mit dem Durchmesser. */
function feedMoveTime(move: Move, s1: number, machine: MachineData, until = 1): number {
  const total = length(move.from, move.to) * until;
  if (total === 0) return 0;
  const end = lerp(move.from, move.to, until);
  const pieces = Math.min(2000, Math.max(1, Math.ceil(total / 0.5)));
  let time = 0;
  for (let i = 0; i < pieces; i++) {
    const mid = lerp(move.from, end, (i + 0.5) / pieces);
    time += total / pieces / feedRateAt(move, mid, s1, machine);
  }
  return time;
}

/** Eilgang: beide Achsen fahren gleichzeitig, die längere bestimmt die Zeit. */
export function rapidMoveTime(move: Move, machine: MachineData): number {
  const axis = Math.max(Math.abs(move.to.z - move.from.z), Math.abs(move.to.r - move.from.r));
  return axis / machine.rapidRate;
}

/** Sucht per Halbierung die Stelle t (0…1) auf der Bewegung, an der zuerst eine Kollision auftritt. */
function findFirstContact(collides: (t: number) => boolean): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (collides(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Außenfasen, die (teilweise) neben dem Werkstück liegen: Sie gehen vom programmierten Durchmesser
 * aus (X0 beim Abspanen, X1 beim Stechen), nicht vom wirklichen.
 */
function edgesInAir(program: Program, stepIndex: number, stock: StockProfile, tools: ToolCatalog): Issue[] {
  const step = program.steps[stepIndex];
  if (!step || (step.kind !== 'abspanen' && step.kind !== 'stechen') || (step.kind === 'abspanen' && step.position === 'innen')) return [];
  const issues: Issue[] = [];
  for (const corner of edgeCorners(step, tools.get(step.tool)?.cuttingWidth ?? 0)) {
    const edge = activeTreatment(step.edges, corner.index);
    if (!edge || corner.kind !== 'outer') continue;
    // die vordere Ecke beim Abspanen entsteht erst in diesem Schritt
    if (step.kind === 'abspanen' && corner.index === 0 && step.X0 > step.X1) continue;
    const here = stock.diameterAt(corner.z + corner.side * (edge.value + 0.3));
    if (here === null || here > 2 * corner.r - 0.1) continue;
    const field = step.kind === 'stechen' || corner.index === 0 ? 'X1' : 'X0';
    const name = edge.mode === 'radius' ? 'Der Radius' : 'Die Fase';
    issues.push({
      severity: 'warnung',
      step: stepIndex,
      field,
      message: `Schritt ${stepIndex + 1}: ${name} an Ecke ${corner.index + 1} liegt in der Luft. Sie beginnt bei ${field} = Ø${fmt(2 * corner.r)}, das Werkstück hat dort nur Ø${fmt(here)}. Setz ${field} auf ${fmt(here)}.`,
    });
  }
  return issues;
}

/** So viel Luft soll vor der Startebene Z0 + SC bleiben: Von Hand gespannt steht das Rohteil ein paar Zehntel anders (mm). */
export const START_CLEARANCE = 1;

/**
 * Bohren und Innendrehen tauchen im Eilgang bis Z0 + SC in Z ein. Steht dort noch ungeplantes Rohteil
 * (Aufmaß ZA) oder nur knapp davor, reicht eine kleine Abweichung beim Spannen für einen Eilgang ins Material.
 */
function startPlaneClearance(program: Program, stepIndex: number, stock: StockProfile): Issue[] {
  const step = program.steps[stepIndex];
  if (!step || !(step.kind === 'bohren' || (step.kind === 'abspanen' && step.position === 'innen'))) return [];
  const front = stock.materialFront();
  if (front === null) return [];
  const start = step.Z0 + program.header.SC;
  const gap = start - front;
  if (gap >= START_CLEARANCE - 1e-9) return [];
  return [{
    severity: 'warnung',
    step: stepIndex,
    field: 'Z0',
    message: `Schritt ${stepIndex + 1}: Die Startebene Z0 + SC = ${fmt(start)} liegt ${gap > 0 ? `nur ${fmt(gap)} mm vor` : 'nicht vor'} dem Material (es steht bis Z ${fmt(front)} vor). ` +
      'Gespannt steht das Rohteil oft ein paar Zehntel anders: Plan zuerst die Stirnseite, oder nimm SC bzw. Z0 größer.',
  }];
}

/**
 * Gewinde mittig: Vor dem Schritt nachsehen, ob das Kernloch groß und tief genug ist. Der Kern des
 * Gewindebohrers ist nur wenig dünner als D1, und die Spitze mit dem Anschnitt fährt 2,5 Gänge tiefer.
 */
function coreHoleCheck(program: Program, stepIndex: number, stock: StockProfile, tools: ToolCatalog): Issue[] {
  const step = program.steps[stepIndex];
  if (step?.kind !== 'gewindebohren') return [];
  const tool = tools.get(step.tool);
  if (tool?.kind !== 'gewindebohrer') return [];
  const d = tool.diameter ?? 8;
  const minimum = d - ISO_THREAD.coreInternal * step.P;
  const tip = tapTipZ(step);
  let narrow: number | null = null;
  for (let z = step.Z0 - 0.05; z > tip; z -= 0.05) {
    const inner = stock.innerRadiusAt(z);
    if (inner === null) continue;
    if (2 * inner < minimum - 0.12) {
      narrow = z;
      break;
    }
  }
  if (narrow === null) return [];
  const core = TAP_SIZES.find((t) => Math.abs(t.d - d) < 1e-9)?.coreDrill ?? Math.round((d - step.P) * 10) / 10;
  const here = 2 * (stock.innerRadiusAt(narrow) ?? 0);
  const shallow = here > minimum - 1;
  return [{
    severity: 'warnung',
    step: stepIndex,
    field: 'Z1',
    message: `Schritt ${stepIndex + 1}: ${shallow ? `Das Kernloch ist zu flach: Bei Z ${fmt(narrow, 1)} ist es zu Ende` : here > 0.1 ? `Das Kernloch ist nur Ø ${fmt(here)}` : 'Es gibt kein Kernloch'}. ` +
      `M${fmt(d)} braucht ein Kernloch Ø ${fmt(core)} (mindestens Ø ${fmt(minimum)}), mit vollem Ø bis Z ${fmt(tip)} und besser 0,5 × P tiefer. Sonst bricht der Gewindebohrer.`,
  }];
}

const NO_TOOL = circleShape(0);

export function simulateProgram(program: Program, options: SimulationOptions): SimulationResult {
  const tools = options.tools ?? TOOL_CATALOG;
  const machine = options.machine ?? BAUER_DL180;
  const material = findMaterial(options.materialId);
  const issues = validateProgram(program, tools, machine);
  const loaded = options.loadedTools;
  if (loaded) {
    machiningSteps(program).forEach(({ step, index }) => {
      if (tools.has(step.tool) && !loaded.has(step.tool)) {
        // Wählen darf man es trotzdem: In AUTO hält das Programm erst beim Werkzeugwechsel an
        issues.push({
          severity: 'warnung',
          step: index,
          field: 'T',
          message: `Schritt ${index + 1}: ${step.tool} liegt im Werkzeugwagen. Lade es vor dem Start unter OFS → Werkzeugliste in den Revolver, sonst hält das Programm beim Werkzeugwechsel an.`,
        });
      }
    });
  }
  const h = program.header;
  const blank = options.initialStock?.clone() ?? StockProfile.fromHeader(h, options.dz);

  if (!material) {
    issues.push({ severity: 'fehler', step: null, field: null, message: `Werkstoff „${options.materialId}“ ist unbekannt.` });
  }
  if (hasErrors(issues) || !material) {
    return { valid: false, issues, toolpath: null, moveTimes: [], blank, stock: blank.clone(), crash: null, steps: [], totalTime: 0 };
  }

  const toolpath = generateToolpath(program, tools);
  const stock = blank.clone();
  const steps: StepStats[] = program.steps.map((step, stepIndex) => {
    const tool = isMachining(step) ? tools.get(step.tool) : undefined;
    return {
      stepIndex,
      cuttingTime: 0,
      idleTime: 0,
      maxPower: 0,
      maxAp: 0,
      roughness: step.kind === 'abspanen' && step.machining === 'schlichten' && tool
        ? theoreticalRoughness(step.F, tool.noseRadius)
        : null,
      ra: null,
      removedArea: 0,
    };
  });
  const moveTimes: number[] = [];
  let overhead = 0;
  let crash: Crash | null = null;
  let checkedStep = -1;
  /** Schritte, in denen schon im Vorschub gefahren wurde (danach ist ein Eilgang-Crash ein Rückzug) */
  const stepHadFeed = new Set<number>();

  const shapes = new Map<string, ToolShape>();
  const shapeFor = (toolId: string | null): ToolShape => {
    const tool = toolId ? tools.get(toolId) : undefined;
    if (!toolId || !tool) return NO_TOOL;
    let shape = shapes.get(toolId);
    if (!shape) {
      shape = buildToolShape(tool);
      shapes.set(toolId, shape);
    }
    return shape;
  };

  // Spannbacken in Programmkoordinaten: Vorderkante bei ZB, gespannt am Rohteil-Ø
  let grip = 0;
  for (let z = h.ZB - JAWS.length; z < h.ZB; z += 0.5) grip = Math.max(grip, blank.diameterAt(z) ?? 0);
  if (grip === 0) grip = h.XA;
  const jaws = new StockProfile(h.ZB - JAWS.length, h.ZB, grip / 2 + JAWS.height, grip / 2, 0.1);

  const toolChangeTime = machine.toolChangeSeconds / 60;
  const changesBeforeMove = new Map(toolpath.toolChanges.map((c) => [c.beforeMove, c]));

  for (let i = 0; i < toolpath.moves.length; i++) {
    const move = toolpath.moves[i];
    if (!move) continue;
    const stats = steps[move.stepIndex];
    if (changesBeforeMove.has(i)) {
      if (stats) stats.idleTime += toolChangeTime;
      else overhead += toolChangeTime;
    }

    if (move.stepIndex >= 0 && move.stepIndex !== checkedStep) {
      checkedStep = move.stepIndex;
      issues.push(...edgesInAir(program, checkedStep, stock, tools));
      issues.push(...startPlaneClearance(program, checkedStep, stock));
      issues.push(...coreHoleCheck(program, checkedStep, stock, tools));
    }
    const shape = shapeFor(move.toolId);
    const where = move.stepIndex >= 0 ? `in Schritt ${move.stepIndex + 1}` : 'beim Rückweg zum Werkzeugwechselpunkt';

    // Spannbacken und Werkzeugaufnahme: gilt für Eilgang und Vorschub
    const full = lerp(move.from, move.to, 1);
    const jawHit = shape.cutting.length > 0 ? jaws.sweep(move.from, full, shape, false) : null;
    const jawCrash = jawHit !== null && collides(jawHit, CRASH_DEPTH);
    const blockCrash = !jawCrash && shape.block !== undefined && stock.sweep(move.from, full, shape, false).blockContact > CRASH_DEPTH;
    if (jawCrash || blockCrash) {
      const t = findFirstContact((s) => {
        const to = lerp(move.from, move.to, s);
        return jawCrash ? collides(jaws.sweep(move.from, to, shape, false), CRASH_DEPTH) : stock.sweep(move.from, to, shape, false).blockContact > CRASH_DEPTH;
      });
      const tool = move.toolId ? tools.get(move.toolId) : undefined;
      const onlyBlock = blockCrash || (jawHit !== null && jawHit.maxDepth <= CRASH_DEPTH && jawHit.bodyContact <= CRASH_DEPTH);
      crash = {
        kind: jawCrash ? 'futter' : 'halter',
        stepIndex: move.stepIndex,
        moveIndex: i,
        point: lerp(move.from, move.to, t),
        message: jawCrash ? `Crash! ${onlyBlock ? 'Werkzeughalter' : 'Werkzeug'} in den Spannbacken ${where}.` : `Crash! Werkzeughalter am Werkstück ${where}.`,
        explanation: onlyBlock
          ? explainHolder(tool, jawCrash ? 'die Spannbacken' : 'das Werkstück')
          : `Das Werkzeug fährt in die Backen. Die Backen beginnen bei ZB = ${fmt(h.ZB)}, Aufmaß und Schneidenbreite brauchen Platz davor.`,
      };
      moveTimes.push((move.type === 'eilgang' ? rapidMoveTime(move, machine) : feedMoveTime(move, h.S1, machine)) * t);
      break;
    }

    if (move.type === 'eilgang') {
      const touches = (t: number) => {
        const hit = stock.sweep(move.from, lerp(move.from, move.to, t), shape, false);
        return hit.maxDepth > CRASH_DEPTH || hit.bodyContact > CRASH_DEPTH;
      };
      if (touches(1)) {
        const t = findFirstContact(touches);
        crash = {
          kind: 'eilgang',
          stepIndex: move.stepIndex,
          moveIndex: i,
          point: lerp(move.from, move.to, t),
          message: `Crash! Eilgang ins Material ${where}.`,
          explanation: explainRapidCrash(program, move.stepIndex, stepHadFeed.has(move.stepIndex), stock),
        };
        moveTimes.push(rapidMoveTime(move, machine) * t);
        break;
      }
      const t = rapidMoveTime(move, machine);
      moveTimes.push(t);
      if (stats) stats.idleTime += t;
      else overhead += t;
      continue;
    }

    // Vorschubbewegung: Fahren Plattenrest oder Halter ins Material, ist die Schnitttiefe zu groß
    const bodyHits = (t: number) => sweepMove(stock, move, move.from, lerp(move.from, move.to, t), shape, false).bodyContact > CRASH_DEPTH;
    if (bodyHits(1)) {
      const t = findFirstContact(bodyHits);
      const point = lerp(move.from, move.to, t);
      sweepMove(stock, move, move.from, point, shape, true);
      const tool = move.toolId ? tools.get(move.toolId) : undefined;
      const ap = depthAhead(stock, move, point);
      crash = {
        kind: 'schnitttiefe',
        stepIndex: move.stepIndex,
        moveIndex: i,
        point,
        ap,
        ...explainDepthCrash(program, move, tool, shape, ap, stock),
      };
      const partial = feedMoveTime(move, h.S1, machine, t);
      moveTimes.push(partial);
      if (stats) stats.cuttingTime += partial;
      break;
    }

    // Spiralbohrer ohne Innenkühlung: Zu tief am Stück gebohrt, verklemmen die Späne in den Spannuten
    const jam = spanJam(move, move.toolId ? tools.get(move.toolId) : undefined);
    if (jam !== null) {
      const t = jam.t;
      const point = lerp(move.from, move.to, t);
      const beyond = stock.sweep(point, move.to, shape, false).removedArea > 1e-6;
      if (beyond) {
        stock.sweep(move.from, point, shape, true);
        const step = program.steps[move.stepIndex];
        crash = {
          kind: 'spaene',
          stepIndex: move.stepIndex,
          moveIndex: i,
          point,
          message: `Crash! Späne verklemmt ${where}: der Bohrer ist abgebrochen.`,
          explanation: explainJam(jam.tool, step?.kind === 'bohren' ? step.peck : 'entspaenen'),
        };
        const partial = feedMoveTime(move, h.S1, machine, t);
        moveTimes.push(partial);
        if (stats) stats.cuttingTime += partial;
        break;
      }
    }

    stepHadFeed.add(move.stepIndex);
    const cutter = move.toolId ? tools.get(move.toolId) : undefined;
    const ra = cutter
      ? roughnessRa({ feed: move.feed, tool: cutter, material, toolOverhang: overhangFactor(cutter), vc: surfaceSpeed(move, (d) => effectiveRpm(move, d, h.S1, machine)) })
      : null;
    const hit = sweepMove(stock, move, move.from, move.to, shape, true, ra);
    // beim Planen bleibt der Butzen vom Abstechen nicht in der Luft hängen
    if (hit.removedArea > 1e-6 && program.steps[move.stepIndex]?.kind === 'abspanen') stock.dropLoose();
    if (stats && ra !== null && hit.removedArea > 1e-6) stats.ra = Math.max(stats.ra ?? 0, ra);
    const t = feedMoveTime(move, h.S1, machine);
    moveTimes.push(t);
    if (!stats) {
      overhead += t;
      continue;
    }
    stats.cuttingTime += t;
    stats.removedArea += hit.removedArea;

    if (hit.removedArea > 1e-6) {
      // Schnitttiefe ap: beim Längsdrehen die mittlere radiale Tiefe, beim Plandrehen die Breite in Z
      const alongZ = Math.abs(move.to.z - move.from.z) >= Math.abs(move.to.r - move.from.r);
      const ap = alongZ ? hit.removedArea / hit.touchedWidth : hit.touchedWidth;
      const outerDiameter = move.toolDiameter ?? 2 * Math.max(0, Math.max(move.from.r, move.to.r) - move.noseRadius);
      const vc = cuttingSpeed(effectiveRpm(move, outerDiameter, h.S1, machine), outerDiameter);
      stats.maxAp = Math.max(stats.maxAp, ap);
      // Bohren: Pc = f · vc · D · kc / 240000, also wie Drehen mit ap = D / 4
      const powerAp = move.toolDiameter !== undefined ? move.toolDiameter / 4 : ap;
      stats.maxPower = Math.max(stats.maxPower, cuttingPower(powerAp, move.feed, vc, material.kc));
    }
  }

  const crashed: Crash | null = crash;
  if (crashed) {
    issues.push({ severity: 'fehler', step: crashed.stepIndex >= 0 ? crashed.stepIndex : null, field: 'Z0', message: crashed.message });
  }
  // Schritte ab dem Crash wurden nicht mehr gefahren, also auch nicht bewerten
  const ranSteps = crashed ? steps.filter((s) => crashed.stepIndex < 0 || s.stepIndex < crashed.stepIndex) : steps;
  addStepChecks(program, ranSteps, tools, machine, material, issues);

  const totalTime = steps.reduce((sum, s) => sum + s.cuttingTime + s.idleTime, overhead);
  return { valid: true, issues, toolpath, moveTimes, blank, stock, crash, steps, totalTime };
}

/** Prüfungen je Schritt, die erst nach der Simulation möglich sind. */
function addStepChecks(
  program: Program,
  steps: StepStats[],
  tools: ToolCatalog,
  machine: MachineData,
  material: MaterialData,
  issues: Issue[],
): void {
  for (const stats of steps) {
    const step = program.steps[stats.stepIndex];
    if (!step || !isMachining(step)) continue;
    const tool = tools.get(step.tool);
    if (!tool) continue;
    const nr = `Schritt ${stats.stepIndex + 1}`;

    if (step.kind === 'stechen') {
      if (stats.removedArea < 1e-6) {
        issues.push({
          severity: 'hinweis',
          step: stats.stepIndex,
          field: 'X1',
          message: `${nr} hat kein Material zerspant. Stimmen X1, X2 und Z0?`,
        });
      }
      continue;
    }

    if (stats.maxPower > machine.powerKw) {
      issues.push({
        severity: 'warnung',
        step: stats.stepIndex,
        field: 'D',
        message: `${nr}: Spindel überlastet! Pc = ${fmt(stats.maxPower, 1)} kW, die Maschine hat nur ${fmt(machine.powerKw, 1)} kW. Weniger Zustellung D oder Vorschub F.`,
      });
    }
    if (stats.maxAp > tool.maxDepth + 0.01) {
      issues.push({
        severity: 'warnung',
        step: stats.stepIndex,
        field: 'D',
        message: `${nr}: Schnitttiefe ap = ${fmt(stats.maxAp)} mm ist zu groß für ${tool.id} (max. ${fmt(tool.maxDepth)} mm).`,
      });
    }

    const base = tool.cuttingMaterial === 'HM' ? material.vcCarbide : material.vcHss;
    // Stechen und Abstechen: schmale Schneide, schlechte Spanabfuhr – man nimmt etwa 70 % der Drehwerte
    const range = base && tool.kind === 'abstecher' ? ([Math.round(base[0] * 0.7), Math.round(base[1] * 0.7)] as const) : base;
    if (step.speedMode === 'V' && range) {
      if (step.speed > range[1]) {
        issues.push({
          severity: 'warnung',
          step: stats.stepIndex,
          field: 'V',
          message: `${nr}: vc = ${step.speed} m/min ist für ${material.name} zu hoch (Richtwert ${range[0]}–${range[1]}). Die Schneide verschleißt schnell.`,
        });
      } else if (step.speed < range[0]) {
        issues.push({
          severity: 'hinweis',
          step: stats.stepIndex,
          field: 'V',
          message: `${nr}: vc = ${step.speed} m/min ist für ${material.name} eher niedrig (Richtwert ${range[0]}–${range[1]}). Die Oberfläche kann schlechter werden.`,
        });
      }
    }

    if (stats.removedArea < 1e-6) {
      issues.push({
        severity: 'hinweis',
        step: stats.stepIndex,
        field: 'X0',
        message: `${nr} hat kein Material zerspant. Stimmen X0, Z0, X1 und Z1?`,
      });
    }
  }
}

// ------------------------------------------------------------ Späne beim Bohren

/**
 * Stelle t (0 … 1) einer Bohrbewegung, an der die am Stück gebohrte Tiefe die Grenze des Spiralbohrers
 * überschreitet (ohne Innenkühlung etwa 3 × Ø). null = alles in Ordnung.
 */
export function spanJam(move: Move, tool: ToolData | undefined): { t: number; tool: ToolData } | null {
  if (!tool || tool.kind !== 'bohrer' || move.type !== 'vorschub' || move.chipsTo === undefined || move.chipsFrom === undefined) return null;
  const limit = tool.maxDepth;
  if (move.chipsTo <= limit + 1e-6) return null;
  const span = move.chipsTo - move.chipsFrom;
  const t = span <= 1e-9 ? 0 : Math.min(1, Math.max(0, (limit - move.chipsFrom) / span));
  return { t, tool };
}

export function explainJam(tool: ToolData, peck: 'entspaenen' | 'spanbruch'): string {
  const limit = fmt(tool.maxDepth, 0);
  return (
    `${tool.id} hat keine Innenkühlung: Die Späne kommen nur bis etwa ${limit} mm Tiefe (3 × Ø) von allein durch die Spannuten heraus, ` +
    `dann verklemmen sie und der Bohrer bricht. ` +
    (peck === 'spanbruch'
      ? 'Spanbruch bricht die Späne nur, aus dem Loch holt sie erst das Entspänen. '
      : '') +
    `Stell eine Zustellung D von höchstens ${limit} mm ein und wähle Entspänen.`
  );
}

// ------------------------------------------------------------ Crash-Erklärungen

/** Wie tief hätte die Schneide an der Crashstelle schneiden müssen? (mm) */
function depthAhead(stock: StockProfile, move: Move, p: PathPoint): number {
  const rho = move.noseRadius;
  const bottom = p.r - rho;
  const alongZ = Math.abs(move.to.z - move.from.z) >= Math.abs(move.to.r - move.from.r);
  if (alongZ) {
    // Material direkt vor der Schneide (in Fahrtrichtung)
    const dir = Math.sign(move.to.z - move.from.z) || -1;
    const top = stock.outerRadiusAt(p.z + dir * (rho + 0.05));
    return top === null ? 0 : Math.max(0, top - bottom);
  }
  // Plandrehen: Breite des Materials rechts der Planfläche oberhalb der Schneidenecke
  const face = p.z - rho;
  const start = Math.max(0, stock.indexAt(face));
  let last = face;
  for (let k = start; k < stock.count; k++) {
    const segs = stock.intervalsAt(k);
    if (segs.length > 0 && segs[segs.length - 1]! > bottom + 1e-6) last = stock.zAt(k) + stock.dz / 2;
  }
  return Math.max(0, last - face);
}

/** Überschrift und Erklärung für einen Crash durch zu große Schnitttiefe, je nach Ursache. */
function explainDepthCrash(
  program: Program,
  move: Move,
  tool: ToolData | undefined,
  shape: ToolShape,
  ap: number,
  stock: StockProfile,
): { message: string; explanation: string } {
  const stepIndex = move.stepIndex;
  const alongZ = Math.abs(move.to.z - move.from.z) >= Math.abs(move.to.r - move.from.r);
  const capacity = cuttingCapacity(shape);
  const cap = alongZ ? capacity.radial : capacity.axial;
  const where = stepIndex >= 0 ? `in Schritt ${stepIndex + 1}` : '';
  const step = program.steps[stepIndex];
  const edge = tool?.cuttingEdgeLength ?? 0;
  const name = tool?.id ?? 'Das Werkzeug';
  const head =
    (ap > 0 ? `Hier hätte die Platte etwa ${fmt(ap, 1)} mm tief schneiden müssen. ` : '') +
    `${name} schafft mit ${fmt(edge, 1)} mm Schneidenlänge nur etwa ${fmt(cap, 1)} mm ${alongZ ? 'radial' : 'axial'}, dahinter kommen Plattenrest und Halter.`;

  if (!step || !tool || step.kind === 'kontur') {
    return { message: `Crash! Schnitttiefe zu groß ${where}.`, explanation: head };
  }
  if (step.kind === 'bohren') {
    return {
      message: `Crash! Der Schaft von ${tool.id} sitzt im Material ${where}.`,
      explanation: `Hinter der Schneide ist ${tool.id} dünner oder hat keine Schneiden mehr. Bohr höchstens so tief, wie Spannuten bzw. Kegel reichen (${fmt(tool.cuttingEdgeLength, 1)} mm).`,
    };
  }
  if (step.kind === 'stechen') {
    return {
      message: `Crash! Schnitttiefe zu groß ${where}.`,
      explanation: `${head} Prüfe X1, X2 und die Schneidenbreite des Stechwerkzeugs.`,
    };
  }
  if (step.kind === 'gewindebohren') {
    return {
      message: `Crash! Der Gewindebohrer ist abgebrochen ${where}.`,
      explanation: `${tool.id} braucht ein Kernloch mit etwa D − P (M${fmt(tool.diameter ?? 0)}: Ø ${fmt(TAP_SIZES.find((t) => t.d === tool.diameter)?.coreDrill ?? 0)}), und das Loch muss tiefer sein als das Gewinde: Der Anschnitt fährt 2,5 Gänge weiter. Zu klein oder zu flach, und der Gewindebohrer klemmt und bricht.`,
    };
  }
  if (step.kind === 'gewinde') {
    return {
      message: `Crash! Der Gewindedrehmeißel sitzt zu tief im Material ${where}.`,
      explanation: `${head} Prüfe X0 (Nenn-Ø), H1 und die Zahl der Schnitte; vor dem Gewinde muss der Ø fertig gedreht sein.`,
    };
  }
  if (step.kind === 'freistich') {
    return {
      message: `Crash! Zu viel Material am Freistich ${where}.`,
      explanation: step.machining === 'schruppen'
        ? `${head} Prüfe die Zustellung D: Der Ø X0 muss vorher fertig sein, und Z0 ist die Planschulter.`
        : `${head} Beim Schlichten geht der Freistich in einem Schnitt: Der Ø X0 muss vorher fertig sein, und Z0 ist die Planschulter. Ist es zu tief, erst mit „Schruppen“ und Zustellung D vorarbeiten.`,
    };
  }
  if (step.kind === 'konturstechen') {
    return {
      message: step.machining === 'schlichten' ? `Crash! Zu viel Material zum Schlichten der Nut ${where}.` : `Crash! Der Stechmeißel ist überlastet ${where}.`,
      explanation: step.machining === 'schlichten'
        ? `${head} Erst mit „Schruppen“ einstechen und nur wenige Zehntel Aufmaß stehen lassen; beim Schlichten fährt die Schneide auch seitlich an den Flanken.`
        : `${head} Prüfe XA (Rohteil-Ø) und die Tiefe je Stich D; ein Stechmeißel verträgt seitlich kaum Last.`,
    };
  }
  if (step.kind === 'konturabspanen') {
    return {
      message: step.machining === 'schlichten' ? `Crash! Zu viel Material zum Schlichten der Kontur ${where}.` : `Crash! Zustellung zu groß an der Kontur ${where}.`,
      explanation: step.machining === 'schlichten'
        ? `${head} Erst die Kontur schruppen und nur wenige Zehntel Aufmaß stehen lassen.`
        : `${head} Prüfe XA (Rohteil-Ø) und die Zustellung D (höchstens ${fmt(tool.maxDepth)} mm für ${tool.id}).`,
    };
  }
  if (step.position === 'innen' && step.X0 + 1e-9 < boringBarGeometry(tool.diameter ?? 8).minBore) {
    return {
      message: `Crash! Der Schaft der Bohrstange stößt in der Bohrung an ${where}.`,
      explanation:
        `${tool.id} passt erst in eine Bohrung ab Ø ${fmt(boringBarGeometry(tool.diameter ?? 8).minBore)}: Die Platte steht nur wenig über den Schaft. ` +
        'Bohr vorher groß genug vor, und X0 ist der Ø dieser Bohrung.',
    };
  }
  if (step.machining === 'schlichten') {
    return {
      message: `Crash! Zu viel Material zum Schlichten ${where}.`,
      explanation:
        `${head} Der Schlichtschnitt nimmt das ganze Restmaterial in einem Schnitt. ` +
        'Erst schruppen und nur ein kleines Aufmaß (UX/UZ, wenige Zehntel) zum Schlichten stehen lassen.',
    };
  }
  if (step.infeed > cap) {
    return {
      message: `Crash! Zustellung D zu groß ${where}.`,
      explanation:
        `${head} Die Zustellung D = ${fmt(step.infeed)} mm ist mehr, als die Platte schafft. ` +
        `Empfohlen für ${tool.id}: höchstens ${fmt(tool.maxDepth)} mm.`,
    };
  }
  if (step.position === 'innen') {
    return {
      message: `Crash! Schnitttiefe zu groß ${where}: X0 ist größer als die Bohrung.`,
      explanation:
        `${head} Innen verteilt der Zyklus den Weg von X0 bis X1 auf Schnitte. X0 = Ø${fmt(step.X0)} muss der Ø der vorhandenen Bohrung sein, ` +
        'sonst nimmt der erste Schnitt viel zu viel.',
    };
  }
  if (step.direction === 'plan') {
    const front = stock.materialFront();
    return {
      message: `Crash! Schnitttiefe zu groß ${where}: Z0 liegt zu weit innen.`,
      explanation:
        `${head} Die Zustellung D ist in Ordnung, aber der Zyklus verteilt nur den Weg von Z0 bis Z1 auf Schnitte. ` +
        `Das Rohteil steht bis Z ${fmt(front ?? 0)} über, Z0 = ${fmt(step.Z0)} liegt dahinter. Z0 muss an der Planseite des Rohteils liegen.`,
    };
  }
  return {
    message: `Crash! Schnitttiefe zu groß ${where}: X0 ist zu klein.`,
    explanation:
      `${head} Die Zustellung D ist in Ordnung, aber der Zyklus verteilt nur den Weg von X0 bis X1 auf Schnitte. ` +
      `X0 = Ø${fmt(step.X0)} liegt im Material, das Werkstück hat dort Ø${fmt(2 * stock.maxRadius())}. X0 muss außen am Rohteil liegen.`,
  };
}

function explainHolder(tool: (ToolData & { overhang?: number }) | undefined, what: string): string {
  const now = tool?.overhang;
  return `Nicht die Schneide, sondern der Halter von ${tool?.id ?? 'diesem Werkzeug'} stößt an ${what}. ${now ? `Es ist nur ${fmt(now, 1)} mm ausgespannt. ` : ''}Spann es unter OFS → Werkzeugliste weiter aus, nur so weit wie nötig, und vermiss es neu.`;
}

/** Erklärung für einen Eilgang ins Material, je nach Ursache. */
function explainRapidCrash(program: Program, stepIndex: number, afterFeed: boolean, stock: StockProfile): string {
  const h = program.header;
  const step = program.steps[stepIndex];
  if (!step) {
    return 'Auf dem Weg zum Werkzeugwechselpunkt lag Material im Weg. XRA/ZRA und XT/ZT müssen außerhalb des Rohteils liegen.';
  }
  if (step.kind === 'stechen') {
    return 'Beim Zustellen des Abstechwerkzeugs lag noch Material im Weg. Prüfe X1, X2 und Z0.';
  }
  if (step.kind === 'gewindebohren') {
    return 'Der Gewindebohrer fährt im Eilgang bis vor die Planfläche. Dort war noch Material: Erst plandrehen, und Z0 ist die Planfläche.';
  }
  if (step.kind === 'gewinde') {
    return `Der Gewindedrehmeißel fährt im Eilgang auf den Startpunkt vor Z0 + 2 × P. Dort war noch Material: Ist der Ø X0 schon gedreht, und liegt Z0 an der Planfläche?`;
  }
  if (step.kind === 'freistich' || step.kind === 'konturabspanen' || step.kind === 'konturstechen' || step.kind === 'kontur') {
    return 'Beim Anfahren im Eilgang lag Material im Weg. Ist der Ø schon gedreht und liegt der Startpunkt außerhalb des Werkstücks (XA, X0, Z0)?';
  }
  if (step.kind === 'bohren') {
    const front = stock.materialFront();
    return front !== null && step.Z0 + h.SC < front
      ? `Der Bohrer fährt im Eilgang bis Z0 + SC = ${fmt(step.Z0 + h.SC)} heran, das Material reicht aber bis Z ${fmt(front)}. Z0 muss an der Planfläche liegen, also erst plandrehen.`
      : 'Beim Zurückfahren oder Wiedereintauchen im Eilgang lag Material im Weg. Prüfe Z0 und die Planfläche.';
  }
  if (step.kind === 'abspanen' && step.position === 'innen' && !afterFeed) {
    return (
      `Die Bohrstange fährt im Eilgang auf X0 − SC = Ø${fmt(step.X0 - 2 * h.SC)} in die Bohrung. Dort war aber noch Material: ` +
      'Bohr zuerst vor, und X0 ist der Ø dieser Bohrung. Liegt Z0 an der Planfläche?'
    );
  }
  if (afterFeed) {
    return (
      'Beim Zurückfahren im Eilgang (G0) lag noch Material im Weg. ' +
      'Meist ist vom Schnitt davor zu viel stehen geblieben, etwa weil Zustellung oder Aufmaß zu groß waren.'
    );
  }
  const maxD = 2 * stock.maxRadius();
  const front = stock.materialFront();
  if (step.direction === 'plan' && step.X0 / 2 + h.SC < maxD / 2) {
    return (
      `Startpunkt im Material: X0 = Ø${fmt(step.X0)}, das Werkstück hat aber noch Ø${fmt(maxD)}. ` +
      'Beim Plandrehen fährt das Werkzeug im Eilgang auf Höhe X0 + SC an die Planseite heran. X0 muss mindestens so groß wie der Rohteil-Ø sein.'
    );
  }
  if (step.direction === 'laengs' && front !== null && step.Z0 + h.SC < front) {
    return (
      `Startpunkt im Material: Z0 = ${fmt(step.Z0)}, das Material reicht aber noch bis Z ${fmt(front)}. ` +
      'Beim Längsdrehen fährt das Werkzeug bei Z0 + SC im Eilgang auf den Schnittdurchmesser. Z0 muss an der Planseite liegen, also erst plandrehen.'
    );
  }
  return (
    'Im Eilgang (G0) darf das Werkzeug nie das Werkstück berühren. ' +
    'Meist liegt der Startpunkt (X0, Z0 plus Sicherheitsabstand SC) im Rohteil, oder eine Stelle davor wurde noch nicht zerspant.'
  );
}

