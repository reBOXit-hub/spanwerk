import { formatDecimal } from '../core/decimal';
import type { PartDefinition, PartDimension, PartOutlinePoint, PartSurface } from '../data/parts';

/**
 * Baut aus wenigen Angaben (Absätze, Fasen, Einstich) ein vollständiges Bauteil mit Kontur,
 * Prüfmaßen und Oberflächen. Reihenfolge der Absätze: von der Planfläche (z = 0) nach hinten.
 */
export type Fit = 'h9' | 'h11';

export interface SectionSpec {
  diameter: number;
  length: number;
  fit?: Fit;
  /** geforderter Ra in µm, sonst gilt der allgemeine Wert */
  ra?: number;
}

export interface GrooveSpec {
  /** Absatz, in dem der Einstich sitzt */
  section: number;
  /** Abstand der vorderen Kante vom Anfang des Absatzes */
  offset: number;
  width: number;
  /** Durchmesser am Grund */
  diameter: number;
}

export interface PartSpec {
  id: string;
  name: string;
  drawingNumber: string;
  material: string;
  difficulty: number;
  sections: readonly SectionSpec[];
  /** Fasen an beiden Enden; die Kanten sind an fertigen Teilen nie scharf */
  chamferFront: number;
  chamferBack: number;
  groove?: GrooveSpec;
  generalRa?: number;
  hint?: string;
}

/** Aufmaß an der Rückseite für die zweite Aufspannung */
export const SETUP2_ALLOWANCE = 0.5;

const FITS: Readonly<Record<Fit, readonly (readonly [number, number])[]>> = {
  h9: [[10, 0.036], [18, 0.043], [30, 0.052], [50, 0.062], [80, 0.074]],
  h11: [[10, 0.09], [18, 0.11], [30, 0.13], [50, 0.16], [80, 0.19]],
};

/** Unteres Abmaß einer Passung h (oberes ist 0) */
export function fitTolerance(fit: Fit, diameter: number): number {
  return FITS[fit].find(([max]) => diameter <= max)?.[1] ?? 0.2;
}

/** Allgemeintoleranz ISO 2768-m für Längen und Durchmesser (±) */
/**
 * Grenzen des Zwischenmaßes: Zu kurz ist ein Teil nach der 1. Spannung erst, wenn es auch als
 * fertiges Teil zu kurz wäre. Wenig Aufmaß ist nur ein Hinweis.
 */
export function rawLengthLimits(finishedLower: number): { lowerDeviation: number; upperDeviation: number } {
  return { lowerDeviation: Math.round((finishedLower - SETUP2_ALLOWANCE) * 1000) / 1000, upperDeviation: 2.5 };
}

export function generalTolerance(nominal: number): number {
  if (nominal <= 6) return 0.1;
  if (nominal <= 30) return 0.2;
  if (nominal <= 120) return 0.3;
  return 0.5;
}

const chamferTolerance = (size: number) => (size <= 3 ? 0.2 : 0.5);
const round = (v: number) => Math.round(v * 1000) / 1000;
const fmt = (v: number) => formatDecimal(v, 2);

/** Größter Absatz; ab hier werden die Durchmesser nach hinten wieder kleiner */
export function collarIndex(sections: readonly SectionSpec[]): number {
  let best = 0;
  sections.forEach((s, i) => {
    if (s.diameter >= sections[best]!.diameter) best = i;
  });
  return best;
}

/** Hat die Rückseite eigene Absätze (nicht nur Planfläche und Fase)? */
export function hasBackSteps(spec: PartSpec): boolean {
  return collarIndex(spec.sections) < spec.sections.length - 1;
}

