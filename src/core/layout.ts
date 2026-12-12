import { DECOR, OBJECT_TEMPLATES, WORKSHOP_OBJECTS, type FixedObjectId } from '../data/workshop';
import type { PropertyData } from '../data/properties';
import type { TileRect } from './grid';

/**
 * Einrichtung der Werkstatt auf dem Kachelraster (Konzept Abschnitt 13 „Bau-Modus“): wo was steht,
 * ob ein Platz frei ist und ob noch jeder Platz erreichbar bleibt. Reines TypeScript.
 */
export interface LayoutItem {
  /** feste Plätze: ihre Kennung; Maschinen: „drehmaschine“ bzw. „drehmaschine-M2“; Schmuck: „deko-…“ */
  id: string;
  kind: 'objekt' | 'maschine' | 'deko';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Schmuck: Bild */
  sprite?: string;
  /** Maschine: Kennung der Maschine in der Werkstatt */
  machine?: string;
}

/** Wo der Eingang ist (Kachel vor dem Tor, unten in der Mitte) */
export function entranceOf(width: number, height: number): { x: number; y: number } {
  return { x: Math.floor(width / 2), y: height - 1 };
}

const overlaps = (a: TileRect, b: TileRect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Belegte Kacheln */
function blockedGrid(width: number, height: number, items: readonly LayoutItem[]): boolean[] {
  const grid = Array.from({ length: width * height }, () => false);
  for (const it of items) {
    for (let y = it.y; y < it.y + it.height; y++) for (let x = it.x; x < it.x + it.width; x++) if (x >= 0 && y >= 0 && x < width && y < height) grid[y * width + x] = true;
  }
  return grid;
}

/** Vom Eingang aus erreichbare freie Kacheln */
function reachable(width: number, height: number, grid: readonly boolean[]): boolean[] {
  const seen = Array.from({ length: width * height }, () => false);
  const start = entranceOf(width, height);
  if (grid[start.y * width + start.x]) return seen;
  const queue: [number, number][] = [[start.x, start.y]];
  seen[start.y * width + start.x] = true;
  for (let head = 0; head < queue.length; head++) {
    const [x, y] = queue[head]!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const k = ny * width + nx;
      if (seen[k] || grid[k]) continue;
      seen[k] = true;
      queue.push([nx, ny]);
    }
  }
  return seen;
}

/** Hat das Ding eine erreichbare freie Kachel daneben? */
function accessible(item: LayoutItem, width: number, height: number, seen: readonly boolean[]): boolean {
  for (let x = item.x - 1; x <= item.x + item.width; x++) {
    for (let y = item.y - 1; y <= item.y + item.height; y++) {
      const side = (x === item.x - 1 || x === item.x + item.width) !== (y === item.y - 1 || y === item.y + item.height);
      if (!side || x < 0 || y < 0 || x >= width || y >= height) continue;
      if (seen[y * width + x]) return true;
    }
  }
  return false;
}

const xOverlap = (a: LayoutItem, b: LayoutItem) => a.x < b.x + b.width && b.x < a.x + a.width;

/**
 * Maschinen brauchen vorn einen freien Bedienplatz (eine Reihe), und zur Maschine dahinter zwei Reihen
 * Abstand: Das Bild einer Maschine ragt nach oben, sonst verdeckt sie die dahinter.
 */
function machineRules(all: readonly LayoutItem[], moved: LayoutItem, height: number): string | null {
  const machines = all.filter((i) => i.kind === 'maschine');
  for (const m of machines) {
    const front = m.y + m.height;
    if (front >= height) return 'Vor einer Maschine muss der Bedienplatz frei bleiben, nicht an der Wand.';
    const blocker = all.find((o) => o !== m && o.y <= front && o.y + o.height > front && xOverlap(o, m));
    if (blocker) return blocker === moved || m === moved ? 'Vor einer Maschine muss der Bedienplatz frei bleiben.' : 'So stünde etwas vor einer Maschine.';
    for (const other of machines) {
      if (other === m || !xOverlap(other, m)) continue;
      const gap = m.y - (other.y + other.height);
      if (gap >= 0 && gap < 2) return 'Zwischen zwei Maschinen hintereinander braucht es zwei Reihen Platz.';
    }
  }
  return null;
}

/**
 * Warum ein Ding hier nicht stehen kann (null = geht). Geprüft werden Wände, andere Dinge und dass
 * danach noch jeder Platz und der Eingang zu erreichen sind.
 */
