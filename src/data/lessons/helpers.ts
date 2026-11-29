import { PROBE } from '../../cnc/machineSession';
import { findTool } from '../../cnc/toolTable';
import type { Order } from '../../core/orders';
import { checkValues, describeDeviation, fieldMark, findStep, headerDeviations, maskFields, programDone, stepDone, taskValue, type Deviation, type ProgramTask, type StepTask } from '../../core/programTasks';
import type { LessonStep, StepContext } from '../../core/tutorial';
import type { MechanicId } from '../mechanics';

/** Bausteine für die Lektionen: häufige Prüfungen und fertige Schritte fürs Programmieren. */

export const TOOLS = ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3'] as const;

export const atControl = (c: StepContext) => c.ui.place === 'steuerung';
export const atMachine = (c: StepContext) => c.ui.place === 'steuerung' && c.ui.control?.mode === 'machine';
export const inJog = (c: StepContext) => atMachine(c) && c.game.session.mode === 'JOG';
export const inAuto = (c: StepContext) => atMachine(c) && c.game.session.mode === 'AUTO';
export const clamped = (c: StepContext) => c.game.session.clamp !== null && !c.game.session.clamp.remainder;
export const measured = (c: StepContext, id: string) => findTool(c.game.session.toolTable, id)?.measured === true;
export const allMeasured = (c: StepContext) => TOOLS.every((id) => measured(c, id));
export const doorShut = (c: StepContext) => c.game.session.door === 'zu';

/** Liegt das richtige Programm auf der Steuerung? */
export const onPart = (c: StepContext, partId: string) => c.game.library.partId === partId;

const hasCutoff = (c: StepContext) => c.game.library.program.steps.some((s) => s.kind === 'stechen' && s.operation === 'abstechen');

/** Eigenes Programm für diese Zeichnung; second = für die zweite Spannung (ohne Abstich) */
export function ownProgram(c: StepContext, partId: string, second = false): boolean {
  const file = c.game.library.managerPrograms.find((f) => f.id === c.game.library.activeProgramId);
  if (!file || !onPart(c, partId)) return false;
  return second ? !hasCutoff(c) && c.game.library.activeProgramId !== firstProgramId(c, partId) : true;
}

/** Programm mit Abstich zu diesem Teil (die erste Spannung) */
export function firstProgramId(c: StepContext, partId: string): string | null {
  const file = c.game.library.managerPrograms.find((f) => f.partId === partId && f.program.steps.some((s) => s.kind === 'stechen' && s.operation === 'abstechen'));
  return file?.id ?? null;
}

export const activeProgram = (c: StepContext) => c.game.library.program;

/** Auftrag, an dem gerade geübt wird */
export function practiceOrder(c: StepContext): Order | undefined {
  const id = c.game.tutorial.order;
  return id === null ? undefined : c.game.orders.find(id);
}

/** Im OFS-Fenster gewähltes Werkzeug */
export function offsetTool(c: StepContext): string | null {
  const row = c.ui.control?.offset?.row ?? '';
  if (row.startsWith('M:')) return row.slice(2);
  return row.startsWith('P') ? (c.game.session.toolTable.slots[Number(row.slice(1)) - 1] ?? null) : null;
}

/** Programm der zweiten Spannung zu diesem Teil (ohne Abstich, mit Zyklen) */
export function secondProgramId(c: StepContext, partId: string): string | null {
  const file = c.game.library.managerPrograms.find((f) => f.partId === partId && f.program.steps.length > 0 && !f.program.steps.some((s) => s.kind === 'stechen' && s.operation === 'abstechen') && !f.folder.endsWith('/Muster'));
  return file?.id ?? null;
}

const mm = (v: number) => `${Math.max(1, Math.round(v))} mm`;

