import { programDone, stepDone, headerDeviations } from '../../core/programTasks';
import type { Game } from '../../core/game';
import type { Order } from '../../core/orders';
import type { Lesson, StepContext } from '../../core/tutorial';
import { allMeasured, clamped, faceMove, firstProgramId, newProgramMarks, onPart, ownProgram, practiceOrder, programAdvice, programMarks, programValues, secondProgramId } from './helpers';
import { CAP_1, CAP_2, SPACER_1 } from './tasks';

const PART = 'hb-0008';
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
  return p ? p.done + p.half + (session(c).clamp?.kind === 'halbfertig' ? 1 : 0) + (session(c).inspection?.side === 2 ? 1 : 0) : 0;
};
const doneParts = (c: StepContext) => progress(c)?.done ?? 0;
const bothHalves = (c: StepContext) => halfOrDone(c) >= (order(c)?.quantity ?? 2) || stage(c) >= 3;
const firstProgram = (c: StepContext) => c.game.library.managerPrograms.some((f) => f.partId === PART && programDone(f.program, CAP_1));
const secondProgram = (c: StepContext) => c.game.library.managerPrograms.some((f) => f.partId === PART && CAP_2.steps.every((t) => stepDone(f.program, t)) && headerDeviations(f.program, CAP_2).length === 0);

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
  summary: 'E-Mail, ERP, Material, Serie, Versand, Geld und Ruf',
  learned: [
    'E-Mail prüfen, annehmen, im ERP Material reservieren und für die Maschine freigeben.',
    'Programm mit der Zeichnung des Auftrags anlegen, Erstteil einfahren, Rest in Serie.',
    'Am Versandtisch verschicken: Pünktlich und fehlerfrei bringt Geld und Ruf.',
  ],
  prepare: ensureOrder,
  guard: (game) => ensureOrder(game),
  wanted: (c, stepId) => {
    if (['erstteil', 'weggehen', 'zweites'].includes(stepId)) return firstProgramId(c, PART);
    return stepId === 'fertigstellen' ? secondProgramId(c, PART) : null;
  },
  steps: [
    {
      id: 'start', goal: 'Dein erster echter Auftrag wartet', place: 'werkstatt', mood: 'freut', object: 'buero', teaches: ['post'],
      voll: 'Jetzt wird Geld verdient! Auf dem Büro-PC liegt eine Anfrage von Hof Brinkmann. Wenn Post da ist, wippt über dem Büro ein Briefumschlag.',
      marks: ['object:buero'],
    },
    {
      id: 'pc', goal: 'Setz dich an den PC im Büro', place: 'werkstatt', object: 'buero', teaches: ['post'],
      voll: 'Geh ins Büro unten links und drück E. Am PC steht die Zeit still.',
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
      marks: (c) => (c.ui.pc?.orderId === order(c)?.id ? ['text:Reservieren'] : ['text:Anzeigen']),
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
      marks: ['text:Freigeben für'],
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
      id: 'programm1', goal: 'Schreib das Programm für Seite 1', place: 'steuerung', teaches: ['zeichnungsverzeichnis', 'kopieren', 'fase'],
      voll: 'PM, „Neu“, Name KAPPE_S1, Zeichnung unter „Aktuelle Aufträge“. Kopier dir vorher die fünf Zyklen vom Distanzbolzen und pass sie an: XA 30, Fertig-Ø 28, Länge 18,5 mm zum Abstechen, vorne Fase 1. Ich schau auf jedes Feld mit.',
      normal: 'Neues Programm mit der Zeichnung aus „Aktuelle Aufträge“: Ø 28, 18 mm plus 0,5 mm Aufmaß, vorne Fase 1. Kopieren spart Arbeit.',
      values: () => programValues(CAP_1),
      advice: (c, exact) => programAdvice(c, CAP_1, exact),
      marks: (c) => {
        if (ownProgram(c, PART)) return programMarks(c, CAP_1);
        return (c.ui.control?.copied ?? 0) === 0 && onPart(c, SPACER_1.partId) && c.ui.control?.mode === 'plan' ? ['soft:Markieren', 'soft:Kopieren', 'mode:PM'] : newProgramMarks(c, 'Zaunpfosten-Kappe', 'Aktuelle Aufträge');
      },
      done: (c) => firstProgram(c) || stage(c) >= 3,
      requires: ['freigeben'],
    },
    {
      id: 'sim1', goal: 'Simuliere Seite 1', place: 'programm', teaches: ['simulation'],
      voll: 'Kein Teil ohne Simulation. Schau vor allem, dass der Abstecher nicht in die Backen fährt.',
      marks: ['soft:Simulation'],
      done: (c) => (c.since('sim-gut') > 0 && onPart(c, PART)) || halfOrDone(c) > 0 || stage(c) >= 3,
    },
    {
      id: 'erstteil', goal: 'Richte ein und fahr das Erstteil ein', place: 'maschine', teaches: ['spannen', 'nullpunkt-auto', 'freigabe', 'fortschritt'],
      voll: 'JOG: Stange auf 27 mm spannen, Nullpunkt „Auto“. Dann AUTO, Einzelsatz, 30 %, NC-Start. Am Ende herausnehmen, messen und „1. Spannung fertig“; unten am Bildschirm siehst du den Fortschritt des Auftrags.',
      normal: 'Einrichten, einfahren, messen, „1. Spannung fertig“. Unten am Bildschirm steht der Fortschritt des Auftrags.',
      advice: (c) => {
        const s = session(c);
        if (!onPart(c, PART)) return 'Auf der Steuerung liegt ein anderes Programm. Öffne KAPPE_S1 im Programm-Manager.';
        if (s.fallen) return 'Das Teil liegt in den Spänen. Tür auf und herausnehmen.';
        if (s.inspection) return 'Das Teil liegt am Messplatz: messen und „1. Spannung fertig“.';
        if (!clamped(c)) return 'Es ist nichts gespannt: Tür auf, Futter anklicken, 27 mm, Tür zu.';
        if (!allMeasured(c)) return 'Ein Werkzeug ist noch nicht vermessen.';
        if (s.zeroState !== 'ok') return 'Der Nullpunkt fehlt: JOG, „Werkstück vermessen“, „Auto“.';
        return null;
      },
      marks: (c) => machineMarks(c, 'stange'),
      done: (c) => halfOrDone(c) >= 1 || stage(c) >= 3,
      requires: ['programm1'],
    },
    {
      id: 'weggehen', goal: 'Starte das zweite Teil und geh in die Werkstatt', place: 'maschine', teaches: ['weggehen', 'freigabe'],
      voll: 'Das Programm ist freigegeben, jetzt läuft es ohne Halt. Spann nach, drück NC-Start und geh mit „◂ Werkstatt“ weg: Die Maschine arbeitet allein weiter, die Signalleuchte ist grün. Umspannen und Messen machst du aber immer selbst.',
      normal: 'Nachspannen, NC-Start und in die Werkstatt gehen. Ein freigegebenes Programm läuft allein bis zum Ende.',
      marks: (c) => (session(c).run?.state === 'laeuft' ? ['sel:.dt-leave'] : machineMarks(c, 'stange')),
      advice: (c) => (session(c).released ? null : onPart(c, PART) ? 'Dieses Programm ist noch nicht freigegeben. Fahr das Teil ganz durch, miss es und verwende es.' : 'Öffne KAPPE_S1 im Programm-Manager.'),
      done: (c) => c.since('weggegangen') > 0 || bothHalves(c),
    },
    {
      id: 'zweites', goal: 'Hol das zweite Teil und leg es auch als „1. Spannung“ weg', place: 'maschine', teaches: ['entnehmen', 'entscheiden'],
      voll: 'Geh zurück an die Maschine, wenn sie gelb blinkt. Teil herausnehmen, messen, „1. Spannung fertig“. Dann liegen beide Kappen für Seite 2 bereit.',
      advice: (c) => (session(c).run?.state === 'laeuft' ? 'Die Maschine läuft noch. Mit 4× oder dem Zeitraffer geht es schneller.' : null),
      marks: (c) => machineMarks(c, 'stange'),
      done: bothHalves,
      requires: ['programm1'],
    },
    {
      id: 'programm2', goal: 'Schreib das Programm für Seite 2', place: 'steuerung', teaches: ['zwei-spannungen', 'programmkopf'],
      voll: 'PM, „Neu“, KAPPE_S2, dieselbe Zeichnung. Im Programmkopf G55, XA 28, ZA 0,5 und ZB −9, weil das Teil nur 18,5 mm lang ist. Dann die Rückseite planen und längs mit Fase 1.',
      normal: 'Zweites Programm: G55, XA 28, ZA 0,5, ZB −9 (das Teil ist kurz), dann planen und längs mit Fase.',
      values: () => [...CAP_2.header.map((f) => [f.label, String(f.value).replace('.', ',')] as const), ...programValues(CAP_2)],
      advice: (c, exact) => (ownProgram(c, PART, true) ? programAdvice(c, CAP_2, exact) : null),
      marks: (c) => (ownProgram(c, PART, true) ? programMarks(c, CAP_2) : newProgramMarks(c, 'Zaunpfosten-Kappe', 'Aktuelle Aufträge')),
      done: (c) => secondProgram(c) || stage(c) >= 3,
      requires: ['zweites'],
    },
    {
      id: 'sim2', goal: 'Simuliere Seite 2', place: 'programm', teaches: ['simulation'],
      voll: 'Einmal simulieren, dann geht es an die Maschine.',
      marks: ['soft:Simulation'],
      done: (c) => c.since('sim-gut') > 0 || doneParts(c) > 0 || stage(c) >= 3,
    },
    {
      id: 'fertigstellen', goal: 'Dreh beide Rückseiten und mach die Teile „komplett fertig“', place: 'maschine', teaches: ['nullpunkt-manuell', 'zwei-spannungen', 'abnahme'],
      voll: 'Halbteil einlegen, ankratzen, Aufmaß eintragen, Nullpunkt setzen, AUTO, NC-Start. Messen, „komplett fertig“, dann das zweite: Das liegt am selben Anschlag, der Nullpunkt gilt weiter. Mit dem letzten Teil ist der Auftrag fertig.',
      normal: 'Halbteil einlegen, Nullpunkt durch Ankratzen setzen, fahren, messen, „komplett fertig“. Beim zweiten Teil gilt der Nullpunkt weiter.',
      advice: (c) => {
        const s = session(c);
        if (stage(c) < 2) return 'Der Auftrag ist nicht mehr auf der Maschine. Gib ihn am PC im ERP wieder frei.';
        if (!ownProgram(c, PART, true)) return 'Öffne KAPPE_S2 im Programm-Manager.';
        if (s.inspection) return 'Das Teil liegt am Messplatz: messen und „komplett fertig“.';
        if (!clamped(c)) return 'Tür auf, Futter anklicken, Halbteil einlegen, Tür zu.';
        if (s.zeroState !== 'ok') {
          if (!s.spindle.on && !s.contact) return 'Der Nullpunkt G55 fehlt: JOG, unter „T, S, M“ den SCHLICHTER_35 mit S 1500 starten.';
          if (!s.contact) return faceMove(c)?.text ?? 'Mit dem Handrad in Z ankratzen, bis Späne fliegen.';
          const known = s.clamp?.knownAllowance;
          return `Angekratzt: „Werkstück vermessen“, Aufmaß eintragen${known !== null && known !== undefined ? ` (gemessen ${String(known).replace('.', ',')} mm)` : ''}, „Nullpunkt setzen“.`;
        }
        return null;
      },
      marks: (c) => machineMarks(c, 'halbfertig'),
      done: (c) => stage(c) >= 3,
    },
    {
      id: 'versand', goal: 'Verschick den Auftrag am Versandtisch', place: 'werkstatt', object: 'versandtisch', teaches: ['versand'],
      voll: 'Der Auftrag ist fertig! Über dem Versandtisch wippt ein Paket. Geh hin, drück E und klick auf „Versenden“.',
      marks: (c) => (c.ui.window === 'versandtisch' ? ['text:Versenden', 'text:Verschicken'] : ['object:versandtisch']),
      done: (c) => stage(c) >= 4,
    },
    {
      id: 'abnahme', goal: 'Lies die Abnahme des Kunden', mood: 'freut', teaches: ['abnahme', 'ruf', 'geld', 'reklamation'],
      voll: 'Der Kunde prüft jedes Teil. Gute Teile bringen Geld und Ruf, schlechte werden nicht bezahlt, und am nächsten Morgen kommt eine Reklamation, manchmal mit Nachlieferung. Mit mehr Ruf melden sich neue Kunden.',
      marks: ['sel:.ws-window', 'sel:.ws-rep', 'sel:.ws-money'],
    },
  ],
};

