import type { AbspanenStep, BohrenStep, EdgeTreatment, FreistichStep, GewindeBohrenStep, GewindeStep, KonturAbspanenStep, KonturStechenStep, KonturStep, Program, ProgramHeader, ProgramStep, StechenStep } from '../cnc/program';
import type { ContourElement } from '../cnc/contour';
import { formatDecimal, parseDecimal } from './decimal';

/**
 * Programmieraufgaben des Tutorials: Was soll in welchem Feld stehen, und warum? Geprüft wird mit
 * Spielraum, nicht auf die Nachkommastelle.
 */
export interface FieldTask {
  key: string;
  /** Beschriftung in der Maske */
  label: string;
  value: number | string;
  /** erlaubter Bereich bei Zahlen; fehlt er, muss der Wert stimmen */
  min?: number;
  max?: number;
  /** Warum dieser Wert? Ein kurzer Satz ohne Punkt am Ende. */
  why: string;
  /** Anzeigenamen bei Auswahlfeldern */
  names?: Readonly<Record<string, string>>;
}

export interface StepTask {
  id: string;
  label: string;
  /** kontur = die Kontur selbst (Name, Startpunkt, Elemente), konturabspanen = Abspanen an ihr */
  kind: 'plan' | 'laengs' | 'abstechen' | 'einstechen' | 'bohren' | 'kontur' | 'konturabspanen' | 'konturstechen' | 'freistich' | 'gewinde' | 'gewindebohren';
  machining: 'schruppen' | 'schlichten' | null;
  /** Abspanen innen (Bohrstange); fehlt = außen */
  position?: 'innen';
  fields: readonly FieldTask[];
}

export interface ProgramTask {
  partId: string;
  /** Felder des Programmkopfs */
  header: readonly FieldTask[];
  steps: readonly StepTask[];
}

export interface Deviation {
  field: FieldTask;
  actual: string;
}

const fmt = (v: number) => formatDecimal(v, 3);

export function taskValue(f: FieldTask): string {
  return typeof f.value === 'number' ? fmt(f.value) : (f.names?.[f.value] ?? f.value);
}

const MACHINING_NAMES = { schruppen: '▽ Schruppen', schlichten: '▽▽▽ Schlichten' } as const;
const DIRECTION_NAMES = { laengs: 'längs', plan: 'plan' } as const;

/** Felder der Maske in ihrer Reihenfolge, samt Bearbeitung und Richtung */
export function maskFields(task: StepTask): readonly FieldTask[] {
  // Stechen, Bohren, Freistich und Gewinde haben eigene Masken: keine Auswahl Bearbeitung/Richtung
  if (task.kind === 'einstechen' && task.machining) {
    // Einstich: Bearbeitung steht hinter der Breite B
    const machining: FieldTask = { key: 'machining', label: 'Bearbeitung', value: task.machining, why: task.machining === 'schlichten' ? 'jetzt Wände und Grund auf Fertigmaß' : 'erst stechen, mit Aufmaß an Grund und Wänden', names: MACHINING_NAMES };
    const found = task.fields.findIndex((f) => f.key === 'infeed' || f.key === 'UX' || f.key === 'UZ');
    const before = found < 0 ? task.fields.length : found;
    return [...task.fields.slice(0, before), machining, ...task.fields.slice(before)];
  }
  if (task.kind === 'abstechen' || task.kind === 'einstechen' || task.kind === 'bohren' || task.kind === 'freistich' || task.kind === 'gewinde' || task.kind === 'gewindebohren' || task.kind === 'kontur') return task.fields;
  if (task.kind === 'konturabspanen' || task.kind === 'konturstechen') {
    const machining: FieldTask = { key: 'machining', label: 'Bearbeitung', value: task.machining ?? 'schruppen', why: task.machining === 'schlichten' ? 'jetzt entlang der Kontur auf Fertigmaß' : 'erst achsparallel grob, mit Aufmaß', names: MACHINING_NAMES };
    const found = task.fields.findIndex((f) => f.key === 'XA' || f.key === 'infeed');
    const before = found < 0 ? task.fields.length : found;
    return [...task.fields.slice(0, before), machining, ...task.fields.slice(before)];
  }
  const rough = task.machining === 'schruppen';
  const machining: FieldTask = { key: 'machining', label: 'Bearbeitung', value: task.machining ?? 'schruppen', why: rough ? 'erst grob, mit Aufmaß' : 'jetzt auf Fertigmaß', names: MACHINING_NAMES };
  const direction: FieldTask = { key: 'direction', label: 'Richtung', value: task.kind, why: task.kind === 'plan' ? 'die Stirnseite wird quer zur Achse bearbeitet' : 'der Mantel wird entlang der Achse bearbeitet', names: DIRECTION_NAMES };
  const before = task.fields.findIndex((f) => f.key === 'X0');
  const position: FieldTask[] = task.position === 'innen' ? [{ key: 'position', label: 'Lage', value: 'innen', why: 'gedreht wird in der Bohrung, mit der Bohrstange', names: { aussen: 'außen', innen: 'innen' } }] : [];
  return [...task.fields.slice(0, before), ...position, machining, direction, ...task.fields.slice(before)];
}

