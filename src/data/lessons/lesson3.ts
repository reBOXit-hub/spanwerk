import type { Lesson, LessonStep, StepContext } from '../../core/tutorial';
import { clamped, doorShut, inJog, measured, probeMove, TOOLS } from './helpers';

const touched = (c: StepContext, axis: 'X' | 'Z', id: string) => measured(c, id) || (c.game.session.toolId === id && c.game.session.probeTouched[axis]);

/** Steht das Werkzeug dort, wo der Messtaster ausklappt? */
const inTheWay = (c: StepContext) => (c.game.session.realGap()?.X ?? 99) < 27;

/** Schwenken und beide Flächen antasten */
function measureTool(id: string, voll: string): LessonStep {
  return {
    id: `messen-${id}`, goal: `Vermiss ${id}`, place: 'jog', teaches: ['revolver', 'werkzeug-vermessen'],
    voll,
    normal: `Hol ${id} mit „Rev.“ in Arbeitsstellung und taste X und Z an.`,
    tip: 'Erst oben drauf mit −X, dann rechts daneben und mit −Z an die Seite. Die Achse hält beim Antasten von selbst, nur nie im Eilgang.',
    advice: (c) => {
      const s = c.game.session;
      if (s.toolId !== id) return `In Arbeitsstellung steht ${s.toolId ?? 'kein Werkzeug'}. Fahr frei und drück „Rev. ▸“.`;
      if (!s.probeOut) return 'Der Messtaster ist eingeklappt. Drück „Werkzeug vermessen“.';
      return probeMove(c)?.text ?? null;
    },
    marks: (c) => {
      const s = c.game.session;
      if (s.toolId !== id) return ['panel:Rev. ▸'];
      if (!s.probeOut) return ['soft:Werkzeug vermessen'];
      return [probeMove(c)?.key ?? 'panel:−X'];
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
    'Der Nullpunkt sagt, wo Z0 liegt. Bei der Stange rechnet „Auto“ ihn aus, sonst kratzt man an.',
    'Nach einem Plattenwechsel oder Crash wird neu vermessen.',
  ],
  prepare: (game) => game.activateProgram('t1-probestueck'),
  steps: [
    {
      id: 'warum', goal: 'Warum wird vermessen?', place: 'jog', mood: 'ernst', teaches: ['werkzeug-vermessen'],
      voll: 'Jedes Werkzeug steht anders aus dem Halter heraus. Solange es nicht vermessen ist, rechnet die Steuerung mit einem Schätzwert und liegt bis zu 1,5 mm daneben. Genau daran gehen die meisten Maschinen kaputt.',
    },
    {
      id: 'taster', goal: 'Klapp den Messtaster aus', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Drück „Werkzeug vermessen“. Ein kleiner Würfel klappt vor dem Futter aus, seine Flächen tastest du gleich an. Die Tür muss dafür zu sein.',
      marks: (c) => (c.game.session.door === 'offen' ? ['panel:Tür'] : c.game.session.spindle.on ? ['panel:Reset'] : inTheWay(c) ? ['panel:+X'] : ['soft:Werkzeug vermessen']),
      advice: (c) => (c.game.session.door === 'offen' ? 'Mach zuerst die Tür zu.' : c.game.session.spindle.on ? 'Schalt die Spindel mit Reset aus.' : inTheWay(c) ? 'Das Werkzeug steht dem Taster im Weg: Fahr mit +X weit nach oben.' : null),
      done: (c) => (c.game.session.probeOut && inJog(c)) || measured(c, TOOLS[0]),
    },
    {
      id: 'x-antasten', goal: 'Taste mit dem Schrupper in X an', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Fahr mit −Z über den Taster und dann mit −X nach unten auf seine rote Oberseite. Kurz vorher nimmst du das Handrad mit 0,1 oder fährst einfach langsam. Beim Antasten hält die Achse von selbst.',
      marks: (c) => [probeMove(c)?.key ?? 'soft:Werkzeug vermessen'],
      advice: (c) => (c.game.session.toolId !== TOOLS[0] && !measured(c, TOOLS[0]) ? `Wir fangen mit ${TOOLS[0]} an. Schwenk mit „Rev.“ dorthin.` : (probeMove(c)?.text ?? null)),
      done: (c) => touched(c, 'X', TOOLS[0]),
    },
    {
      id: 'z-antasten', goal: 'Taste mit dem Schrupper in Z an', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Heb mit +X ab, fahr mit +Z rechts neben den Taster und mit −X auf seine Höhe. Dann mit −Z langsam an die rechte Seite. Danach sind beide Längen gemessen.',
      marks: (c) => [probeMove(c)?.key ?? 'soft:Werkzeug vermessen'],
      advice: (c) => probeMove(c)?.text ?? null,
      done: (c) => measured(c, TOOLS[0]),
    },
    measureTool(TOOLS[1], 'Der Schlichter ist dran: Fahr mit +X und +Z frei und drück „Rev. ▸“, das schwenkt den Revolver weiter. Dann X und Z antasten wie eben.'),
    measureTool(TOOLS[2], 'Und noch der Abstecher, er hat eine 3 mm breite Schneide. Frei fahren, „Rev. ▸“, dann X und Z antasten.'),
    {
      id: 'fertig', goal: 'Klapp den Taster wieder ein', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: 'Alle drei vermessen! Fahr frei und drück „Fertig“, dann klappt der Taster ein.',
      marks: ['soft:Fertig'],
      done: (c) => !c.game.session.probeOut,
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
      id: 'rohteil', goal: 'Es muss ein Rohteil gespannt sein', place: 'jog', teaches: ['spannen'],
      voll: 'Für den Nullpunkt brauchen wir ein gespanntes Rohteil. Falls keins drin ist: Tür auf, Futter anklicken, Stange auf 33 mm spannen, Tür zu.',
      marks: (c) => (c.ui.control?.dialog === 'rohteil' ? ['text:Spannen (Enter)'] : c.game.session.door === 'zu' && !clamped(c) ? ['panel:Tür'] : clamped(c) ? ['panel:Tür'] : ['area:futter']),
      done: (c) => clamped(c) && doorShut(c),
    },
    {
      id: 'nullpunkt-erklaert', goal: 'Was ist der Nullpunkt?', place: 'jog', mood: 'zeigt', teaches: ['nullpunkt-auto', 'nullpunkt-manuell', 'koordinaten'],
      voll: 'Alle Maße im Programm zählen ab Z0, und das soll die fertige Planfläche sein. Der Nullpunkt G54 sagt der Maschine, wo das liegt. Kommt das Teil von der Stange, rechnet „Auto“ ihn aus; sonst kratzt man an und gibt das Aufmaß ein.',
    },
    {
      id: 'auto', goal: 'Setz den Nullpunkt mit „Auto“', place: 'jog', teaches: ['nullpunkt-auto'],
      voll: 'Drück „Werkstück vermessen“ und dann rechts „Auto“. Die Steuerung nimmt die Vorderkante der Backen plus das Bearbeitungsmaß ZB aus dem Programm.',
      marks: (c) => (c.ui.control?.panel === 'werkstueck' ? ['soft:Auto'] : ['soft:Werkstück vermessen']),
      done: (c) => c.game.session.zeroState === 'ok',
      requires: ['rohteil'],
    },
  ],
};
