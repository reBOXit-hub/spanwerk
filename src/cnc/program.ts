import { formatDecimal } from '../core/decimal';
import { BAUER_DL180, JAW_DEPTH, type MachineData } from '../data/machines';
import { edgeCorners } from './edges';
import { boringBarGeometry, isDrillKind, TOOL_CATALOG, type ToolCatalog, type ToolData } from '../data/tools';
import { COARSE_PITCH, din509, din76, ISO_THREAD, type UndercutForm } from '../data/norms';
import { checkContour, resolveContour, type ContourElement } from './contour';
import { drillTipLength } from './toolShape';

/**
 * Programm-Modell der Steuerung DIALOG-T (Konzept Abschnitt 10.2).
 *
 * Koordinaten wie an der echten Drehmaschine:
 * - X ist immer ein DURCHMESSER (Durchmesserprogrammierung).
 * - Z ist die Drehachse; Z0 liegt an der Planseite des fertigen Teils,
 *   das Werkstück liegt bei negativen Z-Werten Richtung Futter.
 */

export type WorkOffset = 'G54' | 'G55' | 'G56' | 'G57';
export type BlankForm = 'zylinder' | 'rohr';

/** Programmkopf: immer der erste Schritt eines Programms. */
export interface ProgramHeader {
  unit: 'mm';
  workOffset: WorkOffset;
  /** Rohteilform */
  blank: BlankForm;
  /** Außendurchmesser des Rohteils (Ø) */
  XA: number;
  /** Innendurchmesser des Rohteils (Ø), nur bei Rohr, sonst 0 */
  XI: number;
  /** Rohteilbeginn: Aufmaß an der Planseite, z. B. 1 (Rohteil steht 1 mm über Z0) */
  ZA: number;
  /** Rohteilende (absolut), z. B. −40 */
  ZI: number;
  /** Bearbeitungsgrenze vor dem Futter (absolut), z. B. −35 */
  ZB: number;
  /** Rückzug: in M1 nur „einfach“ */
  retract: 'einfach';
  /** Rückzugsebene X (Ø) */
  XRA: number;
  /** Rückzugsebene Z */
  ZRA: number;
  /** Werkzeugwechselpunkt X (Ø) */
  XT: number;
  /** Werkzeugwechselpunkt Z */
  ZT: number;
  /** Sicherheitsabstand in mm */
  SC: number;
  /** Drehzahlgrenze in 1/min für konstante Schnittgeschwindigkeit */
  S1: number;
}

export type Machining = 'schruppen' | 'schlichten';
/** außen am Werkstück oder innen in einer Bohrung */
export type TurningPosition = 'aussen' | 'innen';
export type CutDirection = 'laengs' | 'plan';
export type SpeedMode = 'V' | 'S';
export type EdgeMode = 'none' | 'chamfer' | 'radius';

export interface EdgeTreatment {
  mode: EdgeMode;
  value: number;
}

type ThreeEdges = [EdgeTreatment, EdgeTreatment, EdgeTreatment];
type FourEdges = [EdgeTreatment, EdgeTreatment, EdgeTreatment, EdgeTreatment];

/**
 * Abspanzyklus für Planen oder Längsdrehen. Einfache Fasen/Radien gehören
 * zu diesem Zyklus; schräge Konturen sind dem späteren Konturdrehen vorbehalten.
 */
export interface AbspanenStep {
  kind: 'abspanen';
  /** Werkzeugname (T) */
  tool: string;
  /** Schneidennummer (D neben T) */
  edge: number;
  /** Vorschub in mm/U */
  F: number;
  /** V = konstante Schnittgeschwindigkeit (m/min), S = feste Drehzahl (1/min) */
  speedMode: SpeedMode;
  speed: number;
  machining: Machining;
  direction: CutDirection;
  /** Lage: außen (Drehmeißel) oder innen (Bohrstange); fehlt bei älteren Programmen = außen */
  position?: TurningPosition;
  /** außen: Ø am Rohteil, innen: Ø der vorhandenen Bohrung */
  X0: number;
  Z0: number;
  X1: number;
  Z1: number;
  /** Zustellung je Schnitt (D), Radiusmaß, nur beim Schruppen */
  infeed: number;
  /** Schlichtaufmaß in X, Radiusmaß, nur beim Schruppen */
  UX: number;
  /** Schlichtaufmaß in Z, nur beim Schruppen */
  UZ: number;
  edges: ThreeEdges;
}

export function isInner(step: ProgramStep): boolean {
  return step.kind === 'abspanen' && step.position === 'innen';
}

/** Abstechen oder Einstechen mit dem Abstechwerkzeug. X wird als Durchmesser programmiert. */
export interface StechenStep {
  kind: 'stechen';
  operation: 'abstechen' | 'einstechen';
  tool: string;
  edge: number;
  F: number;
  speedMode: SpeedMode;
  speed: number;
  /** Außendurchmesser, an dem das Werkzeug ansetzt */
  X1: number;
  /** Zieldurchmesser; beim vollständigen Abstechen 0 */
  X2: number;
  /** Lage der vorderen Kante (Abstechen) bzw. der vorderen Einstichkante */
  Z0: number;
  /** Einstichbreite; beim Abstechen unbenutzt */
  B: number;
  /** Abstechen: ab diesem Ø läuft die Spindel nur noch mit SR (0 = keine Reduzierung); beim Einstechen unbenutzt */
  XR: number;
  /** Abstechen: reduzierte Drehzahl in 1/min unterhalb von XR, damit das Teil zum Schluss nicht wegfliegt */
  SR: number;
  /** Vier Einstichkanten; beim Abstechen werden nur die ersten zwei verwendet. */
  edges: FourEdges;
  /** Einstechen: ▽ schruppen (mit Aufmaß) oder ▽▽▽ schlichten; fehlt bei älteren Programmen = schruppen ohne Aufmaß */
  machining?: Machining;
  /** Einstechen schruppen: Tiefe je Stich (Radius), 0 = in einem Zug */
  infeed?: number;
  /** Einstechen schruppen: Aufmaß am Grund (Radius) und an den Wänden */
  UX?: number;
  UZ?: number;
}

/** Bearbeitung eines Einstichs mit den Werten älterer Programme (schruppen ohne Aufmaß, in einem Zug) */
export function grooveMachining(s: StechenStep): { machining: Machining; infeed: number; UX: number; UZ: number } {
  const machining = s.machining === 'schlichten' ? 'schlichten' : 'schruppen';
  const rough = machining === 'schruppen';
  return { machining, infeed: rough ? (s.infeed ?? 0) : 0, UX: rough ? (s.UX ?? 0) : 0, UZ: rough ? (s.UZ ?? 0) : 0 };
}

/** Tiefe bezogen auf die Spitze oder auf den Schaft (voller Durchmesser) */
export type DrillDepthRef = 'spitze' | 'schaft';
/** Anbohrer und Senker: Tiefe eingeben oder den Fasen-Ø, aus dem die Steuerung die Tiefe rechnet */
export type DrillDepthMode = 'tiefe' | 'durchmesser';
/** Zwischen den Zustellungen: ganz heraus (Entspänen) oder kurz zurück (Spanbruch) */
export type DrillPeck = 'entspaenen' | 'spanbruch';

