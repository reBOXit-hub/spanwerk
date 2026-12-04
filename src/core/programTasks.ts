import type { AbspanenStep, EdgeTreatment, Program, ProgramHeader, ProgramStep, StechenStep } from '../cnc/program';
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
  kind: 'plan' | 'laengs' | 'abstechen';
  machining: 'schruppen' | 'schlichten' | null;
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
  // Der Abstich-Zyklus hat seine eigene Maske: keine Auswahl Bearbeitung/Richtung
  if (task.kind === 'abstechen') return task.fields;
  const rough = task.machining === 'schruppen';
  const machining: FieldTask = { key: 'machining', label: 'Bearbeitung', value: task.machining ?? 'schruppen', why: rough ? 'erst grob, mit Aufmaß' : 'jetzt auf Fertigmaß', names: MACHINING_NAMES };
  const direction: FieldTask = { key: 'direction', label: 'Richtung', value: task.kind, why: task.kind === 'plan' ? 'die Stirnseite wird quer zur Achse bearbeitet' : 'der Mantel wird entlang der Achse bearbeitet', names: DIRECTION_NAMES };
  const before = task.fields.findIndex((f) => f.key === 'X0');
  return [...task.fields.slice(0, before), machining, direction, ...task.fields.slice(before)];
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
  if (step.kind === 'bohren') return { ...step };
  const { edges, ...rest } = step;
  const values: Record<string, string | number> = { ...rest };
  edges.forEach((e, i) => {
    values[`edge${i}Mode`] = e.mode === 'radius' ? 'radius' : 'chamfer';
    values[`edge${i}Value`] = e.mode === 'none' ? 0 : e.value;
  });
  return values;
}

function sameKind(step: ProgramStep, task: StepTask): boolean {
  if (task.kind === 'abstechen') return step.kind === 'stechen' && step.operation === 'abstechen';
  return step.kind === 'abspanen' && step.direction === task.kind && step.machining === task.machining;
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
 * Reihenfolge, die zählt: erst die Planfläche (schruppen, dann schlichten), danach längs (schruppen,
 * dann schlichten), abstechen zuletzt. Geplant wird zuerst, damit ein zu weit ausgespanntes Teil
 * erst auf Länge kommt, bevor der Längszyklus an der Stirnseite ansetzt.
 */
export function orderProblem(program: Program, task: ProgramTask): { later: number; earlier: number } | null {
  const places = task.steps.flatMap((t) => {
    const found = findStep(program, t);
    return found ? [{ t, index: found.index }] : [];
  });
  for (const a of places) {
    for (const b of places) {
      const before =
        (b.t.kind === 'abstechen' && a.t.kind !== 'abstechen') ||
        (a.t.kind === 'plan' && b.t.kind === 'laengs') ||
        (a.t.kind === b.t.kind && a.t.machining === 'schruppen' && b.t.machining === 'schlichten');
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
    if (t.kind === 'abstechen') {
      return { kind: 'stechen', operation: 'abstechen', tool: String(tool), edge: 1, F: get('F', 0.08), speedMode: mode, speed: get('speed', 150), X1: get('X1', 0), X2: get('X2', 0), Z0: get('Z0', 0), B: 0, XR: get('XR', 0), SR: get('SR', 0), edges: [edge(0), edge(1), none, none] } satisfies StechenStep;
    }
    return {
      kind: 'abspanen', tool: String(tool), edge: 1, F: get('F', 0.2), speedMode: mode, speed: get('speed', 200), machining: t.machining ?? 'schruppen', direction: t.kind,
      X0: get('X0', 0), Z0: get('Z0', 0), X1: get('X1', 0), Z1: get('Z1', 0), infeed: get('infeed', 0), UX: get('UX', 0), UZ: get('UZ', 0), edges: [edge(0), edge(1), edge(2)],
    } satisfies AbspanenStep;
  });
  return { name, header: { ...header, ...numbers } as ProgramHeader, steps };
}
