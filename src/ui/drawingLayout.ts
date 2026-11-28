import { formatDecimal } from '../core/decimal';
import type { PartDefinition, PartDimension, PartOutlinePoint } from '../data/parts';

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
  centerline: DLine;
  dimensions: DrawingDimension[];
  /** Bereich von Bauteil und Maßen (für den Ausschnitt auf dem kleinen Klemmbrett) */
  partBox: { x: number; y: number; width: number; height: number };
  titleBlock: TitleBlockCell[];
}

export const SHEET = { width: 320, height: 200 } as const;
/** Zeichenbereich für Bauteil und Maße (über dem Schriftfeld) */
const AREA = { x: 12, y: 8, width: 296, height: 148 } as const;
/** genormte Maßstäbe (ISO 5455), größter zuerst */
const SCALES = [10, 5, 2, 1, 0.5, 0.2] as const;
/** Schriftgröße der Maße und ungefähre Zeichenbreite (monospace) */
export const DIM_FONT = 9;
const CHAR_WIDTH = DIM_FONT * 0.6;
/** Abstand der ersten Maßlinie vom Bauteil und zwischen gestaffelten Maßlinien */
const FIRST_LEVEL = 12;
const LEVEL_STEP = 12;
/** Platz über dem Bauteil für Hinweislinien (Fasen) */
const TOP_SPACE = 22;

const fmt = (value: number, digits = 2) => formatDecimal(value, digits);

/** Toleranztext: „±0,2“ bei gleichen Abmaßen, sonst „+0,1/−0,2“. */
export function toleranceText(lower: number, upper: number): string {
  if (Math.abs(upper + lower) < 1e-9) return upper === 0 ? '' : `±${fmt(upper, 3)}`;
  const signed = (value: number) => (value > 0 ? `+${fmt(value, 3)}` : value < 0 ? `−${fmt(-value, 3)}` : '0');
  return `${signed(upper)}/${signed(lower)}`;
}

