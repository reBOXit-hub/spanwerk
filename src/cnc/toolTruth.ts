import { isDrillKind, type ToolKind } from '../data/tools';
import { defaultOverhang } from './toolOverhang';
import { defaultLengths, isAxialTool, type ToolEntry } from './toolTable';

/**
 * Wirkliche Werkzeuglängen. Die Werkzeugtabelle enthält, was die Steuerung GLAUBT;
 * hier steht, was im Revolver WIRKLICH steckt. Erst das Vermessen mit dem Messtaster
 * bringt beides zusammen. Ohne Vermessen liegen die Schätzwerte zufällig um realistische
 * Beträge daneben; die Einbaulage (mountSeed) ist in der Werkzeugtabelle gespeichert.
 */

/** Streuung 0 … 1 aus einem Text (FNV-1a) */
export function hash01(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  // Nachmischen, damit ähnliche Namen weit auseinander liegen
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 0x100000000;
}

/** So weit liegt ein geschätztes Werkzeug daneben (mm), nach oben oder unten */
export const ESTIMATE_ERROR = { min: 0.2, max: 1.5 } as const;

function estimateError(key: string): number {
  const h = hash01(key);
  const sign = h < 0.5 ? -1 : 1;
  return sign * (ESTIMATE_ERROR.min + (ESTIMATE_ERROR.max - ESTIMATE_ERROR.min) * ((h * 2) % 1));
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

export interface ToolLengths {
  /** Länge X als Durchmessermaß */
  X: number;
  Z: number;
}

export function trueToolLengths(tool: Pick<ToolEntry, 'id' | 'plateNo' | 'mountSeed' | 'cuttingWidth'> & { overhang?: number; diameter?: number | null } & { kind: ToolKind }): ToolLengths {
  const base = defaultLengths(tool);
  // Eine neue Platte sitzt bis zu ±0,05 mm anders
  const plateX = tool.plateNo > 0 ? (hash01(`${tool.id}:X:${tool.plateNo}`) - 0.5) * 0.1 : 0;
  const plateZ = tool.plateNo > 0 ? (hash01(`${tool.id}:Z:${tool.plateNo}`) - 0.5) * 0.1 : 0;
  return {
    // weiter ausgespannt = länger (X ist ein Durchmessermaß); axiale Werkzeuge werden in Z länger, das steckt schon in defaultLengths
    // Bohrwerkzeuge sitzen in der Drehmitte, ihre Länge X ist immer 0
    X: isDrillKind(tool.kind) ? 0 : round3(base.X + (isAxialTool(tool.kind) ? 0 : 2 * ((tool.overhang ?? defaultOverhang(tool)) - defaultOverhang(tool))) + estimateError(`${tool.id}:X:${tool.mountSeed}`) + plateX),
    Z: round3(base.Z + estimateError(`${tool.id}:Z:${tool.mountSeed}`) + plateZ),
  };
}

/** Abweichung „Steuerung minus Wirklichkeit“ (0 = richtig vermessen) */
export function lengthError(tool: ToolEntry): ToolLengths {
  const truth = trueToolLengths(tool);
  return { X: tool.lengthX - truth.X, Z: tool.lengthZ - truth.Z };
}
