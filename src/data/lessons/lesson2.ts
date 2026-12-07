import { formatDecimal } from '../../core/decimal';
import { LEAVE, type Lesson, type StepContext } from '../../core/tutorial';
import { scratchWheel, atControl, beforeFace, clamped, doorShut, faceMove, inJog, scratchRange, tsmAdvice, tsmDone, tsmMarks, wheelArrow } from './helpers';

const front = (c: StepContext) => c.game.session.clamp?.stock.materialFront() ?? 0;
const gap = (c: StepContext) => c.game.session.realGap();
const TOOL = 'SCHRUPPER_80';

/** Lage der Schneidenspitze in Z (mm vor den Backen) */
function tipZ(c: StepContext): number | null {
  const g = gap(c);
  const face = c.game.session.clamp?.stock.faceFront();
  return g && face !== null && face !== undefined ? face + g.Z : null;
}

/** So weit steht die Schneide hinter der angekratzten Fläche (mm) */
function depth(c: StepContext): number | null {
  const z = tipZ(c);
  const scratched = c.memo.get('kratz');
  return z === null || scratched === undefined ? null : scratched - z;
}

const wheelMarks = (c: StepContext): readonly string[] => (c.ui.control?.wheelAxis !== 'Z' ? ['panel:Z'] : c.ui.control.wheelStep !== 0.1 ? ['panel:0,1'] : ['sel:.mc-wheel']);