export function buildPart(spec: PartSpec): PartDefinition {
  const { sections, groove } = spec;
  const starts: number[] = [];
  let z = 0;
  for (const s of sections) {
    starts.push(round(z));
    z -= s.length;
  }
  const total = round(-z);
  const end = (i: number) => round(starts[i]! - sections[i]!.length);
  const collar = collarIndex(sections);
  const generalRa = spec.generalRa ?? 3.2;
  const last = sections.length - 1;

  // ---------------------------------------------------------------- Kontur
  const outline: PartOutlinePoint[] = [];
  let sideOneCount = 0;
  const add = (pz: number, diameter: number) => {
    const p = outline.at(-1);
    if (!p || Math.abs(p.z - pz) > 1e-9 || Math.abs(p.diameter - diameter) > 1e-9) outline.push({ z: round(pz), diameter: round(diameter) });
  };
  sections.forEach((s, i) => {
    const cf = i === 0 ? (spec.chamferFront ?? 0) : 0;
    const cb = i === last ? (spec.chamferBack ?? 0) : 0;
    if (cf > 0) add(0, s.diameter - 2 * cf);
    add(starts[i]! - cf, s.diameter);
    if (groove?.section === i) {
      const g0 = starts[i]! - groove.offset;
      add(g0, s.diameter);
      add(g0, groove.diameter);
      add(g0 - groove.width, groove.diameter);
      add(g0 - groove.width, s.diameter);
    }
    add(end(i) + cb, s.diameter);
    if (i === collar) sideOneCount = outline.length;
    if (cb > 0) add(end(i), s.diameter - 2 * cb);
  });

  // ---------------------------------------------------------------- Prüfmaße
  const length = (id: string, zFrom: number, zTo: number): PartDimension => {
    const nominal = round(zFrom - zTo);
    const t = generalTolerance(nominal);
    return { id, label: fmt(nominal), kind: 'length', nominal, lowerDeviation: -t, upperDeviation: t, zFrom, zTo, recommendedInstrument: 'Messschieber' };
  };
  /** Messstelle: Mitte des Absatzes, aber neben dem Einstich */
  const measureZ = (i: number): number => {
    const a = starts[i]! - (i === 0 ? (spec.chamferFront ?? 0) : 0);
    const b = end(i) + (i === last ? (spec.chamferBack ?? 0) : 0);
    if (groove?.section !== i) return round((a + b) / 2);
    const g0 = starts[i]! - groove.offset;
    const g1 = g0 - groove.width;
    return round(a - g0 >= g1 - b ? (a + g0) / 2 : (g1 + b) / 2);
  };
  const diameterOf = (i: number): PartDimension => {
    const s = sections[i]!;
    const t = generalTolerance(s.diameter);
    return {
      id: `d${i + 1}`,
      label: s.fit ? `Ø ${fmt(s.diameter)} ${s.fit}` : `Ø ${fmt(s.diameter)}`,
      kind: 'diameter',
      nominal: s.diameter,
      lowerDeviation: s.fit ? -fitTolerance(s.fit, s.diameter) : -t,
      upperDeviation: s.fit ? 0 : t,
      z: measureZ(i),
      recommendedInstrument: 'Messschieber',
    };
  };
  const chamfer = (id: string, size: number, cz: number): PartDimension => ({
    id, label: `${fmt(size)} × 45°`, kind: 'chamfer', nominal: size,
    lowerDeviation: -chamferTolerance(size), upperDeviation: chamferTolerance(size), z: round(cz), recommendedInstrument: 'Messschieber',
  });
  const grooveDims = (): PartDimension[] => {
    if (!groove) return [];
    const center = round(starts[groove.section]! - groove.offset - groove.width / 2);
    const g0 = round(center + groove.width / 2);
    const position = groove.section > collar ? length('groove-position', round(g0 - groove.width), -total) : length('groove-position', 0, g0);
    return [
      position,
      { id: 'groove-width', label: `Einstich ${fmt(groove.width)}`, kind: 'groove', nominal: groove.width, lowerDeviation: -0.1, upperDeviation: 0.1, z: center, zFrom: round(center + groove.width / 2), zTo: round(center - groove.width / 2), recommendedInstrument: 'Messschieber' },
      { id: 'groove-diameter', label: `Ø ${fmt(groove.diameter)}`, kind: 'diameter', nominal: groove.diameter, lowerDeviation: -0.1, upperDeviation: 0.1, z: center, recommendedInstrument: 'Messschieber' },
    ];
  };
  const frontDims = (): PartDimension[] => {
    const list: PartDimension[] = [];
    for (let i = 0; i <= collar; i++) list.push(diameterOf(i));
    for (let i = 0; i < collar; i++) list.push(length(`l${i + 1}`, 0, end(i)));
    if (groove && groove.section <= collar) list.push(...grooveDims());
    if (spec.chamferFront) list.push(chamfer('chamfer-front', spec.chamferFront, -spec.chamferFront / 2));
    return list;
  };
  const backDims = (): PartDimension[] => {
    const list: PartDimension[] = [];
    for (let i = collar + 1; i <= last; i++) list.push(diameterOf(i));
    for (let i = collar + 1; i <= last; i++) list.push(length(`l${i + 1}`, starts[i]!, -total));
    if (groove && groove.section > collar) list.push(...grooveDims());
    if (spec.chamferBack) list.push(chamfer('chamfer-back', spec.chamferBack, -total + spec.chamferBack / 2));
    return list;
  };
  const dimensions: PartDimension[] = [...frontDims(), ...backDims(), length('length', 0, -total)];

  // ---------------------------------------------------------------- Oberflächen
  const shell = (i: number): PartSurface => ({ id: `ra${i + 1}`, label: `Ø ${fmt(sections[i]!.diameter)}`, kind: 'mantel', ra: sections[i]!.ra ?? generalRa, zFrom: starts[i]!, zTo: end(i), special: sections[i]!.ra !== undefined });
  const front: PartSurface = { id: 'ra-front', label: 'Planfläche vorne', kind: 'stirn-vorne', ra: generalRa };
  const back: PartSurface = { id: 'ra-back', label: 'Planfläche hinten', kind: 'stirn-hinten', ra: generalRa };
  const shells = sections.map((_, i) => shell(i));
  // Ein Einstich unterbricht die Mantelfläche: bewertet wird die Seite der Messstelle
  if (groove) {
    const s = shells[groove.section]!;
    const g0 = starts[groove.section]! - groove.offset;
    if (measureZ(groove.section) > g0) s.zTo = round(g0);
    else s.zFrom = round(g0 - groove.width);
  }

  const part: PartDefinition = {
    id: spec.id,
    name: spec.name,
    drawingNumber: spec.drawingNumber,
    material: spec.material,
    generalTolerance: 'ISO 2768-m',
    difficulty: spec.difficulty,
    outline,
    dimensions,
    surfaces: [front, ...shells, back],
    generalRa,
    grooveWidth: groove?.width ?? null,
    tutorialHint: spec.hint ?? '',
  };
  // ---------------------------------------------------------------- zweite Aufspannung
  const L = total;
  const raw = round(L + SETUP2_ALLOWANCE);
  // Seite 1 reicht bis zum Ende des größten Absatzes, eine hintere Fase fehlt noch
  const turned = outline.slice(0, sideOneCount);
  if (turned.at(-1)!.z > end(collar) + 1e-9) turned.push({ z: end(collar), diameter: sections[collar]!.diameter });
  const stockOutline: PartOutlinePoint[] = [
    { z: SETUP2_ALLOWANCE, diameter: sections[collar]!.diameter },
    ...[...turned].reverse().map((p) => ({ z: round(-L - p.z), diameter: p.diameter })),
  ];
  return {
    ...part,
    setup2StockOutline: stockOutline,
    setup1Dimensions: [
      ...frontDims(),
      { id: 'length', label: `${fmt(raw)} (Zwischenmaß)`, kind: 'length', nominal: raw, ...rawLengthLimits(-generalTolerance(L)), zFrom: 0, zTo: -raw, finishedNominal: L, recommendedInstrument: 'Messschieber' },
    ],
    setup1Surfaces: [front, ...shells.slice(0, collar + 1)],
  };
}