function fits(f: FieldTask, value: string | number | undefined): boolean {
  if (typeof f.value === 'string') return value === f.value;
  const n = typeof value === 'number' ? value : value === undefined ? null : parseDecimal(value);
  if (n === null || !Number.isFinite(n)) return false;
  return n >= (f.min ?? f.value) - 1e-6 && n <= (f.max ?? f.value) + 1e-6;
}

/** Abweichungen einer Eingabe (Maske) von der Aufgabe */
export function checkValues(fields: readonly FieldTask[], values: Readonly<Record<string, string | number | undefined>>): Deviation[] {
  return fields.filter((f) => !fits(f, values[f.key])).map((field) => {
    const v = values[field.key];
    return { field, actual: typeof v === 'number' ? fmt(v) : v ? (field.names?.[v] ?? v) : 'leer' };
  });
}

/** Werte eines fertigen Schritts mit denselben Namen wie in der Maske */
export function stepValues(step: ProgramStep): Record<string, string | number> {
  if (step.kind !== 'abspanen' && step.kind !== 'stechen') {
    const values: Record<string, string | number> = {};
    for (const [key, value] of Object.entries(step)) if (typeof value === 'string' || typeof value === 'number') values[key] = value;
    // Kontur: Elemente mit denselben Namen wie in der Maske (e1X, e2tValue …)
    if (step.kind === 'kontur') {
      values.position = step.position ?? 'aussen';
      step.elements.forEach((e, i) => {
        const k = i + 1;
        values[`e${k}kind`] = e.kind;
        if (e.X !== null) values[`e${k}X`] = e.X;
        if (e.Z !== null) values[`e${k}Z`] = e.Z;
        if (e.A !== null) values[`e${k}A`] = e.A;
        values[`e${k}R`] = e.R;
        values[`e${k}tMode`] = e.transition.mode === 'radius' ? 'radius' : 'chamfer';
        values[`e${k}tValue`] = e.transition.mode === 'none' ? 0 : e.transition.value;
      });
      values.elementCount = step.elements.length;
    }
    return values;
  }
  const { edges, ...rest } = step;
  const values: Record<string, string | number> = { ...rest };
  edges.forEach((e, i) => {
    values[`edge${i}Mode`] = e.mode === 'radius' ? 'radius' : 'chamfer';
    values[`edge${i}Value`] = e.mode === 'none' ? 0 : e.value;
  });
  return values;
}

function sameKind(step: ProgramStep, task: StepTask): boolean {
  if (task.kind === 'einstechen') {
    return step.kind === 'stechen' && step.operation === 'einstechen' && (task.machining === null || (step.machining ?? 'schruppen') === task.machining);
  }
  if (task.kind === 'abstechen') return step.kind === 'stechen' && step.operation === task.kind;
  if (task.kind === 'freistich' || task.kind === 'gewinde' || task.kind === 'gewindebohren') return step.kind === task.kind;
  if (task.kind === 'bohren') return step.kind === 'bohren' && step.tool === task.fields.find((f) => f.key === 'tool')?.value;
  if (task.kind === 'kontur') return step.kind === 'kontur';
  if (task.kind === 'konturabspanen' || task.kind === 'konturstechen') return step.kind === task.kind && step.machining === task.machining;
  const inner = (step.kind === 'abspanen' && step.position === 'innen') === (task.position === 'innen');
  return step.kind === 'abspanen' && inner && step.direction === task.kind && step.machining === task.machining;
}

