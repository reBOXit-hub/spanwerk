import { TOOL_CATALOG, type ToolCatalog } from '../data/tools';
import type { AbspanenStep, Program, ProgramHeader, SpeedMode, StechenStep } from './program';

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
  /** Eckenradius rε des aktiven Werkzeugs in mm */
  noseRadius: number;
  /** Vorschub in mm/U (0 bei Eilgang) */
  feed: number;
  speedMode: SpeedMode;
  /** vc in m/min oder S in 1/min, je nach speedMode */
  speed: number;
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
      noseRadius: this.noseRadius,
      feed: type === 'vorschub' ? this.feed : 0,
      speedMode: this.speedMode,
      speed: this.speed,
    });
    this.pos = { ...to };
  }

  rapid(z: number, r: number): void {
    this.push('eilgang', { z, r });
  }

  cut(z: number, r: number): void {
    this.push('vorschub', { z, r });
  }

  /** Eilgang zu einem Punkt: nach unten zuerst in Z, nach oben zuerst in X (sicher am Rohteil vorbei). */
  approach(z: number, r: number): void {
    if (r < this.pos.r) {
      this.rapid(z, this.pos.r);
      this.rapid(z, r);
    } else {
      this.rapid(this.pos.z, r);
      this.rapid(z, r);
    }
  }

  changeTool(toolId: string, noseRadius: number): void {
    this.toolChanges.push({ beforeMove: this.moves.length, stepIndex: this.stepIndex, toolId });
    this.toolId = toolId;
    this.noseRadius = noseRadius;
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

/** Teilt eine Strecke in gleich große Schnitte, keiner größer als maxStep. */
export function splitCuts(depth: number, maxStep: number): number[] {
  if (depth <= EPS) return [];
  const count = Math.max(1, Math.ceil(depth / maxStep - 1e-9));
  const step = depth / count;
  return Array.from({ length: count }, (_, i) => step * (i + 1));
}

function abspanenLaengs(b: PathBuilder, h: ProgramHeader, s: AbspanenStep): void {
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
    for (const depth of splitCuts(R0 - R1, s.infeed)) {
      const rc = R0 - depth + rho;
      b.rapid(zStart, rc);
      b.cut(zEnd, rc);
      // unter 45° abheben, weg von der Schulter
      b.cut(zEnd + h.SC, rc + h.SC);
      b.rapid(zStart, rc + h.SC);
    }
    b.rapid(zStart, rAbove);
  } else {
    // Schlichten: Kontur mit optionaler Fase/Rundung an der Schulter
    const rc = R1 + rho;
    b.rapid(zStart, rc);
    const shoulder = s.edges[1]!;
    const shoulderSize = shoulder.mode === 'none' ? 0 : shoulder.value;
    b.cut(zEnd + shoulderSize, rc);
    if (shoulderSize > 0) {
      const points = cornerPoints(
        { z: zEnd + shoulderSize, r: rc },
        { z: zEnd, r: rc + shoulderSize },
        shoulder.mode,
        shoulderSize,
        { z: zEnd + shoulderSize, r: rc + shoulderSize },
      );
      for (const point of points) b.cut(point.z, point.r);
    } else {
      b.cut(zEnd, rc);
    }
    const backEdge = s.edges[2]!;
    const backSize = backEdge.mode === 'none' ? 0 : backEdge.value;
    b.cut(zEnd, R0 + rho - backSize);
    if (backSize > 0) {
      const points = cornerPoints(
        { z: zEnd, r: R0 + rho - backSize },
        { z: zEnd - backSize, r: R0 + rho },
        backEdge.mode,
        backSize,
        { z: zEnd - backSize, r: R0 + rho - backSize },
      );
      for (const point of points) b.cut(point.z, point.r);
    }
    // im Vorschub unter 45° von der Kontur abheben (wie beim Schruppen)
    b.cut(zEnd + h.SC, R0 + rho + h.SC);
  }

  if (!roughing) applyFrontEdge(b, h, s, R1 + rho);
}

