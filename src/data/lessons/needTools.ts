import { findTool, magazineTools } from '../../cnc/toolTable';
import { effectiveDiameterOffset } from '../../cnc/wear';
import { formatDecimal } from '../../core/decimal';
import { missingTools } from '../../core/orders';
import { plateType } from '../../core/toolStore';
import type { Lesson, StepContext } from '../../core/tutorial';
import { findPart } from '../parts';
import { insertCorners } from '../tools';
import { measured, offsetTool, probeMove } from './helpers';
import { driftingTool, driftMeasured, MEASURABLE_DRIFT, orderMissingTool, rememberedTool, wornTool } from './needHelpers';

/** Lektionen bei Bedarf rund ums Werkzeug: kaufen und einsetzen, Platte wechseln, Verschleiß korrigieren */

// ------------------------------------------------------------------ gemeinsame Schritte

/** Vermessen an der Maschine, wie in Lektion 3 */
function measureMarks(c: StepContext, id: string): readonly string[] {
  const s = c.game.session;
  if (s.toolId !== id) return ['panel:Rev. ▸'];
  return s.probeOut ? [probeMove(c)?.key ?? 'soft:Fertig'] : ['soft:Werkzeug vermessen'];
}

/** Softkey-Weg unter OFS zu einem Reiter und einem Werkzeug */
function offsetMarks(c: StepContext, tab: 'liste' | 'verschleiss', id: string, then: readonly string[]): readonly string[] {
  const o = c.ui.control?.offset;
  if (!o) return ['mode:OFS'];
  if (o.tab !== tab) return [tab === 'liste' ? 'soft:Werkzeugliste' : 'soft:Werkzeugverschleiß'];
  return offsetTool(c) === id ? then : [`text:${id}`];
}

const shopMarks = (c: StepContext, there: readonly string[]): readonly string[] => (c.ui.pc?.site === 'werkzeug' ? there : ['text:Schneidwerk Kuhn']);

// ------------------------------------------------------------------ Neues Werkzeug kaufen und einsetzen

/** Anfrage, für die etwas fehlt, und was ihr fehlt */
function missing(c: StepContext): { number: string; text: string } | null {
  const order = orderMissingTool(c.game);
  const part = order ? findPart(order.partId) : undefined;
  const text = part ? missingTools(part, c.game.session.toolTable)[0] : undefined;
  return order && text ? { number: order.number, text } : null;
}

/** Das gekaufte Werkzeug: liegt im Werkzeugwagen, bis es geladen ist */
const boughtTool = (c: StepContext) => rememberedTool(c, 'gekauft', () => magazineTools(c.game.session.toolTable).at(-1) ?? null, '');

