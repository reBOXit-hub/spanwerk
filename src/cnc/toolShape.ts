import { threadInsertRadius } from '../data/norms';
import { boringBarGeometry, drillGeometry, isDrillKind, TAP_CHAMFER_PITCHES, type DrillKind, type ToolData } from '../data/tools';
import { defaultOverhang } from './toolOverhang';

/**
 * Form eines Außendrehmeißels (Schneidenlage 3) in Werkstück-Koordinaten:
 * z nach rechts, r nach oben, Ursprung = Mittelpunkt der Schneidenrundung.
 *
 * - Schneidenrundung: Kreis mit Radius rε um den Ursprung
 * - Schneidteil: die Wendeschneidplatte von der Ecke bis zur nutzbaren Schneidenlänge
 * - Körper: Plattenrest und Halter dahinter. Berührt der Material, ist das ein Crash.
 *
 * Die Hauptschneide steht unter 87° zur Z-Achse (Einstellwinkel 93°), die
 * Nebenschneide um den Plattenwinkel ε weiter gedreht.
 */
export interface Pt {
  z: number;
  r: number;
}

export interface ToolShape {
  noseRadius: number;
  /** konvexes Vieleck des Schneidteils (ohne Kreis), relativ zum Rundungsmittelpunkt */
  cutting: Pt[];
  /** konvexes Vieleck von Plattenrest und Halter */
  body: Pt[];
  /** Werkzeugaufnahme (Klemmhalter) oberhalb der Ausspannung; fehlt bei reinen Schneidenformen */
  block?: Pt[];
  /** komplette Platte zum Zeichnen: Ecke, Hauptschneide, ferne Ecke, Nebenschneide */
  insert: Pt[];
  cuttingEdgeLength: number;
  /** Gewindedrehmeißel: Die Spitze wird je Steigung passend geformt (threadShapeFor) */
  threadInsert?: boolean;
}

/** Winkel der Hauptschneide zur +Z-Achse in Grad */
export const MAIN_EDGE_ANGLE = 87;
/** Breite des Schafts in mm */
const HOLDER_SIZE = 15;
/** Werkzeugaufnahme am Revolver: Lage in Z neben der Schneide und Höhe (mm) */
const BLOCK = { turning: { left: 4, right: 30 }, grooving: { left: -7, right: 19 }, height: 30 } as const;

function blockAt(span: { left: number; right: number }, overhang: number): Pt[] {
  return [
    { z: span.left, r: overhang },
    { z: span.right, r: overhang },
    { z: span.right, r: overhang + BLOCK.height },
    { z: span.left, r: overhang + BLOCK.height },
  ];
}

const deg = (d: number) => (d * Math.PI) / 180;

/** Nur die Schneidenrundung, ohne Platte und Halter (für Tests und Bohrer). */
export function circleShape(noseRadius: number): ToolShape {
  return { noseRadius, cutting: [], body: [], insert: [], cuttingEdgeLength: Number.POSITIVE_INFINITY };
}

/** Spannzangenfutter, in dem die Bohrwerkzeuge stecken: Länge und Radius in mm */
export const DRILL_HOLDER = { length: 40, radius: 16 } as const;

/** Höhe der Kegelspitze eines Bohrwerkzeugs: Spitze bis voller Ø (mm) */
export function drillTipLength(diameter: number, pointAngle: number): number {
  return diameter / 2 / Math.tan(deg(pointAngle / 2));
}

/**
 * Bohrwerkzeug in der Drehmitte, Spitze im Ursprung, Schaft nach rechts (+z). Die Kegelspitze hat
 * den echten Spitzenwinkel; darum bleibt im Sackloch der Kegel stehen und ein Anbohrer macht eine Fase.
 * Das Vieleck reicht über die Drehachse (−r), damit es auch außermittig richtig abträgt.
 */
