import { partLength, partMaxDiameter, usualDiameter } from '../../core/orders';
import { JAW_DEPTH } from '../machines';
import { findPart } from '../parts';
import type { Lesson, StepContext } from '../../core/tutorial';
import { CONDITION_LOW, COOLANT_LOW } from '../upkeep';
import { programDone } from '../../core/programTasks';
import { activeProgram, cycleStep, programAdvice, loadToolsStep, taskTools } from './helpers';
import { CONTOUR_GROOVE, GROOVE } from './tasks';
import { openOrder, orderWithFeature, orderWithoutMaterial } from './needHelpers';

/** Lektionen bei Bedarf: Material, Säge, neue Merkmale an Teilen, Pflege und Crash */

/** Auf der Steuerung liegt ein freies Programm (ohne Zeichnung) */
const freeProgram = (c: StepContext) => c.game.library.partId === '' && c.game.library.managerPrograms.some((f) => f.id === c.game.library.activeProgramId);

// ------------------------------------------------------------------ Material bestellen

function erpMarks(c: StepContext): readonly string[] {
  const pc = c.ui.pc;
  if (!pc) return [];
  if (pc.site === 'material') return [];
  if (pc.site !== 'erp') return ['sel:.pc-tab[data-site="erp"]'];
  if (pc.erpTab !== 'auftraege') return ['text:Fertigungsaufträge'];
  return pc.orderId === null ? ['text:Anzeigen'] : ['text:Bedarf bestellen'];
}

export const LESSON_MATERIAL: Lesson = {
  id: 'material',
  title: 'Material bestellen',
  summary: 'Bedarf bestellen, Stahlkontor Eisenmann, Express oder Standard',
  need: {
    when: (game) => orderWithoutMaterial(game) !== null,
    offer: 'Für einen Auftrag liegt kein passendes Material im Lager. Ich zeig dir, wie du welches bestellst.',
  },
  learned: [
    'Fehlt Material, führt „Bedarf bestellen“ im ERP zum Stahlkontor Eisenmann.',
    'Express kommt sofort und kostet mehr, Standard kommt am nächsten Morgen um 6.',
    'Was ankommt, liegt im Materiallager und wird im ERP an die Maschine gebucht wie immer.',
  ],
  steps: [
    {
      id: 'fehlt', goal: 'Im Lager fehlt Material', place: 'pc', mood: 'zeigt', teaches: ['erp', 'lager'],
      voll: (c) => {
        const order = orderWithoutMaterial(c.game);
        return `${order ? `Bei ${order.number}` : 'Bei einem Auftrag'} steht im ERP unter dem Material „Kein Bestand“. Der Kunde verlangt einen Werkstoff, den du nicht dahast.`;
      },
      marks: (c) => erpMarks(c).filter((m) => m !== 'text:Bedarf bestellen'),
    },
    {
      id: 'bestellen', goal: 'Bestell Material beim Stahlkontor Eisenmann', place: 'pc', teaches: ['material-kaufen', 'geld'],
      voll: 'Im ERP beim Auftrag führt „Bedarf bestellen“ zum Stahlkontor Eisenmann. Express kommt sofort und kostet 40 % mehr, Standard kommt morgen um 6.',
      normal: 'Im ERP „Bedarf bestellen“, dann Express oder Standard.',
      marks: erpMarks,
      done: (c) => c.since('material-gekauft') > 0,
    },
    {
      id: 'lieferung', goal: 'Was dann passiert', place: 'pc', mood: 'freut', teaches: ['reservieren'],
      voll: 'Was ankommt, liegt im Materiallager. Dann buchst du es im ERP beim Auftrag an die Maschine, wie gewohnt.',
    },
  ],
};

// ------------------------------------------------------------------ Bandsäge

/** Angenommener Auftrag, dessen Stange nicht durch die Spindel passt */
const thickOrder = (c: { game: StepContext['game'] }) => openOrder(c.game, (part) => usualDiameter(part) > c.game.session.machine.spindleBore, ['angenommen', 'maschine']);

