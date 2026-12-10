import { StockProfile, type SavedProfile } from './stock';
import type { BarFinish } from '../data/barFinishes';

/**
 * Material, das für einen Auftrag an der Maschine bereitliegt. Ein Stück kann ein schon
 * bearbeitetes Ende haben (Rest hinter dem letzten Abstich); das bleibt gespeichert.
 */
export interface SupplyPiece {
  /** mm */
  length: number;
  count: number;
  /** Kontur am vorderen Ende */
  end?: SavedProfile;
}

export interface MachineSupply {
  materialId: string;
  diameter: number;
  pieces: SupplyPiece[];
  /** Lieferzustand der Oberfläche (gewalzt, gezogen, geschliffen); fehlt bei älteren Spielständen */
  finish?: BarFinish;
}

/** Stange, die gerade in der Spindel steckt */
export interface Bar {
  materialId: string;
  diameter: number;
  /** ganze Länge vom vorderen Ende bis zum Ende im Spindelrohr, mm */
  length: number;
  /** Werkstoffprofil am vorderen Ende (Lage in Z egal) oder null = frisch gesägt */
  end: StockProfile | null;
}

/** Kürzere Reste sind Schrott (mm) */
export const MIN_PIECE = 20;
/** So viel muss mindestens zwischen den Backen stecken (mm) */
export const MIN_GRIP = 5;

function remove(supply: MachineSupply, piece: SupplyPiece): SupplyPiece {
  piece.count--;
  if (piece.count <= 0) supply.pieces = supply.pieces.filter((p) => p !== piece);
  return { ...piece, count: 1 };
}

export function longestPiece(supply: { pieces: readonly SupplyPiece[] }): SupplyPiece | null {
  return supply.pieces.reduce<SupplyPiece | null>((best, p) => (!best || p.length > best.length ? p : best), null);
}

/** Passendes Stück für eine Spannung: das kürzeste, das lang genug ist, sonst das längste. */
export function bestPiece(pieces: readonly SupplyPiece[], wanted: number): SupplyPiece | null {
  const enough = pieces.filter((p) => p.length >= wanted - 1e-6).sort((a, b) => a.length - b.length)[0];
  return enough ?? longestPiece({ pieces });
}

export function takeLongest(supply: MachineSupply): SupplyPiece | null {
  const piece = longestPiece(supply);
  return piece ? remove(supply, piece) : null;
}

export function takePiece(supply: MachineSupply, piece: SupplyPiece | null): SupplyPiece | null {
  return piece ? remove(supply, piece) : null;
}

/** Stück zurücklegen. Zu kurze Reste fallen weg. */
export function giveBack(supply: MachineSupply, length: number, end: StockProfile | null = null): void {
  const rounded = Math.floor(length * 10 + 1e-6) / 10;
  if (rounded < MIN_PIECE) return;
  const saved = end ? end.saveEnd() : null;
  if (!saved) {
    const same = supply.pieces.find((p) => p.length === rounded && !p.end);
    if (same) same.count++;
    else supply.pieces.push({ length: rounded, count: 1 });
    return;
  }
  supply.pieces.push({ length: rounded, count: 1, end: saved });
}

export function supplyCount(supply: MachineSupply): number {
  return supply.pieces.reduce((sum, p) => sum + p.count, 0);
}
