import { TAP_CHAMFER_PITCHES, TOOL_CATALOG, type ToolCatalog, type ToolData } from '../data/tools';
import { contourFor, drillTipZ, grooveMachining, type AbspanenStep, type BohrenStep, type EdgeTreatment, type FreistichStep, type GewindeBohrenStep, type GewindeStep, type KonturAbspanenStep, type KonturStechenStep, type KonturStep, type Program, type ProgramHeader, type SpeedMode, type StechenStep } from './program';
import { offsetPath, reachableProfile, resolveContour, roughPasses, turnedPoints, type Pt } from './contour';
import { shoulderProfile } from './partBuilder';
import { threadInsertRadius } from '../data/norms';
import { activeTreatment, cornerContour, edgeCorners, type EdgeCorner } from './edges';

/**
 * Zyklus-Generator (Konzept Abschnitt 20, „Der CNC-Kern“ Punkt 2).
 *
 * Aus jedem Arbeitsschritt wird eine Werkzeugbahn aus Eilgängen und
 * Vorschubgeraden. Die Bahn beschreibt den MITTELPUNKT der Schneidenrundung
 * (Radius rε). Wie in einer echten Dialogsteuerung rechnet der Zyklus die
 * Schneidenradiuskorrektur selbst: Die programmierte Kontur wird um rε versetzt.
 *
 * Koordinaten der Bahn: z wie im Programm, r = Radius (also X / 2).
 */

export interface PathPoint {
  z: number;
  r: number;
}

export type MoveType = 'eilgang' | 'vorschub';

export interface Move {
  type: MoveType;
  from: PathPoint;
  to: PathPoint;
  /** Index des Arbeitsschritts; −1 = Wege zum Werkzeugwechselpunkt am Programmende */
  stepIndex: number;
  /** aktives Werkzeug (null, solange noch keins eingewechselt ist) */
  toolId: string | null;
  /**
   * Eckenradius rε des aktiven Werkzeugs in mm. Bei Innenwerkzeugen (Bohrstange) negativ: Dort schneidet
   * die Schneide oberhalb des Rundungsmittelpunkts, der geschnittene Ø ist 2 · (r + rε).
   */
  noseRadius: number;
  /** Vorschub in mm/U (0 bei Eilgang) */
  feed: number;
  speedMode: SpeedMode;
  /** vc in m/min oder S in 1/min, je nach speedMode */
  speed: number;
  /** Bohrwerkzeug: Ø, an dem vc gilt (die Drehzahl hängt dann nicht vom Werkstück-Ø ab) */
  toolDiameter?: number;
  /** Abstechen: unterhalb dieses Ø dreht die Spindel nur mit rpm (XR/SR im Zyklus) */
  reduce?: { diameter: number; rpm: number };
  /** Gewindeschnitt: Steigung in mm. Die Spitze kerbt das Profil je Umdrehung einmal, Abstand = Steigung */
  pitch?: number;
  /** Bohren: Tiefe in mm, die seit dem letzten Entspänen am Stück gebohrt wurde (Anfang und Ende der Bewegung; vor der Planfläche negativ) */
  chipsFrom?: number;
  chipsTo?: number;
}

export interface ToolChange {
  /** Der Wechsel passiert vor dieser Bewegung */
  beforeMove: number;
  stepIndex: number;
  toolId: string;
}

export interface Toolpath {
  moves: Move[];
  toolChanges: ToolChange[];
}

const EPS = 1e-9;

class PathBuilder {
  readonly moves: Move[] = [];
  readonly toolChanges: ToolChange[] = [];
  pos: PathPoint;
  toolId: string | null = null;
  noseRadius = 0;
  stepIndex = -1;
  feed = 0;
  speedMode: SpeedMode = 'V';
  speed = 0;
  toolDiameter: number | undefined = undefined;
  reduce: { diameter: number; rpm: number } | undefined = undefined;
  pitch: number | undefined = undefined;
  /** −1 bei Innenwerkzeugen: Die Schneide liegt über dem Rundungsmittelpunkt */
  noseSign: 1 | -1 = 1;
  /**
   * Rechenrahmen der Zyklen: +1 normal, −1 gespiegelt für die Innenbearbeitung. Gespiegelt rechnen die
   * Außenzyklen mit negativen Radien; rapid, cut und approach drehen das Vorzeichen beim Speichern um.
   */
  frame: 1 | -1 = 1;
  /** Bohren: Planfläche und Tiefe, bis zu der die Späne zuletzt herausgeholt wurden */
  drill: { face: number; cleared: number } | null = null;

  constructor(start: PathPoint) {
    this.pos = { ...start };
  }

  private push(type: MoveType, to: PathPoint): void {
    if (Math.abs(to.z - this.pos.z) < EPS && Math.abs(to.r - this.pos.r) < EPS) return;
    this.moves.push({
      type,
      from: { ...this.pos },
      to: { ...to },
      stepIndex: this.stepIndex,
      toolId: this.toolId,
      noseRadius: this.noseSign * this.noseRadius,
      feed: type === 'vorschub' ? this.feed : 0,
      speedMode: this.speedMode,
      speed: this.speed,
      ...(this.toolDiameter !== undefined ? { toolDiameter: this.toolDiameter } : {}),
      ...(this.reduce ? { reduce: { ...this.reduce } } : {}),
      ...(this.pitch !== undefined && type === 'vorschub' ? { pitch: this.pitch } : {}),
      ...(this.drill && type === 'vorschub'
        ? {
            // vor der Planfläche negativ, damit die Tiefe entlang der Bewegung gleichmäßig wächst
            chipsFrom: this.drill.face - this.pos.z - this.drill.cleared,
            chipsTo: this.drill.face - to.z - this.drill.cleared,
          }
        : {}),
    });
    this.pos = { ...to };
  }

