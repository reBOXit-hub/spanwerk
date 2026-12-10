import { partProblems } from '../../cnc/inspection';
import { findTool } from '../../cnc/toolTable';
import type { Order } from '../../core/orders';
import { formatDecimal } from '../../core/decimal';
import { checkValues, describeDeviation, extraSteps, fieldMark, findStep, headerDeviations, maskFields, orderProblem, programDone, stepDone, taskValue, type Deviation, type ProgramTask, type StepTask } from '../../core/programTasks';
import { LEAVE, type LessonStep, type MoveArrow, type StepContext } from '../../core/tutorial';
import type { MechanicId } from '../mechanics';
import { findPart } from '../parts';
import { findProduct } from '../toolShop';
import { findMaterial } from '../materials';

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

/** Werkzeuge, die ein Programm braucht */
export function taskTools(task: ProgramTask): string[] {
  return [...new Set(task.steps.flatMap((t) => t.fields.filter((f) => f.key === 'tool').map((f) => String(f.value))))];
}

/** Werkzeuge, die man hat, die aber noch im Werkzeugwagen liegen */
function unloaded(c: StepContext, ids: readonly string[]): string[] {
  const table = c.game.session.toolTable;
  return ids.filter((id) => findTool(table, id) && !table.slots.includes(id));
}

/**
 * Fehlt ein Werkzeug im Revolver, zeigt Heinz, wie es unter OFS geladen wird. Wählen kann man es im Zyklus
 * auch so, aber in AUTO hält das Programm beim Werkzeugwechsel an. Ist schon alles geladen, wird der Schritt
 * ohne Worte übergangen.
 */
export function loadToolsStep(ids: readonly string[]): LessonStep {
  const first = (c: StepContext) => unloaded(c, ids)[0] ?? '';
  return {
    id: 'werkzeuge-laden', goal: 'Lade die fehlenden Werkzeuge in den Revolver', place: 'offset', teaches: ['ofs'], quiet: true,
    voll: (c) => {
      const list = unloaded(c, ids);
      return `${list.length > 0 ? list.join(' und ') : 'Ein Werkzeug'} ${list.length > 1 ? 'liegen' : 'liegt'} noch im Werkzeugwagen. Im Programm kannst du ${list.length > 1 ? 'sie' : 'es'} wählen, aber in AUTO hält die Maschine beim Werkzeugwechsel an. Darum gleich laden: OFS, Reiter „Werkzeugliste“, Werkzeug wählen, „Laden“, freien Platz, „Hier laden“.`;
    },
    normal: 'OFS → Werkzeugliste: Werkzeug wählen, „Laden“, freien Platz, „Hier laden“.',
    advice: (c) => {
      const table = c.game.session.toolTable;
      if (!table.slots.includes(null) && unloaded(c, ids).length > 0) return 'Der Revolver ist voll. Wähl ein Werkzeug, das du gerade nicht brauchst, und drück „Entladen“.';
      return null;
    },
    marks: (c) => {
      const o = c.ui.control?.offset;
      if (!o) return ['mode:OFS'];
      if (o.tab !== 'liste') return ['soft:Werkzeugliste'];
      return offsetTool(c) === first(c) ? ['soft:Laden', 'soft:Hier laden'] : [`text:${first(c)}`];
    },
    done: (c) => unloaded(c, ids).length === 0,
  };
}

/** Zurück in die Werkstatt */
export { LEAVE };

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

/** In diesem Durchmesserbereich wird angekratzt: außen genug, damit man es gut sieht, aber noch auf der Fläche */
export function scratchRange(c: StepContext): [number, number] {
  const d = 2 * (c.game.session.clamp?.stock.maxRadius() ?? 12.5);
  return [Math.round(Math.min(15, d * 0.6)), Math.round(Math.min(30, d - 3))];
}

/** Durchmesser, auf dem die Schneide gerade steht */
export function tipDiameter(c: StepContext): number | null {
  const g = c.game.session.realGap();
  const r = c.game.session.clamp?.stock.maxRadius();
  return g && r !== undefined ? 2 * (r + g.X) : null;
}

/** Steht die Schneide dicht vor der Planfläche, auf der richtigen Höhe? */
export function beforeFace(c: StepContext): boolean {
  const g = c.game.session.realGap();
  const d = tipDiameter(c);
  const [lo, hi] = scratchRange(c);
  return g !== null && d !== null && g.Z <= 18 && g.Z > 0.2 && d >= lo && d <= hi;
}

/** Nächste Bewegung, um die Schneide vor die Planfläche zu bringen (null = steht richtig) */
export function faceMove(c: StepContext): { text: string; key: string } | null {
  const g = c.game.session.realGap();
  const d = tipDiameter(c);
  if (!g || d === null) return null;
  const [lo, hi] = scratchRange(c);
  if (g.Z < 0.3 && g.X < 2) return { text: 'Du bist schon neben dem Teil. Fahr mit +Z wieder davor.', key: 'panel:+Z' };
  if (g.Z > 18) return { text: `Noch ${mm(g.Z)} bis zur Planfläche: weiter mit −Z.`, key: 'panel:−Z' };
  if (g.Z < 0.3) return { text: 'Fahr mit +Z ein Stück vor das Teil.', key: 'panel:+Z' };
  if (d > hi) return { text: `Jetzt mit −X nach unten, bis X zwischen ${lo} und ${hi} steht (gerade ${Math.round(d)}).`, key: 'panel:−X' };
  return d < lo ? { text: `Etwas zu tief: mit +X zurück, bis X zwischen ${lo} und ${hi} steht (gerade ${Math.round(d)}).`, key: 'panel:+X' } : null;
}

