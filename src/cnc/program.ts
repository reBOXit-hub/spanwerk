import { formatDecimal } from '../core/decimal';
import { BAUER_DL180, type MachineData } from '../data/machines';
import { TOOL_CATALOG, type ToolCatalog } from '../data/tools';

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
export type CutDirection = 'laengs' | 'plan' | 'gerade' | 'abstechen';
export type SpeedMode = 'V' | 'S';

/**
 * Arbeitsschritt für Abspanen, eine Gerade oder den einfachen Abstich.
 * Zerspant wird das Rechteck zwischen Startpunkt (X0, Z0) und Endpunkt (X1, Z1).
 * Fertig ist danach: Ø X1 von Z0 bis Z1 und eine Planschulter bei Z1.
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
}

export type ProgramStep = AbspanenStep;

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
  if (h.ZA - h.ZI > machine.maxLength) head('fehler', 'ZI', `Das Rohteil ist zu lang für die Maschine (max. ${machine.maxLength} mm).`);

  program.steps.forEach((step, index) => {
    validateAbspanen(step, index, h, tools, issues);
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

  const tool = tools.get(s.tool);
  if (!tool) {
    add('fehler', 'T', `${nr}: Werkzeug „${s.tool}“ gibt es nicht.`);
  } else if (s.direction === 'abstechen' && tool.kind !== 'abstecher') {
    add('fehler', 'T', `${nr}: Für den Abstich brauchst du ein Abstechwerkzeug.`);
  } else if (s.direction !== 'abstechen' && tool.kind !== 'drehen-aussen') {
    add('fehler', 'T', `${nr}: „${s.tool}“ ist kein Außendrehmeißel. Dieser Zyklus braucht einen Drehmeißel.`);
  }
  if (s.edge !== 1) add('fehler', 'D', `${nr}: Das Werkzeug hat nur die Schneide D1.`);

  if (s.F <= 0) add('fehler', 'F', `${nr}: Der Vorschub F muss größer als 0 sein.`);
  else if (tool && (s.F < tool.feedRange[0] || s.F > tool.feedRange[1])) {
    add(
      'warnung',
      'F',
      `${nr}: F = ${fmt(s.F)} mm/U liegt außerhalb des Bereichs des Werkzeugs (${fmt(tool.feedRange[0])}–${fmt(tool.feedRange[1])} mm/U).`,
    );
  }
  if (s.speed <= 0) add('fehler', s.speedMode, `${nr}: ${s.speedMode} muss größer als 0 sein.`);

  if (s.direction === 'abstechen') {
    if (s.X0 <= 0) add('fehler', 'X0', `${nr}: X0 (Abstech-Ø) muss größer als 0 sein.`);
    if (s.X1 !== 0) add('fehler', 'X1', `${nr}: Der einfache Abstich läuft bis zur Drehmitte (X1 = 0).`);
  } else if (s.direction === 'gerade') {
    if (s.X0 === s.X1 && s.Z0 === s.Z1) add('fehler', 'X1', `${nr}: Gerade braucht zwei unterschiedliche Punkte.`);
  } else {
    if (s.X1 >= s.X0) {
      add('fehler', 'X1', `${nr}: X1 muss kleiner als X0 sein. X0 ist außen am Rohteil, X1 ist der Fertigdurchmesser.`);
    }
    if (s.Z1 >= s.Z0) {
      add('fehler', 'Z1', `${nr}: Z1 muss kleiner als Z0 sein. Das Werkstück liegt bei negativen Z-Werten.`);
    }
    if (s.direction === 'laengs' && s.X1 < 0) {
      add('fehler', 'X1', `${nr}: Beim Längsdrehen ist X1 ein Durchmesser und kann nicht negativ sein.`);
    }
  }
  if (s.Z1 < h.ZB) {
    add('warnung', 'Z1', `${nr}: Z1 liegt hinter der Bearbeitungsgrenze ZB = ${fmt(h.ZB)}. Dort droht das Futter.`);
  }

  if ((s.direction === 'laengs' || s.direction === 'plan') && s.machining === 'schruppen') {
    if (s.infeed <= 0) add('fehler', 'D', `${nr}: Die Zustellung D muss größer als 0 sein.`);
    else if (tool && s.infeed > tool.maxDepth) {
      add('warnung', 'D', `${nr}: D = ${fmt(s.infeed)} mm ist zu viel für ${tool.id} (max. ${fmt(tool.maxDepth)} mm).`);
    }
    if (s.UX < 0) add('fehler', 'UX', `${nr}: Das Schlichtaufmaß UX darf nicht negativ sein.`);
    if (s.UZ < 0) add('fehler', 'UZ', `${nr}: Das Schlichtaufmaß UZ darf nicht negativ sein.`);
  }
}

export function hasErrors(issues: readonly Issue[]): boolean {
  return issues.some((i) => i.severity === 'fehler');
}

/** Kurztext eines Schritts für den Arbeitsplan. */
export function describeStep(step: ProgramStep): string {
  if (step.direction === 'abstechen') return 'Abstechen bis Mitte';
  if (step.direction === 'gerade') return 'Gerade fahren';
  const symbol = step.machining === 'schruppen' ? '▽' : '▽▽▽';
  const dir = step.direction === 'laengs' ? 'längs' : 'plan';
  return `Abspanen ${symbol} ${dir}`;
}
