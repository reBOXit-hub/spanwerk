import { describe, expect, it } from 'vitest';
import { measurePart } from '../src/cnc/measurement';
import { StockProfile } from '../src/cnc/stock';
import { findPart } from '../src/data/parts';

describe('Bauteildaten und Messung', () => {
  it('misst Durchmesser und Länge des Anschlagbolzens innerhalb der Zeichnungstoleranz', () => {
    const part = findPart('anschlagbolzen');
    expect(part).toBeDefined();
    const stock = StockProfile.fromOutline(part!.outline);
    const result = measurePart(part!, stock, -30);

    expect(result.map((item) => item.status)).toEqual(['passend', 'passend']);
    expect(result[0]?.actual).toBeCloseTo(20, 1);
    expect(result[1]?.actual).toBeCloseTo(30, 2);
  });

  it('misst beide 1×45°-Fasen des umgespannten Distanzbolzens', () => {
    const part = findPart('distanzbolzen');
    expect(part?.setup2StockOutline).toBeDefined();
    const stock = StockProfile.fromOutline(part!.outline);
    const result = measurePart(part!, stock);

    expect(result.map((item) => item.status)).toEqual(['passend', 'passend', 'passend', 'passend']);
    expect(result[2]?.actual).toBeCloseTo(1, 1);
    expect(result[3]?.actual).toBeCloseTo(1, 1);
  });

  it('meldet Übermaß und Untermaß getrennt', () => {
    const part = findPart('anschlagbolzen')!;
    const oversized = StockProfile.fromOutline([
      { z: 0, diameter: 20.5 },
      { z: -30, diameter: 20.5 },
    ]);
    const undersized = StockProfile.fromOutline([
      { z: 0, diameter: 19.5 },
      { z: -30, diameter: 19.5 },
    ]);

    expect(measurePart(part, oversized, -30)[0]?.status).toBe('uebermass');
    expect(measurePart(part, undersized, -30)[0]?.status).toBe('untermaß');
  });
});
