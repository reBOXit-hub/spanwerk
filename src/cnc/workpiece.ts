import { JAWS } from '../data/machines';
import type { PartDefinition, PartDimension, PartOutlinePoint } from '../data/parts';
import { rawLengthLimits, SETUP2_ALLOWANCE } from './partBuilder';
import type { ProgramHeader } from './program';
import { StockProfile } from './stock';
import { hash01 } from './toolTruth';

/**
 * Das eingespannte Werkstück in Maschinenkoordinaten: z = 0 ist die Vorderkante
 * der Spannbacken, das Werkstück ragt nach rechts (+z) heraus.
 */

/**
 * stange = durch das Spindelrohr am Anschlag (Nullpunkt automatisch),
 * gesaegt/halbfertig = Stück im Futter, von Hand ankratzen
 */
export type BlankKind = 'stange' | 'gesaegt' | 'halbfertig';

export interface Clamp {
  kind: BlankKind;
  /** Aufspannung; bleibt in der Serie gleich, weil das nächste Teil am selben Anschlag sitzt */
  id: number;
  stock: StockProfile;
  jaws: StockProfile;
  /** Spanndurchmesser in mm */
  gripDiameter: number;
  /** eingestellte Ausspannlänge vor den Backen in mm */
  protrusion: number;
  /** gemessenes Aufmaß aus Seite 1 (nur bei selbst gefertigten halben Teilen) */
  knownAllowance: number | null;
  /** Stange: so viel Material liegt hinter der Backenvorderkante (z = 0) im Spindelrohr, mm */
  behind: number;
  /** true: Das Teil ist abgestochen, im Futter steckt nur noch der Rest */
  remainder: boolean;
  /** true, sobald ein Werkzeug Material abgetragen hat */
  touched: boolean;
  /** true, wenn ein Programm bis zum Ende gelaufen ist */
  finished: boolean;
}

export const BLANK_LABEL: Readonly<Record<BlankKind, string>> = {
  stange: 'Stange',
  gesaegt: 'gesägtes Stück',
  halbfertig: 'Halbteil (2. Spannung)',
};

export function makeJaws(gripDiameter: number): StockProfile {
  return new StockProfile(-JAWS.length, 0, gripDiameter / 2 + JAWS.height, gripDiameter / 2, 0.1);
}

/** Ausspannlänge, die zum Programm passt: Bearbeitungsmaß ZB plus Planaufmaß ZA. */
export function requiredProtrusion(header: ProgramHeader): number {
  return Math.round((header.ZA - header.ZB) * 100) / 100;
}

/** Von Hand eingestellt trifft man die Länge nur auf wenige Zehntel. */
function handScatter(key: string): number {
  return (hash01(key) - 0.5) * 0.5;
}

/** Rohteil mit der eingestellten Ausspannlänge spannen. */
export interface BlankSource {
  /** wirklicher Durchmesser des Materials (sonst XA aus dem Programm) */
  diameter?: number;
  /** wirkliche Länge des Stücks bzw. der ganzen Stange */
  length?: number;
  /** schon bearbeitetes vorderes Ende */
  end?: StockProfile | null;
  /** Lage des Anschlags, an dem das Stück hinten anliegt */
  stopBack?: number | null;
  /** Ra des unbearbeiteten Mantels (Lieferzustand der Stange); ohne Angabe wie ein Sägeschnitt */
  shellRa?: number;
}

export function clampBlank(header: ProgramHeader, kind: 'stange' | 'gesaegt', id: number, protrusion = requiredProtrusion(header), source: BlankSource = {}): Clamp {
  const byHand = Math.round((protrusion + handScatter(`spannen:${kind}:${id}:${protrusion}`)) * 100) / 100;
  const inner = header.blank === 'rohr' ? header.XI / 2 : 0;
  // Die Stange reicht durch das Spindelrohr, ein gesägtes Stück ist so lang wie das Rohteil im Kopf
  const diameter = source.diameter ?? header.XA;
  const whole = source.length ?? (kind === 'stange' ? Number.POSITIVE_INFINITY : header.ZA - header.ZI);
  const shown = kind === 'stange' ? Math.min(whole, Math.max(header.ZA - header.ZI, protrusion + JAWS.length + 4)) : whole;
  const length = Math.round(shown * 100) / 100;
  const front = kind === 'gesaegt' && typeof source.stopBack === 'number' ? Math.round((source.stopBack + length) * 100) / 100 : byHand;
  const stock = new StockProfile(front - length, front, diameter / 2, inner);
  if (source.shellRa !== undefined) stock.setRawShell(source.shellRa);
  if (source.end) stock.copyEnd(source.end);
  return {
    kind,
    id,
    stock,
    jaws: makeJaws(diameter),
    gripDiameter: diameter,
    protrusion,
    behind: kind === 'stange' ? whole - front : length - front,
    knownAllowance: null,
    remainder: false,
    touched: false,
    finished: false,
  };
}

