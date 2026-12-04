import { formatDecimal } from '../core/decimal';
import { isDrillKind } from '../data/tools';
import type { ToolEntry } from './toolTable';
import type { ToolShape } from './toolShape';
import type { PathPoint } from './toolpath';

/**
 * Messtaster zum Vermessen der Werkzeuge: ein Würfel mit drei Tastknöpfen, ausgeklappt vor dem
 * Werkstück. Man stellt die Schneide von Hand vor einen Knopf, wählt die Achse und drückt NC-Start;
 * die Maschine fährt dann selbst mit dem Messvorschub dagegen. Maschinenkoordinaten in mm (r = Radius).
 */

export type ProbeAxis = 'X' | 'Z';
/** oben: X der Außenwerkzeuge, seite: Z, unten: X der Innenwerkzeuge */
export type ProbeButton = 'oben' | 'seite' | 'unten';

/** Würfel */
export const PROBE = { zMin: 94, zMax: 106, rMin: 22, rMax: 34 } as const;
/** Tastknopf: halbe Breite und wie weit er aus dem Würfel schaut */
export const BUTTON = { half: 2.5, height: 2 } as const;
/** Mitte der Knöpfe */
export const PROBE_MID = { z: (PROBE.zMin + PROBE.zMax) / 2, r: (PROBE.rMin + PROBE.rMax) / 2 } as const;
/** Messvorschub in mm/min */
export const PROBE_FEED = 200;
/** So weit hebt die Maschine nach dem Antasten wieder ab (mm) */
export const PROBE_RETRACT = 2;
/** So genau muss die Schneide vor der Knopfmitte stehen (mm) und so weit darf sie entfernt sein */
export const PROBE_WINDOW = { side: 2, min: 0.2, max: 15 } as const;

/** Innenwerkzeuge (kommen mit M7) tasten von unten an */
const INTERNAL: readonly string[] = ['drehen-innen', 'gewinde-innen'];

export function buttonFor(tool: ToolEntry, axis: ProbeAxis): ProbeButton {
  if (axis === 'Z') return 'seite';
  return INTERNAL.includes(tool.kind) ? 'unten' : 'oben';
}

/** Tastfläche eines Knopfs: Lage der Fläche und Knopfmitte quer dazu */
export function buttonFace(button: ProbeButton): { face: number; middle: number } {
  switch (button) {
    case 'oben':
      return { face: PROBE.rMax + BUTTON.height, middle: PROBE_MID.z };
    case 'unten':
      return { face: PROBE.rMin - BUTTON.height, middle: PROBE_MID.z };
    default:
      return { face: PROBE.zMax + BUTTON.height, middle: PROBE_MID.r };
  }
}

/**
 * Bohrwerkzeuge liegen waagrecht: Sie ragen von der Spitze nach rechts (+z) und sind so breit wie
 * ihr Durchmesser. Drehmeißel und Stechklingen ragen dagegen von der Schneide nach oben.
 */
export interface ProbeReach {
  /** so weit reicht das Werkzeug über und unter den Rundungsmittelpunkt (mm) */
  up: number;
  down: number;
  /** so weit links vom Mittelpunkt beginnt es, so weit rechts endet die Aufnahme (mm) */
  left: number;
  length: number;
}

/**
 * Axiale Werkzeuge liegen waagrecht: Bohrer so breit wie ihr Ø um die Mitte, die Bohrstange mit ihrem
 * Schaft unter der Schneide. Beide ragen nach rechts (+z) bis zur Aufnahme. Drehmeißel und Stechklingen
 * ragen dagegen von der Schneide nach oben (null).
 */
export function probeReach(tool: ToolEntry, shape: ToolShape): ProbeReach | null {
  if (!isDrillKind(tool.kind) && !INTERNAL.includes(tool.kind)) return null;
  const pts = [...shape.cutting, ...shape.body, ...(shape.block ?? [])];
  const length = pts.reduce((m, p) => Math.max(m, p.z), 0);
  if (INTERNAL.includes(tool.kind)) {
    const bottom = [...shape.body].reduce((m, p) => Math.min(m, p.r), 0);
    return { up: tool.noseRadius, down: -bottom, left: tool.noseRadius, length };
  }
  const radius = (tool.diameter ?? 0) / 2;
  return { up: radius, down: radius, left: 0, length };
}

/** Wie weit die Schneide von ihrer Mitte nach oben und unten reicht: Eckenradius bzw. halber Bohrer-Ø */
export function probeRadius(tool: ToolEntry): number {
  return isDrillKind(tool.kind) ? (tool.diameter ?? 0) / 2 : tool.noseRadius;
}

/** Abstand vom Mittelpunkt der Schneidenrundung zur linken Schneidenseite */
export function leftReach(tool: ToolEntry, shape: ToolShape): number {
  if (isDrillKind(tool.kind)) return 0;
  if (tool.kind !== 'abstecher') return tool.noseRadius;
  return -shape.cutting.reduce((m, p) => Math.min(m, p.z), -tool.noseRadius);
}