/** Bis zu diesem Abstand (mm) fährt man mit 0,1 an die Fläche, danach mit 0,01 */
export const SCRATCH_SWITCH = 0.5;

/**
 * Ankratzen mit dem Handrad in Z: Heinz nennt den Abstand und die passende Schrittweite. Bis etwa 0,5 mm vor
 * der Fläche mit 0,1 je Raste, danach auf 0,01 umschalten und Raste für Raste heran, bis ein Span fliegt.
 */
export function scratchWheel(c: StepContext, gapZ: number | null): { text: string | null; mark: string } {
  const control = c.ui.control;
  if (control?.wheelAxis !== 'Z') return { text: 'Stell das Handrad auf Achse Z.', mark: 'panel:Z' };
  const step = control.wheelStep;
  if (gapZ === null) return { text: null, mark: 'sel:.mc-wheel' };
  const left = formatDecimal(Math.max(0, gapZ), 2);
  if (gapZ > SCRATCH_SWITCH) {
    if (step > 0.1) return { text: `Noch ${left} mm. Mit 1 mm je Raste fährst du schnell zu weit: Stell den Schritt auf 0,1.`, mark: 'panel:0,1' };
    if (step < 0.1) return { text: `Noch ${left} mm. Mit 0,1 geht es schneller, bis etwa 0,5 mm vor der Fläche; erst dann 0,01.`, mark: 'panel:0,1' };
    return { text: `Noch ${left} mm. Mit 0,1 heran bis etwa 0,5 mm vor der Fläche, dann auf 0,01 umschalten.`, mark: 'sel:.mc-wheel' };
  }
  if (step > 0.01) return { text: `Nur noch ${left} mm: Jetzt auf 0,01 umschalten, sonst schneidest du gleich ein Zehntel ab.`, mark: 'panel:0,01' };
  return { text: `Noch ${left} mm. Mit 0,01 Raste für Raste weiter, bis ein feiner Span fliegt.`, mark: 'sel:.mc-wheel' };
}

/** Nächster Handgriff am Messtaster: hinfahren, Achse wählen, NC-Start */
export function probeMove(c: StepContext): { text: string; key: string } | null {
  const s = c.game.session;
  if (!s.probeOut || !s.tool || s.probeDone) return null;
  if (s.probeRun) return { text: 'Die Maschine tastet an. Warte, bis sie wieder steht.', key: 'sel:.mc-tech' };
  if (s.override === 0) return { text: 'Der Vorschubregler steht auf 0 %, so bewegt sich nichts.', key: 'sel:.mc-knob' };
  // eine schon gemessene Achse noch einmal zu wählen hilft nicht weiter
  const axis = s.nextProbeAxis === 'Z' || s.probeTouched.X ? 'Z' : 'X';
  const check = s.probeCheck(axis);
  if (!check) return null;
  if (!check.ready) return { text: check.text, key: `panel:${check.key ?? '+X'}` };
  if (s.probeAxis !== axis) return { text: `${check.text} Wähl jetzt rechts „Achse ${axis}“.`, key: `soft:Achse ${axis}` };
  return { text: `Achse ${axis} ist gewählt. Drück NC-Start, dann fährt die Schneide selbst gegen den Knopf.`, key: 'panel:NC-Start' };
}

// ------------------------------------------------------------------ Von Hand: T, S, M und Ankratzen

/** T, S, M von Hand einstellen: erst das Werkzeug, dann Drehzahl und Richtung */
export function tsmMarks(c: StepContext, tool: string, min: number, max: number): readonly string[] {
  const control = c.ui.control;
  if (control?.toolPicker) return [`text:${tool}`, 'soft:Übernehmen'];
  if (c.game.session.door === 'offen') return ['panel:Tür'];
  if (control?.panel !== 'tsm') return ['soft:T, S, M'];
  if (control.tsm.tool !== tool) return ['sel:.mc-form .dt-tool-button'];
  const rpm = Number(control.tsm.rpm.trim());
  if (!(rpm >= min && rpm <= max)) return ['sel:.mc-form input'];
  return control.tsm.dir === 'M4' ? ['sel:.mc-form .dt-edge-toggle'] : ['soft:Übernehmen'];
}

export function tsmAdvice(c: StepContext, tool: string, min: number, max: number): string | null {
  const s = c.game.session;
  if (s.spindle.on && s.spindle.dir === 'M4') return 'M4 ist die falsche Drehrichtung. Schalt mit Reset aus und nimm M3.';
  if (s.spindle.on && s.toolId !== tool) return `In Arbeitsstellung steht ${s.toolId ?? 'kein Werkzeug'}. Öffne „T, S, M“ und wähl ${tool}.`;
  if (s.spindle.on && (s.spindle.rpm < min || s.spindle.rpm > max)) return `Die Drehzahl passt nicht, nimm einen Wert zwischen ${min} und ${max}.`;
  const control = c.ui.control;
  if (control?.panel === 'tsm' && control.tsm.tool !== tool) return `Tipp auf T und wähl ${tool}.`;
  return null;
}