/**
 * Zweite Aufspannung: halbfertiges Teil (vordere Planfläche bei z = 0 im eigenen System) spannen.
 * stopBack = Lage des Anschlags aus der Serie; dann liegt das Teil mit der Rückseite dort an.
 */
export function clampHalfPart(
  header: ProgramHeader,
  part: StockProfile,
  id: number,
  protrusion = requiredProtrusion(header),
  stopBack: number | null = null,
): Clamp {
  const partBack = part.faceBack() ?? part.zStart;
  const front = protrusion + handScatter(`umspannen:${id}:${protrusion}`);
  const back = stopBack ?? front + partBack;
  const stock = part.shifted(Math.round((back - partBack) * 100) / 100);
  let grip = 0;
  for (let z = -JAWS.length; z < 0; z += 0.5) grip = Math.max(grip, stock.diameterAt(z) ?? 0);
  if (grip === 0) grip = header.XA;
  return { kind: 'halbfertig', id, stock, jaws: makeJaws(grip), gripDiameter: grip, protrusion, behind: -back, knownAllowance: null, remainder: false, touched: false, finished: false };
}

export interface MadePart {
  /** Profil mit vorderer Planfläche bei z = 0 */
  stock: StockProfile;
  /** true, wenn das Teil wirklich von der Stange getrennt wurde */
  separated: boolean;
}

/** Erste Scheibe des abgestochenen Teils, oder null, wenn nichts abgetrennt ist. */
export function separatedFrom(stock: StockProfile): number | null {
  let i = stock.count - 1;
  while (i >= 0 && stock.intervalsAt(i).length === 0) i--;
  while (i > 0 && stock.intervalsAt(i - 1).length > 0) i--;
  const first = i;
  for (i = first - 1; i >= 0; i--) if (stock.intervalsAt(i).length > 0) return first;
  return null;
}

/**
 * Das Teil vorne am Werkstück: von der Planfläche bis zum ersten Spalt (Abstich).
 * half = Halbteil der 2. Spannung: Seine Rückseite im Futter ist schon fertig bearbeitet, nicht gesägt.
 */
export function extractPart(stock: StockProfile, half = false): MadePart | null {
  let front = stock.count - 1;
  while (front >= 0 && stock.intervalsAt(front).length === 0) front--;
  if (front < 0) return null;
  let back = front;
  while (back > 0 && stock.intervalsAt(back - 1).length > 0) back--;
  let separated = false;
  for (let i = back - 1; i >= 0 && !separated; i--) separated = stock.intervalsAt(i).length > 0;
  const part = stock.section(back, front);
  if (!separated && !half) part.markSawnBack();
  return { stock: part.shifted(-part.zEnd), separated };
}

/** Nach Seite 1 umdrehen: die abgestochene Seite zeigt nach vorne. */
export function turnAround(part: StockProfile): StockProfile {
  const flipped = part.mirrored();
  // Null ist die Planfläche; ein Butzen steht davor heraus
  return flipped.shifted(-(flipped.faceFront() ?? flipped.zEnd));
}

/** Beim Abstechen bricht das Teil kurz vor der Mitte ab: So dick (Radius) und lang ist der Butzen, mm. */
export const NUB = { radius: 0.75, length: 0.6 } as const;

/** Abgestochenes Teil mit Butzen (für die Vorschau der Steuerung) */
export function partedPart(stock: StockProfile): MadePart | null {
  const made = extractPart(stock);
  return made?.separated ? { ...made, stock: made.stock.withBackNub(NUB.radius, NUB.length) } : made;
}

/**
 * Ein noch nicht abgestochenes Teil lässt sich nur herausziehen, wenn dahinter kaum noch Stange
 * steckt: höchstens 6 mm oder der halbe Durchmesser.
 */
export function canPullOut(clamp: Clamp): boolean {
  return clamp.kind !== 'stange' || clamp.behind <= Math.max(6, 0.5 * clamp.gripDiameter);
}

/** Absägen: so nah an den Backen und so breit (mm) */
export const SAW_CUT = { at: 2, kerf: 2 } as const;

