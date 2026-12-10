import { ORDER_PARTS } from './orderParts';
import { buildPart } from '../cnc/partBuilder';
import { generatePart, parseGeneratedId } from '../cnc/partGenerator';

export interface PartOutlinePoint {
  z: number;
  diameter: number;
}

export interface PartDimension {
  id: string;
  label: string;
  /**
   * groove = Breite eines Einstichs, bore = Bohrungs-Ø, depth = Tiefe einer Bohrung bis zum Ende des
   * vollen Ø, thread = Gewinde (mit der Lehre geprüft, Ist = Flanken-Ø)
   */
  kind: 'diameter' | 'length' | 'chamfer' | 'groove' | 'bore' | 'depth' | 'thread';
  /** Fase an der Bohrung (innen) statt außen */
  inner?: boolean;
  /** Kegel: Der Ø gilt an dieser Kante; gemessen wird knapp daneben und auf die Kante hochgerechnet */
  edgeZ?: number;
  /** Gewinde: Steigung P in mm */
  pitch?: number;
  /** Gewinde: Nenn-Ø (für die Zeichnung; nominal ist der Flanken-Ø) */
  nominalDiameter?: number;
  nominal: number;
  lowerDeviation: number;
  upperDeviation: number;
  /** Lage in Z: Durchmesser = Messstelle, Fase = Mitte der Fase */
  z?: number;
  /** Längenmaß: Anfang und Ende in Z (Standard: 0 bis −Nennmaß) */
  zFrom?: number;
  zTo?: number;
  recommendedInstrument: string;
  /** Nut mit schrägen Flanken: die Breite gilt oben am Außen-Ø, nicht auf halber Tiefe */
  atTop?: boolean;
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
  /** Innenkontur (Bohrung) von der Planfläche nach hinten; fehlt bei Vollmaterial */
  bore?: readonly PartOutlinePoint[];
  /** Innenkontur in der 2. Spannung (umgedreht, wie setup2StockOutline) */
  setup2Bore?: readonly PartOutlinePoint[];
  /** Merkmale, die Werkzeug und Zyklus verlangen (für Shop, Tipps und Preis) */
  features?: readonly PartFeature[];
  /** Hinweise auf der Zeichnung mit Hinweislinie, z. B. „R2“ oder „Freistich DIN 76-A“ */
  notes?: readonly PartNote[];
  /** Stellen, an denen die Form genauer stimmen muss als die allgemeine Formprüfung (Radien, Freistiche) */
  formPoints?: readonly FormPoint[];
  /** Einzelheiten: vergrößerte Ausschnitte kleiner Formelemente */
  details?: readonly PartDetail[];
  /** Linien des Gewindekerns (schmale Volllinie), je Gewinde von z bis z bei Kern-Ø */
  threadLines?: readonly { zFrom: number; zTo: number; diameter: number; inner?: boolean }[];
  tutorialHint: string;
}

/** Was das Teil an Bearbeitung verlangt */
export type PartFeature = 'bohrung' | 'innendrehen' | 'kontur' | 'gewinde' | 'gewinde-innen' | 'freistich' | 'gewindebohren' | 'innenkontur' | 'dick' | 'konturnut';

/** Prüfpunkt der Form: Bei z muss der Außen-Ø (bzw. Bohrungs-Ø) auf ± tolerance stimmen */
export interface FormPoint {
  z: number;
  diameter: number;
  tolerance: number;
  /** wie der Fehler heißt, z. B. „Radius R2“ oder „Freistich DIN 509-E“ */
  label: string;
  /** in welcher Spannung das Merkmal entsteht */
  setup: 1 | 2;
}

/**
 * Einzelheit: ein kleines Formelement (Nut mit Schrägflanken, Freistich, Hohlkehle, Innenkegel), das die
 * Zeichnung vergrößert neben das Teil stellt. Die Marken sind Maße, die nur in der Einzelheit stehen.
 */
export interface PartDetail {
  id: string;
  /** Mitte des Ausschnitts am Teil (z, Ø) und sein Radius in mm */
  z: number;
  diameter: number;
  radius: number;
  /** Element in der Bohrung (Halbschnitt oben) */
  inner?: boolean;
  /** immer zeigen (Kegel); sonst nur, wenn das Element im Hauptbild klein ist */
  always?: boolean;
  marks: readonly DetailMark[];
}

