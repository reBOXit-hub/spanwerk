import type { Game } from '../../core/game';
import type { Lesson, StepContext, UiView } from '../../core/tutorial';
import { formatDecimal } from '../../core/decimal';
import { BAR_FINISHES } from '../barFinishes';

/**
 * Lektionen bei Bedarf rund ums Rohmaterial: Lieferzustand der Stange (gewalzt, gezogen, geschliffen)
 * und das Rohteil im Programmkopf, das niemand automatisch einträgt.
 */

const fmt = (v: number) => formatDecimal(v, 2);

// ------------------------------------------------------------------ Lieferzustand

/** Am Messplatz liegt ein Teil, dessen Mantel noch die Rohoberfläche der Stange hat */
const rawShell = (game: Game) => game.session.inspection?.surfaces?.some((s) => s.raw && s.surface.kind === 'mantel') === true;

export const LESSON_FINISH: Lesson = {
  id: 'lieferzustand',
  title: 'Oberfläche des Materials',
  summary: 'gewalzt, gezogen, geschliffen: was roh bleiben darf und was überdreht wird',
  need: {
    when: (game, ui) => ui.pc?.site === 'material' || rawShell(game),
    offer: 'Rundmaterial gibt es mit verschiedenen Oberflächen. Ich erklär dir kurz, welche du überdrehen musst.',
  },
  learned: [
    `Gewalzt hat Walzhaut und Zunder (Ra ${fmt(BAR_FINISHES.gewalzt.ra)}): Das muss überall überdreht werden.`,
    `Gezogen (${BAR_FINISHES.gezogen.tolerance}, Ra ${fmt(BAR_FINISHES.gezogen.ra)}) und geschliffen (${BAR_FINISHES.geschliffen.tolerance}, Ra ${fmt(BAR_FINISHES.geschliffen.ra)}) dürfen roh bleiben, wenn Maß und Oberfläche zur Zeichnung passen.`,
    'Eine rohe Fläche zeigt das Prüfprotokoll als „roh“: Dann liegt es nicht am Vorschub, die Fläche wurde nie gedreht.',
  ],
  steps: [
    {
      id: 'zustaende', goal: 'Drei Oberflächen', mood: 'zeigt', teaches: ['lieferzustand', 'oberflaeche'],
      voll: `Gewalzte Stangen haben Walzhaut und Zunder, etwa Ra ${fmt(BAR_FINISHES.gewalzt.ra)}: Die überdrehst du immer. Gezogene sind blank und maßhaltig (${BAR_FINISHES.gezogen.tolerance}, Ra ${fmt(BAR_FINISHES.gezogen.ra)}), geschliffene noch genauer (${BAR_FINISHES.geschliffen.tolerance}, Ra ${fmt(BAR_FINISHES.geschliffen.ra)}). Die dürfen roh bleiben, wenn Maß und Oberfläche zur Zeichnung passen.`,
    },
    {
      id: 'wo', goal: 'Wo das steht', mood: 'zeigt', teaches: ['lieferzustand', 'lager', 'material-kaufen'],
      voll: 'Im Lager, an der Maschine und beim Händler steht bei jedem Stück die Oberfläche mit Toleranz und Ra. Gewalzt ist billiger, geschliffen teurer: Rechne, ob sich das Überdrehen lohnt.',
    },
    {
      id: 'roh', goal: 'Wenn eine Fläche roh geblieben ist', mood: 'ernst', teaches: ['lieferzustand', 'messplatz'],
      voll: 'Steht im Prüfprotokoll „roh“, hat die Fläche nie ein Werkzeug gesehen. Dann hilft kein feinerer Vorschub: Dreh den Ø im Programm mit über, auch wenn er schon passt.',
    },
  ],
};

// ------------------------------------------------------------------ Rohteil im Programmkopf

/** Hinweise der Steuerung zum Rohteil im offenen Programm */
const hints = (game: Game) => game.blankHints(game.library.program, game.library.partId);
const facts = (c: StepContext) => c.game.blankFacts(c.game.library.partId);