/** Bohren in der Drehmitte mit Anbohrer, Spiralbohrer oder Senker (Konzept 10.3, Menü Bohren). */
export interface BohrenStep {
  kind: 'bohren';
  operation: 'mittig';
  tool: string;
  edge: number;
  /** Vorschub in mm/U */
  F: number;
  /** V = vc am Werkzeug-Ø (m/min), S = feste Drehzahl */
  speedMode: SpeedMode;
  speed: number;
  /** Planfläche, an der gebohrt wird */
  Z0: number;
  depthMode: DrillDepthMode;
  depthRef: DrillDepthRef;
  /** Endtiefe (absolut), bei depthMode = tiefe */
  Z1: number;
  /** Fasen-Ø an der Planfläche, bei depthMode = durchmesser */
  diameter: number;
  /** Zustellung D je Schritt in mm; 0 = in einem Zug */
  infeed: number;
  peck: DrillPeck;
}

/**
 * Gewinde (längs, metrisch 60°): Der Zyklus fährt NR Schnitte bis zur Gewindetiefe H1, dazu NN Leerschnitte.
 * Gedreht wird mit fester Drehzahl; der Vorschub ist die Steigung P.
 */
export interface GewindeStep {
  kind: 'gewinde';
  position: TurningPosition;
  tool: string;
  edge: number;
  /** immer S: Beim Gewinde muss die Drehzahl fest bleiben, sonst läuft die Steigung weg */
  speedMode: SpeedMode;
  speed: number;
  /** Steigung in mm; zugleich der Vorschub je Umdrehung */
  P: number;
  /** wird mit P gleichgesetzt (Vorschub je Umdrehung) */
  F: number;
  /** Nenn-Ø: außen der Außen-Ø des Bolzens, innen der Nenn-Ø der Mutter */
  X0: number;
  /** Anfang (meist an der Planfläche) und Ende des Gewindes */
  Z0: number;
  Z1: number;
  /** Gewindetiefe (Radiusmaß) */
  H1: number;
  /** Zahl der Schnitte bis zur vollen Tiefe */
  cuts: number;
  /** degressiv = gleicher Spanquerschnitt (Zustellung wird kleiner), linear = gleiche Zustellung */
  infeedMode: 'degressiv' | 'linear';
  /** Leerschnitte auf voller Tiefe */
  idle: number;
}

/** Freistich an einer Schulter: DIN 509 Form E/F oder Gewindefreistich DIN 76 */
export interface FreistichStep {
  kind: 'freistich';
  form: UndercutForm;
  tool: string;
  edge: number;
  F: number;
  speedMode: SpeedMode;
  speed: number;
  /** Ø, auf dem der Freistich sitzt (bei DIN 76 der Gewinde-Nenn-Ø) */
  X0: number;
  /** Lage der Planschulter */
  Z0: number;
  /** nur DIN 76: Gewindesteigung, aus ihr folgen die Maße */
  P: number;
  /** Schruppen in Ebenen mit Zustellung D und Aufmaß U, oder nur der Schnitt entlang der Form */
  machining: Machining;
  /** Zustellung je Ebene beim Schruppen (mm, Radius) */
  infeed: number;
  /** Aufmaß, das beim Schruppen für das Schlichten stehen bleibt (mm) */
  U: number;
}

/**
 * Kontur: nur die Geometrie mit Namen, ohne Werkzeug und ohne Bewegung. Die Konturzyklen darunter
 * (Abspanen Kontur, Stechen Kontur) beziehen sich auf sie.
 */
export interface KonturStep {
  kind: 'kontur';
  /** Name der Kontur, im Programm eindeutig */
  name: string;
  /** außen am Werkstück oder innen in der Bohrung; fehlt = außen */
  position?: TurningPosition;
  /** Startpunkt der Kontur */
  X0: number;
  Z0: number;
  elements: ContourElement[];
}

/** Abspanen an der Kontur darüber: achsparallel schruppen (mit Aufmaß) oder entlang der Kontur schlichten */
export interface KonturAbspanenStep {
  kind: 'konturabspanen';
  tool: string;
  edge: number;
  F: number;
  speedMode: SpeedMode;
  speed: number;
  machining: Machining;
  /** Rohteil-Ø an dieser Stelle (innen: Ø der vorhandenen Bohrung); von dort wird geschruppt */
  XA: number;
  /** Zustellung (Radiusmaß), Schlichtaufmaß in X (Radius) und Z */
  infeed: number;
  UX: number;
  UZ: number;
}

/**
 * Gewinde mittig: Der Gewindebohrer fährt synchron mit der Steigung bis Z1 (Ende des vollen Gewindes, die
 * Spitze mit dem Anschnitt fährt tiefer) und mit Spindelumkehr wieder heraus.
 */
export interface GewindeBohrenStep {
  kind: 'gewindebohren';
  tool: string;
  edge: number;
  /** immer S */
  speedMode: SpeedMode;
  speed: number;
  /** Steigung, muss zum Gewindebohrer passen; zugleich der Vorschub */
  P: number;
  F: number;
  /** Planfläche */
  Z0: number;
  /** Ende des vollen Gewindes */
  Z1: number;
}

/**
 * Stechen an der Kontur darüber (Konturstechen): Mit dem Stechmeißel nebeneinander einstechen bis zur
 * Kontur plus Aufmaß, dann die Kontur mit allen Flanken nachfahren. Für Nuten mit schrägen Flanken oder Radien.
 */
export interface KonturStechenStep {
  kind: 'konturstechen';
  tool: string;
  edge: number;
  F: number;
  speedMode: SpeedMode;
  speed: number;
  machining: Machining;
  /** Rohteil-Ø: von hier wird eingestochen */
  XA: number;
  /** größte Tiefe je Stich (Radiusmaß) mit Spanbruch dazwischen; 0 = in einem Zug */
  infeed: number;
  /** Schlichtaufmaß in X (Radius) und Z */
  UX: number;
  UZ: number;
}

export type ProgramStep = AbspanenStep | StechenStep | BohrenStep | GewindeStep | FreistichStep | KonturStep | KonturAbspanenStep | KonturStechenStep | GewindeBohrenStep;
/** Schritte mit Werkzeug (alles außer der Kontur selbst) */
export type MachiningStep = Exclude<ProgramStep, KonturStep>;
/** Zyklen, die sich auf eine Kontur beziehen */
export type ContourCycle = KonturAbspanenStep | KonturStechenStep;

export function isMachining(step: ProgramStep): step is MachiningStep {
  return step.kind !== 'kontur';
}

export function isContourCycle(step: ProgramStep): step is ContourCycle {
  return step.kind === 'konturabspanen' || step.kind === 'konturstechen';
}

/**
 * Kontur, auf die sich der Konturzyklus an dieser Stelle bezieht: die nächste Kontur darüber. Andere
 * Konturzyklen dazwischen gehören mit dazu; steht ein anderer Zyklus dazwischen, fehlt die Referenz (null).
 */
export function contourFor(steps: readonly ProgramStep[], index: number): KonturStep | null {
  for (let i = index - 1; i >= 0; i--) {
    const step = steps[i]!;
    if (step.kind === 'kontur') return step;
    if (!isContourCycle(step)) return null;
  }
  return null;
}

/** Platz in der Klammer, die eine Kontur mit ihren Zyklen verbindet */
export type ContourLink = 'first' | 'mid' | 'last';

/** Je Schritt sein Platz in einer Kontur-Klammer (nur, wenn die Kontur mindestens einen Zyklus hat) */
export function contourLinks(steps: readonly ProgramStep[]): (ContourLink | undefined)[] {
  const links: (ContourLink | undefined)[] = steps.map(() => undefined);
  steps.forEach((step, i) => {
    if (step.kind !== 'kontur') return;
    let end = i;
    while (end + 1 < steps.length && isContourCycle(steps[end + 1]!)) end++;
    if (end === i) return;
    for (let k = i; k <= end; k++) links[k] = k === i ? 'first' : k === end ? 'last' : 'mid';
  });
  return links;
}