/** Schritt des Programms, der am besten zur Aufgabe passt */
export function findStep(program: Program, task: StepTask): { index: number; deviations: Deviation[] } | null {
  let best: { index: number; deviations: Deviation[] } | null = null;
  program.steps.forEach((step, index) => {
    if (!sameKind(step, task)) return;
    const deviations = checkValues(task.fields, stepValues(step));
    if (!best || deviations.length < best.deviations.length) best = { index, deviations };
  });
  return best;
}

export function stepDone(program: Program, task: StepTask): boolean {
  return findStep(program, task)?.deviations.length === 0;
}

export function headerDeviations(program: Program, task: ProgramTask): Deviation[] {
  return checkValues(task.header, program.header as unknown as Record<string, string | number>);
}

/** Schritte, die in dieser Aufgabe nichts zu suchen haben (Zeilenindex) */
export function extraSteps(program: Program, task: ProgramTask): number[] {
  const used = new Set(task.steps.map((t) => findStep(program, t)?.index));
  return program.steps.map((_, i) => i).filter((i) => !used.has(i));
}

/**
 * Reihenfolge, die zählt: erst schruppen, die Planfläche vor dem Mantel (ein zu weit ausgespanntes Teil
 * kommt so erst auf Länge, bevor längs geschruppt wird), dann schlichten in beliebiger Folge, abstechen
 * zuletzt. Bohren nach dem Planen, innen drehen nach dem Bohren.
 */
export function orderProblem(program: Program, task: ProgramTask): { later: number; earlier: number } | null {
  const places = task.steps.flatMap((t) => {
    const found = findStep(program, t);
    return found ? [{ t, index: found.index }] : [];
  });
  for (const a of places) {
    for (const b of places) {
      const inner = (t: StepTask) => t.position === 'innen';
      // außen gedreht: plan, längs oder Kontur
      const outer = (t: StepTask) => (t.kind === 'plan' || t.kind === 'laengs' || t.kind === 'konturabspanen') && !inner(t);
      const before =
        // erst die Kontur, dann die Zyklen, die sich auf sie beziehen
        (a.t.kind === 'kontur' && (b.t.kind === 'konturabspanen' || b.t.kind === 'konturstechen')) ||
        (a.t.kind === 'konturstechen' && a.t.machining === 'schruppen' && b.t.kind === 'konturstechen' && b.t.machining === 'schlichten') ||
        (a.t.kind === 'einstechen' && a.t.machining === 'schruppen' && b.t.kind === 'einstechen' && b.t.machining === 'schlichten') ||
        (b.t.kind === 'abstechen' && a.t.kind !== 'abstechen') ||
        // beim Schruppen die Planfläche vor dem Mantel
        (a.t.kind === 'plan' && a.t.machining === 'schruppen' && outer(b.t) && b.t.kind !== 'plan' && b.t.machining === 'schruppen') ||
        // erst alles schruppen, dann schlichten (die Schlichtschnitte in beliebiger Folge)
        (outer(a.t) && outer(b.t) && a.t.machining === 'schruppen' && b.t.machining === 'schlichten') ||
        // gebohrt wird auf der Planfläche, innen gedreht in der Bohrung
        (a.t.kind === 'plan' && b.t.kind === 'bohren') ||
        (a.t.kind === 'bohren' && inner(b.t)) ||
        // erst das Kernloch, dann der Gewindebohrer; die Kontur innen setzt die Bohrung voraus
        (a.t.kind === 'bohren' && (b.t.kind === 'gewindebohren' || b.t.kind === 'kontur' || b.t.kind === 'konturabspanen')) ||
        (a.t.kind === 'konturabspanen' && a.t.machining === 'schruppen' && b.t.kind === 'konturabspanen' && b.t.machining === 'schlichten') ||
        (inner(a.t) && inner(b.t) && a.t.machining === 'schruppen' && b.t.machining === 'schlichten') ||
        // Nut, Freistich und Gewinde kommen auf die fertig gedrehte Fläche, das Gewinde endet im Freistich
        (outer(a.t) && (b.t.kind === 'einstechen' || b.t.kind === 'freistich' || b.t.kind === 'gewinde')) ||
        (a.t.kind === 'freistich' && b.t.kind === 'gewinde');
      if (before && a.index > b.index) return { earlier: a.index, later: b.index };
    }
  }
  return null;
}