function abspanenPlan(b: PathBuilder, h: ProgramHeader, s: AbspanenStep): void {
  const rho = b.noseRadius;
  const R0 = s.X0 / 2;
  const roughing = s.machining === 'schruppen';
  const R1 = s.X1 / 2 + (roughing ? s.UX : 0);
  const Z1 = s.Z1 + (roughing ? s.UZ : 0);
  const rStart = R0 + h.SC + rho;
  const rEnd = R1 + rho;
  const zAbove = s.Z0 + h.SC + rho;

  b.approach(zAbove, rStart);
  if (roughing) {
    for (const depth of splitCuts(s.Z0 - Z1, s.infeed)) {
      const zc = s.Z0 - depth + rho;
      b.rapid(zc, rStart);
      b.cut(zc, rEnd);
      // unter 45° abheben, weg von der Planfläche
      b.cut(zc + h.SC, rEnd + h.SC);
      b.rapid(zc + h.SC, rStart);
    }
    b.rapid(zAbove, rStart);
  } else {
    // Schlichten: Planfläche nach innen, dann (falls vorhanden) den Zapfen Ø X1 nach außen
    const zc = Z1 + rho;
    b.rapid(zc, rStart);
    b.cut(zc, rEnd);
    if (R1 > 0) {
      b.cut(s.Z0 + rho, rEnd);
      b.cut(s.Z0 + rho + h.SC, rEnd + h.SC);
    } else {
      b.cut(zc + h.SC, rEnd + h.SC);
    }
  }
  if (!roughing && s.edges[0]?.mode !== 'none') {
    const treatment = s.edges[0]!;
    const rOuter = R0 + rho;
    const start = { z: Z1 + rho, r: rEnd - treatment.value };
    const end = { z: Z1 + rho + treatment.value, r: rEnd };
    b.approach(start.z, rOuter + h.SC);
    b.cut(start.z, start.r);
    for (const point of cornerPoints(start, end, treatment.mode, treatment.value, {
      z: end.z,
      r: start.r,
    })) b.cut(point.z, point.r);
  }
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

function stechen(b: PathBuilder, h: ProgramHeader, s: StechenStep, cuttingWidth: number): void {
  const rho = b.noseRadius;
  const rOuter = s.X1 / 2 + rho;
  const rEnd = s.X2 / 2 + rho;
  if (s.operation === 'abstechen') {
    const zCut = s.Z0 - cuttingWidth / 2;
    b.approach(zCut, rOuter + h.SC);
    b.rapid(zCut, rOuter);
    b.cut(zCut, rEnd);
    applyStechEdges(b, h, s, [zCut, zCut + cuttingWidth], [0, 1], rOuter, rEnd);
    return;
  }

  const usableWidth = Math.max(0, s.B - cuttingWidth);
  const centers = [s.Z0 - cuttingWidth / 2, ...splitCuts(usableWidth, cuttingWidth).map((distance) => s.Z0 - cuttingWidth / 2 - distance)];
  for (const z of [...new Set(centers)]) {
    b.approach(z, rOuter + h.SC);
    b.rapid(z, rOuter);
    b.cut(z, rEnd);
    b.rapid(z, rOuter + h.SC);
  }
  const grooveZ0 = s.Z0 - s.B;
  applyStechEdges(b, h, s, [grooveZ0, grooveZ0, s.Z0, s.Z0], [0, 1, 2, 3], rOuter, rEnd);
}

function applyStechEdges(
  b: PathBuilder,
  h: ProgramHeader,
  s: StechenStep,
  edgesZ: number[],
  edgeIndices: number[],
  rOuter: number,
  rInner: number,
): void {
  for (let position = 0; position < edgeIndices.length; position++) {
    const edgeIndex = edgeIndices[position]!;
    const treatment = s.edges[edgeIndex];
    const z = edgesZ[position];
    if (!treatment || treatment.mode === 'none' || treatment.value <= 0 || z === undefined) continue;

    const size = treatment.value;
    const outerSide = s.operation === 'abstechen' || edgeIndex === 0 || edgeIndex === 2;
    const start = outerSide
      ? { z: z + (position === 0 ? size : -size), r: rOuter }
      : { z, r: rInner + size };
    const end = outerSide
      ? { z, r: rOuter - size }
      : { z: z + (edgeIndex === 1 ? size : -size), r: rInner };
    const center = outerSide
      ? { z: end.z, r: start.r }
      : { z: end.z, r: start.r };
    b.rapid(b.pos.z, Math.max(b.pos.r, rOuter + h.SC));
    b.approach(start.z, rOuter + h.SC);
    b.cut(start.z, start.r);
    for (const point of cornerPoints(start, end, treatment.mode, size, center)) b.cut(point.z, point.r);
    b.rapid(b.pos.z, rOuter + h.SC);
  }
}

/**
 * Erzeugt die komplette Werkzeugbahn eines Programms.
 * Das Programm sollte vorher mit validateProgram geprüft sein.
 */
export function generateToolpath(program: Program, tools: ToolCatalog = TOOL_CATALOG): Toolpath {
  const h = program.header;
  const b = new PathBuilder({ z: h.ZT, r: h.XT / 2 });

  program.steps.forEach((step, index) => {
    b.stepIndex = index;
    const tool = tools.get(step.tool);
    if (!tool) {
      throw new Error(`Werkzeug „${step.tool}“ fehlt im Katalog.`);
    }
    if (b.toolId !== tool.id) {
      goToToolChangePoint(b, h);
      b.changeTool(tool.id, tool.noseRadius);
    }
    b.feed = step.F;
    b.speedMode = step.speedMode;
    b.speed = step.speed;

    if (step.kind === 'abspanen') {
      if (step.direction === 'laengs') abspanenLaengs(b, h, step);
      else abspanenPlan(b, h, step);
    } else {
      stechen(b, h, step, tool.cuttingWidth);
    }
    retract(b, h);
  });

  b.stepIndex = -1;
  goToToolChangePoint(b, h);
  return { moves: b.moves, toolChanges: b.toolChanges };
}
