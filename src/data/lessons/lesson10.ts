import { programDone } from '../../core/programTasks';
import { orderWithFeature } from './needHelpers';
import type { Lesson } from '../../core/tutorial';
import { activeProgram, cycleStep, headerStep, newProgramMarks, onPart, ownProgram, programAdvice, loadToolsStep, taskTools } from './helpers';
import { CONE } from './tasks';

/** Lektion bei Bedarf (früher T5): Konturdrehen an einem Kegelzapfen, dazu der Freiwinkel */
export const LESSON_10: Lesson = {
  id: 'kontur',
  title: 'Konturdrehen',
  summary: 'Kontur mit Namen, Abspanen an der Kontur, Konturrechner, Freiwinkel',
  need: {
    when: (game) => orderWithFeature(game, 'kontur'),
    offer: 'Ein Kunde will ein Teil mit Kegel und Radius. Das geht mit einer Kontur, ich zeig es dir am Kegelzapfen.',
  },
  learned: [
    'Eine Kontur ist ein eigener Satz mit Namen: Geraden und Kreisbögen, Fasen und Radien an den Ecken.',
    'Abspanen und Stechen an der Kontur stehen direkt darunter und beziehen sich auf sie.',
    'Fällt die Kontur Richtung Futter ab, braucht es eine spitze Platte, sonst fehlt der Freiwinkel.',
    'Den Kegel gibst du mit Endpunkt oder Winkel an; den Rest rechnet der Konturrechner.',
  ],
  steps: [
    {
      id: 'ziel', goal: 'Schräg und rund: Konturen', place: 'steuerung', mood: 'freut', teaches: ['kontur'],
      voll: 'Bisher waren alle Absätze gerade. Jetzt drehst du einen Kegelzapfen mit Kegel, Radius und Schulter. Erst beschreibst du die Kontur Stück für Stück, dann sagen Zyklen darunter, wie sie gedreht wird.',
      normal: 'Ein Kegelzapfen: erst die Kontur, dann Abspanen an ihr.',
    },
    loadToolsStep(taskTools(CONE)),
    {
      id: 'pm', goal: 'Öffne den Programm-Manager', place: 'steuerung', teaches: ['programm-manager'],
      voll: 'Drück PM unten rechts.',
      marks: ['mode:PM'],
      done: (c) => c.ui.control?.mode === 'manager' || ownProgram(c, CONE.partId),
    },
    {
      id: 'neu', goal: 'Leg ein neues Programm zur Zeichnung „Kegelzapfen“ an', place: 'manager', teaches: ['neues-programm', 'zeichnungsverzeichnis'],
      voll: 'Drück „Neu“, gib einen Namen ein, zum Beispiel MEIN_KEGEL, und wähl unter Tutorials die Zeichnung „Kegelzapfen“. Der Radius in der Ecke steht als R2 auf der Zeichnung.',
      normal: 'Neues Programm mit der Zeichnung „Kegelzapfen“ anlegen.',
      advice: (c) => {
        const m = c.ui.control?.manager;
        if (m?.form === 'programm' && !m.directory && m.partId && m.partId !== CONE.partId) return 'Das ist die falsche Zeichnung. Wähl unter Tutorials den Kegelzapfen.';
        return null;
      },
      marks: (c) => newProgramMarks(c, 'Kegelzapfen'),
      done: (c) => ownProgram(c, CONE.partId) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    headerStep(CONE, 'kopf', {
      goal: 'Trag die Werte des Kegelzapfens in den Programmkopf ein',
      voll: 'Doppelklick auf den Programmkopf. Stange Ø 25, 1 mm Aufmaß, und ZB so, dass 28 mm Zapfen und der Abstecher vor die Backen passen.',
      normal: 'Programmkopf: Stange Ø 25, 1 mm Aufmaß, ZB hinter Zapfen und Abstich.',
      tip: '28 mm Zapfen, 3 mm Abstecher und etwas Luft: ZB −34.',
      teaches: ['programmkopf'],
    }),
    cycleStep(CONE, 0, {
      voll: 'Wie immer zuerst die Planfläche schruppen: „Drehen“, „Abspannen“, Richtung „plan“.',
      normal: 'Planfläche schruppen.',
      teaches: ['planen'],
    }),
    cycleStep(CONE, 1, {
      voll: 'Jetzt die Kontur selbst: „Kontur drehen“, dann „Neue Kontur“. Sie bekommt einen Namen, beginnt bei X0 12, Z0 0 und hat vier Geraden: Kegel auf Ø 16 bei Z −10, Zylinder bis Z −18 mit R2, Schulter auf Ø 22, Absatz bis Z −31.',
      normal: 'Neue Kontur: Start Ø 12 an der Planfläche, Kegel auf Ø 16, Zylinder mit R2, Schulter Ø 22, Absatz bis Z −31.',
      tip: 'Mit „Element neu“ kommt eine Zeile dazu. Lässt du X oder Z leer, rechnet der Konturrechner es aus dem Winkel A.',
      teaches: ['kontur', 'konturrechner'],
    }),
    cycleStep(CONE, 2, {
      voll: 'Die Kontur allein dreht noch nichts. Direkt darunter kommt „Abspanen“ aus demselben Menü: Er bezieht sich auf die Kontur darüber, die Klammer links zeigt das.',
      normal: 'Darunter „Kontur drehen → Abspanen“, Schruppen mit Aufmaß.',
      tip: 'Steht ein anderer Zyklus zwischen Kontur und Abspanen, fehlt die Konturreferenz.',
      teaches: ['kontur', 'aufmass'],
    }),
    cycleStep(CONE, 3, {
      voll: 'Gleich darunter noch einmal „Abspanen“, jetzt mit dem Schlichter und „Schlichten“. Er hängt an derselben Kontur, die musst du nicht noch einmal eingeben.',
      normal: 'Darunter noch ein Abspanen: Schlichten mit dem Schlichter.',
      teaches: ['kontur', 'schruppen-schlichten'],
    }),
    cycleStep(CONE, 4, {
      voll: 'Jetzt die Planfläche schlichten. Setz sie unter die Kontur-Zyklen, nicht dazwischen.',
      normal: 'Planfläche schlichten, unter den Kontur-Zyklen.',
      teaches: ['planen'],
    }),
    cycleStep(CONE, 5, {
      voll: 'Zum Schluss abstechen bei Z −28.',
      normal: 'Abstechen bei Z −28.',
      teaches: ['abstechen'],
    }),
    {
      id: 'simulation', goal: 'Simuliere den Kegelzapfen', place: 'programm', teaches: ['simulation'],
      voll: 'Drück „Simulation“. Erst schruppt der Zyklus Stufen parallel zur Achse, dann folgt ein Schnitt entlang der Kontur, zuletzt der Schlichtschnitt.',
      normal: 'Lass die Simulation ganz durchlaufen.',
      advice: (c, exact) => programAdvice(c, CONE, exact),
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => c.since('sim-gut') > 0 && onPart(c, CONE.partId) && programDone(activeProgram(c), CONE),
    },
    {
      id: 'freiwinkel', goal: 'Freiwinkel: welche Platte wohin passt', place: 'programm', mood: 'zeigt', teaches: ['freiwinkel'],
      voll: 'Dein Kegel steigt Richtung Futter, das schafft jede Platte. Fällt eine Kontur aber ab, muss die Platte dahinter frei bleiben: die 80°-Platte kaum, die 35°-Platte bis etwa 50°. Die Prüfung warnt dich, bevor es Ausschuss gibt.',
      normal: 'Fällt eine Kontur Richtung Futter ab, braucht es eine spitze Platte; die Prüfung warnt dich.',
    },
  ],
};