/** Werkzeug eines Schritts; die Kontur hat keins */
export function stepTool(step: ProgramStep): string | null {
  return step.kind === 'kontur' ? null : step.tool;
}

/** Arbeitsschritte mit Werkzeug, mit ihrem Index im Programm */
export function machiningSteps(program: Program): { step: MachiningStep; index: number }[] {
  return program.steps.flatMap((step, index) => (isMachining(step) ? [{ step, index }] : []));
}

/** Gültiger Konturname: Buchstabe vorn, dann Buchstaben, Ziffern oder _, höchstens 12 Zeichen */
export const CONTOUR_NAME = /^[A-Za-zÄÖÜäöü][A-Za-zÄÖÜäöü0-9_]{0,11}$/;

/** Nächster freier Name KONTUR_1, KONTUR_2 … */
export function nextContourName(steps: readonly ProgramStep[]): string {
  const used = new Set(steps.flatMap((s) => (s.kind === 'kontur' ? [s.name.toUpperCase()] : [])));
  let n = 1;
  while (used.has(`KONTUR_${n}`)) n++;
  return `KONTUR_${n}`;
}
/** Schritte mit Fasen/Radien an den Ecken */
export type EdgedStep = AbspanenStep | StechenStep;

export interface Program {
  name: string;
  header: ProgramHeader;
  steps: ProgramStep[];
}

export type Severity = 'fehler' | 'warnung' | 'hinweis';

/** Eine Meldung der Programmprüfung oder Simulation. */
export interface Issue {
  severity: Severity;
  /** Index des Arbeitsschritts, 'kopf' für den Programmkopf, null fürs ganze Programm */
  step: number | 'kopf' | null;
  /** Name des betroffenen Parameters, z. B. 'X1' */
  field: string | null;
  message: string;
}

export function createDefaultHeader(): ProgramHeader {
  return {
    unit: 'mm',
    workOffset: 'G54',
    blank: 'zylinder',
    XA: 25,
    XI: 0,
    ZA: 1,
    ZI: -40,
    ZB: -32,
    retract: 'einfach',
    XRA: 30,
    ZRA: 5,
    XT: 100,
    ZT: 50,
    SC: 1,
    S1: 3000,
  };
}

/** Ein neuer Abspanen-Schritt mit sinnvollen Startwerten zum Rohteil. */
export function createDefaultAbspanen(header: ProgramHeader): AbspanenStep {
  return {
    kind: 'abspanen',
    tool: 'SCHRUPPER_80',
    edge: 1,
    F: 0.25,
    speedMode: 'V',
    speed: 200,
    machining: 'schruppen',
    direction: 'laengs',
    X0: header.XA,
    Z0: 0,
    X1: Math.max(0, header.XA - 5),
    Z1: -20,
    infeed: 1.5,
    UX: 0.2,
    UZ: 0.1,
    edges: [
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
    ],
  };
}

export function createDefaultStechen(
  header: ProgramHeader,
  operation: StechenStep['operation'] = 'abstechen',
): StechenStep {
  return {
    kind: 'stechen',
    operation,
    tool: 'ABSTECHER_3',
    edge: 1,
    F: operation === 'abstechen' ? 0.08 : 0.12,
    // Abstechen mit konstanter vc, zur Mitte hin begrenzt XR/SR die Drehzahl; Einstechen mit fester Drehzahl
    speedMode: operation === 'abstechen' ? 'V' : 'S',
    speed: operation === 'abstechen' ? 150 : 1200,
    X1: header.XA,
    // Abstich bis zur Mitte; ein Einstich ist eine Nut, darum 2 mm tief (Radius) als Startwert
    X2: operation === 'einstechen' ? Math.max(0, header.XA - 4) : 0,
    // nur ein Startwert, die Lage gehört zur Zeichnung; vor den Backen bleibt Platz für die Schneide
    Z0: Math.max(header.ZB + 3, -10),
    // mit 4 mm bleibt neben der 3-mm-Schneide Platz für das Aufmaß an beiden Wänden
    B: operation === 'einstechen' ? 4 : 0,
    XR: operation === 'abstechen' ? 3 : 0,
    SR: operation === 'abstechen' ? 500 : 0,
    edges: [
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
    ],
    ...(operation === 'einstechen' ? { machining: 'schruppen' as const, infeed: 0, UX: 0.2, UZ: 0.2 } : {}),
  };
}

/** Ein neuer Bohrschritt mit Startwerten: Spiralbohrer Ø 8, 20 mm tief, 5 mm je Zustellung. */
export function createDefaultGewinde(position: TurningPosition = 'aussen'): GewindeStep {
  const X0 = position === 'innen' ? 20 : 10;
  const P = COARSE_PITCH[X0] ?? 1.5;
  return {
    kind: 'gewinde', position, tool: position === 'innen' ? 'GEWINDE_I60' : 'GEWINDE_A60', edge: 1, speedMode: 'S', speed: 800,
    P, F: P, X0, Z0: 0, Z1: -15, H1: threadDepth(P, position), cuts: 8, infeedMode: 'degressiv', idle: 1,
  };
}

/** Gewindetiefe nach ISO 68 (Radiusmaß, auf 0,01 gerundet) */
export function threadDepth(P: number, position: TurningPosition): number {
  return Math.round((position === 'innen' ? ISO_THREAD.depthInternal : ISO_THREAD.depthExternal) * P * 100) / 100;
}

export function createDefaultFreistich(header: ProgramHeader): FreistichStep {
  return { kind: 'freistich', form: 'DIN76', tool: 'SCHLICHTER_35', edge: 1, F: 0.08, speedMode: 'V', speed: 180, X0: Math.min(header.XA, 10), Z0: -15, P: 1.5, machining: 'schlichten', infeed: 0.5, U: 0.2 };
}

export function createDefaultKontur(header: ProgramHeader, name = 'KONTUR_1'): KonturStep {
  return {
    kind: 'kontur', name, X0: 0, Z0: 0,
    elements: [{ kind: 'gerade', X: header.XA - 6, Z: 0, A: null, R: 0, transition: { mode: 'none', value: 0 } }, { kind: 'gerade', X: null, Z: -10, A: 10, R: 0, transition: { mode: 'none', value: 0 } }],
  };
}

export function createDefaultKonturStechen(header: ProgramHeader): KonturStechenStep {
  return { kind: 'konturstechen', tool: 'ABSTECHER_3', edge: 1, F: 0.08, speedMode: 'V', speed: 120, machining: 'schruppen', XA: header.XA, infeed: 0, UX: 0.1, UZ: 0.1 };
}

export function createDefaultKonturAbspanen(header: ProgramHeader, inner = false): KonturAbspanenStep {
  return inner
    ? { kind: 'konturabspanen', tool: 'BOHRSTANGE_8', edge: 1, F: 0.15, speedMode: 'V', speed: 150, machining: 'schruppen', XA: 10, infeed: 0.8, UX: 0.2, UZ: 0.1 }
    : { kind: 'konturabspanen', tool: 'SCHRUPPER_80', edge: 1, F: 0.25, speedMode: 'V', speed: 220, machining: 'schruppen', XA: header.XA, infeed: 1.5, UX: 0.2, UZ: 0.1 };
}

export function createDefaultGewindeBohren(): GewindeBohrenStep {
  return { kind: 'gewindebohren', tool: 'GEWINDEBOHR_M8', edge: 1, speedMode: 'S', speed: 400, P: 1.25, F: 1.25, Z0: 0, Z1: -12 };
}

export function createDefaultBohren(): BohrenStep {
  return {
    kind: 'bohren',
    operation: 'mittig',
    tool: 'BOHRER_8',
    edge: 1,
    F: 0.12,
    speedMode: 'V',
    speed: 25,
    Z0: 0,
    depthMode: 'tiefe',
    depthRef: 'spitze',
    Z1: -20,
    diameter: 6,
    infeed: 5,
    peck: 'entspaenen',
  };
}