export const LESSON_TOOL_BUY: Lesson = {
  id: 'werkzeug-kaufen',
  title: 'Neues Werkzeug kaufen',
  summary: 'Schneidwerk Kuhn, Werkzeugwagen, in den Revolver laden, vermessen',
  need: {
    when: (game) => orderMissingTool(game) !== null,
    offer: 'Für eine neue Anfrage fehlt dir ein Werkzeug. Ich zeig dir, wo du es kaufst und wie es in die Maschine kommt.',
  },
  learned: [
    'Was einer Anfrage fehlt, steht unter „Machbarkeit“. Werkzeuge kaufst du am PC bei Schneidwerk Kuhn.',
    'Gekauftes liegt erst im Werkzeugwagen; unter OFS → Werkzeugliste lädst du es in einen freien Platz.',
    'Jedes neue Werkzeug wird vermessen, bevor es schneidet.',
  ],
  steps: [
    {
      id: 'fehlt', goal: 'Was fehlt dir?', place: 'pc', mood: 'zeigt', teaches: ['machbarkeit'],
      voll: (c) => {
        const m = missing(c);
        return m ? `Bei ${m.number} steht unter „Machbarkeit“: ${m.text} Ohne das passende Werkzeug wird das nichts.` : 'Unter „Machbarkeit“ steht bei jeder Anfrage, ob dir ein Werkzeug fehlt. Dann kaufst du es, bevor du zusagst.';
      },
    },
    {
      id: 'haendler', goal: 'Öffne am PC den Werkzeughändler', place: 'pc', teaches: ['werkzeughaendler'],
      voll: 'Werkzeuge gibt es bei Schneidwerk Kuhn. Klick am PC oben auf den Reiter.',
      marks: ['text:Schneidwerk Kuhn'],
      done: (c) => c.ui.pc?.site === 'werkzeug' || c.since('werkzeug-gekauft') > 0,
    },
    {
      id: 'kaufen', goal: 'Kauf das fehlende Werkzeug', place: 'pc', teaches: ['werkzeughaendler', 'geld'],
      voll: 'Oben wählst du die Gruppe, zum Beispiel „Bohren“ oder „Gewinde“. In der Spalte „Verwendung“ steht, wofür ein Artikel taugt; dann „Bestellen“.',
      normal: 'Such in der passenden Gruppe das Werkzeug und drück „Bestellen“.',
      advice: (c) => {
        const m = missing(c);
        return m && c.since('werkzeug-gekauft') > 0 ? `Für ${m.number} fehlt noch etwas: ${m.text}` : null;
      },
      marks: (c) => shopMarks(c, []),
      done: (c) => c.since('werkzeug-gekauft') > 0 && missing(c) === null,
    },
    {
      id: 'wagen', goal: 'Schau in den Werkzeugwagen', place: 'werkstatt', object: 'werkzeugwagen', teaches: ['werkzeugwagen'],
      voll: 'Was du kaufst, liegt erst im roten Werkzeugwagen rechts an der Wand. Dort siehst du jedes Werkzeug mit Lagerort, Verschleiß und Ersatzplatten.',
      marks: ['object:werkzeugwagen'],
      done: (c) => c.ui.window === 'werkzeugwagen' || c.since('wagen-offen') > 0,
    },
    {
      id: 'laden', goal: 'Lade das Werkzeug unter OFS in den Revolver', place: 'offset', teaches: ['ofs'],
      voll: (c) => `An der Maschine: OFS, Reiter „Werkzeugliste“. Wähl unten ${boughtTool(c)?.id ?? 'das neue Werkzeug'} aus dem Werkzeugwagen und drück „Laden“. Dann einen freien Platz anklicken und „Hier laden“.`,
      normal: 'OFS → Werkzeugliste: das neue Werkzeug wählen, „Laden“, freien Platz, „Hier laden“.',
      marks: (c) => offsetMarks(c, 'liste', boughtTool(c)?.id ?? '', ['soft:Laden', 'soft:Hier laden']),
      start: (c) => {
        boughtTool(c);
      },
      done: (c) => {
        const tool = boughtTool(c);
        return !tool || c.game.session.toolTable.slots.includes(tool.id);
      },
    },
    {
      id: 'vermessen', goal: 'Vermiss das neue Werkzeug', place: 'jog', teaches: ['werkzeug-vermessen'],
      voll: (c) => `Jedes Werkzeug sitzt ein wenig anders im Halter. JOG, mit „Rev.“ zu ${boughtTool(c)?.id ?? 'dem neuen Werkzeug'}, „Werkzeug vermessen“, dann X und Z am Messtaster antasten.`,
      normal: 'JOG, neues Werkzeug in Arbeitsstellung, „Werkzeug vermessen“.',
      advice: (c) => (c.game.session.toolId === boughtTool(c)?.id ? (probeMove(c)?.text ?? null) : null),
      marks: (c) => measureMarks(c, boughtTool(c)?.id ?? ''),
      done: (c) => {
        const tool = boughtTool(c);
        return !tool || measured(c, tool.id);
      },
    },
  ],
};

// ------------------------------------------------------------------ Platte wechseln und nachkaufen

const worn = (c: StepContext) => rememberedTool(c, 'stumpf', () => wornTool(c.game), 'SCHLICHTER_35');

/** Hat die Platte noch eine frische Ecke? */
function cornerLeft(c: StepContext): boolean {
  const tool = worn(c);
  return tool !== null && !tool.broken && (tool.cornerNo ?? 0) + 1 < insertCorners(tool);
}

