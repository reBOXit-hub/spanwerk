import { createDefaultHeader } from '../../cnc/program';
import { buildProgram, headerDeviations, programDone, stepDone } from '../../core/programTasks';
import type { Game } from '../../core/game';
import type { Lesson, StepContext } from '../../core/tutorial';
import { activeProgram, allMeasured, clamped, doorShut, faceMove, firstProgramId, inAuto, newProgramMarks, onPart, ownProgram, programAdvice, programMarks, programValues, secondProgramId } from './helpers';
import { BOLT, SPACER_1, SPACER_2 } from './tasks';

const PART = 'distanzbolzen';
const session = (c: StepContext) => c.game.session;
const run = (c: StepContext) => session(c).run;
const halves = (c: StepContext) => session(c).halfPartCount(PART) + (session(c).halfWaiting ? 1 : 0);
const finished = (c: StepContext) => session(c).parts.some((p) => p.partId === PART && p.finished && p.decision === 'verwendet');
const bench = (c: StepContext) => session(c).inspection?.partId === PART;
/** Liegt das Programm der ersten Seite auf der Maschine, und ist es schon gelaufen? */
const firstDone = (c: StepContext) => halves(c) > 0 || session(c).clamp?.kind === 'halbfertig' || finished(c) || (bench(c) && session(c).inspection!.side === 2);
const firstRunning = (c: StepContext) => run(c) !== null || session(c).fallen !== null || bench(c) || firstDone(c);
const secondRunning = (c: StepContext) => (session(c).clamp?.kind === 'halbfertig' && (run(c) !== null || session(c).clamp!.touched)) || (bench(c) && session(c).inspection!.side === 2) || finished(c);

/** Ein Programm zum Kopieren muss da sein (auch wenn Lektion 4 übersprungen wurde). */
function ensureSource(game: Game): void {
  const own = game.library.managerPrograms.find((f) => f.partId === BOLT.partId && f.program.steps.length >= 5);
  if (own) {
    game.activateProgram(own.id);
    return;
  }
  game.library.managerPrograms.push({
    id: 'uebung-anschlagbolzen', program: buildProgram('MEIN_BOLZEN', { ...createDefaultHeader(), ZB: -38, ZI: -58, XRA: 31 }, BOLT), materialId: '11SMnPb30', partId: BOLT.partId, tutorial: false, folder: 'Tutorials',
  });
  game.activateProgram('uebung-anschlagbolzen');
}