function drillShape(kind: DrillKind, diameter: number, pointAngle: number, overhang: number): ToolShape {
  const g = drillGeometry(kind, diameter);
  const R = diameter / 2;
  const h = drillTipLength(diameter, pointAngle);
  const flute = Math.max(h, g.flute);
  const shank = Math.min(R, g.shank / 2) * 0.98;
  const end = Math.max(flute + 1, overhang);
  const cutting: Pt[] = flute - h > 1e-9
    ? [{ z: 0, r: 0 }, { z: h, r: R }, { z: flute, r: R }, { z: flute, r: -R }, { z: h, r: -R }]
    : [{ z: 0, r: 0 }, { z: h, r: R }, { z: h, r: -R }];
  return {
    noseRadius: 0,
    cutting,
    body: [
      { z: flute, r: -shank },
      { z: end, r: -shank },
      { z: end, r: shank },
      { z: flute, r: shank },
    ],
    block: [
      { z: end, r: -DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: -DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: DRILL_HOLDER.radius },
      { z: end, r: DRILL_HOLDER.radius },
    ],
    insert: cutting,
    cuttingEdgeLength: flute,
  };
}

/** Eckpunkte einer rhombischen Platte (Schneidenlage 3) um den Rundungsmittelpunkt */
function insertCorners(rho: number, angle: number, le: number): { t1: Pt; t2: Pt; A: Pt; B: Pt; F: Pt } {
  const eps = deg(angle);
  const a1 = deg(MAIN_EDGE_ANGLE);
  const a2 = a1 - eps;
  const bis = (a1 + a2) / 2;
  const e1 = { z: Math.cos(a1), r: Math.sin(a1) };
  const e2 = { z: Math.cos(a2), r: Math.sin(a2) };
  // theoretische (spitze) Schneidenecke T: auf der Winkelhalbierenden hinter dem Kreismittelpunkt
  const dT = rho / Math.sin(eps / 2);
  const T = { z: -Math.cos(bis) * dT, r: -Math.sin(bis) * dT };
  const along = (e: Pt, len: number): Pt => ({ z: T.z + e.z * len, r: T.r + e.r * len });
  // Berührpunkte der Schneiden am Kreis
  const tangent = rho / Math.tan(eps / 2);
  const t1 = along(e1, tangent);
  const t2 = along(e2, tangent);
  const A = along(e1, le); // Ende der Hauptschneide
  const B = along(e2, le); // Ende der Nebenschneide
  const F = { z: A.z + B.z - T.z, r: A.r + B.r - T.r }; // ferne Plattenecke
  return { t1, t2, A, B, F };
}

/**
 * Bohrstange (Schneidenlage 2): dieselbe Platte, an der Z-Achse gespiegelt, sodass das Material über
 * der Schneide liegt. Darunter der runde Schaft, dessen Achse um die Spitzenhöhe unter der Spitze liegt,
 * hinten die axiale Aufnahme am Revolver.
 */
function boringShape(tool: ToolData, overhang: number): ToolShape {
  const rho = tool.noseRadius;
  const le = tool.cuttingEdgeLength;
  const flip = (p: Pt): Pt => ({ z: p.z, r: -p.r });
  const { t1, t2, A, B, F } = insertCorners(rho, tool.insertAngle ?? 55, le);
  const d = tool.diameter ?? 8;
  const g = boringBarGeometry(d);
  // Achse des Schafts relativ zum Rundungsmittelpunkt; die Spitze liegt rε über dem Mittelpunkt
  const axis = rho - g.tipHeight;
  const half = d / 2;
  const front = rho + 0.5;
  const end = Math.max(front + 1, overhang);
  return {
    noseRadius: rho,
    cutting: [t2, B, A, t1].map(flip),
    body: hullPolygon([flip(A), flip(F), flip(B), { z: end, r: axis - half }, { z: end, r: axis + half }, { z: front, r: axis + half }, { z: front, r: axis - half }]),
    block: [
      { z: end, r: axis - DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: axis - DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: axis + DRILL_HOLDER.radius },
      { z: end, r: axis + DRILL_HOLDER.radius },
    ],
    insert: [t2, B, F, A, t1].map(flip),
    cuttingEdgeLength: le,
  };
}