export function tsmDone(c: StepContext, tool: string, min: number, max: number): boolean {
  const { spindle, toolId } = c.game.session;
  return spindle.on && spindle.dir === 'M3' && toolId === tool && spindle.rpm >= min && spindle.rpm <= max;
}

/** Pfeil fürs Handrad */
export const wheelArrow = (axis: 'X' | 'Z', dir: 1 | -1, text: string): MoveArrow => ({ axis, dir, text });

// ------------------------------------------------------------------ Einfahren

export const badParts = (c: StepContext, partId: string) => {
  const s = c.game.session;
  const inspection = s.inspection?.partId === partId ? s.inspection : null;
  const part = findPart(partId);
  return inspection && part ? partProblems(inspection, part) : [];
};

/** Das Teil auf dem Messplatz ist nicht zu retten */
export const isScrap = (c: StepContext, partId: string) => badParts(c, partId).length > 0;

/** Das Teil auf dem Messplatz ist gut, braucht aber noch eine Spannung (z. B. die 2. Seite) */
export const needsSecondSide = (c: StepContext, partId: string) => {
  const inspection = c.game.session.inspection;
  return inspection?.partId === partId && !isScrap(c, partId) && !inspection.next.finished;
};

/** Was am zuletzt weggelegten Teil dieser Zeichnung falsch war */
export function lastProblems(c: StepContext, partId: string): string {
  const last = [...c.game.session.parts].reverse().find((p) => p.partId === partId);
  const part = findPart(partId);
  const list = last && part ? partProblems(last, part).slice(0, 2) : [];
  if (!last) return 'das Teil ist kaputtgegangen';
  return list.length > 0 ? list.join(' und ') : 'es passte nicht zur Zeichnung';
}

/** Markierungen am Messplatz: messen, dann die passende Entscheidung */
export function benchMarks(c: StepContext, partId: string, good: 'soft:Neu spannen umdrehen' | 'soft:Teil verw. komplett fertig'): readonly string[] {
  if (!c.ui.control?.bench) return ['soft:Messplatz'];
  if (!c.game.session.inspection?.rows.every((r) => r.reading !== null)) return ['soft:Nächstes Maß'];
  if (isScrap(c, partId)) return ['soft:Ausschuss'];
  return [needsSecondSide(c, partId) ? 'soft:Neu spannen umdrehen' : good];
}

export interface RunIn {
  /** Anhängsel an die Kennungen, z. B. „1“ für die erste Seite */
  key: string;
  /** Schritte, deren Ergebnis noch gelten muss */
  requires: readonly string[];
  /** Das Teil ist schon durchgelaufen oder weiter */
  past: (c: StepContext) => boolean;
  /** Was der Auftakt erklärt */
  intro: string;
  fallback?: LessonStep['fallback'];
}

