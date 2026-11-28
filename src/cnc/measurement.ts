import type { PartDefinition, PartDimension } from '../data/parts';
import type { StockProfile } from './stock';

export type MeasurementStatus = 'passend' | 'uebermass' | 'untermaß' | 'nicht messbar';

export interface MeasurementResult {
  dimension: PartDimension;
  actual: number | null;
  lowerLimit: number;
  upperLimit: number;
  status: MeasurementStatus;
}

function measuredLength(stock: StockProfile): number | null {
  const front = stock.materialFront();
  const back = stock.materialBack();
  return front === null || back === null ? null : front - back;
}

function measureDimension(stock: StockProfile, dimension: PartDimension): number | null {
  if (dimension.kind === 'length') return measuredLength(stock);
  if (dimension.kind === 'diameter') {
    if (dimension.z === undefined) return null;
    return stock.diameterAt(dimension.z);
  }
  if (dimension.z === undefined) return null;
  const z = dimension.z;
  const front = stock.materialFront();
  const back = stock.materialBack();
  if (front === null || back === null) return null;
  const inside = (position: number) => Math.min(front - stock.dz / 2, Math.max(back + stock.dz / 2, position));
  const a = stock.diameterAt(inside(z - 0.5));
  const b = stock.diameterAt(inside(z + 0.5));
  if (a === null || b === null) return null;
  return Math.abs(a - b) / 2;
}

export function measurePart(part: PartDefinition, stock: StockProfile, cutoffZ?: number): MeasurementResult[] {
  return part.dimensions.map((dimension) => {
    const front = stock.materialFront();
    const actual = dimension.kind === 'length' && cutoffZ !== undefined
      ? front === null ? null : front - cutoffZ
      : measureDimension(stock, dimension);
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
