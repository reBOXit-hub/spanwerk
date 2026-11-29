import type { PartDefinition, PartDimension } from '../data/parts';
import { measurePart, type MeasurementResult, type MeasurementStatus } from './measurement';
import type { StockProfile } from './stock';
import { measureSurfaces, surfacesForSetup, type SurfaceResult } from './surface';
import { dimensionsForSetup, usualSetups } from './workpiece';

/**
 * Messplatz und Prüfprotokoll (Konzept Abschnitt 11 „Messen & Qualität“).
 * Das Protokoll enthält nur, was der Spieler wirklich gemessen hat. Wie gut das Teil
 * tatsächlich ist, merkt er sonst erst an der Qualitätsmeldung des Kunden (ab M4).
 */
export type Decision = 'offen' | 'verwendet' | 'ausschuss';

export interface ProtocolRow {
  dimension: PartDimension;
  lowerLimit: number;
  upperLimit: number;
  /** abgelesener Wert oder null, solange nicht gemessen */
  reading: number | null;
  status: MeasurementStatus | null;
}

export interface PartInspection {
  nr: number;
  partId: string;
  setup: 1 | 2;
  /** In so vielen Aufspannungen entsteht das Teil */
  setups: 1 | 2;
  /** Teil mit Planfläche bei z = 0 */
  stock: StockProfile;
  rows: ProtocolRow[];
  decision: Decision;
  /** Oberflächen: werden am Messplatz ohne Zutun erfasst */
  surfaces: SurfaceResult[];
  /** Merkmale, die wirklich außerhalb der Toleranz liegen (der Spieler sieht das erst beim Messen) */
  trulyBad: string[];
}

/** Digitaler Messschieber: Anzeige auf 0,01 mm. */
export function caliperReading(actual: number): number {
  return Math.round(actual * 100) / 100;
}

export function judge(value: number, lower: number, upper: number): MeasurementStatus {
  if (value > upper + 1e-9) return 'uebermass';
  if (value < lower - 1e-9) return 'untermaß';
  return 'passend';
}

function measured(part: PartDefinition, setup: 1 | 2, setups: 1 | 2, stock: StockProfile): MeasurementResult[] {
  return measurePart({ ...part, dimensions: dimensionsForSetup(part, setup, setups) }, stock);
}

export function createInspection(nr: number, part: PartDefinition, setup: 1 | 2, stock: StockProfile, setups: 1 | 2 = usualSetups(part)): PartInspection {
  const truth = measured(part, setup, setups, stock);
  const surfaces = measureSurfaces(surfacesForSetup(part, setup, setups), stock);
  return {
    nr,
    partId: part.id,
    setup,
    setups,
    stock,
    rows: truth.map((t) => ({ dimension: t.dimension, lowerLimit: t.lowerLimit, upperLimit: t.upperLimit, reading: null, status: null })),
    decision: 'offen',
    surfaces,
    trulyBad: [...truth.filter((t) => t.actual === null || judge(caliperReading(t.actual), t.lowerLimit, t.upperLimit) !== 'passend').map((t) => t.dimension.id), ...surfaces.filter((s) => !s.ok).map((s) => s.surface.id)],
  };
}

/** Ein Merkmal messen und ins Protokoll schreiben. */
export function measureFeature(inspection: PartInspection, part: PartDefinition, dimensionId: string): ProtocolRow | null {
  const row = inspection.rows.find((r) => r.dimension.id === dimensionId);
  const result = measured(part, inspection.setup, inspection.setups, inspection.stock).find((t) => t.dimension.id === dimensionId);
  if (!row || !result) return null;
  if (result.actual === null) {
    row.reading = null;
    row.status = 'nicht messbar';
  } else {
    row.reading = caliperReading(result.actual);
    row.status = judge(row.reading, row.lowerLimit, row.upperLimit);
  }
  return row;
}