/** Nächste Bewegung, um die Schneide vor die Planfläche zu bringen (null = steht richtig) */
export function faceMove(c: StepContext): { text: string; key: string } | null {
  const g = c.game.session.realGap();
  if (!g) return null;
  if (g.Z < 0.3 && g.X < 2) return { text: 'Du bist schon neben dem Teil. Fahr mit +Z wieder davor.', key: 'panel:+Z' };
  if (g.Z > 18) return { text: `Noch ${mm(g.Z)} bis zur Planfläche: weiter mit −Z.`, key: 'panel:−Z' };
  if (g.Z < 0.3) return { text: 'Fahr mit +Z ein Stück vor das Teil.', key: 'panel:+Z' };
  return g.X > -4 ? { text: 'Jetzt mit −X nach unten, bis die Schneide vor der Stirnfläche steht.', key: 'panel:−X' } : null;
}

/** Nächste Bewegung beim Antasten am Messtaster */
export function probeMove(c: StepContext): { text: string; key: string } | null {
  const s = c.game.session;
  const nose = s.noseCenter();
  if (!nose || !s.probeOut) return null;
  const rho = s.tool?.noseRadius ?? 0;
  const tip = { z: nose.z - rho, r: nose.r - rho };
  const middle = (PROBE.zMin + PROBE.zMax) / 2;
  if (!s.probeTouched.X) {
    if (tip.r < PROBE.rMax + 1 && Math.abs(tip.z - middle) > 3) return { text: 'Erst mit +X höher fahren, sonst stößt du seitlich an den Taster.', key: 'panel:+X' };
    if (tip.z - middle > 3) return { text: `Noch ${mm(tip.z - middle)} mit −Z, dann stehst du über dem Taster.`, key: 'panel:−Z' };
    if (tip.z - middle < -3) return { text: `Etwas zu weit links: ${mm(middle - tip.z)} mit +Z zurück.`, key: 'panel:+Z' };
    return { text: `Genau drüber! Jetzt langsam mit −X nach unten, noch ${mm(tip.r - PROBE.rMax)}.`, key: 'panel:−X' };
  }
  if (s.probeTouched.Z) return null;
  if (tip.z >= PROBE.zMax - 0.2 && tip.r <= PROBE.rMax - 1.5) return { text: `Und jetzt langsam mit −Z an die Seite, noch ${mm(tip.z - PROBE.zMax)}.`, key: 'panel:−Z' };
  if (tip.z < PROBE.zMax + 4) return tip.r < PROBE.rMax + 1 ? { text: 'X sitzt. Heb mit +X ein Stück ab.', key: 'panel:+X' } : { text: 'Jetzt mit +Z rechts neben den Taster.', key: 'panel:+Z' };
  return { text: `Mit −X auf die Höhe des Tasters, noch ${mm(tip.r - PROBE.rMax + 3)}.`, key: 'panel:−X' };
}

// ------------------------------------------------------------------ Programmkopf und Zyklen

/** Wohin im Arbeitsplan geklickt werden muss, um diesen Zyklus anzulegen oder zu ändern */
function cycleMarks(c: StepContext, task: StepTask): readonly string[] {
  const control = c.ui.control;
  if (!control) return [];
  if (control.mode === 'mask' && control.mask) {
    if (control.mask.picker) return [`text:${String(task.fields[0]?.value ?? '')}`, 'soft:Übernehmen'];
    const wrong = maskDeviations(c, task);
    if (wrong === null) return ['soft:Abbrechen'];
    return wrong.length > 0 ? [fieldMark(wrong[0]!)] : ['soft:Übernehmen'];
  }
  if (control.mode !== 'plan') return [];
  const found = findStep(activeProgram(c), task);
  if (found) return [`row:N${found.index + 1}`, 'soft:Ändern'];
  return control.menu === 'main' ? ['soft:Drehen'] : [task.kind === 'abstechen' ? 'soft:Stechen' : 'soft:Abspannen'];
}

/** Abweichungen in der offenen Maske; null = falsche Maske offen */
function maskDeviations(c: StepContext, task: StepTask): Deviation[] | null {
  const mask = c.ui.control?.mask;
  if (!mask || mask.context !== 'step') return null;
  if ((mask.kind === 'stechen') !== (task.kind === 'abstechen')) return null;
  return checkValues(maskFields(task), mask.draft);
}

