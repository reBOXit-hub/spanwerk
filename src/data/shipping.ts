import type { IssueCause } from '../cnc/inspection';

/** Abrechnung, Marktstellung und Reklamation (Konzept Abschnitte 5 und 14, Startwerte). */

/** Vertragsstrafe bei Verspätung, Anteil vom bezahlten Warenwert */
export const LATE_PENALTY = 0.2;

export const MAX_REPUTATION = 10;
/** alles gut und pünktlich: zehn saubere Aufträge ergeben 2 Punkte, „Gefragter Zulieferer“ (Kapitel 1) */
export const REPUTATION_GOOD = 0.2;
export const REPUTATION_LATE = -0.2;
/** schlechte Teile: fester Abzug und ein Abzug nach ihrem Anteil */
export const REPUTATION_BAD = -0.1;
export const REPUTATION_BAD_SHARE = -0.4;

/** So oft bestellt der Kunde schlechte Teile nach (sonst nur eine Reklamation) */
export const REPLACEMENT_CHANCE = 0.6;

/** Heinz erklärt bei der Abnahme, woher der Fehler kommt. */
export const CAUSE_HINTS: Readonly<Record<IssueCause, string>> = {
  uebermass: 'Heinz: Zu groß heißt, da steht noch Material. Miss vor dem Bestätigen und trag die Abweichung als Verschleißkorrektur ein. So ein Teil lässt sich meist noch nachschlichten.',
  untermass: 'Heinz: Zu klein ist Ausschuss, da kommt nichts wieder dran. Prüf Werkzeugmaße, Nullpunkt und Korrektur und miss das erste Teil ganz durch.',
  fehlt: 'Heinz: Da fehlt ein Merkmal aus der Zeichnung. Geh sie vor dem Programmieren Maß für Maß durch, oft steckt es auf der Rückseite.',
  oberflaeche: 'Heinz: Zu rau. Weniger Vorschub, ein größerer Eckenradius oder eine frische Platte, dann wird die Fläche glatt.',
  rohflaeche: 'Heinz: Da ist noch die Oberfläche vom Rohmaterial drauf, die Fläche wurde nie überdreht. Gewalztes Material muss überall überdreht werden; gezogenes oder geschliffenes darf nur roh bleiben, wenn seine Oberfläche reicht.',
  butzen: 'Heinz: Hinten steht noch der Butzen vom Abstechen. Spann das Teil um und plan die Rückseite.',
};

/** Satz vor der ersten Anfrage eines neuen Kunden */
export const REFERRAL_TEXT = 'Ihre Werkstatt wurde uns empfohlen, darum melden wir uns heute zum ersten Mal.';
