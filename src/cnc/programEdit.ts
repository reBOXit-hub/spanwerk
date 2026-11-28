import type { ProgramStep } from './program';

/**
 * Bearbeiten des Arbeitsplans: Markieren, Kopieren, Ausschneiden, Einfügen, Löschen.
 * Wie an der Steuerung wird ein zusammenhängender Bereich markiert: vom
 * Startpunkt der Markierung (Anker) bis zur aktuellen Cursorzeile.
 */

/**
 * Indizes der markierten Schritte. Anker und Cursor dürfen auch auf
 * Programmkopf (−1) oder Programmende (= Anzahl) stehen; markiert werden nur Schritte.
 */
export function markedRange(anchor: number, cursor: number, stepCount: number): number[] {
  const from = Math.max(0, Math.min(anchor, cursor));
  const to = Math.min(stepCount - 1, Math.max(anchor, cursor));
  const result: number[] = [];
  for (let i = from; i <= to; i++) result.push(i);
  return result;
}

/** Unabhängige Kopie eines Schritts (spätere Änderungen wirken nicht aufs Original). */
export function cloneStep(step: ProgramStep): ProgramStep {
  return { ...step };
}

/** Kopiert die Schritte mit den angegebenen Indizes in der Reihenfolge des Programms. */
export function copySteps(steps: readonly ProgramStep[], indices: readonly number[]): ProgramStep[] {
  return [...new Set(indices)]
    .sort((a, b) => a - b)
    .map((i) => steps[i])
    .filter((s): s is ProgramStep => s !== undefined)
    .map(cloneStep);
}

/** Neue Schrittliste ohne die angegebenen Indizes. */
export function removeSteps(steps: readonly ProgramStep[], indices: readonly number[]): ProgramStep[] {
  const drop = new Set(indices);
  return steps.filter((_, i) => !drop.has(i));
}

/** Neue Schrittliste, in die `insert` ab Position `at` eingefügt ist (Kopien). */
export function insertSteps(steps: readonly ProgramStep[], at: number, insert: readonly ProgramStep[]): ProgramStep[] {
  const pos = Math.min(Math.max(at, 0), steps.length);
  return [...steps.slice(0, pos), ...insert.map(cloneStep), ...steps.slice(pos)];
}
