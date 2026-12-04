/**
 * Werkzeuge (Konzept Abschnitt 8). M2 ergänzt einen einfachen Abstecher, M7 die Bohrwerkzeuge.
 * Grenzwerte (Schnitttiefe, Vorschub) sind Spielwerte.
 */
/**
 * bohrer = Spiralbohrer, anbohrer = NC-Anbohrer, senker = Kegelsenker, drehen-innen = Bohrstange,
 * gewinde-aussen / gewinde-innen = Gewindedrehmeißel mit 60°-Teilprofilplatte
 */
export type ToolKind = 'drehen-aussen' | 'drehen-innen' | 'abstecher' | 'bohrer' | 'anbohrer' | 'senker' | 'gewinde-aussen' | 'gewinde-innen' | 'gewindebohrer';

export function isThreadKind(kind: ToolKind): kind is 'gewinde-aussen' | 'gewinde-innen' {
  return kind === 'gewinde-aussen' || kind === 'gewinde-innen';
}

/** Werkzeuge, die von innen (aus der Bohrung heraus) schneiden */
export function isInnerKind(kind: ToolKind): boolean {
  return kind === 'drehen-innen' || kind === 'gewinde-innen';
}

/** Plattenwinkel 0 steht für eine Rundplatte (Konturdrehen) */
export const ROUND_INSERT = 0;
/** Werkzeuge in der Drehmitte; der Gewindebohrer gehört dazu (axial, nur in Z vermessen), bohrt aber nicht */
export type DrillKind = 'bohrer' | 'anbohrer' | 'senker' | 'gewindebohrer';

/** Werkzeuge für „Bohren mittig“ (ohne Gewindebohrer) */
export const DRILL_KINDS: readonly DrillKind[] = ['anbohrer', 'bohrer', 'senker'];

/** Werkzeug in der Drehmitte: Spiralbohrer, Anbohrer, Senker oder Gewindebohrer */
export function isDrillKind(kind: ToolKind): kind is DrillKind {
  return kind === 'bohrer' || kind === 'anbohrer' || kind === 'senker' || kind === 'gewindebohrer';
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
  /** Gewindebohrer: Steigung in mm */
  pitch?: number;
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
  // Gewindebohrer: Gewindeteil etwa 2 × Ø, 120° am Anschnitt
  if (kind === 'gewindebohrer') return { pointAngle: 120, flute: Math.max(12, Math.round(2 * d)), overhang: Math.max(12, Math.round(2 * d)) + 30, shank: d };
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

/**
 * Gewindedrehmeißel mit 60°-Vollprofilplatte: Die Spitze hat den Normradius der jeweiligen Steigung
 * (0,144 · P außen, 0,108 · P innen); noseRadius ist nur ein Richtwert für Listen.
 */
export function threadTool(inner: boolean, id: string): ToolData {
  return {
    id,
    label: inner ? 'Gewindedrehmeißel innen 60°, Schaft Ø 10, ab Bohrung Ø 12' : 'Gewindedrehmeißel außen 60°, Teilprofil P 0,5–3',
    kind: inner ? 'gewinde-innen' : 'gewinde-aussen',
    cuttingMaterial: 'HM',
    insertAngle: 60,
    noseRadius: 0.1,
    cuttingWidth: 0,
    cuttingEdgePosition: inner ? 2 : 3,
    diameter: inner ? 10 : null,
    // größte sinnvolle Zustellung je Schnitt
    maxDepth: 0.35,
    cuttingEdgeLength: 3.5,
    // beim Gewinde ist der Vorschub die Steigung
    feedRange: [0.5, 3],
  };
}

/** Rundplatte: Konturen mit Freiwinkel nach beiden Seiten, große Radien */
export function roundTool(d: number, id: string): ToolData {
  return {
    id,
    label: `Drehmeißel mit Rundplatte Ø ${String(d).replace('.', ',')}`,
    kind: 'drehen-aussen',
    cuttingMaterial: 'HM',
    insertAngle: ROUND_INSERT,
    noseRadius: d / 2,
    cuttingWidth: 0,
    cuttingEdgePosition: 3,
    diameter: null,
    maxDepth: d / 4,
    cuttingEdgeLength: d / 2,
    feedRange: [0.15, 0.6],
  };
}

/**
 * Nutzbare Ecken einer Platte (Ecke drehen): rhombische 80°- und 55°-Platten mit Spanformer auf beiden
 * Seiten 4, die positive 35°-Schlichtplatte 2, Rundplatten etwa 6 Lagen, Stech- und Gewindeplatten 2.
 * Bohrwerkzeuge haben keine Platte (0).
 */
export function insertCorners(tool: Pick<ToolData, 'kind' | 'insertAngle'>): number {
  if (isDrillKind(tool.kind)) return 0;
  if (tool.kind === 'drehen-aussen') return tool.insertAngle === ROUND_INSERT ? 6 : tool.insertAngle === 35 ? 2 : 4;
  if (tool.kind === 'drehen-innen') return 2;
  return 2;
}

/** Name eines Bohrwerkzeugs für Listen */
export function drillLabel(kind: DrillKind, d: number): string {
  const ds = String(d).replace('.', ',');
  if (kind === 'anbohrer') return `NC-Anbohrer Ø ${ds}, 90°`;
  if (kind === 'senker') return `Kegelsenker Ø ${ds}, 90°`;
  if (kind === 'gewindebohrer') return `Maschinengewindebohrer M${ds}, HSS-E, Sackloch (Anschnitt C)`;
  return `HSS-Spiralbohrer Ø ${ds}, 118°`;
}

/** Vollständiges Bohrwerkzeug: Anbohrer und Senker aus Hartmetall, Spiralbohrer aus HSS ohne Innenkühlung */
export function drillTool(kind: DrillKind, d: number, id: string): ToolData {
  if (kind === 'gewindebohrer') return tapTool(d, id);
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

/** Regelgewinde, für die es Gewindebohrer gibt, mit Kernlochbohrer (≈ D − P) */
export const TAP_SIZES: readonly { d: number; pitch: number; coreDrill: number }[] = [
  { d: 5, pitch: 0.8, coreDrill: 4.2 },
  { d: 6, pitch: 1, coreDrill: 5 },
  { d: 8, pitch: 1.25, coreDrill: 6.8 },
  { d: 10, pitch: 1.5, coreDrill: 8.5 },
  { d: 12, pitch: 1.75, coreDrill: 10.2 },
];

/** Anschnitt der Sackloch-Gewindebohrer (Form C): so viele Gänge sind angeschrägt */
export const TAP_CHAMFER_PITCHES = 2.5;

/** Maschinengewindebohrer aus HSS-E für Regelgewinde 6H; schneidet im Sackloch bis zum Anschnitt */
export function tapTool(d: number, id: string): ToolData {
  const size = TAP_SIZES.find((t) => Math.abs(t.d - d) < 1e-9);
  const pitch = size?.pitch ?? 1;
  const g = drillGeometry('gewindebohrer', d);
  return {
    id,
    label: drillLabel('gewindebohrer', d),
    kind: 'gewindebohrer',
    cuttingMaterial: 'HSS',
    insertAngle: 60,
    noseRadius: 0,
    cuttingWidth: 0,
    cuttingEdgePosition: 0,
    diameter: d,
    maxDepth: g.flute,
    cuttingEdgeLength: g.flute,
    feedRange: [pitch, pitch],
    pitch,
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
