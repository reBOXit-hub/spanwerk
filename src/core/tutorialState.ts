/** Was vom Tutorial im Spielstand steht. Die Lektionen selbst liegen in data/lessons. */

/** Gesichtsausdruck von Meister Heinz */
export type HeinzMood = 'normal' | 'freut' | 'ernst' | 'zeigt';

/** Wie viel Hilfe man im Tutorial bekommt */
export type HelpLevel = 'voll' | 'normal' | 'wenig' | 'aus';

export interface HelpLevelData {
  id: HelpLevel;
  label: string;
  note: string;
}

export const HELP_LEVELS: readonly HelpLevelData[] = [
  { id: 'voll', label: 'Schritt für Schritt', note: 'Heinz erklärt jeden Handgriff, die passende Taste leuchtet, alle Werte stehen dabei. Für alle, die noch nie an einer CNC-Maschine standen.' },
  { id: 'normal', label: 'Normal', note: 'Heinz nennt das Ziel und das Warum. Einen genauen Tipp gibt es auf Wunsch oder nach 60 Sekunden.' },
  { id: 'wenig', label: 'Wenig', note: 'Nur die Aufgaben, sonst hält sich Heinz zurück. Für alle, die schon Drehteile programmiert haben. Tipps nur auf Wunsch.' },
  { id: 'aus', label: 'Kein Tutorial', note: 'Du legst gleich los. Die Übungsprogramme T2 und T3 liegen fertig an der Steuerung, jede Lektion lässt sich später im Pausenmenü starten.' },
];

export interface TutorialData {
  help: HelpLevel;
  /** laufende Lektion und Schritt, null = keine */
  lesson: string | null;
  step: string | null;
  /** abgeschlossene Lektionen */
  finished: string[];
  /** übersprungene Lektionen */
  skipped: string[];
  /** Auftrag, an dem die Lektion „Ein ganzer Auftrag“ übt */
  order: number | null;
  /** Spanführerschein überreicht */
  certificate: boolean;
  /** Startsequenz gesehen */
  intro: boolean;
  /** Beim ersten Durchgang verlassen: Hier geht es weiter, wenn man Heinz anspricht */
  paused: { lesson: string; step: string | null } | null;
  /** Lektion bei Bedarf, die Heinz gerade anbietet */
  offer: string | null;
}

export function createTutorialData(help: HelpLevel, firstLesson: string | null): TutorialData {
  return { help, lesson: help === 'aus' ? null : firstLesson, step: null, finished: [], skipped: [], order: null, certificate: false, intro: false, paused: null, offer: null };
}

const isText = (v: unknown): v is string => typeof v === 'string';

export function parseTutorial(value: unknown): TutorialData | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const help = HELP_LEVELS.find((l) => l.id === v.help)?.id;
  if (!help) return null;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter(isText) : []);
  return {
    help,
    lesson: isText(v.lesson) ? v.lesson : null,
    step: isText(v.step) ? v.step : null,
    finished: list(v.finished),
    skipped: list(v.skipped),
    order: typeof v.order === 'number' && Number.isFinite(v.order) ? v.order : null,
    certificate: v.certificate === true,
    intro: v.intro === true,
    paused: parsePaused(v.paused),
    offer: isText(v.offer) ? v.offer : null,
  };
}

function parsePaused(value: unknown): TutorialData['paused'] {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  return isText(v.lesson) ? { lesson: v.lesson, step: isText(v.step) ? v.step : null } : null;
}

/** Hat der Spieler alle Lektionen der festen Reihe hinter sich (geschafft oder übersprungen)? */
export function tutorialDone(t: TutorialData, lessons: readonly string[]): boolean {
  return t.certificate || lessons.every((id) => t.finished.includes(id) || t.skipped.includes(id));
}
