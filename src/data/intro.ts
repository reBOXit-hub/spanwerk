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
    text: 'Hallo!\n\nWenn du das liest, dreht bei mir keiner mehr. Vierzig Jahre Späne sind genug.\n\nDie Garage, die Maschine und was im Regal liegt, das gehört jetzt dir. Auf dem Konto sind noch 2.000 Euro, mach was draus.\n\nDie Bauer ist von 1994, aber ehrlich. Behandle sie gut, dann hält sie dich länger aus als jeder Chef.\n\nUnd wenn du nicht weiterweißt, frag Heinz von nebenan. Der weiß alles und sagt es auch.\n\nDein Großonkel Albert',
  },
  { stage: 'ankunft', speaker: 'erzaehler', text: 'Ein paar Tage später, kurz nach Sonnenaufgang. Du stehst zum ersten Mal vor deiner Werkstatt.', caption: 'Montag, kurz vor sechs' },
  { stage: 'ankunft', speaker: 'heinz', mood: 'freut', text: 'Da bist du ja! Heinz mein Name, Zerspanungsmeister, seit drei Jahren in Rente und seit drei Jahren in Alberts Werkstatt.' },
  { stage: 'ankunft', speaker: 'heinz', mood: 'normal', text: 'Albert und ich haben hier manche Nacht durchgedreht. Er hat immer gesagt: Das Programm schreibt der Chef, den Rest lernt man.' },
  { stage: 'tor', speaker: 'heinz', mood: 'zeigt', text: 'So, hereinspaziert. Pass auf die Katze auf, die heißt Span und gehört zum Inventar.' },
  { stage: 'tor', speaker: 'heinz', mood: 'normal', text: 'Riechst du das? Kühlschmierstoff und Kaffee. So riecht Arbeit, die Spaß macht.' },
  { stage: 'maschine', speaker: 'heinz', mood: 'zeigt', text: 'Und das ist sie: die Bauer DL 180. Älter als mancher Azubi, aber auf zwei Hundertstel genau, wenn man sie lässt.' },
  { stage: 'maschine', speaker: 'heinz', mood: 'ernst', text: 'Sie tut genau das, was du ihr sagst. Auch den Unsinn. Darum lernen wir das in Ruhe und der Reihe nach.' },
  { stage: 'maschine', speaker: 'heinz', mood: 'freut', text: 'Bring die Werkstatt wieder zum Laufen, dann wird aus der Garage ein richtiger Betrieb. Na dann, an die Arbeit, Chef!' },
];
