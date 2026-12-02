import type { StockProfile } from '../cnc/stock';
import type { ToolShape } from '../cnc/toolShape';
import type { PathPoint } from '../cnc/toolpath';
import type { Rect } from '../ui/viewTransform';

/**
 * Blick in die Bohrung: Die Kamera schwenkt um die senkrechte Achse vor die Stirnseite (bis 45°), damit man
 * bei Bohrer und Bohrstange in das Loch hineinsieht. Gezeichnet wird schräg von vorne:
 *
 *   u = z · cos a − y · sin a     (waagrecht im Bild)      v = x     (senkrecht)
 *
 * Ein Kreis mit Radius R bei z wird so zur Ellipse mit den Halbachsen R · sin a (waagrecht) und R (senkrecht).
 * Das Werkstück entsteht als Folge von Zylindern von hinten nach vorne (Maler-Verfahren). Das Innere der
 * Bohrung sieht man nur durch die Öffnungen: Jede tiefere Stelle wird auf die Schnittmenge aller
 * Öffnungs-Ellipsen davor beschnitten. Das Werkzeug liegt in der Ebene y = 0.
 */

export interface XY {
  x: number;
  y: number;
}

/** Ein Stück Werkstück mit gleichem Außen- und Innenradius (Innenradius 0 = voll) */
export interface ProfileRun {
  z0: number;
  z1: number;
  outer: number;
  inner: number;
}

/** Werkstück in Stücke gleicher Radien zerlegen, von hinten (kleines z) nach vorne */
export function profileRuns(stock: StockProfile, step = 0.1, zMin = Number.NEGATIVE_INFINITY): ProfileRun[] {
  const back = Math.max(zMin, stock.materialBack() ?? stock.zStart);
  const front = stock.materialFront();
  if (front === null || front <= back) return [];
  const runs: ProfileRun[] = [];
  const same = (a: number, b: number) => Math.abs(a - b) < 0.03;
  for (let z = back; z < front; z += step) {
    const z1 = Math.min(front, z + step);
    const segs = stock.intervalsAt(stock.indexAt((z + z1) / 2));
    if (segs.length === 0) continue;
    const outer = segs[segs.length - 1]!;
    const inner = segs[0]! > 1e-3 ? segs[0]! : 0;
    const last = runs.at(-1);
    if (last && Math.abs(last.z1 - z) < 1e-6 && same(last.outer, outer) && same(last.inner, inner)) last.z1 = z1;
    else runs.push({ z0: z, z1, outer, inner });
  }
  return runs;
}

/** Vieleck einer Ellipse (Kreis mit Radius r an der Stelle z, schräg gesehen) */
export function ellipse(z: number, r: number, angle: number, segments = 36): { u: number; v: number }[] {
  const cu = z * Math.cos(angle);
  const half = r * Math.sin(angle);
  return Array.from({ length: segments }, (_, i) => {
    const t = (i / segments) * Math.PI * 2;
    return { u: cu + half * Math.cos(t), v: r * Math.sin(t) };
  });
}

