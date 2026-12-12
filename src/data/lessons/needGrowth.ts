import type { Game } from '../../core/game';
import type { Lesson, StepContext } from '../../core/tutorial';
import { EXPANSION_MAIL } from '../bank';
import { SERIES_ORDER } from '../chapters';
import { PICKUP } from '../scrap';

/**
 * Lektionen bei Bedarf für M8: Späne und Schrott, Wachsen (Bank, Halle, Maschine, Automation),
 * Baumodus und die erste Serie mit Stangenlader und Teilefänger.
 */

// ------------------------------------------------------------------ Späne und Schrott

/** Füllt sich eine Spänewanne, oder lohnt sich der Schrott schon? */
const chipsPiling = (game: Game) => game.machines.some((m) => !m.data.chipConveyor && m.session.chipKg >= m.data.chipPan * 0.5) || game.scrap.value > PICKUP.fee * 2;

const containerMarks = (c: StepContext, button: string): readonly string[] => (c.ui.window === 'spaene' ? [`text:${button}`] : ['object:spaene']);

export const LESSON_CHIPS: Lesson = {
  id: 'spaene',
  title: 'Späne und Schrott',
  summary: 'Spänewanne leeren, Container, Schrotthändler',
  need: {
    when: (game) => chipsPiling(game),
    offer: 'Die Spänewanne füllt sich. Ich zeig dir, wohin mit den Spänen und wie daraus noch Geld wird.',
  },
  learned: [
    'Beim Drehen fallen Späne in die Wanne der Maschine; ist sie voll, startet kein Programm mehr.',
    'Am Spänecontainer leerst du die Wannen; eine Maschine mit Späneförderer macht das von selbst.',
    'Späne und Schrott kauft der Schrotthändler je Werkstoff; Messing bringt viel mehr als Stahl.',
  ],
  steps: [
    {
      id: 'wanne', goal: 'Späne sammeln sich in der Maschine', place: 'werkstatt', object: 'drehmaschine', mood: 'zeigt', teaches: ['spaene'],
      voll: 'Über der Maschine zeigt der Balken „Späne“, wie voll die Wanne ist. Ist sie voll, startet kein Programm mehr.',
    },
    {
      id: 'leeren', goal: 'Leer die Spänewannen am Spänecontainer', place: 'werkstatt', object: 'spaene', windows: ['spaene'], teaches: ['spaene'],
      voll: 'Geh zum grauen Spänecontainer und klick „Spänewannen leeren“. Das dauert ein paar Minuten je Maschine.',
      normal: 'Am Spänecontainer: „Spänewannen leeren“.',
      marks: (c) => containerMarks(c, 'Spänewannen leeren'),
      done: (c) => c.since('spaene-geleert') > 0 || c.game.machines.every((m) => m.session.chipKg < 0.0005),
    },
    {
      id: 'verkaufen', goal: 'Schrott an den Händler verkaufen', place: 'werkstatt', object: 'spaene', windows: ['spaene'], mood: 'freut', teaches: ['schrott'],
      voll: 'Ist genug beisammen, holt Recycling Brockmann alles ab und zahlt je Werkstoff. Ausschuss und kurze Reste landen in der Schrottkiste und bringen auch etwas.',
    },
  ],
};

// ------------------------------------------------------------------ Wachsen: Bank, Halle, Maschine, Automation

const pcSite = (c: StepContext, site: string, there: readonly string[]): readonly string[] => (c.ui.pc?.site === site ? there : c.ui.pc ? [`sel:.pc-tab[data-site="${site}"]`] : ['object:buero']);

/** Geld im Rahmen abrufen, bevor gekauft wird */
const needsMoney = (game: Game, price: number) => !game.economy.canAfford(price) && game.creditLeft > 0;

