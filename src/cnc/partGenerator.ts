import { createRandom, pick } from '../core/random';
import type { PartDefinition } from '../data/parts';
import { buildPart, collarIndex, type GrooveSpec, type PartSpec, type SectionSpec } from './partBuilder';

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
  const withGroove = (level === 3 && random() < 0.5) || level >= 4;
  const big = pick(random, MAX_DIAMETERS.filter((d) => (level < 3 ? d <= 28 : true)));

  // Absätze auf beiden Seiten des größten Durchmessers; schwierige Teile haben hinten eigene
  const backChance = [0, 0, 0.4, 0.7, 0.85, 1][level]!;
  const frontSteps = level === 1 ? 0 : level <= 3 ? 1 + (random() < 0.4 ? 1 : 0) : between(1, 2);
  const backSteps = random() < backChance ? (level >= 5 && random() < 0.5 ? 2 : 1) : 0;
  const sections: SectionSpec[] = [{ diameter: big, length: between(10, 18) }];
  const stepDown = (list: 'front' | 'back', count: number) => {
    let d: number = big;
    for (let i = 0; i < count; i++) {
      d -= 2 * between(1, 3);
      if (d < 8) return;
      const section: SectionSpec = { diameter: d, length: between(8, 16) };
      if (list === 'front') sections.unshift(section);
      else sections.push(section);
    }
  };
  stepDown('front', frontSteps);
  stepDown('back', backSteps);
  const collar = collarIndex(sections);

  // Passung und bessere Oberfläche auf den Lagerstellen
  const first = sections[0]!;
  const lastSection = sections.at(-1)!;
  if (level >= 3) {
    first.fit = level >= 5 ? 'h9' : 'h11';
    first.ra = 1.6;
    if (collar < sections.length - 1) {
      lastSection.fit = 'h11';
      if (level >= 4) lastSection.ra = 1.6;
    }
  } else if (level === 2 && random() < 0.5) first.ra = 1.6;

  let groove: GrooveSpec | undefined;
  if (withGroove) {
    const width = pick(random, level >= 4 ? [2, 3, 4] : [3, 4]);
    // mal vorne, mal hinten
    const order = sections.map((_, i) => i);
    if (random() < 0.5) order.reverse();
    const section = order.find((i) => sections[i]!.length >= width + 8);
    const s = section === undefined ? undefined : sections[section];
    // die Nut sitzt weit genug von Planfläche und Schulter weg
    if (s && section !== undefined) groove = { section, offset: between(4, Math.max(4, s.length - width - 4)), width, diameter: s.diameter - 2 * pick(random, [1, 1.5]) };
  }
  const chamfers = level === 1 ? [0.5, 1] : [0.5, 1, 1.5];
  const chamferFront = pick(random, chamfers);
  const chamferBack = random() < 0.6 ? chamferFront : pick(random, chamfers);
  const type = collar < sections.length - 1 ? 'bund' : groove ? 'nut' : sections.length > 1 ? 'stufe' : 'glatt';

  const spec: PartSpec = {
    id: generatedPartId(level, seed),
    name: pick(random, NAMES[type]),
    drawingNumber: `Z-${level}${String(seed % 10000).padStart(4, '0')}`,
    material,
    difficulty: level,
    sections,
    chamferFront,
    chamferBack,
    ...(groove ? { groove } : {}),
    generalRa: 3.2,
  };
  return buildPart(spec);
}
