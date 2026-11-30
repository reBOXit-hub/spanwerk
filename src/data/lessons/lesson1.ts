import type { Lesson } from '../../core/tutorial';

/** Lektion 1: sich in der Werkstatt zurechtfinden */
export const LESSON_1: Lesson = {
  id: 'rundgang',
  title: 'Rundgang',
  summary: 'Laufen, Plätze benutzen, Uhr und Tempo, speichern',
  learned: [
    '{benutzen} benutzt den Platz vor dir, ein Mausklick läuft von selbst hin.',
    'Ein Arbeitstag geht von 6 bis 16 Uhr. In Fenstern, am PC und beim Programmieren steht die Uhr.',
    'Esc öffnet das Pausenmenü, Strg + S speichert schnell.',
  ],
  steps: [
    {
      id: 'hallo', goal: 'Meister Heinz begrüßt dich', place: 'werkstatt', mood: 'freut',
      voll: 'Das ist also deine Werkstatt! Ich zeig dir alles der Reihe nach, du machst es nach. Lies in Ruhe, die Uhr läuft dir nicht davon.',
      normal: 'Das ist also deine Werkstatt! Ich sag dir, worauf es ankommt, und du probierst es aus. Wenn du hängst, drück auf „Tipp“.',
    },
    {
      id: 'laufen', goal: 'Lauf ein Stück durch die Werkstatt', place: 'werkstatt', teaches: ['laufen'],
      voll: 'Mit {hoch}, {links}, {runter} und {rechts} läufst du, die Pfeiltasten gehen auch. Dreh mal eine Runde, ich komm mit.',
      marks: ['sel:.ws-hint'],
      done: (c) => c.since('schritte') >= 3,
    },
    {
      id: 'benutzen', goal: 'Hol dir einen Kaffee', place: 'werkstatt', object: 'kaffee', teaches: ['benutzen'],
      voll: 'Stell dich vor die Kaffeemaschine oben links, bis unten „{benutzen}“ steht, und drück {benutzen}. So benutzt du jeden Platz: Der gelbe Pfeil zeigt, welcher gerade dran ist.',
      normal: '{benutzen} benutzt den Platz, vor dem du stehst. Probier es an der Kaffeemaschine.',
      marks: ['object:kaffee'],
      done: (c) => c.since('kaffee') > 0,
    },
    {
      id: 'lager', goal: 'Geh mit einem Mausklick ans Materiallager', place: 'werkstatt', object: 'materiallager', teaches: ['hingehen', 'lager'],
      voll: 'Laufen geht auch ohne Tasten: Klick das Regal oben links an, dann gehst du hin und benutzt es. Hier liegt dein Material.',
      marks: ['object:materiallager'],
      done: (c) => c.ui.window === 'materiallager' || c.since('lager-offen') > 0,
    },
    {
      id: 'bestand', goal: 'Sieh dir den Bestand an', teaches: ['lager'],
      voll: 'Jede Zeile ist ein Werkstoff mit Durchmesser, Länge und Stückzahl. Für die ersten Übungen nehmen wir den Automatenstahl 11SMnPb30 mit Ø 25, der schneidet sich wie Butter. Mit Esc schließt du das Fenster wieder.',
      normal: 'Hier stehen Werkstoff, Durchmesser, Länge und Stückzahl. Automatenstahl 11SMnPb30 ist das beste Material zum Üben.',
      marks: ['sel:.ws-window'],
    },
    {
      id: 'wagen', goal: 'Schau in den Werkzeugwagen', place: 'werkstatt', object: 'werkzeugwagen', teaches: ['werkzeugwagen'],
      voll: 'Jetzt zum roten Werkzeugwagen rechts an der Wand. Da siehst du jedes Werkzeug, seinen Platz im Revolver und wie verschlissen die Platte ist.',
      marks: ['object:werkzeugwagen'],
      done: (c) => c.ui.window === 'werkzeugwagen' || c.since('wagen-offen') > 0,
    },
    {
      id: 'uhr', goal: 'Die Uhr und der Arbeitstag', place: 'werkstatt', mood: 'zeigt', teaches: ['uhr', 'feierabend', 'geld', 'marktstellung'],
      voll: 'Oben stehen Tag und Uhrzeit, gearbeitet wird von 6 bis 16 Uhr. Rechts siehst du deine Marktstellung, ganz am Anfang „Neu am Markt“, und das Geld. Sobald ein Fenster offen ist oder du programmierst, steht die Zeit.',
      marks: ['sel:.ws-clock', 'sel:.ws-rep', 'sel:.ws-money'],
    },
    {
      id: 'tempo', goal: 'Stell die Zeit auf 2× oder 4×', place: 'werkstatt', teaches: ['tempo'],
      voll: 'Wenn die Maschine läuft, willst du nicht zuschauen müssen. Drück {tempo2} für doppeltes oder {tempo4} für vierfaches Tempo, oder klick oben auf die Knöpfe.',
      marks: ['text:2×', 'text:4×'],
      done: (c) => c.game.speed === 2 || c.game.speed === 4,
    },
    {
      id: 'pause', goal: 'Halte die Zeit an und lass sie wieder laufen', place: 'werkstatt', teaches: ['pause'],
      voll: 'Mit der Taste {pause} hältst du die Zeit an und lässt sie weiterlaufen. Halt sie einmal an und lass sie dann wieder laufen.',
      marks: ['text:❚❚'],
      done: (c) => c.since('pause') > 0 && c.game.speed !== 0,
    },
    {
      id: 'maschine-ansehen', goal: 'Die Drehmaschine und ihre Anzeigen', place: 'werkstatt', object: 'drehmaschine', mood: 'zeigt', teaches: ['signalleuchte', 'kss', 'wartung'],
      voll: 'Das ist die Bauer DL 180, dein bestes Stück. Die Signalleuchte sagt dir von Weitem alles: Grün läuft, Gelb wartet auf dich, Rot ist eine Störung. Die Balken darüber zeigen Kühlschmierstoff und Zustand der Maschine.',
      normal: 'Die Signalleuchte der Bauer DL 180: Grün läuft, Gelb wartet auf dich, Rot ist eine Störung. Die Balken zeigen Kühlschmierstoff (KSS) und Zustand.',
      marks: ['sel:.ws-label'],
    },
    {
      id: 'radio', goal: 'Schalt das Radio um', place: 'werkstatt', object: 'werkbank', teaches: ['radio'],
      voll: 'Ohne Musik arbeitet hier keiner. Klick das Radio auf der Werkbank oben rechts an oder drück {radio}, dann kommt der nächste Sender. Wie laut alles ist, stellst du im Pausenmenü unter Optionen ein.',
      normal: 'Das Radio auf der Werkbank wechselt mit Mausklick oder {radio} den Sender. Die Lautstärken stehen in den Optionen.',
      marks: ['object:radio'],
      done: (c) => c.since('radio') > 0,
    },
    {
      id: 'speichern', goal: 'Speichere mit Strg + S', place: 'werkstatt', teaches: ['speichern'],
      voll: 'Das Spiel sichert von selbst, jeden Morgen und alle paar Minuten. Drück jetzt einmal Strg und S, das ist der Schnellspeicher. Mit Esc kommst du ins Pausenmenü mit allen Plätzen.',
      tip: 'Halte die Taste Strg fest und drück S. Geht das bei dir nicht: Esc, dann „Speichern“ und ein Platz.',
      done: (c) => c.since('gespeichert') > 0,
    },
  ],
};
