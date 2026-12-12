/** Reihenfolge der Tutorial-Lektionen, die nacheinander kommen */
export const LESSON_IDS = ['rundgang', 'erster-span', 'einrichten', 'programmieren', 'einfahren', 'zwei-spannungen', 'auftrag', 'betrieb'] as const;
export type LessonId = (typeof LESSON_IDS)[number];
export const FIRST_LESSON: LessonId = LESSON_IDS[0];

/**
 * Lektionen bei Bedarf: Sie kommen erst, wenn man die Funktion im Spiel braucht. Sind mehrere zugleich
 * fällig, gilt diese Reihenfolge (erst das Werkzeug kaufen, dann damit programmieren).
 */
export const NEED_LESSON_IDS = ['crash', 'werkzeug-kaufen', 'material', 'lieferzustand', 'rohteil', 'bohren', 'gewinde', 'gewindebohren', 'kontur', 'innenkontur', 'konturnut', 'einstich', 'spannung3', 'wiederholteil', 'dick', 'saege', 'verschleiss', 'platte', 'pflege', 'spaene', 'wachsen', 'baumodus', 'serie'] as const;