  /** Lage im Rechenrahmen des Zyklus */
  get fpos(): PathPoint {
    return { z: this.pos.z, r: this.frame * this.pos.r };
  }

  rapid(z: number, r: number): void {
    this.push('eilgang', { z, r: this.frame * r });
  }

  cut(z: number, r: number): void {
    this.push('vorschub', { z, r: this.frame * r });
  }

  /**
   * Eilgang zu einem Punkt: zum Material hin zuerst in Z, davon weg zuerst in X (sicher am Werkstück vorbei).
   * Im gespiegelten Rahmen heißt das innen: aus der Bohrung erst in Z heraus, in die Bohrung erst radial vor dem Teil.
   */
  approach(z: number, r: number): void {
    if (r < this.fpos.r) {
      this.rapid(z, this.fpos.r);
      this.rapid(z, r);
    } else {
      this.rapid(this.fpos.z, r);
      this.rapid(z, r);
    }
  }

  changeTool(toolId: string, noseRadius: number, inner = false): void {
    this.toolChanges.push({ beforeMove: this.moves.length, stepIndex: this.stepIndex, toolId });
    this.toolId = toolId;
    this.noseRadius = noseRadius;
    this.noseSign = inner ? -1 : 1;
  }
}

/** Werkzeugwechselpunkt anfahren: erst X nach außen, dann Z, dann X auf XT. */
function goToToolChangePoint(b: PathBuilder, h: ProgramHeader): void {
  const rT = h.XT / 2;
  b.rapid(b.pos.z, Math.max(b.pos.r, rT));
  b.rapid(h.ZT, b.pos.r);
  b.rapid(h.ZT, rT);
}

/** Rückzug „einfach“ nach einem Zyklus: erst X auf XRA, dann Z auf ZRA. */
function retract(b: PathBuilder, h: ProgramHeader): void {
  b.rapid(b.pos.z, Math.max(b.pos.r, h.XRA / 2));
  b.rapid(Math.max(b.pos.z, h.ZRA), b.pos.r);
}

/** Rückzug aus der Bohrung: erst in Z heraus auf ZRA, dann in X auf XRA. */
function retractInner(b: PathBuilder, h: ProgramHeader): void {
  b.rapid(Math.max(b.pos.z, h.ZRA), b.pos.r);
  b.rapid(b.pos.z, Math.max(b.pos.r, h.XRA / 2));
}

/** Zustellungen eines Gewindes: degressiv mit gleichem Spanquerschnitt (H1·√(k/NR)) oder linear, dann Leerschnitte */
export function threadInfeeds(s: Pick<GewindeStep, 'H1' | 'cuts' | 'infeedMode' | 'idle'>): number[] {
  const cuts = Math.max(1, Math.round(s.cuts));
  const depths = Array.from({ length: cuts }, (_, i) => (s.infeedMode === 'degressiv' ? s.H1 * Math.sqrt((i + 1) / cuts) : (s.H1 * (i + 1)) / cuts));
  for (let i = 0; i < Math.max(0, Math.round(s.idle)); i++) depths.push(s.H1);
  return depths;
}

/**
 * Gewinde längs: radial zustellen, im Gewindevorschub (Steigung) bis Z1, abheben, im Eilgang zurück.
 * Jeder Schnitt beginnt am selben Punkt vor Z0 (Anlauf 2 × P), so trifft die Spitze immer dieselbe Lücke.
 * Innen rechnet derselbe Ablauf im gespiegelten Rahmen.
 */
function gewinde(b: PathBuilder, h: ProgramHeader, s: GewindeStep): void {
  const inner = s.position === 'innen';
  // Vollprofilplatte: Spitzenradius nach Norm, passend zur Steigung
  const rho = threadInsertRadius(s.P, inner);
  b.frame = inner ? -1 : 1;
  const surface = inner ? -(s.X0 / 2 - s.H1) : s.X0 / 2;
  const zStart = s.Z0 + Math.max(2 * s.P, h.SC);
  const clear = surface + h.SC;
  b.approach(zStart, clear);
  for (const depth of threadInfeeds(s)) {
    const r = surface - depth + rho;
    b.rapid(zStart, r);
    b.pitch = s.P;
    b.cut(s.Z1, r);
    b.pitch = undefined;
    b.rapid(s.Z1, clear);
    b.rapid(zStart, clear);
  }
  b.frame = 1;
}

/**
 * Freistich: Form aus der Norm. Schruppen in Ebenen mit Zustellung D bis aufs Aufmaß U, dann ein Schnitt
 * entlang der Form; Schlichten nur der Schnitt entlang der Form. Die Schneide fährt nur, so weit die
 * Platte reicht (Freiwinkel der Nebenschneide); darunter bleibt Material stehen.
 */
function freistich(b: PathBuilder, h: ProgramHeader, s: FreistichStep, rho: number, insertAngle: number | null): void {
  const profile = shoulderProfile({ diameter: s.X0, length: 0, undercut: s.form, ...(s.form === 'DIN76' ? { thread: { pitch: s.P } } : {}) });
  const first = profile[0]!;
  const last = profile.at(-1)!;
  const points: Pt[] = [
    { z: s.Z0 + first.u + 1, r: s.X0 / 2 },
    ...profile.map((p) => ({ z: s.Z0 + p.u, r: p.r })),
    // ein Stück die Planschulter hinauf, damit der Übergang sauber ist
    { z: s.Z0 + Math.max(0, last.u), r: last.r + 0.3 },
  ];
  const reach = reachableProfile(points, insertAngle);
  const rough = s.machining === 'schruppen';
  if (rough) {
    const top = s.X0 / 2 + h.SC + rho;
    for (const pass of roughPasses(reach, s.X0 / 2, s.infeed, s.U, s.U, rho)) {
      if (pass.plunge) {
        b.approach(pass.from.z, top);
        b.cut(pass.from.z, pass.from.r);
      } else {
        b.approach(pass.from.z + h.SC, pass.from.r);
      }
      b.cut(pass.to.z, pass.to.r);
      b.cut(pass.to.z + 0.3, pass.to.r + 0.3);
      b.rapid(b.pos.z, top);
    }
  }
  const path = offsetPath(reach, rho + (rough ? s.U : 0));
  const start = path[0]!;
  b.approach(start.z + h.SC, start.r + h.SC);
  b.rapid(start.z + h.SC, start.r);
  for (const p of path) b.cut(p.z, p.r);
  b.rapid(b.pos.z + 0.3, b.pos.r);
}