/** Ausgangsform für Seite 2: fertige Seite 1 umgedreht, mit Aufmaß an der Planfläche */
export function setup2Outline(part: PartDefinition): readonly PartOutlinePoint[] {
  const plain = plainSetup2(part);
  const face = plain[0]!;
  // Durch die Bohrung abgestochen: kein Butzen
  if (throughBore(part)) return plain;
  // an der Planfläche steht noch der Butzen vom Abstechen
  return [{ z: face.z + NUB.length, diameter: 2 * NUB.radius }, { z: face.z, diameter: 2 * NUB.radius }, ...plain];
}

/** Geht die Bohrung durch das ganze Teil? Dann bricht beim Abstechen kein Butzen ab. */
export function throughBore(part: PartDefinition): boolean {
  const bore = part.setup2Bore ?? [];
  if (bore.length === 0) return false;
  const front = bore.reduce((a, b) => (b.z > a.z ? b : a));
  return front.z >= (plainSetup2(part)[0]?.z ?? 0) - 1e-6 && front.diameter > 2 * NUB.radius;
}

/** Innenkontur für Seite 2 (leer bei Vollmaterial) */
export function setup2BoreOutline(part: PartDefinition): readonly PartOutlinePoint[] {
  return part.setup2Bore ?? [];
}

function plainSetup2(part: PartDefinition): readonly PartOutlinePoint[] {
  if (part.setup2StockOutline) return part.setup2StockOutline;
  const zBack = Math.min(...part.outline.map((p) => p.z));
  const inner = part.outline.filter((p) => p.z > zBack + 1e-9);
  // eine hintere Fase entsteht erst auf Seite 2: bis zum Ende mit vollem Durchmesser
  const back = inner.at(-1)?.diameter ?? part.outline.at(-1)!.diameter;
  return [{ z: SETUP2_ALLOWANCE, diameter: back }, ...[...inner].reverse().map((p) => ({ z: Math.round((zBack - p.z) * 1000) / 1000, diameter: p.diameter }))];
}

/** Musterteil für Seite 2, wenn noch keins selbst gefertigt wurde. */
export function sampleHalfPart(part: PartDefinition | undefined, header: ProgramHeader): StockProfile {
  const sample = part ? StockProfile.fromOutline(setup2Outline(part), 0.01, setup2BoreOutline(part)) : StockProfile.fromHeader(header);
  return sample.shifted(-(sample.faceFront() ?? sample.zEnd));
}

/**
 * In wie vielen Aufspannungen das Teil üblicherweise entsteht (der Spieler darf es anders machen).
 * Meist zwei: Der Butzen vom Abstechen muss auf der Rückseite weg.
 */
export function usualSetups(part: PartDefinition | undefined): 1 | 2 {
  return part && part.dimensions.length > 0 && !part.nubAllowed ? 2 : 1;
}

/** Rohmaß der Länge nach Seite 1: Fertigmaß plus Aufmaß, großzügig toleriert */
function rawLength(part: PartDefinition): PartDimension | null {
  const total = part.dimensions.find((d) => d.kind === 'length' && d.id === 'length');
  if (!total) return null;
  const nominal = Math.round((total.nominal + SETUP2_ALLOWANCE) * 1000) / 1000;
  return { ...total, label: `${String(nominal).replace('.', ',')} (Zwischenmaß)`, nominal, ...rawLengthLimits(total.lowerDeviation), zFrom: 0, zTo: -nominal, finishedNominal: total.nominal };
}

/** Was erst in der 2. Spannung entsteht: hintere Absätze und Fase, dazu die fertige Länge */
export function backDimensions(part: PartDefinition): PartDimension[] {
  const front = new Set(dimensionsForSetup(part, 1, 2).map((d) => d.id));
  return part.dimensions.filter((d) => d.id === 'length' || !front.has(d.id));
}

/** Maße, die in dieser Aufspannung geprüft werden. Mit nur einer Aufspannung ist das Teil danach fertig. */
export function dimensionsForSetup(part: PartDefinition, setup: 1 | 2, setups: 1 | 2 = usualSetups(part)): PartDefinition['dimensions'] {
  if (setup === 2 || setups === 1) return part.dimensions;
  if (part.setup1Dimensions) return part.setup1Dimensions;
  const raw = rawLength(part);
  const front = part.dimensions.filter((d) => d.id !== 'length' && d.id !== 'chamfer-back');
  return raw ? [...front, raw] : front;

}