export const LESSON_SAW: Lesson = {
  id: 'saege',
  title: 'Bandsäge',
  summary: 'Stücke absägen, Länge bestimmen, Reste',
  need: {
    // wer „Dickes Material“ schon hinter sich hat, kennt die Säge
    when: (game, ui) => ui.window === 'saege' && !game.tutorial.finished.includes('dick'),
    offer: 'Du willst an die Bandsäge? Ich zeig dir kurz, wie lang so ein Stück sein muss.',
  },
  learned: [
    'Dickes Material passt nicht durch die Spindel: Dann wird ein Stück abgesägt.',
    'Ein Stück ist so lang wie das Rohteil im Programmkopf, von ZA bis ZI.',
    'Jeder Schnitt kostet 2 mm Material und 2 Minuten; Reste ab 20 mm bleiben im Lager.',
  ],
  steps: [
    {
      id: 'warum', goal: 'Wozu die Bandsäge da ist', place: 'werkstatt', object: 'saege', windows: ['saege', 'materiallager'], mood: 'zeigt', teaches: ['saegen'],
      voll: 'Manchmal willst du keine ganze Stange spannen, etwa für ein einzelnes Teil. Dann spannst du ein abgesägtes Stück; es muss so lang sein wie das Rohteil im Programmkopf, von ZA bis ZI.',
    },
    {
      id: 'saegen', goal: 'Säg an der Bandsäge ein Stück ab', place: 'werkstatt', object: 'saege', windows: ['saege', 'materiallager'], teaches: ['saegen'],
      voll: 'Geh an die Bandsäge links und klick bei einer Stange auf „Sägen“, zum Beispiel 60 mm. Jeder Schnitt kostet 2 mm Material und 2 Minuten.',
      normal: 'An der Bandsäge: bei einer Stange „Sägen“. Jeder Schnitt kostet 2 mm und 2 Minuten.',
      values: () => [['Länge', '60 mm'], ['Stück', '1']],
      marks: (c) => (c.ui.window === 'saege' || c.ui.window === 'materiallager' ? ['text:Sägen'] : ['object:saege']),
      done: (c) => c.since('gesaegt') > 0,
    },
    {
      id: 'reste', goal: 'Stücke und Reste', place: 'werkstatt', mood: 'freut', teaches: ['saegen', 'lager'],
      voll: 'Das Stück und ein Rest ab 20 mm liegen wieder im Lager. Im ERP buchst du sie wie eine Stange an die Maschine, an der Maschine spannst du dann ein gesägtes Stück.',
    },
  ],
};

// ------------------------------------------------------------------ Dickes Material

/** Material für den dicken Auftrag: Werkstoff und Stangen-Ø */
function thickStock(c: StepContext): { order: ReturnType<typeof thickOrder>; materialId: string; diameter: number; length: number } | null {
  const order = thickOrder(c);
  const part = order ? findPart(order.partId) : undefined;
  if (order && part) {
    const diameter = (order ? c.game.supplyFor(order)?.diameter : undefined) ?? c.game.materials.items.filter((i) => i.materialId === part.material && i.diameter > c.game.session.machine.spindleBore && i.diameter >= partMaxDiameter(part)).sort((a, b) => a.diameter - b.diameter)[0]?.diameter ?? usualDiameter(part);
    return { order, materialId: part.material, diameter, length: Math.ceil(partLength(part) + 1 + 3 + JAW_DEPTH + 2) };
  }
  const header = c.game.session.job?.program.header;
  if (!header || c.game.session.fitsSpindle) return null;
  return { order: null, materialId: c.game.library.materialId, diameter: header.XA, length: Math.ceil(header.ZA - header.ZI) };
}

/** Kurzes Stück: passt in die Maschine (keine ganze Stange) */
const short = (length: number, c: StepContext) => length <= c.game.session.machine.maxLength;