export function buildToolShape(tool: ToolData & { overhang?: number }): ToolShape {
  const overhang = tool.overhang ?? defaultOverhang(tool);
  if (tool.kind === 'drehen-innen') return boringShape(tool, overhang);
  if (tool.kind === 'gewindebohrer') return tapShape(tool, overhang);
  if (isDrillKind(tool.kind)) {
    const d = tool.diameter ?? 8;
    return drillShape(tool.kind, d, tool.insertAngle ?? drillGeometry(tool.kind, d).pointAngle, overhang);
  }
  if (tool.kind === 'abstecher') {
    const halfWidth = tool.cuttingWidth / 2;
    const width = Math.max(0, halfWidth - 0.1);
    const bladeEnd = tool.cuttingEdgeLength;
    const holderEnd = Math.max(bladeEnd + 1, overhang);
    return {
      noseRadius: tool.noseRadius,
      cutting: [
        { z: -halfWidth, r: 0 },
        { z: halfWidth, r: 0 },
        { z: halfWidth, r: bladeEnd },
        { z: -halfWidth, r: bladeEnd },
      ],
      body: [
        { z: -width, r: bladeEnd },
        { z: width, r: bladeEnd },
        { z: width, r: holderEnd },
        { z: -width, r: holderEnd },
      ],
      insert: [
        { z: -halfWidth, r: 0 },
        { z: halfWidth, r: 0 },
        { z: halfWidth, r: bladeEnd },
        { z: -halfWidth, r: bladeEnd },
      ],
      block: blockAt(BLOCK.grooving, overhang),
      cuttingEdgeLength: bladeEnd,
    };
  }
  if (tool.kind === 'gewinde-aussen' || tool.kind === 'gewinde-innen') return threadShape(tool, overhang);
  if (tool.kind === 'drehen-aussen' && tool.insertAngle === 0) return roundShape(tool.noseRadius, overhang);
  if (tool.kind !== 'drehen-aussen' || tool.insertAngle === null) {
    return circleShape(tool.noseRadius);
  }
  const { t1, t2, A, B, F } = insertCorners(tool.noseRadius, tool.insertAngle, tool.cuttingEdgeLength);
  const rho = tool.noseRadius;
  const le = tool.cuttingEdgeLength;
  const top = Math.max(A.r + 1, overhang);
  return {
    noseRadius: rho,
    cutting: [t2, B, A, t1],
    block: blockAt(BLOCK.turning, overhang),
    body: [A, { z: A.z, r: top }, { z: B.z + HOLDER_SIZE, r: top }, { z: B.z + HOLDER_SIZE, r: B.r }, B],
    insert: [t2, B, F, A, t1],
    cuttingEdgeLength: le,
  };
}

/**
 * Gewindedrehmeißel: symmetrische 60°-Spitze, radial zur Achse. Außen zeigt die Spitze nach unten,
 * innen (gespiegelt) nach oben; dann trägt ein runder Schaft wie bei der Bohrstange.
 */
/** 60°-Spitze mit Spitzenradius rho, Flanken bis zur Höhe height (Außen-Lage, Spitze nach unten) */
function threadCutting(rho: number, height: number): Pt[] {
  const half = deg(30);
  // Berührpunkte der Flanken am Spitzenkreis und obere Enden der Flanken
  const t1 = { z: -rho * Math.cos(half), r: -rho * Math.sin(half) };
  const t2 = { z: rho * Math.cos(half), r: -rho * Math.sin(half) };
  const reach = (height - t1.r) * Math.tan(half);
  return [t1, t2, { z: t2.z + reach, r: height }, { z: t1.z - reach, r: height }];
}

const pitchShapes = new WeakMap<ToolShape, Map<number, ToolShape>>();

/**
 * Gewindeplatte für eine Steigung: Spitzenradius nach Norm. Die Lage (außen/innen) kommt aus der
 * Grundform; Körper und Aufnahme bleiben gleich.
 */
export function threadShapeFor(base: ToolShape, pitch: number): ToolShape {
  let byPitch = pitchShapes.get(base);
  if (!byPitch) {
    byPitch = new Map();
    pitchShapes.set(base, byPitch);
  }
  const known = byPitch.get(pitch);
  if (known) return known;
  // innen ist die Platte gespiegelt: die Flanken reichen nach unten
  const inner = base.cutting.some((p) => p.r < -0.5);
  const rho = threadInsertRadius(pitch, inner);
  const cutting = threadCutting(rho, base.cuttingEdgeLength).map((p) => (inner ? { z: p.z, r: -p.r } : p));
  const shape = { ...base, noseRadius: rho, cutting, insert: cutting };
  byPitch.set(pitch, shape);
  return shape;
}

