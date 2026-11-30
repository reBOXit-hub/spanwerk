import { findTool } from '../../cnc/toolTable';
import { buildProgram, programDone } from '../../core/programTasks';
import { createDefaultHeader } from '../../cnc/program';
import type { Lesson, StepContext } from '../../core/tutorial';
import type { Game } from '../../core/game';
import { barSetupSteps, inAuto, inJog, offsetTool, TOOLS } from './helpers';
import { BOLT } from './tasks';

const session = (c: StepContext) => c.game.session;
const run = (c: StepContext) => session(c).run;

/** Das Programm läuft oder ist schon weiter */
const started = (c: StepContext) => run(c) !== null || session(c).fallen !== null || session(c).inspection !== null || session(c).released;

/** Ohne eigenes Programm (Lektion 4 übersprungen) liegt das Muster bereit. */
function ensureBolt(game: Game, fresh: boolean): void {
  // der Einzelsatz soll in dieser Lektion von Hand eingeschaltet werden
  if (fresh && !game.session.busy) game.session.single = 'aus';
  const own = game.library.managerPrograms.find((f) => f.partId === BOLT.partId && programDone(f.program, BOLT));
  if (own) {
    if (game.library.activeProgramId !== own.id) game.activateProgram(own.id);
    return;
  }
  const id = 'uebung-anschlagbolzen';
  if (!game.library.managerPrograms.some((f) => f.id === id)) {
    game.library.managerPrograms.push({
      id, program: buildProgram('MEIN_BOLZEN', { ...createDefaultHeader(), ZB: -38, ZI: -58, XRA: 31 }, BOLT), materialId: '11SMnPb30', partId: BOLT.partId, tutorial: false, folder: 'Tutorials',
    });
  }
  game.activateProgram(id);
}

