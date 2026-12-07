import { createDefaultHeader } from '../../cnc/program';
import { findTool } from '../../cnc/toolTable';
import type { Game } from '../../core/game';
import { buildProgram, findStep, orderProblem, programDone } from '../../core/programTasks';
import type { Lesson, LessonStep, StepContext } from '../../core/tutorial';
import { activeProgram, badParts, barSetupSteps, benchMarks, cycleStep, isScrap, measured, needsSecondSide, onPart, probeMove, programAdvice, runInSteps, loadToolsStep, taskTools } from './helpers';
import { orderWithFeature } from './needHelpers';
import { THREAD_BOLT, THREAD_MAJOR, THREAD_PREPARED } from './tasks';

/**
 * Lektion bei Bedarf „Gewinde drehen“: Heinz hat die Außenform des Gewindebolzens M12 schon programmiert.
 * Der Spieler ergänzt Freistich und Gewinde, fährt das Teil ein und prüft es mit dem Gewindelehrring.
 */

const PART = THREAD_BOLT.partId;
const PROGRAM = 'uebung-gewindebolzen';
const TOOL = 'GEWINDE_A60';

/** Das Übungsprogramm liegt bereit; beim Neubeginn wieder so, wie Heinz es vorbereitet hat */
function prepare(game: Game, fresh: boolean): void {
  game.giftTool(TOOL);
  const header = { ...createDefaultHeader(), ZI: -54 };
  const file = game.library.managerPrograms.find((f) => f.id === PROGRAM);
  const program = buildProgram('GEWINDEBOLZEN', header, THREAD_PREPARED);
  if (!file) game.library.managerPrograms.push({ id: PROGRAM, program, materialId: '11SMnPb30', partId: PART, tutorial: false, folder: 'Tutorials' });
  else if (fresh) file.program = program;
  if (fresh || game.library.activeProgramId !== PROGRAM) game.activateProgram(PROGRAM);
}

const s = (c: StepContext) => c.game.session;

/** Das Teil ist gelaufen oder schon weiter */
const ran = (c: StepContext) => s(c).run?.state === 'fertig' || s(c).fallen !== null || s(c).inspection?.partId === PART || (s(c).released && onPart(c, PART));

/** Zeile des Abstichs im Übungsprogramm (neue Zyklen kommen davor) */
function partOffRow(c: StepContext): number {
  return activeProgram(c).steps.findIndex((x) => x.kind === 'stechen' && x.operation === 'abstechen');
}

/** Ein neuer Zyklus wird hinter der markierten Zeile eingefügt: erst die Zeile vor dem Abstich anklicken */
function insertStep(index: number, text: Parameters<typeof cycleStep>[2]): LessonStep {
  const base = cycleStep(THREAD_BOLT, index, text);
  return {
    ...base,
    // Freistich und Gewinde gehören ans Ende, hinter die fertig gedrehte Kontur und vor den Abstich
    done: (c) => (base.done?.(c) ?? false) && (ran(c) || orderProblem(activeProgram(c), THREAD_BOLT) === null),
    advice: (c, exact) => {
      const wrong = findStep(activeProgram(c), THREAD_BOLT.steps[index]!) ? orderProblem(activeProgram(c), THREAD_BOLT) : null;
      if (wrong && c.ui.control?.mode !== 'mask') return `N${wrong.later + 1} steht zu früh: Freistich und Gewinde kommen erst auf die fertig gedrehte Fläche, also hinter die Schlichtschnitte und vor den Abstich. Schneid die Zeile aus und füg sie dort ein.`;
      return base.advice?.(c, exact) ?? null;
    },
    marks: (c) => {
      const control = c.ui.control;
      const row = partOffRow(c);
      const missing = !findStep(activeProgram(c), THREAD_BOLT.steps[index]!);
      if (control?.mode === 'plan' && control.menu === 'main' && missing && row > 0 && control.selected !== row - 1) return [`row:N${row}`];
      return typeof base.marks === 'function' ? base.marks(c) : (base.marks ?? []);
    },
  };
}

