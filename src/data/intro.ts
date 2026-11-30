import type { HeinzMood } from '../core/tutorialState';

/** Startsequenz: Texte der Geschichte. Sprechblasen höchstens drei Sätze, der Brief ist länger. */
export type IntroStage = 'brief' | 'ankunft' | 'tor' | 'maschine';

export interface IntroLine {
  stage: IntroStage;
  speaker: 'brief' | 'heinz' | 'erzaehler';
  text: string;
  mood?: HeinzMood;
  /** Einblendung oben */
  caption?: string;
}

export const INTRO: readonly IntroLine[] = [
  {
    stage: 'brief', speaker: 'brief',
    text: 'Hallo!\n\nNach vierzig Jahren an der Drehmaschine ist für mich Schluss. Die Hände machen nicht mehr mit, und die Enkel wollen auch etwas von mir haben.\n\nDie Garage, die Maschine und alles, was im Regal liegt, gehört ab heute dir. Auf dem Konto sind noch 2.000 Euro, damit kommst du über den Anfang.\n\nDie Bauer ist von 1994. Pflege sie gut, dann läuft sie noch viele Jahre.\n\nUnd wenn du nicht weiterweißt, frag Heinz von nebenan. Er war Zerspanungsmeister und erklärt gern.\n\nDein Großonkel Albert',
  },
  { stage: 'ankunft', speaker: 'erzaehler', text: 'Ein paar Tage später, kurz nach Sonnenaufgang. Du stehst zum ersten Mal vor deiner Werkstatt.', caption: 'Montag, kurz vor sechs' },
  { stage: 'ankunft', speaker: 'heinz', mood: 'freut', text: 'Guten Morgen, da bist du ja! Ich bin Heinz, Zerspanungsmeister im Ruhestand und der Nachbar von Albert.' },
  { stage: 'ankunft', speaker: 'heinz', mood: 'normal', text: 'Albert und ich haben hier viele Teile zusammen gedreht. Er hat mich gebeten, dir am Anfang alles zu zeigen.' },
  { stage: 'tor', speaker: 'heinz', mood: 'zeigt', text: 'So, hereinspaziert. Pass auf die Katze auf, die heißt Span und wohnt hier.' },
  { stage: 'tor', speaker: 'heinz', mood: 'normal', text: 'Riechst du das? Kühlschmierstoff und frischer Kaffee, so fängt hier jeder Arbeitstag an.' },
  { stage: 'maschine', speaker: 'heinz', mood: 'zeigt', text: 'Und das ist sie: die Bauer DL 180. Älter als mancher Facharbeiter, aber sie hält immer noch zwei Hundertstel.' },
  { stage: 'maschine', speaker: 'heinz', mood: 'ernst', text: 'Sie macht genau das, was im Programm steht, auch wenn es falsch ist. Darum gehen wir alles in Ruhe und der Reihe nach durch.' },
  { stage: 'maschine', speaker: 'heinz', mood: 'freut', text: 'Wenn du die ersten Aufträge sauber ablieferst, wird aus der Garage bald ein richtiger Betrieb. Dann fangen wir an!' },
];