/** Abspanen an einer Kontur: achsparallel schruppen mit Aufmaß, dann ein Schnitt entlang der Kontur; schlichten nur entlang der Kontur */
function kontur(b: PathBuilder, h: ProgramHeader, s: KonturAbspanenStep, ref: KonturStep, rho: number): void {
  const inner = ref.position === 'innen';
  // innen alles im gespiegelten Rahmen: Rohteil ist die Bohrung, das Material liegt wieder „unten“
  const contour = resolveContour(ref.X0, ref.Z0, ref.elements, inner);
  if (contour.error) return;
  b.frame = inner ? -1 : 1;
  const raw = inner ? -s.XA / 2 : s.XA / 2;
  const top = raw + h.SC + rho;
  if (s.machining === 'schruppen') {
    for (const pass of roughPasses(turnedPoints(contour.points), raw, s.infeed, s.UX, s.UZ, rho)) {
      if (pass.plunge) {
        b.approach(pass.from.z, top);
        b.cut(pass.from.z, pass.from.r);
      } else {
        b.approach(pass.from.z + h.SC, pass.from.r);
      }
      b.cut(pass.to.z, pass.to.r);
      // unter 45° abheben, dann im Eilgang nach oben
      b.cut(pass.to.z + 0.5, pass.to.r + 0.5);
      b.rapid(b.pos.z, top);
    }
  }
  const allowance = s.machining === 'schruppen' ? Math.max(s.UX, s.UZ) : 0;
  const path = offsetPath(turnedPoints(contour.points), rho + allowance);
  const start = path[0]!;
  b.approach(start.z + h.SC, start.r);
  for (const p of path) b.cut(p.z, p.r);
  b.rapid(b.pos.z + 0.3, b.fpos.r + 0.3);
  b.frame = 1;
}

/** Radius einer Kontur (Linienzug) bei z; an senkrechten Stücken der größte. Außerhalb: null */
function profileAt(points: readonly Pt[], z: number): number | null {
  let best: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const c = points[i]!;
    const lo = Math.min(a.z, c.z);
    const hi = Math.max(a.z, c.z);
    if (z < lo - 1e-9 || z > hi + 1e-9) continue;
    const r = hi - lo < 1e-9 ? Math.max(a.r, c.r) : a.r + ((c.r - a.r) * (z - a.z)) / (c.z - a.z);
    best = best === null ? r : Math.max(best, r);
  }
  return best;
}

/** Abstand der Stützstellen beim Konturstechen (mm) */
const GROOVE_SAMPLE = 0.05;

/**
 * Stechen an der Kontur (außen): Die Schneide ist ein flaches Rechteck der Breite w. Bei der Mitte zc kommt sie
 * so tief, wie der höchste Konturpunkt unter ihr erlaubt (plus Aufmaß). Erst nebeneinander einstechen, dann die
 * Kontur von beiden Seiten zum tiefsten Punkt hin nachfahren; beim Schruppen mit Aufmaß.
 */
function konturStechen(b: PathBuilder, h: ProgramHeader, s: KonturStechenStep, ref: KonturStep, rho: number, width: number): void {
  const contour = resolveContour(ref.X0, ref.Z0, ref.elements);
  if (contour.error || ref.position === 'innen') return;
  const points = contour.points;
  const raw = s.XA / 2;
  const half = width / 2;
  const rough = s.machining === 'schruppen';
  const ux = rough ? s.UX : 0;
  const uz = rough ? s.UZ : 0;
  const zMin = Math.min(...points.map((p) => p.z));
  const zMax = Math.max(...points.map((p) => p.z));
  const radiusAt = (z: number) => profileAt(points, z) ?? raw;
  /** Unterkante der Schneide, wenn ihre Mitte bei zc steht */
  const floor = (zc: number): number => {
    let top = -Infinity;
    for (let z = zc - half - uz; z <= zc + half + uz + 1e-9; z += GROOVE_SAMPLE) top = Math.max(top, radiusAt(z));
    for (const p of points) if (p.z >= zc - half - uz && p.z <= zc + half + uz) top = Math.max(top, p.r);
    return Math.min(raw, top + ux);
  };
  // Bereich, in dem die Kontur unter dem Rohteil liegt
  const deep: number[] = [];
  for (let z = zMin; z <= zMax + 1e-9; z += GROOVE_SAMPLE) if (radiusAt(z) < raw - 1e-3) deep.push(z);
  if (deep.length === 0) return;
  const zl = deep[0]!;
  const zr = deep.at(-1)!;
  const top = raw + h.SC + rho;

  if (rough) {
    const span = Math.max(0, zr - zl - width);
    const centers = [zr - half, ...splitCuts(span, width * 0.8).map((d) => zr - half - d)];
    for (const zc of centers) {
      const bottom = floor(zc);
      if (bottom > raw - 1e-3) continue;
      b.approach(zc, top);
      const depth = raw - bottom;
      const stops = s.infeed > 0 && s.infeed < depth ? splitCuts(depth, s.infeed) : [depth];
      stops.forEach((stop, i) => {
        b.cut(zc, raw - stop + rho);
        // Spanbruch: kurz zurück, dann weiter
        if (i < stops.length - 1) b.rapid(zc, raw - stop + rho + 0.5);
      });
      b.rapid(zc, top);
    }
  }

  // Hüllkurve der Schneidenmitte entlang der Kontur, von links nach rechts
  const path: Pt[] = [];
  for (let zc = zl - half; zc <= zr + half + 1e-9; zc += GROOVE_SAMPLE * 2) path.push({ z: zc, r: floor(zc) + rho });
  const simplified = path.filter((p, i) => {
    const a = path[i - 1];
    const c = path[i + 1];
    if (!a || !c) return true;
    return Math.abs((p.r - a.r) * (c.z - p.z) - (c.r - p.r) * (p.z - a.z)) > 1e-6;
  });
  const lowest = simplified.reduce((m, p, i) => (p.r < simplified[m]!.r - 1e-9 ? i : m), 0);
  const halves = [simplified.slice(0, lowest + 1), simplified.slice(lowest).reverse()];
  for (const part of halves) {
    const first = part[0];
    if (!first || part.length < 2) continue;
    b.approach(first.z, top);
    b.rapid(first.z, Math.min(top, first.r + 0.5));
    for (const p of part) b.cut(p.z, p.r);
    b.rapid(b.pos.z, top);
  }
}