export const LESSON_GROWTH: Lesson = {
  id: 'wachsen',
  title: 'Zeit zum Wachsen',
  summary: 'Kredit, Halle, zweite Maschine, Stangenlader',
  need: {
    when: (game) => game.expansion.offered && game.property.id === 'garage',
    offer: 'Die Bank macht dir ein Angebot, und ein Kunde will gleich 250 Teile. In der Garage schaffst du das nie, jetzt ist die Zeit zum Wachsen. Komm an den PC, wir schauen es uns zusammen an.',
  },
  learned: [
    'Das Expansionsdarlehen zahlt die Halle; jeden Morgen gehen Kreditrate und Nebenkosten ab.',
    'Hallen und Maschinen unterscheiden sich in Platz, Strom, Kosten und Ausstattung.',
    'Für eine Serie braucht eine Maschine Stangenlader und Teilefänger; der Lader braucht die Schnittstelle.',
  ],
  steps: [
    {
      id: 'post', goal: 'Lies das Angebot der Gewerbebank', place: 'pc', mood: 'zeigt', teaches: ['kredit'],
      voll: 'Im Posteingang liegt die Mail der Lindentaler Gewerbebank: ein Darlehen zu 1,9 %, wenn du dazu eine Halle bei ihrer Tochter kaufst. Öffne sie.',
      normal: 'Öffne im Posteingang die Mail der Gewerbebank.',
      marks: (c) => (c.ui.pc?.site === 'post' ? ['text:Expansionsdarlehen'] : c.ui.pc ? ['text:Posteingang'] : ['object:buero']),
      done: (c) => c.game.orders.mails.some((m) => m.subject === EXPANSION_MAIL && m.read),
    },
    {
      id: 'anlass', goal: 'Der Großauftrag', place: 'pc', teaches: ['serie'],
      voll: `Und dazu die Anfrage von Hydraulik Kornelsen: ${SERIES_ORDER.quantity} Distanzhülsen. Von Hand wären das Wochen; mit Stangenlader und Teilefänger läuft so eine Serie allein. Die Anfrage gilt ein paar Tage, nimm sie an, sobald du bereit bist.`,
    },
    {
      id: 'bank', goal: 'Schau dir die Kredite der Bank an', place: 'pc', teaches: ['kredit', 'nebenkosten'],
      voll: 'Auf der Seite der Gewerbebank stehen die Kredite. Jede Rate geht jeden Arbeitstag um 6 Uhr ab, dazu die Nebenkosten der Halle. Rechne also: Was bringt ein Tag, was kostet er?',
      normal: 'Sieh dir die Seite der Gewerbebank an.',
      marks: (c) => pcSite(c, 'bank', []),
      done: (c) => c.ui.pc?.site === 'bank',
    },
    {
      id: 'halle', goal: 'Kauf eine der drei Hallen', place: 'pc', teaches: ['immobilie', 'kredit'],
      voll: 'Bei Lindental Gewerbeimmobilien stehen drei Hallen. Vergleich Größe, Strom und Nebenkosten, dann kauf eine: Das Darlehen zahlt den ganzen Preis.',
      normal: 'Kauf bei Lindental Gewerbeimmobilien eine Halle.',
      marks: (c) => pcSite(c, 'immobilien', ['text:Mit Expansionsdarlehen kaufen']),
      done: (c) => c.game.property.id !== 'garage',
    },
    {
      id: 'maschine', goal: 'Kauf eine zweite Maschine', place: 'pc', teaches: ['maschinenkauf', 'mehrere-maschinen'],
      voll: (c) => `In der Maschinenbörse vergleichst du drei Gebrauchte: Für die Serie brauchst du die Stangenlader-Schnittstelle, ein Späneförderer erlaubt Nachtschichten.${needsMoney(c.game, 30000) ? ' Fehlt Geld, rufst du es bei der Gewerbebank aus dem Rahmen ab.' : ''}`,
      normal: 'Kauf in der Maschinenbörse eine zweite Maschine.',
      marks: (c) => (needsMoney(c.game, 21500) && c.ui.pc?.site === 'bank' ? ['text:Im Rahmen abrufen'] : pcSite(c, 'maschinen', ['sel:button[data-machine]:not([disabled])'])),
      done: (c) => c.game.machines.length > 1,
    },
    {
      id: 'lader', goal: 'Kauf Stangenlader und Teilefänger', place: 'pc', teaches: ['automation-kauf'],
      voll: 'Unter „Automation“ wählst du einen Stangenlader für die neue Maschine und baust den Teilefänger dazu. Achte auf Stangenlänge und Magazin: Ein großes Magazin läuft länger allein.',
      normal: 'Unter „Automation“: Stangenlader und Teilefänger für die neue Maschine.',
      marks: (c) => {
        if (c.ui.pc?.site !== 'maschinen') return pcSite(c, 'maschinen', []);
        const slot = c.game.machines.find((m) => m.data.barFeederReady);
        if (slot && !slot.loaderId) return ['text:Automation', 'sel:button[data-loader]:not([disabled])'];
        return ['text:Automation', 'sel:button[data-catcher]:not([disabled])'];
      },
      done: (c) => c.game.hasSeries,
    },
    {
      id: 'fertig', goal: 'Bereit für die Serie', place: 'pc', mood: 'freut', teaches: ['mehrere-maschinen'],
      voll: 'Geschafft! Nimm jetzt die Anfrage von Kornelsen an und buch sie im ERP auf die neue Maschine. Wie die Serie läuft, zeig ich dir, sobald sie dort liegt.',
    },
  ],
};

// ------------------------------------------------------------------ Baumodus

