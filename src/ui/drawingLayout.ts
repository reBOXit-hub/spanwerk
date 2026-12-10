import { formatDecimal } from '../core/decimal';
import { findMaterial } from '../data/materials';
import type { DetailMark, PartDefinition, PartDetail, PartDimension, PartOutlinePoint } from '../data/parts';

/**
 * Berechnet eine technische Zeichnung (Seitenansicht) aus den Bauteildaten:
 * Umriss, Körperkanten, Mittellinie, Maße nach Art von DIN ISO 129 und das Schriftfeld.
 * Reine Geometrie ohne DOM, damit sie testbar ist; gezeichnet wird in partDrawing.ts.
 *
 * Koordinaten: Zeichnungseinheiten (1 Einheit = 1 mm auf dem Blatt), y nach unten.
 */

export interface DPoint {
  x: number;
  y: number;
}

export interface DLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Maßpfeil: Spitze bei (x, y), zeigt in Richtung angle (Bogenmaß, 0 = nach rechts) */
export interface DArrow {
  x: number;
  y: number;
  angle: number;
}

export interface DText {
  x: number;
  y: number;
  text: string;
  /** Drehung in Grad (−90 = von unten nach oben lesbar) */
  rotate: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface DrawingDimension {
  id: string;
  kind: PartDimension['kind'];
  lines: DLine[];
  arrows: DArrow[];
  text: DText;
}

export interface TitleBlockCell {
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  bold?: boolean;
}

export interface DrawingLayout {
  width: number;
  height: number;
  /** Zeichnungseinheiten je mm am Bauteil */
  scale: number;
  /** Maßstab als Text, z. B. „5 : 1“ */
  scaleLabel: string;
  /** geschlossener Umriss (oben von rechts nach links, unten zurück) */
  outline: DPoint[];
  /** sichtbare Körperkanten an Absätzen und Fasen (durchgezogen) */
  edges: DLine[];
  /** Halbschnitt bei Bohrungen: geschnittene Fläche oben (schraffiert), sonst null */
  section: DPoint[] | null;
  /** schmale Volllinien: Kern-Ø von Gewinden */
  thin: DLine[];
  /** Hinweise mit Hinweislinie (Radien, Freistiche) */
  notes: { id: string; lines: DLine[]; arrows: DArrow[]; text: DText }[];
  centerline: DLine;
  dimensions: DrawingDimension[];
  /** Oberflächenangaben: Haken (Linien) mit Text */
  surfaces: { lines: DLine[]; text: DText }[];
  /** Einzelheiten: Kreis im Hauptbild und vergrößerter Ausschnitt daneben */
  details: DrawingDetail[];
  /** Bereich von Bauteil und Maßen (für den Ausschnitt auf dem kleinen Klemmbrett) */
  partBox: { x: number; y: number; width: number; height: number };
  titleBlock: TitleBlockCell[];
}

export interface DrawingDetail {
  id: string;
  letter: string;
  /** Kreis um das Element im Hauptbild, mit Kennbuchstaben */
  marker: { cx: number; cy: number; r: number };
  markerText: DText;
  /** Ausschnitt neben dem Teil */
  view: { cx: number; cy: number; r: number };
  /** Abbildung Hauptbild → Einzelheit: p' = to + (p − from) · k */
  k: number;
  from: DPoint;
  to: DPoint;
  /** „X (5 : 1)“ über dem Ausschnitt */
  label: DText;
  marks: { lines: DLine[]; arrows: DArrow[]; texts: DText[] }[];
}

export const SHEET = { width: 320, height: 200 } as const;
/** Breite der Spalte rechts für Einzelheiten und größter Radius eines Ausschnitts (eine bzw. zwei Einzelheiten) */
const DETAIL_COLUMN = 100;
const DETAIL_RADIUS = { one: 40, two: 30 } as const;
const DETAIL_LETTERS = ['X', 'Y'] as const;
/** Ein Element gilt als klein, wenn sein Ausschnitt im Hauptbild höchstens so groß ist */
const SMALL_DETAIL = 12;
/** Zeichenbereich für Bauteil und Maße (über dem Schriftfeld) */
const AREA = { x: 12, y: 8, width: 296, height: 148 } as const;
/** genormte Maßstäbe (ISO 5455), größter zuerst */
const SCALES = [10, 5, 2, 1, 0.5, 0.2] as const;
/** Einzelheiten dürfen auch 20 : 1 (ebenfalls nach ISO 5455) */
const DETAIL_SCALES = [20, 10, 5, 2, 1] as const;
/** Schriftgröße der Maße und ungefähre Zeichenbreite (monospace) */
export const DIM_FONT = 9;
const CHAR_WIDTH = DIM_FONT * 0.6;
/** Abstand der ersten Maßlinie vom Bauteil und zwischen gestaffelten Maßlinien */
const FIRST_LEVEL = 12;
const LEVEL_STEP = 12;
/** Platz über dem Bauteil für Hinweislinien (Fasen) */
const TOP_SPACE = 22;
/** Abstand der Durchmessermaße, die neben dem Teil stehen */
const SIDE_STEP = 13;
/** So weit läuft die Hinweislinie einer Fase höchstens zur Seite */
const LEADER_RUN = 14;

const fmt = (value: number, digits = 2) => formatDecimal(value, digits);

/** Toleranztext: „±0,2“ bei gleichen Abmaßen, sonst „+0,1/−0,2“. */
export function toleranceText(lower: number, upper: number): string {
  if (Math.abs(upper + lower) < 1e-9) return upper === 0 ? '' : `±${fmt(upper, 3)}`;
  const signed = (value: number) => (value > 0 ? `+${fmt(value, 3)}` : value < 0 ? `−${fmt(-value, 3)}` : '0');
  return `${signed(upper)}/${signed(lower)}`;
}

/** Maßtext wie auf der Zeichnung, z. B. „Ø20 ±0,2“, „40 ±0,3“ oder „1 × 45°“. */
export function dimensionText(dimension: PartDimension): string {
  if (dimension.kind === 'chamfer' || dimension.kind === 'thread') return dimension.label;
  const tolerance = toleranceText(dimension.lowerDeviation, dimension.upperDeviation);
  const nominal = dimension.kind === 'diameter' || dimension.kind === 'bore' ? `Ø${fmt(dimension.nominal)}` : fmt(dimension.nominal);
  return tolerance ? `${nominal} ${tolerance}` : nominal;
}

/** Durchmesser der Kontur bei z (bei senkrechten Stücken der größere Wert). */
export function outlineDiameterAt(outline: readonly PartOutlinePoint[], z: number): number {
  let result = 0;
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    const zLow = Math.min(a.z, b.z);
    const zHigh = Math.max(a.z, b.z);
    if (z < zLow - 1e-9 || z > zHigh + 1e-9) continue;
    const d = Math.abs(b.z - a.z) < 1e-9 ? Math.max(a.diameter, b.diameter) : a.diameter + ((b.diameter - a.diameter) * (z - a.z)) / (b.z - a.z);
    result = Math.max(result, d);
  }
  return result;
}

