import { describe, expect, it } from 'vitest';
import { cuttingPower, cuttingSpeed, mainTime, spindleSpeed, theoreticalRoughness } from '../src/cnc/formulas';
import { formatDecimal, parseDecimal } from '../src/core/decimal';

// Beispielwerte aus dem Konzept, Abschnitte 9 und 10.4
describe('CNC-Formeln', () => {
  it('Drehzahl: vc = 200 m/min an Ø 20 mm ergibt etwa 3.183 1/min', () => {
    expect(spindleSpeed(200, 20)).toBeCloseTo(3183.1, 1);
  });

  it('Schnittgeschwindigkeit ist die Umkehrung der Drehzahl', () => {
    expect(cuttingSpeed(spindleSpeed(200, 20), 20)).toBeCloseTo(200, 9);
  });

  it('Hauptzeit: L = 50 mm, n = 2.000 1/min, f = 0,25 mm/U ergibt 0,1 min = 6 s', () => {
    expect(mainTime(50, 2000, 0.25)).toBeCloseTo(0.1, 9);
    expect(mainTime(50, 2000, 0.25) * 60).toBeCloseTo(6, 9);
  });

  it('Rautiefe: f = 0,1 mm/U und rε = 0,4 mm ergibt etwa 3,1 µm', () => {
    expect(theoreticalRoughness(0.1, 0.4)).toBeCloseTo(3.125, 6);
  });

  it('Rautiefe: doppelter Vorschub vervierfacht die Rautiefe', () => {
    expect(theoreticalRoughness(0.2, 0.4) / theoreticalRoughness(0.1, 0.4)).toBeCloseTo(4, 9);
  });

  it('Schnittleistung: C45, ap = 3, f = 0,3, vc = 180, kc = 2.000 ergibt 5,4 kW', () => {
    expect(cuttingPower(3, 0.3, 180, 2000)).toBeCloseTo(5.4, 9);
  });
});

describe('Zahleneingabe', () => {
  it('nimmt Dezimalkomma und Dezimalpunkt an', () => {
    expect(parseDecimal('1,5')).toBe(1.5);
    expect(parseDecimal('1.5')).toBe(1.5);
    expect(parseDecimal(' -1,6 ')).toBe(-1.6);
    expect(parseDecimal('−2')).toBe(-2);
    expect(parseDecimal(',5')).toBe(0.5);
    expect(parseDecimal('20')).toBe(20);
  });

  it('lehnt Unsinn ab', () => {
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
    expect(parseDecimal('-')).toBeNull();
  });

  it('zeigt Zahlen mit Dezimalkomma ohne überflüssige Nullen', () => {
    expect(formatDecimal(1.5)).toBe('1,5');
    expect(formatDecimal(20)).toBe('20');
    expect(formatDecimal(0.1234, 3)).toBe('0,123');
    expect(formatDecimal(-0.0001)).toBe('0');
  });
});