/** Lektion 2: die Maschine von Hand bedienen, bis der erste Span fliegt (T1) */
export const LESSON_2: Lesson = {
  id: 'erster-span',
  title: 'Erster Span',
  summary: 'Tür, Spannen, Drehzahl, Achsen, Handrad, Not-Aus',
  learned: [
    'Z läuft entlang der Drehachse, X quer dazu. Plus heißt immer: weg vom Werkstück.',
    'Nach dem Ankratzen fährt man zuerst in Z weg, dann in X nach oben. So schleift nichts über die Fläche.',
    'Ans Teil tastet man sich mit dem Handrad heran, nie im Eilgang.',
  ],
  prepare: (game) => game.clearProgram(),
  steps: [
    {
      id: 'hin', goal: 'Geh an die Drehmaschine', place: 'werkstatt', object: 'drehmaschine', teaches: ['benutzen'],
      voll: 'Genug geguckt, jetzt wird gedreht! Stell dich vor die Bauer und drück {benutzen}.',
      marks: ['object:drehmaschine'],
      done: atControl,
    },
    {
      id: 'bildschirm', goal: 'Bildschirm und Bedientasten der DIALOG-T', place: 'steuerung', mood: 'zeigt', teaches: ['bildschirm', 'bedientasten'],
      voll: 'Das ist die Steuerung DIALOG-T. Unten und rechts sitzen die Softkeys, ihre Beschriftung wechselt je nach Seite. Die sechs festen Tasten unten rechts wechseln den Bereich: JOG und AUTO führen vor die Maschine, PM, PRG und OFS zu Programmen und Werkzeugdaten.',
      normal: 'Das ist die Steuerung DIALOG-T. Softkeys sitzen unten und rechts, die festen Bedientasten unten rechts wechseln den Bereich.',
      marks: ['sel:.dt-softkeys', 'sel:.dt-vsoftkeys', 'sel:.dt-machine-keys'],
    },
    {
      id: 'jog', goal: 'Drück JOG', place: 'steuerung', teaches: ['bedientasten'],
      voll: 'In JOG bewegst du alles von Hand. Drück die Taste, dann schaust du durchs Fenster in die Maschine.',
      marks: ['mode:JOG'],
      done: inJog,
    },
    {
      id: 'achsen', goal: 'Zwei Achsen: X und Z', place: 'jog', mood: 'zeigt', teaches: ['koordinaten', 'durchmesser'],
      voll: 'Z läuft entlang der Drehachse, nach rechts ist plus. X läuft quer dazu, nach oben ist plus, und angezeigt wird immer der Durchmesser. Merk dir: Plus heißt weg vom Werkstück, Minus heißt hinein.',
      marks: ['sel:.mc-pos', 'panel:+X', 'panel:−Z'],
      arrow: () => null,
    },
    {
      id: 'tuer-auf', goal: 'Öffne die Tür', place: 'jog', teaches: ['tuer'],
      voll: 'Zum Spannen muss die Tür auf. Bei offener Tür bewegt sich zur Sicherheit nichts: keine Achse, kein Handrad, kein Revolver.',
      marks: ['panel:Tür'],
      done: (c) => c.game.session.door === 'offen' || clamped(c),
    },
    {
      id: 'spannen', goal: 'Spann eine Stange mit 33 mm Ausspannlänge', place: 'jog', teaches: ['spannen'],
      voll: 'Klick links aufs Futter, dann geht das Spannfenster auf. Zieh den Schieber auf 33 mm und drück „Spannen“. So weit schaut die Stange dann aus den Backen.',
      normal: 'Klick bei offener Tür aufs Futter und spann die Stange auf 33 mm.',
      advice: (c) => {
        if (c.game.session.door === 'zu' && !clamped(c)) return 'Die Tür ist zu. Öffne sie, dann lässt sich das Futter anklicken.';
        const off = c.ui.control?.dialog === 'rohteil' ? c.ui.control.clampLength - c.game.session.requiredProtrusion : 0;
        return off < -0.25 ? 'Noch zu kurz: Zieh den Schieber weiter nach rechts.' : off > 0.25 ? 'Schon zu weit: Schieb ein Stück zurück.' : null;
      },
      marks: (c) => {
        if (c.ui.control?.dialog === 'rohteil') return Math.abs(c.ui.control.clampLength - c.game.session.requiredProtrusion) > 0.3 ? ['sel:.mc-slider'] : ['text:Spannen (Enter)'];
        return c.game.session.door === 'zu' ? ['panel:Tür'] : ['area:futter'];
      },
      done: (c) => clamped(c) && Math.abs(front(c) - 33) < 4,
      requires: ['tuer-auf'],
    },
    {
      id: 'tuer-zu', goal: 'Mach die Tür zu', place: 'jog', teaches: ['tuer'],
      voll: 'Gespannt! Jetzt die Tür wieder zu, sonst startet die Spindel nicht.',
      marks: ['panel:Tür'],
      done: doorShut,
      requires: ['spannen'],
    },
    {
      id: 'tsm', goal: 'Schalte den Schrupper mit 2000 1/min ein (M3)', place: 'jog', teaches: ['tsm'],
      voll: 'Drück „T, S, M“: T ist das Werkzeug, S die Drehzahl, M die Drehrichtung. Nimm SCHRUPPER_80, S 2000 und M3, dann „Übernehmen“. Mit M4 würde die Schneide brechen, sie steht dafür falsch herum.',
      normal: 'Unter „T, S, M“ stellst du Werkzeug, Drehzahl und Drehrichtung ein. Unsere Werkzeuge schneiden mit M3.',
      values: () => [['T Werkzeug', TOOL], ['S Drehzahl', '2000'], ['M Drehrichtung', 'M3 rechts']],
      advice: (c) => tsmAdvice(c, TOOL, 1200, 2600),
      marks: (c) => tsmMarks(c, TOOL, 1200, 2600),
      done: (c) => tsmDone(c, TOOL, 1200, 2600),
      requires: ['tuer-zu'],
    },
    {
      id: 'anfahren', goal: 'Fahr die Schneide bis kurz vor das Teil', place: 'jog', teaches: ['achsen'],
      voll: (c) => `Halte −Z gedrückt, bis die Schneide gut einen Zentimeter vor dem Teil steht. Dann −X, bis X zwischen ${scratchRange(c)[0]} und ${scratchRange(c)[1]} steht; der Pfeil am Werkzeug zeigt dir die Richtung. Den Eilgang nimmst du nur auf freier Strecke.`,
      normal: (c) => `Fahr mit −Z und −X vor die Planfläche, auf X ${scratchRange(c)[0]} bis ${scratchRange(c)[1]}. Eilgang nur auf freier Strecke, vor dem Teil wieder aus.`,
      advice: (c) => faceMove(c)?.text ?? null,
      marks: (c) => [faceMove(c)?.key ?? 'panel:−X'],
      done: beforeFace,
      requires: ['tuer-zu', 'spannen'],
    },
    {
      id: 'ankratzen', goal: 'Kratz mit dem Handrad die Planfläche an', place: 'jog', teaches: ['handrad', 'ankratzen'],
      voll: 'Jetzt kommt das Handrad: Achse Z, Schritt 0,1, und dreh das Mausrad nach unten. Ab etwa 0,5 mm vor der Fläche schaltest du auf 0,01 und tastest dich Raste für Raste heran, bis ein feiner Span fliegt und ich „Kontakt“ rufe. So kratzt du nur ein paar Hundertstel ab.',
      normal: 'Handrad auf Z und 0,1 bis etwa 0,5 mm vor der Fläche, dann auf 0,01 umschalten und langsam heran, bis Späne fliegen.',
      advice: (c) => {
        const g = gap(c);
        if (!beforeFace(c) && g && g.Z > 0.3) return faceMove(c)?.text ?? null;
        if (!g || g.Z < 0.005) return null;
        return scratchWheel(c, g.Z).text;
      },
      marks: (c) => (!beforeFace(c) && (gap(c)?.Z ?? 0) > 0.3 && faceMove(c) ? [faceMove(c)!.key] : [scratchWheel(c, gap(c)?.Z ?? null).mark]),
      arrow: (c) => (c.ui.control?.wheelAxis === 'Z' ? wheelArrow('Z', -1, 'Handrad −Z') : null),
      done: (c) => c.since('kontakt-Z') > 0,
      requires: ['tuer-zu', 'spannen', 'tsm'],
    },
    {
      id: 'abheben', goal: 'Fahr mit +Z von der Fläche weg', place: 'jog', teaches: ['ankratzen', 'achsen'],
      voll: 'Bleib nie mit der Schneide auf der Fläche stehen. Tipp +Z an, bis gut 2 mm Luft sind. Erst danach geht es in X weiter.',
      start: (c) => {
        const z = tipZ(c);
        if (!c.memo.has('kratz') && z !== null) c.memo.set('kratz', z);
      },
      marks: ['panel:+Z'],
      done: (c) => (gap(c)?.Z ?? 0) >= 1.5,
      requires: ['spannen'],
    },
    {
      id: 'hoch', goal: 'Fahr mit +X über das Teil', place: 'jog', teaches: ['achsen'],
      voll: 'Jetzt +X halten, bis die Schneide ganz oberhalb des Teils steht. Der Pfeil am Meißel zeigt die Richtung.',
      marks: (c) => ((gap(c)?.Z ?? 9) < 0.5 && (gap(c)?.X ?? 9) < 0.5 ? ['panel:+Z'] : ['panel:+X']),
      done: (c) => (gap(c)?.X ?? 0) >= 1,
      requires: ['spannen'],
    },
    {
      id: 'regler', goal: 'Stell den Vorschubregler auf 30 % oder weniger', place: 'jog', teaches: ['vorschubregler'],
      voll: 'Vor dem ersten Schnitt nimmst du Tempo raus. Dreh den Vorschubregler mit dem Mausrad oder zieh den Zeiger auf 30 %. Er bremst alles, auch den Eilgang.',
      marks: ['sel:.mc-knob'],
      done: (c) => c.game.session.override <= 0.3 && c.game.session.override > 0,
    },
    {
      id: 'zustellen', goal: 'Stell mit dem Handrad 0,5 mm in Z zu', place: 'jog', teaches: ['handrad', 'ankratzen'],
      voll: 'Du stehst über dem Teil. Dreh das Handrad in Z nach unten, bis die Schneide 0,5 mm links von der angekratzten Fläche steht. So dick wird gleich der Span.',
      advice: (c) => {
        const d = depth(c);
        if (d === null) return null;
        if ((gap(c)?.X ?? 9) < 0.3) return 'Erst mit +X über das Teil, sonst fährst du seitlich hinein.';
        if (d > 1) return `Das sind schon ${formatDecimal(d, 1)} mm. Dreh ein Stück zurück, 0,5 mm reichen.`;
        return `Noch ${formatDecimal(Math.max(0, 0.5 - d), 1)} mm, eine Raste ist 0,1 mm.`;
      },
      marks: (c) => ((gap(c)?.X ?? 9) < 0.3 ? ['panel:+X'] : wheelMarks(c)),
      arrow: (c) => {
        if ((gap(c)?.X ?? 9) < 0.3) return wheelArrow('X', 1, '+X');
        return (depth(c) ?? 0) > 1 ? wheelArrow('Z', 1, 'Handrad +Z') : wheelArrow('Z', -1, 'Handrad −Z');
      },
      done: (c) => (gap(c)?.X ?? 0) >= 0.3 && (depth(c) ?? 0) >= 0.45 && (depth(c) ?? 9) <= 1,
      requires: ['tuer-zu', 'spannen', 'tsm'],
    },
    {
      id: 'planen', goal: 'Dreh die Planfläche mit −X bis zur Mitte ab', place: 'jog', teaches: ['ankratzen', 'achsen'],
      voll: 'Und jetzt halte −X, bis die Schneide ein kleines Stück über die Mitte hinaus ist, also bis etwa X −1,6. Dann ist die ganze Fläche sauber.',
      normal: 'Mit −X bis knapp über die Mitte fahren, etwa X −1,6.',
      advice: (c) => {
        const g = gap(c);
        if (!g) return null;
        if (c.game.session.override > 0.3) return 'Der Vorschubregler steht zu hoch. Stell ihn auf 30 %, sonst ist der Vorschub zu groß.';
        if (g.X < 0 && (depth(c) ?? 1) < 0.2) return 'So schneidet nichts. Fahr mit +X wieder über das Teil und stell 0,5 mm zu.';
        return null;
      },
      marks: (c) => (c.game.session.override > 0.3 ? ['sel:.mc-knob'] : (depth(c) ?? 1) < 0.2 ? ((gap(c)?.X ?? 9) < 0.3 ? ['panel:+X'] : wheelMarks(c)) : ['panel:−X']),
      done: (c) => clamped(c) && front(c) < (c.memo.get('kratz') ?? 99) - 0.2,
      requires: ['tuer-zu', 'spannen', 'tsm'],
    },
    {
      id: 'wegfahren', goal: 'Fahr mit +Z vom Teil weg', place: 'jog', teaches: ['achsen'],
      voll: 'Sauber! Wie nach dem Ankratzen gilt: erst mit +Z weg von der Fläche, 5 mm reichen. Sonst schleift die Schneide beim Hochfahren darüber.',
      marks: ['panel:+Z'],
      done: (c) => (gap(c)?.Z ?? 0) >= 5,
      requires: ['spannen'],
    },
    {
      id: 'not-aus', goal: 'Drück NOT-AUS', place: 'jog', mood: 'ernst', teaches: ['not-aus'],
      voll: 'Jetzt das Wichtigste: Wenn je etwas schiefgeht, drück den roten NOT-AUS, dann steht alles. Wir probieren ihn hier aus, weil die Schneide frei steht.',
      marks: ['panel:NOT-AUS'],
      done: (c) => c.since('not-aus') > 0,
    },
    {
      id: 'reset', goal: 'Löse den Not-Aus mit Reset', place: 'jog', teaches: ['not-aus'],
      voll: 'Reset löst den Not-Aus wieder. Reset schaltet auch die Spindel aus und bricht ein angehaltenes Programm ab.',
      marks: ['panel:Reset'],
      done: (c) => !c.game.session.emergency && c.since('reset') > 0,
    },
    {
      id: 'regler-100', goal: 'Stell den Vorschubregler wieder auf 100 %', place: 'jog', teaches: ['vorschubregler'],
      voll: 'Der Schnitt ist fertig, also dreh den Vorschubregler zurück auf 100 %. Sonst wunderst du dich beim nächsten Mal, warum alles so langsam läuft.',
      marks: ['sel:.mc-knob'],
      done: (c) => c.game.session.override >= 0.995 && c.game.session.override <= 1.005,
    },
    {
      id: 'freifahren', goal: 'Fahr das Werkzeug weit weg', place: 'jog', teaches: ['achsen'],
      voll: 'Zum Schluss fährst du mit +X weit nach oben und mit +Z vom Teil weg. So kann beim nächsten Mal nichts anstoßen, und der Messtaster hat gleich Platz.',
      normal: 'Fahr mit +X weit nach oben und mit +Z weg, damit nichts mehr anstoßen kann.',
      advice: (c) => (c.game.session.override === 0 ? 'Der Vorschubregler steht auf 0 %.' : (gap(c)?.X ?? 99) < 30 ? 'Noch weiter nach oben mit +X.' : (gap(c)?.Z ?? 99) < 25 ? 'Jetzt noch mit +Z nach rechts.' : null),
      marks: (c) => ((gap(c)?.X ?? 99) < 30 ? ['panel:+X'] : ['panel:+Z']),
      done: (c) => (gap(c)?.Z ?? 99) >= 25 && (gap(c)?.X ?? 99) >= 30,
    },
    {
      id: 'verlassen', goal: 'Geh zurück in die Werkstatt', teaches: ['weggehen'],
      voll: 'Und so verlässt du die Maschine: Klick oben rechts auf „◂ Werkstatt“. Das geht jederzeit, außer wenn gerade eine Eingabemaske oder ein Crash offen ist.',
      marks: [LEAVE],
      done: (c) => c.ui.place === 'werkstatt',
    },
  ],
};
