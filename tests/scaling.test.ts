import { describe, expect, it } from 'vitest';
import { computeZoom, GAME_HEIGHT, GAME_WIDTH } from '../src/core/scaling';

describe('computeZoom', () => {
  it('füllt 16:9-Fenster ganz aus', () => {
    expect(computeZoom(1280, 720)).toBe(2);
    expect(computeZoom(1920, 1080)).toBe(3);
    expect(computeZoom(2560, 1440)).toBe(4);
  });

  it('füllt auch ein Laptop-Fenster mit Browserleisten bis an zwei Ränder', () => {
    for (const [w, h] of [[1366, 625], [1536, 703], [1280, 593], [900, 800]] as const) {
      const zoom = computeZoom(w, h);
      const width = GAME_WIDTH * zoom;
      const height = GAME_HEIGHT * zoom;
      expect(width).toBeLessThanOrEqual(w + 1e-9);
      expect(height).toBeLessThanOrEqual(h + 1e-9);
      expect(Math.min(w - width, h - height)).toBeCloseTo(0, 6);
      expect(width / height).toBeCloseTo(16 / 9, 9);
    }
  });

  it('richtet sich nach der knapperen Seite', () => {
    expect(computeZoom(2560, 720)).toBe(2);
    expect(computeZoom(640, 2000)).toBe(1);
  });

  it('wird nie winzig und verträgt ungültige Werte', () => {
    expect(computeZoom(0, 0)).toBe(0.5);
    expect(computeZoom(Number.NaN, 720)).toBe(1);
  });
});