const fmt = (v: number) => formatDecimal(v);

/**
 * Prüft das Programm auf Eingabefehler, bevor simuliert wird.
 * Fehler verhindern die Simulation, Warnungen und Hinweise nicht.
 */
export function validateProgram(
  program: Program,
  tools: ToolCatalog = TOOL_CATALOG,
  machine: MachineData = BAUER_DL180,
): Issue[] {
  const issues: Issue[] = [];
  const h = program.header;
  const head = (severity: Severity, field: string, message: string) =>
    issues.push({ severity, step: 'kopf', field, message });

  const numericHeader: (keyof ProgramHeader)[] = ['XA', 'XI', 'ZA', 'ZI', 'ZB', 'XRA', 'ZRA', 'XT', 'ZT', 'SC', 'S1'];
  for (const key of numericHeader) {
    const value = h[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      head('fehler', key, `${key} ist keine gültige Zahl.`);
    }
  }
  if (issues.length > 0) return issues;

  if (h.XA <= 0) head('fehler', 'XA', 'XA (Rohteil-Ø) muss größer als 0 sein.');
  if (h.blank === 'rohr' && (h.XI <= 0 || h.XI >= h.XA)) {
    head('fehler', 'XI', 'XI (Innen-Ø des Rohrs) muss größer als 0 und kleiner als XA sein.');
  }
  if (h.ZI >= h.ZA) head('fehler', 'ZI', 'ZI (Rohteilende) muss kleiner als ZA sein. Das Werkstück liegt bei negativen Z-Werten.');
  if (h.ZB <= h.ZI || h.ZB >= h.ZA) {
    head('fehler', 'ZB', 'ZB (Bearbeitungsgrenze) muss zwischen ZI und ZA liegen.');
  }
  if (h.XRA <= h.XA) head('fehler', 'XRA', 'Die Rückzugsebene XRA muss größer als der Rohteil-Ø XA sein, sonst liegt sie im Material.');
  if (h.ZRA <= h.ZA) head('fehler', 'ZRA', 'Die Rückzugsebene ZRA muss vor dem Rohteil liegen (größer als ZA).');
  if (h.XT <= h.XRA) head('fehler', 'XT', 'Der Werkzeugwechselpunkt XT muss außerhalb der Rückzugsebene liegen (größer als XRA).');
  if (h.ZT <= h.ZRA) head('fehler', 'ZT', 'Der Werkzeugwechselpunkt ZT muss vor der Rückzugsebene liegen (größer als ZRA).');
  if (h.SC <= 0) head('fehler', 'SC', 'Der Sicherheitsabstand SC muss größer als 0 sein.');
  else if (h.SC > 10) head('warnung', 'SC', 'SC ist sehr groß. Das Werkzeug fährt dann lange durch die Luft.');
  if (h.S1 <= 0) head('fehler', 'S1', 'Die Drehzahlgrenze S1 muss größer als 0 sein.');
  else if (h.S1 > machine.maxRpm) {
    head('hinweis', 'S1', `Die ${machine.name} schafft höchstens ${machine.maxRpm} 1/min. Mehr Drehzahl gibt es nicht.`);
  }
  if (h.XA > machine.maxDiameter) head('fehler', 'XA', `Das Rohteil ist zu groß für die Maschine (max. Ø ${machine.maxDiameter}).`);
  else if (h.XA > machine.maxClampDiameter) head('fehler', 'XA', `Das Futter spannt höchstens Ø ${machine.maxClampDiameter}.`);
  else if (h.XA > machine.spindleBore && h.ZB - h.ZI > JAW_DEPTH + 1e-6) {
    head('warnung', 'ZI', `Ø ${fmt(h.XA)} passt nicht durch den Spindeldurchlass (Ø ${machine.spindleBore}). Im Futter ist nur ${JAW_DEPTH} mm Platz: ZI höchstens ${fmt(h.ZB - JAW_DEPTH)}.`);
  }
  if (h.ZA - h.ZI > machine.maxLength) head('fehler', 'ZI', `Das Rohteil ist zu lang für die Maschine (max. ${machine.maxLength} mm).`);

  program.steps.forEach((step, index) => {
    if (step.kind === 'abspanen') validateAbspanen(step, index, h, tools, issues);
    else if (step.kind === 'stechen') validateStechen(step, index, h, tools, issues);
    else if (step.kind === 'gewinde') validateGewinde(step, index, h, tools, issues);
    else if (step.kind === 'freistich') validateFreistich(step, index, h, tools, issues);
    else if (step.kind === 'kontur') validateKontur(step, index, program.steps, h, issues);
    else if (step.kind === 'konturabspanen') validateKonturAbspanen(step, index, program.steps, tools, issues);
    else if (step.kind === 'konturstechen') validateKonturStechen(step, index, program.steps, tools, issues);
    else if (step.kind === 'gewindebohren') validateGewindeBohren(step, index, tools, issues);
    else validateBohren(step, index, tools, issues);
  });

  if (program.steps.length === 0) {
    issues.push({ severity: 'hinweis', step: null, field: null, message: 'Das Programm hat noch keine Arbeitsschritte.' });
  }
  return issues;
}

