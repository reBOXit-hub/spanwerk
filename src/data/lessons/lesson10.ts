import { programDone } from '../../core/programTasks';
import type { Lesson } from '../../core/tutorial';
import { activeProgram, cycleStep, headerStep, newProgramMarks, onPart, ownProgram, programAdvice } from './helpers';
import { CONE } from './tasks';

/** Lektion 10 (früher T5): Konturdrehen an einem Kegelzapfen, dazu Freiwinkel, Gewinde und Freistich */
export const LESSON_10: Lesson = {
  id: 'kontur',
  title: 'Konturdrehen',
  summary: 'Kontur aus Elementen, Konturrechner, Freiwinkel, Gewinde, Freistich, Ecke drehen',
  learned: [
    'Eine Kontur besteht aus Geraden und Kreisbögen; Fasen und Radien sitzen an den Ecken.',
    'Fällt die Kontur Richtung Futter ab, braucht es eine spitze Platte, sonst fehlt der Freiwinkel.',
    'Ein Gewinde endet im Freistich, und ob es passt, sagt der Lehrring.',
  ],
  steps: [
    {
      id: 'ziel', goal: 'Schräg und rund: Konturen', place: 'steuerung', mood: 'freut', teaches: ['kontur'],
      voll: 'Bisher waren alle Absätze gerade. Jetzt drehst du einen Kegelzapfen mit Kegel, Hohlkehle und Schulter in einem einzigen Zyklus. Dafür beschreibst du die Kontur Stück für Stück.',
      normal: 'Ein Kegelzapfen: Kegel, Radius und Schulter als eine Kontur.',
    },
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
      voll: 'Drück im Hauptmenü „Kontur drehen“. Die Kontur beginnt bei X0 12, Z0 0; dann vier Geraden: Kegel auf Ø 16 bei Z −10, Zylinder bis Z −18 mit R2 als Übergang, Schulter auf Ø 22, Absatz bis Z −31. Mit „Element neu“ kommt eine Zeile dazu; lässt du X oder Z leer, rechnet der Konturrechner es aus dem Winkel A.',
      normal: 'Kontur drehen, schruppen: Start Ø 12 an der Planfläche, Kegel auf Ø 16, Zylinder mit R2 in der Ecke, Schulter Ø 22, Absatz bis Z −31.',
      tip: 'Den Kegel könntest du auch mit Z −10 und A 11,31° angeben: tan 11,31° × 10 mm = 2 mm Radius mehr.',
      teaches: ['kontur', 'konturrechner', 'aufmass'],
    }),
    cycleStep(CONE, 2, {
      voll: 'Alles geschruppt: jetzt die Planfläche schlichten. Ob du sie vor oder nach der Kontur schlichtest, ist egal.',
      normal: 'Planfläche schlichten.',
      teaches: ['planen'],
    }),
    cycleStep(CONE, 3, {
      voll: 'Dieselbe Kontur noch einmal mit dem Schlichter, Bearbeitung „Schlichten“. Der Schlichtschnitt fährt die Kontur entlang; die Steuerung rechnet den Schneidenradius selbst heraus.',
      normal: 'Die Kontur schlichten, dieselben Elemente.',
      teaches: ['kontur', 'schruppen-schlichten'],
    }),
    cycleStep(CONE, 4, {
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
    {
      id: 'innenkontur', goal: 'Konturen gibt es auch innen', place: 'programm', mood: 'zeigt', teaches: ['innenkontur'],
      voll: 'Dieselbe Kontur geht auch in einer Bohrung: Lage „innen“ und die Bohrstange. XA ist dann die vorhandene Bohrung, von der aus nach außen geschruppt wird. Ein Innenkegel wird so in einem Zyklus fertig.',
      normal: 'Kontur drehen, Lage „innen“ mit der Bohrstange; XA ist die vorhandene Bohrung.',
    },
    {
      id: 'gewinde', goal: 'Bald kommen Gewinde', place: 'programm', mood: 'zeigt', teaches: ['gewinde', 'freistich'],
      voll: 'Bald wollen Kunden auch Gewinde, dafür gibt es „Drehen → Gewinde“ und einen Gewindedrehmeißel beim Händler. Ein Gewinde endet in einem Freistich nach DIN 76, sonst fährt die Spitze in die Schulter. Ob es passt, sagt der Lehrring: Gut-Seite geht drauf, Ausschuss-Seite nicht.',
      normal: 'Gewinde: „Drehen → Gewinde“, am Ende ein Freistich DIN 76, geprüft mit dem Lehrring.',
    },
    {
      id: 'ecke', goal: 'Platten sparen: Ecke drehen', place: 'programm', mood: 'zeigt', teaches: ['ecke-drehen', 'platte-wechseln'],
      voll: 'Noch ein Tipp zum Sparen: Eine Wendeplatte hat mehrere Ecken. Unter OFS, Werkzeugverschleiß, holt „Ecke drehen“ die nächste nach vorn, ganz ohne neue Platte. Danach vermisst du das Werkzeug neu.',
      normal: 'OFS → Werkzeugverschleiß → „Ecke drehen“: nächste Ecke, keine neue Platte, danach neu vermessen.',
    },
  ],
};
