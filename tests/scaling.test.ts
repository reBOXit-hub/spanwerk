import { describe, expect, it } from 'vitest';
import { computeIntegerZoom } from '../src/core/scaling';

describe('computeIntegerZoom', () => {
  it('nutzt ×2 bei einem 1280 × 720 Fenster', () => {
    expect(computeIntegerZoom(1280, 720)).toBe(2);
  });

  it('nutzt ×3 bei Full HD (1920 × 1080)', () => {
    expect(computeIntegerZoom(1920, 1080)).toBe(3);
  });

  it('nutzt ×4 bei 2560 × 1440', () => {
    expect(computeIntegerZoom(2560, 1440)).toBe(4);
  });

  it('richtet sich nach der knapperen Seite', () => {
    // breit genug für ×4, aber nur hoch genug für ×2
    expect(computeIntegerZoom(2560, 800)).toBe(2);
  });

  it('rundet immer ab, damit nichts abgeschnitten wird', () => {
    expect(computeIntegerZoom(1919, 1080)).toBe(2);
  });

  it('ist nie kleiner als 1', () => {
    expect(computeIntegerZoom(300, 200)).toBe(1);
    expect(computeIntegerZoom(0, 0)).toBe(1);
    expect(computeIntegerZoom(Number.NaN, 720)).toBe(1);
  });
});
