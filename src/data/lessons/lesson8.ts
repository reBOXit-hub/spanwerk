import type { Lesson } from '../../core/tutorial';

/** Lektion 8: frei üben und den Tag abschließen. Alles Weitere kommt, wenn man es braucht (Lektionen bei Bedarf). */
export const LESSON_8: Lesson = {
  id: 'betrieb',
  title: 'Feierabend',
  summary: 'Übungszeichnungen, Feierabend, wie es weitergeht',
  learned: [
    'Zum freien Üben gibt es Zufallszeichnungen im Zeichnungsverzeichnis.',
    'Feierabend machst du oben in der Leiste; morgens um 6 kommen Lieferungen und Anfragen.',
    'Neues zeigt dir Heinz, sobald du es brauchst. Jede Lektion gibt es auch im Pausenmenü.',
  ],
  steps: [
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
      id: 'ausblick', goal: 'Wie es weitergeht', place: 'werkstatt', mood: 'freut',
      voll: 'Den Rest lernst du, wenn er drankommt: Fehlt ein Werkzeug, wird eine Platte stumpf oder will ein Kunde ein Gewinde, bin ich da und zeig es dir. Im Pausenmenü unter „Tutorial“ stehen diese Lektionen auch.',
      normal: 'Neues zeig ich dir, sobald du es brauchst. Im Pausenmenü stehen alle Lektionen.',
    },
    {
      id: 'feierabend', goal: 'Mach Feierabend', place: 'werkstatt', windows: ['feierabend'], teaches: ['feierabend'],
      voll: 'Ein guter Tag! Klick oben auf „Feierabend“ und dann auf „Nächster Tag“. Morgens um 6 kommen Lieferungen und neue Anfragen, und das Spiel speichert von selbst.',
      marks: (c) => (c.ui.window === 'feierabend' ? ['text:Nächster Tag'] : ['text:Feierabend']),
      done: (c) => c.since('feierabend') > 0,
    },
  ],
};
