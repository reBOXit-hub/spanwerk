/** Reihenfolge der Tutorial-Lektionen */
export const LESSON_IDS = ['rundgang', 'erster-span', 'einrichten', 'programmieren', 'einfahren', 'zwei-spannungen', 'auftrag', 'betrieb', 'bohren', 'kontur'] as const;
export type LessonId = (typeof LESSON_IDS)[number];
export const FIRST_LESSON: LessonId = LESSON_IDS[0];