function validateAbspanen(s: AbspanenStep, index: number, h: ProgramHeader, tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) =>
    issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;

  const numeric: (keyof AbspanenStep)[] = ['edge', 'F', 'speed', 'X0', 'Z0', 'X1', 'Z1', 'infeed', 'UX', 'UZ'];
  for (const key of numeric) {
    const value = s[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      add('fehler', key, `${nr}: ${key} ist keine gültige Zahl.`);
      return;
    }
  }

  const inner = s.position === 'innen';
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (inner && tool.kind !== 'drehen-innen') {
    add('fehler', 'T', `${nr}: „${s.tool}“ ist keine Bohrstange. Innen drehst du mit einer Bohrstange, sie passt in die Bohrung.`);
  } else if (!inner && tool.kind !== 'drehen-aussen') {
    add('fehler', 'T', `${nr}: „${s.tool}“ ist kein Außendrehmeißel. ${tool.kind === 'drehen-innen' ? 'Für eine Bohrstange stell die Lage auf „innen“.' : 'Dieser Zyklus braucht einen Drehmeißel.'}`);
  }
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);

  validateEdgeTreatments(s.edges, 3, index, issues);
  const corners = new Set(edgeCorners(s).map((c) => c.index));
  s.edges.forEach((edge, i) => {
    if (corners.has(i) || edge.mode === 'none' || !(edge.value > 0)) return;
    if (inner) {
      add('warnung', `edge${i + 1}`, `${nr}: Ecke ${i + 1} gibt es hier nicht. ${s.X0 <= 0 ? 'Ohne Bohrung (X0 = 0) gibt es Ecke 3 nicht.' : 'X0 und X1 sind gleich: Nimm Ecke 1 (X1/Z0).'}`);
      return;
    }
    const why = s.X1 <= 0 ? 'Die Fläche geht bis zur Drehmitte.' : 'X0 und X1 sind gleich.';
    const instead = s.X1 <= 0 ? 'Außen am Teil ist es Ecke 3 (X0/Z1).' : 'Nimm Ecke 1 (X1/Z0).';
    add('warnung', `edge${i + 1}`, `${nr}: Ecke ${i + 1} gibt es hier nicht. ${why} ${instead}`);
  });
  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  else if (tool && (s.F < tool.feedRange[0] || s.F > tool.feedRange[1])) {
    add(
      'warnung',
      'F',
      `${nr}: F = ${fmt(s.F)} mm/U liegt außerhalb des Bereichs des Werkzeugs (${fmt(tool.feedRange[0])}–${fmt(tool.feedRange[1])} mm/U).`,
    );
  }
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);

  if (inner) {
    if (s.X0 < 0) add('fehler', 'X0', `${nr}: X0 ist der Ø der vorhandenen Bohrung und kann nicht negativ sein.`);
    if (s.X1 < s.X0) {
      add('fehler', 'X1', `${nr}: Innen muss X1 größer als X0 sein. X0 ist die vorhandene Bohrung, X1 der fertige Innen-Ø.`);
    }
    if (s.X1 === s.X0 && s.edges.every((edge) => edge.mode === 'none')) {
      add('fehler', 'X1', `${nr}: X0 und X1 sind gleich. Trage eine Fase/einen Radius ein oder ändere den Innen-Ø.`);
    }
    if (tool?.kind === 'drehen-innen') {
      const bar = boringBarGeometry(tool.diameter ?? 8);
      if (s.X0 < bar.minBore - 1e-9) {
        add('warnung', 'X0', `${nr}: ${tool.id} passt erst in eine Bohrung ab Ø ${fmt(bar.minBore)}, X0 ist Ø ${fmt(s.X0)}. Bohr zuerst groß genug vor, sonst stößt der Schaft an.`);
      }
      const reach = (tool as ToolData & { overhang?: number }).overhang;
      if (reach !== undefined && s.Z0 - s.Z1 > reach - 1) {
        add('warnung', 'Z1', `${nr}: ${tool.id} ist nur ${fmt(reach)} mm ausgespannt, innen soll ${fmt(s.Z0 - s.Z1)} mm tief gedreht werden. Spann die Stange unter OFS weiter aus.`);
      }
    }
  } else {
    if (s.X1 > s.X0) {
      add('fehler', 'X1', `${nr}: X1 muss kleiner als X0 sein. X0 ist außen am Rohteil, X1 ist der Fertigdurchmesser.`);
    }
    if (s.X1 === s.X0 && s.edges.every((edge) => edge.mode === 'none')) {
      add('fehler', 'X1', `${nr}: X0 und X1 sind gleich. Trage eine Fase/einen Radius ein oder ändere den Zieldurchmesser.`);
    }
  }
  if (s.Z1 >= s.Z0) {
    add('fehler', 'Z1', `${nr}: Z1 muss kleiner als Z0 sein. Das Werkstück liegt bei negativen Z-Werten.`);
  }
  if (!inner && s.direction === 'laengs' && s.X1 < 0) add('fehler', 'X1', `${nr}: Beim Längsdrehen ist X1 ein Durchmesser und kann nicht negativ sein.`);
  // Die Backen spannen außen: innen darf man auch im gespannten Bereich drehen
  if (!inner && s.Z1 < h.ZB) add('fehler', 'Z1', `${nr}: Z1 liegt hinter der Bearbeitungsgrenze ZB = ${fmt(h.ZB)}.`);

  if ((s.direction === 'laengs' || s.direction === 'plan') && s.machining === 'schruppen') {
    if (s.infeed <= 0) add('fehler', 'D', `${nr}: Die Zustellung D muss größer als 0 sein.`);
    else if (tool && s.infeed > tool.maxDepth) {
      add('warnung', 'D', `${nr}: D = ${fmt(s.infeed)} mm ist zu viel für ${tool.id} (max. ${fmt(tool.maxDepth)} mm).`);
    }
    if (s.UX < 0) add('fehler', 'UX', `${nr}: Das Schlichtaufmaß UX darf nicht negativ sein.`);
    if (s.UZ < 0) add('fehler', 'UZ', `${nr}: Das Schlichtaufmaß UZ darf nicht negativ sein.`);
  }
}

function validateStechen(s: StechenStep, index: number, h: ProgramHeader, tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) =>
    issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (tool.kind !== 'abstecher') add('fehler', 'T', `${nr}: Für Stechen brauchst du einen Abstechmeißel.`);
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (![s.F, s.speed, s.X1, s.X2, s.Z0, s.B, s.XR, s.SR].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  validateEdgeTreatments(s.edges, s.operation === 'abstechen' ? 2 : 4, index, issues);
  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  else if (tool && (s.F < tool.feedRange[0] || s.F > tool.feedRange[1])) {
    add('warnung', 'F', `${nr}: F = ${fmt(s.F)} mm/U liegt außerhalb des Werkzeugbereichs.`);
  }
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);
  if (s.X1 <= 0 || s.X2 < 0 || s.X2 >= s.X1) {
    add('fehler', 'X2', `${nr}: X1 muss größer als X2 sein; X2 ist der Ziel-Ø (beim Abstechen bis Mitte 0).`);
  }
  if (s.operation === 'abstechen') {
    if (s.XR < 0) add('fehler', 'XR', `${nr}: XR darf nicht negativ sein (0 = keine Drehzahlreduzierung).`);
    else if (s.XR > 0 && s.SR <= 0) add('fehler', 'SR', `${nr}: Ab XR = ${fmt(s.XR)} braucht die Spindel eine Drehzahl SR größer als 0.`);
    else if (s.XR > 0 && s.XR >= s.X1) add('warnung', 'XR', `${nr}: XR = ${fmt(s.XR)} liegt nicht unter X1 = ${fmt(s.X1)}; die Drehzahl ist dann von Anfang an reduziert.`);
    if (s.XR > 0 && s.XR <= s.X2) add('warnung', 'XR', `${nr}: XR = ${fmt(s.XR)} wird nie erreicht, weil nur bis X2 = ${fmt(s.X2)} gestochen wird.`);
    if (s.speedMode === 'V' && s.X2 <= 0 && s.XR === 0) {
      add('warnung', 'XR', `${nr}: Mit konstanter vc dreht die Spindel zur Mitte hin bis S1 hoch. Mit XR und SR die Drehzahl am Ende begrenzen.`);
    }
    // die Schneide liegt ganz links von Z0 (Z0 ist die fertige Teilseite)
    const minZ = s.Z0 - (tool?.cuttingWidth ?? 0);
    if (minZ < h.ZB) add('fehler', 'Z0', `${nr}: Die Schneide reicht bis Z ${fmt(minZ)} hinter die Bearbeitungsgrenze ZB = ${fmt(h.ZB)}.`);
  } else {
    const g = grooveMachining(s);
    if (s.B <= 0) add('fehler', 'B', `${nr}: Die Einstichbreite B muss größer als 0 sein.`);
    if (tool && s.B < tool.cuttingWidth) {
      add('fehler', 'B', `${nr}: B = ${fmt(s.B)} mm ist schmaler als die ${fmt(tool.cuttingWidth)}-mm-Schneide.`);
    } else if (tool && g.machining === 'schruppen' && g.UZ > 0 && s.B - 2 * g.UZ < tool.cuttingWidth - 1e-6) {
      add('fehler', 'UZ', `${nr}: Zwischen den Wänden bleiben mit UZ ${fmt(g.UZ)} nur ${fmt(s.B - 2 * g.UZ)} mm, die Schneide ist ${fmt(tool.cuttingWidth)} mm breit. So schmale Einstiche sticht man in einem Zug: UZ = 0, oder ein schmaleres Werkzeug.`);
    }
    if (![g.infeed, g.UX, g.UZ].every(Number.isFinite)) add('fehler', null, `${nr}: D, UX und UZ müssen gültige Zahlen sein.`);
    else {
      if (g.infeed < 0) add('fehler', 'infeed', `${nr}: Die Tiefe je Stich D darf nicht negativ sein (0 = in einem Zug).`);
      if (g.UX < 0) add('fehler', 'UX', `${nr}: Das Aufmaß UX darf nicht negativ sein.`);
      if (g.UZ < 0) add('fehler', 'UZ', `${nr}: Das Aufmaß UZ darf nicht negativ sein.`);
      if (g.UX > 0 && s.X2 + 2 * g.UX >= s.X1) add('fehler', 'UX', `${nr}: Mit UX ${fmt(g.UX)} bliebe vom Einstich nichts übrig.`);
    }
    if (s.Z0 < h.ZB || s.Z0 - s.B < h.ZB) {
      add('fehler', 'B', `${nr}: Der Einstich reicht hinter die Bearbeitungsgrenze ZB = ${fmt(h.ZB)}.`);
    }
  }
}