/** Einfahren Schritt für Schritt: AUTO, Einzelsatz, Regler, NC-Start, Lineal, bis zum Ende */
export function runInSteps(o: RunIn): LessonStep[] {
  const s = (c: StepContext) => c.game.session;
  const run = (c: StepContext) => s(c).run;
  const begun = (c: StepContext) => o.past(c) || (run(c) !== null && run(c)!.state !== 'bereit');
  const more = o.fallback ? { fallback: o.fallback } : {};
  return [
    {
      id: `auto${o.key}`, goal: 'Drück AUTO', place: 'maschine', teaches: ['bedientasten'],
      voll: o.intro,
      marks: (c) => (s(c).door === 'offen' ? ['panel:Tür'] : s(c).spindle.on ? ['panel:Reset'] : ['mode:AUTO']),
      advice: (c) => (s(c).door === 'offen' ? 'Mach zuerst die Tür zu.' : s(c).spindle.on ? 'Schalt die Spindel mit Reset aus.' : null),
      done: (c) => inAuto(c) || o.past(c),
      requires: o.requires, quiet: true, ...more,
    },
    {
      id: `einzelsatz${o.key}`, goal: 'Schalt den Einzelsatz ein', place: 'auto', teaches: ['einzelsatz'],
      voll: 'Ein neues Programm wird immer im Einzelsatz eingefahren. Drück 1S und nimm Halt 2, dann hält die Maschine nach jedem Zyklus.',
      marks: ['mode:1S'],
      done: (c) => s(c).single !== 'aus' || begun(c),
      requires: o.requires, quiet: true, ...more,
    },
    {
      id: `regler${o.key}`, goal: 'Vorschubregler auf 30 % oder weniger', place: 'auto', teaches: ['vorschubregler'],
      voll: 'Den Vorschub wieder auf 30 % herunterdrehen. So hast du mehr Zeit zum Reagieren, falls Nullpunkt oder Werkzeuglänge nicht stimmen.',
      marks: ['sel:.mc-knob'],
      done: (c) => (s(c).override <= 0.3 && s(c).override > 0) || begun(c),
      requires: o.requires, quiet: true, ...more,
    },
    {
      id: `start${o.key}`, goal: 'Drück NC-Start', place: 'auto', teaches: ['nc-start', 'pruefpunkt'],
      voll: 'NC-Start! Vor dem ersten Schnitt hält die Maschine am Prüfpunkt an.',
      marks: ['panel:NC-Start'],
      done: (c) => run(c)?.state === 'halt' || run(c)?.state === 'stopp' || o.past(c),
      holds: begun,
      requires: o.requires, ...more,
    },
    {
      id: `lineal${o.key}`, goal: 'NC-Stopp, Tür auf und mit dem Lineal messen', place: 'auto', teaches: ['lineal', 'nc-stopp', 'pruefpunkt'],
      voll: 'Drück NC-Stopp, öffne die Tür und nimm das Lineal. Halt es oben auf das Teil für X und rechts an die Planfläche für Z. Soll und Ist müssen ungefähr gleich sein.',
      marks: (c) => (run(c)?.state === 'halt' ? ['panel:NC-Stopp'] : s(c).door === 'zu' ? ['panel:Tür'] : c.ui.control?.ruler ? ['area:fenster'] : ['soft:Lineal']),
      advice: (c) => {
        const { X, Z } = s(c).ruler;
        const soll = s(c).controlGap();
        if (soll && ((X !== null && Math.abs(X - soll.X) > 0.75) || (Z !== null && Math.abs(Z - soll.Z) > 0.75))) return 'Soll und Ist passen nicht zusammen. Brich mit Reset ab und prüf Werkzeuglänge und Nullpunkt.';
        if (c.ui.control?.ruler && c.since('lineal-X') > 0 && c.since('lineal-Z') === 0) return 'X hast du. Jetzt das Lineal rechts an die Planfläche halten.';
        if (c.ui.control?.ruler && c.since('lineal-Z') > 0 && c.since('lineal-X') === 0) return 'Z hast du. Jetzt das Lineal oben auf das Teil halten.';
        return null;
      },
      done: (c) => (c.since('lineal-X') > 0 && c.since('lineal-Z') > 0) || o.past(c),
      requires: [`start${o.key}`], ...more,
    },
    {
      id: `durchlauf${o.key}`, goal: 'Lineal weg, Tür zu und bis zum Ende fahren', place: 'auto', teaches: ['nc-start', 'einzelsatz', 'zeitraffer'],
      voll: 'Leg das Lineal weg, mach die Tür zu und drück NC-Start. An jedem Halt schaust du hin und drückst wieder NC-Start. Läuft es gut, darfst du den Regler hochdrehen.',
      marks: (c) => (c.ui.control?.ruler ? ['soft:Lineal'] : s(c).door === 'offen' ? ['panel:Tür'] : run(c)?.state === 'laeuft' ? ['soft:Zeitraffer', 'sel:.mc-knob'] : ['panel:NC-Start']),
      advice: (c) => (s(c).override === 0 ? 'Der Vorschubregler steht auf 0 %, so bewegt sich nichts.' : null),
      done: o.past,
      requires: [`start${o.key}`], ...more,
    },
  ];
}

