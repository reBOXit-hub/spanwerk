import { TOOL_CATALOG, type ToolCatalog } from '../data/tools';
import type { AbspanenStep, Program, ProgramHeader, SpeedMode } from './program';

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
    // Schlichten: einmal an der Kontur entlang, dann an der Schulter hoch
    const rc = R1 + rho;
    b.rapid(zStart, rc);
    b.cut(zEnd, rc);
    b.cut(zEnd, R0 + rho);
    // im Vorschub unter 45° von der Kontur abheben (wie beim Schruppen)
    b.cut(zEnd + h.SC, R0 + rho + h.SC);
  }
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

    if (step.direction === 'laengs') {
      abspanenLaengs(b, h, step);
    } else if (step.direction === 'plan') {
      abspanenPlan(b, h, step);
    } else if (step.direction === 'gerade') {
      const rho = b.noseRadius;
      const dz = step.Z1 - step.Z0;
      const dr = (step.X1 - step.X0) / 2;
      const length = Math.hypot(dz, dr);
      let normalZ = -dr / length;
      let normalR = dz / length;
      if (normalR < 0) {
        normalZ = -normalZ;
        normalR = -normalR;
      }
      const startZ = step.Z0 + normalZ * rho;
      const startR = step.X0 / 2 + normalR * rho;
      b.approach(startZ + normalZ * h.SC, startR + normalR * h.SC);
      b.cut(step.Z1 + normalZ * rho, step.X1 / 2 + normalR * rho);
    } else {
      const rho = b.noseRadius;
      const cutZ = step.Z0 - tool.cuttingWidth / 2;
      b.approach(cutZ, step.X0 / 2 + h.SC + rho);
      b.rapid(cutZ, step.X0 / 2 + rho);
      b.cut(cutZ, 0);
    }
    retract(b, h);
  });

  b.stepIndex = -1;
  goToToolChangePoint(b, h);
  return { moves: b.moves, toolChanges: b.toolChanges };
}