export function cycleAdvice(c: StepContext, task: StepTask, exact: boolean): string | null {
  const control = c.ui.control;
  if (control?.mode === 'mask') {
    if (!exact) return null;
    const wrong = maskDeviations(c, task);
    if (wrong === null) return 'Das ist eine andere Maske. Brich sie mit Esc ab.';
    if (wrong.length === 0) return 'Alles eingetragen: Drück „Übernehmen“.';
    return `Nächstes Feld: ${describeDeviation(wrong[0]!, true)}`;
  }
  const found = findStep(activeProgram(c), task);
  if (!found || found.deviations.length === 0) return null;
  return `In N${found.index + 1}: ${describeDeviation(found.deviations[0]!, exact)}`;
}

/** „X0 (Start-Ø)“ → „X0“; das zweite D der Maske bleibt ausgeschrieben */
const shortLabel = (label: string) => (label.startsWith('D (') ? 'D Zustellung' : label.replace(/ \(.*\)$/, ''));

/** Werte zum Eintragen; was der Zyklus vorgibt, steht mit dabei */
export function cycleValues(task: StepTask): readonly (readonly [string, string])[] {
  return maskFields(task).filter((f) => f.key !== 'speedMode' && f.key !== 'edge0Mode').map((f) => [shortLabel(f.label), taskValue(f)] as const);
}

/** Schritt „Zyklus anlegen“ */
export function cycleStep(program: ProgramTask, index: number, text: { goal?: string; voll: string; normal?: string; tip?: string; teaches?: readonly MechanicId[] }): LessonStep {
  const task = program.steps[index]!;
  return {
    id: `zyklus-${program.partId}-${index + 1}`,
    goal: text.goal ?? `Zyklus „${task.label}“ anlegen`,
    voll: text.voll,
    ...(text.normal ? { normal: text.normal } : {}),
    ...(text.tip ? { tip: text.tip } : {}),
    place: 'programm',
    values: () => cycleValues(task),
    advice: (c, exact) => cycleAdvice(c, task, exact),
    marks: (c) => cycleMarks(c, task),
    done: (c) => onPart(c, program.partId) && c.ui.control?.mode !== 'mask' && stepDone(activeProgram(c), task),
    ...(text.teaches ? { teaches: text.teaches } : {}),
  };
}

/** Schritt „Programmkopf prüfen“: Maske öffnen, Werte ansehen, übernehmen */
export function headerStep(program: ProgramTask, id: string, text: { voll: string; normal?: string; tip?: string; teaches?: readonly MechanicId[] }): LessonStep {
  return {
    id,
    goal: 'Programmkopf prüfen und übernehmen',
    voll: text.voll,
    ...(text.normal ? { normal: text.normal } : {}),
    ...(text.tip ? { tip: text.tip } : {}),
    place: 'programm',
    values: () => program.header.map((f) => [shortLabel(f.label), taskValue(f)] as const),
    advice: (c, exact) => {
      const mask = c.ui.control?.mask;
      if (mask?.context === 'kopf') {
        const wrong = checkValues(program.header, mask.draft);
        if (wrong.length > 0) return exact ? `Nächstes Feld: ${describeDeviation(wrong[0]!, true)}` : null;
        return exact ? 'Alles richtig: Drück „Übernehmen“.' : null;
      }
      const wrong = headerDeviations(activeProgram(c), program);
      return wrong.length > 0 && c.since('kopf-ok') > 0 ? describeDeviation(wrong[0]!, exact) : null;
    },
    marks: (c) => {
      const mask = c.ui.control?.mask;
      if (mask?.context === 'kopf') {
        const wrong = checkValues(program.header, mask.draft);
        return wrong.length > 0 ? [fieldMark(wrong[0]!)] : ['soft:Übernehmen'];
      }
      return c.ui.control?.mode === 'plan' ? ['row:P', 'soft:Ändern'] : ['soft:Abbrechen'];
    },
    done: (c) => onPart(c, program.partId) && c.since('kopf-ok') > 0 && headerDeviations(activeProgram(c), program).length === 0,
    ...(text.teaches ? { teaches: text.teaches } : {}),
  };
}