export const LESSON_INSERT: Lesson = {
  id: 'platte',
  title: 'Platte wechseln',
  summary: 'Verschleiß ablesen, Ecke drehen, neue Platte, neu vermessen, Platten nachkaufen',
  need: {
    when: (game) => wornTool(game) !== null,
    offer: 'Eine deiner Schneiden ist stumpf. Ich zeig dir, wie du die Ecke drehst oder eine neue Platte einsetzt und wo du Nachschub bekommst.',
  },
  learned: [
    'Ab 80 % Verschleiß warnt die Steuerung. Erst die Ecke drehen, sind alle verbraucht, kommt eine neue Platte.',
    'Nach jedem Wechsel wird das Werkzeug neu vermessen.',
    'Ersatzplatten kaufst du bei Schneidwerk Kuhn, bevor der Vorrat leer ist.',
  ],
  steps: [
    {
      id: 'ofs', goal: 'Sieh dir unter OFS den Verschleiß an', place: 'offset', teaches: ['ofs'],
      voll: (c) => {
        const tool = worn(c);
        const state = tool?.broken ? 'gebrochen' : `zu ${Math.round((tool?.wear ?? 0) * 100)} % verschlissen`;
        return `${tool?.id ?? 'Ein Werkzeug'} ist ${state}. Eine stumpfe Schneide macht raue Flächen und bricht irgendwann. Öffne OFS, Reiter „Werkzeugverschleiß“.`;
      },
      marks: (c) => (c.ui.control?.offset ? ['soft:Werkzeugverschleiß'] : ['mode:OFS']),
      done: (c) => c.ui.control?.offset?.tab === 'verschleiss',
    },
    {
      id: 'tauschen', goal: 'Dreh die Ecke oder setz eine neue Platte ein', place: 'offset', teaches: ['ecke-drehen', 'platte-wechseln'],
      voll: (c) => (cornerLeft(c)
        ? `Eine Wendeplatte hat mehrere Ecken. Wähl ${worn(c)?.id ?? ''} und drück „Ecke drehen“: Die nächste Ecke kommt nach vorn, ganz ohne neue Platte.`
        : `Hier hilft nur eine neue Platte. Wähl ${worn(c)?.id ?? ''} und drück „Neue Platte“; sie kommt aus deinem Vorrat.`),
      advice: (c) => {
        const tool = worn(c);
        const type = tool ? plateType(tool) : null;
        return !cornerLeft(c) && type && c.game.plateCount(type.key) < 1 ? 'Es liegt keine Platte mehr im Lager. Kauf erst am Büro-PC bei Schneidwerk Kuhn welche.' : null;
      },
      marks: (c) => offsetMarks(c, 'verschleiss', worn(c)?.id ?? '', [cornerLeft(c) ? 'soft:Ecke drehen' : 'soft:Neue Platte']),
      done: (c) => {
        const tool = worn(c);
        return !tool || (!tool.broken && tool.wear < 0.5);
      },
    },
    {
      id: 'vermessen', goal: 'Vermiss das Werkzeug neu', place: 'jog', teaches: ['werkzeug-vermessen', 'platte-wechseln'],
      voll: (c) => `Jede Ecke sitzt ein paar Hundertstel anders, darum wird neu vermessen. JOG, mit „Rev.“ zu ${worn(c)?.id ?? 'dem Werkzeug'}, „Werkzeug vermessen“, dann X und Z antasten.`,
      normal: 'JOG, Werkzeug in Arbeitsstellung, „Werkzeug vermessen“.',
      advice: (c) => (c.game.session.toolId === worn(c)?.id ? (probeMove(c)?.text ?? null) : null),
      marks: (c) => measureMarks(c, worn(c)?.id ?? ''),
      done: (c) => {
        const tool = worn(c);
        return !tool || measured(c, tool.id);
      },
    },
    {
      id: 'vorrat', goal: 'Sieh im Werkzeugwagen nach den Ersatzplatten', place: 'werkstatt', object: 'werkzeugwagen', teaches: ['werkzeugwagen'],
      voll: 'Im Werkzeugwagen steht ganz rechts, wie viele Ersatzplatten du noch hast. Ist keine mehr da, steht die Maschine beim nächsten Bruch still.',
      marks: ['object:werkzeugwagen'],
      done: (c) => c.ui.window === 'werkzeugwagen' || c.since('wagen-offen') > 0,
    },
    {
      id: 'nachkaufen', goal: 'Kauf bei Schneidwerk Kuhn Ersatzplatten nach', place: 'pc', teaches: ['werkzeughaendler', 'geld'],
      voll: (c) => {
        const type = worn(c) ? plateType(worn(c)!) : null;
        const group = type?.key.startsWith('stech') ? 'Stechen' : 'Drehen außen';
        return `Am PC bei Schneidwerk Kuhn, Gruppe „${group}“: Unten stehen die Platten. Kauf ${type ? `die ${type.label}` : 'eine passende Platte'}, eine oder gleich fünf.`;
      },
      normal: 'Bei Schneidwerk Kuhn unten eine passende Platte kaufen.',
      marks: (c) => shopMarks(c, ['text:1 Stk.']),
      done: (c) => c.since('platte-gekauft') > 0,
    },
  ],
};

// ------------------------------------------------------------------ Verschleißkorrektur

const drifting = (c: StepContext) => rememberedTool(c, 'wandert', () => driftingTool(c.game), 'SCHLICHTER_35');

