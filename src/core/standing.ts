import { MAX_REPUTATION } from '../data/shipping';
import { STANDING_LEVELS, type StandingLevel } from '../data/standing';

export interface Standing {
  level: StandingLevel;
  next: StandingLevel | null;
  /** Fortschritt bis zur nächsten Stufe, 0 … 1 */
  share: number;
}

/** Stufe zu den Punkten (0 … 10) */
export function standingOf(points: number): Standing {
  let index = 0;
  STANDING_LEVELS.forEach((level, i) => {
    if (points >= level.from - 1e-9) index = i;
  });
  const level = STANDING_LEVELS[index]!;
  const next = STANDING_LEVELS[index + 1] ?? null;
  const end = next?.from ?? MAX_REPUTATION;
  return { level, next, share: Math.min(1, Math.max(0, (points - level.from) / (end - level.from))) };
}

/** Ein Satz zur Änderung durch eine Lieferung */
export function standingChange(before: number, after: number): string {
  const from = standingOf(before).level;
  const to = standingOf(after).level;
  if (to !== from) return after > before ? `aufgestiegen zu „${to.name}“` : `abgestiegen zu „${to.name}“`;
  if (after === before) return 'unverändert';
  return after > before ? 'verbessert' : 'verschlechtert';
}