/** Teilt eine Strecke in gleich große Schnitte, keiner größer als maxStep. */
export function splitCuts(depth: number, maxStep: number): number[] {
  if (depth <= EPS) return [];
  const count = Math.max(1, Math.ceil(depth / maxStep - 1e-9));
  const step = depth / count;
  return Array.from({ length: count }, (_, i) => step * (i + 1));
}

/** So weit bleibt ein Schruppschnitt vor einer Fase/einem Radius in der Innenecke stehen (depth = Abstand zum Grund). */
function cornerClearance(edge: EdgeTreatment | null, depth: number): number {
  if (!edge || depth >= edge.value) return 0;
  const rest = edge.value - Math.max(0, depth);
  return edge.mode === 'chamfer' ? rest : edge.value - Math.sqrt(Math.max(0, edge.value ** 2 - rest ** 2));
}

/**
 * Ecken eines Abspanschritts im Rechenrahmen: außen wie gehabt, innen an der Z-Achse gespiegelt
 * (negative Radien), damit dieselben Zyklen auch in der Bohrung rechnen.
 */
function frameCorners(real: AbspanenStep, frame: 1 | -1, X1: number, Z1: number): EdgeCorner[] {
  // X1 ist der wirkliche Ø (innen positiv)
  const corners = edgeCorners({ ...real, X1, Z1 }, 0);
  return frame > 0 ? corners : corners.map((c) => ({ ...c, r: -c.r, mirrored: false }));
}

/** Abspanschritt im Rechenrahmen: innen werden X0 und X1 negativ */
function inFrame(s: AbspanenStep, frame: 1 | -1): AbspanenStep {
  return frame > 0 ? s : { ...s, X0: -s.X0, X1: -s.X1 };
}

function abspanenLaengs(b: PathBuilder, h: ProgramHeader, real: AbspanenStep): void {
  const s = inFrame(real, b.frame);
  const rho = b.noseRadius;
  const R0 = s.X0 / 2;
  const roughing = s.machining === 'schruppen';
  const R1 = s.X1 / 2 + (roughing ? s.UX : 0);
  const Z1 = s.Z1 + (roughing ? s.UZ : 0);
  const zStart = s.Z0 + h.SC + rho;
  const zEnd = Z1 + rho;
  const rAbove = R0 + h.SC + rho;

  b.approach(zStart, rAbove);
  if (roughing) {
    const inner = activeTreatment(s.edges, 1);
    // Fase/Radius an der Schulter: Der letzte Schnitt fährt sie mit Aufmaß gleich mit, statt danach noch einmal ganz entlang
    const withCorners = [1, 2].some((i) => activeTreatment(s.edges, i));
    const cuts = splitCuts(R0 - R1, s.infeed);
    for (const depth of withCorners ? cuts.slice(0, -1) : cuts) {
      const rc = R0 - depth + rho;
      const zStop = zEnd + cornerClearance(inner, R0 - depth - R1);
      b.rapid(zStart, rc);
      b.cut(zStop, rc);
      // unter 45° abheben, weg von der Schulter
      b.cut(zStop + h.SC, rc + h.SC);
      b.rapid(zStart, rc + h.SC);
    }
    if (withCorners) laengsFinish(b, h, real, s, R0, R1, Z1);
    else b.rapid(zStart, rAbove);
  } else {
    laengsFinish(b, h, real, s, R0, R1, Z1);
  }

  applyFrontEdge(b, h, s, R1 + rho);
}

/**
 * Längs schlichten entlang der Kontur: Ø X1 nach hinten, Innenecke (Kante 2), Schulter nach außen,
 * Außenkante (Kante 3). Die Schneidenradiuskorrektur rechnet offsetContour, so werden Fasen und Radien
 * an beiden Ecken genau so groß wie programmiert.
 */