/** So weit ist der Ø gerade gewandert (mm, Durchmesser) */
const drift = (c: StepContext) => {
  const tool = drifting(c);
  return tool ? effectiveDiameterOffset(tool) : 0;
};

/** ΔX, mit dem der Ø wieder stimmt */
function wanted(c: StepContext): number {
  const tool = drifting(c);
  if (!tool) return 0;
  const start = c.memo.get('ziel');
  if (start !== undefined) return start;
  const value = Math.round((tool.wearX - effectiveDiameterOffset(tool)) * 100) / 100;
  c.memo.set('ziel', value);
  return value;
}

const signed = (v: number) => (v < 0 ? `−${formatDecimal(-v, 2)}` : formatDecimal(v, 2));

export const LESSON_WEAR: Lesson = {
  id: 'verschleiss',
  title: 'Verschleiß korrigieren',
  summary: 'Maß wandert, Verschleißkorrektur ΔX unter OFS',
  need: {
    when: (game) => driftMeasured(game),
    offer: 'Hast du es gemerkt? Der Durchmesser ist ein paar Hundertstel dicker geworden. Ich zeig dir, wie du das ausgleichst.',
  },
  learned: [
    'Eine Platte nutzt sich ab, und Außendurchmesser werden langsam dicker.',
    'Dagegen hilft die Verschleißkorrektur ΔX unter OFS, nicht ein geändertes Programm.',
    'Zu dick heißt minus, zu dünn heißt plus, immer als Durchmesser.',
  ],
  steps: [
    {
      id: 'abweichung', goal: 'Warum der Durchmesser wandert', mood: 'zeigt', teaches: ['verschleisskorrektur', 'messplatz'],
      voll: (c) => `Die Schneide von ${drifting(c)?.id ?? 'deinem Schlichter'} nutzt sich ab und weicht ein wenig zurück: Der Ø ist schon ${formatDecimal(Math.max(MEASURABLE_DRIFT, drift(c)), 2)} mm dicker. Noch ist das Teil gut, aber die Serie wandert langsam aus der Toleranz.`,
      marks: ['sel:.mc-protocol'],
    },
    {
      id: 'korrektur', goal: 'Trag unter OFS eine Verschleißkorrektur ΔX ein', place: 'offset', teaches: ['verschleisskorrektur', 'ofs'],
      voll: (c) => `OFS, Reiter „Werkzeugverschleiß“, ${drifting(c)?.id ?? 'den Schlichter'} wählen und „Ändern ΔX / ΔZ“. Zu dick heißt minus: ΔX ${signed(wanted(c))}.`,
      normal: 'OFS → Werkzeugverschleiß: ΔX so ändern, dass der Ø wieder stimmt. Zu dick heißt minus.',
      values: (c) => [['Werkzeug', drifting(c)?.id ?? ''], ['ΔX Verschleiß', signed(wanted(c))], ['ΔZ Verschleiß', 'bleibt']],
      marks: (c) => {
        const o = c.ui.control?.offset;
        const id = drifting(c)?.id ?? '';
        if (o?.form && offsetTool(c) !== id) return ['soft:Abbrechen'];
        return offsetMarks(c, 'verschleiss', id, o?.form === 'verschleiss' ? ['offset:wearX', 'soft:Übernehmen'] : ['soft:Ändern ΔX / ΔZ']);
      },
      advice: (c) => {
        const tool = drifting(c);
        if (!tool) return null;
        const now = findTool(c.game.session.toolTable, tool.id)!;
        if (now.wearX > (c.memo.get('dx0') ?? 0) / 1000 + 0.005) return 'Der Ø wird so noch dicker: Zu dick heißt minus.';
        return effectiveDiameterOffset(now) < -0.03 ? 'Das ist zu viel, jetzt wird der Ø zu dünn. Ein paar Hundertstel reichen.' : null;
      },
      start: (c) => {
        wanted(c);
        c.memo.set('dx0', Math.round((drifting(c)?.wearX ?? 0) * 1000));
      },
      done: (c) => Math.abs(drift(c)) <= 0.015,
    },
    {
      id: 'ende', goal: 'Ab jetzt bleibt die Serie auf Maß', place: 'steuerung', mood: 'freut', teaches: ['verschleisskorrektur'],
      voll: 'Die Steuerung rechnet die Korrektur ab jetzt immer mit ein. Miss in einer Serie ab und zu nach; der Messplatz schlägt dir im Protokoll den nächsten Wert vor.',
    },
  ],
};