/** Spitzenlage eines Bohrschritts: so tief fährt die Spitze (absolutes Z) */
export function drillTipZ(s: BohrenStep, tool: ToolData): number {
  const angle = tool.insertAngle ?? 118;
  const d = tool.diameter ?? 0;
  if (s.depthMode === 'durchmesser') return s.Z0 - drillTipLength(Math.min(s.diameter, d), angle);
  return s.depthRef === 'schaft' ? s.Z1 - drillTipLength(d, angle) : s.Z1;
}

/** Tiefe, bis zu der ein Bohrschritt den vollen Werkzeug-Ø bohrt (absolutes Z, null = nur die Spitze) */
export function drillFullDepthZ(s: BohrenStep, tool: ToolData): number | null {
  const z = drillTipZ(s, tool) + drillTipLength(tool.diameter ?? 0, tool.insertAngle ?? 118);
  return z < s.Z0 ? z : null;
}

function validateBohren(s: BohrenStep, index: number, tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) =>
    issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (![s.F, s.speed, s.Z0, s.Z1, s.diameter, s.infeed].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (!isDrillKind(tool.kind)) add('fehler', 'T', `${nr}: Bohren mittig braucht einen Anbohrer, Spiralbohrer oder Senker.`);
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  else if (tool && (s.F < tool.feedRange[0] || s.F > tool.feedRange[1])) {
    add('warnung', 'F', `${nr}: F = ${fmt(s.F)} mm/U liegt außerhalb des Bereichs von ${tool.id} (${fmt(tool.feedRange[0])}–${fmt(tool.feedRange[1])} mm/U).`);
  }
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);
  if (s.infeed < 0) add('fehler', 'infeed', `${nr}: Die Zustellung D darf nicht negativ sein (0 = in einem Zug).`);
  if (!tool || !isDrillKind(tool.kind)) return;

  const d = tool.diameter ?? 0;
  const angle = tool.insertAngle ?? 118;
  const tip = drillTipLength(d, angle);
  if (s.depthMode === 'durchmesser') {
    if (tool.kind === 'bohrer') {
      add('fehler', 'diameter', `${nr}: Ein Spiralbohrer bohrt immer seinen eigenen Ø. Gib die Tiefe Z1 ein; den Fasen-Ø gibt es nur beim Anbohrer und Senker.`);
      return;
    }
    if (s.diameter <= 0) add('fehler', 'diameter', `${nr}: Der Fasen-Ø muss größer als 0 sein.`);
    else if (s.diameter > d + 1e-9) add('fehler', 'diameter', `${nr}: ${tool.id} schafft höchstens Ø ${fmt(d)}. Für eine größere Fase brauchst du einen größeren Senker.`);
    return;
  }
  if (s.Z1 >= s.Z0) {
    add('fehler', 'Z1', `${nr}: Z1 muss kleiner als Z0 sein. Gebohrt wird nach links in Richtung Futter.`);
    return;
  }
  const depth = s.Z0 - drillTipZ(s, tool);
  if (tool.kind !== 'bohrer') {
    if (depth > tip + 1e-9) {
      add('warnung', 'Z1', `${nr}: ${tool.id} hat nur ${fmt(tip)} mm Kegel. Tiefer reibt der Schaft im Loch: höchstens Z ${fmt(s.Z0 - tip)} (Fase Ø ${fmt(d)}).`);
    }
    return;
  }
  if (depth > tool.cuttingEdgeLength) {
    add('fehler', 'Z1', `${nr}: ${tool.id} hat nur ${fmt(tool.cuttingEdgeLength)} mm Spannuten, gebohrt werden sollen ${fmt(depth)} mm. Dahinter kommen die Späne nicht mehr heraus.`);
    return;
  }
  const limit = tool.maxDepth;
  const why = `Ohne Innenkühlung kommen die Späne nur bis etwa ${fmt(limit)} mm (3 × Ø) von allein heraus.`;
  if (depth > limit + 1e-9) {
    if (s.infeed <= 0) add('warnung', 'infeed', `${nr}: ${depth > 0 ? `${fmt(depth)} mm in einem Zug. ` : ''}${why} Stell eine Zustellung D ein und wähle Entspänen.`);
    else if (s.peck === 'spanbruch') add('warnung', 'peck', `${nr}: Spanbruch bricht die Späne nur, aus dem Loch kommen sie erst beim Entspänen. ${why}`);
    else if (s.infeed > limit + 1e-9) add('warnung', 'infeed', `${nr}: D = ${fmt(s.infeed)} mm ist zu viel. ${why}`);
  }
}

function validateGewinde(s: GewindeStep, index: number, h: ProgramHeader, tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) => issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (![s.speed, s.P, s.X0, s.Z0, s.Z1, s.H1, s.cuts, s.idle].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  const inner = s.position === 'innen';
  const tool = tools.get(s.tool);
  const wanted = inner ? 'gewinde-innen' : 'gewinde-aussen';
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (tool.kind !== wanted) add('fehler', 'T', `${nr}: ${inner ? 'Ein Innengewinde braucht den Gewindedrehmeißel innen.' : 'Ein Außengewinde braucht den Gewindedrehmeißel außen.'}`);
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (s.speedMode !== 'S') add('fehler', 'speedMode', `${nr}: Gewinde nur mit fester Drehzahl S. Mit konstanter vc ändert sich die Drehzahl, und die Steigung stimmt nicht mehr.`);
  if (s.speed <= 0) add('fehler', 'S', `${nr}: S muss größer als 0 sein.`);
  if (s.P <= 0) add('fehler', 'P', `${nr}: Die Steigung P muss größer als 0 sein.`);
  else if (tool && (s.P < tool.feedRange[0] - 1e-9 || s.P > tool.feedRange[1] + 1e-9)) add('fehler', 'P', `${nr}: Die Platte schafft Steigungen von ${fmt(tool.feedRange[0])} bis ${fmt(tool.feedRange[1])} mm.`);
  if (s.X0 <= 0) add('fehler', 'X0', `${nr}: Der Nenn-Ø muss größer als 0 sein.`);
  if (s.Z1 >= s.Z0 - s.P) add('fehler', 'Z1', `${nr}: Z1 muss mindestens eine Steigung links von Z0 liegen.`);
  if (s.H1 <= 0) add('fehler', 'H1', `${nr}: Die Gewindetiefe H1 muss größer als 0 sein.`);
  else if (s.P > 0) {
    const norm = threadDepth(s.P, s.position);
    if (Math.abs(s.H1 - norm) > 0.03) add('hinweis', 'H1', `${nr}: Nach ISO ist die Gewindetiefe bei P ${fmt(s.P)} ${inner ? 'innen' : 'außen'} H1 = ${fmt(norm)} mm.`);
  }
  if (!Number.isInteger(s.cuts) || s.cuts < 1) add('fehler', 'cuts', `${nr}: Die Zahl der Schnitte muss eine ganze Zahl ab 1 sein.`);
  else if (tool && s.H1 > 0) {
    const first = s.infeedMode === 'degressiv' ? s.H1 / Math.sqrt(s.cuts) : s.H1 / s.cuts;
    if (first > tool.maxDepth + 1e-9) add('warnung', 'cuts', `${nr}: Der erste Schnitt nimmt ${fmt(Math.round(first * 100) / 100)} mm. Die Gewindeplatte verträgt etwa ${fmt(tool.maxDepth)} mm: mehr Schnitte.`);
  }
  if (!Number.isInteger(s.idle) || s.idle < 0) add('fehler', 'idle', `${nr}: Leerschnitte: ganze Zahl ab 0.`);
  if (s.Z1 < h.ZB && !inner) add('fehler', 'Z1', `${nr}: Das Gewinde reicht hinter die Bearbeitungsgrenze ZB = ${fmt(h.ZB)}.`);
  if (inner && tool && s.X0 - 2 * s.H1 < boringBarGeometry(tool.diameter ?? 10).minBore - 1e-9) {
    add('fehler', 'X0', `${nr}: Der Gewindedrehmeißel innen passt erst ab Bohrung Ø ${fmt(boringBarGeometry(tool.diameter ?? 10).minBore)}.`);
  }
}