/**
 * Größter genormter Maßstab, bei dem Bauteil und Maße in den Zeichenbereich passen.
 * Höhenstufen der Längenmaße und Randbreite können vom Maßstab abhängen.
 */
export function chooseScale(length: number, maxDiameter: number, levels: number | ((scale: number) => number), margin: (scale: number) => number = () => 40, reserved = 0): number {
  for (const scale of SCALES) {
    const count = typeof levels === 'number' ? levels : levels(scale);
    const bottom = FIRST_LEVEL + Math.max(0, count - 1) * LEVEL_STEP + 4;
    const fitsWidth = length * scale <= AREA.width - reserved - margin(scale);
    const fitsHeight = maxDiameter * scale + TOP_SPACE + bottom <= AREA.height;
    if (fitsWidth && fitsHeight) return scale;
  }
  return 0.2;
}

interface LengthSlot {
  dimension: PartDimension;
  zFrom: number;
  zTo: number;
  /** Text passt nicht zwischen die Hilfslinien und steht rechts daneben */
  tight: boolean;
  level: number;
}

/** Längenmaße auf Ebenen verteilen: kurze innen, nebeneinander liegende teilen sich eine Ebene. */
function packLengths(dims: readonly PartDimension[], zFront: number, scale: number): LengthSlot[] {
  const taken: [number, number][][] = [];
  return [...dims]
    .sort((a, b) => a.nominal - b.nominal)
    .map((dimension) => {
      const a = dimension.zFrom ?? zFront;
      const b = dimension.zTo ?? zFront - dimension.nominal;
      const zFrom = Math.max(a, b);
      const zTo = Math.min(a, b);
      const width = dimensionText(dimension).length * CHAR_WIDTH;
      const tight = (zFrom - zTo) * scale < width + 8;
      const from = zTo * scale - 7;
      const to = zFrom * scale + (tight ? width + 10 : 1);
      let level = 0;
      while (taken[level]?.some(([p, q]) => from < q && to > p)) level++;
      (taken[level] ??= []).push([from, to]);
      return { dimension, zFrom, zTo, tight, level };
    });
}

/** Passt der Text eines Durchmessermaßes zwischen die Konturlinien? Sonst steht es neben dem Teil. */
function fitsInside(dimension: PartDimension, sectionLength: number, scale: number): boolean {
  return dimensionText(dimension).length * CHAR_WIDTH + 4 <= dimension.nominal * scale && sectionLength * scale >= DIM_FONT + 6;
}

function scaleLabel(scale: number): string {
  return scale >= 1 ? `${fmt(scale)} : 1` : `1 : ${fmt(1 / scale)}`;
}

/** Segment der Kontur, das die Fase bei z bildet (Z und Ø ändern sich gleichzeitig). */
function chamferSegment(outline: readonly PartOutlinePoint[], z: number): [PartOutlinePoint, PartOutlinePoint] | null {
  let best: [PartOutlinePoint, PartOutlinePoint] | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    if (Math.abs(a.z - b.z) < 1e-9 || Math.abs(a.diameter - b.diameter) < 1e-9) continue;
    const distance = Math.abs((a.z + b.z) / 2 - z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = [a, b];
    }
  }
  return best;
}