export const LESSON_THICK: Lesson = {
  id: 'dick',
  title: 'Dickes Material',
  summary: 'Spindeldurchlass, kurz spannen, Stück absägen und an die Maschine buchen',
  need: {
    when: (game) => thickOrder({ game }) !== null || (game.session.job !== null && !game.session.fitsSpindle),
    offer: 'Das Teil ist dicker, als die Stange durch die Spindel passt. Ich zeig dir, wie du so etwas trotzdem drehst.',
  },
  learned: [
    'Was dicker ist als der Spindeldurchlass Ø 45, wird als abgesägtes Stück gespannt.',
    'Es steckt nur so tief im Futter, wie die Backen breit sind (12 mm): ZI höchstens ZB − 12.',
    'Das Stück ist so lang wie das Rohteil im Programmkopf, von ZA bis ZI; im ERP buchst du die gesägten Stücke an die Maschine.',
  ],
  steps: [
    {
      id: 'warum', goal: 'Warum die Stange nicht passt', mood: 'zeigt', teaches: ['dickes-material'],
      voll: (c) => {
        const stock = thickStock(c);
        return `${stock ? `Dafür brauchst du Ø ${stock.diameter}. ` : ''}Lange Stangen schiebst du hinten durch die hohle Spindel, die ist bei der Bauer aber nur Ø 45 weit. Dickeres Material sägst du darum ab und spannst das Stück vorne ins Futter.`;
      },
    },
    {
      id: 'backen', goal: 'Nur so tief, wie die Backen breit sind', mood: 'zeigt', teaches: ['dickes-material', 'programmkopf'],
      voll: `Das Stück steckt nur ${JAW_DEPTH} mm tief in den Backen, dahinter ist kein Halt. Im Programmkopf liegt ZI darum höchstens ${JAW_DEPTH} mm hinter ZB, sonst warnt die Prüfung. Das Stück ist so lang wie von ZA bis ZI.`,
    },
    {
      id: 'zurueck', goal: 'Leg die lange Stange im ERP zurück ins Lager', place: 'pc', teaches: ['reservieren'], quiet: true,
      voll: 'An der Maschine liegt schon eine lange Stange, die passt nicht durch die Spindel. Im ERP beim Auftrag: „Zurück ins Lager“.',
      marks: (c) => (c.ui.pc?.site === 'erp' ? ['text:Zurück ins Lager||text:Anzeigen'] : ['sel:.pc-tab[data-site="erp"]']),
      done: (c) => {
        const order = thickStock(c)?.order;
        const supply = order ? c.game.supplyFor(order) : null;
        return !supply || supply.pieces.every((p) => short(p.length, c));
      },
    },
    {
      id: 'saegen', goal: 'Säg die Stücke an der Bandsäge ab', place: 'werkstatt', object: 'saege', windows: ['saege', 'materiallager'], teaches: ['saegen', 'dickes-material'],
      voll: (c) => {
        const stock = thickStock(c);
        return `Geh an die Bandsäge und wähl ${stock ? `die Stange Ø ${stock.diameter}` : 'die dicke Stange'}. Säg ${stock?.order ? `${stock.order.quantity} Stück` : 'ein Stück'} mit ${stock?.length ?? 30} mm ab: Teil, Planaufmaß, Abstich und ${JAW_DEPTH} mm in den Backen.`;
      },
      values: (c) => {
        const stock = thickStock(c);
        return stock ? [['Ø', String(stock.diameter)], ['Länge', `${stock.length} mm`], ['Stück', String(stock.order?.quantity ?? 1)]] : [];
      },
      advice: (c) => {
        const stock = thickStock(c);
        if (!stock || c.game.materials.items.some((i) => i.materialId === stock.materialId && i.diameter === stock.diameter)) return null;
        return `Im Lager liegt kein Ø ${stock.diameter}. Bestell erst Material: im ERP beim Auftrag „Bedarf bestellen“.`;
      },
      marks: (c) => (c.ui.window === 'saege' || c.ui.window === 'materiallager' ? ['text:Sägen'] : ['object:saege']),
      done: (c) => {
        const stock = thickStock(c);
        if (stock?.order && c.game.supplyFor(stock.order)?.pieces.some((p) => short(p.length, c))) return true;
        return c.since('gesaegt') > 0 && (!stock || c.game.materials.items.some((i) => i.materialId === stock.materialId && i.diameter === stock.diameter && short(i.length, c)));
      },
    },
    {
      id: 'reservieren', goal: 'Buch die gesägten Stücke an die Maschine', place: 'pc', teaches: ['reservieren'],
      voll: 'Am PC im ERP beim Auftrag stehen jetzt auch die kurzen Stücke, mit Spannart „Futter“. Klick dahinter auf „An Maschine buchen“.',
      marks: (c) => (c.ui.pc?.site === 'erp' ? ['text:An Maschine buchen||text:Anzeigen'] : ['sel:.pc-tab[data-site="erp"]']),
      done: (c) => {
        const stock = thickStock(c);
        return !stock?.order || (c.game.supplyFor(stock.order)?.pieces.some((p) => short(p.length, c)) ?? false);
      },
    },
    {
      id: 'spannen', goal: 'An der Maschine: gesägtes Stück spannen', mood: 'freut', teaches: ['spannen', 'dickes-material'],
      voll: 'Beim Spannen wählst du „gesägtes Stück“, es liegt dann am Anschlag in den Backen. „Auto“ für den Nullpunkt geht nur von der Stange: Hier kratzt du die Planfläche an.',
    },
  ],
};

