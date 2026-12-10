import type { Game } from '../../core/game';
import type { Lesson, StepContext } from '../../core/tutorial';

/**
 * Lektion bei Bedarf „Noch eine Spannung“: Ein Teil liegt für eine 3. Spannung bereit oder wurde mit
 * der gleichen Seite vorn zum Neuspannen weggelegt. Heinz erklärt, wann man umdreht und wann nicht,
 * und dass jede Spannung ihren eigenen Nullpunkt braucht.
 */

/** Halbteil, das nicht der übliche Fall ist (einmal gespannt, dann umgedreht) */
export function extraSetup(game: Game): { setups: number; turned: boolean } | null {
  const ids = new Set<string>(game.orders.atMachine.map((o) => o.partId));
  const job = game.session.job?.part?.id;
  if (job) ids.add(job);
  for (const id of ids) {
    const half = game.session.halfPartsOf(id).find((h) => h.setups >= 2 || !h.turned);
    if (half) return { setups: half.setups, turned: half.turned };
  }
  return null;
}

const s = (c: StepContext) => c.game.session;

export const LESSON_SETUP: Lesson = {
  id: 'spannung3',
  title: 'Noch eine Spannung',
  summary: 'Neu spannen umgedreht oder gleiche Seite, 3. Spannung, Nullpunkt je Spannung',
  need: {
    when: (game) => extraSetup(game) !== null,
    offer: 'Das Teil soll noch einmal in die Maschine? Ich zeig dir, worauf du beim Neuspannen achten musst.',
  },
  learned: [
    'Am Messplatz entscheidest du: komplett fertig, neu spannen umgedreht oder neu spannen mit der gleichen Seite vorn.',
    'Umgedreht kommt die Rückseite dran; die gleiche Seite nimmt man, um anders zu spannen, etwa kürzer oder weiter heraus.',
    'Jede Spannung braucht ihr eigenes Programm und einen neuen Nullpunkt; die Simulation kennt nur den Kopf: ZA bis ZI so lang wie das Halbteil.',
  ],
  steps: [
    {
      id: 'warum', goal: 'Umdrehen oder gleiche Seite', mood: 'zeigt', teaches: ['weitere-spannung'],
      voll: (c) => {
        const extra = extraSetup(c.game);
        const what = extra && !extra.turned ? 'Du hast das Teil mit der gleichen Seite vorn weggelegt.' : 'Dein Teil geht in die nächste Spannung.';
        return `${what} Umgedreht kommt die Rückseite dran. Mit der gleichen Seite spannst du nur anders, etwa kürzer, damit es weniger federt, oder weiter heraus, um an einen Absatz hinter den Backen zu kommen.`;
      },
    },
    {
      id: 'programm', goal: 'Ein Programm je Spannung', mood: 'zeigt', teaches: ['weitere-spannung', 'programmkopf', 'simulation'],
      voll: 'Für jede Spannung schreibst du ein eigenes Programm ohne Abstich. Im Kopf ist ZA das Aufmaß an der Planfläche, ZI das Ende des Halbteils und ZB liegt vor den Backen. Die Simulation kennt dein Halbteil nicht, nur dieses Rohteil aus dem Kopf.',
    },
    {
      id: 'spannen', goal: 'Spann das Halbteil', place: 'maschine', teaches: ['spannen'],
      voll: 'Öffne das Programm für diese Spannung, dann Tür auf, Futter anklicken und das Halbteil wählen.',
      marks: (c) => (s(c).door === 'zu' ? ['panel:Tür'] : ['area:futter']),
      done: (c) => s(c).clamp?.kind === 'halbfertig' || c.since('gespannt-halbfertig') > 0,
    },
    {
      id: 'nullpunkt', goal: 'Setz den Nullpunkt neu', place: 'jog', teaches: ['nullpunkt-manuell'],
      voll: 'Neue Spannung, neuer Nullpunkt: Unter „Werkstück vermessen“ die Planfläche ankratzen oder mit dem Lineal den Abstand messen. Bei „Z hier =“ trägst du das Aufmaß ein, beim Lineal Abstand plus Aufmaß.',
      normal: '„Werkstück vermessen“: ankratzen oder mit dem Lineal messen, dann Z hier eintragen.',
      marks: ['soft:Werkstück vermessen'],
      done: (c) => c.since('nullpunkt-manuell') > 0,
    },
  ],
};
