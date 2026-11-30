/**
 * Werkzeuge (Konzept Abschnitt 8). M2 ergänzt einen einfachen Abstecher, M7 die Bohrwerkzeuge.
 * Grenzwerte (Schnitttiefe, Vorschub) sind Spielwerte.
 */
/** bohrer = Spiralbohrer, anbohrer = NC-Anbohrer, senker = Kegelsenker, drehen-innen = Bohrstange */
export type ToolKind = 'drehen-aussen' | 'drehen-innen' | 'abstecher' | 'bohrer' | 'anbohrer' | 'senker';
export type DrillKind = 'bohrer' | 'anbohrer' | 'senker';

export const DRILL_KINDS: readonly DrillKind[] = ['anbohrer', 'bohrer', 'senker'];

/** Bohrwerkzeug in der Drehmitte: Spiralbohrer, Anbohrer oder Senker */
export function isDrillKind(kind: ToolKind): kind is DrillKind {
  return kind === 'bohrer' || kind === 'anbohrer' || kind === 'senker';
}
export type CuttingMaterial = 'HM' | 'HSS';

export interface ToolData {
  /** Werkzeugname, so wie er im Programm steht (T) */
  id: string;
  /** Beschreibung für die Werkzeugliste */
  label: string;
  kind: ToolKind;
  cuttingMaterial: CuttingMaterial;
  /** Plattenwinkel (Drehmeißel) bzw. Spitzenwinkel (Bohrwerkzeuge) in Grad */
  insertAngle: number | null;
  /** Eckenradius rε in mm (bei Bohrern 0) */
  noseRadius: number;
  /** Schneidenbreite in mm (nur beim Abstechwerkzeug) */
  cuttingWidth: number;
  /** Schneidenlage (3 = Außendrehmeißel, Schneide zeigt nach links unten; 2 = Bohrstange, nach links oben) */
  cuttingEdgePosition: number;
  /** Durchmesser in mm (Bohrwerkzeuge; bei der Bohrstange der Schaft-Ø) */
  diameter: number | null;
  /** größte sinnvolle Schnitttiefe ap in mm (darüber: Warnung); Bohrer: Bohrtiefe ohne Entspänen */
  maxDepth: number;
  /**
   * nutzbare Schneidenlänge in mm (Spielwert). Schneidet das Werkzeug tiefer,
   * fahren Plattenrest und Halter ins Material: Crash. Bohrer: Länge der Spannuten,
   * Anbohrer und Senker: Länge der Kegelspitze.
   */
  cuttingEdgeLength: number;
  /** sinnvoller Vorschubbereich in mm/U */
  feedRange: readonly [number, number];
}

/**
 * Feste Maße der Bohrwerkzeuge (Vollhartmetall bzw. HSS, keine Platte). Spiralbohrer kurz nach
 * DIN 338 mit 118° Spitze, NC-Anbohrer und Kegelsenker mit 90°. Ausspannung = was aus der
 * Spannzange schaut; sie liegt fest, weil man Bohrer nicht verstellt.
 */
export interface DrillGeometry {
  /** Spitzenwinkel in Grad */
  pointAngle: number;
  /** Länge der Spannuten bzw. der Kegelspitze in mm */
  flute: number;
  /** Ausspannung aus der Spannzange in mm */
  overhang: number;
  /** Schaft-Ø in mm */
  shank: number;
}

/** Spannutenlänge kurzer Spiralbohrer nach DIN 338 (Ø in mm → Länge in mm) */
const DIN338_FLUTE: readonly (readonly [number, number])[] = [[3, 33], [4, 43], [5, 52], [6, 57], [8, 75], [10, 87], [12, 101], [14, 108], [16, 120], [20, 140], [32, 185]];

function din338Flute(d: number): number {
  const i = DIN338_FLUTE.findIndex(([max]) => d <= max);
  if (i <= 0) return i === 0 ? DIN338_FLUTE[0]![1] : DIN338_FLUTE.at(-1)![1];
  const [d0, l0] = DIN338_FLUTE[i - 1]!;
  const [d1, l1] = DIN338_FLUTE[i]!;
  return Math.round(l0 + ((l1 - l0) * (d - d0)) / (d1 - d0));
}