function threadShape(tool: ToolData, overhang: number): ToolShape {
  const rho = tool.noseRadius;
  const height = tool.cuttingEdgeLength;
  const cutting = threadCutting(rho, height);
  const left = cutting[3]!;
  const right = cutting[2]!;
  const kind = { threadInsert: true as const };
  if (tool.kind === 'gewinde-aussen') {
    const top = Math.max(height + 1, overhang);
    return {
      noseRadius: rho,
      cutting,
      body: [{ z: left.z, r: height }, { z: right.z + 12, r: height }, { z: right.z + 12, r: top }, { z: left.z, r: top }],
      block: blockAt(BLOCK.turning, overhang),
      insert: cutting,
      cuttingEdgeLength: height,
      ...kind,
    };
  }
  const flip = (p: Pt): Pt => ({ z: p.z, r: -p.r });
  const d = tool.diameter ?? 10;
  const g = boringBarGeometry(d);
  const axis = rho - g.tipHeight;
  const bar = d / 2;
  const front = Math.max(right.z, 0.5) + 0.5;
  const end = Math.max(front + 1, overhang);
  return {
    noseRadius: rho,
    cutting: cutting.map(flip),
    body: hullPolygon([{ z: front, r: axis - bar }, { z: end, r: axis - bar }, { z: end, r: axis + bar }, { z: front, r: Math.min(axis + bar, -height) }]),
    block: [
      { z: end, r: axis - DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: axis - DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: axis + DRILL_HOLDER.radius },
      { z: end, r: axis + DRILL_HOLDER.radius },
    ],
    insert: cutting.map(flip),
    cuttingEdgeLength: height,
    ...kind,
  };
}

/**
 * Gewindebohrer, Spitze im Ursprung, Schaft nach +z. Schneiden tut in der Simulation ein voller Zahn am Ende
 * des Anschnitts (2,5 Gänge hinter der Spitze): Je Umdrehung kerbt er das Muttergewinde bis zum Nenn-Ø.
 * Der Kern des Gewindebohrers ist etwas dünner als das Kernloch; ist das Loch zu klein oder zu flach, stößt
 * er an: Er bricht.
 */
function tapShape(tool: ToolData, overhang: number): ToolShape {
  const d = tool.diameter ?? 8;
  const pitch = tool.pitch ?? 1.25;
  const rho = threadInsertRadius(pitch, true);
  const chamfer = TAP_CHAMFER_PITCHES * pitch;
  // Kern des Gewindebohrers knapp unter dem kleinsten Kernloch D1 = D − 1,0825 · P
  const core = (d - 1.25 * pitch) / 2;
  const height = 0.75 * pitch;
  const tooth = threadCutting(rho, height).map((p) => ({ z: p.z + chamfer, r: -p.r + d / 2 - rho }));
  const flute = Math.max(chamfer + pitch, tool.cuttingEdgeLength);
  const end = Math.max(flute + 1, overhang);
  return {
    noseRadius: 0,
    cutting: tooth,
    body: [
      { z: 0, r: -core },
      { z: end, r: -core },
      { z: end, r: core },
      { z: 0, r: core },
    ],
    block: [
      { z: end, r: -DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: -DRILL_HOLDER.radius },
      { z: end + DRILL_HOLDER.length, r: DRILL_HOLDER.radius },
      { z: end, r: DRILL_HOLDER.radius },
    ],
    insert: [{ z: 0, r: -core }, { z: chamfer, r: -d / 2 }, { z: flute, r: -d / 2 }, { z: flute, r: d / 2 }, { z: chamfer, r: d / 2 }, { z: 0, r: core }],
    cuttingEdgeLength: flute,
  };
}