function laengsFinish(b: PathBuilder, h: ProgramHeader, real: AbspanenStep, s: AbspanenStep, R0: number, R1: number, Z1: number): void {
  const rho = b.noseRadius;
  const frame = b.frame;
  const corners = frameCorners(real, frame, frame * 2 * R1, Z1);
  // die Außenkante liegt am Ø X0 (ohne Aufmaß)
  const outerCorner = frameCorners(real, frame, real.X1, Z1).find((c) => c.index === 2);
  const at = (index: number) => {
    const corner = index === 2 ? outerCorner : corners.find((c) => c.index === index);
    const treatment = corner ? activeTreatment(s.edges, index) : null;
    return corner && treatment ? { treatment, contour: cornerContour(corner, treatment.value) } : null;
  };
  const contour: PathPoint[] = [{ z: s.Z0 + h.SC + rho, r: R1 }];
  const inner = at(1);
  if (inner) {
    const { start, end, center } = inner.contour;
    contour.push(start, ...cornerPoints(start, end, inner.treatment.mode, inner.treatment.value, center));
  } else {
    contour.push({ z: Z1, r: R1 });
  }
  const outer = at(2);
  if (outer) {
    const { start, end, center } = outer.contour;
    contour.push(end, ...cornerPoints(end, start, outer.treatment.mode, outer.treatment.value, center));
    // über die Kante hinaus, damit die Rundung ganz entsteht
    contour.push({ z: start.z - h.SC, r: start.r + h.SC });
  } else {
    contour.push({ z: Z1, r: R0 + h.SC });
  }
  const path = offsetContour(contour, rho, -1);
  const first = path[0]!;
  b.rapid(first.z, first.r);
  for (const point of path.slice(1)) b.cut(point.z, point.r);
  // im Vorschub unter 45° von der Kontur abheben (wie beim Schruppen)
  b.cut(b.fpos.z + h.SC, b.fpos.r + h.SC);
}

function abspanenPlan(b: PathBuilder, h: ProgramHeader, real: AbspanenStep): void {
  const rho = b.noseRadius;
  const frame = b.frame;
  const s = inFrame(real, frame);
  const R0 = s.X0 / 2;
  const roughing = s.machining === 'schruppen';
  // geht die Fläche bis zur Mitte, gibt es dort kein Aufmaß: Sonst bliebe ein Zapfen stehen
  const toCenter = frame > 0 && s.X1 <= 0;
  const R1 = s.X1 / 2 + (roughing && !toCenter ? s.UX : 0);
  const Z1 = s.Z1 + (roughing ? s.UZ : 0);
  const rStart = R0 + h.SC + rho;
  const rEnd = R1 + rho;
  const zAbove = s.Z0 + h.SC + rho;

  b.approach(zAbove, rStart);
  if (roughing) {
    const inner = !toCenter ? activeTreatment(s.edges, 1) : null;
    // Fasen/Radien: Der letzte Schnitt fährt sie mit Aufmaß gleich mit (wie beim Schlichten), statt danach
    // noch einmal über die ganze Fläche bis zur Mitte zu fahren
    const withCorners = frameCorners(real, frame, real.X1, real.Z1).some((c) => activeTreatment(s.edges, c.index));
    const cuts = splitCuts(s.Z0 - Z1, s.infeed);
    for (const depth of withCorners ? cuts.slice(0, -1) : cuts) {
      const zc = s.Z0 - depth + rho;
      const rStop = rEnd + cornerClearance(inner, s.Z0 - depth - Z1);
      b.rapid(zc, rStart);
      b.cut(zc, rStop);
      // unter 45° abheben, weg von der Planfläche
      b.cut(zc + h.SC, rStop + h.SC);
      b.rapid(zc + h.SC, rStart);
    }
    if (withCorners) planFinish(b, h, real, R0, R1, Z1);
    else b.rapid(zAbove, rStart);
  } else {
    planFinish(b, h, real, R0, R1, Z1);
  }
}

/**
 * Plan schlichten entlang der Kontur: Außenkante (Kante 3), Planfläche nach innen,
 * Innenecke (Kante 2), Zapfen Ø X1 nach vorne, vordere Kante (Kante 1).
 */
function planFinish(b: PathBuilder, h: ProgramHeader, s: AbspanenStep, R0: number, R1: number, Z1: number): void {
  const rho = b.noseRadius;
  const frame = b.frame;
  const corners = frameCorners(s, frame, frame * 2 * R1, Z1);
  const at = (index: number) => {
    const corner = corners.find((c) => c.index === index);
    const treatment = corner ? activeTreatment(s.edges, index) : null;
    return corner && treatment ? { corner, treatment, contour: cornerContour(corner, treatment.value) } : null;
  };
  const contour: PathPoint[] = [];
  const outer = at(2);
  if (outer) {
    const { start, end, center } = outer.contour;
    if (outer.treatment.mode === 'chamfer') contour.push({ z: start.z - h.SC, r: start.r + h.SC }, start);
    else contour.push({ z: start.z, r: start.r + h.SC + rho }, start);
    contour.push(...cornerPoints(start, end, outer.treatment.mode, outer.treatment.value, center));
  } else {
    contour.push({ z: Z1, r: R0 + h.SC + rho });
  }

  if (frame > 0 && R1 <= 0) {
    // bis zur Mitte: wie bisher endet die Schneidenmitte bei R1 + rε
    contour.push({ z: Z1, r: R1 + rho });
  } else {
    const inner = at(1);
    if (inner) {
      const { start, end, center } = inner.contour;
      contour.push(end, ...cornerPoints(end, start, inner.treatment.mode, inner.treatment.value, center));
    } else {
      contour.push({ z: Z1, r: R1 });
    }
    const front = at(0);
    if (front) {
      const { start, end, center } = front.contour;
      contour.push(start, ...cornerPoints(start, end, front.treatment.mode, front.treatment.value, center));
      contour.push({ z: end.z + h.SC, r: end.r - h.SC });
    } else {
      contour.push({ z: s.Z0, r: R1 }, { z: s.Z0 + h.SC, r: R1 });
    }
  }

  const path = offsetContour(contour, rho, 1);
  const first = path[0]!;
  b.rapid(first.z, Math.max(first.r, b.fpos.r));
  b.rapid(first.z, first.r);
  for (const point of path.slice(1)) b.cut(point.z, point.r);
  // im Vorschub unter 45° abheben
  b.cut(b.fpos.z + h.SC, b.fpos.r + h.SC);
}