/** Spannen und Nullpunkt von der Stange */
export function barSetupSteps(o: { key: string; partId: string; length: string; past: (c: StepContext) => boolean; requires?: readonly string[]; intro: string; fallback?: LessonStep['fallback'] }): LessonStep[] {
  const s = (c: StepContext) => c.game.session;
  const more = o.fallback ? { fallback: o.fallback } : {};
  const fits = (c: StepContext) => onPart(c, o.partId) && s(c).job?.part?.id === o.partId && clamped(c) && Math.abs(s(c).clamp!.protrusion - s(c).requiredProtrusion) <= 0.6;
  return [
    {
      id: `spannen${o.key}`, goal: `Spann die Stange auf ${o.length} mm und mach die Tür zu`, place: 'jog', teaches: ['spannen'],
      voll: o.intro,
      normal: `Tür auf, Futter anklicken, Stange auf ${o.length} mm spannen, Tür zu.`,
      values: () => [['Ausspannlänge', `${o.length} mm`]],
      marks: (c) => {
        if (c.ui.control?.dialog === 'rohteil') return Math.abs(c.ui.control.clampLength - s(c).requiredProtrusion) > 0.3 ? ['sel:.mc-slider'] : ['text:Spannen (Enter)'];
        if (s(c).spindle.on) return ['panel:Reset'];
        if (fits(c)) return ['panel:Tür'];
        return s(c).door === 'zu' ? ['panel:Tür'] : s(c).fallen || s(c).partInChuck ? ['area:teil'] : ['area:futter'];
      },
      advice: (c) => {
        if (s(c).fallen || s(c).partInChuck) return 'In der Maschine liegt noch ein Teil. Öffne die Tür und nimm es zuerst heraus.';
        const clamp = s(c).clamp;
        if (clamp && !clamp.remainder && clamp.kind === 'stange' && !clamp.touched && Math.abs(clamp.protrusion - s(c).requiredProtrusion) > 0.6) return `Gespannt sind ${Math.round(clamp.protrusion)} mm, das Programm will ${formatDecimal(s(c).requiredProtrusion, 1)} mm. Spann noch einmal.`;
        return null;
      },
      done: (c) => (fits(c) && doorShut(c)) || o.past(c),
      holds: (c) => clamped(c) || o.past(c),
      ...(o.requires ? { requires: o.requires } : {}), ...more,
    },
    {
      id: `werkzeuge${o.key}`, goal: 'Alle drei Werkzeuge sind vermessen', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: `Es fehlt noch ein vermessenes Werkzeug. Hol es mit „Rev. ▸“ in Arbeitsstellung und drück „Werkzeug vermessen“: ${TOOLS.join(', ')}.`,
      marks: (c) => (s(c).probeOut ? [probeMove(c)?.key ?? 'soft:Fertig'] : measured(c, s(c).toolId ?? '') ? ['panel:Rev. ▸'] : ['soft:Werkzeug vermessen']),
      advice: (c) => (s(c).probeOut ? (probeMove(c)?.text ?? null) : `${TOOLS.find((id) => !measured(c, id)) ?? ''} ist noch nicht vermessen.`),
      done: (c) => allMeasured(c) || o.past(c),
      quiet: true, ...more,
    },
    {
      id: `nullpunkt${o.key}`, goal: 'Setz den Nullpunkt mit „Auto“', place: 'jog', teaches: ['nullpunkt-auto'],
      voll: 'Jedes Programm bekommt seinen Nullpunkt. Drück „Werkstück vermessen“ und dann rechts „Auto“.',
      marks: (c) => (c.ui.control?.panel === 'werkstueck' ? ['soft:Auto'] : ['soft:Werkstück vermessen']),
      done: (c) => (s(c).zeroState === 'ok' && onPart(c, o.partId)) || o.past(c),
      requires: [`spannen${o.key}`], quiet: true, ...more,
    },
  ];
}

// ------------------------------------------------------------------ Programmkopf und Zyklen

/**
 * Zu welchem Zyklus gehört die offene Maske? Ein neuer Zyklus wird zum gerade verlangten; wer eine
 * schon programmierte Zeile öffnet, bearbeitet deren Zyklus (null = die Zeile gehört zu keinem).
 */
function maskTask(c: StepContext, program: ProgramTask, task: StepTask): StepTask | null {
  const mask = c.ui.control?.mask;
  if (!mask || mask.context !== 'step' || mask.isNew) return task;
  const steps = activeProgram(c).steps;
  if (mask.index < 0 || mask.index >= steps.length) return task;
  return program.steps.find((t) => findStep(activeProgram(c), t)?.index === mask.index) ?? null;
}

/** Softkey des Zyklus in der Gruppe „Drehen“ */
const TURNING_KEYS: Partial<Record<StepTask['kind'], string>> = { abstechen: 'soft:Abstich', einstechen: 'soft:Einstich', freistich: 'soft:Freistich', gewinde: 'soft:Gewinde' };

/** Softkeys zum Anlegen eines Zyklus: erst die Gruppe im Hauptmenü, dann der Zyklus */
function newCycleMarks(menu: string, task: StepTask): readonly string[] {
  if (task.kind === 'kontur' || task.kind === 'konturabspanen' || task.kind === 'konturstechen') {
    if (menu === 'main') return ['soft:Kontur drehen'];
    if (menu !== 'kontur') return ['soft:Zurück'];
    return [task.kind === 'kontur' ? 'soft:Neue Kontur' : task.kind === 'konturstechen' ? 'soft:Stechen' : 'soft:Abspanen'];
  }
  if (task.kind === 'bohren' || task.kind === 'gewindebohren') {
    return menu === 'main' ? ['soft:Bohren'] : menu === 'bohren' ? [task.kind === 'bohren' ? 'soft:Bohren mittig' : 'soft:Gewinde mittig'] : ['soft:Zurück'];
  }
  if (menu === 'main') return ['soft:Drehen'];
  if (menu !== 'drehen') return ['soft:Zurück'];
  return [TURNING_KEYS[task.kind] ?? 'soft:Abspannen'];
}

/** Maske, in der dieser Zyklus angelegt wird */
function maskKindOf(task: StepTask): string {
  if (task.kind === 'plan' || task.kind === 'laengs') return 'abspanen';
  if (task.kind === 'abstechen' || task.kind === 'einstechen') return 'stechen';
  return task.kind;
}

/** Passt die offene Maske zu diesem Zyklus? Einstich und Abstich teilen sich eine Maskenart. */
export function maskFits(mask: { kind: string | null; draft: Readonly<Record<string, string>> }, task: StepTask): boolean {
  if (mask.kind !== maskKindOf(task)) return false;
  if (mask.kind !== 'stechen') return true;
  return (mask.draft.operation === 'einstechen') === (task.kind === 'einstechen');
}

