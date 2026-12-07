import { programDone, stepDone, headerDeviations } from '../../core/programTasks';
import type { Game } from '../../core/game';
import type { Order } from '../../core/orders';
import { formatDecimal } from '../../core/decimal';
import { LEAVE, type Lesson, type LessonStep, type StepContext } from '../../core/tutorial';
import { scratchWheel, activeProgram, allMeasured, badParts, barSetupSteps, beforeFace, benchMarks, clamped, cycleStep, faceMove, firstProgramId, headerStep, inAuto, isScrap, lastProblems, newProgramMarks, onPart, ownProgram, practiceOrder, probeMove, programAdvice, programMarks, programValues, runInSteps, secondProgramId, tsmAdvice, tsmDone, tsmMarks, wheelArrow } from './helpers';
import { CAP_1, CAP_2 } from './tasks';

const PART = 'hb-0008';
const FINISHER = 'SCHLICHTER_35';
const session = (c: StepContext) => c.game.session;
const order = practiceOrder;
const progress = (c: StepContext) => {
  const o = order(c);
  return o ? c.game.progress(o) : null;
};
const status = (c: StepContext): Order['status'] | null => order(c)?.status ?? null;
/** 0 = angefragt, 1 = angenommen, 2 = auf der Maschine, 3 = fertig, 4 = geliefert */
const stage = (c: StepContext) => ({ anfrage: 0, angenommen: 1, maschine: 2, fertig: 3, geliefert: 4, abgelehnt: -1, verfallen: -1 })[status(c) ?? 'abgelehnt'];
const halfOrDone = (c: StepContext) => {
  const p = progress(c);
  return p ? p.done + p.half + (session(c).clamp?.kind === 'halbfertig' && !session(c).halfWaiting ? 1 : 0) + (session(c).inspection?.side === 2 ? 1 : 0) : 0;
};
const doneParts = (c: StepContext) => progress(c)?.done ?? 0;
const bothHalves = (c: StepContext) => halfOrDone(c) >= (order(c)?.quantity ?? 2) || stage(c) >= 3;
const firstProgram = (c: StepContext) => c.game.library.managerPrograms.some((f) => f.partId === PART && programDone(f.program, CAP_1));
const secondProgram = (c: StepContext) => c.game.library.managerPrograms.some((f) => f.partId === PART && CAP_2.steps.every((t) => stepDone(f.program, t)) && headerDeviations(f.program, CAP_2).length === 0);

const run = (c: StepContext) => session(c).run;
/** Das Programm der ersten Seite ist durchgelaufen */
const firstRan = (c: StepContext) => (onPart(c, PART) && session(c).clamp?.kind !== 'halbfertig' && run(c)?.state === 'fertig') || session(c).fallen !== null || session(c).inspection?.partId === PART || halfOrDone(c) > 0 || stage(c) >= 3;
const secondZero = (c: StepContext) => session(c).zeroState === 'ok' && onPart(c, PART) && session(c).job?.program.header.workOffset === 'G54';
const halfClamped = (c: StepContext) => session(c).clamp?.kind === 'halbfertig';
/** Auf der zweiten Seite ist schon geschnitten worden, oder ein Teil ist ganz fertig */
const secondBegun = (c: StepContext) => doneParts(c) > 0 || stage(c) >= 3 || session(c).inspection?.side === 2 || (halfClamped(c) && (session(c).clamp!.finished || (run(c) !== null && run(c)!.state !== 'bereit')));
/** Das Programm der zweiten Seite ist durchgelaufen */
const secondRan = (c: StepContext) => doneParts(c) > 0 || stage(c) >= 3 || session(c).inspection?.side === 2 || (halfClamped(c) && session(c).clamp!.finished);
/** Gerade ist nichts in Arbeit und nichts auf dem Messplatz */
const idle = (c: StepContext) => {
  const s = session(c);
  return !s.inspection && !s.fallen && !s.busy && !(s.clamp?.touched && !s.clamp.remainder);
};
/** Das Erstteil ist Ausschuss: zurück zu Seite 1 */
const lostFirst: LessonStep['fallback'] = (c) => (stage(c) === 2 && idle(c) && halfOrDone(c) === 0 && session(c).parts.at(-1)?.partId === PART ? 'ausschuss1' : null);

/** Nicht mehr genug gute oder halbe Teile für den Auftrag: nachfertigen */
const tooFew: LessonStep['fallback'] = (c) => (stage(c) === 2 && idle(c) && !bothHalves(c) ? 'ausschuss' : null);

/** Weg zurück zum Auftrag im ERP (etwa nach einem Abstecher zum Stahlkontor), dann der Knopf dort */
function erpMarks(c: StepContext, there: string): readonly string[] {
  const pc = c.ui.pc;
  if (!pc) return [];
  if (pc.site !== 'erp') return pc.site === 'post' ? ['text:im ERP öffnen||sel:.pc-tab[data-site="erp"]'] : ['sel:.pc-tab[data-site="erp"]'];
  if (pc.erpTab !== 'auftraege') return ['text:Fertigungsaufträge'];
  return pc.orderId === order(c)?.id ? [there] : ['text:Anzeigen'];
}