export function layoutDrawing(part: PartDefinition): DrawingLayout {
  const outline = part.outline;
  const zFront = Math.max(...outline.map((p) => p.z));
  const zBack = Math.min(...outline.map((p) => p.z));
  const length = zFront - zBack;
  const maxDiameter = Math.max(...outline.map((p) => p.diameter));
  const lengthDims = part.dimensions.filter((d) => d.kind === 'length' || d.kind === 'groove');
  const diameterDims = part.dimensions.filter((d) => d.kind === 'diameter' || (d.kind === 'thread' && !d.inner));
  const bore = part.bore ?? [];
  const sectioned = bore.length > 1;
  /** Länge des zylindrischen Stücks an der Messstelle */
  const flatAt = (z: number): number => {
    const d = outlineDiameterAt(outline, z);
    let a = z;
    let b = z;
    while (a < zFront && Math.abs(outlineDiameterAt(outline, a + 0.25) - d) < 0.01) a += 0.25;
    while (b > zBack && Math.abs(outlineDiameterAt(outline, b - 0.25) - d) < 0.01) b -= 0.25;
    return a - b;
  };
  /** Ist die Kontur von z bis zum Ende (dir = +1 vorne, −1 hinten) nirgends dicker als d? Dann ist der Weg für eine Hilfslinie frei. */
  const freeTowards = (z: number, d: number, dir: 1 | -1): boolean => {
    for (let t = z; dir > 0 ? t <= zFront + 1e-9 : t >= zBack - 1e-9; t += dir * 0.25) if (outlineDiameterAt(outline, t) > d + 0.01) return false;
    return true;
  };
  /**
   * Wo steht ein Durchmessermaß? Mehrere Ø werden mit Maßhilfslinien nach außen neben das Teil gezogen, auf die Seite,
   * auf der kein dickerer Absatz im Weg ist. Ein einzelner Ø bleibt an seiner Messstelle, wenn der Text hineinpasst.
   * Ø in einer Vertiefung (Nutgrund) bleiben innen.
   */
  /** Gewinde werden am Nenn-Ø (Außen-Ø der Kontur) bemaßt, nicht am Flanken-Ø */
  const drawnDiameter = (d: PartDimension): number => (d.kind === 'thread' ? outlineDiameterAt(outline, d.z ?? zFront) : d.nominal);
  const placeDiameter = (d: PartDimension, s: number): 'inside' | 'right' | 'left' => {
    const z = d.z ?? (zFront + zBack) / 2;
    if (diameterDims.length < 2 && fitsInside(d, flatAt(z), s)) return 'inside';
    // am Kegel gilt der Ø an der Kante
    const at = d.edgeZ ?? z;
    const right = freeTowards(at, drawnDiameter(d), 1);
    const left = freeTowards(at, drawnDiameter(d), -1);
    if (right && left) return zFront - z <= z - zBack ? 'right' : 'left';
    return right ? 'right' : left ? 'left' : 'inside';
  };
  const candidates = part.details ?? [];
  // Hinweise stehen unter den Längenmaßen; die Flankenwinkel einer Nut stehen in ihrer Einzelheit
  const notesBelow = (part.notes ?? []).some((n) => n.id !== 'nut-flanken' || !candidates.some((d) => d.id === 'nut')) ? 1 : 0;
  const margin = (s: number) => {
    const sides = diameterDims.map((d) => placeDiameter(d, s));
    const beside = 40 + 2 * SIDE_STEP * Math.max(sides.filter((p) => p === 'right').length, sides.filter((p) => p === 'left').length);
    // Platz für die Fasentexte links und rechts
    const chamferText = Math.max(0, ...part.dimensions.filter((d) => d.kind === 'chamfer').map((d) => dimensionText(d).length * CHAR_WIDTH));
    return Math.max(beside, chamferText > 0 ? 2 * (LEADER_RUN + chamferText + 2) - 20 : 0);
  };
  const levelsAt = (s: number) => packLengths(lengthDims, zFront, s).reduce((m, l) => Math.max(m, l.level + 1), 0) + notesBelow;
  /** Einzelheiten, die beim Maßstab des Hauptbilds gezeigt werden, mit eigenem Maßstab */
  const chooseDetails = (s: number): { detail: PartDetail; scale: number }[] => {
    const wanted = candidates.filter((d) => d.always || d.radius * s <= SMALL_DETAIL).slice(0, DETAIL_LETTERS.length);
    const limit = wanted.length > 1 ? DETAIL_RADIUS.two : DETAIL_RADIUS.one;
    return wanted.flatMap((detail) => {
      const scale = DETAIL_SCALES.find((ds) => ds > s && detail.radius * ds <= limit);
      return scale ? [{ detail, scale }] : [];
    });
  };
  let scale = chooseScale(length, maxDiameter, levelsAt, margin);
  let shown: { detail: PartDetail; scale: number }[] = [];
  if (candidates.length > 0) {
    // mit Einzelheiten rückt das Teil nach links, rechts steht die Spalte mit den Ausschnitten
    const narrow = chooseScale(length, maxDiameter, levelsAt, margin, DETAIL_COLUMN);
    const withDetails = chooseDetails(narrow);
    if (withDetails.length > 0) {
      scale = narrow;
      shown = withDetails;
    }
  }
  const reserved = shown.length > 0 ? DETAIL_COLUMN : 0;
  const placement = new Map(diameterDims.map((d) => [d.id, placeDiameter(d, scale)]));

  const partWidth = length * scale;
  const left = AREA.x + (AREA.width - reserved - partWidth) / 2;
  const x = (z: number) => left + (z - zBack) * scale;
  const axisY = AREA.y + TOP_SPACE + (maxDiameter * scale) / 2;
  const yTop = (diameter: number) => axisY - (diameter / 2) * scale;
  const yBottom = (diameter: number) => axisY + (diameter / 2) * scale;

  // Umriss: obere Kontur in Datenreihenfolge, untere gespiegelt zurück
  const top = outline.map((p) => ({ x: x(p.z), y: yTop(p.diameter) }));
  const bottom = [...outline].reverse().map((p) => ({ x: x(p.z), y: yBottom(p.diameter) }));
  const outlinePoints = [...top, ...bottom];

  // Körperkanten: an jedem inneren Konturpunkt über den größten Ø an dieser Stelle
  const edges: DLine[] = [];
  const seen = new Set<string>();
  for (const p of outline) {
    if (Math.abs(p.z - zFront) < 1e-9 || Math.abs(p.z - zBack) < 1e-9) continue;
    const key = p.z.toFixed(4);
    if (seen.has(key)) continue;
    seen.add(key);
    const d = outlineDiameterAt(outline, p.z);
    edges.push({ x1: x(p.z), y1: sectioned ? axisY : yTop(d), x2: x(p.z), y2: yBottom(d) });
  }
  // Halbschnitt: oben die Schnittfläche zwischen Bohrung und Außenkontur, an den Bohrungsabsätzen Kanten bis zur Achse
  let section: DPoint[] | null = null;
  if (sectioned) {
    const back = bore.at(-1)!;
    const blind = back.z > zBack + 1e-6;
    section = [
      ...top,
      ...(blind ? [{ x: x(zBack), y: axisY }] : [{ x: x(zBack), y: yTop(outlineDiameterAt(bore, zBack)) }]),
      ...[...bore].reverse().map((p) => ({ x: x(p.z), y: yTop(p.diameter) })),
    ];
    const seenBore = new Set<string>();
    for (const p of bore) {
      if (Math.abs(p.z - zFront) < 1e-9 || Math.abs(p.z - zBack) < 1e-9 || p.diameter <= 0) continue;
      const key = p.z.toFixed(4);
      if (seenBore.has(key)) continue;
      seenBore.add(key);
      edges.push({ x1: x(p.z), y1: yTop(outlineDiameterAt(bore, p.z)), x2: x(p.z), y2: axisY });
    }
  }
  // Gewinde: Kern-Ø als schmale Linie, Gewindeende als breite Linie
  const thin: DLine[] = [];
  for (const t of part.threadLines ?? []) {
    if (t.inner) {
      // Muttergewinde im Schnitt: Nenn-Ø als schmale Linie, Gewindeende als breite Linie bis zum Kernloch
      thin.push({ x1: x(t.zFrom), y1: yTop(t.diameter), x2: x(t.zTo), y2: yTop(t.diameter) });
      edges.push({ x1: x(t.zTo), y1: yTop(t.diameter), x2: x(t.zTo), y2: yTop(outlineDiameterAt(bore, t.zTo)) });
      continue;
    }
    thin.push({ x1: x(t.zFrom), y1: yTop(t.diameter), x2: x(t.zTo), y2: yTop(t.diameter) });
    thin.push({ x1: x(t.zFrom), y1: yBottom(t.diameter), x2: x(t.zTo), y2: yBottom(t.diameter) });
    const d = outlineDiameterAt(outline, t.zTo);
    edges.push({ x1: x(t.zTo), y1: sectioned ? axisY : yTop(d), x2: x(t.zTo), y2: yBottom(d) });
  }

  const centerline: DLine = { x1: x(zBack) - 6, y1: axisY, x2: x(zFront) + 6, y2: axisY };
  const dimensions: DrawingDimension[] = [];
  const bounds = { minX: x(zBack) - 6, maxX: x(zFront) + 6, minY: yTop(maxDiameter), maxY: yBottom(maxDiameter) };
  const grow = (px: number, py: number) => {
    bounds.minX = Math.min(bounds.minX, px);
    bounds.maxX = Math.max(bounds.maxX, px);
    bounds.minY = Math.min(bounds.minY, py);
    bounds.maxY = Math.max(bounds.maxY, py);
  };

  // Durchmessermaße: senkrechte Maßlinie an der Messstelle oder, mit Maßhilfslinien nach außen gezogen, neben dem Teil;
  // der kleinste Ø steht am nächsten am Teil, so kreuzen sich Hilfslinien und Maßlinien nicht
  const outsideCount = { right: 0, left: 0 };
  for (const dimension of [...diameterDims].sort((a, b) => a.nominal - b.nominal)) {
    const z = dimension.z ?? (zFront + zBack) / 2;
    const d = drawnDiameter(dimension);
    const side = placement.get(dimension.id) ?? 'inside';
    const outside = side !== 'inside';
    const right = side === 'right';
    const step = outside ? ++outsideCount[right ? 'right' : 'left'] : 0;
    const lx = !outside ? x(z) : right ? x(zFront) + 4 + step * SIDE_STEP : x(zBack) - 4 - step * SIDE_STEP;
    const y1 = yTop(d);
    const y2 = yBottom(d);
    // Hilfslinien beginnen mit kleiner Lücke dort, wo der Zylinder dieses Ø endet (am Kegel an seiner Kante)
    let edgeZ = outside ? (dimension.edgeZ ?? z) : z;
    while (right ? edgeZ < zFront : edgeZ > zBack) {
      const next = edgeZ + (right ? 0.25 : -0.25);
      if (Math.abs(outlineDiameterAt(outline, next) - d) > 0.01) break;
      edgeZ = next;
    }
    const start = x(edgeZ) + (right ? 1.5 : -1.5);
    dimensions.push({
      id: dimension.id,
      kind: 'diameter',
      lines: outside
        ? [
            { x1: lx, y1, x2: lx, y2 },
            { x1: start, y1, x2: lx + (right ? 2 : -2), y2: y1 },
            { x1: start, y1: y2, x2: lx + (right ? 2 : -2), y2 },
          ]
        : [{ x1: lx, y1, x2: lx, y2 }],
      arrows: [
        { x: lx, y: y1, angle: -Math.PI / 2 },
        { x: lx, y: y2, angle: Math.PI / 2 },
      ],
      text: { x: lx - 2, y: axisY, text: dimensionText(dimension), rotate: -90, anchor: 'middle' },
    });
    if (outside) {
      const half = (dimensionText(dimension).length * CHAR_WIDTH) / 2;
      grow(lx + (right ? 3 : -12), axisY - half);
      grow(lx, axisY + half);
    }
  }

  // Längenmaße: unter dem Bauteil, kürzere näher am Bauteil, längere weiter außen
  const packed = packLengths(lengthDims, zFront, scale);
  const lowestLevel = packed.reduce((m, l) => Math.max(m, l.level), -1);
  packed.forEach(({ dimension, zFrom, zTo, tight, level }) => {
    const x1 = x(zFrom);
    const x2 = x(zTo);
    const lineY = yBottom(maxDiameter) + FIRST_LEVEL + level * LEVEL_STEP;
    const label = dimensionText(dimension);
    const extension = (lx: number, z: number): DLine => ({ x1: lx, y1: yBottom(outlineDiameterAt(outline, z)) + 1.5, x2: lx, y2: lineY + 2 });
    dimensions.push({
      id: dimension.id,
      kind: dimension.kind,
      lines: [
        extension(x1, Math.max(zFrom, zTo)),
        extension(x2, Math.min(zFrom, zTo)),
        tight ? { x1: x2 - 6, y1: lineY, x2: x1 + 6 + label.length * CHAR_WIDTH, y2: lineY } : { x1: x2, y1: lineY, x2: x1, y2: lineY },
      ],
      arrows: [
        { x: x2, y: lineY, angle: tight ? 0 : Math.PI },
        { x: x1, y: lineY, angle: tight ? Math.PI : 0 },
      ],
      text: tight
        ? { x: x1 + 6, y: lineY - 1.5, text: label, rotate: 0, anchor: 'start' }
        : { x: (x1 + x2) / 2, y: lineY - 1.5, text: label, rotate: 0, anchor: 'middle' },
    });
    grow(x2 - (tight ? 6 : 0), lineY + 3);
    if (tight) grow(x1 + 6 + label.length * CHAR_WIDTH, lineY);
  });

  // Fasen: Hinweislinie mit Pfeil auf die Fase, unter 45° nach außen, dann waagerecht mit Text
  for (const dimension of part.dimensions.filter((d) => d.kind === 'chamfer' && !d.inner)) {
    const segment = chamferSegment(outline, dimension.z ?? zFront);
    if (!segment) continue;
    const [a, b] = segment;
    const tip = { x: (x(a.z) + x(b.z)) / 2, y: (yTop(a.diameter) + yTop(b.diameter)) / 2 };
    const towardsFront = (a.z + b.z) / 2 > (zFront + zBack) / 2;
    const dir = towardsFront ? 1 : -1;
    const rise = Math.max(8, tip.y - (AREA.y + 9));
    const knee = { x: tip.x + dir * Math.min(rise, LEADER_RUN), y: tip.y - rise };
    const text = dimensionText(dimension);
    const shelf = text.length * CHAR_WIDTH + 2;
    const end = { x: knee.x + dir * shelf, y: knee.y };
    dimensions.push({
      id: dimension.id,
      kind: 'chamfer',
      lines: [
        { x1: tip.x, y1: tip.y, x2: knee.x, y2: knee.y },
        { x1: knee.x, y1: knee.y, x2: end.x, y2: end.y },
      ],
      arrows: [{ x: tip.x, y: tip.y, angle: Math.atan2(tip.y - knee.y, tip.x - knee.x) }],
      text: { x: (knee.x + end.x) / 2, y: knee.y - 1.5, text, rotate: 0, anchor: 'middle' },
    });
    grow(end.x, end.y - DIM_FONT);
  }

  // Bohrungs-Ø im Halbschnitt: Maßlinie mit einem Pfeil, über die Mittellinie hinaus
  const taken = dimensions.filter((dd) => dd.kind === 'diameter' || dd.kind === 'thread').map((dd) => dd.lines[0]!.x1);
  for (const dimension of part.dimensions.filter((d) => d.kind === 'bore' || (d.kind === 'thread' && d.inner))) {
    const z = dimension.z ?? zFront;
    let lx = x(z);
    while (taken.some((t) => Math.abs(t - lx) < 7)) lx += 7;
    taken.push(lx);
    const y1 = yTop(dimension.nominalDiameter ?? dimension.nominal);
    const y2 = axisY + 5;
    dimensions.push({
      id: dimension.id,
      kind: 'bore',
      lines: [{ x1: lx, y1, x2: lx, y2 }],
      arrows: [{ x: lx, y: y1, angle: -Math.PI / 2 }],
      text: { x: lx - 2, y: (y1 + y2) / 2, text: dimensionText(dimension), rotate: -90, anchor: 'middle' },
    });
  }
  // Bohrungstiefe: in der Bohrung, wenn Platz ist, sonst über dem Teil
  let above = 0;
  for (const dimension of part.dimensions.filter((d) => d.kind === 'depth')) {
    const zTo = dimension.zTo ?? zFront - dimension.nominal;
    const x1 = x(zFront);
    const x2 = x(zTo);
    const d = outlineDiameterAt(bore, zTo + 0.5);
    const label = dimensionText(dimension);
    const inside = d * scale >= DIM_FONT * 2 + 4 && (x1 - x2) >= label.length * CHAR_WIDTH + 6;
    const lineY = inside ? axisY - (d * scale) / 4 : yTop(maxDiameter) - TOP_SPACE + 4 + above++ * 9;
    const lines: DLine[] = [{ x1: x2, y1: lineY, x2: x1, y2: lineY }];
    if (!inside) {
      lines.push({ x1, y1: yTop(outlineDiameterAt(outline, zFront)) - 1.5, x2: x1, y2: lineY - 2 });
      lines.push({ x1: x2, y1: yTop(d) - 1.5, x2: x2, y2: lineY - 2 });
    }
    dimensions.push({
      id: dimension.id,
      kind: 'depth',
      lines,
      arrows: [
        { x: x2, y: lineY, angle: Math.PI },
        { x: x1, y: lineY, angle: 0 },
      ],
      text: { x: (x1 + x2) / 2, y: lineY - 1.5, text: label, rotate: 0, anchor: 'middle' },
    });
    grow(x1, lineY - DIM_FONT);
  }
  // Innenfasen: Hinweislinie von der Fase an der Bohrung schräg nach außen über das Teil
  for (const dimension of part.dimensions.filter((d) => d.kind === 'chamfer' && d.inner)) {
    const segment = chamferSegment(bore, dimension.z ?? zFront);
    if (!segment) continue;
    const [a, b] = segment;
    const tip = { x: (x(a.z) + x(b.z)) / 2, y: (yTop(a.diameter) + yTop(b.diameter)) / 2 };
    const towardsFront = (a.z + b.z) / 2 > (zFront + zBack) / 2;
    const dir = towardsFront ? 1 : -1;
    const knee = { x: tip.x + dir * 6, y: Math.min(tip.y - 6, yTop(maxDiameter) - 4) };
    const text = dimensionText(dimension);
    const shelf = text.length * CHAR_WIDTH + 2;
    const endPoint = { x: knee.x + dir * shelf, y: knee.y };
    dimensions.push({
      id: dimension.id,
      kind: 'chamfer',
      lines: [
        { x1: tip.x, y1: tip.y, x2: knee.x, y2: knee.y },
        { x1: knee.x, y1: knee.y, x2: endPoint.x, y2: endPoint.y },
      ],
      arrows: [{ x: tip.x, y: tip.y, angle: Math.atan2(tip.y - knee.y, tip.x - knee.x) }],
      text: { x: (knee.x + endPoint.x) / 2, y: knee.y - 1.5, text, rotate: 0, anchor: 'middle' },
    });
    grow(endPoint.x, endPoint.y - DIM_FONT);
  }
  const details = layoutDetails(shown, { x, yTop, scale, grow });
  const detailBottom = Math.max(AREA.y, ...details.map((d) => d.view.cy + d.view.r + 4));

  // Hinweise (Radius, Freistich): Hinweislinie nach unten links bzw. rechts mit Text
  const notes: DrawingLayout['notes'] = [];
  // Flankenwinkel und Radius stehen in der Einzelheit, wenn es eine gibt
  const inDetail = (id: string) => (id === 'nut-flanken' && shown.some((d) => d.detail.id === 'nut')) || (id.startsWith('radius-') && shown.some((d) => d.detail.id === id));
  for (const note of (part.notes ?? []).filter((n) => !inDetail(n.id))) {
    const tip = { x: x(note.z), y: yBottom(note.diameter) };
    const shelf = note.text.length * CHAR_WIDTH + 2;
    // zur näheren Seite, aber nie über den Blattrand hinaus
    // unter den Längenmaßen, damit sich nichts überdeckt
    const kneeY = yBottom(maxDiameter) + FIRST_LEVEL + (lowestLevel + 1) * LEVEL_STEP;
    // rechts endet der Platz an der Spalte der Einzelheiten, wenn der Hinweis auf ihrer Höhe steht
    const rightEdge = AREA.x + AREA.width - (kneeY < detailBottom ? reserved : 0);
    const roomRight = rightEdge - tip.x - 8;
    const roomLeft = tip.x - 8 - AREA.x;
    let dir = note.z > (zFront + zBack) / 2 ? 1 : -1;
    if ((dir > 0 ? roomRight : roomLeft) < shelf) dir = roomRight >= roomLeft ? 1 : -1;
    const knee = { x: tip.x + dir * 8, y: kneeY };
    const endPoint = { x: knee.x + dir * shelf, y: knee.y };
    notes.push({
      id: note.id,
      lines: [
        { x1: tip.x, y1: tip.y, x2: knee.x, y2: knee.y },
        { x1: knee.x, y1: knee.y, x2: endPoint.x, y2: endPoint.y },
      ],
      arrows: [{ x: tip.x, y: tip.y, angle: Math.atan2(tip.y - knee.y, tip.x - knee.x) }],
      text: { x: Math.min(knee.x, endPoint.x) + 1, y: knee.y - 1.5, text: note.text, rotate: 0, anchor: 'start' },
    });
    grow(endPoint.x, endPoint.y);
  }

  // Oberflächen: Haken auf der oberen Mantellinie, allgemeine Angabe links unten
  const surfaces: DrawingLayout['surfaces'] = [];
  const check = (px: number, py: number, text: string) => {
    surfaces.push({
      lines: [
        { x1: px - 3, y1: py - 5, x2: px, y2: py },
        { x1: px, y1: py, x2: px + 5, y2: py - 9 },
        { x1: px + 5, y1: py - 9, x2: px + 7 + text.length * CHAR_WIDTH, y2: py - 9 },
      ],
      text: { x: px + 6, y: py - 2, text, rotate: 0, anchor: 'start' },
    });
    grow(px + 7 + text.length * CHAR_WIDTH, py - 10);
  };
  // Die Haken stehen über dem größten Ø nebeneinander, eine dünne Linie führt zur Fläche
  let free = Number.NEGATIVE_INFINITY;
  const special = (part.surfaces ?? []).filter((s) => s.special && s.kind === 'mantel' && s.zFrom !== undefined && s.zTo !== undefined);
  for (const s of [...special].sort((a, b) => a.zTo! - b.zTo!)) {
    const middle = s.zTo! + (s.zFrom! - s.zTo!) * 0.5;
    const text = `Ra ${fmt(s.ra)}`;
    const onY = yTop(outlineDiameterAt(outline, middle));
    const px = Math.max(x(middle), free);
    const py = Math.min(onY, yTop(maxDiameter) - (onY > yTop(maxDiameter) + 1 ? 2 : 0));
    free = px + 14 + text.length * CHAR_WIDTH;
    check(px, py, text);
    if (Math.hypot(px - x(middle), py - onY) > 1) surfaces.at(-1)!.lines.push({ x1: x(middle), y1: onY, x2: px, y2: py });
  }

  const pad = 4;
  const partBox = {
    x: bounds.minX - pad,
    y: bounds.minY - pad,
    width: bounds.maxX - bounds.minX + 2 * pad,
    height: bounds.maxY - bounds.minY + 2 * pad,
  };

  // Schriftfeld unten rechts: Benennung | Maßstab, Zeichnungs-Nr. | Werkstoff, Toleranz | Einheit
  // breit genug für lange Benennungen wie „LAGERSITZ MIT INNENKEGEL“
  const tb = { x: 120, y: 158, rowHeight: 12.5, left: 126, right: 70 };
  const row = (index: number, leftText: string, rightText: string, bold = false): TitleBlockCell[] => [
    { x: tb.x, y: tb.y + index * tb.rowHeight, width: tb.left, height: tb.rowHeight, text: leftText, bold },
    { x: tb.x + tb.left, y: tb.y + index * tb.rowHeight, width: tb.right, height: tb.rowHeight, text: rightText },
  ];
  const titleBlock = [
    ...row(0, part.name.toUpperCase(), `M ${scaleLabel(scale)}`, true),
    ...row(1, part.drawingNumber, findMaterial(part.material)?.name ?? part.material),
    ...row(2, part.generalTolerance, 'Maße in mm'),
  ];

  if (part.generalRa !== undefined) {
    const text = `Ra ${fmt(part.generalRa)} allgemein`;
    surfaces.push({
      lines: [
        { x1: 12, y1: 173, x2: 15, y2: 178 },
        { x1: 15, y1: 178, x2: 20, y2: 169 },
        { x1: 20, y1: 169, x2: 22 + text.length * CHAR_WIDTH, y2: 169 },
      ],
      text: { x: 21, y: 177, text, rotate: 0, anchor: 'start' },
    });
  }

  return {
    width: SHEET.width,
    height: SHEET.height,
    scale,
    scaleLabel: scaleLabel(scale),
    outline: outlinePoints,
    edges,
    section,
    thin,
    notes,
    centerline,
    dimensions,
    surfaces,
    details,
    partBox,
    titleBlock,
  };
}