/** Markierung für eine Abweichung in der Maske; die Zahl der Kontur-Elemente ändert ein Softkey */
function deviationMark(d: Deviation, draft: Readonly<Record<string, string>>): string {
  if (d.field.key === 'elementCount') return Number(draft.elementCount ?? 0) < Number(d.field.value) ? 'soft:Element neu' : 'soft:Element löschen';
  return fieldMark(d);
}

/** Wohin im Arbeitsplan geklickt werden muss, um diesen Zyklus anzulegen oder zu ändern */
function cycleMarks(c: StepContext, program: ProgramTask, current: StepTask): readonly string[] {
  const control = c.ui.control;
  if (!control) return [];
  const task = control.mode === 'mask' ? maskTask(c, program, current) : current;
  if (control.mode === 'mask' && control.mask) {
    if (!task) return ['soft:Abbrechen'];
    if (control.mask.picker) return [`text:${String(task.fields[0]?.value ?? '')}`, 'soft:Übernehmen'];
    const wrong = maskDeviations(c, task);
    if (wrong === null) return ['soft:Abbrechen'];
    return wrong.length > 0 ? [deviationMark(wrong[0]!, control.mask.draft)] : ['soft:Übernehmen'];
  }
  // aus der Simulation heraus geht es über „Zurück“ bzw. „Zum Programm“
  if (control.mode === 'sim') return ['soft:Zurück', 'soft:Zum Programm'];
  if (control.mode !== 'plan') return ['mode:PRG'];
  if (control.marking) return ['soft:Markieren'];
  const found = findStep(activeProgram(c), current);
  if (found) return [`row:N${found.index + 1}`, 'soft:Ändern'];
  return newCycleMarks(control.menu, current);
}

/** Abweichungen in der offenen Maske; null = falsche Maske offen */
function maskDeviations(c: StepContext, task: StepTask): Deviation[] | null {
  const mask = c.ui.control?.mask;
  if (!mask || mask.context !== 'step') return null;
  // jede Zyklusart hat ihre Maske: Ein Einstich ist für eine Abstech-Aufgabe die falsche
  if (!maskFits(mask, task)) return null;
  return checkValues(maskFields(task), mask.draft);
}

export function cycleAdvice(c: StepContext, program: ProgramTask, current: StepTask, exact: boolean): string | null {
  const control = c.ui.control;
  if (control?.mode === 'mask') {
    const task = maskTask(c, program, current);
    const row = `N${(control.mask?.index ?? 0) + 1}`;
    if (!task) return `${row} gehört nicht zu diesem Programm. Brich die Maske mit Esc ab; die Zeile löschst du im Arbeitsplan mit „Schritt löschen“.`;
    const other = task !== current ? `Du bearbeitest gerade ${row}, „${task.label}“. ` : '';
    const wrong = maskDeviations(c, task);
    if (wrong === null) return 'Das ist eine andere Maske. Brich sie mit Esc ab.';
    const error = control.mask?.errors?.[0];
    if (wrong.length === 0) return `${other}${error ? `Die Steuerung meldet: ${error}` : other ? 'Das passt so: „Übernehmen“ oder „Abbrechen“.' : 'Alles eingetragen: Drück „Übernehmen“.'}`;
    if (!exact) return other ? `${other}Dran ist danach „${current.label}“.` : null;
    return `${other}Nächstes Feld: ${describeDeviation(wrong[0]!, true)}`;
  }
  if (control?.mode === 'plan' && control.marking) return 'Du markierst gerade. Drück „Markieren“ noch einmal, dann geht es weiter.';
  const found = findStep(activeProgram(c), current);
  if (!found || found.deviations.length === 0) return null;
  return `In N${found.index + 1}: ${describeDeviation(found.deviations[0]!, exact)}`;
}

/** „X0 (Start-Ø)“ → „X0“; das zweite D der Maske bleibt ausgeschrieben */
const shortLabel = (label: string) => (label.startsWith('D (') ? 'D Zustellung' : label.replace(/ \(.*\)$/, ''));

/** Werte zum Eintragen; was der Zyklus vorgibt, steht mit dabei */
export function cycleValues(task: StepTask): readonly (readonly [string, string])[] {
  return maskFields(task).filter((f) => f.key !== 'speedMode' && !/^edge\dMode$/.test(f.key)).map((f) => [shortLabel(f.label), taskValue(f)] as const);
}

/** Schritt „Zyklus anlegen“ */
export function cycleStep(program: ProgramTask, index: number, text: { goal?: string; voll: string; normal?: string; tip?: string; teaches?: readonly MechanicId[]; past?: (c: StepContext) => boolean; requires?: readonly string[]; second?: boolean }): LessonStep {
  const task = program.steps[index]!;
  return {
    id: `zyklus-${program.partId}${text.second ? '-s2' : ''}-${index + 1}`,
    goal: text.goal ?? `Zyklus „${task.label}“ anlegen`,
    voll: text.voll,
    ...(text.normal ? { normal: text.normal } : {}),
    ...(text.tip ? { tip: text.tip } : {}),
    place: 'programm',
    values: () => cycleValues(task),
    advice: (c, exact) => cycleAdvice(c, program, task, exact),
    marks: (c) => cycleMarks(c, program, task),
    done: (c) => (onPart(c, program.partId) && (!text.second || ownProgram(c, program.partId, true)) && c.ui.control?.mode !== 'mask' && stepDone(activeProgram(c), task)) || (text.past?.(c) ?? false),
    ...(text.requires ? { requires: text.requires } : {}),
    ...(text.past ? { quiet: true } : {}),
    ...(text.teaches ? { teaches: text.teaches } : {}),
  };
}

