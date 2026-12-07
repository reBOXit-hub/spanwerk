import { programDone } from '../../core/programTasks';
import type { Lesson } from '../../core/tutorial';
import { activeProgram, cycleStep, headerStep, newProgramMarks, onPart, ownProgram, programAdvice } from './helpers';
import { BUSH } from './tasks';

/** Lektion 9 (früher T4): Bohren mittig und Innendrehen an einer Buchse */
export const LESSON_9: Lesson = {
  id: 'bohren',
  title: 'Bohren und Innendrehen',
  summary: 'Bohren mittig, Entspänen, Bohrstange, Innenfase, Abstich durch die Bohrung',
  learned: [
    'Gebohrt wird erst nach dem Planen. Ohne Innenkühlung entspänst du spätestens nach 3 × Ø.',
    'Innen ist X0 die vorhandene Bohrung und X1 der größere Ø. Die Bohrstange passt erst ab einer Mindestbohrung.',
    'Durch die Bohrung abgestochen bleibt kein Butzen.',
  ],
  steps: [
    {
      id: 'ziel', goal: 'Heute wird gebohrt', place: 'steuerung', mood: 'freut', teaches: ['bohren', 'innendrehen'],
      voll: 'Heute wird gebohrt: eine Buchse mit Bohrung Ø 10 und innen einem Absatz Ø 14. Meine alte Bohrstange Ø 8 liegt jetzt in deinem Werkzeugwagen. Innen dreht man damit wie außen, nur gespiegelt.',
      normal: 'Eine Buchse mit Bohrung Ø 10 und innen Ø 14. Die Bohrstange Ø 8 liegt im Werkzeugwagen.',
      start: (c) => {
        c.game.giftTool('BOHRSTANGE_8');
      },
    },
    {
      id: 'pm', goal: 'Öffne den Programm-Manager', place: 'steuerung', teaches: ['programm-manager'],
      voll: 'Wie beim Bolzen: Drück PM unten rechts.',
      marks: ['mode:PM'],
      done: (c) => c.ui.control?.mode === 'manager' || ownProgram(c, BUSH.partId),
    },
    {
      id: 'neu', goal: 'Leg ein neues Programm zur Zeichnung „Buchse“ an', place: 'manager', teaches: ['neues-programm', 'zeichnungsverzeichnis'],
      voll: 'Drück „Neu“, gib einen Namen ein, zum Beispiel MEINE_BUCHSE, und wähl unter Tutorials die Zeichnung „Buchse“. Die Bohrung siehst du im Halbschnitt: oben aufgeschnitten und schraffiert.',
      normal: 'Neues Programm mit der Zeichnung „Buchse“ anlegen.',
      advice: (c) => {
        const m = c.ui.control?.manager;
        if (m?.form === 'programm' && !m.directory && m.partId && m.partId !== BUSH.partId) return 'Das ist die falsche Zeichnung. Wähl unter Tutorials die Buchse.';
        return null;
      },
      marks: (c) => newProgramMarks(c, 'Buchse'),
      done: (c) => ownProgram(c, BUSH.partId) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    headerStep(BUSH, 'kopf', {
      goal: 'Trag die Werte der Buchse in den Programmkopf ein',
      voll: 'Doppelklick auf den Programmkopf. Die Stange hat wieder Ø 25. ZB liegt diesmal weiter hinten: Die Bohrerspitze fährt durch den Abstich hindurch und braucht dort Platz.',
      normal: 'Programmkopf: Stange Ø 25, 1 mm Aufmaß, ZB so, dass Abstecher und Bohrerspitze Platz haben.',
      tip: '20 mm Buchse, 3 mm Abstecher, die Bohrerspitze reicht noch 3 mm weiter: ZB −30.',
      teaches: ['programmkopf'],
    }),
    {
      id: 'ablauf', goal: 'So entsteht eine Buchse', place: 'programm', mood: 'zeigt', teaches: ['bohren', 'innendrehen', 'schruppen-schlichten'],
      voll: 'Außen wie beim Bolzen: erst schruppen, plan vor längs, dann schlichten. Gebohrt wird erst danach, auf der fertigen Planfläche läuft der Bohrer gerade. Dann kommt innen die Bohrstange, abgestochen wird zuletzt.',
      normal: 'Erst außen fertig, dann bohren, dann innen drehen, zuletzt abstechen.',
    },
    cycleStep(BUSH, 0, {
      voll: 'Die Planfläche schruppen, wie du es kennst: „Drehen“, „Abspannen“, Richtung „plan“.',
      normal: 'Planfläche schruppen.',
      teaches: ['planen'],
    }),
    cycleStep(BUSH, 1, {
      voll: 'Den Mantel auf Ø 22 schruppen, 24 mm lang: 20 mm Buchse, 3 mm Abstecher, 1 mm Luft.',
      normal: 'Den Mantel auf Ø 22 schruppen.',
      teaches: ['laengsdrehen'],
    }),
    cycleStep(BUSH, 2, {
      voll: 'Alles geschruppt: jetzt die Planfläche schlichten. Auf dieser Fläche setzt gleich der Bohrer an.',
      normal: 'Planfläche schlichten.',
      teaches: ['planen'],
    }),
    cycleStep(BUSH, 3, {
      voll: 'Den Mantel schlichten, vorn mit der Fase 1 × 45° an Kante 1.',
      normal: 'Den Mantel schlichten, vorn die Fase.',
      teaches: ['laengsdrehen', 'fase'],
    }),
    cycleStep(BUSH, 4, {
      voll: 'Jetzt „Bohren“ im Hauptmenü, dann „Bohren mittig“ mit dem BOHRER_10. Bezug „Schaft“ heißt: bis Z1 der volle Ø, die Spitze fährt noch tiefer; durch Buchse und Abstich also Z1 −24. Ohne Innenkühlung kommen die Späne nur bis 3 × Ø heraus, darum D 10 mit Entspänen.',
      normal: 'Bohren mittig mit Ø 10, bis Z −24 voller Ø, mit Entspänen alle 10 mm.',
      tip: 'HSS-Bohrer: vc 40 bis 60, F etwa 0,01 bis 0,02 × Ø.',
      teaches: ['bohren'],
    }),
    cycleStep(BUSH, 5, {
      voll: '„Drehen“, „Abspannen“, Lage „innen“, Werkzeug BOHRSTANGE_8. Innen ist X0 die vorhandene Bohrung Ø 10 und X1 der größere Ø 14. Die dünne Stange schafft nur etwa 1 mm je Schnitt.',
      normal: 'Innen schruppen: von der Bohrung Ø 10 auf Ø 14, 6 mm tief, mit Aufmaß.',
      teaches: ['innendrehen', 'aufmass'],
    }),
    cycleStep(BUSH, 6, {
      voll: 'Jetzt innen schlichten. Kante 1 ist innen die Öffnung der Bohrung, dort kommt die Fase 0,5 hin. So brauchst du keinen Senker.',
      normal: 'Innen schlichten auf Ø 14, an der Öffnung die Fase 0,5.',
      teaches: ['innendrehen', 'fase'],
    }),
    cycleStep(BUSH, 7, {
      voll: 'Zum Schluss abstechen bei Z −20. Durch die Bohrung bleibt diesmal kein Butzen stehen.',
      normal: 'Abstechen bei Z −20.',
      teaches: ['abstechen'],
    }),
    {
      id: 'simulation', goal: 'Simuliere die Buchse', place: 'programm', teaches: ['simulation'],
      voll: 'Drück „Simulation“. In der Bohrung siehst du die Bohrstange arbeiten; was sie trifft, färbt sich rot.',
      normal: 'Lass die Simulation ganz durchlaufen.',
      advice: (c, exact) => programAdvice(c, BUSH, exact),
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => c.since('sim-gut') > 0 && onPart(c, BUSH.partId) && programDone(activeProgram(c), BUSH),
    },
    {
      id: 'gewinde-mittig', goal: 'Innengewinde: Gewindebohrer', place: 'programm', mood: 'zeigt', teaches: ['gewindebohren'],
      voll: 'Kleine Innengewinde bis M12 schneidet ein Gewindebohrer: „Bohren“, dann „Gewinde mittig“. Vorher kommt das Kernloch mit etwa Nenn-Ø minus Steigung, bei M8 also Ø 6,8. Im Sackloch bohrst du tiefer als das Gewinde, denn der Anschnitt reicht 2,5 Gänge weiter.',
      normal: 'Innengewinde bis M12: Kernloch (Nenn-Ø − P) bohren, tiefer als das Gewinde, dann „Bohren → Gewinde mittig“.',
    },
    {
      id: 'ergebnis', goal: 'Die Buchse ist fertig programmiert', place: 'programm', mood: 'freut', teaches: ['messplatz'],
      voll: 'Am Messplatz misst du die Bohrung mit den Innenschnäbeln des Messschiebers und die Tiefe mit der Tiefenstange: Klick einfach in die Bohrung. An der Maschine vermisst du die Bohrstange vorher am unteren Knopf des Messtasters.',
      normal: 'Bohrungen misst du am Messplatz mit einem Klick in die Bohrung.',
    },
  ],
};
