import { SHIFT_END, SHIFT_MINUTES, SHIFT_START } from '../data/shift';

/** Spielgeschwindigkeit in der Werkstatt; 0 = Pause */
export type GameSpeed = 0 | 1 | 2 | 4;

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const;

/**
 * Spieluhr (Konzept Abschnitt 3 „Zeit im Spiel“): Ein Tag ist eine Schicht von 6 bis 16 Uhr.
 * In der Werkstatt läuft sie von selbst und hält bei Feierabend an. Handlungen an der
 * Maschine buchen feste Zeit; reicht sie über den Feierabend, geht es am nächsten Tag weiter.
 */
export class GameClock {
  day: number;
  /** Minuten seit Mitternacht */
  minute: number;

  constructor(day = 1, minute: number = SHIFT_START) {
    this.day = day;
    this.minute = minute;
  }

  get shiftOver(): boolean {
    return this.minute >= SHIFT_END;
  }

  /** Arbeitsminuten seit Spielbeginn (Nächte zählen nicht) */
  get total(): number {
    return (this.day - 1) * SHIFT_MINUTES + this.minute - SHIFT_START;
  }

  get weekday(): string {
    return WEEKDAYS[(this.day - 1) % 7]!;
  }

  /** „08:05“ */
  get text(): string {
    const m = Math.floor(this.minute + 1e-9);
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  /** Zeit verstreichen lassen, höchstens bis Feierabend. Liefert die vergangenen Minuten. */
  run(minutes: number): number {
    const step = Math.max(0, Math.min(minutes, SHIFT_END - this.minute));
    this.minute += step;
    return step;
  }

  /** Feste Arbeitszeit buchen; über Feierabend hinaus geht es morgen weiter. Liefert die Zahl neuer Tage. */
  book(minutes: number): number {
    let rest = Math.max(0, minutes);
    let days = 0;
    while (rest > 1e-9) {
      if (this.shiftOver) {
        this.nextDay();
        days++;
      }
      rest -= this.run(rest);
    }
    return days;
  }

  nextDay(): void {
    this.day++;
    this.minute = SHIFT_START;
  }
}
