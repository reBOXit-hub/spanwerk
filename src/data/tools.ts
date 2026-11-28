/**
 * Werkzeuge (Konzept Abschnitt 8). M2 ergänzt einen einfachen Abstecher.
 * Grenzwerte (Schnitttiefe, Vorschub) sind Spielwerte.
 */
export type ToolKind = 'drehen-aussen' | 'abstecher' | 'bohrer';
export type CuttingMaterial = 'HM' | 'HSS';

export interface ToolData {
  /** Werkzeugname, so wie er im Programm steht (T) */
  id: string;
  /** Beschreibung für die Werkzeugliste */
  label: string;
  kind: ToolKind;
  cuttingMaterial: CuttingMaterial;
  /** Plattenwinkel in Grad (nur Drehmeißel) */
  insertAngle: number | null;
  /** Eckenradius rε in mm (bei Bohrern 0) */
  noseRadius: number;
  /** Schneidenbreite in mm (nur beim Abstechwerkzeug) */
  cuttingWidth: number;
  /** Schneidenlage (3 = Außendrehmeißel, Schneide zeigt nach links unten) */
  cuttingEdgePosition: number;
  /** Bohrerdurchmesser in mm (nur Bohrer) */
  diameter: number | null;
  /** größte sinnvolle Schnitttiefe ap in mm (darüber: Warnung) */
  maxDepth: number;
  /**
   * nutzbare Schneidenlänge in mm (Spielwert). Schneidet das Werkzeug tiefer,
   * fahren Plattenrest und Halter ins Material: Crash.
   */
  cuttingEdgeLength: number;
  /** sinnvoller Vorschubbereich in mm/U */
  feedRange: readonly [number, number];
}

export const TOOLS: readonly ToolData[] = [
  {
    id: 'SCHRUPPER_80',
    label: 'Schrupp-Drehmeißel außen, WSP 80°, rε 0,8',
    kind: 'drehen-aussen',
    cuttingMaterial: 'HM',
    insertAngle: 80,
    noseRadius: 0.8,
    cuttingWidth: 0,
    cuttingEdgePosition: 3,
    diameter: null,
    maxDepth: 4,
    cuttingEdgeLength: 8,
    feedRange: [0.15, 0.5],
  },
  {
    id: 'SCHLICHTER_35',
    label: 'Schlicht-Drehmeißel außen, WSP 35°, rε 0,4',
    kind: 'drehen-aussen',
    cuttingMaterial: 'HM',
    insertAngle: 35,
    noseRadius: 0.4,
    cuttingWidth: 0,
    cuttingEdgePosition: 3,
    diameter: null,
    maxDepth: 1.5,
    cuttingEdgeLength: 6,
    feedRange: [0.05, 0.25],
  },
  {
    id: 'ABSTECHER_3',
    label: 'Abstechwerkzeug 3 mm',
    kind: 'abstecher',
    cuttingMaterial: 'HM',
    insertAngle: null,
    noseRadius: 0,
    cuttingWidth: 3,
    cuttingEdgePosition: 0,
    diameter: null,
    maxDepth: 10,
    cuttingEdgeLength: 3,
    feedRange: [0.05, 0.15],
  },
  ...[6, 8, 10].map(
    (d): ToolData => ({
      id: `BOHRER_${d}`,
      label: `HSS-Spiralbohrer Ø ${d}`,
      kind: 'bohrer',
      cuttingMaterial: 'HSS',
      insertAngle: null,
      noseRadius: 0,
      cuttingWidth: 0,
      cuttingEdgePosition: 0,
      diameter: d,
      maxDepth: d / 2,
      cuttingEdgeLength: d / 2,
      feedRange: [0.05, 0.25],
    }),
  ),
];

/** Werkzeuge nach Name, für schnelles Nachschlagen. */
export type ToolCatalog = ReadonlyMap<string, ToolData>;

export const TOOL_CATALOG: ToolCatalog = new Map(TOOLS.map((t) => [t.id, t]));