/** Nächster Handgriff an der Maschine, vom Spannen bis zum Entscheiden */
function machineMarks(c: StepContext, kind: 'stange' | 'halbfertig'): readonly string[] {
  const s = session(c);
  const control = c.ui.control;
  if (control?.mode !== 'machine') return ['mode:JOG'];
  if (control.bench) return s.inspection?.rows.every((r) => r.reading !== null) ? [kind === 'stange' ? 'soft:Teil verw. 1. Spannung fertig' : 'soft:Teil verw. komplett fertig'] : ['soft:Nächstes Maß'];
  if (control.dialog === 'rohteil') return kind === 'halbfertig' ? ['text:Halbteil', 'text:Einlegen'] : Math.abs(control.clampLength - s.requiredProtrusion) > 0.3 ? ['sel:.mc-slider'] : ['text:Spannen (Enter)'];
  if (s.busy) return s.run?.state === 'laeuft' ? ['soft:Zeitraffer'] : ['panel:NC-Start'];
  if (s.fallen || (s.clamp?.finished && !s.clamp.remainder)) return s.door === 'zu' ? ['panel:Tür'] : ['area:teil'];
  if (s.inspection) return ['soft:Messplatz'];
  if (!clamped(c)) return s.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
  if (s.door === 'offen') return ['panel:Tür'];
  if (s.zeroState !== 'ok') {
    if (s.mode !== 'JOG') return ['mode:JOG'];
    if (kind === 'stange') return control.panel === 'werkstueck' ? ['soft:Auto'] : ['soft:Werkstück vermessen'];
    if (!s.spindle.on && !s.contact) return control.panel === 'tsm' ? ['soft:Übernehmen'] : ['soft:T, S, M'];
    if (!s.contact) return [faceMove(c)?.key ?? 'sel:.mc-wheel'];
    return control.panel === 'werkstueck' ? ['sel:.mc-form input', 'soft:Nullpunkt setzen'] : ['soft:Werkstück vermessen'];
  }
  return s.mode === 'AUTO' ? ['panel:NC-Start'] : s.spindle.on ? ['panel:Reset'] : ['mode:AUTO'];
}