// ------------------------------------------------------------------ Merkmale: Gewinde, Gewindebohren, Innenkontur, Einstich

export const LESSON_TAP: Lesson = {
  id: 'gewindebohren',
  title: 'Gewindebohren',
  summary: 'Kernloch, Gewindebohrer, Gewinde mittig',
  need: {
    when: (game) => orderWithFeature(game, 'gewindebohren'),
    offer: 'Ein Teil mit kleinem Innengewinde ist angefragt. Das schneidest du mit einem Gewindebohrer, ich erklär dir wie.',
  },
  learned: [
    'Innengewinde bis M12 schneidet ein Gewindebohrer mit „Bohren → Gewinde mittig“.',
    'Vorher kommt das Kernloch mit etwa Nenn-Ø minus Steigung, bei M8 also Ø 6,8.',
    'Im Sackloch bohrst du tiefer als das Gewinde, denn der Anschnitt reicht weiter.',
  ],
  steps: [
    {
      id: 'kernloch', goal: 'Erst das Kernloch', mood: 'zeigt', teaches: ['gewindebohren', 'bohren'],
      voll: 'Vor dem Gewindebohrer kommt das Kernloch mit etwa Nenn-Ø minus Steigung, bei M8 also Ø 6,8. Im Sackloch bohrst du tiefer als das Gewinde, denn der Anschnitt reicht 2,5 Gänge weiter.',
    },
    {
      id: 'gewinde-mittig', goal: 'Dann „Gewinde mittig“', mood: 'zeigt', teaches: ['gewindebohren'],
      voll: 'Den Gewindebohrer setzt du mit „Bohren → Gewinde mittig“ ein. Die Spindel fährt synchron hinein und mit umgekehrter Drehrichtung wieder heraus.',
    },
  ],
};

export const LESSON_INNER_CONTOUR: Lesson = {
  id: 'innenkontur',
  title: 'Konturen innen',
  summary: 'Kontur mit Lage innen, Abspanen mit der Bohrstange',
  need: {
    when: (game) => orderWithFeature(game, 'innenkontur'),
    offer: 'Jetzt will ein Kunde eine Kontur in der Bohrung. Das kennst du fast schon, nur gespiegelt.',
  },
  learned: [
    'Konturen gehen auch innen: „Neue Kontur“ mit Lage „innen“, darunter „Abspanen“ mit der Bohrstange.',
    'Innen ist XA die vorhandene Bohrung; geschruppt wird von dort nach außen.',
    'Die Bohrstange braucht eine Mindestbohrung, sonst passt sie nicht hinein.',
  ],
  steps: [
    {
      id: 'innenkontur', goal: 'Konturen gibt es auch innen', mood: 'zeigt', teaches: ['innenkontur'],
      voll: 'Eine Kontur geht auch in einer Bohrung: „Neue Kontur“ mit Lage „innen“, darunter „Abspanen“ mit der Bohrstange. XA ist dann die vorhandene Bohrung, von der aus nach außen geschruppt wird.',
    },
    {
      id: 'vorbohren', goal: 'Erst Platz für die Bohrstange', mood: 'zeigt', teaches: ['innenkontur', 'bohren'],
      voll: 'Die Bohrstange passt erst ab einer Mindestbohrung. Bohr also vorher groß genug vor, dann wird ein Innenkegel mit Kontur und Abspanen fertig.',
    },
  ],
};