/** Es muss einen offenen Übungsauftrag geben; abgelehnt oder verfallen: Brinkmann fragt noch einmal. */
function ensureOrder(game: Game, fresh = false): void {
  const gone = (o: Order | undefined) => !o || o.status === 'abgelehnt' || o.status === 'verfallen';
  let open = game.tutorial.order === null ? undefined : game.orders.find(game.tutorial.order);
  if (gone(open) || (fresh && open?.status === 'geliefert')) {
    open = game.orders.orders.find((o) => o.partId === PART && !o.replaces && !gone(o) && o.status !== 'geliefert') ?? game.orders.practiceOrder(game.clock.day) ?? undefined;
    game.tutorial.order = open?.id ?? null;
  }
  if (!open) return;
  // im Tutorial soll der Termin nicht davonlaufen
  if (open.status === 'anfrage') open.validUntil = Math.max(open.validUntil, game.clock.day + 1);
  if (open.status !== 'geliefert' && open.status !== 'fertig') open.dueDay = Math.max(open.dueDay, game.clock.day + 1);
}

/** Lektion 7: ein Auftrag von der E-Mail bis zum Geld */
export const LESSON_7: Lesson = {
  id: 'auftrag',
  title: 'Ein ganzer Auftrag',
  summary: 'E-Mail, ERP, Material, Serie, Versand und Geld',
  learned: [
    'E-Mail prüfen, annehmen, im ERP Material reservieren und für die Maschine freigeben.',
    'Programm mit der Zeichnung des Auftrags anlegen, Erstteil einfahren, Rest in Serie.',
    'Am Versandtisch verschicken: Pünktlich und fehlerfrei bringt Geld und eine bessere Marktstellung.',
  ],
  prepare: ensureOrder,
  guard: (game) => ensureOrder(game),
  wanted: (c, stepId) => {
    if (/^(spannen|werkzeuge|nullpunkt|auto|einzelsatz|regler|start|lineal|durchlauf)1$/.test(stepId) || ['entnehmen1', 'messen1', 'erstteil', 'weggehen', 'zweites', 'nachfertigen'].includes(stepId)) return firstProgramId(c, PART);
    return /^(auto|einzelsatz|regler|start|lineal|durchlauf)2$/.test(stepId) || ['umspannen', 'tsm2', 'anfahren2', 'ankratzen2', 'nullpunkt2', 'freifahren2', 'teil1', 'fertigstellen'].includes(stepId) ? secondProgramId(c, PART) : null;
  },
  steps: [
    {
      id: 'start', goal: 'Dein erster echter Auftrag wartet', place: 'werkstatt', mood: 'freut', object: 'buero', teaches: ['post'],
      voll: 'Jetzt wird Geld verdient! Auf dem Büro-PC liegt eine Anfrage von Hof Brinkmann. Wenn Post da ist, wippt über dem Büro ein Briefumschlag.',
      marks: ['object:buero'],
    },
    {
      id: 'pc', goal: 'Setz dich an den PC im Büro', place: 'werkstatt', object: 'buero', teaches: ['post'],
      voll: 'Geh ins Büro unten links und drück {benutzen}. Am PC steht die Zeit still.',
      marks: ['object:buero'],
      done: (c) => c.ui.pc !== null || stage(c) >= 1,
    },
    {
      id: 'mail', goal: 'Öffne die Anfrage von Hof Brinkmann', place: 'pc', teaches: ['post', 'anfrage'],
      voll: 'Im Posteingang klickst du auf „Anfrage Zaunpfosten-Kappe“. Darunter hängen die Auftragskarte und die Zeichnung.',
      marks: (c) => (c.ui.pc?.site === 'post' ? ['text:Anfrage Zaunpfosten-Kappe'] : ['text:Posteingang']),
      done: (c) => (c.ui.pc?.mailOpen === true && c.ui.pc.mailOrder === order(c)?.id) || stage(c) >= 1,
    },
    {
      id: 'pruefen', goal: 'Prüf die Anfrage: Lohnt sich das?', place: 'pc', mood: 'zeigt', teaches: ['anfrage', 'machbarkeit', 'termin'],
      voll: 'Schau auf Werkstoff, Stückzahl, Termin und Preis. Zu spät geliefert kostet 20 % Strafe, ein Eilzuschlag bringt manchmal mehr. Ob dir ein Werkzeug fehlt, sag ich dir gleich darunter.',
      marks: ['sel:.pc-card', 'sel:.pc-drawing'],
    },
    {
      id: 'annehmen', goal: 'Bestätige den Auftrag', place: 'pc', teaches: ['annehmen'],
      voll: 'Zwei Kappen, Ø 28 × 18 aus Baustahl, zwei Spannungen: Das kannst du. Klick auf „Auftrag bestätigen“. Absagen kostet nichts, aber wer oft absagt, wird seltener gefragt.',
      normal: 'Zwei Kappen mit zwei Spannungen, das kannst du. Bestätige den Auftrag.',
      marks: ['text:Auftrag bestätigen'],
      done: (c) => stage(c) >= 1,
    },
    {
      id: 'erp', goal: 'Öffne den Auftrag im ERP', place: 'pc', teaches: ['erp'],
      voll: 'Der Auftrag steht jetzt im ERP, das ist deine Fertigungsplanung. Klick auf „Auftrag … im ERP öffnen“ oder oben auf „ERP“.',
      marks: (c) => (c.ui.pc?.site === 'post' ? ['text:im ERP öffnen', 'text:ERP'] : ['text:Anzeigen']),
      done: (c) => (c.ui.pc?.site === 'erp' && c.ui.pc.erpTab === 'auftraege' && c.ui.pc.orderId === order(c)?.id) || stage(c) >= 2,
    },
    {
      id: 'reservieren', goal: 'Reservier eine Stange S235JR Ø 30', place: 'pc', teaches: ['reservieren'],
      voll: 'Der Kunde verlangt S235JR. Im Lager liegt eine Stange Ø 30, die reicht für beide Kappen. Klick dahinter auf „Reservieren“; es passt nur der bestellte Werkstoff.',
      marks: (c) => erpMarks(c, 'text:Reservieren'),
      done: (c) => order(c)?.supply != null || stage(c) >= 2,
    },
    {
      id: 'kaufen-erklaert', goal: 'Und wenn kein Material da ist?', place: 'pc', mood: 'zeigt', teaches: ['material-kaufen'],
      voll: 'Fehlt Material, bringt dich „Bedarf bestellen“ zum Stahlkontor Eisenmann. Express kommt sofort und kostet 40 % mehr, Standard kommt morgen um 6. Was du kaufst, liegt danach im Materiallager.',
      marks: ['text:Bedarf bestellen', 'text:Stahlkontor Eisenmann'],
    },
    {
      id: 'freigeben', goal: 'Gib den Auftrag für die Bauer DL 180 frei', place: 'pc', teaches: ['freigeben', 'quests'],
      voll: 'Klick auf „Freigeben für Bauer DL 180“. Damit liegt das Material an der Maschine, und die Zeichnung erscheint dort im Verzeichnis. Rechts am Bildschirmrand siehst du den Auftrag ab jetzt als Karte mit Fortschritt.',
      advice: (c) => (c.ui.pc && c.ui.pc.site !== 'erp' ? 'Zurück ins ERP: oben auf den Reiter „ERP“, dann beim Auftrag „Anzeigen“.' : null),
      marks: (c) => erpMarks(c, 'text:Freigeben für'),
      done: (c) => stage(c) >= 2,
      requires: ['annehmen'],
    },
    {
      id: 'maschine', goal: 'Geh an die Drehmaschine', place: 'werkstatt', object: 'drehmaschine', teaches: ['fortsetzen'],
      voll: 'PC mit Esc verlassen und ab an die Maschine. Läuft dort schon ein Auftrag, fragt das Spiel später, ob du fortsetzen oder abbrechen willst; beim Abbrechen kommt das Material ins Lager zurück.',
      normal: 'Ab an die Maschine. Einen angefangenen Auftrag kannst du dort später fortsetzen oder abbrechen.',
      marks: ['object:drehmaschine'],
      done: (c) => c.ui.place === 'steuerung' || firstProgram(c) || stage(c) >= 3,
    },
    {
      id: 'kopieren-tipp', goal: 'Schruppzyklus kopieren und zum Schlichten machen', place: 'steuerung', mood: 'zeigt', teaches: ['kopieren', 'schruppen-schlichten'],
      voll: 'Ein Tipp, der viel Arbeit spart: Ein Schlichtzyklus hat fast dieselben Maße wie der Schruppzyklus davor. Klick den fertigen Schruppzyklus an, „Kopieren“, dann „Einfügen“, und stell in der Kopie nur Werkzeug, „▽▽▽ Schlichten“, Vorschub und V um.',
    },
    {
      id: 'neu1', goal: 'Leg das Programm für Seite 1 an', place: 'manager', teaches: ['neues-programm', 'zeichnungsverzeichnis'],
      voll: 'PM, „Neu“, Name KAPPE_S1. Die Zeichnung findest du unter „Aktuelle Aufträge“, sie heißt „Zaunpfosten-Kappe“.',
      advice: (c) => (c.ui.control?.mode === 'mask' ? 'Brich die Maske mit Esc ab und drück PM.' : null),
      marks: (c) => (c.ui.control?.mode === 'mask' ? ['soft:Abbrechen'] : newProgramMarks(c, 'Zaunpfosten-Kappe', 'Aktuelle Aufträge')),
      done: (c) => (ownProgram(c, PART) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask')) || firstProgram(c) || stage(c) >= 3,
      requires: ['freigeben'],
    },
    {
      id: 'programm1', goal: 'Schreib das Programm für Seite 1', place: 'programm', teaches: ['kopieren', 'fase', 'schruppen-schlichten'],
      voll: 'Erst schruppen: plan, dann längs auf Ø 28 bis Z −23. Dann beide Schruppzyklen kopieren, hinten einfügen und die Kopien zum Schlichten machen, längs mit Fase 1 an Kante 1. Zum Schluss das Abstechen bei Z0 −18,2.',
      normal: 'Erst schruppen (plan, dann längs), dann schlichten: Ø 28, 18 mm plus 0,2 mm Aufmaß, vorne Fase 1. Schruppzyklen kannst du kopieren und auf Schlichten umstellen.',
      values: () => programValues(CAP_1),
      advice: (c, exact) => programAdvice(c, CAP_1, exact),
      marks: (c) => (ownProgram(c, PART) ? programMarks(c, CAP_1) : ['mode:PM']),
      done: (c) => (onPart(c, PART) && c.ui.control?.mode !== 'mask' && programDone(activeProgram(c), CAP_1)) || (firstProgram(c) && c.ui.control?.mode !== 'mask') || stage(c) >= 3,
      requires: ['freigeben'],
    },
    {
      id: 'sim1', goal: 'Simuliere Seite 1', place: 'programm', teaches: ['simulation'],
      voll: 'Kein Teil ohne Simulation. Schau vor allem, dass der Abstecher nicht in die Backen fährt.',
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => (c.since('sim-gut') > 0 && onPart(c, PART)) || halfOrDone(c) > 0 || stage(c) >= 3,
    },
    {
      id: 'ausschuss1', goal: 'Das Erstteil ist Ausschuss. Noch einmal', place: 'steuerung', mood: 'ernst', hidden: true, teaches: ['entscheiden'],
      voll: (c) => `Das passiert: ${lastProblems(c, PART)}. So ein Teil bekommt der Kunde nicht. Wir prüfen zuerst das Programm und fahren dann noch ein Erstteil.`,
      wenig: (c) => `Ausschuss: ${lastProblems(c, PART)}. Noch ein Erstteil.`,
    },
    {
      id: 'pruefen1', goal: 'Das Programm der Seite 1 muss stimmen', place: 'programm', teaches: ['pruefung'], quiet: true,
      voll: 'Im Programm der ersten Seite stimmt etwas nicht, daher kam der Ausschuss. Stell es richtig, der Hinweis unten sagt dir, was.',
      advice: (c, exact) => (onPart(c, PART) ? programAdvice(c, CAP_1, exact) : 'Öffne mit PM das Programm der ersten Seite.'),
      marks: (c) => (onPart(c, PART) ? programMarks(c, CAP_1) : ['mode:PM']),
      done: (c) => firstProgram(c) || stage(c) >= 3,
    },
    ...barSetupSteps({
      key: '1', partId: PART, length: '27', past: firstRan,
      intro: 'Jetzt einrichten: JOG, Tür auf, Futter anklicken, Stange auf 27 mm spannen, Tür zu. 27 sind ZB 26 plus ZA 1.',
    }),
    ...runInSteps({
      key: '1', requires: ['spannen1', 'nullpunkt1'], past: firstRan,
      intro: 'Alles grün. Drück AUTO, dann fahren wir das Erstteil ein.',
    }),
    {
      id: 'entnehmen1', goal: 'Nimm das Erstteil heraus', place: 'maschine', teaches: ['entnehmen'],
      voll: 'Tür auf, das Teil in den Spänen anklicken, festhalten und loslassen.',
      marks: (c) => (session(c).door === 'zu' ? ['panel:Tür'] : ['area:teil']),
      done: (c) => session(c).inspection?.partId === PART || halfOrDone(c) >= 1 || stage(c) >= 3,
      requires: ['durchlauf1'],
    },
    {
      id: 'erstteil', goal: 'Miss das Erstteil und entscheide', place: 'maschine', teaches: ['messplatz', 'entscheiden', 'freigabe', 'fortschritt'],
      voll: (c) => (isScrap(c, PART)
        ? `Das Teil passt nicht: ${badParts(c, PART).slice(0, 2).join(' und ')}. Drück „Ausschuss“, dann stellen wir die Ursache ab und fahren noch eins.`
        : 'Drück „Messplatz“, dann „Nächstes Maß“, bis alles gemessen ist. Passt alles, nimm „Teil verwenden, 1. Spannung fertig“. Unten am Bildschirm siehst du den Fortschritt des Auftrags.'),
      marks: (c) => benchMarks(c, PART, 'soft:Teil verw. 1. Spannung fertig'),
      done: (c) => halfOrDone(c) >= 1 || stage(c) >= 3,
      requires: ['entnehmen1'],
      fallback: lostFirst,
    },
    {
      id: 'weggehen', goal: 'Starte das zweite Teil und geh in die Werkstatt', place: 'maschine', teaches: ['weggehen', 'freigabe'],
      voll: 'Das Programm ist freigegeben, jetzt läuft es ohne Halt. Spann nach, drück in AUTO NC-Start und geh mit „◂ Werkstatt“ weg: Die Maschine arbeitet allein weiter, die Signalleuchte ist grün. Umspannen und Messen machst du aber immer selbst.',
      normal: 'Nachspannen, NC-Start und in die Werkstatt gehen. Ein freigegebenes Programm läuft allein bis zum Ende.',
      marks: (c) => (run(c)?.state === 'laeuft' ? [LEAVE] : machineMarks(c, 'stange')),
      advice: (c) => (session(c).released ? null : onPart(c, PART) ? 'Dieses Programm ist noch nicht freigegeben. Fahr das Teil ganz durch, miss es und verwende es.' : 'Öffne KAPPE_S1 im Programm-Manager.'),
      done: (c) => c.since('weggegangen') > 0 || bothHalves(c),
    },
    {
      id: 'zweites', goal: 'Hol das zweite Teil und leg es auch als „1. Spannung“ weg', place: 'maschine', teaches: ['entnehmen', 'entscheiden'],
      voll: 'Geh zurück an die Maschine, wenn die Leuchte gelb ist. Teil herausnehmen, messen, „1. Spannung fertig“. Dann liegen beide Kappen für Seite 2 bereit.',
      advice: (c) => (run(c)?.state === 'laeuft' ? 'Die Maschine läuft noch. Mit 4× oder dem Zeitraffer geht es schneller.' : isScrap(c, PART) ? `Das Teil ist Ausschuss: ${badParts(c, PART)[0]}.` : null),
      marks: (c) => machineMarks(c, 'stange'),
      done: bothHalves,
      requires: ['programm1'],
    },
    {
      id: 'neu2', goal: 'Leg das Programm für Seite 2 an', place: 'manager', teaches: ['neues-programm', 'zwei-spannungen'],
      voll: 'PM, „Neu“, KAPPE_S2, dieselbe Zeichnung unter „Aktuelle Aufträge“.',
      advice: (c) => (c.ui.control?.mode === 'mask' ? 'Brich die Maske mit Esc ab und drück PM.' : null),
      marks: (c) => (c.ui.control?.mode === 'mask' ? ['soft:Abbrechen'] : newProgramMarks(c, 'Zaunpfosten-Kappe', 'Aktuelle Aufträge')),
      done: (c) => (ownProgram(c, PART, true) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask')) || secondProgram(c) || stage(c) >= 3,
      holds: (c) => ownProgram(c, PART, true) || secondProgramId(c, PART) !== null || stage(c) >= 3,
      requires: ['zweites'],
    },
    headerStep(CAP_2, 'kopf2', {
      goal: 'Programmkopf für Seite 2 ausfüllen',
      voll: 'Doppelklick auf „Programmkopf“: G54, XA 28, ZA 0,2. ZB ist −9, das reicht zum Planen, und der Rest steckt sicher in den Backen.',
      normal: 'Programmkopf: G54, XA 28, ZA 0,2 und ZB −9.',
      teaches: ['programmkopf'],
      requires: ['neu2'],
      past: (c) => secondProgram(c) || stage(c) >= 3,
    }),
    cycleStep(CAP_2, 0, {
      goal: 'Rückseite planen, mit Fase',
      voll: 'Wie beim Distanzbolzen ein einziger Zyklus: „Drehen“, „Abspannen“, SCHLICHTER_35, „▽▽▽ Schlichten“, Richtung „plan“. X0 ist genau 28, Z0 0,2, Z1 0, X1 −0,8. Bei Kante 3 kommt die Fase 1.',
      normal: 'Ein Planzyklus mit dem Schlichter: X0 genau 28, Kante 3 mit Fase 1.',
      teaches: ['planen', 'fase'],
      second: true,
      requires: ['neu2'],
      past: (c) => secondProgram(c) || stage(c) >= 3,
    }),
    {
      id: 'programm2', goal: 'Das Programm der Seite 2 muss stimmen', place: 'programm', teaches: ['pruefung'], quiet: true,
      voll: 'Im Programm der Rückseite stimmt noch etwas nicht. Der Hinweis unten sagt dir, was.',
      advice: (c, exact) => (ownProgram(c, PART, true) ? programAdvice(c, CAP_2, exact) : 'Öffne mit PM das Programm der zweiten Seite.'),
      marks: (c) => (ownProgram(c, PART, true) ? programMarks(c, CAP_2) : ['mode:PM']),
      done: (c) => (secondProgram(c) && c.ui.control?.mode !== 'mask') || stage(c) >= 3,
      holds: (c) => secondProgram(c) || stage(c) >= 3,
      requires: ['neu2'],
    },
    {
      id: 'sim2', goal: 'Simuliere Seite 2', place: 'programm', teaches: ['simulation'],
      voll: 'Einmal simulieren, dann geht es an die Maschine.',
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => c.since('sim-gut') > 0 || doneParts(c) > 0 || stage(c) >= 3,
    },
    {
      id: 'umspannen', goal: 'Leg das erste Halbteil umgedreht ein', place: 'jog', teaches: ['zwei-spannungen', 'spannen'],
      voll: 'JOG, Tür auf, Futter anklicken. Nimm „Halbteil (2. Spannung)“ und „Einlegen“, dann Tür zu.',
      marks: (c) => {
        const s = session(c);
        if (c.ui.control?.dialog === 'rohteil') return ['text:Halbteil', 'text:Einlegen'];
        if (s.spindle.on) return ['panel:Reset'];
        if (halfClamped(c)) return ['panel:Tür'];
        return s.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
      },
      done: (c) => (halfClamped(c) && session(c).door === 'zu') || secondBegun(c),
      holds: (c) => halfClamped(c) || secondBegun(c),
      requires: ['programm2'],
      fallback: tooFew,
    },
    {
      id: 'tsm2', goal: 'Schlichter mit 1500 1/min einschalten (M3)', place: 'jog', teaches: ['tsm', 'nullpunkt-manuell'],
      voll: 'Zum Ankratzen den SCHLICHTER_35: „T, S, M“, auf T tippen und wählen, S 1500, M3, „Übernehmen“.',
      values: () => [['T Werkzeug', FINISHER], ['S Drehzahl', '1500'], ['M Drehrichtung', 'M3 rechts']],
      advice: (c) => tsmAdvice(c, FINISHER, 800, 2500),
      marks: (c) => tsmMarks(c, FINISHER, 800, 2500),
      done: (c) => tsmDone(c, FINISHER, 800, 2500) || secondZero(c) || secondBegun(c),
      requires: ['umspannen'], fallback: tooFew,
    },
    {
      id: 'anfahren2', goal: 'Fahr die Schneide vor die Planfläche', place: 'jog', teaches: ['achsen'],
      voll: 'Mit −Z vor das Teil und mit −X auf die Höhe der Fläche, der Pfeil zeigt die Richtung. Die Mitte meidest du, dort sitzt der Butzen.',
      advice: (c) => faceMove(c)?.text ?? null,
      marks: (c) => [faceMove(c)?.key ?? 'panel:−X'],
      done: (c) => beforeFace(c) || session(c).contact !== null || secondZero(c) || secondBegun(c),
      requires: ['umspannen'], fallback: tooFew,
    },
    {
      id: 'ankratzen2', goal: 'Kratz mit dem Handrad die Planfläche an', place: 'jog', teaches: ['ankratzen', 'handrad'],
      voll: 'Handrad auf Z und Schritt 0,1, bis die Schneide etwa 0,5 mm vor der Fläche steht. Dann auf 0,01 umschalten und langsam weiter, bis ein feiner Span fliegt. Danach Z nicht mehr bewegen.',
      advice: (c) => {
        const g = session(c).realGap();
        if (!tsmDone(c, FINISHER, 800, 2500)) return tsmAdvice(c, FINISHER, 800, 2500) ?? 'Die Spindel steht. Schalt sie unter „T, S, M“ ein, sonst bricht die Platte.';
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
      done: (c) => session(c).contact !== null || secondZero(c) || secondBegun(c),
      requires: ['umspannen', 'tsm2'], fallback: tooFew,
    },
    {
      id: 'nullpunkt2', goal: 'Setz den Nullpunkt mit dem gemessenen Aufmaß', place: 'jog', teaches: ['nullpunkt-manuell'],
      voll: (c) => {
        const known = session(c).clamp?.knownAllowance;
        return `Nach dem Ankratzen gehört immer der Nullpunkt gesetzt: „Werkstück vermessen“, bei „Z hier =“ das gemessene Aufmaß${known !== null && known !== undefined ? ` ${formatDecimal(known, 2)}` : ''} eintragen und rechts „Nullpunkt setzen“. Das zweite Teil liegt später am selben Anschlag, dafür gilt er weiter.`;
      },
      values: (c) => {
        const known = session(c).clamp?.knownAllowance;
        return known === null || known === undefined ? [] : [['Z hier', formatDecimal(Math.round((known - session(c).scratchDepth) * 100) / 100, 2)]];
      },
      advice: (c) => (!session(c).contact ? 'Die Schneide berührt die Fläche nicht mehr. Dreh sie in Z noch einmal heran, bis Späne fliegen.' : session(c).scratchDepth > 0.05 ? `Beim Ankratzen sind schon ${formatDecimal(session(c).scratchDepth, 2)} mm weggegangen, der Wert oben ist schon angepasst.` : null),
      marks: (c) => {
        if (!session(c).contact) return c.ui.control?.wheelAxis !== 'Z' ? ['panel:Z'] : ['sel:.mc-wheel'];
        return c.ui.control?.panel === 'werkstueck' ? ['sel:.mc-form input', 'soft:Nullpunkt setzen'] : ['soft:Werkstück vermessen'];
      },
      done: (c) => secondZero(c) || secondBegun(c),
      requires: ['umspannen'], fallback: tooFew,
    },
    {
      id: 'freifahren2', goal: 'Fahr mit +Z und +X vom Teil weg', place: 'jog', teaches: ['achsen'],
      voll: 'Erst mit +Z ein Stück weg, dann mit +X nach oben.',
      marks: (c) => ((session(c).realGap()?.Z ?? 99) < 3 ? ['panel:+Z'] : ['panel:+X']),
      done: (c) => ((session(c).realGap()?.Z ?? 99) >= 3 && (session(c).realGap()?.X ?? 99) >= 2) || inAuto(c) || secondBegun(c),
      requires: ['umspannen', 'nullpunkt2'], fallback: tooFew,
    },
    ...runInSteps({
      key: '2', requires: ['umspannen', 'nullpunkt2'], past: secondRan, fallback: tooFew,
      intro: 'Reset schaltet die Spindel aus, dann AUTO. Auch die Rückseite wird beim ersten Teil eingefahren.',
    }),
    {
      id: 'teil1', goal: 'Teil herausnehmen, messen, „komplett fertig“', place: 'maschine', teaches: ['entnehmen', 'messplatz', 'entscheiden'],
      voll: (c) => (isScrap(c, PART)
        ? `Das Teil ist Ausschuss: ${badParts(c, PART).slice(0, 2).join(' und ')}. Drück „Ausschuss“, dann fertigen wir ein neues nach.`
        : 'Tür auf, Teil herausnehmen, „Messplatz“, alles messen. Wenn alles passt: „komplett fertig“.'),
      marks: (c) => machineMarks(c, 'halbfertig'),
      done: (c) => doneParts(c) >= 1 || stage(c) >= 3,
      requires: ['programm2'], fallback: tooFew,
    },
    {
      id: 'fertigstellen', goal: 'Mach auch das zweite Teil fertig', place: 'maschine', teaches: ['nullpunkt-manuell', 'zwei-spannungen', 'abnahme'],
      voll: 'Jetzt das zweite: Halbteil einlegen, Tür zu, AUTO, NC-Start. Es liegt am selben Anschlag, der Nullpunkt gilt also weiter. Dann messen und „komplett fertig“, damit ist der Auftrag fertig.',
      normal: 'Zweites Halbteil einlegen, fahren, messen, „komplett fertig“. Der Nullpunkt gilt weiter.',
      advice: (c) => {
        const s = session(c);
        if (stage(c) < 2) return 'Der Auftrag ist nicht mehr auf der Maschine. Gib ihn am PC im ERP wieder frei.';
        if (!ownProgram(c, PART, true)) return 'Öffne KAPPE_S2 im Programm-Manager.';
        if (s.inspection) return isScrap(c, PART) ? `Das Teil ist Ausschuss: ${badParts(c, PART)[0]}.` : 'Das Teil liegt am Messplatz: messen und „komplett fertig“.';
        if (!clamped(c)) return 'Tür auf, Futter anklicken, Halbteil einlegen, Tür zu.';
        if (s.zeroState !== 'ok') return faceMove(c)?.text ?? 'Der Nullpunkt für die Rückseite fehlt: ankratzen und das Aufmaß eintragen.';
        return null;
      },
      marks: (c) => machineMarks(c, 'halbfertig'),
      done: (c) => stage(c) >= 3,
      fallback: tooFew,
    },
    {
      id: 'ausschuss', goal: 'Ein Teil fehlt: noch einmal von Seite 1', place: 'steuerung', mood: 'ernst', hidden: true, teaches: ['entscheiden'],
      voll: (c) => `Das Teil ist Ausschuss: ${lastProblems(c, PART)}. Der Kunde will zwei gute Kappen, also fertigen wir eine nach. Wir gehen dafür noch einmal Seite 1 und Seite 2 durch.`,
      wenig: (c) => `Ausschuss: ${lastProblems(c, PART)}. Fertige ein Teil nach.`,
    },
    {
      id: 'nachfertigen', goal: 'Fertige Seite 1 noch einmal', place: 'maschine', hidden: true, teaches: ['spannen', 'entnehmen'],
      voll: 'Öffne KAPPE_S1 und prüf im Arbeitsplan, ob alles stimmt. Dann Stange auf 27 mm spannen, Nullpunkt „Auto“, AUTO, NC-Start, herausnehmen, messen, „1. Spannung fertig“.',
      advice: (c, exact) => {
        const s = session(c);
        const program = onPart(c, PART) ? programAdvice(c, CAP_1, exact) : 'Öffne KAPPE_S1 im Programm-Manager.';
        if (program) return program;
        if (s.fallen) return 'Das Teil liegt in den Spänen. Tür auf und herausnehmen.';
        if (s.inspection) return isScrap(c, PART) ? `Auch dieses Teil ist Ausschuss: ${badParts(c, PART)[0]}.` : 'Das Teil liegt am Messplatz: messen und „1. Spannung fertig“.';
        if (!clamped(c)) return 'Es ist nichts gespannt: Tür auf, Futter anklicken, 27 mm, Tür zu.';
        if (!allMeasured(c)) return probeMove(c)?.text ?? 'Ein Werkzeug ist noch nicht vermessen.';
        return s.zeroState !== 'ok' ? 'Der Nullpunkt fehlt: JOG, „Werkstück vermessen“, „Auto“.' : null;
      },
      marks: (c) => (onPart(c, PART) && !programDone(activeProgram(c), CAP_1) && c.ui.control?.mode !== 'machine' ? programMarks(c, CAP_1) : machineMarks(c, 'stange')),
      done: (c) => bothHalves(c),
    },
    {
      id: 'nachfertigen2', goal: 'Und noch einmal Seite 2', place: 'maschine', hidden: true, teaches: ['zwei-spannungen'],
      voll: 'Jetzt KAPPE_S2 öffnen, das Halbteil einlegen und wie vorhin fertig drehen. Seite 1 hat G54 inzwischen neu gesetzt, also kratzt du die Rückseite wieder an. Am Ende messen und „komplett fertig“.',
      advice: (c, exact) => {
        const s = session(c);
        if (!ownProgram(c, PART, true)) return 'Öffne KAPPE_S2 im Programm-Manager.';
        const program = programAdvice(c, CAP_2, exact);
        if (program) return program;
        if (s.inspection) return isScrap(c, PART) ? `Das Teil ist Ausschuss: ${badParts(c, PART)[0]}.` : 'Das Teil liegt am Messplatz: messen und „komplett fertig“.';
        if (!clamped(c)) return 'Tür auf, Futter anklicken, Halbteil einlegen, Tür zu.';
        if (s.zeroState !== 'ok') return faceMove(c)?.text ?? 'Der Nullpunkt für die Rückseite fehlt: ankratzen und das Aufmaß eintragen.';
        return null;
      },
      marks: (c) => (ownProgram(c, PART, true) && c.ui.control?.mode !== 'machine' && programAdvice(c, CAP_2, true) ? programMarks(c, CAP_2) : machineMarks(c, 'halbfertig')),
      done: (c) => stage(c) >= 3,
      fallback: tooFew,
    },
    {
      id: 'versand', goal: 'Verschick den Auftrag am Versandtisch', place: 'werkstatt', object: 'versandtisch', windows: ['versandtisch'], teaches: ['versand'],
      voll: 'Der Auftrag ist fertig! Über dem Versandtisch wippt ein Paket. Geh hin, drück {benutzen} und klick auf „Versenden“.',
      marks: (c) => (c.ui.window === 'versandtisch' ? ['text:Versenden'] : ['object:versandtisch']),
      done: (c) => stage(c) >= 4,
    },
    {
      id: 'abnahme', goal: 'Lies die Abnahme des Kunden', mood: 'freut', teaches: ['abnahme', 'marktstellung', 'geld', 'reklamation'],
      voll: 'Der Kunde prüft jedes Teil. Gute Teile bringen Geld und verbessern deine Marktstellung, schlechte werden nicht bezahlt, und am nächsten Morgen kommt eine Reklamation, manchmal mit Nachlieferung. Je besser du am Markt stehst, desto mehr Kunden melden sich.',
      marks: ['sel:.ws-window', 'sel:.ws-rep', 'sel:.ws-money'],
    },
  ],
};

/** Nächster Handgriff an der Maschine, vom Spannen bis zum Entscheiden */
function machineMarks(c: StepContext, kind: 'stange' | 'halbfertig'): readonly string[] {
  const s = session(c);
  const control = c.ui.control;
  if (control?.mode !== 'machine') return ['mode:JOG'];
  if (control.bench) return s.inspection?.rows.every((r) => r.reading !== null) ? [isScrap(c, PART) ? 'soft:Ausschuss' : kind === 'stange' ? 'soft:Teil verw. 1. Spannung fertig' : 'soft:Teil verw. komplett fertig'] : ['soft:Nächstes Maß'];
  if (control.dialog === 'rohteil') return kind === 'halbfertig' ? ['text:Halbteil', 'text:Einlegen'] : Math.abs(control.clampLength - s.requiredProtrusion) > 0.3 ? ['sel:.mc-slider'] : ['text:Spannen (Enter)'];
  if (s.busy) return s.run?.state === 'laeuft' ? ['soft:Zeitraffer'] : ['panel:NC-Start'];
  if (s.fallen || (s.clamp?.finished && !s.clamp.remainder)) return s.door === 'zu' ? ['panel:Tür'] : ['area:teil'];
  if (s.inspection) return ['soft:Messplatz'];
  if (!clamped(c)) return s.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
  if (s.door === 'offen') return ['panel:Tür'];
  if (s.zeroState !== 'ok') {
    if (s.mode !== 'JOG') return ['mode:JOG'];
    if (kind === 'stange') return control.panel === 'werkstueck' ? ['soft:Auto'] : ['soft:Werkstück vermessen'];
    if (!s.contact && !tsmDone(c, FINISHER, 800, 2500)) return tsmMarks(c, FINISHER, 800, 2500);
    if (!s.contact) return [faceMove(c)?.key ?? 'sel:.mc-wheel'];
    return control.panel === 'werkstueck' ? ['sel:.mc-form input', 'soft:Nullpunkt setzen'] : ['soft:Werkstück vermessen'];
  }
  return s.mode === 'AUTO' ? ['panel:NC-Start'] : s.spindle.on ? ['panel:Reset'] : ['mode:AUTO'];
}