/** Stößt das Werkzeug an Würfel oder Knöpfe? Es ragt von seiner Spitze nach oben (Bohrer: nach rechts). */
export function hitsProbe(c: PathPoint, rho: number, left: number, drill: ProbeReach | null = null): boolean {
  if (drill) {
    const box = (z0: number, z1: number, r0: number, r1: number) =>
      c.z + drill.length > z0 + 1e-6 && c.z - drill.left < z1 - 1e-6 && c.r + drill.up > r0 + 1e-6 && c.r - drill.down < r1 - 1e-6;
    return (
      box(PROBE.zMin, PROBE.zMax, PROBE.rMin, PROBE.rMax) ||
      box(PROBE_MID.z - BUTTON.half, PROBE_MID.z + BUTTON.half, PROBE.rMax, PROBE.rMax + BUTTON.height) ||
      box(PROBE_MID.z - BUTTON.half, PROBE_MID.z + BUTTON.half, PROBE.rMin - BUTTON.height, PROBE.rMin) ||
      box(PROBE.zMax, PROBE.zMax + BUTTON.height, PROBE_MID.r - BUTTON.half, PROBE_MID.r + BUTTON.half)
    );
  }
  const tip = c.r - rho + 1e-6;
  const z0 = c.z - left + 1e-6;
  const z1 = c.z + left - 1e-6;
  const overlaps = (a: number, b: number) => z1 > a && z0 < b;
  if (overlaps(PROBE.zMin, PROBE.zMax) && tip < PROBE.rMax) return true;
  if (overlaps(PROBE_MID.z - BUTTON.half, PROBE_MID.z + BUTTON.half) && tip < PROBE.rMax + BUTTON.height) return true;
  return overlaps(PROBE.zMax, PROBE.zMax + BUTTON.height) && tip < PROBE_MID.r + BUTTON.half;
}

export type ProbeKey = '+X' | '−X' | '+Z' | '−Z';

/** Steht die Schneide richtig vor dem Knopf? Sonst der nächste Handgriff. */
export interface ProbePosition {
  ready: boolean;
  text: string;
  key: ProbeKey | null;
  /** Abstand zur Tastfläche und Versatz zur Knopfmitte (mm) */
  gap: number;
  offset: number;
}

const mm = (v: number) => `${formatDecimal(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)} mm`;

export function probePosition(button: ProbeButton, c: PathPoint, rho: number, left: number): ProbePosition {
  const { face, middle } = buttonFace(button);
  const tip = c.r - rho;
  const edge = c.z - left;
  const result = (ready: boolean, text: string, key: ProbeKey | null, gap: number, offset: number): ProbePosition => ({ ready, text, key, gap, offset });
  if (button === 'seite') {
    const gap = edge - face;
    const offset = c.r - middle;
    if (gap < PROBE_WINDOW.min) {
      const above = PROBE.rMax + BUTTON.height + 0.5;
      if (tip < above && edge < PROBE.zMax) return result(false, 'Heb mit +X ab, sonst stößt du an den Würfel.', '+X', gap, offset);
      return result(false, `Fahr mit +Z rechts neben den Würfel, noch ${mm(gap - PROBE_WINDOW.min - 2)}.`, '+Z', gap, offset);
    }
    if (offset > PROBE_WINDOW.side) return result(false, `Noch ${mm(offset)} zu hoch: mit −X auf die Höhe des Knopfs.`, '−X', gap, offset);
    if (offset < -PROBE_WINDOW.side) return result(false, `Noch ${mm(offset)} zu tief: mit +X auf die Höhe des Knopfs.`, '+X', gap, offset);
    if (gap > PROBE_WINDOW.max) return result(false, `Noch ${mm(gap)} entfernt: mit −Z näher heran, 15 mm reichen.`, '−Z', gap, offset);
    return result(true, `Die Schneide steht richtig vor dem Knopf, noch ${mm(gap)}.`, null, gap, offset);
  }
  const top = button === 'oben';
  const gap = top ? tip - face : face - (c.r + rho);
  const offset = c.z - middle;
  const away: ProbeKey = top ? '+X' : '−X';
  const near: ProbeKey = top ? '−X' : '+X';
  if (Math.abs(offset) > PROBE_WINDOW.side) {
    if (gap < PROBE_WINDOW.min) return result(false, `Fahr erst mit ${away} höher, sonst stößt du seitlich an den Würfel.`, away, gap, offset);
    return offset > 0
      ? result(false, `Noch ${mm(offset)} zu weit rechts: mit −Z über den Knopf.`, '−Z', gap, offset)
      : result(false, `Noch ${mm(offset)} zu weit links: mit +Z über den Knopf.`, '+Z', gap, offset);
  }
  if (gap < PROBE_WINDOW.min) return result(false, `Zu nah: Heb mit ${away} ein Stück ab.`, away, gap, offset);
  if (gap > PROBE_WINDOW.max) return result(false, `Noch ${mm(gap)} entfernt: mit ${near} näher heran, 15 mm reichen.`, near, gap, offset);
  return result(true, `Die Schneide steht richtig vor dem Knopf, noch ${mm(gap)}.`, null, gap, offset);
}
