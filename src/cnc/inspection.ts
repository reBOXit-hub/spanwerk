import type { PartDefinition, PartDimension, PartOutlinePoint } from '../data/parts';
import { formatDecimal } from '../core/decimal';
import { measurePart, type MeasurementResult, type MeasurementStatus } from './measurement';
import type { StockProfile } from './stock';
import { measureSurfaces, surfacesForSetup, type SurfaceResult } from './surface';
import { dimensionsForSetup } from './workpiece';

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
  /** schon in der 1. Spannung gemessen und unverändert übernommen */
  carried?: boolean;
}

export interface PartInspection {
  nr: number;
  partId: string;
  /** aus der 1. oder der 2. Spannung */
  /** Spannung, aus der das Teil kommt (1, 2, 3 …) */
  side: number;
  /** true = alle Maße der Zeichnung, false = nur was nach der 1. Spannung fertig sein soll */
  full: boolean;
  /** Vorschlag von Heinz, ob das Teil fertig ist */
  next: NextStep;
  /** als fertig verwendet (sonst kommt noch eine Spannung) */
  finished: boolean;
  /** Teil mit Planfläche bei z = 0 */
  stock: StockProfile;
  rows: ProtocolRow[];
  decision: Decision;
  /** Oberflächen: werden am Messplatz ohne Zutun erfasst */
  surfaces: SurfaceResult[];
  /** Merkmale, die wirklich außerhalb der Toleranz liegen (der Spieler sieht das erst beim Messen) */
  trulyBad: string[];
  /** Stelle, an der die Form nicht zur Zeichnung passt, z. B. ein Absatz zu viel */
  form: FormError | null;
}

/** Abweichung der Form: Ist- und Soll-Ø an der Stelle z */
export interface FormError {
  z: number;
  actual: number;
  nominal: number;
  /** Merkmal, z. B. „Bohrung“, „Radius R2“ oder „Freistich DIN 76“ (sonst die Außenkontur) */
  label?: string;
}

/** So weit dürfen Schultern in Z und die Fläche im Radius von der Zeichnung weg sein, bevor die Form nicht stimmt (mm) */
const FORM_LIMIT = { z: 0.7, r: 0.45 } as const;

function outlineRadii(outline: readonly PartOutlinePoint[], z: number): [number, number] {
  let min = Number.POSITIVE_INFINITY;
  let max = 0;
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    const lo = Math.max(Math.min(a.z, b.z), z - FORM_LIMIT.z);
    const hi = Math.min(Math.max(a.z, b.z), z + FORM_LIMIT.z);
    if (lo > hi + 1e-9) continue;
    const at = (x: number) => (Math.abs(a.z - b.z) < 1e-9 ? null : (a.diameter + ((b.diameter - a.diameter) * (x - a.z)) / (b.z - a.z)) / 2);
    for (const r of [at(lo) ?? a.diameter / 2, at(hi) ?? b.diameter / 2]) {
      min = Math.min(min, r);
      max = Math.max(max, r);
    }
  }
  return [min, max];
}

/**
 * Vergleicht die ganze Kontur mit der Zeichnung. Die Prüfmaße liegen nur an einzelnen Stellen, ein
 * versehentlich gedrehter Absatz fiele ihnen nicht auf. Nach der 1. Spannung (full = false) darf
 * hinten noch Material stehen, fehlen darf aber nirgends welches.
 */
export function findFormError(part: PartDefinition, stock: StockProfile, full: boolean): FormError | null {
  const back = Math.min(...part.outline.map((p) => p.z));
  let worst: FormError | null = null;
  let size = 0;
  // Gewinde prüft die Lehre, die Gänge sind kein Formfehler
  const threads = (part.threadLines ?? []).filter((t) => !t.inner);
  const inThread = (z: number) => threads.some((t) => z <= Math.max(t.zFrom, t.zTo) + FORM_LIMIT.z && z >= Math.min(t.zFrom, t.zTo) - FORM_LIMIT.z);
  for (let z = -FORM_LIMIT.z; z > back + FORM_LIMIT.z; z -= 0.1) {
    const r = stock.outerRadiusAt(z);
    if (r === null || inThread(z)) continue;
    const [min, max] = outlineRadii(part.outline, z);
    const off = r < min - FORM_LIMIT.r ? min - r : full && r > max + FORM_LIMIT.r ? r - max : 0;
    if (off <= size) continue;
    size = off;
    worst = { z: Math.round(z * 10) / 10, actual: Math.round(r * 20) / 10, nominal: Math.round((r < min ? min : max) * 20) / 10 };
  }
  if (worst) return worst;
  return boreFormError(part, stock, back) ?? pointFormError(part, stock, full);
}

