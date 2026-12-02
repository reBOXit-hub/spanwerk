import { describe, expect, it } from 'vitest';
import { clipConvex, drawBoreView, ellipse, hull, profileRuns, type XY } from '../src/scenes/boreView';
import { StockProfile } from '../src/cnc/stock';
import { buildToolShape } from '../src/cnc/toolShape';
import { drillTool } from '../src/data/tools';

describe('Blick in die Bohrung', () => {
  it('zerlegt das Werkstück in Stücke gleicher Radien', () => {
    const stock = new StockProfile(-30, 0, 10, 0, 0.01);
    stock.sweep({ z: 2, r: 0 }, { z: -12, r: 0 }, buildToolShape(drillTool('bohrer', 8, 'B8')));
    const runs = profileRuns(stock, 0.1);
    expect(runs[0]).toMatchObject({ outer: 10, inner: 0 });
    // vorne die Bohrung Ø 8
    const front = runs.at(-1)!;
    expect(front.inner).toBeCloseTo(4, 1);
    expect(front.z1).toBeCloseTo(0, 6);
  });

  it('ein Kreis wird schräg gesehen zur Ellipse mit R · sin a und R', () => {
    const pts = ellipse(0, 10, Math.PI / 4, 64);
    const width = Math.max(...pts.map((p) => p.u)) - Math.min(...pts.map((p) => p.u));
    const height = Math.max(...pts.map((p) => p.v)) - Math.min(...pts.map((p) => p.v));
    expect(width).toBeCloseTo(20 * Math.SQRT1_2, 1);
    expect(height).toBeCloseTo(20, 1);
  });

  it('schneidet konvexe Vielecke', () => {
    const square = (x: number, y: number, s: number): XY[] => hull([{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }]);
    const cut = clipConvex(square(0, 0, 2), square(1, 1, 2));
    const xs = cut.map((p) => p.x);
    const ys = cut.map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([1, 2, 1, 2]);
  });

  it('zeichnet Werkstück, Bohrung und Werkzeug ohne Fehler', () => {
    const stock = new StockProfile(-30, 0, 10, 0, 0.01);
    const drill = buildToolShape(drillTool('bohrer', 8, 'B8'));
    stock.sweep({ z: 2, r: 0 }, { z: -12, r: 0 }, drill);
    const fills: number[] = [];
    drawBoreView({ fill: (pts) => fills.push(pts.length) }, { x: 0, y: 0, width: 400, height: 300 }, { u: 0, v: 0, scale: 6 },
      { stock, tool: { center: { z: -5, r: 0 }, shape: drill }, jaws: { grip: 10, length: 12, height: 4 }, angle: Math.PI / 4 },
      { body: 1, bodyLight: 2, face: 3, wall: 4, step: 5, bottom: 6, chuck: 7, chuckFace: 8, jaw: 9, tool: 10, toolDark: 11, insert: 12 });
    expect(fills.length).toBeGreaterThan(8);
    expect(fills.every((n) => n >= 3)).toBe(true);
  });
});
