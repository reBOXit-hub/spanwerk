import { createDefaultHeader } from '../../cnc/program';
import { findTool } from '../../cnc/toolTable';
import { formatDecimal } from '../../core/decimal';
import { buildProgram, programDone } from '../../core/programTasks';
import type { Game } from '../../core/game';
import type { Lesson, LessonStep, StepContext } from '../../core/tutorial';
import { scratchWheel, activeProgram, badParts, barSetupSteps, beforeFace, benchMarks, cycleStep, doorShut, faceMove, firstProgramId, headerStep, isScrap, lastProblems, newProgramMarks, onPart, ownProgram, programAdvice, programMarks, programValues, runInSteps, secondProgramId, tsmAdvice, tsmDone, tsmMarks, wheelArrow } from './helpers';
import { BOLT, SPACER_1, SPACER_2 } from './tasks';

const PART = 'distanzbolzen';
const FINISHER = 'SCHLICHTER_35';
const session = (c: StepContext) => c.game.session;
const run = (c: StepContext) => session(c).run;
const halves = (c: StepContext) => session(c).halfPartCount(PART) + (session(c).halfWaiting ? 1 : 0);
/** ein wirklich gutes, fertiges Teil */
const finished = (c: StepContext) => session(c).parts.some((p) => p.partId === PART && p.finished && p.decision === 'verwendet' && p.trulyBad.length === 0);
const bench = (c: StepContext) => session(c).inspection?.partId === PART;
const benchSide = (c: StepContext) => (bench(c) ? session(c).inspection!.side : 0);
/** Die erste Seite ist geschafft */
const firstDone = (c: StepContext) => halves(c) > 0 || session(c).clamp?.kind === 'halbfertig' || finished(c) || benchSide(c) === 2;
/** Das Programm der ersten Seite ist durchgelaufen */
const firstRan = (c: StepContext) => (onPart(c, PART) && session(c).clamp?.kind !== 'halbfertig' && run(c)?.state === 'fertig') || session(c).fallen !== null || bench(c) || firstDone(c);
/** Das Programm der zweiten Seite ist durchgelaufen */
const secondRan = (c: StepContext) => (session(c).clamp?.kind === 'halbfertig' && session(c).clamp!.finished) || benchSide(c) === 2 || finished(c);
const secondBegun = (c: StepContext) => secondRan(c) || (session(c).clamp?.kind === 'halbfertig' && run(c) !== null && run(c)!.state !== 'bereit');
const zeroSet = (c: StepContext) => session(c).zeroState === 'ok' && onPart(c, PART) && session(c).job?.program.header.workOffset === 'G54' && session(c).zero?.clampId === session(c).clamp?.id;

/** Gerade ist kein Teil in Arbeit, auf dem Messplatz oder zum Umspannen da */
const nothingLeft = (c: StepContext) => {
  const s = session(c);
  return !firstDone(c) && !bench(c) && !s.fallen && !s.busy && !(s.clamp?.touched && !s.clamp.remainder);
};

