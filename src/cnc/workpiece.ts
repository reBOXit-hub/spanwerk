import { JAWS } from '../data/machines';
import type { PartDefinition } from '../data/parts';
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
  /** true: Das Teil ist abgestochen, im Futter steckt nur noch der Rest */
  remainder: boolean;
  /** true, sobald ein Werkzeug Material abgetragen hat */
  touched: boolean;
  /** true, wenn ein Programm bis zum Ende gelaufen ist */
  finished: boolean;
}

export const BLANK_LABEL: Readonly<Record<BlankKind, string>> = {
  stange: 'durch das Spindelrohr',
  gesaegt: 'kurzes Stück im Futter',
  halbfertig: 'halbfertiges Teil (Seite 2)',
};

function makeJaws(gripDiameter: number): StockProfile {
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
export function clampBlank(header: ProgramHeader, kind: 'stange' | 'gesaegt', id: number, protrusion = requiredProtrusion(header)): Clamp {
  const front = Math.round((protrusion + handScatter(`spannen:${kind}:${id}:${protrusion}`)) * 100) / 100;
  const inner = header.blank === 'rohr' ? header.XI / 2 : 0;
  // Die Stange reicht durch das Spindelrohr, ein gesägtes Stück ist so lang wie das Rohteil im Kopf
  const length = kind === 'stange' ? Math.max(header.ZA - header.ZI, protrusion + JAWS.length + 4) : header.ZA - header.ZI;
  return {
    kind,
    id,
    stock: new StockProfile(front - length, front, header.XA / 2, inner),
    jaws: makeJaws(header.XA),
    gripDiameter: header.XA,
    protrusion,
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
  const partBack = part.materialBack() ?? part.zStart;
  const front = protrusion + handScatter(`umspannen:${id}:${protrusion}`);
  const back = stopBack ?? front + partBack;
  const stock = part.shifted(Math.round((back - partBack) * 100) / 100);
  let grip = 0;
  for (let z = -JAWS.length; z < 0; z += 0.5) grip = Math.max(grip, stock.diameterAt(z) ?? 0);
  if (grip === 0) grip = header.XA;
  return { kind: 'halbfertig', id, stock, jaws: makeJaws(grip), gripDiameter: grip, protrusion, knownAllowance: null, remainder: false, touched: false, finished: false };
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

/** Das Teil vorne am Werkstück: von der Planfläche bis zum ersten Spalt (Abstich). */
export function extractPart(stock: StockProfile): MadePart | null {
  let front = stock.count - 1;
  while (front >= 0 && stock.intervalsAt(front).length === 0) front--;
  if (front < 0) return null;
  let back = front;
  while (back > 0 && stock.intervalsAt(back - 1).length > 0) back--;
  let separated = false;
  for (let i = back - 1; i >= 0 && !separated; i--) separated = stock.intervalsAt(i).length > 0;
  const part = stock.section(back, front);
  if (!separated) part.markSawnBack();
  return { stock: part.shifted(-part.zEnd), separated };
}

/** Nach Seite 1 umdrehen: die abgestochene Seite zeigt nach vorne. */
export function turnAround(part: StockProfile): StockProfile {
  const flipped = part.mirrored();
  return flipped.shifted(-flipped.zEnd);
}

/** Musterteil für Seite 2, wenn noch keins selbst gefertigt wurde. */
export function sampleHalfPart(part: PartDefinition | undefined, header: ProgramHeader): StockProfile {
  const sample = part?.setup2StockOutline ? StockProfile.fromOutline(part.setup2StockOutline) : StockProfile.fromHeader(header);
  return sample.shifted(-sample.zEnd);
}

/** Maße, die in dieser Aufspannung geprüft werden. */
export function dimensionsForSetup(part: PartDefinition, setup: 1 | 2): PartDefinition['dimensions'] {
  return setup === 1 && part.setup1Dimensions ? part.setup1Dimensions : part.dimensions;
}
