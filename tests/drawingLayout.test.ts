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

describe('Zeichnung: Durchmesser außen und Einzelheiten', () => {
  it('zieht mehrere Ø mit Maßhilfslinien nach außen, den kleinsten am nächsten ans Teil', () => {
    const layout = layoutDrawing(findPart('fo-3320')!);
    const front = Math.max(...layout.outline.map((p) => p.x));
    const back = Math.min(...layout.outline.map((p) => p.x));
    const diameters = layout.dimensions.filter((d) => d.kind === 'diameter');
    expect(diameters.length).toBeGreaterThanOrEqual(3);
    for (const d of diameters) {
      const x = d.lines[0]!.x1;
      // jedes Ø-Maß steht neben dem Teil und hat zwei Hilfslinien
      expect(x > front || x < back, d.id).toBe(true);
      expect(d.lines).toHaveLength(3);
    }
    // je Seite: kleinerer Ø näher am Teil
    const right = diameters.filter((d) => d.lines[0]!.x1 > front).map((d) => ({ x: d.lines[0]!.x1, h: d.lines[0]!.y2 - d.lines[0]!.y1 })).sort((a, b) => a.x - b.x);
    for (let i = 1; i < right.length; i++) expect(right[i]!.h).toBeGreaterThanOrEqual(right[i - 1]!.h);
  });

  it('lässt den Ø am Nutgrund innen, dort führt keine Hilfslinie frei nach außen', () => {
    const layout = layoutDrawing(findPart('tt-1068')!);
    const front = Math.max(...layout.outline.map((p) => p.x));
    const back = Math.min(...layout.outline.map((p) => p.x));
    const groove = layout.dimensions.find((d) => d.id === 'groove-diameter')!;
    expect(groove.lines[0]!.x1).toBeGreaterThan(back);
    expect(groove.lines[0]!.x1).toBeLessThan(front);
  });

  it('zeigt die Nut mit Schrägflanken als Einzelheit mit beiden Winkeln', () => {
    const layout = layoutDrawing(findPart('tt-1068')!);
    expect(layout.details).toHaveLength(1);
    const detail = layout.details[0]!;
    expect(detail.letter).toBe('X');
    expect(detail.k).toBeGreaterThan(1);
    const texts = detail.marks.flatMap((m) => m.texts.map((t) => t.text));
    expect(texts).toEqual(expect.arrayContaining(['45°', '(4)']));
    // die Einzelheit liegt rechts neben dem Teil
    expect(detail.view.cx - detail.view.r).toBeGreaterThan(Math.max(...layout.outline.map((p) => p.x)));
  });

  it('zeigt am Innenkegel den Winkel und schreibt nichts über den Blattrand', () => {
    for (const id of ['sl-241', 'hb-0085', 'tt-1047', 'hb-0071', 'ps-730', 'sl-248']) {
      const layout = layoutDrawing(findPart(id)!);
      const xs = [
        ...layout.notes.flatMap((n) => n.lines.flatMap((l) => [l.x1, l.x2])),
        ...layout.dimensions.flatMap((d) => d.lines.flatMap((l) => [l.x1, l.x2])),
        ...layout.details.flatMap((d) => [d.view.cx - d.view.r, d.view.cx + d.view.r]),
      ];
      expect(Math.min(...xs), id).toBeGreaterThanOrEqual(2);
      expect(Math.max(...xs), id).toBeLessThanOrEqual(318);
    }
    const cone = layoutDrawing(findPart('sl-241')!).details.find((d) => d.id === 'kegel-1')!;
    expect(cone.marks.flatMap((m) => m.texts.map((t) => t.text))).toContain('α/2 = 17,5°');
  });
});