const cross = (o: XY, a: XY, b: XY) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Konvexe Hülle (Andrew), gegen den Uhrzeigersinn in x/y */
export function hull(points: readonly XY[]): XY[] {
  if (points.length < 3) return [...points];
  const pts = [...points].sort((p, q) => p.x - q.x || p.y - q.y);
  const lower: XY[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: XY[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Schnitt eines Vielecks mit einem konvexen Vieleck (Sutherland-Hodgman); clip im Gegenuhrzeigersinn */
export function clipConvex(subject: readonly XY[], clip: readonly XY[]): XY[] {
  let out = [...subject];
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const inside = (p: XY) => cross(a, b, p) >= -1e-9;
    const cut = (p: XY, q: XY): XY => {
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const den = (b.x - a.x) * dy - (b.y - a.y) * dx;
      const t = Math.abs(den) < 1e-12 ? 0 : ((b.x - a.x) * (a.y - p.y) - (b.y - a.y) * (a.x - p.x)) / den;
      return { x: p.x + dx * t, y: p.y + dy * t };
    };
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const p = input[k]!;
      const q = input[(k + 1) % input.length]!;
      if (inside(q)) {
        if (!inside(p)) out.push(cut(p, q));
        out.push(q);
      } else if (inside(p)) out.push(cut(p, q));
    }
  }
  return out;
}

/** Zeichenfläche (Phaser.Graphics oder ein Ersatz im Test) */
export interface Painter {
  fill(points: readonly XY[], color: number, alpha?: number): void;
}

export interface BoreViewColors {
  body: number;
  bodyLight: number;
  face: number;
  wall: number;
  step: number;
  bottom: number;
  chuck: number;
  chuckFace: number;
  jaw: number;
  tool: number;
  toolDark: number;
  insert: number;
}

export interface BoreViewInput {
  stock: StockProfile;
  /** Werkzeug: Mittelpunkt der Schneidenrundung und Form (Maschinenkoordinaten, r = Radius) */
  tool: { center: PathPoint; shape: ToolShape } | null;
  /** Spannbacken: Ø, an dem gespannt ist, und Länge der Backen */
  jaws: { grip: number; length: number; height: number };
  /** Schwenkwinkel in Rad (0 = Seitenansicht, π/4 = 45°) */
  angle: number;
}

/** Bildausschnitt: Mitte und Maßstab (px je mm) */
export interface BoreCamera {
  u: number;
  v: number;
  scale: number;
}

/** Kamera für den Blick in die Bohrung: Stirnseite rechts der Mitte, das ganze Werkstück passt hinein */
export function boreCamera(stock: StockProfile, angle: number, rect: Rect, maxScale: number): BoreCamera {
  const front = stock.materialFront() ?? 0;
  const radius = Math.max(4, stock.maxRadius());
  const scale = Math.min(maxScale, (rect.height * 0.42) / (radius + 3));
  return { u: front * Math.cos(angle) - (rect.width * 0.12) / scale, v: 0, scale };
}

export function drawBoreView(p: Painter, rect: Rect, camera: BoreCamera, input: BoreViewInput, colors: BoreViewColors): void {
  const a = input.angle;
  const toScreen = (q: { u: number; v: number }): XY => ({
    x: rect.x + rect.width / 2 + (q.u - camera.u) * camera.scale,
    y: rect.y + rect.height / 2 - (q.v - camera.v) * camera.scale,
  });
  const ell = (z: number, r: number) => ellipse(z, r, a).map(toScreen);
  const fill = (points: readonly XY[], color: number, alpha = 1) => {
    if (points.length >= 3) p.fill(points, color, alpha);
  };
  const ccw = (pts: XY[]) => hull(pts);
  // Bildschirm-y zeigt nach unten: Für den Schnitt die Punkte in die Gegenrichtung drehen
  const clipShape = (pts: XY[]) => hull(pts.map((q) => ({ x: q.x, y: -q.y }))).map((q) => ({ x: q.x, y: -q.y }));
  const intersect = (subject: XY[], clips: XY[][]) => {
    let out = subject.map((q) => ({ x: q.x, y: -q.y }));
    for (const c of clips) out = clipConvex(out, c.map((q) => ({ x: q.x, y: -q.y })));
    return out.map((q) => ({ x: q.x, y: -q.y }));
  };

  // Futter: Zylinder hinter den Backen, Backen oben und unten
  const chuckBack = -input.jaws.length - 26;
  const chuckFront = -input.jaws.length;
  fill(ccw([...ell(chuckBack, 46), ...ell(chuckFront, 46)]), colors.chuck);
  fill(ell(chuckFront, 46), colors.chuckFace);
  const { grip, length, height } = input.jaws;
  for (const sign of [1, -1]) {
    const box = [
      { u: -length * Math.cos(a), v: sign * grip },
      { u: 0, v: sign * grip },
      { u: 0, v: sign * (grip + height) },
      { u: -length * Math.cos(a), v: sign * (grip + height) },
    ].map(toScreen);
    fill(box, colors.jaw);
  }

  // Werkstück außen, von hinten nach vorne; die Stirn jedes Absatzes ist heller
  const runs = profileRuns(input.stock, 0.1, chuckFront);
  for (const run of runs) {
    fill(ccw([...ell(run.z0, run.outer), ...ell(run.z1, run.outer)]), colors.body);
    // Lichtkante oben
    const top = (z: number) => ellipse(z, run.outer, a).filter((q) => q.v > run.outer * 0.55).map(toScreen);
    fill(ccw([...top(run.z0), ...top(run.z1)]), colors.bodyLight, 0.7);
    fill(ell(run.z1, run.outer), colors.face);
  }

  // Bohrung: von der Stirn in die Tiefe, jede Stelle nur durch die Öffnungen davor sichtbar
  const bore = [...runs].reverse();
  const clips: XY[][] = [];
  /** Öffnungen mit ihrer Lage in z: Das Werkzeug sieht man nur durch die vor seiner Spitze */
  const openings: { z: number; clip: XY[] }[] = [];
  for (let i = 0; i < bore.length; i++) {
    const run = bore[i]!;
    if (run.inner <= 0) {
      // voller Grund: Die letzte Öffnung zeigt den Boden (Kegel der Bohrerspitze oder Planfläche)
      break;
    }
    clips.push(clipShape(ell(run.z1, run.inner)), clipShape(ell(run.z0, run.inner)));
    openings.push({ z: run.z1, clip: clips[clips.length - 2]! }, { z: run.z0, clip: clips[clips.length - 1]! });
    // Wand: alles, was man durch dieses Rohrstück sieht
    fill(intersect(clipShape([...ell(run.z1, run.inner), ...ell(run.z0, run.inner)]), clips.slice(0, -1)), colors.wall);
    const next = bore[i + 1];
    if (!next) {
      // durchgebohrt: dunkel
      fill(intersect(clipShape(ell(run.z0, run.inner)), clips), colors.bottom);
      break;
    }
    if (next.inner < run.inner - 0.03) {
      // Absatz oder Grund: Ringfläche bzw. Boden an z0
      fill(intersect(clipShape(ell(run.z0, run.inner)), clips), next.inner > 0 ? colors.step : colors.bottom);
    }
  }

  // Werkzeug in der Ebene y = 0: vor der Stirn ganz, in der Bohrung nur durch die Öffnungen
  const tool = input.tool;
  if (!tool) return;
  const front = input.stock.materialFront() ?? 0;
  const project = (pts: readonly { z: number; r: number }[]) => pts.map((q) => toScreen({ u: (tool.center.z + q.z) * Math.cos(a), v: tool.center.r + q.r }));
  const split = toScreen({ u: front * Math.cos(a), v: 0 }).x;
  const outside = (pts: XY[]) => pts.length < 3 ? [] : intersect(pts, [clipShape([{ x: split, y: -1e5 }, { x: 1e5, y: -1e5 }, { x: 1e5, y: 1e5 }, { x: split, y: 1e5 }])]);
  const tipZ = tool.center.z - tool.shape.noseRadius;
  const ahead = openings.filter((o) => o.z >= tipZ - 1e-6).map((o) => o.clip);
  const inside = (pts: XY[]) => pts.length < 3 || ahead.length === 0 ? [] : intersect(intersect(pts, [clipShape([{ x: -1e5, y: -1e5 }, { x: split, y: -1e5 }, { x: split, y: 1e5 }, { x: -1e5, y: 1e5 }])]), ahead);
  const parts: [readonly { z: number; r: number }[], number][] = [
    [tool.shape.block ?? [], colors.toolDark],
    [tool.shape.body, colors.tool],
    [tool.shape.insert.length > 0 ? tool.shape.insert : tool.shape.cutting, colors.insert],
  ];
  for (const [pts, color] of parts) {
    if (pts.length < 3) continue;
    const poly = clipShape(project(pts));
    fill(inside(poly), color);
    fill(outside(poly), color);
  }
}