/** Alle Schritte da, passend, in sinnvoller Reihenfolge und keiner zu viel? */
export function programDone(program: Program, task: ProgramTask): boolean {
  return headerDeviations(program, task).length === 0 && task.steps.every((t) => stepDone(program, t)) && orderProblem(program, task) === null && extraSteps(program, task).length === 0;
}

/** Ein Satz zur ersten Abweichung; exact nennt den Wert */
export function describeDeviation(d: Deviation, exact: boolean): string {
  const { field } = d;
  return exact ? `${field.label} steht auf ${d.actual}, gebraucht wird ${taskValue(field)}: ${field.why}.` : `${field.label} passt noch nicht: ${field.why}.`;
}

/** Feld in der Maske zu einer Abweichung (für die Markierung) */
export function fieldMark(d: Deviation): string {
  return `field:${d.field.key}`;
}

/** Musterprogramm aus der Aufgabe (für Tests und als Vorlage) */
export function buildProgram(name: string, header: ProgramHeader, task: ProgramTask): Program {
  const numbers = Object.fromEntries(task.header.map((f) => [f.key, f.value]));
  const none: EdgeTreatment = { mode: 'none', value: 0 };
  const steps = task.steps.map((t): ProgramStep => {
    const get = (key: string, fallback: number) => {
      const v = t.fields.find((f) => f.key === key)?.value;
      return typeof v === 'number' ? v : fallback;
    };
    const tool = t.fields.find((f) => f.key === 'tool')?.value;
    const mode = t.fields.find((f) => f.key === 'speedMode')?.value === 'S' ? 'S' : 'V';
    const edge = (i: number): EdgeTreatment => {
      const value = get(`edge${i}Value`, 0);
      return value > 0 ? { mode: t.fields.find((f) => f.key === `edge${i}Mode`)?.value === 'radius' ? 'radius' : 'chamfer', value } : none;
    };
    if (t.kind === 'bohren') {
      const text = (key: string, fallback: string) => String(t.fields.find((f) => f.key === key)?.value ?? fallback);
      return {
        kind: 'bohren', operation: 'mittig', tool: String(tool), edge: 1, F: get('F', 0.1), speedMode: mode, speed: get('speed', 25), Z0: get('Z0', 0),
        depthMode: text('depthMode', 'tiefe') === 'durchmesser' ? 'durchmesser' : 'tiefe', depthRef: text('depthRef', 'spitze') === 'schaft' ? 'schaft' : 'spitze',
        Z1: get('Z1', -10), diameter: get('diameter', 0), infeed: get('infeed', 0), peck: text('peck', 'entspaenen') === 'spanbruch' ? 'spanbruch' : 'entspaenen',
      } satisfies BohrenStep;
    }
    if (t.kind === 'kontur') {
      const count = get('elementCount', 0);
      const elements: ContourElement[] = Array.from({ length: count }, (_, i) => {
        const k = i + 1;
        const field = (key: string) => t.fields.find((f) => f.key === `e${k}${key}`)?.value;
        const n = (key: string): number | null => (typeof field(key) === 'number' ? (field(key) as number) : null);
        const value = n('tValue') ?? 0;
        return {
          kind: (field('kind') as ContourElement['kind'] | undefined) ?? 'gerade', X: n('X'), Z: n('Z'), A: n('A'), R: n('R') ?? 0,
          transition: value > 0 ? { mode: field('tMode') === 'radius' ? 'radius' : 'chamfer', value } : none,
        };
      });
      const name = t.fields.find((f) => f.key === 'name')?.value;
      return {
        kind: 'kontur', name: typeof name === 'string' ? name : 'KONTUR_1', ...(t.position === 'innen' ? { position: 'innen' as const } : {}),
        X0: get('X0', 0), Z0: get('Z0', 0), elements,
      } satisfies KonturStep;
    }
    if (t.kind === 'konturstechen') {
      return {
        kind: 'konturstechen', tool: String(tool), edge: 1, F: get('F', 0.08), speedMode: mode, speed: get('speed', 120), machining: t.machining ?? 'schruppen',
        XA: get('XA', header.XA), infeed: get('infeed', 0), UX: get('UX', 0.1), UZ: get('UZ', 0.1),
      } satisfies KonturStechenStep;
    }
    if (t.kind === 'konturabspanen') {
      return {
        kind: 'konturabspanen', tool: String(tool), edge: 1, F: get('F', 0.2), speedMode: mode, speed: get('speed', 200), machining: t.machining ?? 'schruppen',
        XA: get('XA', header.XA), infeed: get('infeed', 1.5), UX: get('UX', 0.2), UZ: get('UZ', 0.1),
      } satisfies KonturAbspanenStep;
    }
    if (t.kind === 'einstechen') {
      return {
        kind: 'stechen', operation: 'einstechen', tool: String(tool), edge: 1, F: get('F', 0.12), speedMode: mode, speed: get('speed', 1200), X1: get('X1', 0), X2: get('X2', 0), Z0: get('Z0', 0), B: get('B', 3), XR: 0, SR: 0,
        edges: [edge(0), edge(1), edge(2), edge(3)], machining: t.machining ?? 'schruppen', infeed: get('infeed', 0), UX: get('UX', 0), UZ: get('UZ', 0),
      } satisfies StechenStep;
    }
    if (t.kind === 'freistich') {
      const form = t.fields.find((f) => f.key === 'form')?.value;
      return { kind: 'freistich', form: form === 'E' || form === 'F' ? form : 'DIN76', tool: String(tool), edge: 1, F: get('F', 0.08), speedMode: mode, speed: get('speed', 180), X0: get('X0', 0), Z0: get('Z0', 0), P: get('P', 0), machining: t.machining ?? 'schlichten', infeed: get('infeed', 0.5), U: get('U', 0.2) } satisfies FreistichStep;
    }
    if (t.kind === 'gewindebohren') {
      const P = get('P', 1.25);
      return { kind: 'gewindebohren', tool: String(tool), edge: 1, speedMode: 'S', speed: get('speed', 400), P, F: P, Z0: get('Z0', 0), Z1: get('Z1', -10) } satisfies GewindeBohrenStep;
    }
    if (t.kind === 'gewinde') {
      const P = get('P', 1.5);
      return {
        kind: 'gewinde', position: 'aussen', tool: String(tool), edge: 1, speedMode: 'S', speed: get('speed', 800), P, F: P, X0: get('X0', 0), Z0: get('Z0', 0), Z1: get('Z1', 0),
        H1: get('H1', 0), cuts: get('cuts', 8), infeedMode: t.fields.find((f) => f.key === 'infeedMode')?.value === 'linear' ? 'linear' : 'degressiv', idle: get('idle', 1),
      } satisfies GewindeStep;
    }
    if (t.kind === 'abstechen') {
      return { kind: 'stechen', operation: 'abstechen', tool: String(tool), edge: 1, F: get('F', 0.08), speedMode: mode, speed: get('speed', 150), X1: get('X1', 0), X2: get('X2', 0), Z0: get('Z0', 0), B: 0, XR: get('XR', 0), SR: get('SR', 0), edges: [edge(0), edge(1), none, none] } satisfies StechenStep;
    }
    return {
      kind: 'abspanen', tool: String(tool), edge: 1, F: get('F', 0.2), speedMode: mode, speed: get('speed', 200), machining: t.machining ?? 'schruppen', direction: t.kind,
      ...(t.position === 'innen' ? { position: 'innen' as const } : {}),
      X0: get('X0', 0), Z0: get('Z0', 0), X1: get('X1', 0), Z1: get('Z1', 0), infeed: get('infeed', 0), UX: get('UX', 0), UZ: get('UZ', 0), edges: [edge(0), edge(1), edge(2)],
    } satisfies AbspanenStep;
  });
  return { name, header: { ...header, ...numbers } as ProgramHeader, steps };
}
