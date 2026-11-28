import { describe, expect, it } from 'vitest';
import {
  applyCutting,
  DIAMETER_DRIFT_AT_END,
  diameterDrift,
  effectiveDiameterOffset,
  taylorConstants,
  taylorToolLife,
  wearIncrement,
  wearState,
} from '../src/cnc/wear';
import { findMaterial } from '../src/data/materials';

describe('Taylor-Gleichung (Konzept Abschnitt 8)', () => {
  it('T = (C / vc)^(1/n)', () => {
    expect(taylorToolLife(100, { C: 200, n: 0.25 })).toBeCloseTo(16, 10);
  });

  it('mit n = 0,25 halbieren 20 % mehr vc die Standzeit ungefähr', () => {
    const constants = { C: 400, n: 0.25 };
    const ratio = taylorToolLife(240, constants) / taylorToolLife(200, constants);
    expect(ratio).toBeCloseTo(1 / 1.2 ** 4, 10);
    expect(ratio).toBeGreaterThan(0.45);
    expect(ratio).toBeLessThan(0.55);
  });

  it('Hartmetall hält in der Mitte des Richtwerts 15 min, HSS in Titan geht gar nicht', () => {
    const steel = findMaterial('11SMnPb30')!;
    const hm = taylorConstants(steel, 'HM')!;
    expect(hm.n).toBe(0.25);
    expect(taylorToolLife(250, hm)).toBeCloseTo(15, 10);
    expect(taylorToolLife(50, taylorConstants(steel, 'HSS')!)).toBeCloseTo(30, 10);
    expect(taylorConstants(findMaterial('Ti6Al4V')!, 'HSS')).toBeNull();
  });
});

describe('Verschleiß und Maßwanderung', () => {
  const constants = { C: 250 * 15 ** 0.25, n: 0.25 };

  it('wächst je Schnittminute um 1 / T', () => {
    expect(wearIncrement(3, 250, constants)).toBeCloseTo(0.2, 10);
    expect(wearIncrement(0, 250, constants)).toBe(0);
    const used = applyCutting({ wear: 0, cuttingMinutes: 0, wearX: 0 }, 15, 250, constants);
    expect(used.wear).toBeCloseTo(1, 10);
    expect(used.cuttingMinutes).toBe(15);
    expect(wearState(used.wear)).toBe('verbraucht');
    expect(wearState(0.85)).toBe('warnung');
    expect(wearState(0.2)).toBe('gut');
  });

  it('der Außendurchmesser wird mit dem Verschleiß dicker, höchstens um den Endwert', () => {
    expect(diameterDrift(0)).toBe(0);
    expect(diameterDrift(0.5)).toBeCloseTo(DIAMETER_DRIFT_AT_END / 2, 10);
    expect(diameterDrift(3)).toBe(DIAMETER_DRIFT_AT_END);
  });

  it('Verschleißkorrektur wie im Konzept: gemessen Ø 20,040, ΔX = −0,05 bringt Ø 19,990', () => {
    const measured = 20.04;
    const corrected = measured + effectiveDiameterOffset({ wear: 0, cuttingMinutes: 0, wearX: -0.05 });
    expect(corrected).toBeCloseTo(19.99, 10);
  });
});