export const LESSON_BLANK: Lesson = {
  id: 'rohteil',
  title: 'Rohteil im Programmkopf',
  summary: 'XA nach dem Material an der Maschine, in der 2. Spannung ZA bis ZI wie das Halbteil',
  need: {
    when: (game, ui: UiView) => ui.place === 'steuerung' && game.library.partId !== '' && hints(game).length > 0,
    offer: 'Das Rohteil in deinem Programmkopf passt nicht zu dem, was du spannst. Ich zeig dir, worauf du achten musst.',
  },
  learned: [
    'Den Rohteil-Ø XA trägt niemand für dich ein: Er ist so groß wie das Material an der Maschine.',
    'Simulation und Vorschau kennen nur den Kopf, auch in der 2. Spannung.',
    'In der 2. Spannung ist ZA das Aufmaß und ZI = ZA minus Länge des Halbteils.',
  ],
  steps: [
    {
      id: 'warum', goal: 'Der Kopf beschreibt das Rohteil', mood: 'zeigt', teaches: ['rohteil-kopf', 'programmkopf'],
      voll: (c) => {
        const f = facts(c);
        if (f.half) return `Die Steuerung kennt dein Halbteil nicht, sie rechnet nur mit dem Rohteil aus dem Kopf. Das Halbteil ist ${fmt(f.half.length)} mm lang und Ø ${fmt(f.half.diameter)}. Stimmt der Kopf nicht, zeigt die Simulation ein anderes Teil, als du spannst.`;
        return `Den Rohteil-Ø trägt dir niemand ein, er steht auf dem Material an der Maschine${f.supplyDiameter !== null ? `: Ø ${fmt(f.supplyDiameter)}` : ''}. Mit falschem XA schneidet der erste Schnitt in die Luft oder viel zu tief, und die Abstände stimmen nicht.`;
      },
    },
    {
      id: 'aendern', goal: 'Stell das Rohteil im Kopf richtig', place: 'programm', teaches: ['rohteil-kopf', 'programmkopf'],
      voll: (c) => {
        const f = facts(c);
        const h = c.game.library.program.header;
        if (f.half) return `Doppelklick auf den Programmkopf: XA ${fmt(f.half.diameter)}, ZA ist das Aufmaß an der Planfläche, und ZI = ZA − ${fmt(f.half.length)}, bei ZA ${fmt(h.ZA)} also ${fmt(h.ZA - f.half.length)}. Dann „Übernehmen“.`;
        return `Doppelklick auf den Programmkopf und XA auf ${fmt(f.supplyDiameter ?? h.XA)} stellen, dann „Übernehmen“. Prüf danach auch XRA: Der Rückzug muss über dem Rohteil liegen.`;
      },
      normal: 'Programmkopf öffnen, Rohteil wie das gespannte Material eintragen, „Übernehmen“.',
      advice: (c) => hints(c.game)[0]?.message ?? null,
      marks: (c) => {
        const mode = c.ui.control?.mode;
        const mask = c.ui.control?.mask;
        if (mask?.context === 'kopf') return [hints(c.game)[0]?.field === 'ZI' ? 'field:ZI' : 'field:XA', 'soft:Übernehmen'];
        return mode === 'plan' ? ['row:P', 'soft:Ändern'] : mode === 'mask' ? ['soft:Abbrechen'] : mode === 'sim' ? ['soft:Zurück'] : ['mode:PRG'];
      },
      done: (c) => c.ui.control?.mode !== 'mask' && hints(c.game).length === 0,
    },
    {
      id: 'hinweis', goal: 'Die Prüfung sagt es dir', mood: 'freut', teaches: ['rohteil-kopf', 'pruefung'],
      voll: 'Passt der Kopf nicht zum Material oder zum Halbteil, steht unter dem Arbeitsplan ein Hinweis mit „i“. Ein Blick darauf spart dir Luftschnitte und Überraschungen.',
    },
  ],
};