/** Lektion 6: Teil umspannen und die Rückseite bearbeiten (Distanzbolzen T3) */
export const LESSON_6: Lesson = {
  id: 'zwei-spannungen',
  title: 'Zwei Spannungen',
  summary: 'Fasen, Programme kopieren, umspannen, ankratzen',
  learned: [
    'Nach dem Abstechen bleibt hinten ein Butzen. Darum braucht fast jedes Teil eine zweite Spannung.',
    'Lass beim Abstechen 0,5 mm Aufmaß stehen, das planst du auf der zweiten Seite ab.',
    'Die zweite Spannung bekommt ein eigenes Programm und einen eigenen Nullpunkt (G55), durch Ankratzen.',
  ],
  samples: ['t3-distanzbolzen-s1', 't3-distanzbolzen-s2'],
  prepare: ensureSource,
  wanted: (c, stepId) => {
    if (['einrichten1', 'fahren1', 'entnehmen1', 'messen1', 'halb'].includes(stepId)) return firstProgramId(c, PART);
    return ['umspannen', 'kratzen-vorbereiten', 'nullpunkt2', 'fahren2', 'fertig2'].includes(stepId) ? secondProgramId(c, PART) : null;
  },
  steps: [
    {
      id: 'ziel', goal: 'Der Distanzbolzen braucht zwei Spannungen', place: 'programm', mood: 'zeigt', teaches: ['zwei-spannungen', 'butzen'],
      voll: 'Der Distanzbolzen ist Ø 20 × 40 mm und hat an beiden Enden eine Fase. Beim Abstechen bleibt hinten ein Butzen, und die Fase dort fehlt. Also drehen wir erst die eine Seite und spannen dann um.',
    },
    {
      id: 'markieren', goal: 'Markier alle fünf Zyklen des Bolzens und kopiere sie', place: 'programm', teaches: ['kopieren'],
      voll: 'Du musst nicht alles neu schreiben. Klick auf N1, drück „Markieren“, dann klick auf N5: Alle fünf sind markiert. Jetzt „Kopieren“.',
      normal: 'Markier N1 bis N5 des Anschlagbolzens und kopiere sie.',
      marks: (c) => {
        const control = c.ui.control;
        if (control?.mode !== 'plan') return [];
        if (!control.marking) return control.selected === 0 ? ['soft:Markieren'] : ['row:N1'];
        return control.selected >= activeProgram(c).steps.length - 1 ? ['soft:Kopieren'] : [`row:N${activeProgram(c).steps.length}`];
      },
      done: (c) => (c.ui.control?.copied ?? 0) >= 5 || ownProgram(c, PART),
    },
    {
      id: 'neu', goal: 'Leg ein Programm für den Distanzbolzen an', place: 'manager', teaches: ['neues-programm', 'ordner'],
      voll: 'Jetzt PM und „Neu“, Name zum Beispiel DISTANZ_S1, Zeichnung „Distanzbolzen“. S1 steht für Seite 1. Mit „Neuer Ordner“ kannst du deine Programme später nach Kunden sortieren.',
      normal: 'Neues Programm zur Zeichnung „Distanzbolzen“, Name etwa DISTANZ_S1. Ordner helfen dir später beim Sortieren.',
      marks: (c) => newProgramMarks(c, 'Distanzbolzen'),
      done: (c) => ownProgram(c, PART) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    {
      id: 'einfuegen', goal: 'Füg die kopierten Zyklen ein', place: 'programm', teaches: ['kopieren'],
      voll: 'Drück „Einfügen“, dann stehen alle fünf Zyklen im neuen Programm. So machst du das bei ähnlichen Teilen immer.',
      marks: ['soft:Einfügen'],
      done: (c) => onPart(c, PART) && activeProgram(c).steps.length >= 5,
    },
    {
      id: 'anpassen', goal: 'Pass das Programm an die neue Zeichnung an', place: 'programm', teaches: ['fase', 'zwei-spannungen', 'abstechen'],
      voll: 'Drei Dinge ändern sich: Beide Längs-Zyklen gehen bis Z1 −45, das Abstechen liegt bei Z0 −40,5, und beim Schlichten längs kommt bei Kante 1 eine Fase von 1 mm dazu. Doppelklick auf eine Zeile öffnet sie. Die 0,5 mm extra sind das Aufmaß für die zweite Seite.',
      normal: 'Pass die Längen an (40 mm plus 0,5 mm Aufmaß für die zweite Seite) und gib dem Längsschlichten bei Kante 1 eine Fase von 1 mm.',
      tip: 'Beide Längs-Zyklen: Z1 −45. Schlichten längs: Kante 1 Fase 1. Abstechen: Z0 −40,5.',
      values: () => programValues(SPACER_1),
      advice: (c, exact) => programAdvice(c, SPACER_1, exact),
      marks: (c) => programMarks(c, SPACER_1),
      done: (c) => onPart(c, PART) && c.ui.control?.mode !== 'mask' && programDone(activeProgram(c), SPACER_1),
    },
    {
      id: 'sim1', goal: 'Simuliere Seite 1', place: 'programm', teaches: ['simulation'],
      voll: 'Erst simulieren, dann fahren. Drück „Simulation“ und lass sie durchlaufen.',
      marks: ['soft:Simulation'],
      done: (c) => c.since('sim-gut') > 0 && onPart(c, PART),
    },
    {
      id: 'einrichten1', goal: 'Richte die Maschine für Seite 1 ein', place: 'jog', teaches: ['spannen', 'nullpunkt-auto'],
      voll: 'Wie beim Bolzen: JOG, Tür auf, Futter anklicken, Stange auf 49 mm spannen, Tür zu. Danach „Werkstück vermessen“ und „Auto“. Die Prüfliste zeigt dir, was noch rot ist.',
      normal: 'Stange auf 49 mm spannen, Werkzeuge vermessen lassen wie sie sind, Nullpunkt mit „Auto“. Die Prüfliste hilft.',
      marks: (c) => {
        const s = session(c);
        if (c.ui.control?.dialog === 'rohteil') return Math.abs(c.ui.control.clampLength - s.requiredProtrusion) > 0.3 ? ['sel:.mc-slider'] : ['text:Spannen (Enter)'];
        if (!clamped(c)) return s.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
        if (s.door === 'offen') return ['panel:Tür'];
        if (!allMeasured(c)) return ['soft:Werkzeug vermessen', 'panel:Rev. ▸'];
        return c.ui.control?.panel === 'werkstueck' ? ['soft:Auto'] : ['soft:Werkstück vermessen'];
      },
      advice: (c) => {
        const s = session(c);
        if (s.fallen) return 'In den Spänen liegt noch ein Teil. Nimm es zuerst heraus.';
        if (clamped(c) && s.clamp!.kind === 'stange' && !s.clamp!.touched && Math.abs(s.clamp!.protrusion - s.requiredProtrusion) > 0.6) return `Gespannt sind ${Math.round(s.clamp!.protrusion)} mm, das Programm will ${Math.round(s.requiredProtrusion)} mm. Spann noch einmal.`;
        return null;
      },
      done: (c) => (onPart(c, PART) && session(c).job?.part?.id === PART && clamped(c) && allMeasured(c) && session(c).zeroState === 'ok' && doorShut(c) && Math.abs(session(c).clamp!.protrusion - session(c).requiredProtrusion) <= 0.6) || firstRunning(c),
      holds: (c) => (clamped(c) && session(c).zeroState === 'ok') || firstRunning(c),
    },
    {
      id: 'fahren1', goal: 'Fahr Seite 1 ein', place: 'auto', teaches: ['nc-start', 'einzelsatz'],
      voll: 'AUTO, Einzelsatz an, Regler auf 30 %, NC-Start. Am Prüfpunkt hinschauen, dann weiter bis zum Ende. Du kannst das schon.',
      marks: (c) => (inAuto(c) ? ['panel:NC-Start'] : ['mode:AUTO']),
      done: (c) => run(c)?.state === 'fertig' || session(c).fallen !== null || bench(c) || firstDone(c),
      requires: ['einrichten1'],
    },
    {
      id: 'entnehmen1', goal: 'Nimm das Teil heraus', place: 'maschine', teaches: ['entnehmen'],
      voll: 'Tür auf und das Teil aus den Spänen holen. Schau dir die Rückseite an: Da sitzt der Butzen.',
      marks: (c) => (session(c).door === 'zu' ? ['panel:Tür'] : ['area:teil']),
      done: (c) => bench(c) || firstDone(c),
      requires: ['fahren1'],
    },
    {
      id: 'messen1', goal: 'Miss alle Merkmale der ersten Seite', place: 'maschine', teaches: ['messplatz', 'zwei-spannungen'],
      voll: 'Ab an den Messplatz. Die Länge ist ein Zwischenmaß: Im Protokoll steht unter „Aufmaß“, wie viel noch übrig ist. Merk dir diesen Wert, den brauchst du gleich beim Ankratzen.',
      normal: 'Miss alles. Wichtig ist das gemessene Aufmaß der Länge, das gibst du gleich beim Ankratzen ein.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Nächstes Maß'] : ['soft:Messplatz']),
      done: (c) => (bench(c) && session(c).inspection!.rows.every((r) => r.reading !== null)) || firstDone(c),
      requires: ['entnehmen1'],
    },
    {
      id: 'halb', goal: 'Leg es weg als „1. Spannung fertig“', place: 'maschine', teaches: ['entscheiden', 'zwei-spannungen'],
      voll: 'Das Teil ist noch nicht komplett, also „Teil verwenden, 1. Spannung fertig“. Es liegt dann für die zweite Seite bereit.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Teil verw. 1. Spannung fertig'] : ['soft:Messplatz']),
      advice: (c) => (c.since('entschieden-fertig') > 0 ? 'Als „komplett fertig“ ist es weg, obwohl Butzen und Fase fehlen. Fahr noch ein Teil.' : c.since('entschieden-ausschuss') > 0 ? 'Als Ausschuss ist es weg. Fahr noch ein Teil.' : null),
      done: firstDone,
      requires: ['entnehmen1'],
    },
    {
      id: 'neu2', goal: 'Leg ein zweites Programm für die Rückseite an', place: 'manager', teaches: ['neues-programm', 'zwei-spannungen'],
      voll: 'PM, „Neu“, Name DISTANZ_S2, wieder die Zeichnung „Distanzbolzen“. Jede Spannung bekommt ihr eigenes Programm.',
      marks: (c) => newProgramMarks(c, 'Distanzbolzen'),
      done: (c) => (ownProgram(c, PART, true) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask')) || finished(c),
      requires: ['halb'],
    },
    {
      id: 'kopf2', goal: 'Programmkopf für Seite 2', place: 'programm', teaches: ['programmkopf', 'nullpunkt-manuell'],
      voll: 'Doppelklick auf den Programmkopf. Nullpunkt G55, damit G54 erhalten bleibt; XA 20, denn so dick ist das Teil jetzt; ZA 0,5 ist das Aufmaß. ZB −25: So weit schaut das Teil heraus, der Rest steckt in den Backen.',
      normal: 'Im Programmkopf: G55, XA 20, ZA 0,5 (Aufmaß) und ZB −25, damit noch genug Teil in den Backen steckt.',
      values: () => SPACER_2.header.map((f) => [f.label, String(f.value).replace('.', ',')] as const),
      advice: (c, exact) => {
        const control = c.ui.control;
        if (control?.mask?.context === 'kopf') return exact ? programHeaderAdvice(c) : null;
        return c.since('kopf-ok') > 0 ? programAdvice(c, SPACER_2, exact) : null;
      },
      marks: (c) => programMarks(c, SPACER_2),
      done: (c) => (onPart(c, PART) && c.ui.control?.mode !== 'mask' && headerDeviations(activeProgram(c), SPACER_2).length === 0) || finished(c),
      requires: ['neu2'],
    },
    {
      id: 'zyklen2', goal: 'Zwei Zyklen: Rückseite planen und Fase drehen', place: 'programm', teaches: ['planen', 'fase'],
      voll: 'Es reichen zwei Zyklen mit dem Schlichter. Erst „plan“ von Z0 0,5 auf Z1 0, damit sind Aufmaß und Butzen weg. Dann „längs“ mit X0 20 und X1 20 bis Z1 −2 und bei Kante 1 eine Fase von 1 mm.',
      normal: 'Mit dem Schlichter: die Rückseite auf Z0 planen, dann längs auf Ø 20 mit einer Fase von 1 mm bei Kante 1.',
      values: () => programValues(SPACER_2),
      advice: (c, exact) => programAdvice(c, SPACER_2, exact),
      marks: (c) => programMarks(c, SPACER_2),
      done: (c) => (onPart(c, PART) && c.ui.control?.mode !== 'mask' && SPACER_2.steps.every((t) => stepDone(activeProgram(c), t))) || finished(c),
      requires: ['neu2'],
    },
    {
      id: 'sim2', goal: 'Simuliere Seite 2', place: 'programm', teaches: ['simulation'],
      voll: 'Auch das simulieren wir. Die Steuerung kennt dein halbes Teil nicht und rechnet mit einem glatten Zylinder, das ist in Ordnung.',
      marks: ['soft:Simulation'],
      done: (c) => c.since('sim-gut') > 0 || finished(c),
      requires: ['zyklen2'],
    },
    {
      id: 'umspannen', goal: 'Leg das Halbteil umgedreht ein', place: 'jog', teaches: ['zwei-spannungen', 'spannen'],
      voll: 'JOG, Tür auf, Futter anklicken. Nimm „Halbteil (2. Spannung)“ und „Einlegen“: Es liegt hinten am Anschlag an, eine Länge stellst du hier nicht ein. Dann Tür zu.',
      normal: 'Tür auf, Futter anklicken, „Halbteil“ einlegen, Tür zu. Der Anschlag im Spindelrohr hält die Länge.',
      marks: (c) => {
        const s = session(c);
        if (c.ui.control?.dialog === 'rohteil') return ['text:Halbteil', 'text:Einlegen'];
        if (s.clamp?.kind === 'halbfertig') return ['panel:Tür'];
        return s.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
      },
      done: (c) => (session(c).clamp?.kind === 'halbfertig' && doorShut(c)) || secondRunning(c),
      holds: (c) => session(c).clamp?.kind === 'halbfertig' || secondRunning(c),
      requires: ['zyklen2'],
    },
    {
      id: 'kratzen-vorbereiten', goal: 'Spindel an und vor die Planfläche fahren', place: 'jog', teaches: ['tsm', 'nullpunkt-manuell'],
      voll: '„Auto“ geht hier nicht, also kratzen wir an. Unter „T, S, M“ den SCHLICHTER_35 mit S 1500 und M3 starten und vor die Stirnfläche fahren. Das Werkzeug muss vermessen sein, sonst stimmt der Nullpunkt nicht.',
      normal: 'Schlichter mit etwa 1500 1/min starten und vor die Stirnfläche fahren.',
      advice: (c) => (session(c).spindle.on ? (faceMove(c)?.text ?? null) : null),
      values: () => [['T Werkzeug', 'SCHLICHTER_35'], ['S Drehzahl', '1500'], ['M Drehrichtung', 'M3 rechts']],
      marks: (c) => {
        if (session(c).spindle.on) return [faceMove(c)?.key ?? 'panel:−X'];
        if (c.ui.control?.panel !== 'tsm') return ['soft:T, S, M'];
        return c.ui.control.tsm.rpm.trim() === '' ? ['sel:.mc-form input'] : ['soft:Übernehmen'];
      },
      done: (c) => {
        const g = session(c).realGap();
        return (session(c).spindle.on && g !== null && g.X < -3.9 && g.Z < 19 && g.Z > 0) || session(c).contact !== null || (session(c).zeroState === 'ok' && onPart(c, PART)) || secondRunning(c);
      },
      requires: ['umspannen'],
    },
    {
      id: 'nullpunkt2', goal: 'Kratz an und setz den Nullpunkt mit dem Aufmaß', place: 'jog', teaches: ['nullpunkt-manuell', 'ankratzen'],
      voll: 'Handrad Z, Schritt 0,01 oder 0,1, bis ein feiner Span fliegt. Dann „Werkstück vermessen“, bei „Z hier =“ dein gemessenes Aufmaß eintragen und „Nullpunkt setzen“. So weiß die Maschine, wie viel noch runter muss.',
      normal: 'Mit dem Handrad ankratzen, unter „Werkstück vermessen“ das gemessene Aufmaß eintragen und den Nullpunkt setzen.',
      advice: (c) => {
        const s = session(c);
        const known = s.clamp?.knownAllowance;
        if (s.scratchDepth > 0.15) return 'Du hast schon etwas weggenommen. Zieh diesen Wert vom Aufmaß ab.';
        return known !== null && known !== undefined ? `Gemessenes Aufmaß: ${String(known).replace('.', ',')} mm.` : null;
      },
      marks: (c) => {
        if (!session(c).contact) return c.ui.control?.wheelAxis !== 'Z' ? ['panel:Z'] : ['sel:.mc-wheel'];
        return c.ui.control?.panel === 'werkstueck' ? ['sel:.mc-form input', 'soft:Nullpunkt setzen'] : ['soft:Werkstück vermessen'];
      },
      done: (c) => (session(c).zeroState === 'ok' && onPart(c, PART) && session(c).job?.program.header.workOffset === 'G55') || secondRunning(c),
      requires: ['umspannen'],
    },
    {
      id: 'fahren2', goal: 'Fahr Seite 2 ein', place: 'auto', teaches: ['nc-start'],
      voll: 'Reset schaltet die Spindel aus. Dann AUTO, Einzelsatz, Regler runter und NC-Start bis zum Ende.',
      marks: (c) => (inAuto(c) ? ['panel:NC-Start'] : ['panel:Reset', 'mode:AUTO']),
      done: (c) => (session(c).clamp?.kind === 'halbfertig' && session(c).clamp!.finished) || (bench(c) && session(c).inspection!.side === 2) || finished(c),
      requires: ['umspannen', 'nullpunkt2'],
    },
    {
      id: 'fertig2', goal: 'Herausnehmen, messen, „komplett fertig“', place: 'maschine', teaches: ['entnehmen', 'messplatz', 'entscheiden'],
      voll: 'Tür auf, Teil herausnehmen, am Messplatz alles messen. Jetzt gilt die ganze Zeichnung: Länge 40 mm und beide Fasen. Wenn alles passt: „komplett fertig“.',
      marks: (c) => {
        if (c.ui.control?.bench) return session(c).inspection?.rows.every((r) => r.reading !== null) ? ['soft:Teil verw. komplett fertig'] : ['soft:Nächstes Maß'];
        if (bench(c)) return ['soft:Messplatz'];
        return session(c).door === 'zu' ? ['panel:Tür'] : ['area:teil'];
      },
      done: finished,
      requires: ['umspannen'],
    },
  ],
};

function programHeaderAdvice(c: StepContext): string | null {
  const mask = c.ui.control?.mask;
  if (!mask) return null;
  const wrong = SPACER_2.header.find((f) => (typeof f.value === 'string' ? mask.draft[f.key] !== f.value : Number(String(mask.draft[f.key] ?? '').replace(',', '.').replace('−', '-')) !== f.value && f.key !== 'ZB'));
  return wrong ? `Nächstes Feld: ${wrong.label} auf ${String(wrong.value).replace('.', ',')}, denn ${wrong.why}.` : null;
}