export const LESSON_THREAD: Lesson = {
  id: 'gewinde',
  title: 'Gewinde drehen',
  summary: 'Freistich DIN 76, Gewindezyklus, einfahren, Gewindelehrring',
  need: {
    when: (game) => orderWithFeature(game, 'gewinde', 'freistich'),
    offer: 'Da will jemand ein Gewinde! Bevor du zusagst, drehen wir zusammen einen Gewindebolzen M12.',
  },
  learned: [
    'Vor dem Gewinde wird der Bolzen etwas unter Nenn-Ø gedreht. Am Ende sitzt ein Freistich DIN 76, dort läuft die Spitze aus.',
    'Das Gewinde läuft mit fester Drehzahl S in mehreren Schnitten bis zur Tiefe H1.',
    'Geprüft wird mit dem Gewindelehrring: Die Gut-Seite muss drauf, die Ausschuss-Seite höchstens zwei Gänge.',
  ],
  prepare,
  wanted: () => PROGRAM,
  steps: [
    {
      id: 'ziel', goal: 'Ein Bolzen mit Gewinde M12', place: 'programm', mood: 'freut', teaches: ['gewinde'],
      voll: `Die Außenform des Gewindebolzens hab ich dir schon programmiert: Der Zapfen ist auf Ø ${String(THREAD_MAJOR).replace('.', ',')} gedreht, etwas unter Nenn-Ø, damit die Spitzen nicht scharf werden. Du ergänzt Freistich und Gewinde, meinen Gewindedrehmeißel leg ich dir in den Werkzeugwagen.`,
      normal: 'Die Außenform steht schon. Du ergänzt Freistich und Gewinde.',
    },
    loadToolsStep(taskTools(THREAD_BOLT)),
    {
      id: 'freistich-warum', goal: 'Warum ein Freistich?', place: 'programm', mood: 'zeigt', teaches: ['freistich'],
      voll: 'Die Spitze des Gewindemeißels kann nicht bis an die Schulter schneiden, sie braucht Platz zum Auslaufen. Diesen Platz schafft der Freistich DIN 76; seine Maße folgen aus der Steigung.',
    },
    insertStep(6, {
      goal: 'Füg vor dem Abstich den Freistich ein',
      voll: 'Klick die Zeile vor dem Abstich an, dann „Drehen“ und „Freistich“: Der neue Zyklus kommt hinter die markierte Zeile. Form DIN 76, X0 ist der Nenn-Ø 12, Z0 die Schulter bei −18, P die Steigung 1,75.',
      normal: 'Vor dem Abstich: „Drehen → Freistich“, DIN 76 für M12 an der Schulter Z −18.',
      teaches: ['freistich'],
    }),
    {
      id: 'gewinde-warum', goal: 'So entsteht das Gewinde', place: 'programm', mood: 'zeigt', teaches: ['gewinde'],
      voll: 'Beim Gewinde fährt Z genau eine Steigung je Umdrehung, darum gibt es nur eine feste Drehzahl S. Der Zyklus schneidet mehrmals durch dieselbe Lücke, jedes Mal etwas tiefer, bis H1 erreicht ist.',
    },
    insertStep(7, {
      goal: 'Füg hinter dem Freistich das Gewinde ein',
      voll: 'Freistich anklicken, dann „Drehen“ und „Gewinde“, Lage außen. X0 12, Z0 0, Z1 −14 endet im Freistich; H1 1,07 ist die Tiefe nach ISO, NR 12 Schnitte.',
      normal: '„Drehen → Gewinde“: M12 × 1,75 von der Planfläche bis in den Freistich, Tiefe nach ISO.',
      tip: 'Die Gewindetiefe außen ist 0,613 × P, also 0,613 × 1,75 = 1,07 mm.',
      teaches: ['gewinde'],
    }),
    {
      id: 'simulation', goal: 'Simuliere den Gewindebolzen', place: 'programm', teaches: ['simulation'],
      voll: 'Drück „Simulation“. Achte auf das Gewinde: Jeder Schnitt startet am selben Punkt vor dem Teil, damit die Spitze immer dieselbe Lücke trifft.',
      normal: 'Lass die Simulation ganz durchlaufen.',
      advice: (c, exact) => programAdvice(c, THREAD_BOLT, exact),
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : c.ui.control?.mode === 'plan' ? ['soft:Simulation'] : ['mode:PRG']),
      // erst wenn das ganze Programm stimmt und fehlerfrei simuliert ist, geht es an die Maschine
      done: (c) => onPart(c, PART) && programDone(activeProgram(c), THREAD_BOLT) && (c.since('sim-gut') > 0 || ran(c)),
      holds: (c) => ran(c) || (onPart(c, PART) && programDone(activeProgram(c), THREAD_BOLT)),
    },
    {
      id: 'vermessen', goal: 'Vermiss den Gewindedrehmeißel', place: 'jog', teaches: ['werkzeug-vermessen'], quiet: true,
      voll: 'Auch der Gewindemeißel wird vermessen. JOG, mit „Rev.“ zu ihm, „Werkzeug vermessen“, dann X und Z am Messtaster antasten.',
      advice: (c) => (s(c).toolId === TOOL ? (probeMove(c)?.text ?? null) : null),
      marks: (c) => (s(c).toolId !== TOOL ? ['panel:Rev. ▸'] : s(c).probeOut ? [probeMove(c)?.key ?? 'soft:Fertig'] : ['soft:Werkzeug vermessen']),
      done: (c) => measured(c, TOOL) || !findTool(s(c).toolTable, TOOL),
    },
    ...barSetupSteps({
      key: '1', partId: PART, length: '35', past: ran,
      intro: 'Der Bolzen braucht 35 mm Ausspannlänge: ZB 34 plus ZA 1. Tür auf, Futter anklicken, 35 mm, „Spannen“, Tür zu.',
    }),
    ...runInSteps({
      key: '1', requires: ['simulation', 'spannen1'], past: ran,
      intro: 'Alles eingerichtet: Drück AUTO. Wir fahren den Bolzen im Einzelsatz ein, das Gewinde schaust du dir in Ruhe an.',
    }),
    {
      id: 'entnehmen', goal: 'Nimm den Bolzen heraus', place: 'maschine', teaches: ['entnehmen'],
      voll: 'Der Bolzen liegt in den Spänen. Tür auf, Teil anklicken und herausnehmen.',
      marks: (c) => (s(c).door === 'zu' ? ['panel:Tür'] : ['area:teil']),
      done: (c) => s(c).inspection?.partId === PART,
      // nach der Entscheidung liegt das Teil nicht mehr am Messplatz, entnommen ist es trotzdem
      holds: (c) => s(c).inspection?.partId === PART || s(c).parts.some((p) => p.partId === PART),
      requires: ['durchlauf1'],
    },
    {
      id: 'lehrring', goal: 'Der Gewindelehrring', place: 'maschine', mood: 'zeigt', teaches: ['gewinde', 'messplatz'],
      voll: 'Ein Gewinde misst man nicht mit dem Messschieber, sondern mit dem Gewindelehrring. Die Gut-Seite muss sich von Hand ganz aufschrauben lassen, sonst ist das Gewinde zu dick. Die rot markierte Ausschuss-Seite darf höchstens zwei Gänge greifen, sonst ist es zu dünn.',
      normal: 'Gewindelehrring: Gut-Seite muss ganz drauf, Ausschuss-Seite höchstens zwei Gänge.',
      marks: ['soft:Messplatz'],
    },
    {
      id: 'messen', goal: 'Miss den Bolzen, auch das Gewinde', place: 'maschine', teaches: ['messplatz', 'gewinde'],
      voll: 'Drück „Messplatz“ und dann „Nächstes Maß“, bis alles gemessen ist. Beim Gewinde nimmt der Platz von selbst den Lehrring M12 6g.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Nächstes Maß'] : ['soft:Messplatz']),
      done: (c) => (s(c).inspection?.partId === PART && s(c).inspection!.rows.every((r) => r.reading !== null)) || s(c).released,
      requires: ['entnehmen'],
    },
    {
      id: 'ergebnis', goal: 'Was der Lehrring sagt', place: 'maschine', mood: 'zeigt', teaches: ['gewinde'],
      voll: (c) => {
        if (isScrap(c, PART)) return `Das Teil ist Ausschuss: ${badParts(c, PART).slice(0, 2).join(' und ')}. Eine Lehre sagt nur „passt“ oder „passt nicht“, kein Maß in Hundertsteln.`;
        const gauge = 'Gut-Seite geht, Ausschuss-Seite nicht: Das Gewinde passt. Mehr sagt eine Lehre nicht, kein Maß in Hundertsteln.';
        return needsSecondSide(c, PART) ? `${gauge} Das Teil ist gut, nur die 2. Seite fehlt noch, die kannst du jetzt machen.` : `${gauge} Ginge die Gut-Seite nicht drauf, hilft beim nächsten Teil eine Korrektur ΔX am Gewindemeißel.`;
      },
      marks: ['sel:.mc-protocol'],
    },
    {
      id: 'entscheiden', goal: 'Entscheide über den Bolzen', place: 'maschine', teaches: ['entscheiden'],
      voll: (c) => {
        if (isScrap(c, PART)) return 'Das Teil ist nicht zu retten: Drück „Ausschuss“.';
        if (needsSecondSide(c, PART)) return 'Der Bolzen ist gut, nur die Rückseite fehlt. Mit „Teil verw. 1. Spannung fertig“ legst du ihn für die 2. Seite zurück, oder du verschrottest ihn mit „Ausschuss“.';
        return 'Der Bolzen ist fertig: „Teil verwenden, komplett fertig“.';
      },
      marks: (c) => benchMarks(c, PART, 'soft:Teil verw. komplett fertig'),
      done: (c) => ['fertig', 'spannung1', 'ausschuss'].some((d) => c.since(`entschieden-${d}`) > 0),
      requires: ['entnehmen'],
    },
  ],
};