export const LESSON_BUILD: Lesson = {
  id: 'baumodus',
  title: 'Baumodus',
  summary: 'Halle einrichten, Regeln fürs Aufstellen',
  need: {
    when: (game) => game.property.id !== 'garage' || game.unplaced.length > 0,
    offer: 'Die neue Halle ist eingerichtet wie die alte Garage. Ich zeig dir, wie du umstellst.',
  },
  learned: [
    '„Bauen“ oben schaltet den Baumodus ein; solange steht die Uhr.',
    'Ding anklicken, dann eine freie Stelle: Grün geht, Rot nicht.',
    'Vor jeder Maschine bleibt ein Bedienplatz frei, Gänge und Eingang bleiben offen.',
  ],
  steps: [
    {
      id: 'an', goal: 'Schalte den Baumodus ein', place: 'werkstatt', teaches: ['baumodus'],
      voll: 'Oben in der Leiste schaltet „Bauen“ den Baumodus ein. Solange steht die Uhr.',
      marks: ['sel:.ws-btn[data-build]'],
      done: (c) => c.since('baumodus') > 0 || c.since('gebaut') > 0,
    },
    {
      id: 'stellen', goal: 'Stell etwas um', place: 'werkstatt', teaches: ['baumodus'],
      voll: 'Klick ein Ding an, dann eine freie Stelle: Grün geht, Rot nicht. Vor jeder Maschine bleibt ein Bedienplatz frei, und jeder Platz muss erreichbar bleiben.',
      normal: 'Ding anklicken und an einer grünen Stelle abstellen.',
      marks: ['sel:.ws-build'],
      done: (c) => c.since('gebaut') > 0,
    },
    {
      id: 'fertig', goal: 'Kurze Wege sparen Zeit', place: 'werkstatt', mood: 'freut', teaches: ['baumodus'],
      voll: '„Fertig“ oder Esc beendet den Baumodus. Stell das Materiallager nah an die Maschinen, das spart jeden Tag Wege.',
    },
  ],
};

// ------------------------------------------------------------------ Serie mit Stangenlader

/** Maschine mit Stangenlader und Teilefänger, auf der ein Auftrag liegt */
function seriesSlot(game: Game) {
  return game.machines.find((m) => m.loaderId !== null && m.catcher && game.orders.atMachine.some((o) => o.machineId === m.id)) ?? null;
}

const atSeriesMachine = (c: StepContext) => {
  const slot = seriesSlot(c.game);
  return slot !== null && slot === c.game.active;
};

export const LESSON_SERIES: Lesson = {
  id: 'serie',
  title: 'Serie mit Stangenlader',
  summary: 'einfahren, Serie starten, weggehen, Stichprobe',
  need: {
    when: (game) => seriesSlot(game) !== null,
    offer: 'Auf der Maschine mit Stangenlader liegt ein Auftrag. Ich zeig dir, wie eine Serie allein läuft.',
  },
  learned: [
    'Erst einfahren wie immer: Werkzeuge der neuen Maschine vermessen, Nullpunkt, erstes Teil messen.',
    'In AUTO schaltet „Serie starten“ die Serie ein: Der Fänger fängt, der Lader schiebt nach.',
    'Stichproben aus dem Teilefänger zeigen, ob der Verschleiß die Maße schon verschiebt.',
  ],
  steps: [
    {
      id: 'einfahren', goal: 'Fahr das erste Teil ein und miss es', place: 'steuerung', mood: 'zeigt', teaches: ['mehrere-maschinen', 'freigabe'],
      voll: 'Die neue Maschine hat eigene Werkzeuge und Nullpunkte: erst vermessen, dann eine Stange spannen und das erste Teil wie immer einfahren. Wenn es passt, verwendest du es am Messplatz, dann ist das Programm freigegeben.',
      normal: 'Erstes Teil einfahren, messen und verwenden.',
      marks: (c) => (atSeriesMachine(c) ? ['mode:AUTO'] : ['object:drehmaschine']),
      done: (c) => atSeriesMachine(c) && c.game.session.released,
    },
    {
      id: 'serie', goal: 'Schalte in AUTO die Serie ein', place: 'auto', teaches: ['serie'],
      voll: 'Der Softkey „Serie starten“ rechts schaltet die Serie ein, dann NC-Start. Nach jedem Abstich fängt der Teilefänger das Teil, und der Lader schiebt die Stange nach.',
      normal: '„Serie starten“, dann NC-Start.',
      marks: ['text:Serie'],
      done: (c) => c.since('serie-an') > 0 || c.game.session.series.on,
    },
    {
      id: 'allein', goal: 'Die Serie läuft allein', place: 'auto', teaches: ['geisterschicht', 'magazin'],
      voll: 'Jetzt darfst du weggehen und an der anderen Maschine arbeiten. Ohne Späneförderer hält die Serie zum Feierabend an, mit Förderer läuft sie nachts weiter. Ist das Magazin leer, füllst du es an der Maschine in der Werkstatt nach.',
    },
    {
      id: 'stichprobe', goal: 'Nimm eine Stichprobe aus dem Teilefänger', place: 'auto', teaches: ['stichprobe'],
      voll: 'Liegen Teile im Fänger, legt „Stichprobe“ das letzte auf den Messplatz. Miss es: Mit dem Verschleiß wandern die Maße langsam, dann hilft die Verschleißkorrektur.',
      normal: '„Stichprobe“, dann messen.',
      marks: ['text:Stich'],
      done: (c) => c.since('stichprobe') > 0,
    },
  ],
};
