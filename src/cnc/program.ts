import { formatDecimal } from '../core/decimal';
import { BAUER_DL180, JAW_DEPTH, type MachineData } from '../data/machines';
import { edgeCorners } from './edges';
import { boringBarGeometry, isDrillKind, TOOL_CATALOG, type ToolCatalog, type ToolData } from '../data/tools';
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

export type ProgramStep = AbspanenStep | StechenStep | BohrenStep;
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
    B: operation === 'einstechen' ? 3 : 0,
    XR: operation === 'abstechen' ? 3 : 0,
    SR: operation === 'abstechen' ? 500 : 0,
    edges: [
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
      { mode: 'none', value: 0 },
    ],
  };
}

/** Ein neuer Bohrschritt mit Startwerten: Spiralbohrer Ø 8, 20 mm tief, 5 mm je Zustellung. */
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
    if (s.B <= 0) add('fehler', 'B', `${nr}: Die Einstichbreite B muss größer als 0 sein.`);
    if (tool && s.B < tool.cuttingWidth) {
      add('fehler', 'B', `${nr}: B = ${fmt(s.B)} mm ist schmaler als die ${fmt(tool.cuttingWidth)}-mm-Schneide.`);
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
  if (step.kind === 'stechen') return step.operation === 'abstechen' ? 'Abstechen' : 'Einstechen';
  const symbol = step.machining === 'schruppen' ? '▽' : '▽▽▽';
  const dir = step.direction === 'laengs' ? 'längs' : 'plan';
  return `Abspanen ${symbol} ${step.position === 'innen' ? 'innen ' : ''}${dir}`;
}
