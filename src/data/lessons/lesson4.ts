import { headerDeviations, programDone } from '../../core/programTasks';
import type { Lesson } from '../../core/tutorial';
import { activeProgram, cycleStep, headerStep, newProgramMarks, onPart, ownProgram, programAdvice, loadToolsStep, taskTools } from './helpers';
import { BOLT } from './tasks';

/** Lektion 4: das erste eigene Programm (Anschlagbolzen T2) */
export const LESSON_4: Lesson = {
  id: 'programmieren',
  title: 'Programmieren',
  summary: 'Zeichnung, Programmkopf, Abspanen, Abstechen, Simulation',
  learned: [
    'X0 und Z0 sind der Start, X1 und Z1 das Ziel. X ist immer ein Durchmesser.',
    'Erst wird geschruppt, die Planfläche vor dem Mantel, dann geschlichtet. Abgestochen wird zuletzt.',
    'Vor jedem Einrichten wird simuliert. Was dort rot ist, wird an der Maschine teuer.',
  ],
  samples: ['t2-anschlagbolzen'],
  steps: [
    {
      id: 'ziel', goal: 'Dein erstes Programm', place: 'steuerung', mood: 'freut', teaches: ['neues-programm'],
      voll: 'Jetzt schreibst du dein erstes Programm: einen Anschlagbolzen, Ø 20 und 30 mm lang. Die DIALOG-T braucht keinen Code, du füllst Masken aus.',
    },
    loadToolsStep(taskTools(BOLT)),
    {
      id: 'pm', goal: 'Öffne den Programm-Manager', place: 'steuerung', teaches: ['programm-manager'],
      voll: 'Alle Programme liegen im Programm-Manager. Drück PM unten rechts.',
      marks: ['mode:PM'],
      done: (c) => c.ui.control?.mode === 'manager' || ownProgram(c, BOLT.partId),
    },
    {
      id: 'neu', goal: 'Leg ein neues Programm zur Zeichnung „Anschlagbolzen“ an', place: 'manager', teaches: ['neues-programm', 'zeichnungsverzeichnis'],
      voll: 'Drück „Neu“ und gib einen Namen ein, zum Beispiel MEIN_BOLZEN. Klick bei „Zeichnung“ auf das Feld, wähl unter Tutorials den Anschlagbolzen und drück zweimal „Übernehmen“.',
      normal: 'Leg mit „Neu“ ein Programm an und ordne ihm die Zeichnung des Anschlagbolzens aus dem Zeichnungsverzeichnis zu.',
      advice: (c) => {
        const m = c.ui.control?.manager;
        if (m?.form === 'programm' && !m.directory && m.partId && m.partId !== BOLT.partId) return 'Das ist die falsche Zeichnung. Wähl unter Tutorials den Anschlagbolzen.';
        if (c.ui.control?.mode === 'plan' && !onPart(c, BOLT.partId) && c.since('programm-offen') > 0) return 'Diesem Programm fehlt die Zeichnung. Öffne PM und leg noch eins an.';
        return null;
      },
      marks: (c) => newProgramMarks(c, 'Anschlagbolzen'),
      done: (c) => ownProgram(c, BOLT.partId) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    {
      id: 'zeichnung', goal: 'Lies die Zeichnung auf dem Klemmbrett', place: 'programm', teaches: ['zeichnung'],
      voll: 'Rechts klemmt deine Zeichnung. Klick sie an, dann wird sie groß: Durchmesser 20, Länge 30, Toleranz ±0,2 mm. Unter „Prüfmaße“ siehst du später, ob dein Programm passt.',
      normal: 'Klick auf das Klemmbrett rechts: Ø 20, Länge 30, beides ±0,2 mm.',
      marks: ['sel:.dt-clipboard-mini'],
      done: (c) => c.since('klemmbrett') > 0,
    },
    {
      id: 'zu', goal: 'Schließ das Klemmbrett wieder', place: 'programm', teaches: ['zeichnung'],
      voll: 'Mit „Schließen“ geht das Klemmbrett wieder zu. Es bleibt klein am Rand, du kannst jederzeit nachsehen.',
      marks: ['text:Schließen'],
      done: (c) => c.ui.control?.clipboardOpen === false,
    },
    headerStep(BOLT, 'kopf', {
      goal: 'Trag die richtigen Werte in den Programmkopf ein',
      voll: 'Jedes Programm beginnt mit dem Programmkopf, Doppelklick darauf. XA ist der Durchmesser der Stange, ZA das Aufmaß vorn, ZB die Grenze, an der die Backen anfangen. Hier stehen noch fremde Werte: Trag ein, was unser Bolzen braucht, und drück „Übernehmen“.',
      normal: 'Öffne den Programmkopf mit Doppelklick. Rohteil Ø XA, Aufmaß ZA und Bearbeitungsmaß ZB (dort beginnen die Backen) passen noch nicht zum Bolzen: Stell sie richtig.',
      tip: 'Die Stange hat Ø 25, vorne bleibt 1 mm Aufmaß. Bis zu den Backen braucht der Bolzen 30 mm, der Abstecher 3 mm und etwas Luft: ZB −38.',
      teaches: ['programmkopf'],
      start: (c) => {
        // Startwerte verstellen, damit man die Maske wirklich ausfüllt (nur solange noch nichts geändert ist)
        if (!onPart(c, BOLT.partId) || headerDeviations(activeProgram(c), BOLT).length > 0) return;
        c.game.editProgram((p) => {
          Object.assign(p.header, { XA: 30, ZA: 3, ZB: -30, ZI: -60, XRA: 40 });
        });
      },
    }),
    {
      id: 'ablauf', goal: 'So läuft jedes Drehteil ab', place: 'programm', mood: 'zeigt', teaches: ['schruppen-schlichten', 'technologie', 'aufmass'],
      voll: 'Erst wird alles geschruppt, mit Aufmaß und großem Vorschub, und zwar die Planfläche vor dem Mantel: Steht das Teil zu weit heraus, nimmt das Planen den Überstand weg, bevor längs gedreht wird. Danach wird mit dünnen Schnitten auf Maß geschlichtet; ob zuerst plan oder längs, ist dabei egal. Zum Schluss stechen wir das Teil ab.',
      normal: 'Erst schruppen (plan, dann längs), dann schlichten, zuletzt abstechen.',
    },
    cycleStep(BOLT, 0, {
      voll: 'Drück „Drehen“, dann „Abspannen“. Stell die Richtung auf „plan“ und trag die Werte aus der Tabelle ein: X0/Z0 ist der Start, X1/Z1 das Ziel. Das Hilfebild zeigt, was du gerade eingibst.',
      normal: 'Drehen → Abspannen, Richtung „plan“, Bearbeitung „Schruppen“. Von außerhalb des Rohteils bis knapp über die Mitte, auf Z0.',
      tip: 'X0 etwas größer als das Rohteil, Z0 = ZA, X1 = −1,6 (knapp über die Mitte), Z1 = 0. Lass mit UZ 0,1 mm fürs Schlichten stehen.',
      teaches: ['planen', 'schruppen-schlichten', 'aufmass', 'technologie', 'pruefung'],
    }),
    cycleStep(BOLT, 1, {
      voll: 'Jetzt den Mantel schruppen: „Drehen“, „Abspannen“, Richtung „längs“, wieder mit dem Schrupper. X0 ist die Stange mit Ø 25, X1 das Fertigmaß Ø 20, denn X ist immer ein Durchmesser. Z1 geht 4 mm weiter als der Bolzen, damit der Abstecher Platz hat.',
      normal: 'Jetzt den Mantel längs schruppen, von Ø 25 auf Ø 20. Dreh etwas länger als 30 mm, der Abstecher braucht Platz.',
      teaches: ['laengsdrehen', 'durchmesser', 'aufmass'],
    }),
    cycleStep(BOLT, 2, {
      voll: 'Alles ist geschruppt, jetzt wird geschlichtet, zuerst die Planfläche: SCHLICHTER_35, „▽▽▽ Schlichten“, Richtung „plan“. Trag zuerst Z0 und Z1 ein, dann X1; sonst meldet die Prüfung kurz eine viel zu große Schnitttiefe. Ob du zuerst plan oder längs schlichtest, ist egal.',
      normal: 'Die Planfläche schlichten: anderes Werkzeug, kleiner Vorschub, Ziel ist genau Z0.',
      teaches: ['planen', 'schruppen-schlichten', 'technologie'],
    }),
    cycleStep(BOLT, 3, {
      voll: 'Und den Mantel schlichten: SCHLICHTER_35, Richtung „längs“, auf Ø 20. Vorschub 0,1 gibt eine glatte Fläche; doppelter Vorschub wäre viermal so rau.',
      normal: 'Den Mantel auf Ø 20 schlichten. Der Vorschub bestimmt, wie glatt es wird.',
      teaches: ['laengsdrehen', 'schruppen-schlichten', 'technologie'],
    }),
    cycleStep(BOLT, 4, {
      voll: 'Zum Schluss trennen wir den Bolzen ab: „Drehen“, dann „Abstich“, Z0 ist die Rückseite, also −30. Mit konstanter vc würde die Spindel zur Mitte hin immer schneller, darum fällt sie ab XR = Ø 3 auf SR = 500 1/min. So fliegt das Teil am Ende nicht herum.',
      normal: 'Mit „Drehen → Abstich“ das Teil bei seiner Rückseite trennen. XR und SR bremsen die Spindel kurz vor der Mitte.',
      teaches: ['abstechen', 'butzen'],
    }),
    {
      id: 'pruefung', goal: 'Die Programmprüfung', place: 'programm', mood: 'zeigt', teaches: ['pruefung'],
      voll: 'Links unter dem Arbeitsplan meldet sich die Prüfung: Rot ist ein Fehler, Gelb eine Warnung. Ein rotes Kreuz an der Zeile heißt, so lässt sich das Programm nicht starten. Bei dir ist alles sauber.',
      advice: (c, exact) => programAdvice(c, BOLT, exact),
      marks: ['sel:.dt-list'],
    },
    {
      id: 'simulation', goal: 'Simuliere das ganze Programm', place: 'programm', teaches: ['simulation'],
      voll: 'Drück „Simulation“ und schau zu. Die Steuerung fährt alles durch und färbt jede Kollision rot. Hier kostet ein Fehler nichts, an der Maschine schon.',
      normal: 'Lass die Simulation einmal ganz durchlaufen. Fehler kosten hier nichts.',
      advice: (c, exact) => programAdvice(c, BOLT, exact),
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : ['soft:Simulation']),
      done: (c) => c.since('sim-gut') > 0 && onPart(c, BOLT.partId) && programDone(activeProgram(c), BOLT),
    },
    {
      id: 'ergebnis', goal: 'Sieh dir das Ergebnis an', place: 'programm', mood: 'freut', teaches: ['simulation', 'zeichnung'],
      voll: 'Die Auswertung zeigt Laufzeit, Leistung und Oberfläche, die Maße stehen auf dem Klemmbrett, und bei dir passt alles! Aber Vorsicht: Die Simulation kennt nur, was du eingegeben hast. Ob Werkzeuge und Nullpunkt stimmen, zeigt erst das Einfahren.',
      normal: 'Alles passt. Die Simulation kennt aber nur deine Eingaben, ob Werkzeuge und Nullpunkt stimmen, zeigt erst das Einfahren.',
    },
  ],
};