function validateGewindeBohren(s: GewindeBohrenStep, index: number, tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) => issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (![s.speed, s.P, s.Z0, s.Z1].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (tool.kind !== 'gewindebohrer') add('fehler', 'T', `${nr}: „Gewinde mittig“ braucht einen Gewindebohrer.`);
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (s.speedMode !== 'S') add('fehler', 'speedMode', `${nr}: Gewindebohren nur mit fester Drehzahl S, sonst passt der Vorschub nicht mehr zur Steigung.`);
  if (s.speed <= 0) add('fehler', 'S', `${nr}: S muss größer als 0 sein.`);
  if (tool?.kind === 'gewindebohrer' && tool.pitch !== undefined && Math.abs(s.P - tool.pitch) > 1e-6) {
    add('fehler', 'P', `${nr}: ${tool.id} hat die Steigung ${fmt(tool.pitch)} mm. P muss genau dazu passen, sonst reißt das Gewinde aus.`);
  }
  if (s.Z1 >= s.Z0 - s.P) add('fehler', 'Z1', `${nr}: Z1 muss mindestens eine Steigung tiefer als Z0 liegen.`);
  if (tool?.kind === 'gewindebohrer' && s.speed > 0) {
    const vc = (Math.PI * (tool.diameter ?? 8) * s.speed) / 1000;
    if (vc > 20) add('warnung', 'S', `${nr}: vc = ${fmt(Math.round(vc * 10) / 10)} m/min. HSS-E-Gewindebohrer vertragen in Stahl nur etwa 5 bis 15 m/min.`);
  }
}

function validateFreistich(s: FreistichStep, index: number, h: ProgramHeader, tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) => issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (![s.F, s.speed, s.X0, s.Z0, s.P].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (tool.kind !== 'drehen-aussen') add('fehler', 'T', `${nr}: Der Freistich wird mit einem Drehmeißel außen gedreht.`);
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);
  if (s.X0 <= 0) add('fehler', 'X0', `${nr}: X0 muss größer als 0 sein.`);
  if (s.form === 'DIN76' && !(s.P > 0)) add('fehler', 'P', `${nr}: Für DIN 76 die Gewindesteigung P angeben.`);
  if (s.machining === 'schruppen' && !(s.infeed > 0)) add('fehler', 'D', `${nr}: Die Zustellung D muss größer als 0 sein.`);
  if (s.machining === 'schruppen' && !(s.U >= 0)) add('fehler', 'U', `${nr}: Das Aufmaß U darf nicht negativ sein.`);
  if (s.Z0 < h.ZB) add('fehler', 'Z0', `${nr}: Die Schulter liegt hinter der Bearbeitungsgrenze ZB = ${fmt(h.ZB)}.`);
  if (!tool || tool.kind !== 'drehen-aussen') return;
  const radius = s.form === 'DIN76' ? din76(s.P).r : din509(s.X0).r;
  if (tool.noseRadius > radius + 1e-9) add('fehler', 'T', `${nr}: Der Schneidenradius ${fmt(tool.noseRadius)} ist größer als der Radius ${fmt(radius)} im Freistich.`);
  if ((tool.insertAngle ?? 80) > 55 && tool.insertAngle !== 0) {
    add('warnung', 'T', `${nr}: Die ${tool.insertAngle ?? 80}°-Platte kommt mit der Nebenschneide nicht in den Auslauf. Die Steuerung fährt nur so weit, wie die Platte reicht; den Rest zeigt die Simulation als stehendes Material. Nimm eine 35°- oder 55°-Platte.`);
  }
}

function validateKontur(s: KonturStep, index: number, steps: readonly ProgramStep[], h: ProgramHeader, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) => issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (!CONTOUR_NAME.test(s.name)) add('fehler', 'name', `${nr}: Der Konturname „${s.name}“ geht nicht. Buchstabe vorn, dann Buchstaben, Ziffern oder _, höchstens 12 Zeichen.`);
  else if (steps.some((other, i) => i !== index && other.kind === 'kontur' && other.name.toUpperCase() === s.name.toUpperCase())) {
    add('fehler', 'name', `${nr}: Die Kontur „${s.name}“ gibt es schon. Jede Kontur braucht einen eigenen Namen.`);
  }
  if (![s.X0, s.Z0].every(Number.isFinite) || s.elements.some((e) => e.X !== null && !Number.isFinite(e.X) || e.Z !== null && !Number.isFinite(e.Z))) {
    add('fehler', null, `${nr}: In der Kontur steht keine gültige Zahl.`);
    return;
  }
  const inner = s.position === 'innen';
  const contour = resolveContour(s.X0, s.Z0, s.elements, inner);
  if (contour.error) {
    add('fehler', `e${contour.error.element + 1}${contour.error.field}`, `${nr}: ${contour.error.message}`);
    return;
  }
  const lowest = Math.min(...contour.points.map((p) => p.z));
  // innen spannen die Backen außen: Die Bohrung darf auch hinter ZB weitergehen
  if (!inner && lowest < h.ZB - 1e-9) add('fehler', null, `${nr}: Die Kontur reicht hinter die Bearbeitungsgrenze ZB = ${fmt(h.ZB)}.`);
  const next = steps[index + 1];
  if (!next || !isContourCycle(next)) add('hinweis', null, `${nr}: Die Kontur ${s.name} wird noch nicht bearbeitet. Setz darunter einen Konturzyklus (Kontur drehen → Abspanen).`);
}