interface MainView {
  x: (z: number) => number;
  yTop: (diameter: number) => number;
  scale: number;
  grow: (px: number, py: number) => void;
}

/** Einzelheiten rechts neben dem Teil übereinander, mit ihren Maßen */
function layoutDetails(shown: readonly { detail: PartDetail; scale: number }[], main: MainView): DrawingDetail[] {
  const out: DrawingDetail[] = [];
  const cx = AREA.x + AREA.width - DETAIL_COLUMN / 2;
  let top = AREA.y + 10;
  shown.forEach(({ detail, scale }, i) => {
    const r = detail.radius * scale;
    const cy = top + r;
    if (cy + r > AREA.y + AREA.height) return;
    top = cy + r + 16;
    const from = { x: main.x(detail.z), y: main.yTop(detail.diameter) };
    const to = { x: cx, y: cy };
    const k = scale / main.scale;
    const P = (z: number, diameter: number): DPoint => ({ x: to.x + (main.x(z) - from.x) * k, y: to.y + (main.yTop(diameter) - from.y) * k });
    const mr = detail.radius * main.scale;
    const letter = DETAIL_LETTERS[i]!;
    out.push({
      id: detail.id,
      letter,
      marker: { cx: from.x, cy: from.y, r: mr },
      markerText: { x: from.x + mr * 0.72 + 1.5, y: from.y - mr * 0.72 - 1.5, text: letter, rotate: 0, anchor: 'start' },
      view: { cx, cy, r },
      k,
      from,
      to,
      label: { x: cx, y: cy - r - 3, text: `${letter} (${scaleLabel(scale)})`, rotate: 0, anchor: 'middle' },
      marks: detail.marks.map((mark) => detailMark(mark, P)),
    });
    main.grow(from.x + mr + 8, from.y - mr - 10);
    main.grow(cx - r - 14, cy - r - 12);
    main.grow(cx + r + 14, cy + r + 6);
  });
  return out;
}

