import { drillGeometry, isDrillKind, type ToolData } from '../data/tools';

/**
 * Ausspannung der Werkzeuge: Zu kurz, und der Halter stößt an Werkstück oder Spannmittel.
 * Zu lang, und das Werkzeug schwingt: rauere Fläche, mehr Verschleiß, Bruchgefahr.
 */
export const OVERHANG_RANGE = { min: 12, max: 70 } as const;
/** Bis hierhin ist ein Drehmeißel stabil (mm) */
const TURNING_LIMIT = 30;

type OverhangTool = Pick<ToolData, 'kind' | 'cuttingWidth'> & { diameter?: number | null };

/** Übliche Ausspannung beim Einbau in mm */
export function defaultOverhang(tool: OverhangTool): number {
  if (tool.kind === 'drehen-aussen') return 25;
  if (tool.kind === 'abstecher') return overhangLimit(tool);
  if (isDrillKind(tool.kind)) return drillGeometry(tool.kind, tool.diameter ?? 8).overhang;
  return 60;
}

/** Größte Ausspannung, die noch ruhig läuft; schmale Stechklingen vertragen nur das 10-Fache ihrer Breite. */
export function overhangLimit(tool: OverhangTool): number {
  if (tool.kind === 'drehen-aussen') return TURNING_LIMIT;
  if (tool.kind === 'abstecher') return Math.max(OVERHANG_RANGE.min, 10 * tool.cuttingWidth);
  return Number.POSITIVE_INFINITY;
}

/** 1 = in Ordnung, darüber um so viel zu lang */
export function overhangFactor(tool: OverhangTool & { overhang?: number }): number {
  return Math.max(1, (tool.overhang ?? defaultOverhang(tool)) / overhangLimit(tool));
}
