import type { PartDefinition, PartDimension, PartOutlinePoint } from '../data/parts';
import type { StockProfile } from './stock';

export type MeasurementStatus = 'passend' | 'uebermass' | 'untermaß' | 'nicht messbar';

export interface MeasurementResult {
  dimension: PartDimension;
  actual: number | null;
  lowerLimit: number;
  upperLimit: number;
  status: MeasurementStatus;
}

function measureDimension(stock: StockProfile, outline: readonly PartOutlinePoint[], dimension: PartDimension): number | null {
  switch (dimension.kind) {
    case 'length':
      return measuredStep(stock, outline, dimension);
    case 'diameter':
      return dimension.z === undefined ? null : stock.diameterAt(dimension.z);
    case 'groove':
      return grooveWidth(stock, dimension);
    default:
      return chamferSize(stock, outline, dimension);
  }
}

/** Durchmesser der Sollkontur knapp neben z (side: +1 rechts, −1 links) */
function outlineBeside(outline: readonly PartOutlinePoint[], z: number, side: 1 | -1): number {
  const at = z + side * 0.05;
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    if (Math.abs(a.z - b.z) < 1e-9 || at < Math.min(a.z, b.z) || at > Math.max(a.z, b.z)) continue;
    return a.diameter + ((b.diameter - a.diameter) * (at - a.z)) / (b.z - a.z);
  }
  return 0;
}

/** Wirkliche Lage einer Schulter nahe z: dort, wo der Durchmesser die halbe Stufenhöhe kreuzt */
function shoulderNear(stock: StockProfile, outline: readonly PartOutlinePoint[], z: number): number | null {
  const right = outlineBeside(outline, z, 1);
  const left = outlineBeside(outline, z, -1);
  if (Math.abs(right - left) < 0.2) return null;
  const middle = (right + left) / 2;
  let best: number | null = null;
  for (let p = z - 2.5; p < z + 2.5; p += stock.dz) {
    const a = stock.diameterAt(p);
    const b = stock.diameterAt(p + stock.dz);
    if (a === null || b === null || (a - middle) * (b - middle) > 0 || a === b) continue;
    // die Stufe muss in dieselbe Richtung gehen
    if (Math.sign(a - b) !== Math.sign(left - right)) continue;
    if (best === null || Math.abs(p + stock.dz / 2 - z) < Math.abs(best - z)) best = p + stock.dz / 2;
  }
  return best;
}

function measuredStep(stock: StockProfile, outline: readonly PartOutlinePoint[], dimension: PartDimension): number | null {
  const zFront = Math.max(...outline.map((p) => p.z));
  const zBack = Math.min(...outline.map((p) => p.z));
  const locate = (z: number): number | null => {
    if (z >= zFront - 1e-6) return stock.materialFront();
    if (z <= zBack + 1e-6) return stock.materialBack();
    return shoulderNear(stock, outline, z);
  };
  const a = locate(dimension.zFrom ?? zFront);
  const b = locate(dimension.zTo ?? zBack);
  return a === null || b === null ? null : Math.abs(a - b);
}

/** Breite eines Einstichs auf halber Tiefe */
function grooveWidth(stock: StockProfile, dimension: PartDimension): number | null {
  const z = dimension.z ?? 0;
  const bottom = stock.diameterAt(z);
  const wallZ = dimension.nominal / 2 + 1.2;
  const right = stock.diameterAt(z + wallZ);
  const left = stock.diameterAt(z - wallZ);
  if (bottom === null || right === null || left === null) return null;
  const middle = (bottom + Math.min(right, left)) / 2;
  if (Math.min(right, left) - bottom < 0.2) return null;
  let a = z;
  let b = z;
  while ((stock.diameterAt(a + stock.dz) ?? 1e9) < middle && a < z + 10) a += stock.dz;
  while ((stock.diameterAt(b - stock.dz) ?? 1e9) < middle && b > z - 10) b -= stock.dz;
  return a - b + stock.dz;
}

/** Fase: radiale Höhe zwischen dem Zylinder daneben und der Kante */
function chamferSize(stock: StockProfile, outline: readonly PartOutlinePoint[], dimension: PartDimension): number | null {
  const z = dimension.z ?? 0;
  const front = stock.materialFront();
  const back = stock.materialBack();
  if (front === null || back === null) return null;
  const towardsFront = outlineBeside(outline, z, 1) < outlineBeside(outline, z, -1);
  const side = towardsFront ? 1 : -1;
  const zFront = Math.max(...outline.map((p) => p.z));
  const zBack = Math.min(...outline.map((p) => p.z));
  const nominalEdge = z + (side * dimension.nominal) / 2;
  const edge = Math.abs(nominalEdge - zFront) < 0.05 ? front : Math.abs(nominalEdge - zBack) < 0.05 ? back : nominalEdge;
  const small = stock.diameterAt(Math.min(front - stock.dz / 2, Math.max(back + stock.dz / 2, edge - (side * stock.dz) / 2)));
  const big = stock.diameterAt(edge - side * (dimension.nominal + 0.4));
  return small === null || big === null ? null : Math.abs(big - small) / 2;
}

export function measurePart(part: PartDefinition, stock: StockProfile, cutoffZ?: number): MeasurementResult[] {
  return part.dimensions.map((dimension) => {
    const front = stock.materialFront();
    const actual = dimension.kind === 'length' && cutoffZ !== undefined
      && (dimension.zTo === undefined || dimension.zTo <= Math.min(...part.outline.map((p) => p.z)) + 1e-6)
      ? front === null ? null : front - cutoffZ
      : measureDimension(stock, part.outline, dimension);
    const lowerLimit = dimension.nominal + dimension.lowerDeviation;
    const upperLimit = dimension.nominal + dimension.upperDeviation;
    const status: MeasurementStatus =
      actual === null
        ? 'nicht messbar'
        : actual > upperLimit
          ? 'uebermass'
          : actual < lowerLimit
            ? 'untermaß'
            : 'passend';
    return { dimension, actual, lowerLimit, upperLimit, status };
  });
}
