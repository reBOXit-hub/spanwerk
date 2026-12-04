import { createRandom, pick } from '../core/random';
import type { PartDefinition } from '../data/parts';
import { COARSE_PITCH } from '../data/norms';
import { TAP_SIZES } from '../data/tools';
import { buildPart, collarIndex, type BoreSpec, type GrooveSpec, type PartSpec, type SectionSpec } from './partBuilder';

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
  gewinde: ['Gewindebolzen', 'Spannbolzen', 'Stellschraube'],
  buchse: ['Distanzbuchse', 'Führungsbuchse', 'Lagerbuchse'],
  kontur: ['Kegelzapfen', 'Achse mit Hohlkehle', 'Zentrierbolzen'],
} as const;

/**
 * Merkmale erzeugter Teile (ab Kapitel 1): b = Bohrung, g = Gewinde mit Freistich, k = Kontur (Kegel oder
 * Radius). Ohne Merkmale bleibt die Kennung wie früher, damit gespeicherte Aufträge gleich bleiben.
 */
export type GeneratorFlags = string;

export function generatedPartId(difficulty: number, seed: number, flags: GeneratorFlags = ''): string {
  return flags ? `gen:${difficulty}:${seed}:${flags}` : `gen:${difficulty}:${seed}`;
}

export function parseGeneratedId(id: string): { difficulty: number; seed: number; flags: GeneratorFlags } | null {
  const m = /^gen:([1-5]):(\d{1,10})(?::([bgkt]{1,4}))?$/.exec(id);
  return m ? { difficulty: Number(m[1]), seed: Number(m[2]), flags: m[3] ?? '' } : null;
}

export function generatePart(difficulty: number, seed: number, flags: GeneratorFlags = ''): PartDefinition {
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
  let type: keyof typeof NAMES = collar < sections.length - 1 ? 'bund' : groove ? 'nut' : sections.length > 1 ? 'stufe' : 'glatt';

  // Merkmale aus eigenem Zufall, damit das Grundteil gleich bleibt
  const extra = createRandom(seed * 104723 + level * 7907 + 17);
  const within = (min: number, max: number) => min + Math.floor(extra() * (max - min + 1));
  let front = chamferFront;
  let bore: BoreSpec | undefined;
  if (flags.includes('g')) {
    // Gewinde vorne, mit Gewindefreistich an der Schulter
    const sizes = [8, 10, 12, 16].filter((d) => d <= big - 6);
    if (sizes.length > 0) {
      const d = pick(extra, sizes);
      const pitch = COARSE_PITCH[d]!;
      const threaded: SectionSpec = { diameter: d, length: Math.max(within(14, 20), Math.ceil(3 * pitch + 6)), thread: { pitch }, undercut: 'DIN76' };
      if (collarIndex(sections) === 0) {
        sections.unshift(threaded);
        if (groove) groove = { ...groove, section: groove.section + 1 };
      } else {
        sections[0] = threaded;
        if (groove?.section === 0) groove = undefined;
      }
      front = pitch >= 1.5 ? 1.5 : 1;
      type = 'gewinde';
    }
  }
  if (flags.includes('k')) {
    // Kontur: Radius in der ersten Schulter oder ein Kegel vorne
    const c = collarIndex(sections);
    const i = sections.findIndex((x, k) => k < c && !x.thread);
    const sec = i >= 0 ? sections[i] : undefined;
    const next = i >= 0 ? sections[i + 1] : undefined;
    if (sec && next) {
      const height = (next.diameter - sec.diameter) / 2;
      if (extra() < 0.5 && height >= 2) {
        sec.radius = height >= 3 ? 2 : 1;
      } else if (next.diameter - sec.diameter >= 4) {
        sec.toDiameter = sec.diameter + 2 * within(1, Math.max(1, Math.floor((next.diameter - sec.diameter - 2) / 2)));
        delete sec.fit;
        delete sec.ra;
        if (groove?.section === i) groove = undefined;
      }
      type = 'kontur';
    }
  }
  if (flags.includes('t')) {
    // Gewindebohrung vorn: mindestens 5 mm Wand um das Gewinde
    const thinnest = Math.min(...sections.map((x) => Math.min(x.diameter, x.toDiameter ?? x.diameter)), groove ? groove.diameter : Number.POSITIVE_INFINITY);
    const total = sections.reduce((sum, x) => sum + x.length, 0);
    const sizes = TAP_SIZES.filter((t) => t.d <= thinnest - 10 && 1.5 * t.d + 3 * t.pitch + 6 <= total);
    if (sizes.length > 0 && !sections.some((x) => x.thread) && !bore) {
      const t = pick(extra, sizes);
      const depth = Math.round(1.5 * t.d);
      bore = { steps: [{ diameter: t.coreDrill, depth: Math.ceil(depth + 3 * t.pitch + 1) }], chamfer: 0.5, thread: { diameter: t.d, pitch: t.pitch, depth } };
      type = 'buchse';
    }
  }
  if (flags.includes('b') && !bore) {
    // Bohrung in der Achse: mindestens 4 mm Wand, auch unter einem Einstich
    const thinnest = Math.min(...sections.map((x) => Math.min(x.diameter, x.toDiameter ?? x.diameter)), groove ? groove.diameter : Number.POSITIVE_INFINITY);
    const drills = [5, 6, 8, 10, 12].filter((d) => d <= thinnest - 8);
    if (drills.length > 0 && !sections.some((x) => x.thread)) {
      const d = pick(extra, drills);
      const total = sections.reduce((sum, x) => sum + x.length, 0);
      const through = extra() < 0.6;
      bore = { steps: [{ diameter: d, depth: through ? total : Math.min(total - 5, within(8, Math.max(8, 3 * d))) }], through, chamfer: 0.5 };
      type = 'buchse';
    }
  }

  const spec: PartSpec = {
    id: generatedPartId(level, seed, flags),
    name: pick(random, NAMES[type]),
    drawingNumber: `Z-${level}${String(seed % 10000).padStart(4, '0')}`,
    material,
    difficulty: level,
    sections,
    chamferFront: front,
    chamferBack,
    ...(groove ? { groove } : {}),
    ...(bore ? { bore } : {}),
    generalRa: 3.2,
  };
  return buildPart(spec);
}