export function drillGeometry(kind: DrillKind, d: number): DrillGeometry {
  if (kind === 'anbohrer') return { pointAngle: 90, flute: Math.round(d * 1.2), overhang: Math.round(d * 2 + 20), shank: d };
  if (kind === 'senker') {
    const shank = d >= 16 ? 10 : 8;
    return { pointAngle: 90, flute: Math.round((d / 2 / Math.tan(Math.PI / 4)) * 100) / 100, overhang: Math.round(d + 25), shank };
  }
  const flute = din338Flute(d);
  return { pointAngle: 118, flute, overhang: flute + 8, shank: d };
}

/**
 * Bohrstange zum Innendrehen: ein runder Schaft (Ø d), vorne eine 55°-Wendeplatte, die über den Schaft
 * hinaussteht. Sie passt erst ab einer Mindestbohrung in das Loch; ruhig läuft sie bis etwa 3 × d Ausspannung.
 */
export interface BoringBarGeometry {
  /** kleinste Bohrung, in die die Stange passt (Ø in mm) */
  minBore: number;
  /** Abstand der Schneidenspitze von der Schaftachse (mm) */
  tipHeight: number;
  /** ruhige Ausspannung (mm) */
  stableOverhang: number;
}

export function boringBarGeometry(d: number): BoringBarGeometry {
  const minBore = d <= 8 ? d + 2 : Math.ceil(d * 1.3);
  return { minBore, tipHeight: minBore / 2, stableOverhang: 3 * d };
}

/** Bohrstange mit Wendeplatte (Schneidenlage 2: schneidet nach links, Material liegt über der Schneide) */
export function boringBar(d: number, id: string, insertAngle = 55, noseRadius = 0.4): ToolData {
  const g = boringBarGeometry(d);
  return {
    id,
    label: `Bohrstange Ø ${String(d).replace('.', ',')}, WSP ${insertAngle}°, rε ${String(noseRadius).replace('.', ',')}, ab Bohrung Ø ${g.minBore}`,
    kind: 'drehen-innen',
    cuttingMaterial: 'HM',
    insertAngle,
    noseRadius,
    cuttingWidth: 0,
    cuttingEdgePosition: 2,
    diameter: d,
    maxDepth: d <= 8 ? 1 : 1.5,
    cuttingEdgeLength: d <= 8 ? 3.5 : 5,
    feedRange: [0.05, d <= 8 ? 0.15 : 0.2],
  };
}

/** Name eines Bohrwerkzeugs für Listen */
export function drillLabel(kind: DrillKind, d: number): string {
  const ds = String(d).replace('.', ',');
  if (kind === 'anbohrer') return `NC-Anbohrer Ø ${ds}, 90°`;
  if (kind === 'senker') return `Kegelsenker Ø ${ds}, 90°`;
  return `HSS-Spiralbohrer Ø ${ds}, 118°`;
}

/** Vollständiges Bohrwerkzeug: Anbohrer und Senker aus Hartmetall, Spiralbohrer aus HSS ohne Innenkühlung */
export function drillTool(kind: DrillKind, d: number, id: string): ToolData {
  const g = drillGeometry(kind, d);
  return {
    id,
    label: drillLabel(kind, d),
    kind,
    cuttingMaterial: kind === 'bohrer' ? 'HSS' : 'HM',
    insertAngle: g.pointAngle,
    noseRadius: 0,
    cuttingWidth: 0,
    cuttingEdgePosition: 0,
    diameter: d,
    // ohne Innenkühlung kommen die Späne nur bis etwa 3 × Ø von allein heraus
    maxDepth: kind === 'bohrer' ? 3 * d : g.flute,
    cuttingEdgeLength: g.flute,
    feedRange: kind === 'bohrer' ? [Math.round(d * 0.01 * 100) / 100, Math.round((0.05 + d * 0.015) * 100) / 100] : [0.03, 0.15],
  };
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
  ...[6, 8, 10].map((d) => drillTool('bohrer', d, `BOHRER_${d}`)),
];

/** Werkzeuge nach Name, für schnelles Nachschlagen. */
export type ToolCatalog = ReadonlyMap<string, ToolData>;

export const TOOL_CATALOG: ToolCatalog = new Map(TOOLS.map((t) => [t.id, t]));
