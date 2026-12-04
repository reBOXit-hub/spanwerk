/**
 * Normwerte für Gewinde und Freistiche (Konzept Abschnitt 10.3). Zahlen nach ISO 68-1, ISO 965-1,
 * DIN 76-1 und DIN 509, auf die im Spiel gebrauchten Größen beschränkt.
 */

/** Regelgewinde: Nenn-Ø → Steigung P (ISO 261) */
export const COARSE_PITCH: Readonly<Record<number, number>> = { 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 20: 2.5, 24: 3 };

/** Profil des metrischen ISO-Gewindes (60°): alle Maße aus der Steigung */
export const ISO_THREAD = {
  /** Flankenwinkel in Grad */
  angle: 60,
  /** Gewindetiefe Bolzen h3 = 0,61343 · P */
  depthExternal: 0.61343,
  /** Gewindetiefe Mutter H1 = 0,54127 · P */
  depthInternal: 0.54127,
  /** Flanken-Ø d2 = d − 0,64952 · P */
  flank: 0.64952,
  /** Kern-Ø Bolzen d3 = d − 1,22687 · P */
  coreExternal: 1.22687,
  /** Kern-Ø Mutter D1 = D − 1,08253 · P */
  coreInternal: 1.08253,
  /** Radius am Grund: Bolzen R = H / 6 = 0,14434 · P; Mutter (am Außen-Ø) H / 8 = 0,10825 · P */
  rootExternal: 0.14434,
  rootInternal: 0.10825,
} as const;

/** Je Steigung: oberes Abmaß es für Lage g, Toleranz Außen-Ø Td (6) und Kern-Ø Mutter TD1 (6), alles in mm */
const PITCH_TOLERANCES: readonly (readonly [p: number, es: number, td: number, td1: number])[] = [
  [0.8, -0.024, 0.15, 0.2],
  [1, -0.026, 0.18, 0.236],
  [1.25, -0.028, 0.212, 0.265],
  [1.5, -0.032, 0.236, 0.3],
  [1.75, -0.034, 0.265, 0.335],
  [2, -0.038, 0.28, 0.375],
  [2.5, -0.042, 0.335, 0.45],
  [3, -0.048, 0.375, 0.5],
];

/** Toleranz Flanken-Ø Td2 (6) für Bolzen nach Ø-Bereich und Steigung; Mutter TD2 (6) = etwa 1,32 · Td2 */
const FLANK_TOLERANCES: readonly (readonly [maxD: number, values: Readonly<Record<string, number>>])[] = [
  [5.6, { 0.8: 0.095, 1: 0.106 }],
  [11.2, { 0.8: 0.1, 1: 0.112, 1.25: 0.118, 1.5: 0.132, 1.75: 0.14 }],
  [22.4, { 1: 0.118, 1.25: 0.132, 1.5: 0.14, 1.75: 0.15, 2: 0.16, 2.5: 0.17 }],
  [45, { 1: 0.125, 1.5: 0.15, 2: 0.17, 3: 0.2 }],
];

function pitchRow(pitch: number): readonly [number, number, number, number] {
  return PITCH_TOLERANCES.find(([p]) => p >= pitch - 1e-9) ?? PITCH_TOLERANCES.at(-1)!;
}

function flankTolerance(d: number, pitch: number): number {
  const row = FLANK_TOLERANCES.find(([max]) => d <= max) ?? FLANK_TOLERANCES.at(-1)!;
  const exact = row[1][String(pitch)];
  if (exact !== undefined) return exact;
  // Zwischenwerte: nächste kleinere Steigung der Zeile
  const keys = Object.keys(row[1]).map(Number).sort((a, b) => a - b);
  const near = keys.filter((k) => k <= pitch).at(-1) ?? keys[0]!;
  return row[1][String(near)]!;
}

export interface ThreadLimits {
  /** Flanken-Ø Nennmaß und Grenzen (Lehre: Gut-Seite prüft das Größtmaß beim Bolzen) */
  flank: number;
  flankMin: number;
  flankMax: number;
  /** Außen-Ø (Bolzen) bzw. Kern-Ø (Mutter) mit Grenzen: so wird vor dem Gewinde gedreht */
  major: number;
  majorMin: number;
  majorMax: number;
  /** Gewindetiefe für den Zyklus */
  depth: number;
  /** Kern-Ø des Bolzens bzw. der Mutter */
  core: number;
}