/** Welches Prüfmaß gehört zur angeklickten Stelle? z und r am Teil (Planfläche bei z = 0). */
export function featureAt(inspection: PartInspection, z: number, r: number): string | null {
  const { stock, rows } = inspection;
  const front = stock.materialFront() ?? 0;
  const back = stock.materialBack() ?? 0;
  const maxR = stock.maxRadius();
  const chamfers = rows.filter((row) => row.dimension.kind === 'chamfer' && row.dimension.z !== undefined);
  // Fasen liegen an den Ecken: nur der äußere Bereich zählt
  for (const row of chamfers) {
    const z0 = row.dimension.z!;
    if (Math.abs(z - z0) <= row.dimension.nominal / 2 + 0.7 && Math.abs(r) > maxR * 0.6) return row.dimension.id;
  }
  // Einstich: über dem Grund die Breite, am Grund der Durchmesser
  for (const row of rows) {
    const d = row.dimension;
    if (d.kind !== 'groove' || d.z === undefined || Math.abs(z - d.z) > d.nominal / 2) continue;
    if (Math.abs(r) > (stock.outerRadiusAt(d.z) ?? 0)) return d.id;
    const bottom = rows.find((other) => other.dimension.kind === 'diameter' && other.dimension.z === d.z);
    if (bottom) return bottom.dimension.id;
  }
  // Schultern und Stirnflächen: das Längenmaß, das dort endet; an den Enden die Länge über alles
  const edge = Math.max(1, (front - back) * 0.04);
  const lengths = rows.filter((row) => row.dimension.kind === 'length');
  const total = lengths.reduce<ProtocolRow | null>((best, row) => (!best || row.dimension.nominal > best.dimension.nominal ? row : best), null);
  if (z > front - edge || z < back + edge) return total?.dimension.id ?? null;
  for (const row of lengths) {
    if (row === total) continue;
    const ends = [row.dimension.zFrom ?? 0, row.dimension.zTo ?? 0];
    if (ends.some((e) => e < front - edge && e > back + edge && Math.abs(z - e) < edge)) return row.dimension.id;
  }
  let best: string | null = null;
  let distance = Number.POSITIVE_INFINITY;
  const here = stock.diameterAt(z);
  for (const row of rows) {
    if (row.dimension.kind !== 'diameter' || row.dimension.z === undefined) continue;
    const there = stock.diameterAt(row.dimension.z);
    if (here === null || there === null || Math.abs(here - there) > 0.5) continue;
    const d = Math.abs(row.dimension.z - z);
    if (d < distance) {
      distance = d;
      best = row.dimension.id;
    }
  }
  return best;
}

/** Aufmaß laut Zwischenmaß, z. B. 40,5 − 40 = 0,5 mm (null bei Fertigmaßen) */
export function plannedAllowance(row: ProtocolRow): number | null {
  const finished = row.dimension.finishedNominal;
  return finished === undefined ? null : Math.round((row.dimension.nominal - finished) * 100) / 100;
}

/** Gemessenes Aufmaß für die zweite Seite, oder null, wenn die Länge nicht gemessen wurde */
export function measuredAllowance(inspection: PartInspection): number | null {
  const row = inspection.rows.find((r) => r.dimension.finishedNominal !== undefined);
  if (!row || row.reading === null) return null;
  return Math.round((row.reading - row.dimension.finishedNominal!) * 100) / 100;
}

export interface LotSummary {
  used: number;
  scrap: number;
  /** verwendete Teile, bei denen nicht alle Maße gemessen wurden */
  unchecked: number;
  /** Qualitätsmeldungen, die der Kunde später schickt: verwendete Teile mit falschem Maß */
  complaints: { nr: number; dimensionIds: string[] }[];
}

export function summarizeLot(parts: readonly PartInspection[]): LotSummary {
  const used = parts.filter((p) => p.decision === 'verwendet');
  return {
    used: used.length,
    scrap: parts.filter((p) => p.decision === 'ausschuss').length,
    unchecked: used.filter((p) => p.rows.some((row) => row.status === null)).length,
    complaints: used.filter((p) => p.trulyBad.length > 0).map((p) => ({ nr: p.nr, dimensionIds: p.trulyBad })),
  };
}

/** Vorschlag für die Verschleißkorrektur ΔX: Abweichung zur Toleranzmitte (Durchmesserwert). */
export function suggestedCorrection(row: ProtocolRow): number | null {
  if (row.dimension.kind !== 'diameter' || row.reading === null) return null;
  return Math.round(((row.lowerLimit + row.upperLimit) / 2 - row.reading) * 100) / 100;
}
