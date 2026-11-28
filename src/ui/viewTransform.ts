/**
 * Umrechnung Werkstück-Koordinaten (z, r in mm) ↔ Bildschirm-Pixel für die
 * Simulationsansicht. Die Drehachse liegt waagerecht in der Mitte, Z nach rechts.
 */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export class ViewTransform {
  readonly scale: number;
  readonly axisY: number;
  private readonly originX: number;

  constructor(
    readonly rect: Rect,
    zMin: number,
    zMax: number,
    rMax: number,
  ) {
    const scaleZ = rect.width / (zMax - zMin);
    const scaleR = rect.height / (2 * rMax);
    // ganzzahliger Maßstab, wenn möglich – das sieht in Pixel-Art sauberer aus
    const raw = Math.min(scaleZ, scaleR);
    this.scale = raw >= 1 ? Math.floor(raw) : raw;
    const usedWidth = (zMax - zMin) * this.scale;
    this.originX = Math.round(rect.x + (rect.width - usedWidth) / 2 - zMin * this.scale);
    this.axisY = Math.round(rect.y + rect.height / 2);
  }

  x(z: number): number {
    return this.originX + z * this.scale;
  }

  y(r: number): number {
    return this.axisY - r * this.scale;
  }

  z(x: number): number {
    return (x - this.originX) / this.scale;
  }
}

export interface XY {
  x: number;
  y: number;
}

/** Schneidet ein Vieleck auf ein Rechteck zu (Sutherland-Hodgman). */
export function clipPolygon(points: readonly XY[], r: Rect): XY[] {
  type Edge = { inside: (p: XY) => boolean; cut: (a: XY, b: XY) => XY };
  const atX = (x: number) => (a: XY, b: XY): XY => ({ x, y: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) });
  const atY = (y: number) => (a: XY, b: XY): XY => ({ x: a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y), y });
  const edges: Edge[] = [
    { inside: (p) => p.x >= r.x, cut: atX(r.x) },
    { inside: (p) => p.x <= r.x + r.width, cut: atX(r.x + r.width) },
    { inside: (p) => p.y >= r.y, cut: atY(r.y) },
    { inside: (p) => p.y <= r.y + r.height, cut: atY(r.y + r.height) },
  ];
  let poly: XY[] = [...points];
  for (const edge of edges) {
    const input = poly;
    poly = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i]!;
      const prev = input[(i + input.length - 1) % input.length]!;
      if (edge.inside(cur)) {
        if (!edge.inside(prev)) poly.push(edge.cut(prev, cur));
        poly.push(cur);
      } else if (edge.inside(prev)) {
        poly.push(edge.cut(prev, cur));
      }
    }
    if (poly.length === 0) break;
  }
  return poly;
}

/**
 * Schneidet eine Strecke auf ein Rechteck zu (Liang-Barsky).
 * Gibt null zurück, wenn die Strecke ganz außerhalb liegt.
 */
export function clipLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: Rect,
): [number, number, number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const checks: [number, number][] = [
    [-dx, x1 - r.x],
    [dx, r.x + r.width - x1],
    [-dy, y1 - r.y],
    [dy, r.y + r.height - y1],
  ];
  for (const [p, q] of checks) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy];
}