/** Schritt „Programmkopf prüfen“: Maske öffnen, Werte ansehen, übernehmen */
export function headerStep(program: ProgramTask, id: string, text: { voll: string; normal?: string; tip?: string; teaches?: readonly MechanicId[]; goal?: string; start?: LessonStep['start']; past?: (c: StepContext) => boolean; requires?: readonly string[] }): LessonStep {
  return {
    id,
    goal: text.goal ?? 'Programmkopf prüfen und übernehmen',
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
        const error = mask.errors?.[0];
        return exact ? (error ? `Die Steuerung meldet: ${error}` : 'Alles richtig: Drück „Übernehmen“.') : null;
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
      const mode = c.ui.control?.mode;
      return mode === 'plan' ? ['row:P', 'soft:Ändern'] : mode === 'mask' ? ['soft:Abbrechen'] : mode === 'sim' ? ['soft:Zurück', 'soft:Zum Programm'] : ['mode:PRG'];
    },
    done: (c) => (onPart(c, program.partId) && c.ui.control?.mode !== 'mask' && c.since('kopf-ok') > 0 && headerDeviations(activeProgram(c), program).length === 0) || (text.past?.(c) ?? false),
    ...(text.start ? { start: text.start } : {}),
    ...(text.past ? { quiet: true } : {}),
    ...(text.requires ? { requires: text.requires } : {}),
    ...(text.teaches ? { teaches: text.teaches } : {}),
  };
}

/** Zyklus zur offenen Maske, wenn der Spieler das ganze Programm selbst schreibt */
function programMaskTask(c: StepContext, task: ProgramTask): StepTask | null {
  const mask = c.ui.control?.mask;
  if (!mask) return null;
  if (!mask.isNew) {
    const own = task.steps.find((t) => findStep(activeProgram(c), t)?.index === mask.index);
    if (own) return own;
  }
  // neu: der Zyklus mit dieser Bearbeitung und Richtung, der noch fehlt oder noch nicht stimmt
  const fitting = task.steps.filter((t) => maskFits(mask, t) && checkValues(maskFields(t).filter((f) => f.key === 'machining' || f.key === 'direction' || f.key === 'operation'), mask.draft).length === 0);
  return fitting.find((t) => !stepDone(activeProgram(c), t)) ?? fitting[0] ?? null;
}

/** Was am ganzen Programm noch fehlt (wenn der Spieler selbst schreibt) */
export function programAdvice(c: StepContext, task: ProgramTask, exact: boolean): string | null {
  if (!onPart(c, task.partId)) return null;
  const program = activeProgram(c);
  const mask = c.ui.control?.mask;
  if (mask?.context === 'step') {
    const step = programMaskTask(c, task);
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
  const extra = extraSteps(program, task)[0];
  if (extra !== undefined) return `N${extra + 1} gehört nicht ins Programm. Klick die Zeile an und drück „Schritt löschen“.`;
  const swapped = orderProblem(program, task);
  if (swapped) return `Die Reihenfolge stimmt nicht: N${swapped.earlier + 1} muss vor N${swapped.later + 1} stehen. Schneid den Schritt aus und füg ihn an der richtigen Stelle ein.`;
  return programDone(program, task) ? null : 'Vergleich noch einmal alle Werte mit der Zeichnung.';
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
    const step = programMaskTask(c, task);
    const wrong = step ? maskDeviations(c, step) : null;
    return wrong && wrong.length > 0 ? [deviationMark(wrong[0]!, control.mask.draft)] : ['soft:Übernehmen'];
  }
  if (control.mode === 'sim') return ['soft:Zurück', 'soft:Zum Programm'];
  if (control.mode !== 'plan') return ['mode:PRG'];
  if (headerDeviations(program, task).length > 0) return ['row:P', 'soft:Ändern'];
  for (const t of task.steps) {
    const found = findStep(program, t);
    if (found && found.deviations.length > 0) return [`row:N${found.index + 1}`, 'soft:Ändern'];
    if (!found) return control.menu === 'main' ? [...newCycleMarks('main', t), 'soft:Einfügen'] : newCycleMarks(control.menu, t);
  }
  const extra = extraSteps(program, task)[0];
  if (extra !== undefined) return control.selected === extra ? ['soft:Schritt löschen'] : [`row:N${extra + 1}`];
  const swapped = orderProblem(program, task);
  return swapped ? [`row:N${swapped.earlier + 1}`, 'soft:Ausschneiden', 'soft:Einfügen'] : [];
}

