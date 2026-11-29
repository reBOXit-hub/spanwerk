/** Schwierigkeitsgrade (Konzept Abschnitt 15). Bisher wirken Schadenskosten, Zeitreisen und Tipps. */
export type DifficultyId = 'lernmodus' | 'standard' | 'meister';

export interface DifficultyData {
  id: DifficultyId;
  label: string;
  note: string;
  /** Anteil der Schadenskosten und der Ausfallzeit */
  cost: number;
  downtime: number;
  /** So oft lässt sich ein Crash zurückdrehen */
  timeTravels: number;
  /** Heinz rät in der Werkstatt von selbst */
  tips: boolean;
}

export const DIFFICULTIES: readonly DifficultyData[] = [
  { id: 'lernmodus', label: 'Lernmodus', note: 'Schäden kosten die Hälfte, drei Zeitreisen machen einen Crash ungeschehen, Heinz gibt Tipps.', cost: 0.5, downtime: 0.5, timeTravels: 3, tips: true },
  { id: 'standard', label: 'Standard', note: 'Schäden kosten den vollen Preis, keine Zeitreisen, Heinz gibt Tipps.', cost: 1, downtime: 1, timeTravels: 0, tips: true },
  { id: 'meister', label: 'Meister', note: 'Volle Kosten, längere Ausfälle, keine Zeitreisen, keine Tipps.', cost: 1, downtime: 1.5, timeTravels: 0, tips: false },
];

export function findDifficulty(id: string): DifficultyData {
  return DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[0]!;
}