/**
 * width: waagerechtes Maß von zFrom bis zTo, Maßlinie beim Ø at, Hilfslinien von den Ø dFrom/dTo der Kontur.
 * depth: senkrechtes Maß bei z von Ø from bis Ø to (Tiefe als Radiusmaß).
 * angle: Winkel am Scheitel (z, Ø) zwischen der Bezugsrichtung (radial zur Achse oder axial) und der Linie zu (toZ, toDiameter).
 * note: Hinweislinie auf (z, Ø), nach oben oder (below) nach unten, nach rechts oder (side −1) nach links.
 */
export type DetailMark =
  | { kind: 'width'; zFrom: number; zTo: number; dFrom: number; dTo: number; at: number; text: string }
  | { kind: 'depth'; z: number; from: number; to: number; text: string }
  | { kind: 'angle'; z: number; diameter: number; toZ: number; toDiameter: number; ref: 'radial' | 'axial'; text: string }
  | { kind: 'note'; z: number; diameter: number; text: string; below?: boolean; side?: 1 | -1 };

/** Hinweis mit Hinweislinie auf einen Punkt der Kontur */
export interface PartNote {
  id: string;
  text: string;
  z: number;
  diameter: number;
  /** zeigt auf die Bohrung (Schnitt oben) */
  inner?: boolean;
}

export const TUTORIAL_PARTS: readonly PartDefinition[] = [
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
      { z: 0.2, diameter: 20 },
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
      { id: 'length', label: '40,2 (Zwischenmaß)', kind: 'length', nominal: 40.2, lowerDeviation: -0.5, upperDeviation: 2.5, zFrom: 0, zTo: -40.2, finishedNominal: 40, recommendedInstrument: 'Messschieber' },
      { id: 'chamfer-front', label: '1 × 45°', kind: 'chamfer', nominal: 1, lowerDeviation: -0.2, upperDeviation: 0.2, z: -0.5, recommendedInstrument: 'Messschieber' },
    ],
    tutorialHint: 'Die Zeichnung zeigt beide Fasen. Nach dem Abstechen bleiben 0,2 mm Aufmaß, das Teil wird umgespannt und die zweite Seite auf 40 mm geplant.',
  },
  // Lektion 9 (früher T4): Buchse mit Durchgangsbohrung und innen gedrehtem Absatz, eine Spannung
  {
    ...buildPart({
      id: 'buchse',
      name: 'Buchse',
      drawingNumber: 'T4-001',
      material: '11SMnPb30',
      difficulty: 2,
      sections: [{ diameter: 22, length: 20 }],
      chamferFront: 1,
      chamferBack: 0,
      bore: { steps: [{ diameter: 14, depth: 6 }, { diameter: 10, depth: 20 }], through: true, chamfer: 0.5, backChamfer: 0 },
      hint: 'Erst außen fertig drehen, dann mit Ø 10 durchbohren, den Absatz Ø 14 mit der Bohrstange innen drehen und anfasen, zuletzt abstechen. Durch die Bohrung bleibt kein Butzen.',
    }),
    nubAllowed: true,
  },
  // Lektion bei Bedarf „Gewinde drehen“: M12 mit Gewindefreistich DIN 76 an der Schulter
  {
    ...buildPart({
      id: 'gewindebolzen',
      name: 'Gewindebolzen M12',
      drawingNumber: 'T6-001',
      material: '11SMnPb30',
      difficulty: 2,
      sections: [{ diameter: 12, length: 18, thread: { pitch: 1.75 }, undercut: 'DIN76' }, { diameter: 20, length: 10 }],
      chamferFront: 1,
      chamferBack: 0,
      hint: 'Außen unter Nenn-Ø vordrehen, dann Freistich DIN 76 und Gewinde, zuletzt abstechen. Geprüft wird mit dem Gewindelehrring.',
    }),
    nubAllowed: true,
  },
  // Lektion 10 (früher T5): Kegel, Radius und Absatz als eine Kontur
  {
    ...buildPart({
      id: 'kegelzapfen',
      name: 'Kegelzapfen',
      drawingNumber: 'T5-001',
      material: '11SMnPb30',
      difficulty: 2,
      sections: [{ diameter: 12, length: 10, toDiameter: 16 }, { diameter: 16, length: 8, radius: 2 }, { diameter: 22, length: 10 }],
      chamferFront: 0,
      chamferBack: 0,
      hint: 'Kegel, Radius und Absatz sind eine Kontur: einmal schruppen mit Aufmaß, einmal schlichten.',
    }),
    nubAllowed: true,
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
    part = generatePart(gen.difficulty, gen.seed, gen.flags);
    generated.set(id, part);
  }
  return part;
}