/** Bohrung: Die Innenkontur entsteht in Seite 1 und muss dann schon stimmen. */
function boreFormError(part: PartDefinition, stock: StockProfile, back: number): FormError | null {
  const bore = part.bore ?? [];
  let worst: FormError | null = null;
  let size = 0;
  const threads = (part.threadLines ?? []).filter((t) => t.inner);
  const inThread = (z: number) => threads.some((t) => z <= Math.max(t.zFrom, t.zTo) + FORM_LIMIT.z && z >= Math.min(t.zFrom, t.zTo) - FORM_LIMIT.z);
  for (let z = -FORM_LIMIT.z; z > back + FORM_LIMIT.z; z -= 0.1) {
    const r = stock.innerRadiusAt(z);
    if (r === null || inThread(z)) continue;
    let [min, max] = outlineRadii(bore, z);
    if (!Number.isFinite(min)) [min, max] = [0, 0];
    const off = r > max + FORM_LIMIT.r ? r - max : r < min - FORM_LIMIT.r ? min - r : 0;
    if (off <= size) continue;
    size = off;
    worst = { z: Math.round(z * 10) / 10, actual: Math.round(r * 20) / 10, nominal: Math.round((r > max ? max : min) * 20) / 10, label: 'Bohrung' };
  }
  return worst;
}

/** Radien und Freistiche: an einzelnen Punkten genauer als die allgemeine Formprüfung */
function pointFormError(part: PartDefinition, stock: StockProfile, full: boolean): FormError | null {
  for (const p of part.formPoints ?? []) {
    if (!full && p.setup === 2) continue;
    const d = stock.diameterAt(p.z);
    if (d === null || Math.abs(d - p.diameter) <= p.tolerance + 1e-9) continue;
    return { z: p.z, actual: Math.round(d * 100) / 100, nominal: p.diameter, label: p.label };
  }
  return null;
}

export function describeForm(e: FormError): string {
  const digits = e.label && e.label !== 'Bohrung' ? 2 : 1;
  const where = `bei Z ${formatDecimal(e.z, 1)} ist ${e.label === 'Bohrung' ? 'die Bohrung' : 'das Teil'} Ø ${formatDecimal(e.actual, digits)} statt Ø ${formatDecimal(e.nominal, digits)}`;
  return e.label && e.label !== 'Bohrung' ? `${e.label} stimmt nicht: ${where}` : where;
}

/** Ist das Teil der Form nach fertig, oder braucht es noch eine Spannung? */
export interface NextStep {
  finished: boolean;
  /** was noch fehlt, z. B. „hinten steht noch der Butzen“ */
  reasons: string[];
}