const unitVector = (a: DPoint, b: DPoint): DPoint => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};

/** Maß in einer Einzelheit (Zeichenkoordinaten über P) */
function detailMark(mark: DetailMark, P: (z: number, diameter: number) => DPoint): { lines: DLine[]; arrows: DArrow[]; texts: DText[] } {
  if (mark.kind === 'width') {
    const a = P(mark.zFrom, mark.dFrom);
    const b = P(mark.zTo, mark.dTo);
    const lineY = P(mark.zFrom, mark.at).y;
    const dir = Math.sign(lineY - a.y) || -1;
    const left = Math.min(a.x, b.x);
    const right = Math.max(a.x, b.x);
    const tight = right - left < 12;
    const lines: DLine[] = [
      { x1: a.x, y1: a.y + dir * 1, x2: a.x, y2: lineY + dir * 2 },
      { x1: b.x, y1: b.y + dir * 1, x2: b.x, y2: lineY + dir * 2 },
      tight ? { x1: left - 7, y1: lineY, x2: right + 7, y2: lineY } : { x1: left, y1: lineY, x2: right, y2: lineY },
    ];
    const textY = dir < 0 ? lineY - 1.5 : lineY + DIM_FONT;
    return {
      lines,
      arrows: tight
        ? [{ x: left, y: lineY, angle: 0 }, { x: right, y: lineY, angle: Math.PI }]
        : [{ x: left, y: lineY, angle: Math.PI }, { x: right, y: lineY, angle: 0 }],
      texts: [{ x: (left + right) / 2, y: textY, text: mark.text, rotate: 0, anchor: 'middle' }],
    };
  }
  if (mark.kind === 'depth') {
    const a = P(mark.z, mark.from);
    const b = P(mark.z, mark.to);
    const topY = Math.min(a.y, b.y);
    const bottomY = Math.max(a.y, b.y);
    // kleine Tiefe: Pfeile von außen
    return {
      lines: [{ x1: a.x, y1: topY - 7, x2: a.x, y2: bottomY + 7 }],
      arrows: [{ x: a.x, y: topY, angle: Math.PI / 2 }, { x: a.x, y: bottomY, angle: -Math.PI / 2 }],
      texts: [{ x: a.x + 2.5, y: (topY + bottomY) / 2 + 3, text: mark.text, rotate: 0, anchor: 'start' }],
    };
  }
  if (mark.kind === 'angle') {
    const v = P(mark.z, mark.diameter);
    const f = P(mark.toZ, mark.toDiameter);
    const toward = unitVector(v, f);
    // radial (Nutflanke): Winkel über der Kante zwischen Senkrechter und verlängerter Flanke, außerhalb des Teils;
    // axial (Innenkegel): in der Bohrung zwischen Mantellinie und Achsrichtung
    const flank = mark.ref === 'radial' ? { x: -toward.x, y: -toward.y } : toward;
    const ref = mark.ref === 'radial' ? { x: 0, y: -1 } : { x: Math.sign(flank.x) || -1, y: 0 };
    const length = Math.hypot(f.x - v.x, f.y - v.y);
    const rho = mark.ref === 'radial' ? 10 : Math.max(9, length * 0.7);
    const a0 = Math.atan2(ref.y, ref.x);
    let sweep = Math.atan2(flank.y, flank.x) - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    const lines: DLine[] = [{ x1: v.x, y1: v.y, x2: v.x + ref.x * rho * 1.2, y2: v.y + ref.y * rho * 1.2 }];
    // verlängerte Flanke als Hilfslinie bis über den Bogen
    if (mark.ref === 'radial') lines.push({ x1: v.x, y1: v.y, x2: v.x + flank.x * rho * 1.2, y2: v.y + flank.y * rho * 1.2 });
    const segments = 10;
    for (let i = 0; i < segments; i++) {
      const t0 = a0 + (sweep * i) / segments;
      const t1 = a0 + (sweep * (i + 1)) / segments;
      lines.push({ x1: v.x + Math.cos(t0) * rho, y1: v.y + Math.sin(t0) * rho, x2: v.x + Math.cos(t1) * rho, y2: v.y + Math.sin(t1) * rho });
    }
    const turn = Math.sign(sweep) || 1;
    const end = a0 + sweep;
    const middle = a0 + sweep / 2;
    const textRadius = rho + 4;
    const tx = v.x + Math.cos(middle) * textRadius;
    const ty = v.y + Math.sin(middle) * textRadius;
    return {
      lines,
      arrows: [
        { x: v.x + Math.cos(a0) * rho, y: v.y + Math.sin(a0) * rho, angle: a0 - (turn * Math.PI) / 2 },
        { x: v.x + Math.cos(end) * rho, y: v.y + Math.sin(end) * rho, angle: end + (turn * Math.PI) / 2 },
      ],
      texts: [{ x: tx, y: ty + 3, text: mark.text, rotate: 0, anchor: Math.cos(middle) > 0.3 ? 'start' : Math.cos(middle) < -0.3 ? 'end' : 'middle' }],
    };
  }
  const tip = P(mark.z, mark.diameter);
  const side = mark.side ?? 1;
  const knee = { x: tip.x + side * 8, y: tip.y + (mark.below ? 14 : -10) };
  const shelf = mark.text.length * CHAR_WIDTH + 2;
  const end = knee.x + side * shelf;
  return {
    lines: [
      { x1: tip.x, y1: tip.y, x2: knee.x, y2: knee.y },
      { x1: knee.x, y1: knee.y, x2: end, y2: knee.y },
    ],
    arrows: [{ x: tip.x, y: tip.y, angle: Math.atan2(tip.y - knee.y, tip.x - knee.x) }],
    texts: [{ x: Math.min(knee.x, end) + 1, y: knee.y - 1.5, text: mark.text, rotate: 0, anchor: 'start' }],
  };
}