/** Alle Werte eines Programms als Tabelle */
export function programValues(task: ProgramTask): readonly (readonly [string, string])[] {
  return task.steps.map((t) => {
    const main = t.fields.filter((f) => ['X0', 'Z0', 'X1', 'X2', 'Z1', 'edge0Value', 'edge2Value'].includes(f.key)).map((f) => `${f.key === 'edge0Value' ? 'Kante 1 Fase' : f.key === 'edge2Value' ? 'Kante 3 Fase' : f.key} ${taskValue(f)}`);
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

// ------------------------------------------------------------------ Einkauf als Teil einer Lektion

/** Werkzeuge der Übung, die man noch gar nicht hat (auch nicht im Werkzeugwagen) */
export function missingToolIds(c: StepContext, ids: readonly string[]): string[] {
  return ids.filter((id) => !findTool(c.game.session.toolTable, id));
}

/**
 * Fehlt für die Übung ein Werkzeug ganz, kauft man es zuerst bei Schneidwerk Kuhn. Ist alles da,
 * wird der Schritt ohne Worte übergangen. Danach kommt loadToolsStep.
 */
export function buyToolsStep(ids: readonly string[]): LessonStep {
  const first = (c: StepContext) => missingToolIds(c, ids)[0] ?? '';
  return {
    id: 'werkzeuge-kaufen', goal: 'Kauf die fehlenden Werkzeuge', place: 'pc', teaches: ['werkzeughaendler'], quiet: true,
    voll: (c) => {
      const list = missingToolIds(c, ids);
      const groups = [...new Set(list.map((id) => findProduct(id)?.category ?? 'Bohren'))];
      return `Für die Übung fehlt dir noch ${list.join(' und ') || 'ein Werkzeug'}. Am PC bei Schneidwerk Kuhn in der Gruppe „${groups.join('“ und „')}“ drückst du „Bestellen“. Was du kaufst, liegt danach im Werkzeugwagen.`;
    },
    normal: 'Am PC bei Schneidwerk Kuhn die fehlenden Werkzeuge bestellen.',
    values: (c) => missingToolIds(c, ids).map((id) => [id, findProduct(id)?.label ?? ''] as const),
    marks: (c) => {
      const id = first(c);
      if (c.ui.pc?.site !== 'werkzeug') return ['sel:.pc-tab[data-site="werkzeug"]'];
      return [`sel:[data-product="${id}"]||text:${findProduct(id)?.category ?? 'Bohren'}`];
    },
    done: (c) => missingToolIds(c, ids).length === 0,
  };
}

/** Material, das eine Übung braucht */
export interface MaterialNeed {
  materialId: string;
  diameter: number;
  /** so lang muss ein Stück mindestens sein (mm) */
  length: number;
}

/** Liegt passendes Material im Lager oder schon an der Maschine? */
export function hasMaterial(c: StepContext, need: MaterialNeed): boolean {
  const fits = (materialId: string, diameter: number, length: number) => materialId === need.materialId && diameter === need.diameter && length >= need.length - 1e-6;
  return c.game.materials.items.some((i) => fits(i.materialId, i.diameter, i.length))
    || c.game.machineStock.some((m) => m.pieces.some((p) => fits(m.materialId, m.diameter, p.length)));
}

/**
 * Fehlt Material für die Übung, bestellt man es beim Stahlkontor Eisenmann, mit Expresslieferung, damit es
 * gleich weitergeht. Ist es da, wird der Schritt ohne Worte übergangen.
 */
export function buyMaterialStep(need: (c: StepContext) => MaterialNeed | null): LessonStep {
  const missing = (c: StepContext) => {
    const n = need(c);
    return n && !hasMaterial(c, n) ? n : null;
  };
  const name = (n: MaterialNeed) => findMaterial(n.materialId)?.name ?? n.materialId;
  return {
    id: 'material-kaufen', goal: 'Bestell das fehlende Material', place: 'pc', teaches: ['material-kaufen', 'lager'], quiet: true,
    voll: (c) => {
      const n = missing(c);
      return n
        ? `Im Lager liegt kein ${name(n)} Ø ${n.diameter} mit mindestens ${n.length} mm. Bestell es am PC beim Stahlkontor Eisenmann mit „Expresslieferung“, dann liegt es sofort im Lager.`
        : 'Das Material liegt bereit.';
    },
    normal: 'Beim Stahlkontor Eisenmann das Material mit Expresslieferung bestellen.',
    values: (c) => {
      const n = missing(c);
      return n ? [['Werkstoff', name(n)], ['Durchmesser', `Ø ${n.diameter}`], ['Länge', `mindestens ${n.length} mm`], ['Lieferung', 'Expresslieferung']] : [];
    },
    advice: (c) => {
      const n = missing(c);
      if (!n || c.since('material-gekauft') === 0) return null;
      return c.game.materials.deliveries.some((d) => d.materialId === n.materialId && d.diameter === n.diameter)
        ? 'Mit Standardlieferung kommt es erst morgen. Für die Übung bestell es mit „Expresslieferung“.'
        : `Das passt noch nicht: gebraucht wird ${name(n)} Ø ${n.diameter}, mindestens ${n.length} mm lang.`;
    },
    marks: (c) => (c.ui.pc?.site !== 'material' ? ['sel:.pc-tab[data-site="material"]'] : ['text:Kostenpflichtig bestellen']),
    done: (c) => missing(c) === null,
  };
}