function validateKonturAbspanen(s: KonturAbspanenStep, index: number, steps: readonly ProgramStep[], tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) => issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (![s.F, s.speed, s.XA, s.infeed, s.UX, s.UZ].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  const ref = contourFor(steps, index);
  if (!ref) add('fehler', null, `${nr}: Konturreferenz fehlt. Direkt darüber muss eine Kontur stehen (oder weitere Konturzyklen zu ihr).`);
  const inner = ref?.position === 'innen';
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (inner && tool.kind !== 'drehen-innen') add('fehler', 'T', `${nr}: Die Kontur ${ref?.name ?? ''} liegt innen, dafür braucht es eine Bohrstange.`);
  else if (!inner && tool.kind !== 'drehen-aussen') add('fehler', 'T', `${nr}: Abspanen an der Kontur außen braucht einen Drehmeißel außen.`);
  if (inner && tool?.kind === 'drehen-innen') {
    const minBore = boringBarGeometry(tool.diameter ?? 8).minBore;
    if (s.XA < minBore - 1e-9) add('fehler', 'XA', `${nr}: ${tool.id} passt erst in eine Bohrung ab Ø ${fmt(minBore)}; XA ist der Ø der vorhandenen Bohrung.`);
  }
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  else if (tool && (s.F < tool.feedRange[0] || s.F > tool.feedRange[1])) add('warnung', 'F', `${nr}: F = ${fmt(s.F)} mm/U liegt außerhalb des Werkzeugbereichs.`);
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);
  if (s.machining === 'schruppen') {
    if (s.infeed <= 0) add('fehler', 'infeed', `${nr}: Die Zustellung D muss größer als 0 sein.`);
    else if (tool && s.infeed > tool.maxDepth + 1e-9) add('warnung', 'infeed', `${nr}: D = ${fmt(s.infeed)} mm ist für ${tool.id} zu viel (höchstens ${fmt(tool.maxDepth)} mm).`);
    if (s.UX < 0 || s.UZ < 0) add('fehler', 'UX', `${nr}: Aufmaße dürfen nicht negativ sein.`);
  }
  if (!ref) return;
  const contour = resolveContour(ref.X0, ref.Z0, ref.elements, inner);
  // Fehler in der Kontur meldet die Kontur selbst
  if (contour.error) return;
  for (const p of checkContour(contour, ref.elements, tool?.insertAngle ?? null, tool?.noseRadius ?? 0)) {
    add(p.severity, 'T', `${nr} (${ref.name}): ${p.message}`);
  }
  const highest = Math.max(...contour.points.map((p) => 2 * p.r));
  if (!inner && s.machining === 'schruppen' && s.XA < highest - 1e-6) add('hinweis', 'XA', `${nr}: XA ist kleiner als der größte Ø der Kontur (${fmt(highest)}); dort wird nichts geschruppt.`);
  const smallest = Math.min(...contour.points.map((p) => -2 * p.r));
  if (inner && s.machining === 'schruppen' && s.XA > smallest + 1e-6) add('hinweis', 'XA', `${nr}: Die Bohrung (XA) ist schon größer als der kleinste Ø der Kontur (${fmt(smallest)}); dort wird nichts geschruppt.`);
}

function validateKonturStechen(s: KonturStechenStep, index: number, steps: readonly ProgramStep[], tools: ToolCatalog, issues: Issue[]): void {
  const add = (severity: Severity, field: string | null, message: string) => issues.push({ severity, step: index, field, message });
  const nr = `Schritt ${index + 1}`;
  if (![s.F, s.speed, s.XA, s.infeed, s.UX, s.UZ].every(Number.isFinite)) {
    add('fehler', null, `${nr}: Alle Maße und Schnittwerte müssen gültige Zahlen sein.`);
    return;
  }
  const ref = contourFor(steps, index);
  if (!ref) add('fehler', null, `${nr}: Konturreferenz fehlt. Direkt darüber muss eine Kontur stehen (oder weitere Konturzyklen zu ihr).`);
  else if (ref.position === 'innen') add('fehler', null, `${nr}: Stechen an der Kontur geht nur außen; ${ref.name} liegt innen.`);
  const tool = tools.get(s.tool);
  if (!tool) add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  else if (tool.kind !== 'abstecher') add('fehler', 'T', `${nr}: Stechen an der Kontur braucht ein Stechwerkzeug.`);
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);
  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  else if (tool && (s.F < tool.feedRange[0] || s.F > tool.feedRange[1])) add('warnung', 'F', `${nr}: F = ${fmt(s.F)} mm/U liegt außerhalb des Werkzeugbereichs.`);
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);
  if (s.infeed < 0) add('fehler', 'infeed', `${nr}: Die Tiefe je Stich darf nicht negativ sein (0 = in einem Zug).`);
  if (s.UX < 0 || s.UZ < 0) add('fehler', 'UX', `${nr}: Aufmaße dürfen nicht negativ sein.`);
  if (!ref || ref.position === 'innen') return;
  const contour = resolveContour(ref.X0, ref.Z0, ref.elements);
  if (contour.error) return;
  const raw = s.XA / 2;
  const deep = contour.points.filter((p) => p.r < raw - 1e-6);
  if (deep.length === 0) {
    add('hinweis', 'XA', `${nr}: Die Kontur ${ref.name} liegt nirgends unter XA = Ø ${fmt(s.XA)}; da wird nichts gestochen.`);
    return;
  }
  const width = grooveOpening(contour.points, raw);
  if (tool?.kind === 'abstecher' && width !== null && tool.cuttingWidth > width + 1e-6) {
    add('fehler', 'T', `${nr}: ${tool.id} ist ${fmt(tool.cuttingWidth)} mm breit, die Nut am Grund nur ${fmt(width)} mm. Nimm ein schmaleres Stechwerkzeug.`);
  }
}

/** Breite einer Nut am Grund (Bereich, in dem die Kontur ihren kleinsten Radius hat); null = keine geschlossene Nut */
export function grooveOpening(points: readonly { z: number; r: number }[], raw: number): number | null {
  const lowest = Math.min(...points.map((p) => p.r));
  const bottom = points.filter((p) => p.r < lowest + 0.01);
  if (bottom.length === 0 || lowest >= raw) return null;
  return Math.max(...bottom.map((p) => p.z)) - Math.min(...bottom.map((p) => p.z));
}

function validateEdgeTreatments(edges: readonly EdgeTreatment[], count: number, index: number, issues: Issue[]): void {
  edges.slice(0, count).forEach((edge, edgeIndex) => {
    if (!Number.isFinite(edge.value) || edge.value < 0) {
      issues.push({
        severity: 'fehler',
        step: index,
        field: `edge${edgeIndex + 1}`,
        message: `Schritt ${index + 1}: Fase/Radius ${edgeIndex + 1} darf nicht negativ sein.`,
      });
    } else if (edge.mode === 'none' && edge.value !== 0) {
      issues.push({
        severity: 'fehler',
        step: index,
        field: `edge${edgeIndex + 1}`,
        message: `Schritt ${index + 1}: Für Fase/Radius ${edgeIndex + 1} erst Fase oder Radius auswählen.`,
      });
    }
  });
}

export function hasErrors(issues: readonly Issue[]): boolean {
  return issues.some((i) => i.severity === 'fehler');
}

/** Kurztext eines Schritts für den Arbeitsplan. */
export function describeStep(step: ProgramStep): string {
  if (step.kind === 'bohren') return 'Bohren mittig';
  if (step.kind === 'gewindebohren') return 'Gewinde mittig';
  if (step.kind === 'gewinde') return `Gewinde ${step.position === 'innen' ? 'innen' : 'außen'}`;
  if (step.kind === 'freistich') return step.form === 'DIN76' ? 'Freistich DIN 76' : `Freistich Form ${step.form}`;
  if (step.kind === 'kontur') return `Kontur ${step.name}${step.position === 'innen' ? ' innen' : ''}`;
  if (step.kind === 'konturabspanen') return `Abspanen Kontur ${step.machining === 'schruppen' ? '▽' : '▽▽▽'}`;
  if (step.kind === 'konturstechen') return `Stechen Kontur ${step.machining === 'schruppen' ? '▽' : '▽▽▽'}`;
  if (step.kind === 'stechen') return step.operation === 'abstechen' ? 'Abstechen' : `Einstechen ${grooveMachining(step).machining === 'schlichten' ? '▽▽▽' : '▽'}`;
  const symbol = step.machining === 'schruppen' ? '▽' : '▽▽▽';
  const dir = step.direction === 'laengs' ? 'längs' : 'plan';
  return `Abspanen ${symbol} ${step.position === 'innen' ? 'innen ' : ''}${dir}`;
}