/**
 * Schneidenradiuskorrektur: Bahn des Rundungsmittelpunkts im Abstand rho neben
 * der Kontur. freeSide = +1, wenn das Material rechts der Fahrtrichtung liegt
 * (frei ist links), sonst −1. An Außenecken fährt die Bahn einen Bogen um die Ecke,
 * an Innenecken schneiden sich die versetzten Geraden.
 */
export function offsetContour(points: readonly PathPoint[], rho: number, freeSide: 1 | -1): PathPoint[] {
  const pts: PathPoint[] = [];
  for (const p of points) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p.z - last.z, p.r - last.r) > EPS) pts.push({ ...p });
  }
  if (rho <= EPS || pts.length < 2) return pts;

  interface Seg { a: PathPoint; b: PathPoint; dir: PathPoint; vertexB: PathPoint }
  const segs: Seg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const bb = pts[i + 1]!;
    const len = Math.hypot(bb.z - a.z, bb.r - a.r);
    const dir = { z: (bb.z - a.z) / len, r: (bb.r - a.r) / len };
    const n = { z: -dir.r * freeSide * rho, r: dir.z * freeSide * rho };
    segs.push({ a: { z: a.z + n.z, r: a.r + n.r }, b: { z: bb.z + n.z, r: bb.r + n.r }, dir, vertexB: bb });
  }

  const out: PathPoint[] = [segs[0]!.a];
  let current = segs[0]!;
  for (let j = 1; j < segs.length; j++) {
    let next = segs[j]!;
    const cross = current.dir.z * next.dir.r - current.dir.r * next.dir.z;
    if (Math.abs(cross) <= 1e-9) {
      current = { ...current, b: next.b, vertexB: next.vertexB };
      continue;
    }
    if (cross * freeSide < 0) {
      // Außenecke: Bogen um die Konturecke
      out.push(current.b, ...cornerPoints(current.b, next.a, 'radius', rho, current.vertexB));
      current = next;
      continue;
    }
    // Innenecke: Schnittpunkt der versetzten Geraden; zu kurze Stücke fallen weg
    let hit = intersect(current.a, current.dir, next.a, next.dir);
    while (hit && j + 1 < segs.length) {
      const along = (hit.z - next.a.z) * next.dir.z + (hit.r - next.a.r) * next.dir.r;
      const length = Math.hypot(next.b.z - next.a.z, next.b.r - next.a.r);
      if (along <= length) break;
      j++;
      next = segs[j]!;
      hit = intersect(current.a, current.dir, next.a, next.dir);
    }
    const corner = hit ?? current.b;
    out.push(corner);
    current = { ...next, a: corner };
  }
  out.push(current.b);
  return out;
}

function intersect(p: PathPoint, d: PathPoint, q: PathPoint, e: PathPoint): PathPoint | null {
  const denom = d.z * e.r - d.r * e.z;
  if (Math.abs(denom) < 1e-12) return null;
  const t = ((q.z - p.z) * e.r - (q.r - p.r) * e.z) / denom;
  return { z: p.z + d.z * t, r: p.r + d.r * t };
}

function cornerPoints(
  start: PathPoint,
  end: PathPoint,
  mode: 'none' | 'chamfer' | 'radius',
  radius: number,
  center: PathPoint,
): PathPoint[] {
  if (mode !== 'radius' || radius <= 0) return [end];
  const startAngle = Math.atan2(start.r - center.r, start.z - center.z);
  const endAngle = Math.atan2(end.r - center.r, end.z - center.z);
  let delta = endAngle - startAngle;
  while (delta > Math.PI) delta -= 2 * Math.PI;
  while (delta < -Math.PI) delta += 2 * Math.PI;
  const segments = 8;
  return Array.from({ length: segments }, (_, index) => {
    const angle = startAngle + (delta * (index + 1)) / segments;
    return {
      z: center.z + radius * Math.cos(angle),
      r: center.r + radius * Math.sin(angle),
    };
  });
}

function applyFrontEdge(b: PathBuilder, h: ProgramHeader, s: AbspanenStep, finishedRadius: number): void {
  const treatment = s.edges[0]!;
  if (treatment.mode === 'none' || treatment.value <= 0) return;
  const rho = b.noseRadius;
  const compensation = rho / Math.SQRT2;
  const surfaceRadius = finishedRadius - rho;
  const start = { z: s.Z0 + compensation, r: surfaceRadius - treatment.value + compensation };
  const end = { z: s.Z0 - treatment.value + compensation, r: surfaceRadius + compensation };
  b.approach(start.z + h.SC, finishedRadius + h.SC);
  b.cut(start.z, start.r);
  for (const point of cornerPoints(start, end, treatment.mode, treatment.value, {
    z: end.z,
    r: start.r,
  })) b.cut(point.z, point.r);
}

