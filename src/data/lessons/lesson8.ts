import type { Lesson } from '../../core/tutorial';
import { activeProgram, measured, offsetTool, probeMove } from './helpers';

/** Lektion 8: den Betrieb am Laufen halten */
export const LESSON_8: Lesson = {
  id: 'betrieb',
  title: 'Betrieb',
  summary: 'Einkauf, Platten, Pflege, Störung, Crash, Üben',
  learned: [
    'Verschlissene Platten wechselst du unter OFS und vermisst danach neu.',
    'KSS nachfüllen und die Maschine warten: Das ist billiger als eine Störung.',
    'Zum freien Üben gibt es Zufallszeichnungen im Zeichnungsverzeichnis.',
  ],
  steps: [
    {
      id: 'haendler', goal: 'Öffne am PC den Werkzeughändler', place: 'pc', teaches: ['werkzeughaendler'],
      voll: 'Werkzeuge und Platten gibt es bei Schneidwerk Kuhn. Klick am PC oben auf den Reiter.',
      marks: ['text:Schneidwerk Kuhn'],
      done: (c) => c.ui.pc?.site === 'werkzeug',
    },
    {
      id: 'platte', goal: 'Kauf eine Ersatzplatte', place: 'pc', teaches: ['werkzeughaendler', 'geld'],
      voll: 'Unter „Drehen außen“ stehen unten die Wendeschneidplatten. Kauf eine Platte für den Schlichter, also eine mit rε 0,4. Wer keine Platte im Schrank hat, steht bei einem Bruch dumm da.',
      normal: 'Kauf unter „Drehen außen“ eine Wendeschneidplatte, am besten für den Schlichter.',
      marks: (c) => (c.ui.pc?.site === 'werkzeug' ? ['text:1 Stk.'] : ['text:Schneidwerk Kuhn']),
      done: (c) => c.since('platte-gekauft') > 0,
    },
    {
      id: 'saege', goal: 'Säg an der Bandsäge ein Stück ab', place: 'werkstatt', object: 'saege', windows: ['saege', 'materiallager'], teaches: ['saegen'],
      voll: 'Manchmal willst du keine ganze Stange spannen. Geh an die Bandsäge links, klick bei einer Stange auf „Sägen“ und säg ein Stück mit 60 mm ab. Das kostet 2 mm Material und 2 Minuten je Schnitt.',
      normal: 'An der Bandsäge: bei einer Stange „Sägen“, zum Beispiel 60 mm. Jeder Schnitt kostet 2 mm und 2 Minuten.',
      values: () => [['Länge', '60 mm'], ['Stück', '1']],
      marks: (c) => (c.ui.window === 'saege' || c.ui.window === 'materiallager' ? ['text:Sägen'] : ['object:saege']),
      done: (c) => c.since('gesaegt') > 0,
    },
    {
      id: 'wechseln', goal: 'Setz unter OFS eine neue Platte in den Schlichter', place: 'offset', teaches: ['platte-wechseln', 'ofs'],
      voll: 'Geh an die Maschine, OFS, Reiter „Werkzeugverschleiß“. Wähl den SCHLICHTER_35 und drück „Neue Platte“. Der Verschleiß ist dann auf null, aber das Werkzeug gilt als nicht vermessen.',
      normal: 'OFS → Werkzeugverschleiß → SCHLICHTER_35 → „Neue Platte“. Danach ist das Werkzeug nicht mehr vermessen.',
      marks: (c) => {
        const o = c.ui.control?.offset;
        if (!o) return ['mode:OFS'];
        if (o.tab !== 'verschleiss') return ['soft:Werkzeugverschleiß'];
        return offsetTool(c) === 'SCHLICHTER_35' ? ['soft:Neue Platte'] : ['text:SCHLICHTER_35'];
      },
      done: (c) => c.since('platte-gewechselt') > 0,
    },
    {
      id: 'neu-vermessen', goal: 'Vermiss den Schlichter neu', place: 'jog', teaches: ['werkzeug-vermessen', 'platte-wechseln'],
      voll: 'Jede Platte sitzt ein paar Hundertstel anders, darum wird neu vermessen. JOG, mit „Rev.“ zum Schlichter, „Werkzeug vermessen“, dann X und Z vor den Knopf stellen und mit NC-Start messen.',
      advice: (c) => (c.game.session.toolId === 'SCHLICHTER_35' ? (probeMove(c)?.text ?? null) : null),
      marks: (c) => (c.game.session.toolId !== 'SCHLICHTER_35' ? ['panel:Rev. ▸'] : c.game.session.probeOut ? [probeMove(c)?.key ?? 'soft:Fertig'] : ['soft:Werkzeug vermessen']),
      done: (c) => measured(c, 'SCHLICHTER_35'),
    },
    {
      id: 'einstich', goal: 'Leg in einem freien Programm einen Einstich an', place: 'programm', teaches: ['einstechen', 'neues-programm'],
      voll: 'Einen Zyklus kennst du noch nicht: den Einstich, eine Nut am Umfang. Leg im PM ein freies Programm ohne Zeichnung an, dann „Drehen“, „Stechen“ und oben „Einstechen“ wählen. B ist die Breite, sie darf nicht kleiner sein als die Schneide, also mindestens 3.',
      normal: 'Freies Programm anlegen, „Drehen → Stechen“ und „Einstechen“ wählen. Die Breite B ist mindestens so groß wie die Schneide.',
      values: () => [['Stechen', 'Einstechen'], ['X1 (Außen-Ø)', '25'], ['X2 (Grund-Ø)', '20'], ['Z0 (Kante)', '−10'], ['B (Breite)', '4']],
      marks: (c) => {
        const control = c.ui.control;
        if (control?.mode === 'manager') return control.manager?.form ? ['soft:Übernehmen'] : ['soft:Neu'];
        if (control?.mask) return control.mask.draft.operation === 'einstechen' ? ['soft:Übernehmen'] : ['field:operation'];
        if (activeProgram(c).steps.length > 0 && c.game.library.partId !== '') return ['mode:PM'];
        return control?.menu === 'main' ? ['soft:Drehen'] : ['soft:Stechen'];
      },
      done: (c) => c.ui.control?.mode !== 'mask' && activeProgram(c).steps.some((s) => s.kind === 'stechen' && s.operation === 'einstechen'),
    },
    {
      id: 'generator', goal: 'Erzeug eine Übungszeichnung', place: 'manager', teaches: ['zeichnungsgenerator', 'zeichnungsverzeichnis'],
      voll: 'Zum freien Üben erfindet die Steuerung Zeichnungen. PM, „Zeichnungsverzeichnis“, Ordner „Zeichnungsgenerator“, dann eine Stufe von 1 bis 5.',
      marks: (c) => {
        const m = c.ui.control?.manager;
        if (!m) return ['mode:PM'];
        if (!m.directory) return ['soft:Zeichnungsverzeichnis'];
        return m.generator ? ['sel:.dt-drawing-levels'] : ['text:Zeichnungsgenerator'];
      },
      start: (c) => {
        c.memo.set('zeichnungen', c.game.drawings.practice.length);
      },
      done: (c) => c.game.drawings.practice.length > (c.memo.get('zeichnungen') ?? 0),
    },
    {
      id: 'kss', goal: 'Füll an der Werkbank den Kühlschmierstoff auf', place: 'werkstatt', object: 'werkbank', teaches: ['kss', 'wartung'],
      voll: 'Geh zur Werkbank oben rechts. Ohne Kühlschmierstoff werden Flächen rau und Platten stumpf, ohne Wartung fällt die Maschine aus. Füll den KSS auf; beides zahlst du nur für das, was fehlt.',
      normal: 'An der Werkbank: KSS auffüllen. Wartung hält die Maschine zuverlässig, bezahlt wird nur, was fehlt.',
      marks: (c) => (c.ui.window === 'werkbank' ? ['text:Auffüllen'] : ['object:werkbank']),
      done: (c) => c.since('kss') > 0 || (c.ui.window === 'werkbank' && c.game.session.upkeep.coolant > 0.99),
    },
    {
      id: 'stoerung', goal: 'Was bei einer Störung zu tun ist', place: 'werkstatt', mood: 'ernst', teaches: ['stoerung', 'wartung', 'signalleuchte'],
      voll: 'Ist der Zustand schlecht, bleibt die Maschine irgendwann stehen, und die Leuchte wird rot. Die Störung behebst du hier an der Werkbank, danach läuft das Programm weiter. Vorher warten ist billiger.',
    },
    {
      id: 'crash', goal: 'Was bei einem Crash passiert', place: 'werkstatt', mood: 'ernst', teaches: ['crash'],
      voll: 'Fährt ein Werkzeug ins Teil oder ins Futter, gibt es einen Crash. Ich erkläre dir dann die Ursache; im Lernmodus drehst du ihn mit einer „Zeitreise“ zurück, sonst hilft nur „Reparieren“. Wer mit Einzelsatz und 30 % einfährt, kommt meist mit NC-Stopp davon.',
      normal: 'Beim Crash nenne ich dir die Ursache. Zeitreise (nur im Lernmodus) macht ihn ungeschehen, Reparieren kostet Zeit und Geld.',
    },
    {
      id: 'feierabend', goal: 'Mach Feierabend', place: 'werkstatt', windows: ['feierabend'], teaches: ['feierabend'],
      voll: 'Ein guter Tag! Klick oben auf „Feierabend“ und dann auf „Nächster Tag“. Morgens um 6 kommen Lieferungen und neue Anfragen, und das Spiel speichert von selbst.',
      marks: (c) => (c.ui.window === 'feierabend' ? ['text:Nächster Tag'] : ['text:Feierabend']),
      done: (c) => c.since('feierabend') > 0,
    },
  ],
};