export const LESSON_CONTOUR_GROOVE: Lesson = {
  id: 'konturnut',
  title: 'Stechen an der Kontur',
  summary: 'Nut mit schrägen Flanken: Kontur, darunter Stechen schruppen und schlichten',
  need: {
    when: (game) => orderWithFeature(game, 'konturnut'),
    offer: 'Die neue Nut hat schräge Flanken, das schafft der Einstich nicht. Dafür sticht man an einer Kontur entlang, ich zeig es dir.',
  },
  learned: [
    'Eine Nut mit schrägen Flanken oder Radien ist eine Kontur: „Neue Kontur“ entlang der Nut.',
    'Darunter „Stechen“ aus „Kontur drehen“: Schruppen sticht nebeneinander ein und lässt Aufmaß, Schlichten fährt die Flanken nach.',
    'Der Stechmeißel darf nicht breiter sein als die Nut an ihrem Grund.',
  ],
  steps: [
    {
      id: 'ziel', goal: 'Eine Nut mit schrägen Flanken', place: 'steuerung', mood: 'zeigt', teaches: ['konturstechen'],
      voll: 'Der Einstich kann nur gerade Wände. Für schräge Flanken beschreibst du die Nut als Kontur, und der Stechmeißel sticht daran entlang. Wir üben das in einem freien Programm.',
      normal: 'Schräge Flanken: Kontur der Nut, darunter Stechen.',
    },
    loadToolsStep(taskTools(CONTOUR_GROOVE)),
    {
      id: 'pm', goal: 'Öffne den Programm-Manager', place: 'steuerung', teaches: ['programm-manager'],
      voll: 'Drück PM unten rechts.',
      marks: ['mode:PM'],
      done: (c) => c.ui.control?.mode === 'manager' || freeProgram(c),
    },
    {
      id: 'neu', goal: 'Leg ein freies Programm „KNUT“ an', place: 'manager', teaches: ['neues-programm'],
      voll: 'Drück „Neu“ und gib als Namen KNUT ein. Die Zeichnung bleibt leer; zum Schluss „Übernehmen“.',
      normal: '„Neu“, Name KNUT, keine Zeichnung, „Übernehmen“.',
      values: () => [['Name', 'KNUT'], ['Zeichnung', 'keine']],
      advice: (c) => (c.ui.control?.manager?.form && c.ui.control.manager.partId ? 'Für ein freies Programm bleibt die Zeichnung leer.' : null),
      marks: (c) => {
        const m = c.ui.control?.manager;
        if (c.ui.control?.mode !== 'manager') return ['mode:PM'];
        if (!m?.form) return ['soft:Neu'];
        return m.directory ? ['soft:Abbrechen'] : ['sel:.dt-manager-form input', 'soft:Übernehmen'];
      },
      start: (c) => {
        c.memo.set('programme', c.game.library.managerPrograms.length);
      },
      done: (c) => freeProgram(c) && c.game.library.managerPrograms.length > (c.memo.get('programme') ?? 0) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    cycleStep(CONTOUR_GROOVE, 0, {
      goal: 'Beschreib die Nut als Kontur',
      voll: '„Kontur drehen“, dann „Neue Kontur“. Sie beginnt oben rechts an der Nut bei X0 25, Z0 −8; dann drei Geraden: hinab auf Ø 19 bei Z −11, Grund bis Z −15, hinauf auf Ø 25 bei Z −18.',
      normal: 'Neue Kontur: Start Ø 25 bei Z −8, Flanke auf Ø 19, Grund bis Z −15, Flanke hoch auf Ø 25 bei Z −18.',
      teaches: ['kontur', 'konturstechen'],
    }),
    cycleStep(CONTOUR_GROOVE, 1, {
      goal: 'Stech die Nut vor',
      voll: 'Direkt darunter „Stechen“ aus demselben Menü, Bearbeitung „Schruppen“. Der Meißel sticht nebeneinander bis kurz vor die Kontur und lässt das Aufmaß stehen.',
      normal: 'Darunter „Stechen“, Schruppen mit Aufmaß.',
      tip: 'D ist die Tiefe je Stich; 0 heißt in einem Zug bis zum Grund.',
      teaches: ['konturstechen', 'aufmass'],
    }),
    cycleStep(CONTOUR_GROOVE, 2, {
      goal: 'Schlicht die Flanken',
      voll: 'Noch einmal „Stechen“, jetzt „Schlichten“. Der Meißel fährt von beiden Seiten an den Flanken hinab zum Grund.',
      normal: 'Noch ein „Stechen“: Schlichten.',
      teaches: ['konturstechen', 'schruppen-schlichten'],
    }),
    {
      id: 'simulation', goal: 'Simuliere die Nut', place: 'programm', teaches: ['simulation', 'konturstechen'],
      voll: 'Drück „Simulation“. Erst die Stiche nebeneinander, dann die Flanken mit Aufmaß, zuletzt der Schlichtschnitt.',
      advice: (c, exact) => programAdvice(c, CONTOUR_GROOVE, exact),
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : c.ui.control?.mode === 'plan' ? ['soft:Simulation'] : ['mode:PRG']),
      done: (c) => c.since('sim-gut') > 0 && freeProgram(c) && programDone(activeProgram(c), CONTOUR_GROOVE),
    },
  ],
};