/** Was am ganzen Programm noch fehlt (wenn der Spieler selbst schreibt) */
export function programAdvice(c: StepContext, task: ProgramTask, exact: boolean): string | null {
  if (!onPart(c, task.partId)) return null;
  const program = activeProgram(c);
  const mask = c.ui.control?.mask;
  if (mask?.context === 'step') {
    const step = task.steps.find((t) => checkValues(maskFields(t).filter((f) => f.key === 'machining' || f.key === 'direction' || f.key === 'operation'), mask.draft).length === 0);
    if (!step || !exact) return null;
    const wrong = maskDeviations(c, step);
    return wrong && wrong.length > 0 ? `${step.label}: ${describeDeviation(wrong[0]!, true)}` : 'Alles eingetragen: Drück „Übernehmen“.';
  }
  if (mask) return null;
  const head = headerDeviations(program, task);
  if (head.length > 0) return `Programmkopf: ${describeDeviation(head[0]!, exact)}`;
  for (const t of task.steps) {
    const found = findStep(program, t);
    if (!found) return exact ? `Es fehlt noch: ${t.label}.` : 'Es fehlt noch ein Zyklus. Vergleich mit dem letzten Programm.';
    if (found.deviations.length > 0) return `In N${found.index + 1} (${t.label}): ${describeDeviation(found.deviations[0]!, exact)}`;
  }
  return programDone(program, task) ? null : 'Die Reihenfolge stimmt nicht: erst schruppen, dann schlichten, zuletzt abstechen.';
}

/** Markierung zum ersten Fehler im ganzen Programm */
export function programMarks(c: StepContext, task: ProgramTask): readonly string[] {
  const control = c.ui.control;
  if (!control || !onPart(c, task.partId)) return [];
  const program = activeProgram(c);
  if (control.mask?.context === 'kopf') {
    const wrong = checkValues(task.header, control.mask.draft);
    return wrong.length > 0 ? [fieldMark(wrong[0]!)] : ['soft:Übernehmen'];
  }
  if (control.mask) {
    const mask = control.mask;
    const step = task.steps.find((t) => checkValues(maskFields(t).filter((f) => f.key === 'machining' || f.key === 'direction' || f.key === 'operation'), mask.draft).length === 0);
    const wrong = step ? maskDeviations(c, step) : null;
    return wrong && wrong.length > 0 ? [fieldMark(wrong[0]!)] : ['soft:Übernehmen'];
  }
  if (control.mode !== 'plan') return [];
  if (headerDeviations(program, task).length > 0) return ['row:P', 'soft:Ändern'];
  for (const t of task.steps) {
    const found = findStep(program, t);
    if (found && found.deviations.length > 0) return [`row:N${found.index + 1}`, 'soft:Ändern'];
    if (!found) return control.menu === 'main' ? ['soft:Drehen', 'soft:Einfügen'] : [t.kind === 'abstechen' ? 'soft:Stechen' : 'soft:Abspannen'];
  }
  return [];
}

/** Alle Werte eines Programms als Tabelle */
export function programValues(task: ProgramTask): readonly (readonly [string, string])[] {
  return task.steps.map((t) => {
    const main = t.fields.filter((f) => ['X0', 'Z0', 'X1', 'X2', 'Z1', 'edge0Value'].includes(f.key)).map((f) => `${f.key === 'edge0Value' ? 'Fase' : f.key} ${taskValue(f)}`);
    return [t.label, main.join(' · ')] as const;
  });
}

/** Wo „Neu“ im Programm-Manager gerade steht: passende Markierungen */
export function newProgramMarks(c: StepContext, partName: string, folder = 'Tutorials'): readonly string[] {
  const control = c.ui.control;
  if (!control) return [];
  if (control.mode !== 'manager') return ['mode:PM'];
  const m = control.manager;
  if (!m || !m.form) return ['soft:Neu'];
  if (m.directory) return [`text:${partName}||text:${folder}`, 'soft:Übernehmen'];
  return m.partId ? ['sel:.dt-manager-form input', 'soft:Übernehmen'] : ['sel:.dt-manager-form .dt-tool-button'];
}