/** Grenzmaße eines metrischen Gewindes: Bolzen 6g, Mutter 6H */
export function threadLimits(d: number, pitch: number, inner = false): ThreadLimits {
  const [, es, td, td1] = pitchRow(pitch);
  const td2 = flankTolerance(d, pitch);
  const flank = round(d - ISO_THREAD.flank * pitch);
  if (inner) {
    const core = round(d - ISO_THREAD.coreInternal * pitch);
    const tD2 = round(td2 * 1.32);
    return { flank, flankMin: flank, flankMax: round(flank + tD2), major: core, majorMin: core, majorMax: round(core + td1), depth: round(ISO_THREAD.depthInternal * pitch), core };
  }
  return {
    flank,
    flankMin: round(flank + es - td2),
    flankMax: round(flank + es),
    major: d,
    majorMin: round(d + es - td),
    majorMax: round(d + es),
    depth: round(ISO_THREAD.depthExternal * pitch),
    core: round(d - ISO_THREAD.coreExternal * pitch),
  };
}

/**
 * Spitzenradius der Vollprofilplatte: Grundradius nach Norm plus so viel, dass die Tabellentiefe den
 * Flanken-Ø in die Mitte der Toleranz legt (Bolzen 6g, Mutter 6H), so wie es die Plattenhersteller auslegen.
 */
export function threadInsertRadius(pitch: number, inner: boolean): number {
  const [, es] = pitchRow(pitch);
  const td2 = flankTolerance(16, pitch);
  return inner ? ISO_THREAD.rootInternal * pitch + (td2 * 1.32) / 4 : ISO_THREAD.rootExternal * pitch + (-es + td2 / 2) / 2;
}

/** Bezeichnung wie auf der Zeichnung: Regelgewinde „M10“, Feingewinde „M10×1“ */
export function threadName(d: number, pitch: number): string {
  const ds = String(d).replace('.', ',');
  return COARSE_PITCH[d] === pitch ? `M${ds}` : `M${ds}×${String(pitch).replace('.', ',')}`;
}

/** Gewindefreistich DIN 76-1 Form A (Regelfall) für Außengewinde: g1 min, g2 max, Radius r, dg = d − Δ */
export interface Din76 {
  g1: number;
  g2: number;
  r: number;
  /** dg = d − delta */
  delta: number;
}

const DIN76_TABLE: readonly (readonly [p: number, g1: number, g2: number, r: number, delta: number])[] = [
  [0.8, 1.7, 2.8, 0.4, 1.3],
  [1, 2.1, 3.5, 0.6, 1.6],
  [1.25, 2.7, 4.4, 0.6, 2],
  [1.5, 3.2, 5.2, 0.8, 2.3],
  [1.75, 3.9, 6.1, 1, 2.6],
  [2, 4.5, 7, 1, 3],
  [2.5, 5.6, 8.7, 1.2, 3.6],
];

export function din76(pitch: number): Din76 {
  const row = DIN76_TABLE.find(([p]) => p >= pitch - 1e-9) ?? DIN76_TABLE.at(-1)!;
  return { g1: row[1], g2: row[2], r: row[3], delta: row[4] };
}

/** Der Übergang vom Grund zum Gewinde steigt unter 30° zur Achse an */
export const DIN76_FLANK_ANGLE = 30;

/** Freistich DIN 509: Radius R, Einstichtiefe t1 (Ø-Seite), Länge f, Tiefe t2 in die Planschulter (nur Form F) */
export interface Din509 {
  r: number;
  t1: number;
  f: number;
  t2: number;
}

/** Reihe 1 für übliche Beanspruchung: bis Ø 18 R0,6 × 0,2, darüber R1 × 0,2 */
export function din509(diameter: number): Din509 {
  return diameter <= 18 ? { r: 0.6, t1: 0.2, f: 2, t2: 0.1 } : { r: 1, t1: 0.2, f: 2.5, t2: 0.1 };
}

/** Auslauf des Freistichs zur Fläche hin: 15° (Form E und F), in die Planschulter 8° (Form F) */
export const DIN509_ANGLES = { cylinder: 15, face: 8 } as const;

export type UndercutForm = 'E' | 'F' | 'DIN76';

/** Text auf der Zeichnung */
export function undercutName(form: UndercutForm, diameter: number, pitch = 0): string {
  if (form === 'DIN76') return `Freistich DIN 76-A (P ${String(pitch).replace('.', ',')})`;
  const n = din509(diameter);
  return `Freistich DIN 509-${form} R${String(n.r).replace('.', ',')}×${String(n.t1).replace('.', ',')}`;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
