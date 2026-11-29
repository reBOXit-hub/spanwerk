/** Kachelraster der Werkstatt: Kollision, Wegsuche und „was steht neben mir?“. Einheit: Pixel, Kachel 16 × 16. */
export const TILE = 16;

export interface Point {
  x: number;
  y: number;
}

/** Rechteck in Kacheln */
export interface TileRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Placed {
  id: string;
  tiles: TileRect;
}

/** Halbe Breite und Tiefe der Standfläche einer Figur */
const FEET = { halfWidth: 5, depth: 5 } as const;

export class TileMap<T extends Placed = Placed> {
  readonly width: number;
  readonly height: number;
  readonly objects: readonly T[];
  private readonly blocked: boolean[];

  /** decor = Felder, die nur im Weg stehen */
  constructor(width: number, height: number, objects: readonly T[], decor: readonly TileRect[] = []) {
    this.width = width;
    this.height = height;
    this.objects = objects;
    this.blocked = Array.from({ length: width * height }, () => false);
    for (const tiles of [...objects.map((o) => o.tiles), ...decor]) {
      for (let y = tiles.y; y < tiles.y + tiles.height; y++) {
        for (let x = tiles.x; x < tiles.x + tiles.width; x++) this.blocked[y * width + x] = true;
      }
    }
  }

  isBlocked(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) return true;
    return this.blocked[ty * this.width + tx]!;
  }

  /** Passt die Standfläche mit Fußpunkt (x, y)? */
  fits(x: number, y: number): boolean {
    const left = Math.floor((x - FEET.halfWidth) / TILE);
    const right = Math.floor((x + FEET.halfWidth - 1e-6) / TILE);
    const top = Math.floor((y - FEET.depth) / TILE);
    const bottom = Math.floor((y - 1e-6) / TILE);
    for (let ty = top; ty <= bottom; ty++) {
      for (let tx = left; tx <= right; tx++) if (this.isBlocked(tx, ty)) return false;
    }
    return true;
  }

  /** Um (dx, dy) verschieben; an Hindernissen gleitet die Figur entlang. */
  move(from: Point, dx: number, dy: number): Point {
    let { x, y } = from;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
    for (let i = 0; i < steps; i++) {
      if (this.fits(x + dx / steps, y)) x += dx / steps;
      if (this.fits(x, y + dy / steps)) y += dy / steps;
    }
    return { x, y };
  }

  /** Abstand der Füße zu einem Objekt in Pixeln */
  distanceTo(object: Placed, p: Point): number {
    const t = object.tiles;
    const dx = Math.max(t.x * TILE - p.x - FEET.halfWidth, 0, p.x - FEET.halfWidth - (t.x + t.width) * TILE);
    const dy = Math.max(t.y * TILE - p.y, 0, p.y - FEET.depth - (t.y + t.height) * TILE);
    return Math.hypot(dx, dy);
  }

  /** Nächstes Objekt in Reichweite */
  nearest(p: Point, reach: number): T | null {
    let best: T | null = null;
    let bestDistance = reach;
    for (const object of this.objects) {
      const d = this.distanceTo(object, p);
      if (d <= bestDistance) {
        bestDistance = d;
        best = object;
      }
    }
    return best;
  }

  /** Kürzester Weg (Breitensuche, ohne Diagonalen) als Fußpunkte; null, wenn kein Ziel erreichbar ist. */
  findPath(from: Point, isGoal: (tx: number, ty: number) => boolean): Point[] | null {
    const sx = Math.floor(from.x / TILE);
    const sy = Math.floor((from.y - 1) / TILE);
    if (this.isBlocked(sx, sy)) return null;
    const key = (x: number, y: number) => y * this.width + x;
    const cameFrom = new Map<number, number>([[key(sx, sy), -1]]);
    const queue: [number, number][] = [[sx, sy]];
    for (let head = 0; head < queue.length; head++) {
      const [x, y] = queue[head]!;
      if (isGoal(x, y)) {
        const path: Point[] = [];
        for (let k = key(x, y); k >= 0; k = cameFrom.get(k)!) {
          path.unshift({ x: (k % this.width) * TILE + TILE / 2, y: Math.floor(k / this.width) * TILE + TILE - 5 });
        }
        return path;
      }
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (this.isBlocked(nx, ny) || cameFrom.has(key(nx, ny))) continue;
        cameFrom.set(key(nx, ny), key(x, y));
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  /** Weg zu einem freien Feld neben dem Objekt; Felder davor (unten) werden bevorzugt. */
  pathTo(object: Placed, from: Point): Point[] | null {
    const t = object.tiles;
    const inX = (x: number) => x >= t.x && x < t.x + t.width;
    const inY = (y: number) => y >= t.y && y < t.y + t.height;
    const front = this.findPath(from, (x, y) => inX(x) && y === t.y + t.height);
    return front ?? this.findPath(from, (x, y) => (inX(x) && y === t.y - 1) || (inY(y) && (x === t.x - 1 || x === t.x + t.width)));
  }
}
