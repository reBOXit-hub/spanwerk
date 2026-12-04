import type { Lesson, LessonStep, StepContext } from '../../core/tutorial';
import { clamped, doorShut, inJog, measured, probeMove, TOOLS } from './helpers';

const session = (c: StepContext) => c.game.session;
const touched = (c: StepContext, axis: 'X' | 'Z', id: string) => measured(c, id) || (session(c).toolId === id && session(c).probeTouched[axis]);

/** Steht das Werkzeug dort, wo der Messtaster ausklappt? */
const inTheWay = (c: StepContext) => (session(c).realGap()?.X ?? 99) < 27;

const probeMarks = (c: StepContext): readonly string[] => [probeMove(c)?.key ?? 'soft:Werkzeug vermessen'];

/** Steht die Schneide für diese Achse richtig vor dem Knopf? */
const ready = (c: StepContext, axis: 'X' | 'Z') => session(c).probeCheck(axis)?.ready ?? false;

/** Schwenken und beide Knöpfe antasten lassen */
function measureTool(id: string, voll: string): LessonStep {
  return {
    id: `messen-${id}`, goal: `Vermiss ${id}`, place: 'jog', teaches: ['revolver', 'werkzeug-vermessen'],
    voll,
    normal: `Hol ${id} mit „Rev.“ in Arbeitsstellung und vermiss X und Z.`,
    tip: 'Für X über den oberen Knopf, für Z rechts neben den Würfel. Dann die Achse wählen und NC-Start; antasten tut die Maschine selbst.',
    advice: (c) => {
      const s = session(c);
      if (s.toolId !== id) return `In Arbeitsstellung steht ${s.toolId ?? 'kein Werkzeug'}. Fahr frei und drück „Rev. ▸“.`;
      if (!s.probeOut) return 'Der Messtaster ist eingeklappt. Drück „Werkzeug vermessen“.';
      return probeMove(c)?.text ?? null;
    },
    marks: (c) => {
      const s = session(c);
      if (s.toolId !== id) return ['panel:Rev. ▸'];
      return s.probeOut ? probeMarks(c) : ['soft:Werkzeug vermessen'];
    },
    done: (c) => measured(c, id),
  };
}