export const LESSON_GROOVE: Lesson = {
  id: 'einstich',
  title: 'Einstich',
  summary: 'freies Programm, Nut am Umfang mit dem Einstichzyklus',
  need: {
    when: (game) => openOrder(game, (part) => (part.grooveWidth ?? 0) > 0 && !(part.features ?? []).includes('konturnut')) !== null,
    offer: 'An dem neuen Teil ist eine Nut am Umfang. Dafür gibt es einen eigenen Zyklus, den üben wir kurz.',
  },
  learned: [
    'Ein freies Programm hat keine Zeichnung: gut zum Ausprobieren.',
    'Eine Nut am Umfang ist ein Einstich: „Drehen → Einstich“. X1 ist der Außen-Ø, X2 der Grund, Z0 die rechte Kante.',
    'Die Breite B ist nie kleiner als die Schneide; ist sie größer, sticht der Zyklus mehrmals nebeneinander.',
  ],
  steps: [
    {
      id: 'ziel', goal: 'Eine Nut am Umfang', place: 'steuerung', mood: 'zeigt', teaches: ['einstechen'],
      voll: 'Eine Nut am Umfang heißt Einstich. Wir üben sie in einem freien Programm, das ist ein Programm ohne Zeichnung.',
    },
    loadToolsStep(taskTools(GROOVE)),
    {
      id: 'pm', goal: 'Öffne den Programm-Manager', place: 'steuerung', teaches: ['programm-manager'],
      voll: 'Drück PM unten rechts.',
      marks: ['mode:PM'],
      done: (c) => c.ui.control?.mode === 'manager' || freeProgram(c),
    },
    {
      id: 'neu', goal: 'Leg ein freies Programm „NUT“ an', place: 'manager', teaches: ['neues-programm'],
      voll: 'Drück „Neu“ und gib als Namen NUT ein. Die Zeichnung bleibt leer, dann ist es ein freies Programm; zum Schluss „Übernehmen“.',
      normal: '„Neu“, Name NUT, keine Zeichnung, „Übernehmen“.',
      values: () => [['Name', 'NUT'], ['Zeichnung', 'keine']],
      advice: (c) => (c.ui.control?.manager?.form && c.ui.control.manager.partId ? 'Für ein freies Programm bleibt die Zeichnung leer.' : null),
      marks: (c) => {
        const m = c.ui.control?.manager;
        if (c.ui.control?.mode !== 'manager') return ['mode:PM'];
        if (!m?.form) return ['soft:Neu'];
        return m.directory ? ['soft:Abbrechen'] : ['sel:.dt-manager-form input', 'soft:Übernehmen'];
      },
      start: (c) => {
        c.memo.set('programme', c.game.library.managerPrograms.length);
      },
      done: (c) => freeProgram(c) && c.game.library.managerPrograms.length > (c.memo.get('programme') ?? 0) && (c.ui.control?.mode === 'plan' || c.ui.control?.mode === 'mask'),
    },
    cycleStep(GROOVE, 0, {
      goal: 'Leg den Einstich an',
      voll: '„Drehen“, dann „Einstich“. X1 ist der Außen-Ø, X2 der Grund der Nut und Z0 ihre rechte Kante. B ist die Breite, sie ist nie kleiner als die Schneide.',
      normal: '„Drehen → Einstich“: Nut von Ø 25 auf Ø 20, rechte Kante bei Z −10, 4 mm breit.',
      tip: 'Rechte Kante Z0 −10, nach links kommt die Breite B dazu: Die Nut reicht bis Z −14.',
      teaches: ['einstechen'],
    }),
    {
      id: 'simulation', goal: 'Simuliere die Nut', place: 'programm', teaches: ['simulation', 'einstechen'],
      voll: 'Drück „Simulation“. Die Schneide ist 3 mm breit, die Nut 4 mm: Sie sticht zweimal nebeneinander ein.',
      advice: (c, exact) => programAdvice(c, GROOVE, exact),
      marks: (c) => (c.ui.control?.mode === 'sim' ? [] : c.ui.control?.mode === 'plan' ? ['soft:Simulation'] : ['mode:PRG']),
      done: (c) => c.since('sim-gut') > 0 && freeProgram(c) && programDone(activeProgram(c), GROOVE),
    },
    {
      id: 'breiter', goal: 'Welches Stechwerkzeug passt?', place: 'programm', mood: 'freut', teaches: ['einstechen'],
      voll: 'Das Stechwerkzeug darf nie breiter sein als die schmalste Nut. Bei einer schmaleren Nut als 3 mm kaufst du darum ein schmaleres bei Schneidwerk Kuhn.',
    },
  ],
};