export function placementProblem(property: Pick<PropertyData, 'width' | 'height'>, items: readonly LayoutItem[], item: LayoutItem, x: number, y: number): string | null {
  const { width, height } = property;
  const moved = { ...item, x, y };
  if (x < 0 || y < 0 || x + item.width > width || y + item.height > height) return 'Das passt nicht in die Halle.';
  const others = items.filter((o) => o.id !== item.id);
  if (others.some((o) => overlaps(o, moved))) return 'Dort steht schon etwas.';
  const entrance = entranceOf(width, height);
  if (overlaps(moved, { ...entrance, width: 1, height: 1 })) return 'Der Eingang muss frei bleiben.';
  const all = [...others, moved];
  const machineProblem = machineRules(all, moved, height);
  if (machineProblem) return machineProblem;
  const seen = reachable(width, height, blockedGrid(width, height, all));
  const stuck = all.find((o) => o.kind !== 'deko' && !accessible(o, width, height, seen));
  if (stuck) return stuck.id === item.id ? 'So kommt man nicht mehr heran: Lass daneben einen Gang frei.' : 'So wäre ein anderer Platz nicht mehr zu erreichen. Lass einen Gang frei.';
  return null;
}

/** Erste freie Stelle für ein Ding, hinten an der Wand zuerst; null = kein Platz */
export function findSpot(property: Pick<PropertyData, 'width' | 'height'>, items: readonly LayoutItem[], item: LayoutItem): { x: number; y: number } | null {
  for (let y = 0; y + item.height <= property.height; y++) {
    for (let x = 0; x + item.width <= property.width; x++) {
      if (!placementProblem(property, items, item, x, y)) return { x, y };
    }
  }
  return null;
}

/** Feste Plätze als Layout */
export function fixedItem(id: FixedObjectId, x: number, y: number): LayoutItem {
  const t = OBJECT_TEMPLATES[id];
  return { id, kind: 'objekt', x, y, width: t.width, height: t.height };
}

/** Maschine als Layout; loader = Breite des Stangenladers links daneben */
export function machineItem(id: string, machine: string, tiles: { width: number; height: number }, loader: number, x: number, y: number): LayoutItem {
  return { id, kind: 'maschine', machine, x, y, width: tiles.width + loader, height: tiles.height };
}

/** Die Garage wie im Spiel bisher: eine Maschine an fester Stelle */
export function garageLayout(machineId: string): LayoutItem[] {
  const items: LayoutItem[] = WORKSHOP_OBJECTS.map((o) =>
    o.id === 'drehmaschine' ? { id: o.id, kind: 'maschine' as const, machine: machineId, ...o.tiles } : { id: o.id, kind: 'objekt' as const, ...o.tiles },
  );
  DECOR.forEach((d, i) => items.push({ id: `deko-${i}`, kind: 'deko', sprite: d.sprite, ...d.tiles }));
  return items;
}

/**
 * Einrichtung nach dem Umzug: Maschinen hinten an der Wand, die anderen Plätze wie in der Garage
 * an den Rändern. Was so nicht passt, sucht sich die erste freie Stelle; null = passt gar nicht.
 */
export function movedLayout(property: Pick<PropertyData, 'width' | 'height'>, machines: readonly LayoutItem[]): { items: LayoutItem[]; left: LayoutItem[] } {
  const { width: w, height: h } = property;
  const items: LayoutItem[] = [];
  const left: LayoutItem[] = [];
  const put = (item: LayoutItem, x: number, y: number) => {
    const spot = placementProblem(property, items, item, x, y) ? findSpot(property, items, item) : { x, y };
    if (spot) items.push({ ...item, ...spot });
    else left.push(item);
  };
  put(fixedItem('materiallager', 0, 0), 0, 0);
  put(fixedItem('kaffee', 2, 0), 2, 0);
  let x = 3;
  for (const m of machines) {
    put(m, x, 0);
    x += m.width + 1;
  }
  put(fixedItem('werkbank', w - 2, 0), w - 2, 0);
  put(fixedItem('spaene', w - 3, 2), w - 3, 2);
  put(fixedItem('saege', 0, 3), 0, 3);
  put(fixedItem('werkzeugwagen', w - 1, 3), w - 1, 3);
  put(fixedItem('buero', 0, 5), 0, 5);
  put(fixedItem('versandtisch', w - 3, h - 2), w - 3, h - 2);
  const decor: readonly [string, number, number][] = [['ws-plant', w - 1, h - 1], ['ws-fass', 2, 3], ['ws-kisten', w - 1, h - 2], ['ws-blumen', 1, h - 1], ['ws-plant', 3, h - 1]];
  decor.forEach(([sprite, dx, dy], i) => {
    const item: LayoutItem = { id: `deko-${i}`, kind: 'deko', sprite, x: dx, y: dy, width: 1, height: 1 };
    if (!placementProblem(property, items, item, dx, dy)) items.push(item);
  });
  return { items, left };
}

export function isLayoutItem(v: unknown): v is LayoutItem {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  const int = (n: unknown) => typeof n === 'number' && Number.isInteger(n);
  return typeof o.id === 'string' && ['objekt', 'maschine', 'deko'].includes(o.kind as string) && [o.x, o.y, o.width, o.height].every(int) && (o.width as number) > 0 && (o.height as number) > 0;
}
