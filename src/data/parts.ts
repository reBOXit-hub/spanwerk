import { ORDER_PARTS } from './orderParts';
import { generatePart, parseGeneratedId } from '../cnc/partGenerator';

export interface PartOutlinePoint {
  z: number;
  diameter: number;
}

export interface PartDimension {
  id: string;
  label: string;
  /** groove = Breite eines Einstichs */
  kind: 'diameter' | 'length' | 'chamfer' | 'groove';
  nominal: number;
  lowerDeviation: number;
  upperDeviation: number;
  /** Lage in Z: Durchmesser = Messstelle, Fase = Mitte der Fase */
  z?: number;
  /** Längenmaß: Anfang und Ende in Z (Standard: 0 bis −Nennmaß) */
  zFrom?: number;
  zTo?: number;
  recommendedInstrument: string;
  /** Zwischenmaß: Darin steckt noch Aufmaß für die zweite Seite; fertig wird es dieses Maß. */
  finishedNominal?: number;
}

/** Geforderte Oberfläche */
export interface PartSurface {
  id: string;
  label: string;
  kind: 'mantel' | 'stirn-vorne' | 'stirn-hinten';
  /** größter erlaubter Ra in µm */
  ra: number;
  /** Mantelfläche: Bereich in Z */
  zFrom?: number;
  zTo?: number;
  /** besser als die allgemeine Angabe, steht eigens auf der Zeichnung */
  special?: boolean;
}

export interface PartDefinition {
  id: string;
  name: string;
  drawingNumber: string;
  material: string;
  generalTolerance: string;
  difficulty: number;
  outline: readonly PartOutlinePoint[];
  setup2StockOutline?: readonly PartOutlinePoint[];
  dimensions: readonly PartDimension[];
  /** Zwischenmaße nach der ersten Aufspannung (fehlt, wenn das Teil danach fertig ist) */
  setup1Dimensions?: readonly PartDimension[];
  /** geforderte Oberflächen; fehlen bei reinen Übungsteilen */
  surfaces?: readonly PartSurface[];
  setup1Surfaces?: readonly PartSurface[];
  /** allgemeine Oberflächenangabe Ra in µm */
  generalRa?: number;
  /** Der Butzen vom Abstechen darf stehen bleiben (Übungsteil) */
  nubAllowed?: boolean;
  /** Breite des Einstichs: so schmal muss das Stechwerkzeug sein */
  grooveWidth?: number | null;
  tutorialHint: string;
}

export const TUTORIAL_PARTS: readonly PartDefinition[] = [
  {
    id: 'probestueck',
    name: 'Probestück',
    drawingNumber: 'T1-ÜBUNG',
    material: '11SMnPb30',
    generalTolerance: 'Übungsrohteil',
    difficulty: 1,
    outline: [
      { z: 0, diameter: 25 },
      { z: -40, diameter: 25 },
    ],
    dimensions: [],
    tutorialHint: 'T1 ist eine JOG-Übung am Rohteil. Die Zeichnung ist hier eine Orientierung, kein Fertigmaß.',
  },
  {
    id: 'anschlagbolzen',
    name: 'Anschlagbolzen',
    drawingNumber: 'T2-001',
    nubAllowed: true,
    material: '11SMnPb30',
    generalTolerance: 'ISO 2768-m',
    difficulty: 1,
    outline: [
      { z: 0, diameter: 20 },
      { z: -30, diameter: 20 },
    ],
    dimensions: [
      { id: 'diameter', label: 'Ø 20', kind: 'diameter', nominal: 20, lowerDeviation: -0.2, upperDeviation: 0.2, z: -15, recommendedInstrument: 'Messschieber' },
      { id: 'length', label: '30', kind: 'length', nominal: 30, lowerDeviation: -0.2, upperDeviation: 0.2, zFrom: 0, zTo: -30, recommendedInstrument: 'Messschieber' },
    ],
    tutorialHint: 'X wird als Durchmesser programmiert. Drehe den Zapfen auf Ø 20 und trenne ihn bei Z −30 ab. Der kleine Butzen vom Abstechen darf hier stehen bleiben.',
  },
  {
    id: 'distanzbolzen',
    name: 'Distanzbolzen',
    drawingNumber: 'T3-001',
    material: '11SMnPb30',
    generalTolerance: 'ISO 2768-m',
    difficulty: 1,
    outline: [
      { z: 0, diameter: 18 },
      { z: -1, diameter: 20 },
      { z: -39, diameter: 20 },
      { z: -40, diameter: 18 },
    ],
    setup2StockOutline: [
      { z: 0.5, diameter: 20 },
      { z: -39, diameter: 20 },
      { z: -40, diameter: 18 },
    ],
    dimensions: [
      { id: 'diameter', label: 'Ø 20', kind: 'diameter', nominal: 20, lowerDeviation: -0.2, upperDeviation: 0.2, z: -20, recommendedInstrument: 'Messschieber' },
      { id: 'length', label: '40', kind: 'length', nominal: 40, lowerDeviation: -0.3, upperDeviation: 0.3, zFrom: 0, zTo: -40, recommendedInstrument: 'Messschieber' },
      { id: 'chamfer-front', label: '1 × 45°', kind: 'chamfer', nominal: 1, lowerDeviation: -0.2, upperDeviation: 0.2, z: -0.5, recommendedInstrument: 'Fasenlehre' },
      { id: 'chamfer-back', label: '1 × 45°', kind: 'chamfer', nominal: 1, lowerDeviation: -0.2, upperDeviation: 0.2, z: -39.5, recommendedInstrument: 'Fasenlehre' },
    ],
    setup1Dimensions: [
      { id: 'diameter', label: 'Ø 20', kind: 'diameter', nominal: 20, lowerDeviation: -0.2, upperDeviation: 0.2, z: -20, recommendedInstrument: 'Messschieber' },
      { id: 'length', label: '40,5 (Zwischenmaß)', kind: 'length', nominal: 40.5, lowerDeviation: -0.3, upperDeviation: 0.3, zFrom: 0, zTo: -40.5, finishedNominal: 40, recommendedInstrument: 'Messschieber' },
      { id: 'chamfer-front', label: '1 × 45°', kind: 'chamfer', nominal: 1, lowerDeviation: -0.2, upperDeviation: 0.2, z: -0.5, recommendedInstrument: 'Messschieber' },
    ],
    tutorialHint: 'Die Zeichnung zeigt beide Fasen. Nach dem Abstechen bleiben 0,5 mm Aufmaß, das Teil wird umgespannt und die zweite Seite auf 40 mm geplant.',
  },
];

const generated = new Map<string, PartDefinition>();

/** Teil nach Kennung; erzeugte Teile („gen:…“) entstehen aus ihrer Kennung neu. */
export function findPart(id: string): PartDefinition | undefined {
  const known = TUTORIAL_PARTS.find((part) => part.id === id) ?? ORDER_PARTS.find((part) => part.id === id);
  if (known) return known;
  const gen = parseGeneratedId(id);
  if (!gen) return undefined;
  let part = generated.get(id);
  if (!part) {
    part = generatePart(gen.difficulty, gen.seed);
    generated.set(id, part);
  }
  return part;
}
