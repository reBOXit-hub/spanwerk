/** Arbeitszeit im Einschichtbetrieb (Minuten seit Mitternacht): 6 bis 16 Uhr. */
export const SHIFT_START = 6 * 60;
export const SHIFT_END = 16 * 60;
/** Ein Arbeitstag in Minuten (10 Stunden) */
export const SHIFT_MINUTES = SHIFT_END - SHIFT_START;
/** Ein Arbeitstag dauert in der Werkstatt bei 1× so viele echte Sekunden (8 min). */
export const REAL_SECONDS_PER_DAY = 8 * 60;
/** Spielminuten je echter Sekunde bei 1× */
export const MINUTES_PER_SECOND = SHIFT_MINUTES / REAL_SECONDS_PER_DAY;
/**
 * Läuft in der Werkstatt ein Programm, geht die Uhr bei 1× langsamer: Die Maschine läuft dann so
 * viel schneller als echt. Uhr und Maschine bleiben gleich, man sieht das Teil in Ruhe entstehen.
 */
export const RUN_SPEED = 5;

/** Startkapital in € */
export const START_MONEY = 2000;