/** Lektion 5: das Programm einfahren, messen und freigeben */
export const LESSON_5: Lesson = {
  id: 'einfahren',
  title: 'Einfahren und Messen',
  summary: 'Einzelsatz, Vorschubregler, Lineal, Messplatz, Korrektur',
  learned: [
    'Einfahren heißt: Einzelsatz an, Vorschub runter, am Prüfpunkt den Abstand kontrollieren.',
    'Das Erstteil wird gemessen, erst dann ist das Programm für die Serie freigegeben.',
    'Liegt ein Maß daneben, korrigiert man den Verschleiß ΔX des Schlichters, nicht das Programm.',
  ],
  prepare: ensureBolt,
  wanted: (c, stepId) => (stepId.startsWith('korrektur') ? null : (c.game.library.managerPrograms.find((f) => f.partId === BOLT.partId && programDone(f.program, BOLT))?.id ?? null)),
  steps: [
    {
      id: 'jog', goal: 'Geh in JOG vor die Maschine', place: 'steuerung', teaches: ['bedientasten'],
      voll: 'Dein Programm ist fertig, jetzt kommt es auf die Maschine. Drück JOG.',
      marks: ['mode:JOG'],
      done: (c) => (inJog(c) || inAuto(c)) && session(c).job?.part?.id === BOLT.partId,
    },
    {
      id: 'liste', goal: 'Die Prüfliste „Einrichten“', place: 'maschine', mood: 'zeigt', teaches: ['spannen', 'nullpunkt-auto', 'werkzeug-vermessen'],
      voll: 'Auf dem Bildschirm steht die Prüfliste: Rohteil, Werkzeuge, Nullpunkt, Simulation. Alles muss grün sein, bevor du startest. Ein rotes Kreuz sagt dir genau, was noch fehlt.',
      marks: ['sel:.mc-sub'],
    },
    ...barSetupSteps({
      key: '', partId: BOLT.partId, length: '39', past: started,
      intro: 'Der Bolzen braucht mehr Länge als vorhin: ZB 38 plus ZA 1 macht 39 mm. Tür auf, Futter anklicken, Schieber auf 39 mm, „Spannen“ und Tür wieder zu.',
    }),
    {
      id: 'auto', goal: 'Drück AUTO', place: 'maschine', teaches: ['bedientasten'],
      voll: 'Die Werkzeuge hast du schon vermessen, der Nullpunkt sitzt. In AUTO fährt die Maschine jetzt dein Programm: Drück AUTO.',
      normal: 'In AUTO fährt die Maschine dein Programm. Drück AUTO.',
      marks: ['mode:AUTO'],
      done: inAuto,
      requires: ['spannen', 'nullpunkt'],
    },
    {
      id: 'einzelsatz', goal: 'Schalt den Einzelsatz ein', place: 'auto', teaches: ['einzelsatz'],
      voll: 'Beim Einfahren soll die Maschine immer wieder anhalten, das ist der Einzelsatz. Drück 1S: Unten erscheinen Halt 1, er stoppt nach jeder Bewegung, und Halt 2, er stoppt nach jedem Zyklus. Nimm Halt 2.',
      marks: (c) => (session(c).single === 'aus' ? ['mode:1S'] : ['soft:Halt 2']),
      done: (c) => session(c).single !== 'aus',
    },
    {
      id: 'regler', goal: 'Vorschubregler auf 30 % oder weniger', place: 'auto', teaches: ['vorschubregler'],
      voll: 'Dreh den Vorschubregler auf 30 %. Das ist nicht unbedingt nötig, gibt aber Sicherheit: Stimmt eine Werkzeuglänge oder der Nullpunkt nicht, siehst du es früher und hast Zeit für NC-Stopp. Und falls es doch kracht, ist der Schaden kleiner.',
      marks: ['sel:.mc-knob'],
      done: (c) => session(c).override <= 0.3 && session(c).override > 0,
    },
    {
      id: 'start', goal: 'Drück NC-Start', place: 'auto', teaches: ['nc-start', 'pruefpunkt'],
      voll: 'Los geht’s: NC-Start! Vor dem ersten Schnitt jedes Werkzeugs hält die Maschine am Prüfpunkt an.',
      marks: ['panel:NC-Start'],
      done: (c) => run(c)?.state === 'halt' || run(c)?.state === 'stopp' || run(c)?.state === 'fertig',
      holds: started,
      requires: ['spannen', 'nullpunkt'],
    },
    {
      id: 'stopp', goal: 'Am Prüfpunkt: NC-Stopp und Tür auf', place: 'auto', teaches: ['pruefpunkt', 'nc-stopp'],
      voll: 'Die Maschine wartet vor dem Teil. Jetzt prüfen wir nach: Drück NC-Stopp, das hält auch die Spindel an, und öffne dann die Tür.',
      marks: (c) => (run(c)?.state === 'halt' ? ['panel:NC-Stopp'] : ['panel:Tür']),
      done: (c) => (run(c)?.state === 'stopp' && session(c).door === 'offen') || run(c)?.state === 'fertig',
      requires: ['start'],
    },
    {
      id: 'lineal', goal: 'Miss den Abstand mit dem Lineal in X und Z', place: 'auto', teaches: ['lineal'],
      voll: 'Nimm das Lineal und halt es oben auf das Teil, das misst X, dann rechts an die Planfläche für Z. Auf dem Bildschirm stehen Soll und Ist: Passen beide ungefähr, stimmen Werkzeuglänge und Nullpunkt.',
      normal: 'Softkey „Lineal“: oben ans Teil halten misst X, rechts an die Planfläche Z. Soll und Ist müssen zusammenpassen.',
      marks: (c) => (c.ui.control?.ruler ? ['area:fenster'] : ['soft:Lineal']),
      done: (c) => (c.since('lineal-X') > 0 && c.since('lineal-Z') > 0) || run(c)?.state === 'fertig',
      requires: ['start'],
    },
    {
      id: 'weiter', goal: 'Lineal weg, Tür zu, NC-Start', place: 'auto', teaches: ['nc-start'],
      voll: 'Passt! Leg das Lineal mit dem Softkey weg, mach die Tür zu und drück NC-Start. Würde es nicht passen, wäre jetzt Reset dran.',
      marks: (c) => (c.ui.control?.ruler ? ['soft:Lineal'] : session(c).door === 'offen' ? ['panel:Tür'] : ['panel:NC-Start']),
      done: (c) => run(c)?.state === 'laeuft' || run(c)?.state === 'halt' || run(c)?.state === 'fertig',
      requires: ['start'],
    },
    {
      id: 'durchlauf', goal: 'Fahr das Programm bis zum Ende', place: 'auto', teaches: ['einzelsatz', 'zeitraffer', 'ueberlast', 'nc-start'],
      voll: 'An jedem Halt schaust du hin und drückst NC-Start. Sieht es gut aus, dreh den Regler hoch, „Zeitraffer“ spult vor. Fliegen Funken statt Späne, ist ein Schnittwert zu hoch: Der Bildschirm nennt dann Zyklus und Grenze.',
      normal: 'An jedem Halt prüfen, dann NC-Start. Regler und Zeitraffer sparen Zeit; Funken bedeuten Überlast.',
      marks: (c) => (run(c)?.state === 'laeuft' ? ['soft:Zeitraffer', 'sel:.mc-knob'] : ['panel:NC-Start']),
      advice: (c) => (session(c).override === 0 ? 'Der Vorschubregler steht auf 0 %, so bewegt sich nichts.' : null),
      done: (c) => run(c)?.state === 'fertig' || session(c).fallen !== null || session(c).inspection !== null || session(c).released,
      requires: ['start'],
    },
    {
      id: 'entnehmen', goal: 'Nimm das Teil aus der Maschine', place: 'maschine', teaches: ['entnehmen', 'absaegen', 'butzen'],
      voll: 'Der Bolzen ist abgestochen und liegt in den Spänen. Tür auf, dann das Teil anklicken, festhalten und loslassen. Hinge es noch an der Stange, müsstest du es absägen oder noch einmal abstechen.',
      marks: (c) => (session(c).door === 'zu' ? ['panel:Tür'] : ['area:teil']),
      done: (c) => session(c).inspection !== null || session(c).released,
      requires: ['durchlauf'],
    },
    {
      id: 'messplatz', goal: 'Öffne den Messplatz', place: 'maschine', teaches: ['messplatz'],
      voll: 'Das Teil liegt jetzt auf dem Messplatz. Drück den Softkey „Messplatz“.',
      marks: ['soft:Messplatz'],
      done: (c) => c.ui.control?.bench === true || session(c).released,
      requires: ['entnehmen'],
    },
    {
      id: 'messen', goal: 'Miss jedes Merkmal', place: 'maschine', teaches: ['messplatz', 'oberflaeche'],
      voll: 'Klick am Teil auf die Nummern oder drück „Nächstes Maß“, dann legt sich der Messschieber an. Im Protokoll steht Soll gegen Ist mit Ampel. Die Oberflächen Ra misst der Platz von selbst.',
      normal: 'Miss alle Merkmale, zum Beispiel mit „Nächstes Maß“. Oberflächen erfasst der Platz von selbst.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Nächstes Maß'] : ['soft:Messplatz']),
      done: (c) => (session(c).inspection?.rows.every((r) => r.reading !== null) ?? false) || session(c).released,
      requires: ['entnehmen'],
    },
    {
      id: 'entscheiden', goal: 'Entscheide: „komplett fertig“', place: 'maschine', teaches: ['entscheiden', 'freigabe'],
      voll: 'Der Bolzen ist rundum fertig, also „Teil verwenden, komplett fertig“. Damit ist das Programm freigegeben: Ab jetzt läuft es ohne Halt durch. Schlechte Teile gehören in den Ausschuss, sonst merkt es der Kunde.',
      normal: 'Passt alles, nimm „komplett fertig“. Damit ist das Programm für die Serie freigegeben.',
      marks: (c) => (c.ui.control?.bench ? ['soft:Teil verw. komplett fertig'] : ['soft:Messplatz']),
      advice: (c) => (c.since('entschieden-spannung1') > 0 ? 'Als „1. Spannung“ weggelegt ist das Programm auch freigegeben. Beim nächsten Teil nimmst du „komplett fertig“.' : c.since('entschieden-ausschuss') > 0 ? 'Als Ausschuss zählt das Teil nicht. Spann neu und fahr noch eins.' : null),
      done: (c) => session(c).released,
      requires: ['entnehmen'],
    },
    {
      id: 'ruestprotokoll', goal: 'Öffne das Rüstprotokoll', place: 'maschine', mood: 'zeigt', teaches: ['ruestprotokoll', 'freigabe'],
      voll: 'Drück „Rüstprotokoll“: Da steht, wie viel Zeit jeder Handgriff gebraucht hat. Beim Nachdenken steht die Uhr, beim Arbeiten nicht. Rüsten lohnt sich darum erst bei mehreren Teilen so richtig.',
      marks: ['soft:Rüstprotokoll'],
      done: (c) => c.ui.control?.dialog === 'protokoll' || c.since('protokoll') > 0,
    },
    {
      id: 'ruestprotokoll-zu', goal: 'Schließ das Rüstprotokoll wieder', place: 'maschine', teaches: ['ruestprotokoll'],
      voll: 'Sieh es dir in Ruhe an. Mit „Schließen“ oder Esc geht das Fenster wieder zu.',
      marks: ['text:Schließen (Esc)'],
      done: (c) => c.ui.control?.dialog !== 'protokoll',
    },
    {
      id: 'gehoer', goal: 'Hör auf deine Maschine', place: 'maschine', mood: 'zeigt', teaches: ['maschinengeraeusche'],
      voll: 'Ein guter Dreher hört, was los ist. Gleichmäßiges Rauschen und feines Knistern heißt: Der Schnitt sitzt. Wummert es, rattert das Teil, pfeift es, ist die Platte stumpf, und prasselt es, ist das Werkzeug überlastet.',
      normal: 'Hör hin: Wummern ist Rattern, Pfeifen eine stumpfe Platte, Prasseln Überlast. Gleichmäßiges Rauschen ist gut.',
    },
    {
      id: 'korrektur', goal: 'Trag unter OFS → Verschleiß eine Korrektur ein', place: 'offset', teaches: ['verschleisskorrektur', 'ofs'],
      voll: 'Angenommen, Ø 20 wird 0,02 mm zu dick, weil die Platte verschleißt. Öffne OFS, Reiter „Werkzeugverschleiß“, wähl den SCHLICHTER_35 und „Ändern ΔX / ΔZ“. Trag ΔX −0,02 ein: Zu dick heißt minus, zu dünn heißt plus.',
      normal: 'OFS → Werkzeugverschleiß → SCHLICHTER_35: ΔX −0,02. Zu dick heißt minus, zu dünn plus, immer als Durchmesser.',
      values: () => [['Werkzeug', 'SCHLICHTER_35'], ['ΔX Verschleiß', '−0,02'], ['ΔZ Verschleiß', '0']],
      marks: (c) => {
        const o = c.ui.control?.offset;
        if (!o) return ['mode:OFS'];
        if (o.tab !== 'verschleiss') return ['soft:Werkzeugverschleiß'];
        if (offsetTool(c) !== TOOLS[1]) return o.form ? ['soft:Abbrechen'] : ['text:SCHLICHTER_35'];
        return o.form === 'verschleiss' ? ['offset:wearX', 'soft:Übernehmen'] : ['soft:Ändern ΔX / ΔZ'];
      },
      advice: (c) => {
        const o = c.ui.control?.offset;
        if (o?.form === 'verschleiss' && offsetTool(c) !== TOOLS[1]) return `Das ist ${offsetTool(c) ?? 'kein Werkzeug'}. Brich ab und wähl den SCHLICHTER_35.`;
        const t = findTool(session(c).toolTable, TOOLS[1]);
        return t && t.wearX > 0 ? 'Das Vorzeichen stimmt nicht: Zu dick heißt minus.' : t && t.wearX < -0.1 ? 'Das ist viel. Ein paar Hundertstel reichen, zum Beispiel −0,02.' : null;
      },
      done: (c) => {
        const w = findTool(session(c).toolTable, TOOLS[1])?.wearX ?? 0;
        return w < -0.001 && w >= -0.1;
      },
    },
    {
      id: 'korrektur-ende', goal: 'Wofür das gut ist', place: 'steuerung', mood: 'freut', teaches: ['verschleisskorrektur'],
      voll: 'Ab jetzt rechnet die Steuerung die 0,02 mm immer mit ein. So bleibt die Serie auf Maß, ohne dass du das Programm anfasst. Im Prüfprotokoll schlägt dir der Messplatz den Wert sogar vor.',
    },
  ],
};

