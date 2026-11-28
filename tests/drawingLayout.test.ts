import { describe, expect, it } from 'vitest';
import { findPart } from '../src/data/parts';
import { chooseScale, dimensionText, layoutDrawing, outlineDiameterAt, toleranceText } from '../src/ui/drawingLayout';

describe('Technische Zeichnung', () => {
  const part = findPart('distanzbolzen')!;
  const layout = layoutDrawing(part);
  const dim = (id: string) => layout.dimensions.find((d) => d.id === id)!;

  it('schreibt Toleranzen wie auf der Zeichnung', () => {
    expect(toleranceText(-0.2, 0.2)).toBe('±0,2');
    expect(toleranceText(-0.021, 0)).toBe('0/−0,021');
    expect(toleranceText(0.1, 0.3)).toBe('+0,3/+0,1');
    expect(dimensionText(part.dimensions[0]!)).toBe('Ø20 ±0,2');
    expect(dimensionText(part.dimensions[1]!)).toBe('40 ±0,3');
  });

  it('wählt den größten genormten Maßstab, der aufs Blatt passt', () => {
    expect(layout.scale).toBe(5);
    expect(layout.scaleLabel).toBe('5 : 1');
    expect(chooseScale(200, 80, 1)).toBe(1);
  });

  it('zeichnet an beiden Fasen eine durchgezogene Körperkante über den vollen Ø 20', () => {
    expect(layout.edges).toHaveLength(2);
    const lengths = layout.edges.map((e) => e.y2 - e.y1);
    for (const length of lengths) expect(length).toBeCloseTo(20 * layout.scale, 6);
    const xs = layout.edges.map((e) => e.x1).sort((a, b) => a - b);
    expect(xs[1]! - xs[0]!).toBeCloseTo(38 * layout.scale, 6);
  });

  it('setzt das Durchmessermaß an seine Messstelle und lässt die Pfeile die Kontur berühren', () => {
    const diameter = dim('diameter');
    const line = diameter.lines[0]!;
    const front = Math.max(...layout.outline.map((p) => p.x));
    expect(front - line.x1).toBeCloseTo(20 * layout.scale, 6);
    expect(line.y2 - line.y1).toBeCloseTo(20 * layout.scale, 6);
    expect(diameter.arrows.map((a) => a.y)).toEqual([line.y1, line.y2]);
    expect(diameter.text.rotate).toBe(-90);
  });

  it('legt das Längenmaß mit Hilfslinien unter das Bauteil, von Planfläche zu Planfläche', () => {
    const length = dim('length');
    const dimLine = length.lines[2]!;
    const bottom = Math.max(...layout.outline.map((p) => p.y));
    expect(dimLine.y1).toBeGreaterThan(bottom);
    expect(dimLine.x2 - dimLine.x1).toBeCloseTo(40 * layout.scale, 6);
    expect(length.text.y).toBeLessThan(dimLine.y1);
  });

  it('zeigt mit den Fasen-Hinweislinien genau auf die Fasen', () => {
    const front = dim('chamfer-front');
    const back = dim('chamfer-back');
    const xFront = Math.max(...layout.outline.map((p) => p.x));
    const xBack = Math.min(...layout.outline.map((p) => p.x));
    expect(xFront - front.arrows[0]!.x).toBeCloseTo(0.5 * layout.scale, 6);
    expect(back.arrows[0]!.x - xBack).toBeCloseTo(0.5 * layout.scale, 6);
    // vordere Fase nach rechts beschriftet, hintere nach links
    expect(front.text.x).toBeGreaterThan(front.arrows[0]!.x);
    expect(back.text.x).toBeLessThan(back.arrows[0]!.x);
  });

  it('liest den Durchmesser der Kontur an Fase und Zylinder', () => {
    expect(outlineDiameterAt(part.outline, -20)).toBeCloseTo(20);
    expect(outlineDiameterAt(part.outline, -0.5)).toBeCloseTo(19);
    expect(outlineDiameterAt(part.outline, 0)).toBeCloseTo(18);
  });
});
