import type { Lesson, StepContext } from '../../core/tutorial';
import { atControl, clamped, doorShut, faceMove, inJog } from './helpers';

const front = (c: StepContext) => c.game.session.clamp?.stock.materialFront() ?? 0;
const gap = (c: StepContext) => c.game.session.realGap();

/** Lektion 2: die Maschine von Hand bedienen, bis der erste Span fliegt (T1) */
export const LESSON_2: Lesson = {
  id: 'erster-span',
  title: 'Erster Span',
  summary: 'Tür, Spannen, Drehzahl, Achsen, Handrad, Not-Aus',
  learned: [
    'Z läuft entlang der Drehachse, X quer dazu. Plus heißt immer: weg vom Werkstück.',
    'Bei offener Tür bewegt sich nichts. Die Drehrichtung M3 gehört zu unseren Werkzeugen.',
    'Ans Teil tastet man sich mit dem Handrad heran, nie im Eilgang.',
  ],
  prepare: (game) => game.activateProgram('t1-probestueck'),
  steps: [
    {
      id: 'hin', goal: 'Geh an die Drehmaschine', place: 'werkstatt', object: 'drehmaschine', teaches: ['benutzen'],
      voll: 'Genug geguckt, jetzt wird gedreht! Stell dich vor die Bauer und drück E.',
      marks: ['object:drehmaschine'],
      done: atControl,
    },
    {
      id: 'bildschirm', goal: 'Der Bildschirm der DIALOG-T', place: 'steuerung', mood: 'zeigt', teaches: ['bildschirm', 'bedientasten'],
      voll: 'Das ist die Steuerung DIALOG-T. Unten und rechts sind Softkeys: Was sie tun, steht drauf und wechselt je nach Seite. Die Zifferntasten 1 bis 8 drücken die unteren, mit Umschalt die rechten.',
      normal: 'Das ist die Steuerung DIALOG-T. Softkeys unten (Tasten 1 bis 8) und rechts (Umschalt + 1 bis 8) wechseln je nach Seite.',
      marks: ['sel:.dt-softkeys', 'sel:.dt-vsoftkeys'],
    },
    {
      id: 'tasten', goal: 'Die sechs Bedientasten', place: 'steuerung', mood: 'zeigt', teaches: ['bedientasten'],
      voll: 'Unten rechts wechselst du den Bereich. JOG und AUTO führen vor die Maschine, PM ist der Programm-Manager, PRG dein Programm und OFS die Werkzeugdaten. 1S ist der Einzelsatz, der kommt später.',
      marks: ['sel:.dt-machine-keys'],
    },
    {
      id: 'jog', goal: 'Drück JOG', place: 'steuerung', teaches: ['bedientasten'],
      voll: 'In JOG bewegst du alles von Hand. Drück die Taste JOG, dann schaust du durchs Fenster in die Maschine.',
      marks: ['mode:JOG'],
      done: inJog,
    },
    {
      id: 'achsen', goal: 'Zwei Achsen: X und Z', place: 'jog', mood: 'zeigt', teaches: ['koordinaten', 'durchmesser'],
      voll: 'Z läuft entlang der Drehachse, nach rechts ist plus. X läuft quer dazu, nach oben ist plus, und angezeigt wird immer der Durchmesser. Merk dir: Plus heißt weg vom Werkstück, Minus heißt hinein.',
      marks: ['sel:.mc-pos', 'panel:+X', 'panel:−Z'],
    },
    {
      id: 'tuer-auf', goal: 'Öffne die Tür', place: 'jog', teaches: ['tuer'],
      voll: 'Zum Spannen muss die Tür auf. Bei offener Tür bewegt sich zur Sicherheit nichts: keine Achse, kein Handrad, kein Revolver.',
      marks: ['panel:Tür'],
      done: (c) => c.game.session.door === 'offen' || clamped(c),
    },
    {
      id: 'spannen', goal: 'Spann eine Stange mit 33 mm Ausspannlänge', place: 'jog', teaches: ['spannen'],
      voll: 'Klick links aufs Futter, dann geht das Spannfenster auf. Zieh den Schieber auf 33 mm und drück „Spannen“. So weit schaut die Stange aus den Backen, das Programm gibt die Länge vor.',
      normal: 'Klick bei offener Tür aufs Futter. Die Ausspannlänge kommt aus dem Programm: Bearbeitungsmaß ZB plus Aufmaß ZA, hier 33 mm.',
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
      values: () => [['T Werkzeug', 'SCHRUPPER_80'], ['S Drehzahl', '2000'], ['M Drehrichtung', 'M3 rechts']],
      advice: (c) => {
        const s = c.game.session;
        if (s.spindle.on && s.spindle.dir === 'M4') return 'M4 ist die falsche Drehrichtung. Schalt mit Reset aus und nimm M3.';
        if (s.spindle.on && (s.spindle.rpm < 1200 || s.spindle.rpm > 2600)) return 'Die Drehzahl passt nicht, nimm etwa 2000.';
        return null;
      },
      marks: (c) => {
        const control = c.ui.control;
        if (control?.toolPicker) return ['text:SCHRUPPER_80', 'soft:Übernehmen'];
        if (control?.panel !== 'tsm') return ['soft:T, S, M'];
        if (control.tsm.tool !== 'SCHRUPPER_80') return ['sel:.mc-form .dt-tool-button'];
        if (!/^(1[2-9]|2[0-6])\d\d$/.test(control.tsm.rpm.trim())) return ['sel:.mc-form input'];
        return control.tsm.dir === 'M4' ? ['sel:.mc-form .dt-edge-toggle'] : ['soft:Übernehmen'];
      },
      done: (c) => {
        const s = c.game.session;
        return s.spindle.on && s.spindle.dir === 'M3' && s.toolId === 'SCHRUPPER_80' && s.spindle.rpm >= 1200 && s.spindle.rpm <= 2600;
      },
      requires: ['tuer-zu'],
    },
    {
      id: 'anfahren', goal: 'Fahr die Schneide bis kurz vor das Teil', place: 'jog', teaches: ['achsen'],
      voll: 'Halte −Z gedrückt, bis die Schneide gut einen Zentimeter vor dem Teil steht, dann −X, bis sie auf Höhe der Mitte steht. Mit „Eilgang“ geht es schneller, aber schalt ihn vor dem Teil wieder aus. Die Pfeiltasten bewegen die Achsen auch.',
      normal: 'Fahr mit −Z und −X vor die Planfläche, die Schneide soll vor der Stirn stehen. Eilgang nur auf freier Strecke, vor dem Teil wieder aus.',
      advice: (c) => faceMove(c)?.text ?? null,
      marks: (c) => [faceMove(c)?.key ?? 'panel:−X'],
      done: (c) => {
        const g = gap(c);
        return g !== null && g.Z <= 18 && g.Z > 0.2 && g.X <= -4;
      },
      requires: ['tuer-zu', 'spannen'],
    },
    {
      id: 'ankratzen', goal: 'Kratz mit dem Handrad die Planfläche an', place: 'jog', teaches: ['handrad', 'ankratzen'],
      voll: 'Jetzt kommt das Handrad: Wähl Achse Z und Schritt 0,1. Dreh das Mausrad nach unten, bis ein feiner Span fliegt und ich „Kontakt“ rufe. Näher als so tastet man sich nie im Eilgang heran.',
      normal: 'Handrad auf Z und Schritt 0,1 stellen, dann langsam an die Planfläche drehen, bis Späne fliegen.',
      advice: (c) => {
        const g = gap(c);
        if (!g || c.ui.control?.wheelAxis !== 'Z' || g.Z < 0.05) return null;
        return `Noch ${String(Math.round(g.Z * 10) / 10).replace('.', ',')} mm bis zur Fläche.`;
      },
      marks: (c) => (c.ui.control?.wheelAxis !== 'Z' ? ['panel:Z'] : c.ui.control.wheelStep !== 0.1 ? ['panel:0,1'] : ['sel:.mc-wheel']),
      start: (c) => {
        c.memo.set('front', front(c));
      },
      done: (c) => c.since('kontakt-Z') > 0,
      requires: ['tuer-zu', 'spannen', 'tsm'],
    },
    {
      id: 'regler', goal: 'Stell den Vorschubregler auf 30 % oder weniger', place: 'jog', teaches: ['vorschubregler'],
      voll: 'Vor dem ersten Schnitt nimmst du Tempo raus. Dreh den Vorschubregler mit dem Mausrad oder zieh den Zeiger auf 30 %. Er bremst alles, auch den Eilgang.',
      marks: ['sel:.mc-knob'],
      done: (c) => c.game.session.override <= 0.3 && c.game.session.override > 0,
    },
    {
      id: 'planen', goal: 'Dreh die Planfläche von Hand ab', place: 'jog', teaches: ['ankratzen', 'achsen'],
      voll: 'Fahr mit +X aus dem Teil heraus, bis die Schneide oberhalb steht. Stell am Handrad Z noch 0,5 mm tiefer, also fünf Rasten. Dann halte −X, bis die Schneide in der Mitte ist: Späne!',
      normal: 'Mit +X abheben, am Handrad 0,5 mm in Z zustellen und mit −X bis zur Mitte fahren.',
      advice: (c) => {
        const g = gap(c);
        if (!g) return null;
        if (g.Z < -2.5) return 'Das ist zu tief. Fahr mit +Z zurück, ein halber Millimeter reicht.';
        return null;
      },
      marks: (c) => {
        const g = gap(c);
        if (!g) return [];
        const tipZ = (c.game.session.clamp?.stock.faceFront() ?? front(c)) + g.Z;
        const depth = (c.memo.get('front') ?? front(c)) - tipZ;
        if (g.X < 0.5 && depth < 0.35) return ['panel:+X'];
        return depth < 0.35 ? ['sel:.mc-wheel'] : ['panel:−X'];
      },
      done: (c) => clamped(c) && front(c) < (c.memo.get('front') ?? 99) - 0.2,
      requires: ['tuer-zu', 'spannen', 'tsm'],
    },
    {
      id: 'not-aus', goal: 'Drück NOT-AUS', place: 'jog', mood: 'ernst', teaches: ['not-aus'],
      voll: 'Sauber! Jetzt das Wichtigste: Wenn je etwas schiefgeht, hau auf den roten NOT-AUS, dann steht alles. Drück ihn zum Üben.',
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
      id: 'freifahren', goal: 'Fahr das Werkzeug wieder frei', place: 'jog', teaches: ['achsen'],
      voll: 'Zum Schluss fährst du mit +X weit nach oben und mit +Z vom Teil weg. So kann beim nächsten Mal nichts anstoßen, und der Messtaster hat gleich Platz.',
      normal: 'Fahr mit +X weit nach oben und mit +Z weg, damit nichts mehr anstoßen kann.',
      advice: (c) => (c.game.session.override === 0 ? 'Der Vorschubregler steht auf 0 %.' : (gap(c)?.X ?? 99) < 30 ? 'Noch weiter nach oben mit +X.' : (gap(c)?.Z ?? 99) < 25 ? 'Jetzt noch mit +Z nach rechts.' : null),
      marks: (c) => ((gap(c)?.X ?? 99) < 30 ? ['panel:+X'] : ['panel:+Z']),
      done: (c) => (gap(c)?.Z ?? 99) >= 25 && (gap(c)?.X ?? 99) >= 30,
    },
  ],
};