/** Rundplatte: der ganze Kreis schneidet; der Halter sitzt darüber, schräg nach rechts */
function roundShape(rho: number, overhang: number): ToolShape {
  const top = Math.max(rho + 6, overhang);
  return {
    noseRadius: rho,
    cutting: [],
    body: [{ z: -rho * 0.35, r: rho * 0.95 }, { z: rho + 10, r: rho * 0.95 }, { z: rho + 10, r: top }, { z: -rho * 0.35, r: top }],
    block: blockAt(BLOCK.turning, overhang),
    insert: Array.from({ length: 16 }, (_, k) => ({ z: rho * Math.cos((k * Math.PI) / 8), r: rho * Math.sin((k * Math.PI) / 8) })),
    cuttingEdgeLength: rho,
  };
}

/**
 * Größte Schnitttiefe, die die Platte schafft, bevor Plattenrest oder Halter
 * das Material berühren: radial (Längsdrehen) und axial (Plandrehen), in mm.
 * Wegen der Schneidenwinkel ist das etwas weniger als die Schneidenlänge.
 */
export function cuttingCapacity(shape: ToolShape): { radial: number; axial: number } {
  const B = shape.cutting[1];
  const A = shape.cutting[2];
  if (!A || !B) return { radial: Number.POSITIVE_INFINITY, axial: Number.POSITIVE_INFINITY };
  // Bohrstange: gespiegelt, die Hauptschneide zeigt nach unten
  return { radial: Math.abs(A.r) + shape.noseRadius, axial: B.z + shape.noseRadius };
}

/** Untere und obere Kante einer konvexen Hülle, beide von links nach rechts. */
export interface Hull {
  lower: Pt[];
  upper: Pt[];
  zMin: number;
  zMax: number;
}

const cross = (o: Pt, a: Pt, b: Pt) => (a.z - o.z) * (b.r - o.r) - (a.r - o.r) * (b.z - o.z);

/** Konvexe Hülle (Andrew-Verfahren). null bei weniger als einem Punkt. */
export function convexHull(points: readonly Pt[]): Hull | null {
  if (points.length === 0) return null;
  const pts = [...points].sort((p, q) => p.z - q.z || p.r - q.r);
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (const p of pts) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) >= 0) upper.pop();
    upper.push(p);
  }
  return { lower, upper, zMin: pts[0]!.z, zMax: pts[pts.length - 1]!.z };
}

/** Konvexe Hülle als geschlossenes Vieleck im Umlaufsinn (zum Zeichnen) */
export function hullPolygon(points: readonly Pt[]): Pt[] {
  const hull = convexHull(points);
  if (!hull) return [];
  return [...hull.lower, ...hull.upper.slice(1, -1).reverse()];
}

/** Wert einer Hüllkante bei z (pick: kleinster oder größter Wert bei senkrechten Stücken). */
export function chainAt(chain: readonly Pt[], z: number, pick: 'min' | 'max'): number | null {
  if (chain.length === 1) {
    const only = chain[0]!;
    return Math.abs(only.z - z) < 1e-12 ? only.r : null;
  }
  let result: number | null = null;
  for (let i = 0; i < chain.length - 1; i++) {
    const a = chain[i]!;
    const b = chain[i + 1]!;
    if (z < Math.min(a.z, b.z) || z > Math.max(a.z, b.z)) continue;
    let value: number;
    if (Math.abs(b.z - a.z) < 1e-12) {
      value = pick === 'min' ? Math.min(a.r, b.r) : Math.max(a.r, b.r);
    } else {
      value = a.r + ((b.r - a.r) * (z - a.z)) / (b.z - a.z);
    }
    if (result === null || (pick === 'min' ? value < result : value > result)) result = value;
  }
  return result;
}

/** Fläche, die ein Vieleck überstreicht, wenn sein Ursprung von a nach b fährt. */
export function sweepPolygon(polygon: readonly Pt[], a: Pt, b: Pt): Hull | null {
  if (polygon.length === 0) return null;
  const points: Pt[] = [];
  for (const p of polygon) {
    points.push({ z: p.z + a.z, r: p.r + a.r }, { z: p.z + b.z, r: p.r + b.r });
  }
  return convexHull(points);
}