function stechen(b: PathBuilder, h: ProgramHeader, real: StechenStep, cuttingWidth: number): void {
  const rho = b.noseRadius;
  const half = cuttingWidth / 2;
  const groove = real.operation === 'einstechen' ? grooveMachining(real) : null;
  // Schruppen mit Aufmaß: gerechnet wird am kleineren Einstich (Wände um UZ nach innen, Grund um UX höher)
  const s: StechenStep = groove && groove.machining === 'schruppen'
    ? { ...real, Z0: real.Z0 - groove.UZ, B: real.B - 2 * groove.UZ, X2: real.X2 + 2 * groove.UX }
    : real;
  const rOuter = s.X1 / 2 + rho;
  const rEnd = s.X2 / 2 + rho;
  const corners = edgeCorners(s, cuttingWidth);
  const treated = (index: number) => {
    const corner = corners.find((c) => c.index === index);
    const treatment = activeTreatment(s.edges, index);
    return corner && treatment ? { corner, treatment } : null;
  };
  /** Konturpunkt an einer Wand → Mitte der Schneide (die Flanke zur Materialseite liegt an der Wand) */
  const toCenter = (p: PathPoint, side: -1 | 1): PathPoint => ({ z: p.z - side * half, r: p.r + rho });

  /** Außenkante: von oben an die Fläche und entlang Fase/Radius bis an die Wand (Konturpunkte, ohne Versatz) */
  const outerPoints = (index: number): PathPoint[] => {
    const edge = treated(index);
    if (!edge) return [];
    const { start, end, center } = cornerContour(edge.corner, edge.treatment.value);
    const side = edge.corner.side;
    // im Vorschub von außen anfahren: Das Teil ist oft ein paar Hundertstel dicker als X1
    const lead = { z: start.z + (edge.treatment.mode === 'chamfer' ? side * h.SC : 0), r: start.r + h.SC };
    return [lead, start, ...cornerPoints(start, end, edge.treatment.mode, edge.treatment.value, center)];
  };

  /** Außenkante brechen: von oben an die Fläche, entlang Fase/Radius bis an die Wand, wieder heraus */
  const cutOuter = (index: number) => {
    const edge = treated(index);
    if (!edge) return;
    const points = outerPoints(index).map((p) => toCenter(p, edge.corner.side));
    const first = points[0]!;
    b.rapid(b.pos.z, Math.max(b.pos.r, rOuter + h.SC));
    b.approach(first.z, rOuter + h.SC);
    b.rapid(first.z, first.r);
    for (const point of points.slice(1)) b.cut(point.z, point.r);
    b.rapid(b.pos.z, rOuter + h.SC);
  };

  if (s.operation === 'abstechen') {
    // Fasen vor dem Abstechen, solange das Teil noch hält: erst Stangenseite, dann Teilseite
    cutOuter(1);
    cutOuter(0);
    const zCut = s.Z0 - half;
    b.approach(zCut, rOuter + h.SC);
    b.cut(zCut, rEnd);
    b.rapid(zCut, rOuter + h.SC);
    return;
  }

  if (groove?.machining === 'schlichten') {
    // Schlichten: jede Wand von oben hinunter (Außenkante, Wand, Innenecke), dann am Grund bis zur Mitte
    const middle = s.Z0 - s.B / 2;
    for (const side of [1, -1] as const) {
      const wall = side > 0 ? s.Z0 : s.Z0 - s.B;
      const [outerIndex, innerIndex] = side > 0 ? [2, 3] : [0, 1];
      const contour: PathPoint[] = outerPoints(outerIndex);
      if (contour.length === 0) contour.push({ z: wall, r: s.X1 / 2 + h.SC });
      const inner = treated(innerIndex);
      if (inner) {
        const { start, end, center } = cornerContour(inner.corner, inner.treatment.value);
        contour.push(end, ...cornerPoints(end, start, inner.treatment.mode, inner.treatment.value, center));
      } else {
        contour.push({ z: wall, r: s.X2 / 2 });
      }
      const path = contour.map((p) => toCenter(p, side));
      // am Grund weiter, bis die Schneidenmitte in der Mitte des Einstichs steht
      const last = path.at(-1)!;
      if ((last.z - middle) * side > 1e-9) path.push({ z: middle, r: last.r });
      const first = path[0]!;
      b.rapid(b.pos.z, Math.max(b.pos.r, rOuter + h.SC));
      b.approach(first.z, rOuter + h.SC);
      b.rapid(first.z, first.r);
      for (const point of path.slice(1)) b.cut(point.z, point.r);
      b.rapid(b.pos.z, rOuter + h.SC);
    }
    return;
  }

  // Einstechen: Innenecken mit Fase/Radius lassen Material stehen, darum erst nur bis darüber stechen
  const innerLeft = treated(1);
  const innerRight = treated(3);
  const leave = Math.max(innerLeft?.treatment.value ?? 0, innerRight?.treatment.value ?? 0);
  const usableWidth = Math.max(0, s.B - cuttingWidth);
  const centers = [s.Z0 - half, ...splitCuts(usableWidth, cuttingWidth).map((distance) => s.Z0 - half - distance)];
  const depth = rOuter - (rEnd + leave);
  // Tiefe je Stich D: dazwischen kurz zurück, damit der Span bricht
  const stops = groove && groove.infeed > 0 && groove.infeed < depth ? splitCuts(depth, groove.infeed) : [depth];
  for (const z of [...new Set(centers)]) {
    b.approach(z, rOuter + h.SC);
    stops.forEach((stop, i) => {
      b.cut(z, rOuter - stop);
      if (i < stops.length - 1) b.rapid(z, rOuter - stop + 0.5);
    });
    b.rapid(z, rOuter + h.SC);
  }
  if (leave > 0) {
    // Grund nachfahren: linke Wand hinunter, Innenecke, Grund, Innenecke, rechte Wand hinauf
    const left = s.Z0 - s.B;
    const path: PathPoint[] = [];
    if (innerLeft) {
      const { start, end, center } = cornerContour(innerLeft.corner, innerLeft.treatment.value);
      path.push(...[end, ...cornerPoints(end, start, innerLeft.treatment.mode, innerLeft.treatment.value, center)].map((p) => toCenter(p, -1)));
    } else {
      path.push(toCenter({ z: left, r: s.X2 / 2 }, -1));
    }
    if (innerRight) {
      const { start, end, center } = cornerContour(innerRight.corner, innerRight.treatment.value);
      path.push(...[start, ...cornerPoints(start, end, innerRight.treatment.mode, innerRight.treatment.value, center)].map((p) => toCenter(p, 1)));
    } else {
      path.push(toCenter({ z: s.Z0, r: s.X2 / 2 }, 1));
    }
    const first = path[0]!;
    b.approach(first.z, rOuter + h.SC);
    b.rapid(first.z, rEnd + leave);
    for (const point of path) b.cut(point.z, point.r);
    b.cut(b.pos.z, rEnd + leave);
    b.rapid(b.pos.z, rOuter + h.SC);
  }
  cutOuter(0);
  cutOuter(2);
}

