import { LESSON_IDS } from '../data/lessonIds';
import type { Game } from './game';
import { tutorialDone } from './tutorialState';
import { TILE, type Placed, type Point, type TileMap } from './grid';

/** Meister Heinz in der Werkstatt: läuft mit, geht voraus und zeigt, wo es weitergeht. */

const SPEED = 54;
/** So nah kommt er dem Spieler (Pixel) */
const FOLLOW_STOP = 22;
const FOLLOW_START = 34;
/** Abstand zum Platz, auf den er zeigt */
const POINT_NEAR = 20;

export type CompanionFacing = 'down' | 'up' | 'left' | 'right';

export class Companion {
  x: number;
  y: number;
  facing: CompanionFacing = 'down';
  walking = false;
  /** seit wann er läuft (s), für die Schrittbilder */
  walkTime = 0;
  private path: Point[] = [];
  private think = 0;
  private goalKey = '';

  constructor(
    private readonly map: TileMap<Placed>,
    start: Point,
  ) {
    this.x = start.x;
    this.y = start.y;
  }

  /** target = Platz, auf den er zeigt, oder null: dann läuft er dem Spieler nach */
  update(dt: number, player: Point, target: Placed | null): void {
    this.think -= dt;
    const key = target?.id ?? 'spieler';
    if (this.think <= 0 || key !== this.goalKey) {
      this.think = 0.45;
      this.goalKey = key;
      this.plan(player, target);
    }
    this.walk(SPEED * dt);
    this.walking = this.path.length > 0;
    this.walkTime = this.walking ? this.walkTime + dt : 0;
    if (!this.walking) this.look(target ? this.center(target) : player);
  }

  private center(object: Placed): Point {
    const t = object.tiles;
    return { x: (t.x + t.width / 2) * TILE, y: (t.y + t.height) * TILE };
  }

  private plan(player: Point, target: Placed | null): void {
    const here = { x: this.x, y: this.y };
    const middle = (tx: number, ty: number): Point => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
    const free = (p: Point) => Math.hypot(p.x - player.x, p.y - player.y) >= 14;
    if (target) {
      const near = this.map.distanceTo(target, here);
      if (near <= POINT_NEAR && free(here)) {
        this.path = [];
        return;
      }
      this.path = this.map.findPath(here, (tx, ty) => this.map.distanceTo(target, middle(tx, ty)) <= POINT_NEAR && free(middle(tx, ty))) ?? [];
      return;
    }
    const distance = Math.hypot(player.x - this.x, player.y - this.y);
    if (distance < FOLLOW_START && distance > 10) {
      if (distance <= FOLLOW_STOP) this.path = [];
      return;
    }
    this.path = this.map.findPath(here, (tx, ty) => {
      const p = middle(tx, ty);
      const d = Math.hypot(p.x - player.x, p.y - player.y);
      return d >= 14 && d <= FOLLOW_STOP + 6;
    }) ?? [];
  }

  private walk(way: number): void {
    let rest = way;
    while (this.path.length > 0 && rest > 0) {
      const next = this.path[0]!;
      const dx = next.x - this.x;
      const dy = next.y - this.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 0.01) this.turn(dx, dy);
      if (distance <= rest) {
        this.x = next.x;
        this.y = next.y;
        this.path.shift();
        rest -= distance;
      } else {
        this.x += (dx / distance) * rest;
        this.y += (dy / distance) * rest;
        rest = 0;
      }
    }
  }

  private look(p: Point): void {
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    if (Math.hypot(dx, dy) > 4) this.turn(dx, dy);
  }

  private turn(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx < 0 ? 'left' : 'right';
    else this.facing = dy < 0 ? 'up' : 'down';
  }

  near(p: Point, reach = 20): boolean {
    return Math.hypot(this.x - p.x, this.y - p.y) <= reach;
  }
}

/**
 * Ist Heinz gerade da? Beim ersten Durchgang durchs Tutorial immer, auch wenn man es unterbrochen hat;
 * davor in den ersten Tagen und morgens auf einen Kaffee. Ist das Tutorial geschafft, kommt er nicht mehr,
 * auch nicht beim Wiederholen einer Lektion.
 */
export function heinzPresent(game: Game, teaching: boolean): boolean {
  const t = game.tutorial;
  if (t.paused) return true;
  if (teaching) return t.lesson === null || !t.finished.includes(t.lesson);
  return !tutorialDone(t, LESSON_IDS) && (game.clock.day <= 2 || game.clock.minute < 8 * 60);
}

/** Was Heinz sagt, wenn man ihn anspricht und er gerade nichts erklärt */
export const HEINZ_SAYINGS: readonly string[] = [
  'Heinz: Früher haben wir das mit der Feile gemacht.',
  'Heinz: Ein scharfes Werkzeug und ein ausgeschlafener Kopf, mehr braucht es nicht.',
  'Heinz: Erst denken, dann NC-Start. Andersrum wird’s teuer.',
  'Heinz: Dein Großonkel hat hier jeden Span mit Namen gekannt.',
  'Heinz: Funken sind schön an Silvester, an der Schneide nicht.',
  'Heinz: Wenn es rattert, ist entweder was zu lang oder zu schnell.',
];
