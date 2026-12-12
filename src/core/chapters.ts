import { CHAPTERS, SERIES_ORDER, type ChapterData } from '../data/chapters';
import { LESSON_IDS } from '../data/lessonIds';
import type { OrderBook } from './orders';
import { tutorialDone, type TutorialData } from './tutorialState';

/**
 * Kapitel und ihr Fortschritt (Konzept Abschnitt 14 „Kapitel“). Kapitel 0 dauert bis zum Spanführerschein
 * (oder bis das Tutorial abgewählt ist), Kapitel 1 bis zu 10 gelieferten Aufträgen und der Stufe
 * „Gefragter Zulieferer“. Danach folgt Kapitel 2 (mit M8).
 */
export interface ChapterProgress {
  chapter: ChapterData;
  /** gelieferte Aufträge (ohne Nachlieferungen) */
  delivered: number;
  reputation: number;
  /** Ziel dieses Kapitels erreicht */
  done: boolean;
}

/** Betreff der E-Mail, mit der Heinz Kapitel 1 abschließt (daran erkennt das Spiel, dass sie schon da ist) */
export const CHAPTER_ONE_MAIL = 'Kapitel 1 geschafft: Gefragter Zulieferer!';

export function chapterProgress(tutorial: TutorialData, orders: OrderBook): ChapterProgress {
  const delivered = orders.orders.filter((o) => o.status === 'geliefert' && !o.replaces).length;
  const reputation = orders.reputation;
  const one = CHAPTERS[1]!;
  if (tutorial.help !== 'aus' && !tutorialDone(tutorial, LESSON_IDS)) {
    return { chapter: CHAPTERS[0]!, delivered, reputation, done: false };
  }
  const oneDone = delivered >= one.orders && reputation >= one.reputation - 1e-9;
  if (!oneDone) return { chapter: one, delivered, reputation, done: false };
  // Kapitel 2 „Wachsen“ endet mit der ersten gelieferten Serie
  const seriesDone = orders.orders.some((o) => o.status === 'geliefert' && o.customerId === SERIES_ORDER.customer);
  if (!seriesDone) return { chapter: CHAPTERS[2]!, delivered, reputation, done: false };
  return { chapter: CHAPTERS[3]!, delivered, reputation, done: false };
}

/** Kurzer Text für die Anzeige oben, z. B. „Kapitel 1 · 3/10 Aufträge“ */
export function chapterLabel(p: ChapterProgress): string {
  if (p.chapter.nr === 0) return 'Kapitel 0 · Tutorial';
  if (p.chapter.nr === 1) return `Kapitel 1 · ${Math.min(p.delivered, p.chapter.orders)}/${p.chapter.orders} Aufträge`;
  if (p.chapter.nr === 2) return 'Kapitel 2 · Wachsen';
  return `Kapitel ${p.chapter.nr} · folgt`;
}

/** Erklärung zum Ziel (Tooltip) */
export function chapterTitle(p: ChapterProgress): string {
  const c = p.chapter;
  if (c.nr === 3) return `Kapitel 2 „Wachsen“ ist geschafft. Kapitel 3 „${c.title}“ (${c.focus}) kommt mit der nächsten Ausbaustufe.`;
  return `Kapitel ${c.nr} „${c.title}“: ${c.focus}. Ziel: ${c.goal}.`;
}

/** Einmal, sobald Kapitel 1 geschafft ist: Glückwunsch von Heinz. true = gerade verschickt */
export function congratulate(tutorial: TutorialData, orders: OrderBook, day: number): boolean {
  const p = chapterProgress(tutorial, orders);
  if (p.chapter.nr < 2 || orders.mails.some((m) => m.subject === CHAPTER_ONE_MAIL)) return false;
  orders.addMail(
    day,
    'Meister Heinz',
    CHAPTER_ONE_MAIL,
    'Zehn Aufträge raus, und die Kunden reden über dich: Du bist jetzt ein gefragter Zulieferer. Bohren, Gewinde, Konturen, das sitzt.\n\nJetzt ist die Zeit zum Wachsen. Die Garage wird zu klein, und die erste Serie klopft schon an. Schau, was dir die Bank anbietet, und komm dann zu mir.',
    null,
  );
  return true;
}
