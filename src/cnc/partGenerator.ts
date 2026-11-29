import { createRandom, pick } from '../core/random';
import type { PartDefinition } from '../data/parts';
import { buildPart, type GrooveSpec, type PartSpec, type SectionSpec } from './partBuilder';

/**
 * Teilegenerator (Konzept Abschnitt 6): setzt fertigbare Drehteile aus Absätzen, Fasen und
 * Einstichen zusammen. Gleiche Schwierigkeit und gleicher Startwert ergeben dasselbe Teil,
 * darum reicht die Kennung „gen:Schwierigkeit:Startwert“ zum Speichern.
 */
export const MAX_DIFFICULTY = 5;

const MATERIAL_POOLS: readonly (readonly string[])[] = [
  ['11SMnPb30', 'S235JR'],
  ['11SMnPb30', 'S235JR', 'C45'],
  ['11SMnPb30', 'C45', 'EN-AW-6082', 'EN-AW-2007'],
  ['C45', 'EN-AW-6082', 'CuZn39Pb3', '42CrMo4'],
  ['C45', '42CrMo4', 'CuZn39Pb3', 'X5CrNi18-10'],
];

/** Größter Fertig-Ø und das passende Rohmaterial sind beide im Handel (2 bis 5 mm Zugabe) */
const MAX_DIAMETERS = [14, 18, 22, 23, 27, 28, 30, 34, 38, 42] as const;

const NAMES = {
  glatt: ['Passstift', 'Anschlagbolzen', 'Distanzbolzen', 'Rollenstift'],
  stufe: ['Stufenbolzen', 'Lagerzapfen', 'Druckbolzen', 'Führungszapfen'],
  nut: ['Lagerbolzen', 'Sicherungsbolzen', 'Gelenkbolzen'],
  bund: ['Bundbolzen', 'Achszapfen', 'Kupplungszapfen'],
} as const;

export function generatedPartId(difficulty: number, seed: number): string {
  return `gen:${difficulty}:${seed}`;
}

export function parseGeneratedId(id: string): { difficulty: number; seed: number } | null {
  const m = /^gen:([1-5]):(\d{1,10})$/.exec(id);
  return m ? { difficulty: Number(m[1]), seed: Number(m[2]) } : null;
}

export function generatePart(difficulty: number, seed: number): PartDefinition {
  const level = Math.min(MAX_DIFFICULTY, Math.max(1, Math.round(difficulty)));
  const random = createRandom(seed * 7919 + level * 104729);
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const material = pick(random, MATERIAL_POOLS[level - 1]!);
  const collar = level >= 4 && random() < (level === 4 ? 0.5 : 0.7);
  const withGroove = (level === 3 && random() < 0.5) || level >= 4;
  const big = pick(random, MAX_DIAMETERS.filter((d) => (level < 3 ? d <= 28 : true)));

  // Absätze von vorne nach hinten, Durchmesser wachsen bis zum größten
  const steps = level === 1 ? 1 : level === 2 ? 2 : between(2, 3);
  const sections: SectionSpec[] = [{ diameter: big, length: between(10, 20) }];
  let d = big;
  for (let i = 1; i < steps; i++) {
    d -= 2 * between(1, 3);
    if (d < 8) break;
    sections.unshift({ diameter: d, length: between(8, 18) });
  }
  if (collar) {
    const back = big - 2 * between(1, 3);
    if (back >= 8) sections.push({ diameter: back, length: between(8, 15) });
  }

  // Passung und bessere Oberfläche auf dem dünnsten vorderen Absatz
  const first = sections[0]!;
  if (level >= 3) {
    first.fit = level >= 5 ? 'h9' : 'h11';
    first.ra = 1.6;
  } else if (level === 2 && random() < 0.5) first.ra = 1.6;

  let groove: GrooveSpec | undefined;
  if (withGroove) {
    const width = pick(random, level >= 4 ? [2, 3, 4] : [3, 4]);
    const section = sections.findIndex((s) => s.length >= width + 8);
    const s = sections[section];
    // die Nut sitzt weit genug von Planfläche und Schulter weg
    if (s) groove = { section, offset: between(3, Math.max(3, s.length - width - 4)), width, diameter: s.diameter - 2 * pick(random, [1, 1.5]) };
  }
  const chamferFront = level === 1 ? pick(random, [0.5, 1]) : pick(random, [0.5, 1, 1.5]);
  const chamferBack = level >= 2 && random() < 0.7 ? pick(random, [0.5, 1]) : 0;
  const type = collar && sections.length > 1 && sections.at(-1)!.diameter < big ? 'bund' : groove ? 'nut' : sections.length > 1 ? 'stufe' : 'glatt';

  const spec: PartSpec = {
    id: generatedPartId(level, seed),
    name: pick(random, NAMES[type]),
    drawingNumber: `Z-${level}${String(seed % 10000).padStart(4, '0')}`,
    material,
    difficulty: level,
    sections,
    chamferFront,
    ...(chamferBack ? { chamferBack } : {}),
    ...(groove ? { groove } : {}),
    generalRa: 3.2,
  };
  return buildPart(spec);
}