/** Maßtext wie auf der Zeichnung, z. B. „Ø20 ±0,2“, „40 ±0,3“ oder „1 × 45°“. */
export function dimensionText(dimension: PartDimension): string {
  if (dimension.kind === 'chamfer') return dimension.label;
  const tolerance = toleranceText(dimension.lowerDeviation, dimension.upperDeviation);
  const nominal = dimension.kind === 'diameter' ? `Ø${fmt(dimension.nominal)}` : fmt(dimension.nominal);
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

/** Größter genormter Maßstab, bei dem Bauteil und Maße in den Zeichenbereich passen. */
export function chooseScale(length: number, maxDiameter: number, lengthLevels: number): number {
  const bottom = FIRST_LEVEL + Math.max(0, lengthLevels - 1) * LEVEL_STEP + 4;
  for (const scale of SCALES) {
    const fitsWidth = length * scale <= AREA.width - 40;
    const fitsHeight = maxDiameter * scale + TOP_SPACE + bottom <= AREA.height;
    if (fitsWidth && fitsHeight) return scale;
  }
  return 0.2;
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
  const lengthDims = part.dimensions.filter((d) => d.kind === 'length');
  const scale = chooseScale(length, maxDiameter, lengthDims.length);

  const partWidth = length * scale;
  const left = AREA.x + (AREA.width - partWidth) / 2;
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
    edges.push({ x1: x(p.z), y1: yTop(d), x2: x(p.z), y2: yBottom(d) });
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

  // Durchmessermaße: senkrechte Maßlinie an der Messstelle, Text gedreht links daneben
  for (const dimension of part.dimensions.filter((d) => d.kind === 'diameter')) {
    const z = dimension.z ?? (zFront + zBack) / 2;
    const d = dimension.nominal;
    const lx = x(z);
    const y1 = yTop(d);
    const y2 = yBottom(d);
    dimensions.push({
      id: dimension.id,
      kind: 'diameter',
      lines: [{ x1: lx, y1, x2: lx, y2 }],
      arrows: [
        { x: lx, y: y1, angle: -Math.PI / 2 },
        { x: lx, y: y2, angle: Math.PI / 2 },
      ],
      text: { x: lx - 2, y: axisY, text: dimensionText(dimension), rotate: -90, anchor: 'middle' },
    });
  }

  // Längenmaße: unter dem Bauteil, kürzere näher am Bauteil, längere weiter außen
  const sortedLengths = [...lengthDims].sort((a, b) => a.nominal - b.nominal);
  sortedLengths.forEach((dimension, level) => {
    const zFrom = dimension.zFrom ?? zFront;
    const zTo = dimension.zTo ?? zFront - dimension.nominal;
    const x1 = x(Math.max(zFrom, zTo));
    const x2 = x(Math.min(zFrom, zTo));
    const lineY = yBottom(maxDiameter) + FIRST_LEVEL + level * LEVEL_STEP;
    const extension = (lx: number, z: number): DLine => ({ x1: lx, y1: yBottom(outlineDiameterAt(outline, z)) + 1.5, x2: lx, y2: lineY + 2 });
    dimensions.push({
      id: dimension.id,
      kind: 'length',
      lines: [extension(x1, Math.max(zFrom, zTo)), extension(x2, Math.min(zFrom, zTo)), { x1: x2, y1: lineY, x2: x1, y2: lineY }],
      arrows: [
        { x: x2, y: lineY, angle: Math.PI },
        { x: x1, y: lineY, angle: 0 },
      ],
      text: { x: (x1 + x2) / 2, y: lineY - 1.5, text: dimensionText(dimension), rotate: 0, anchor: 'middle' },
    });
    grow(x2, lineY + 3);
  });

  // Fasen: Hinweislinie mit Pfeil auf die Fase, unter 45° nach außen, dann waagerecht mit Text
  for (const dimension of part.dimensions.filter((d) => d.kind === 'chamfer')) {
    const segment = chamferSegment(outline, dimension.z ?? zFront);
    if (!segment) continue;
    const [a, b] = segment;
    const tip = { x: (x(a.z) + x(b.z)) / 2, y: (yTop(a.diameter) + yTop(b.diameter)) / 2 };
    const towardsFront = (a.z + b.z) / 2 > (zFront + zBack) / 2;
    const dir = towardsFront ? 1 : -1;
    const rise = Math.max(8, tip.y - (AREA.y + 9));
    const knee = { x: tip.x + dir * rise, y: tip.y - rise };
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

  const pad = 4;
  const partBox = {
    x: bounds.minX - pad,
    y: bounds.minY - pad,
    width: bounds.maxX - bounds.minX + 2 * pad,
    height: bounds.maxY - bounds.minY + 2 * pad,
  };

  // Schriftfeld unten rechts: Benennung | Maßstab, Zeichnungs-Nr. | Werkstoff, Toleranz | Einheit
  const tb = { x: 150, y: 158, rowHeight: 12.5, left: 96, right: 70 };
  const row = (index: number, leftText: string, rightText: string, bold = false): TitleBlockCell[] => [
    { x: tb.x, y: tb.y + index * tb.rowHeight, width: tb.left, height: tb.rowHeight, text: leftText, bold },
    { x: tb.x + tb.left, y: tb.y + index * tb.rowHeight, width: tb.right, height: tb.rowHeight, text: rightText },
  ];
  const titleBlock = [
    ...row(0, part.name.toUpperCase(), `M ${scaleLabel(scale)}`, true),
    ...row(1, part.drawingNumber, part.material),
    ...row(2, part.generalTolerance, 'Maße in mm'),
  ];

  return {
    width: SHEET.width,
    height: SHEET.height,
    scale,
    scaleLabel: scaleLabel(scale),
    outline: outlinePoints,
    edges,
    centerline,
    dimensions,
    partBox,
    titleBlock,
  };
}