/** So weit zieht der Bohrer beim Spanbruch zurück, und so weit vor dem Grund endet der Eilgang nach dem Entspänen (mm) */
export const DRILL_BREAK = 1;
export const DRILL_REENTRY = 0.5;

/**
 * Bohren mittig: vom Sicherheitsabstand vor Z0 im Vorschub bis zur Spitzenlage. Mit Zustellung D
 * wird in gleich großen Stücken gebohrt; dazwischen fährt der Bohrer ganz heraus (Entspänen,
 * die Späne fallen heraus) oder nur kurz zurück (Spanbruch, die Späne brechen, bleiben aber im Loch).
 */
/** Spitze des Gewindebohrers am Ende: Der Anschnitt (2,5 Gänge) reicht tiefer als das volle Gewinde */
export function tapTipZ(s: Pick<GewindeBohrenStep, 'Z1' | 'P'>): number {
  return s.Z1 - TAP_CHAMFER_PITCHES * s.P;
}

/**
 * Gewinde mittig: synchron mit der Steigung bis zur Spitzenlage, mit Spindelumkehr ebenso heraus. Der Start
 * liegt ganze Steigungen über der Spitzenlage, damit hin und zurück dieselben Gänge getroffen werden.
 */
function gewindebohren(b: PathBuilder, h: ProgramHeader, s: GewindeBohrenStep): void {
  const tip = tapTipZ(s);
  const turns = Math.ceil((s.Z0 + h.SC - tip) / s.P - 1e-9);
  const start = tip + turns * s.P;
  b.approach(start, 0);
  b.pitch = s.P;
  b.cut(tip, 0);
  b.cut(start, 0);
  b.pitch = undefined;
}

function bohren(b: PathBuilder, h: ProgramHeader, s: BohrenStep, tool: ToolData): void {
  const start = s.Z0 + h.SC;
  const depth = s.Z0 - drillTipZ(s, tool);
  b.approach(start, 0);
  if (depth <= EPS) return;
  const stops = s.infeed > EPS && s.infeed < depth ? splitCuts(depth, s.infeed) : [depth];
  b.drill = { face: s.Z0, cleared: 0 };
  stops.forEach((stop, i) => {
    b.cut(s.Z0 - stop, 0);
    if (i === stops.length - 1) return;
    if (s.peck === 'entspaenen') {
      b.rapid(start, 0);
      b.drill!.cleared = stop;
      b.rapid(s.Z0 - stop + DRILL_REENTRY, 0);
    } else {
      b.rapid(s.Z0 - stop + DRILL_BREAK, 0);
    }
  });
  b.drill = null;
  b.rapid(start, 0);
}

export function generateToolpath(program: Program, tools: ToolCatalog = TOOL_CATALOG): Toolpath {
  const h = program.header;
  const b = new PathBuilder({ z: h.ZT, r: h.XT / 2 });

  program.steps.forEach((step, index) => {
    // Die Kontur selbst ist nur Geometrie: kein Werkzeug, keine Bewegung
    if (step.kind === 'kontur') return;
    const ref = step.kind === 'konturabspanen' || step.kind === 'konturstechen' ? contourFor(program.steps, index) : null;
    if ((step.kind === 'konturabspanen' || step.kind === 'konturstechen') && !ref) return;
    b.stepIndex = index;
    const tool = tools.get(step.tool);
    if (!tool) {
      throw new Error(`Werkzeug „${step.tool}“ fehlt im Katalog.`);
    }
    if (b.toolId !== tool.id) {
      goToToolChangePoint(b, h);
      b.changeTool(tool.id, tool.noseRadius, tool.kind === 'drehen-innen' || tool.kind === 'gewinde-innen');
    }
    const inner = ((step.kind === 'abspanen' || step.kind === 'gewinde') && step.position === 'innen') || ref?.position === 'innen';
    b.feed = step.kind === 'gewinde' || step.kind === 'gewindebohren' ? step.P : step.F;
    b.speedMode = step.speedMode;
    b.speed = step.speed;
    b.toolDiameter = step.kind === 'bohren' ? (tool.diameter ?? undefined) : undefined;
    b.reduce = step.kind === 'stechen' && step.operation === 'abstechen' && step.XR > 0 && step.SR > 0
      ? { diameter: step.XR, rpm: step.SR }
      : undefined;

    if (step.kind === 'abspanen') {
      b.frame = inner ? -1 : 1;
      if (step.direction === 'laengs') abspanenLaengs(b, h, step);
      else abspanenPlan(b, h, step);
      b.frame = 1;
    } else if (step.kind === 'stechen') {
      stechen(b, h, step, tool.cuttingWidth);
    } else if (step.kind === 'gewinde') {
      gewinde(b, h, step);
    } else if (step.kind === 'freistich') {
      freistich(b, h, step, tool.noseRadius, tool.insertAngle ?? null);
    } else if (step.kind === 'konturabspanen') {
      kontur(b, h, step, ref!, tool.noseRadius);
    } else if (step.kind === 'konturstechen') {
      konturStechen(b, h, step, ref!, tool.noseRadius, tool.cuttingWidth);
    } else if (step.kind === 'gewindebohren') {
      gewindebohren(b, h, step);
    } else {
      bohren(b, h, step, tool);
    }
    if (inner) retractInner(b, h);
    else retract(b, h);
  });

  b.stepIndex = -1;
  b.toolDiameter = undefined;
  b.reduce = undefined;
  goToToolChangePoint(b, h);
  return { moves: b.moves, toolChanges: b.toolChanges };
}