/** Das erste Teil ist Ausschuss oder falsch entschieden: zurück auf Anfang */
const lostPart: LessonStep['fallback'] = (c) => (nothingLeft(c) && session(c).parts.at(-1)?.partId === PART ? 'ausschuss' : null);
/** In der zweiten Spannung ist das Halbteil verloren, auch durch einen Crash */
const lostHalf: LessonStep['fallback'] = (c) => (nothingLeft(c) ? 'ausschuss' : null);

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
    'Lass beim Abstechen 0,2 mm Aufmaß stehen. Auf der zweiten Seite planst du es ab und drehst im selben Zyklus die Fase.',
    'Die zweite Spannung bekommt ein eigenes Programm. Nullpunkt bleibt G54, er wird nach dem Umspannen durch Ankratzen neu gesetzt.',
  ],
  samples: ['t3-distanzbolzen-s1', 't3-distanzbolzen-s2'],
  prepare: ensureSource,
  wanted: (c, stepId) => {
    if (/^(spannen|werkzeuge|nullpunkt|auto|einzelsatz|regler|start|lineal|durchlauf)1$/.test(stepId) || ['entnehmen1', 'messen1', 'halb', 'ausschuss'].includes(stepId)) return firstProgramId(c, PART);
    if (/^(auto|einzelsatz|regler|start|lineal|durchlauf)2$/.test(stepId) || ['umspannen', 'tsm2', 'anfahren2', 'ankratzen2', 'nullpunkt2', 'freifahren2', 'entnehmen2', 'messen2', 'fertig2'].includes(stepId)) return secondProgramId(c, PART);
    return null;
  },
  steps: [
    {
      id: 'ziel', goal: 'Ein neues, ganz ähnliches Teil: der Distanzbolzen', place: 'programm', mood: 'zeigt', teaches: ['kopieren', 'zwei-spannungen'],
      voll: 'Als Nächstes drehst du einen Distanzbolzen, der sieht fast aus wie dein Anschlagbolzen. Wir schreiben dafür gleich ein neues Programm. Damit du nicht von vorn anfängst, kopieren wir vorher die Zyklen aus dem Programm, das gerade offen ist.',
    },
    {
      id: 'butzen', goal: 'Warum zwei Spannungen?', place: 'programm', mood: 'ernst', teaches: ['zwei-spannungen', 'butzen'],
      voll: 'Beim Abstechen bleibt hinten in der Mitte ein kleiner Butzen. Beim Anschlagbolzen war das ausnahmsweise erlaubt, normalerweise darf er nicht stehen bleiben. Darum wird das Teil umgedreht gespannt und die zweite Seite bearbeitet.',
    },
    {
      id: 'markieren', goal: 'Markier alle fünf Zyklen des Bolzens und kopiere sie', place: 'programm', teaches: ['kopieren'],
      voll: 'Klick auf N1, drück „Markieren“, dann klick auf N5: Alle fünf sind markiert. Jetzt „Kopieren“.',
      normal: 'Markier N1 bis N5 des Anschlagbolzens und kopiere sie.',
      advice: (c) => (c.ui.control?.mode === 'mask' ? 'Das ist die Maske eines Zyklus. Brich sie mit Esc ab.' : null),
      marks: (c) => {
        const control = c.ui.control;
        if (control?.mode === 'mask') return ['soft:Abbrechen'];
        if (control?.mode !== 'plan') return ['mode:PRG'];
        if (!control.marking) return control.selected === 0 ? ['soft:Markieren'] : ['row:N1'];
        return control.selected >= activeProgram(c).steps.length - 1 ? ['soft:Kopieren'] : [`row:N${activeProgram(c).steps.length}`];
      },
      done: (c) => (c.ui.control?.copied ?? 0) >= 5 || ownProgram(c, PART),
    },
    {
      id: 'neu', goal: 'Leg ein neues Programm für den Distanzbolzen an', place: 'manager', teaches: ['neues-programm', 'ordner'],
      voll: 'Jetzt PM und „Neu“, Name zum Beispiel DISTANZ_S1, Zeichnung „Distanzbolzen“. S1 steht für Seite 1. Mit „Neuer Ordner“ kannst du deine Programme später nach Kunden sortieren.',
      normal: 'Neues Programm zur Zeichnung „Distanzbolzen“, Name etwa DISTANZ_S1. Ordner helfen dir später beim Sortieren.',
      marks: (c) => newProgramMarks(c, 'Distanzbolzen'),
      done: (c) => ownProgram(c, PART) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    {
      id: 'einfuegen', goal: 'Füg die kopierten Zyklen ein', place: 'programm', teaches: ['kopieren'],
      voll: 'Drück „Einfügen“, dann stehen alle fünf Zyklen im neuen Programm. So machst du das bei ähnlichen Teilen immer.',
      advice: (c) => ((c.ui.control?.copied ?? 0) === 0 && onPart(c, PART) ? 'Es ist nichts kopiert. Öffne noch einmal das Programm des Anschlagbolzens und kopiere die fünf Zyklen.' : null),
      marks: (c) => ((c.ui.control?.copied ?? 0) === 0 ? ['mode:PM'] : c.ui.control?.mode === 'mask' ? ['soft:Abbrechen'] : ['soft:Einfügen']),
      done: (c) => onPart(c, PART) && activeProgram(c).steps.length >= 5,
    },
    {
      id: 'anpassen', goal: 'Pass das Programm an die neue Zeichnung an', place: 'programm', teaches: ['fase', 'zwei-spannungen', 'abstechen'],
      voll: 'Drei Dinge ändern sich: Beide Längs-Zyklen gehen bis Z1 −45, das Abstechen liegt bei Z0 −40,2, und beim Schlichten längs kommt bei Kante 1 eine Fase von 1 mm dazu. Doppelklick auf eine Zeile öffnet sie. Die 0,2 mm extra sind das Aufmaß für die zweite Seite.',
      normal: 'Pass die Längen an (40 mm plus 0,2 mm Aufmaß für die zweite Seite) und gib dem Längsschlichten bei Kante 1 eine Fase von 1 mm.',
      tip: 'Beide Längs-Zyklen: Z1 −45. Schlichten längs: Kante 1 Fase 1. Abstechen: Z0 −40,2.',
      values: () => programValues(SPACER_1),
      advice: (c, exact) => programAdvice(c, SPACER_1, exact),
      marks: (c) => programMarks(c, SPACER_1),
      done: (c) => (onPart(c, PART) && c.ui.control?.mode !== 'mask' && programDone(activeProgram(c), SPACER_1)) || firstDone(c),
    },
    {
      id: 'sim1', goal: 'Simuliere Seite 1', place: 'programm', teaches: ['simulation'],
      voll: 'Erst simulieren, dann fahren. Drück „Simulation“ und lass sie durchlaufen.',
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => (c.since('sim-gut') > 0 && onPart(c, PART)) || firstDone(c),
    },
    {
      id: 'ausschuss', goal: 'Das Teil ist Ausschuss. Noch einmal von Seite 1', place: 'steuerung', mood: 'ernst', hidden: true, teaches: ['entscheiden'],
      voll: (c) => `Das passiert jedem: ${lastProblems(c, PART)}. So ein Teil darf nicht weiter, darum fertigen wir ein neues und beginnen wieder bei Seite 1. Prüf vorher im Arbeitsplan, ob das Programm stimmt; ich sag dir gleich, wenn etwas nicht passt.`,
      wenig: (c) => `Ausschuss: ${lastProblems(c, PART)}. Noch einmal von Seite 1.`,
    },
    {
      id: 'pruefen1', goal: 'Das Programm der Seite 1 muss stimmen', place: 'programm', teaches: ['pruefung'], quiet: true,
      voll: 'Im Programm der ersten Seite stimmt etwas nicht, daher kam der Ausschuss. Stell es richtig, der Hinweis unten sagt dir, was.',
      advice: (c, exact) => (onPart(c, PART) ? programAdvice(c, SPACER_1, exact) : 'Öffne mit PM das Programm der ersten Seite.'),
      marks: (c) => (onPart(c, PART) ? programMarks(c, SPACER_1) : ['mode:PM']),
      done: (c) => c.game.library.managerPrograms.some((f) => f.partId === PART && programDone(f.program, SPACER_1)) || firstDone(c),
    },
    ...barSetupSteps({
      key: '1', partId: PART, length: '49', past: firstRan,
      intro: 'Jetzt an die Maschine, wie beim Bolzen: JOG, Tür auf, Futter anklicken, Stange auf 49 mm spannen, Tür zu. 49 sind ZB 48 plus ZA 1.',
    }),
    ...runInSteps({
      key: '1', requires: ['spannen1', 'nullpunkt1'], past: firstRan,
      intro: 'Alles eingerichtet. Drück AUTO, dann fahren wir Seite 1 genauso vorsichtig ein wie den Bolzen.',
    }),
    {
      id: 'entnehmen1', goal: 'Nimm das Teil heraus', place: 'maschine', teaches: ['entnehmen'],
      voll: 'Tür auf und das Teil aus den Spänen holen. Schau dir die Rückseite an: Da sitzt der Butzen.',
      marks: (c) => (session(c).door === 'zu' ? ['panel:Tür'] : ['area:teil']),
      done: (c) => bench(c) || firstDone(c),
      requires: ['durchlauf1'],
    },
    {
      id: 'messen1', goal: 'Miss alle Merkmale der ersten Seite', place: 'maschine', teaches: ['messplatz', 'zwei-spannungen'],
      voll: 'Drück „Messplatz“ und dann „Nächstes Maß“, bis alles gemessen ist. Die Länge ist ein Zwischenmaß: Im Protokoll steht unter „Aufmaß“, wie viel noch übrig ist. Merk dir diesen Wert, den brauchst du gleich beim Ankratzen.',
      normal: 'Miss alles. Wichtig ist das gemessene Aufmaß der Länge, das gibst du gleich beim Ankratzen ein.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Nächstes Maß'] : ['soft:Messplatz']),
      done: (c) => (benchSide(c) === 1 && session(c).inspection!.rows.every((r) => r.reading !== null)) || firstDone(c),
      requires: ['entnehmen1'],
      fallback: lostPart,
    },
    {
      id: 'korrektur-zeigt', goal: 'Was die Werkzeugkorrektur gemacht hat', place: 'maschine', mood: 'zeigt', teaches: ['verschleisskorrektur'],
      voll: (c) => {
        const wear = findTool(session(c).toolTable, FINISHER)?.wearX ?? 0;
        const row = session(c).inspection?.rows.find((r) => r.dimension.kind === 'diameter');
        if (wear >= -0.0005 || !row || row.reading === null) return 'Schau auf den Durchmesser im Protokoll. Er darf zwischen 19,8 und 20,2 mm liegen, kleine Abweichungen sind also in Ordnung.';
        return `Siehst du den Durchmesser? Er ist ${formatDecimal(-wear, 2)} mm kleiner geworden, das kommt von der Korrektur ΔX, die du beim Schlichter eingetragen hast. Schlimm ist das hier nicht, die Toleranz reicht von 19,8 bis 20,2 mm.`;
      },
      marks: ['sel:.mc-protocol'],
    },
    {
      id: 'halb', goal: 'Entscheide über das Teil', place: 'maschine', teaches: ['entscheiden', 'zwei-spannungen'],
      voll: (c) => (isScrap(c, PART)
        ? `Dieses Teil ist leider nichts geworden: ${badParts(c, PART).slice(0, 2).join(' und ')}. Das lässt sich nicht retten, also drück „Ausschuss“. Danach machen wir es noch einmal zusammen.`
        : 'Das Teil ist noch nicht komplett, also „Teil verwenden, 1. Spannung fertig“. Es liegt dann für die zweite Seite bereit.'),
      marks: (c) => benchMarks(c, PART, 'soft:Teil verw. 1. Spannung fertig'),
      done: firstDone,
      requires: ['entnehmen1'],
      fallback: lostPart,
    },
    {
      id: 'neu2', goal: 'Leg ein zweites Programm für die Rückseite an', place: 'manager', teaches: ['neues-programm', 'zwei-spannungen'],
      voll: 'PM, „Neu“, Name DISTANZ_S2, wieder die Zeichnung „Distanzbolzen“. Jede Spannung bekommt ihr eigenes Programm.',
      advice: (c) => (c.ui.control?.mode === 'mask' ? 'Brich die Maske mit Esc ab und drück PM.' : null),
      marks: (c) => (c.ui.control?.mode === 'mask' ? ['soft:Abbrechen'] : newProgramMarks(c, 'Distanzbolzen')),
      done: (c) => (ownProgram(c, PART, true) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask')) || secondProgramId(c, PART) !== null || finished(c),
      holds: (c) => ownProgram(c, PART, true) || secondProgramId(c, PART) !== null || finished(c),
      requires: ['halb'],
      fallback: lostHalf,
    },
    headerStep(SPACER_2, 'kopf2', {
      goal: 'Programmkopf für Seite 2 ausfüllen',
      voll: 'Doppelklick auf „Programmkopf“. Der Nullpunkt bleibt G54, wir setzen ihn nach dem Umspannen einfach neu. XA 20, so dick ist das Teil jetzt; ZA 0,2 ist das Aufmaß; ZB −10: 10 mm schauen heraus, der Rest sitzt fest in den Backen.',
      normal: 'Im Programmkopf: G54, XA 20, ZA 0,2 (Aufmaß) und ZB −10. Mehr muss nicht herausschauen, so sitzt das Teil fester.',
      teaches: ['programmkopf', 'nullpunkt-manuell'],
      requires: ['neu2'],
      past: (c) => c.game.library.managerPrograms.some((f) => f.partId === PART && programDone(f.program, SPACER_2)) || finished(c),
    }),
    cycleStep(SPACER_2, 0, {
      goal: 'Ein Zyklus: Rückseite planen, mit Fase',
      voll: 'Hier reicht ein einziger Zyklus, der Durchmesser ist ja schon fertig. Drück „Drehen“ und „Abspannen“, nimm den SCHLICHTER_35, „▽▽▽ Schlichten“ und Richtung „plan“. X0 ist genau 20, und bei Kante 3 kommt die Fase von 1 mm dazu: Das ist die Außenkante, so plant und fast er in einem Zug.',
      normal: 'Mit dem Schlichter die Rückseite auf Z0 planen; X0 ist genau Ø 20, und Kante 3 bekommt die Fase von 1 mm.',
      tip: 'X0 20, Z0 0,2, Z1 0, X1 −0,8, Kante 3 Fase 1. Der Durchmesser wird nicht noch einmal geschlichtet.',
      teaches: ['planen', 'fase'],
      second: true,
      requires: ['neu2'],
      past: (c) => c.game.library.managerPrograms.some((f) => f.partId === PART && programDone(f.program, SPACER_2)) || finished(c),
    }),
    {
      id: 'pruefen2', goal: 'Das Programm der Seite 2 muss stimmen', place: 'programm', teaches: ['pruefung'], quiet: true,
      voll: 'Im Programm der Rückseite stimmt noch etwas nicht. Der Hinweis unten sagt dir, was.',
      advice: (c, exact) => (ownProgram(c, PART, true) ? programAdvice(c, SPACER_2, exact) : 'Öffne mit PM das Programm der zweiten Seite.'),
      marks: (c) => (ownProgram(c, PART, true) ? programMarks(c, SPACER_2) : ['mode:PM']),
      done: (c) => c.game.library.managerPrograms.some((f) => f.partId === PART && programDone(f.program, SPACER_2)) || finished(c),
      requires: ['neu2'],
    },
    {
      id: 'sim2', goal: 'Simuliere Seite 2', place: 'programm', teaches: ['simulation'],
      voll: 'Auch das simulieren wir. Die Steuerung kennt dein halbes Teil nicht und rechnet mit einem glatten Zylinder, das ist in Ordnung.',
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => c.since('sim-gut') > 0 || secondBegun(c),
      requires: ['pruefen2'],
    },
    {
      id: 'umspannen', goal: 'Leg das Halbteil umgedreht ein', place: 'jog', teaches: ['zwei-spannungen', 'spannen'],
      voll: 'JOG, Tür auf, Futter anklicken. Nimm „Halbteil (2. Spannung)“ und „Einlegen“: Es liegt hinten am Anschlag an, eine Länge stellst du hier nicht ein. Dann Tür zu.',
      normal: 'Tür auf, Futter anklicken, „Halbteil“ einlegen, Tür zu. Der Anschlag im Spindelrohr hält die Länge.',
      marks: (c) => {
        const s = session(c);
        if (c.ui.control?.dialog === 'rohteil') return ['text:Halbteil', 'text:Einlegen'];
        if (s.spindle.on) return ['panel:Reset'];
        if (s.clamp?.kind === 'halbfertig') return ['panel:Tür'];
        return s.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
      },
      done: (c) => (session(c).clamp?.kind === 'halbfertig' && doorShut(c)) || secondBegun(c),
      holds: (c) => session(c).clamp?.kind === 'halbfertig' || secondBegun(c),
      requires: ['pruefen2'],
      fallback: lostHalf,
    },
    {
      id: 'tsm2', goal: 'Schlichter mit 1500 1/min einschalten (M3)', place: 'jog', teaches: ['tsm', 'nullpunkt-manuell'],
      voll: '„Auto“ geht hier nicht, denn die Maschine weiß nicht, wie viel Aufmaß das Teil hat. Also kratzen wir an. Öffne „T, S, M“, tipp auf T und wähl den SCHLICHTER_35, dann S 1500, M3 und „Übernehmen“.',
      normal: 'Zum Ankratzen den Schlichter mit etwa 1500 1/min einschalten.',
      values: () => [['T Werkzeug', FINISHER], ['S Drehzahl', '1500'], ['M Drehrichtung', 'M3 rechts']],
      advice: (c) => tsmAdvice(c, FINISHER, 800, 2500),
      marks: (c) => tsmMarks(c, FINISHER, 800, 2500),
      done: (c) => tsmDone(c, FINISHER, 800, 2500) || zeroSet(c) || secondBegun(c),
      requires: ['umspannen'],
      fallback: lostHalf,
    },
    {
      id: 'anfahren2', goal: 'Fahr die Schneide vor die Planfläche', place: 'jog', teaches: ['achsen', 'nullpunkt-manuell'],
      voll: 'Fahr mit −Z bis gut einen Zentimeter vor das Teil und dann mit −X auf die Höhe der Fläche, der Pfeil zeigt die Richtung. Nicht bis zur Mitte: Dort sitzt der Butzen.',
      advice: (c) => faceMove(c)?.text ?? null,
      marks: (c) => [faceMove(c)?.key ?? 'panel:−X'],
      done: (c) => beforeFace(c) || session(c).contact !== null || zeroSet(c) || secondBegun(c),
      requires: ['umspannen'],
      fallback: lostHalf,
    },
    {
      id: 'ankratzen2', goal: 'Kratz mit dem Handrad die Planfläche an', place: 'jog', teaches: ['ankratzen', 'handrad', 'nullpunkt-manuell'],
      voll: 'Handrad auf Z und Schritt 0,1, bis die Schneide etwa 0,5 mm vor der Fläche steht. Dann auf 0,01 umschalten und langsam weiter, bis ein feiner Span fliegt. Danach Z nicht mehr bewegen!',
      advice: (c) => {
        const g = session(c).realGap();
        if (!session(c).spindle.on) return 'Die Spindel steht. Schalt sie unter „T, S, M“ wieder ein, sonst bricht die Platte.';
        if (session(c).toolId !== FINISHER) return `In Arbeitsstellung steht ${session(c).toolId ?? 'kein Werkzeug'}. Wähl unter „T, S, M“ den ${FINISHER}.`;
        if (!beforeFace(c) && g && g.Z > 0.3) return faceMove(c)?.text ?? null;
        return g && g.Z > 0.005 ? scratchWheel(c, g.Z).text : null;
      },
      marks: (c) => {
        if (!tsmDone(c, FINISHER, 800, 2500)) return tsmMarks(c, FINISHER, 800, 2500);
        const g = session(c).realGap();
        if (!beforeFace(c) && g && g.Z > 0.3 && faceMove(c)) return [faceMove(c)!.key];
        return [scratchWheel(c, g?.Z ?? null).mark];
      },
      arrow: (c) => (c.ui.control?.wheelAxis === 'Z' ? wheelArrow('Z', -1, 'Handrad −Z') : null),
      done: (c) => session(c).contact !== null || zeroSet(c) || secondBegun(c),
      requires: ['umspannen', 'tsm2'],
      fallback: lostHalf,
    },
    {
      id: 'nullpunkt2', goal: 'Setz den Nullpunkt mit dem gemessenen Aufmaß', place: 'jog', teaches: ['nullpunkt-manuell'],
      voll: (c) => {
        const known = session(c).clamp?.knownAllowance;
        return `Angekratzt, aber das allein reicht nicht: Jetzt musst du den Nullpunkt setzen. Drück „Werkstück vermessen“, trag bei „Z hier =“ dein gemessenes Aufmaß${known !== null && known !== undefined ? ` ${formatDecimal(known, 2)}` : ''} ein und drück rechts „Nullpunkt setzen“. So weiß die Maschine, wie viel noch runter muss.`;
      },
      normal: 'Unter „Werkstück vermessen“ das gemessene Aufmaß eintragen und den Nullpunkt setzen.',
      values: (c) => {
        const known = session(c).clamp?.knownAllowance;
        return known === null || known === undefined ? [] : [['Z hier', formatDecimal(Math.round((known - session(c).scratchDepth) * 100) / 100, 2)]];
      },
      advice: (c) => {
        const s = session(c);
        if (!s.contact) return 'Die Schneide berührt die Fläche nicht mehr. Dreh sie mit dem Handrad in Z noch einmal heran, bis Späne fliegen.';
        if (s.scratchDepth > 0.05) return `Beim Ankratzen sind schon ${formatDecimal(s.scratchDepth, 2)} mm weggegangen. Zieh sie vom Aufmaß ab, der Wert oben stimmt schon.`;
        return null;
      },
      marks: (c) => {
        if (!session(c).contact) return c.ui.control?.wheelAxis !== 'Z' ? ['panel:Z'] : ['sel:.mc-wheel'];
        return c.ui.control?.panel === 'werkstueck' ? ['sel:.mc-form input', 'soft:Nullpunkt setzen'] : ['soft:Werkstück vermessen'];
      },
      done: (c) => zeroSet(c) || secondBegun(c),
      requires: ['umspannen'],
      fallback: lostHalf,
    },
    {
      id: 'freifahren2', goal: 'Fahr mit +Z und +X vom Teil weg', place: 'jog', teaches: ['achsen'],
      voll: 'Der Nullpunkt sitzt. Fahr erst mit +Z ein Stück weg, dann mit +X nach oben, wie du es gelernt hast.',
      marks: (c) => ((session(c).realGap()?.Z ?? 99) < 3 ? ['panel:+Z'] : ['panel:+X']),
      done: (c) => ((session(c).realGap()?.Z ?? 99) >= 3 && (session(c).realGap()?.X ?? 99) >= 2) || session(c).mode === 'AUTO' || secondBegun(c),
      requires: ['umspannen', 'nullpunkt2'],
      fallback: lostHalf,
    },
    ...runInSteps({
      key: '2', requires: ['umspannen', 'nullpunkt2'], past: secondRan, fallback: lostHalf,
      intro: 'Reset schaltet die Spindel aus, dann drück AUTO. Auch die zweite Seite fahren wir vorsichtig ein, denn den Nullpunkt hast du von Hand gesetzt.',
    }),
    {
      id: 'entnehmen2', goal: 'Nimm das fertige Teil heraus', place: 'maschine', teaches: ['entnehmen'],
      voll: 'Tür auf, das Teil anklicken, festhalten und loslassen. Es liegt dann auf dem Messplatz.',
      marks: (c) => (session(c).door === 'zu' ? ['panel:Tür'] : ['area:teil']),
      done: (c) => benchSide(c) === 2 || finished(c),
      requires: ['durchlauf2'],
      fallback: lostHalf,
    },
    {
      id: 'messen2', goal: 'Miss alle Merkmale', place: 'maschine', teaches: ['messplatz'],
      voll: 'Drück „Messplatz“ und dann „Nächstes Maß“, bis alles gemessen ist. Was du in der 1. Spannung schon gemessen hast, steht bereits im Protokoll („1. Sp.“), neu sind nur die fertige Länge 40 mm und die hintere Fase.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Nächstes Maß'] : ['soft:Messplatz']),
      done: (c) => (benchSide(c) === 2 && session(c).inspection!.rows.every((r) => r.reading !== null)) || finished(c),
      requires: ['entnehmen2'],
      fallback: lostHalf,
    },
    {
      id: 'fertig2', goal: 'Entscheide über das Teil', place: 'maschine', teaches: ['entscheiden'],
      voll: (c) => (isScrap(c, PART)
        ? `Das Teil passt nicht zur Zeichnung: ${badParts(c, PART).slice(0, 2).join(' und ')}. So darf es nicht zum Kunden, also drück „Ausschuss“. Danach fangen wir bei Seite 1 noch einmal an, ich bleib dabei.`
        : 'Alle Maße passen, Butzen und Fase sind erledigt. Nimm „Teil verwenden, komplett fertig“.'),
      marks: (c) => benchMarks(c, PART, 'soft:Teil verw. komplett fertig'),
      done: finished,
      requires: ['entnehmen2'],
      fallback: lostHalf,
    },
  ],
};