// ------------------------------------------------------------------ Pflege und Störung

const lowUpkeep = (game: StepContext['game']) => {
  const u = game.session.upkeep;
  return u.broken || u.coolant < COOLANT_LOW || u.condition < CONDITION_LOW;
};

export const LESSON_CARE: Lesson = {
  id: 'pflege',
  title: 'Maschine pflegen',
  summary: 'Kühlschmierstoff, Wartung, Störung',
  need: {
    when: (game) => lowUpkeep(game),
    offer: 'Deine Maschine braucht Pflege: Schau mal auf die Balken über ihr. Ich zeig dir, was zu tun ist.',
  },
  learned: [
    'Ohne Kühlschmierstoff werden Flächen rau und Platten schneller stumpf.',
    'Wartung hält die Maschine zuverlässig; bezahlt wird nur, was fehlt.',
    'Bei einer Störung leuchtet Rot, behoben wird sie an der Werkbank.',
  ],
  steps: [
    {
      id: 'kss', goal: 'Füll an der Werkbank den Kühlschmierstoff auf', place: 'werkstatt', object: 'werkbank', teaches: ['kss', 'wartung'],
      voll: 'Geh zur Werkbank oben rechts. Ohne Kühlschmierstoff werden Flächen rau und Platten stumpf, ohne Wartung fällt die Maschine aus. Füll den KSS auf; bezahlt wird nur, was fehlt.',
      normal: 'An der Werkbank: KSS auffüllen. Wartung hält die Maschine zuverlässig, bezahlt wird nur, was fehlt.',
      marks: (c) => (c.ui.window === 'werkbank' ? ['text:Auffüllen'] : ['object:werkbank']),
      done: (c) => c.since('kss') > 0 || (c.ui.window === 'werkbank' && c.game.session.upkeep.coolant > 0.99),
    },
    {
      id: 'stoerung', goal: 'Was bei einer Störung zu tun ist', place: 'werkstatt', mood: 'ernst', teaches: ['stoerung', 'wartung', 'signalleuchte'],
      voll: 'Ist der Zustand schlecht, bleibt die Maschine irgendwann stehen, und die Leuchte wird rot. Die Störung behebst du hier an der Werkbank, danach läuft das Programm weiter. Vorher warten ist billiger.',
    },
  ],
};

// ------------------------------------------------------------------ Crash

export const LESSON_CRASH: Lesson = {
  id: 'crash',
  title: 'Nach einem Crash',
  summary: 'Ursache, Zeitreise oder Reparatur, vorbeugen',
  need: {
    when: (game) => game.session.crash !== null,
    offer: 'Rums! Kein Drama, das ist jedem schon passiert. Ich erklär dir, was jetzt zu tun ist.',
  },
  learned: [
    'Nach einem Crash nennt dir die Steuerung die Ursache.',
    'Im Lernmodus macht eine Zeitreise den Crash ungeschehen, sonst kostet die Reparatur Zeit und Geld.',
    'Neue Programme fährst du mit Einzelsatz und 30 % Vorschub ein.',
  ],
  steps: [
    {
      id: 'ursache', goal: 'Lies die Ursache und schließ den Crash ab', place: 'maschine', mood: 'ernst', teaches: ['crash'],
      voll: (c) => (c.game.session.canTimeTravel
        ? 'Im Fenster an der Maschine steht, was passiert ist. Mit „Zeitreise“ machst du den Crash ungeschehen.'
        : 'Im Fenster an der Maschine steht, was passiert ist. „Reparieren“ kostet Zeit und Geld, danach geht es weiter.'),
      marks: (c) => [c.game.session.canTimeTravel ? 'text:Zeitreise' : 'text:Reparieren'],
      done: (c) => c.game.session.crash === null,
    },
    {
      id: 'vorbeugen', goal: 'So passiert es seltener', mood: 'zeigt', teaches: ['crash', 'einzelsatz'],
      voll: 'Simulier jedes Programm, bevor es auf die Maschine kommt. Neue Programme fährst du mit Einzelsatz und 30 % Vorschub ein, dann reicht meist ein NC-Stopp.',
    },
  ],
};
