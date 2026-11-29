import { TILE, type Placed, type Point, type TileMap } from './grid';

/** Die Werkstattkatze: schläft, sitzt und streunt herum. Reine Deko, sie stört nie. */
export type CatState = 'sitzt' | 'schlaeft' | 'laeuft';

const SPEED = 26;

export class Cat {
  x: number;
  y: number;
  state: CatState = 'sitzt';
  /** Blick nach links? */
  flip = false;
  /** so lange bleibt sie noch (s) */
  private rest = 2;
  private path: Point[] = [];
  private petted = 0;

  constructor(
    private readonly map: TileMap<Placed>,
    start: Point,
    private readonly random: () => number = Math.random,
  ) {
    this.x = start.x;
    this.y = start.y;
  }

  /** wird gerade gestreichelt (dann schnurrt sie) */
  get happy(): boolean {
    return this.petted > 0;
  }

  pet(): void {
    this.petted = 2.5;
    this.path = [];
    this.state = 'sitzt';
    this.rest = 4;
  }

  update(dt: number): void {
    this.petted = Math.max(0, this.petted - dt);
    if (this.state === 'laeuft') {
      this.walk(SPEED * dt);
      if (this.path.length > 0) return;
      this.state = this.random() < 0.4 ? 'schlaeft' : 'sitzt';
      this.rest = this.state === 'schlaeft' ? 10 + this.random() * 14 : 3 + this.random() * 6;
      return;
    }
    this.rest -= dt;
    if (this.rest > 0) return;
    const tx = Math.floor(this.random() * this.map.width);
    const ty = Math.floor(this.random() * this.map.height);
    const path = this.map.isBlocked(tx, ty) ? null : this.map.findPath({ x: this.x, y: this.y }, (x, y) => x === tx && y === ty);
    if (!path || path.length < 2) {
      this.rest = 0.5;
      return;
    }
    this.path = path;
    this.state = 'laeuft';
  }

  private walk(way: number): void {
    let rest = way;
    while (this.path.length > 0 && rest > 0) {
      const target = this.path[0]!;
      const dx = target.x - this.x;
      const dy = target.y - this.y;
      const distance = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.5) this.flip = dx < 0;
      if (distance <= rest) {
        this.x = target.x;
        this.y = target.y;
        this.path.shift();
        rest -= distance;
      } else {
        this.x += (dx / distance) * rest;
        this.y += (dy / distance) * rest;
        rest = 0;
      }
    }
  }

  near(p: Point, reach = TILE): boolean {
    return Math.hypot(this.x - p.x, this.y - p.y) <= reach;
  }
}