/** Vorschlag allein nach der Geometrie: Butzen, Längenaufmaß, fehlende Merkmale hinten, raue Rückseite */
export function suggestNext(part: PartDefinition, stock: StockProfile, side = 1): NextStep {
  const reasons: string[] = [];
  if (!part.nubAllowed && stock.nub('hinten') > 0) reasons.push('hinten steht noch der Butzen');
  const results = measurePart(part, stock);
  const total = results.find((r) => r.dimension.id === 'length');
  if (total && total.actual !== null && total.actual > total.upperLimit + 0.02) {
    reasons.push(`die Länge hat noch ${formatDecimal(Math.round((total.actual - total.dimension.nominal) * 10) / 10, 1)} mm Aufmaß`);
  }
  const first = new Set(dimensionsForSetup(part, 1, 2).map((d) => d.id));
  const missing = results.filter((r) => r.dimension.id !== 'length' && !first.has(r.dimension.id) && (r.actual === null || r.status === 'uebermass' || (r.dimension.kind === 'chamfer' && r.actual < 0.05)));
  if (missing.some((r) => r.dimension.kind !== 'chamfer')) reasons.push('hinten fehlen noch Absätze');
  else if (missing.length > 0) reasons.push('hinten fehlt noch die Fase');
  if (reasons.length === 0 && side === 1) {
    const back = measureSurfaces((part.surfaces ?? []).filter((s) => s.kind === 'stirn-hinten'), stock);
    if (back.some((s) => !s.ok && !s.nub)) reasons.push('die Rückseite ist noch zu rau');
  }
  return { finished: reasons.length === 0, reasons };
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

function measured(part: PartDefinition, full: boolean, stock: StockProfile): MeasurementResult[] {
  return measurePart({ ...part, dimensions: dimensionsForSetup(part, 1, full ? 1 : 2) }, stock);
}

/** Was wirklich nicht stimmt: Maße, Oberflächen, Butzen */
function judgeAll(part: PartDefinition, full: boolean, stock: StockProfile): { truth: MeasurementResult[]; surfaces: SurfaceResult[]; bad: string[]; form: FormError | null } {
  const truth = measured(part, full, stock);
  const surfaces = measureSurfaces(surfacesForSetup(part, 1, full ? 1 : 2), stock);
  // Auch ohne Oberflächenangabe darf ein fertiges Teil keinen Butzen haben
  if (full && !part.nubAllowed && stock.nub('hinten') > 0 && !surfaces.some((s) => s.nub)) {
    surfaces.push({ surface: { id: 'butzen', label: 'Rückseite', kind: 'stirn-hinten', ra: 12.5 }, ra: null, ok: false, nub: true });
  }
  const bad = [...truth.filter((t) => t.actual === null || judge(caliperReading(t.actual), t.lowerLimit, t.upperLimit) !== 'passend').map((t) => t.dimension.id), ...surfaces.filter((s) => !s.ok).map((s) => s.surface.id)];
  const form = findFormError(part, stock, full);
  if (form) bad.push('form');
  return { truth, surfaces, bad, form };
}

/**
 * Maße, die schon in der 1. Spannung gemessen wurden und dort genauso auf der Zeichnung stehen (gleiches
 * Nennmaß und gleiche Toleranz), muss man nach der 2. Spannung nicht noch einmal messen.
 */
function carryOver(part: PartDefinition, rows: ProtocolRow[], measured: Readonly<Record<string, number>>): void {
  const first = new Map(dimensionsForSetup(part, 1, 2).map((d) => [d.id, d]));
  for (const row of rows) {
    const reading = measured[row.dimension.id];
    const before = first.get(row.dimension.id);
    if (reading === undefined || !before) continue;
    const same = before.nominal === row.dimension.nominal && before.lowerDeviation === row.dimension.lowerDeviation && before.upperDeviation === row.dimension.upperDeviation;
    if (!same) continue;
    row.reading = reading;
    row.status = judge(reading, row.lowerLimit, row.upperLimit);
    row.carried = true;
  }
}

/** Abgelesene Werte eines Protokolls (für das Halbteil, das in die 2. Spannung geht) */
export function readingsOf(inspection: PartInspection): Record<string, number> {
  const readings: Record<string, number> = {};
  for (const row of inspection.rows) if (row.reading !== null) readings[row.dimension.id] = row.reading;
  return readings;
}

export function createInspection(nr: number, part: PartDefinition, side: number, stock: StockProfile, measured?: Readonly<Record<string, number>>): PartInspection {
  const next = suggestNext(part, stock, side);
  const full = side >= 2 || next.finished;
  const { truth, surfaces, bad, form } = judgeAll(part, full, stock);
  const rows: ProtocolRow[] = truth.map((t) => ({ dimension: t.dimension, lowerLimit: t.lowerLimit, upperLimit: t.upperLimit, reading: null, status: null }));
  if (side >= 2 && measured) carryOver(part, rows, measured);
  return {
    nr,
    partId: part.id,
    side,
    full,
    next,
    finished: false,
    stock,
    rows,
    decision: 'offen',
    surfaces,
    trulyBad: bad,
    form,
  };
}

/** Der Spieler erklärt das Teil für fertig: jetzt zählt die ganze Zeichnung. */
export function judgeFinished(inspection: PartInspection, part: PartDefinition): void {
  const { surfaces, bad, form } = judgeAll(part, true, inspection.stock);
  inspection.surfaces = surfaces;
  inspection.form = form;
  inspection.trulyBad = bad;
}

/** Art des Fehlers */
export type IssueCause = 'uebermass' | 'untermass' | 'fehlt' | 'oberflaeche' | 'rohflaeche' | 'butzen';

/** Eine rohe Fläche, die zu rau ist: Mantel mit Walzhaut bzw. blanker Stange, Stirn mit Sägeschnitt */
export function rawSurfaceText(s: SurfaceResult): string {
  return s.surface.kind === 'mantel' ? 'noch die Rohoberfläche der Stange, nicht überdreht' : 'noch gesägt, nicht geplant';
}

export interface PartIssue {
  text: string;
  /** null = nicht bekannt */
  cause: IssueCause | null;
}

/** Beanstandungen am fertigen Teil mit Ist und Soll, wie sie der Kunde bei der Abnahme nennt */
/** Was die Gewindelehre sagt */
export function gaugeText(inner: boolean, status: MeasurementStatus | null): string {
  if (status === 'passend') return 'Gut-Seite geht, Ausschuss-Seite nicht';
  if (status === 'nicht messbar' || status === null) return 'nicht prüfbar';
  const tooTight = inner ? status === 'untermaß' : status === 'uebermass';
  return tooTight ? 'Gut-Seite geht nicht' : 'Ausschuss-Seite geht';
}

export function describeIssues(inspection: PartInspection, part: PartDefinition): PartIssue[] {
  const issues: PartIssue[] = [];
  for (const t of measured(part, true, inspection.stock)) {
    if (t.dimension.kind === 'thread') {
      const status = t.actual === null ? 'nicht messbar' : judge(t.actual, t.lowerLimit, t.upperLimit);
      if (status !== 'passend') issues.push({ text: `${t.dimension.label}: Lehre: ${gaugeText(t.dimension.inner === true, status)}`, cause: status === 'uebermass' ? 'uebermass' : status === 'untermaß' ? 'untermass' : 'fehlt' });
      continue;
    }
    const prefix = t.dimension.kind === 'length' ? 'Länge ' : t.dimension.kind === 'chamfer' ? 'Fase ' : '';
    const name = `${prefix}${t.dimension.label}`;
    const reading = t.actual === null ? null : caliperReading(t.actual);
    const status = reading === null ? null : judge(reading, t.lowerLimit, t.upperLimit);
    if (status === 'passend') continue;
    if (reading === null || (t.dimension.kind === 'chamfer' && reading < 0.05)) issues.push({ text: `${name}: fehlt`, cause: 'fehlt' });
    else issues.push({ text: `${name}: ${formatDecimal(reading, 2)} mm, erlaubt ${formatDecimal(t.lowerLimit, 3)} bis ${formatDecimal(t.upperLimit, 3)} mm`, cause: status === 'uebermass' ? 'uebermass' : 'untermass' });
  }
  if (inspection.form) issues.push({ text: `Form: ${describeForm(inspection.form)}`, cause: inspection.form.actual < inspection.form.nominal ? 'untermass' : 'uebermass' });
  for (const s of inspection.surfaces) {
    if (s.ok) continue;
    if (s.nub) issues.push({ text: `${s.surface.label}: Butzen steht noch`, cause: 'butzen' });
    else if (s.ra === null) issues.push({ text: `${s.surface.label}: Fläche fehlt`, cause: 'fehlt' });
    else if (s.raw) issues.push({ text: `${s.surface.label}: Ra ${formatDecimal(s.ra, 1)} µm, erlaubt Ra ${formatDecimal(s.surface.ra, 1)} µm: ${rawSurfaceText(s)}`, cause: 'rohflaeche' });
    else issues.push({ text: `${s.surface.label}: Ra ${formatDecimal(s.ra, 1)} µm, erlaubt Ra ${formatDecimal(s.surface.ra, 1)} µm`, cause: 'oberflaeche' });
  }
  return issues;
}

/** Was an diesem Teil nicht zur Zeichnung passt, in kurzen Sätzen; leer = in Ordnung */
export function partProblems(inspection: PartInspection, part: PartDefinition): string[] {
  const problems: string[] = inspection.form ? [describeForm(inspection.form)] : [];
  for (const t of measured(part, inspection.full, inspection.stock)) {
    if (!inspection.trulyBad.includes(t.dimension.id)) continue;
    const name = t.dimension.kind === 'length' ? `die Länge ${t.dimension.label}` : t.dimension.kind === 'chamfer' ? `die Fase ${t.dimension.label}` : t.dimension.label;
    if (t.dimension.kind === 'thread') {
      problems.push(`beim Gewinde ${t.dimension.label}: ${gaugeText(t.dimension.inner === true, t.actual === null ? 'nicht messbar' : judge(t.actual, t.lowerLimit, t.upperLimit))}`);
      continue;
    }
    if (t.actual === null || (t.dimension.kind === 'chamfer' && t.actual < 0.05)) problems.push(`${name} fehlt`);
    else problems.push(`${name} ist ${formatDecimal(caliperReading(t.actual), 2)} mm`);
  }
  for (const s of inspection.surfaces) if (!s.ok) problems.push(s.nub ? 'der Butzen steht noch' : s.raw ? `${s.surface.label} ist ${rawSurfaceText(s)}` : `${s.surface.label} ist zu rau`);
  return problems;
}

/** Ein Merkmal messen und ins Protokoll schreiben. */
export function measureFeature(inspection: PartInspection, part: PartDefinition, dimensionId: string): ProtocolRow | null {
  const row = inspection.rows.find((r) => r.dimension.id === dimensionId);
  const result = measured(part, inspection.full, inspection.stock).find((t) => t.dimension.id === dimensionId);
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
  // In der Bohrung: am Grund die Tiefe, sonst der Bohrungs-Ø an dieser Stelle
  const inner = stock.innerRadiusAt(z) ?? 0;
  if (inner > 0.2 && Math.abs(r) < inner) {
    const depth = rows.find((row) => row.dimension.kind === 'depth' && Math.abs(z - (row.dimension.zTo ?? 0)) < 1.5);
    if (depth) return depth.dimension.id;
    const bores = rows.filter((row) => row.dimension.kind === 'bore' && row.dimension.z !== undefined);
    const here = 2 * inner;
    const fit = bores
      .filter((row) => Math.abs((stock.boreDiameterAt(row.dimension.z!) ?? 0) - here) < 0.5)
      .sort((a, b) => Math.abs(a.dimension.z! - z) - Math.abs(b.dimension.z! - z))[0];
    if (fit) return fit.dimension.id;
  }
  // Innenfasen an der Öffnung der Bohrung
  for (const row of rows) {
    const d = row.dimension;
    if (d.kind !== 'chamfer' || !d.inner || d.z === undefined) continue;
    const at = stock.innerRadiusAt(d.z) ?? 0;
    if (Math.abs(z - d.z) <= d.nominal / 2 + 0.7 && Math.abs(Math.abs(r) - at) < 1.2) return d.id;
  }
  // Gewinde: der ganze Gewindebereich
  for (const row of rows) {
    const d = row.dimension;
    if (d.kind !== 'thread') continue;
    if (z <= Math.max(d.zFrom ?? 0, d.zTo ?? 0) && z >= Math.min(d.zFrom ?? 0, d.zTo ?? 0)) return d.id;
  }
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

/** Aufmaß laut Zwischenmaß, z. B. 40,2 − 40 = 0,2 mm (null bei Fertigmaßen) */
export function plannedAllowance(row: ProtocolRow): number | null {
  const finished = row.dimension.finishedNominal;
  return finished === undefined ? null : Math.round((row.dimension.nominal - finished) * 100) / 100;
}

/** Gemessenes Aufmaß für die zweite Seite, oder null, wenn die Länge nicht gemessen wurde */
export function measuredAllowance(inspection: PartInspection): number | null {
  const row = inspection.rows.find((r) => r.dimension.finishedNominal !== undefined) ?? inspection.rows.find((r) => r.dimension.id === 'length');
  if (!row || row.reading === null) return null;
  return Math.round((row.reading - (row.dimension.finishedNominal ?? row.dimension.nominal)) * 100) / 100;
}

/** Ab so viel Aufmaß (mm) lässt sich die Rückseite bequem planen */
const COMFORTABLE_ALLOWANCE = 0.1;

/** Kurz, aber noch zu retten: kein Fehler, nur ein Hinweis für die 2. Spannung */
export function allowanceHint(row: ProtocolRow): string | null {
  const finished = row.dimension.finishedNominal;
  if (finished === undefined || row.reading === null || row.status !== 'passend') return null;
  const allowance = Math.round((row.reading - finished) * 100) / 100;
  if (allowance >= COMFORTABLE_ALLOWANCE - 1e-9) return null;
  const left = Math.max(0, Math.round((row.reading - row.lowerLimit) * 100) / 100);
  const state = allowance > 0 ? `Nur ${formatDecimal(allowance, 2)} mm Aufmaß` : 'Kein Aufmaß mehr';
  return `${state}: In der 2. Spannung höchstens ${formatDecimal(left, 2)} mm wegnehmen, sonst wird das Teil kürzer als ${formatDecimal(row.lowerLimit, 2)} mm. Der Butzen geht noch weg.`;
}

export interface LotSummary {
  /** fertig verwendet */
  used: number;
  /** nach der 1. Spannung weggelegt */
  half: number;
  scrap: number;
  /** verwendete Teile, bei denen nicht alle Maße gemessen wurden */
  unchecked: number;
  /** Qualitätsmeldungen, die der Kunde später schickt: verwendete Teile mit falschem Maß */
  complaints: { nr: number; dimensionIds: string[] }[];
}

export function summarizeLot(parts: readonly PartInspection[]): LotSummary {
  const used = parts.filter((p) => p.decision === 'verwendet' && p.finished);
  return {
    used: used.length,
    half: parts.filter((p) => p.decision === 'verwendet' && !p.finished).length,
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
