import type { Lesson } from '../../core/tutorial';
import { LESSON_1 } from './lesson1';
import { LESSON_2 } from './lesson2';
import { LESSON_3 } from './lesson3';
import { LESSON_4 } from './lesson4';
import { LESSON_5 } from './lesson5';
import { LESSON_6 } from './lesson6';
import { LESSON_7 } from './lesson7';
import { LESSON_8 } from './lesson8';
import { LESSON_9 } from './lesson9';
import { LESSON_10 } from './lesson10';
import { LESSON_CARE, LESSON_CONTOUR_GROOVE, LESSON_CRASH, LESSON_GROOVE, LESSON_INNER_CONTOUR, LESSON_MATERIAL, LESSON_SAW, LESSON_TAP, LESSON_THICK } from './needOther';
import { LESSON_THREAD } from './needThread';
import { LESSON_REPEAT } from './needRepeat';
import { LESSON_SETUP } from './needSetup';
import { LESSON_BLANK, LESSON_FINISH } from './needBlank';
import { LESSON_INSERT, LESSON_TOOL_BUY, LESSON_WEAR } from './needTools';
import { LESSON_BUILD, LESSON_CHIPS, LESSON_GROWTH, LESSON_SERIES } from './needGrowth';

/** Die Lektionen der festen Reihe, in ihrer Reihenfolge */
export const MAIN_LESSONS: readonly Lesson[] = [LESSON_1, LESSON_2, LESSON_3, LESSON_4, LESSON_5, LESSON_6, LESSON_7, LESSON_8];

/** Lektionen bei Bedarf: Heinz bietet sie an, sobald man sie braucht (Reihenfolge wie NEED_LESSON_IDS) */
export const NEED_LESSONS: readonly Lesson[] = [
  LESSON_CRASH, LESSON_TOOL_BUY, LESSON_MATERIAL, LESSON_FINISH, LESSON_BLANK, LESSON_9, LESSON_THREAD, LESSON_TAP, LESSON_10, LESSON_INNER_CONTOUR, LESSON_CONTOUR_GROOVE, LESSON_GROOVE, LESSON_SETUP, LESSON_REPEAT, LESSON_THICK, LESSON_SAW, LESSON_WEAR, LESSON_INSERT, LESSON_CARE,
  LESSON_CHIPS, LESSON_GROWTH, LESSON_BUILD, LESSON_SERIES,
];

/** Alle Lektionen */
export const LESSONS: readonly Lesson[] = [...MAIN_LESSONS, ...NEED_LESSONS];