/** Lektion 3: Werkzeuge und Werkstück einmessen */
export const LESSON_3: Lesson = {
  id: 'einrichten',
  title: 'Einrichten',
  summary: 'Werkzeuge vermessen, Nullpunkt setzen, OFS',
  learned: [
    'Die Steuerung weiß nur, was man ihr sagt: Jede Werkzeuglänge wird mit dem Messtaster vermessen.',
    'Schneide vor den Knopf stellen, Achse wählen, NC-Start: Antasten tut die Maschine selbst.',
    'Der Nullpunkt sagt, wo Z0 liegt. Bei der Stange rechnet „Auto“ ihn aus, sonst kratzt man an.',
  ],
  prepare: (game) => game.clearProgram(),
  steps: [
    {
      id: 'warum', goal: 'Warum wird vermessen?', place: 'jog', mood: 'ernst', teaches: ['werkzeug-vermessen'],
      voll: 'Jedes Werkzeug steht anders aus dem Halter heraus. Solange es nicht vermessen ist, rechnet die Steuerung mit einem Schätzwert und liegt bis zu 1,5 mm daneben. Genau daran gehen die meisten Maschinen kaputt.',
    },
    {
      id: 'taster', goal: 'Klapp den Messtaster aus', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Drück „Werkzeug vermessen“. Ein Würfel mit drei Knöpfen klappt vor dem Futter aus. Die Tür muss dafür zu sein und die Spindel stehen.',
      marks: (c) => (session(c).door === 'offen' ? ['panel:Tür'] : session(c).spindle.on ? ['panel:Reset'] : inTheWay(c) ? ['panel:+X'] : ['soft:Werkzeug vermessen']),
      advice: (c) => (session(c).door === 'offen' ? 'Mach zuerst die Tür zu.' : session(c).spindle.on ? 'Schalt die Spindel mit Reset aus.' : inTheWay(c) ? 'Das Werkzeug steht dem Taster im Weg: Fahr mit +X weit nach oben.' : null),
      done: (c) => (session(c).probeOut && inJog(c)) || measured(c, TOOLS[0]),
      // wer zwischendurch weggeht, klappt den Taster ein: dann zuerst wieder ausklappen
      holds: (c) => session(c).probeOut || measured(c, TOOLS[0]),
    },
    {
      id: 'knoepfe', goal: 'Die drei Knöpfe', place: 'jog', mood: 'zeigt', teaches: ['werkzeug-vermessen'],
      voll: 'Der obere Knopf misst die Länge X, der rechte die Länge Z. Der untere ist für Innenwerkzeuge, die brauchst du erst später. Ein kleiner Pfeil im Würfel zeigt immer, welcher Knopf gerade dran ist.',
      marks: ['sel:.mc-sub'],
    },
    {
      id: 'x-stellen', goal: 'Stell den Schrupper über den oberen Knopf', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Fahr mit −Z über den Würfel und mit −X nach unten, bis die Schneide mitten über dem oberen Knopf steht. 15 mm Abstand reichen, berühren darfst du ihn nicht.',
      marks: (c) => (session(c).toolId !== TOOLS[0] ? ['panel:Rev. ▸'] : probeMarks(c)),
      advice: (c) => (session(c).toolId !== TOOLS[0] && !measured(c, TOOLS[0]) ? `Wir fangen mit ${TOOLS[0]} an. Schwenk mit „Rev.“ dorthin.` : (probeMove(c)?.text ?? null)),
      done: (c) => touched(c, 'X', TOOLS[0]) || (session(c).probeOut && session(c).toolId === TOOLS[0] && ready(c, 'X')),
      requires: ['taster'],
    },
    {
      id: 'x-antasten', goal: 'Wähl Achse X und drück NC-Start', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Die Schneide steht richtig, der Pfeil ist grün. Wähl rechts „Achse X“ und drück NC-Start. Die Maschine fährt langsam gegen den Knopf, misst und hebt wieder ab.',
      marks: (c) => (session(c).toolId !== TOOLS[0] ? ['panel:Rev. ▸'] : probeMarks(c)),
      advice: (c) => probeMove(c)?.text ?? null,
      done: (c) => touched(c, 'X', TOOLS[0]),
      requires: ['taster', 'x-stellen'],
    },
    {
      id: 'z-stellen', goal: 'Stell den Schrupper rechts neben den Würfel', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'X ist gemessen. Jetzt mit +Z rechts neben den Würfel, dann mit −X auf die Höhe des rechten Knopfs. Auch hier reichen 15 mm Abstand.',
      marks: probeMarks,
      advice: (c) => probeMove(c)?.text ?? null,
      done: (c) => measured(c, TOOLS[0]) || (session(c).probeOut && !session(c).probeRun && session(c).probeTouched.X && ready(c, 'Z')),
      requires: ['taster', 'x-antasten'],
    },
    {
      id: 'z-antasten', goal: 'Wähl Achse Z und drück NC-Start', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Wähl rechts „Achse Z“ und drück NC-Start. Danach sind beide Längen gemessen, und das Werkzeug gilt als vermessen.',
      marks: probeMarks,
      advice: (c) => probeMove(c)?.text ?? null,
      done: (c) => measured(c, TOOLS[0]),
      requires: ['taster', 'x-antasten', 'z-stellen'],
    },
    measureTool(TOOLS[1], 'Der Schlichter ist dran: Fahr mit +X und +Z frei und drück „Rev. ▸“, das schwenkt den Revolver weiter. Dann X und Z messen wie eben: vor den Knopf stellen, Achse wählen, NC-Start.'),
    measureTool(TOOLS[2], 'Und noch der Abstecher, er hat eine 3 mm breite Schneide. Frei fahren, „Rev. ▸“, dann X und Z messen.'),
    {
      id: 'fertig', goal: 'Klapp den Taster wieder ein', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Alle drei vermessen! Fahr frei und drück „Fertig“, dann klappt der Taster ein.',
      marks: ['soft:Fertig'],
      done: (c) => !session(c).probeOut,
    },
    {
      id: 'ofs', goal: 'Öffne OFS und sieh dir die Werkzeugliste an', place: 'steuerung', teaches: ['ofs'],
      voll: 'Drück OFS. In der Werkzeugliste stehen jetzt deine gemessenen Längen, dazu gibt es die Reiter Verschleiß und Nullpunkte.',
      marks: ['mode:OFS'],
      done: (c) => c.ui.control?.mode === 'offset',
    },
    {
      id: 'ausspannung', goal: 'Was „Ausspannung“ bedeutet', place: 'offset', mood: 'zeigt', teaches: ['ausspannung', 'ofs'],
      voll: 'Hier stellst du auch ein, wie weit ein Werkzeug aus dem Halter schaut. Zu kurz, und der Halter stößt ans Teil. Zu lang, und es schwingt: raue Flächen und gebrochene Platten.',
      marks: ['soft:Ausspannung Längen'],
    },
    {
      id: 'zurueck', goal: 'Zurück nach JOG', place: 'jog', teaches: ['bedientasten'],
      voll: 'Drück JOG, dann stehst du wieder vor der Maschine. Jetzt fehlt nur noch der Nullpunkt.',
      marks: ['mode:JOG'],
      done: inJog,
    },
    {
      id: 'rohteil', goal: 'Es muss ein Rohteil gespannt sein', place: 'jog', teaches: ['spannen'], quiet: true,
      voll: 'Für den Nullpunkt brauchen wir ein gespanntes Rohteil. Tür auf, Futter anklicken, Stange auf 33 mm spannen, Tür zu.',
      marks: (c) => (c.ui.control?.dialog === 'rohteil' ? ['text:Spannen (Enter)'] : session(c).door === 'zu' && !clamped(c) ? ['panel:Tür'] : clamped(c) ? ['panel:Tür'] : ['area:futter']),
      done: (c) => clamped(c) && doorShut(c),
    },
    {
      id: 'nullpunkt-erklaert', goal: 'Was ist der Nullpunkt?', place: 'jog', mood: 'zeigt', teaches: ['nullpunkt-auto', 'nullpunkt-manuell', 'koordinaten'],
      voll: 'Alle Maße im Programm zählen ab Z0, und das soll die fertige Planfläche sein. Der Nullpunkt G54 sagt der Maschine, wo das liegt. Kommt das Teil von der Stange, rechnet „Auto“ ihn aus; sonst kratzt man an und gibt das Aufmaß ein.',
    },
    {
      id: 'auto', goal: 'Setz den Nullpunkt mit „Auto“', place: 'jog', teaches: ['nullpunkt-auto'],
      voll: 'Drück „Werkstück vermessen“ und dann rechts „Auto“. Die Steuerung nimmt die Vorderkante der Backen und rechnet das Bearbeitungsmaß ZB dazu.',
      marks: (c) => (c.ui.control?.panel === 'werkstueck' ? ['soft:Auto'] : ['soft:Werkstück vermessen']),
      done: (c) => session(c).zeroState === 'ok',
      requires: ['rohteil'],
    },
  ],
};
