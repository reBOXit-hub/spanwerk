/**
 * Automation aus der Maschinenbörse (Konzept Abschnitt 12). Zu haben sind zunächst Stangenlader mit
 * Teilefänger; alles Weitere ist schon zu sehen, kommt aber später. Alle Namen sind erfunden.
 */
export interface BarLoaderData {
  id: string;
  name: string;
  price: number;
  /** kleinster und größter Stangen-Ø in mm (dazu begrenzt der Spindeldurchlass) */
  minDiameter: number;
  maxDiameter: number;
  /** längste Stange in mm */
  barLength: number;
  /** so viele Stangen fasst das Magazin */
  magazine: number;
  /** Nachschieben nach dem Abstich in s */
  feedSeconds: number;
  /** Stangenwechsel in s */
  changeSeconds: number;
  connectedKw: number;
  /** Breite in Kacheln links neben der Maschine */
  width: number;
  description: string;
}

export const BAR_LOADERS: readonly BarLoaderData[] = [
  {
    id: 'KL42', name: 'Hanse Kurzlader KL 42', price: 9800, minDiameter: 6, maxDiameter: 42, barLength: 1500, magazine: 6, feedSeconds: 8, changeSeconds: 120, connectedKw: 1, width: 2,
    description: 'Günstig und platzsparend. Er nimmt nur Stangen bis 1,5 m: Die 3-m-Stangen werden vorher an der Bandsäge halbiert.',
  },
  {
    id: 'SL65', name: 'Lademeister SL 65', price: 24500, minDiameter: 8, maxDiameter: 65, barLength: 3200, magazine: 10, feedSeconds: 6, changeSeconds: 60, connectedKw: 1.5, width: 3,
    description: 'Der Standard für die Serie: ganze 3-m-Stangen, zehn Stück im Magazin.',
  },
  {
    id: 'SL80', name: 'Lademeister SL 80 Pro', price: 33000, minDiameter: 10, maxDiameter: 80, barLength: 3200, magazine: 16, feedSeconds: 4, changeSeconds: 35, connectedKw: 1.5, width: 3,
    description: 'Großes Magazin und schneller Stangenwechsel: läuft am längsten ohne dich.',
  },
];

/** Teilefänger: fängt abgestochene Teile auf, statt sie in die Späne fallen zu lassen */
export const PARTS_CATCHER = {
  id: 'TF1',
  name: 'Teilefänger mit Schale',
  price: 2900,
  description: 'Schwenkt beim Abstechen unter das Teil und legt es in eine Kiste. Ohne ihn fällt das Teil in die Späne, und die Serie hält an.',
} as const;

/** Automation, die man schon sieht, aber noch nicht kaufen kann */
export const AUTOMATION_TEASERS: readonly { name: string; use: string; price: number; locked: string }[] = [
  { name: 'Späneförderer zum Nachrüsten', use: 'Späne laufen von selbst in den Container', price: 6000, locked: 'ab Kapitel 3' },
  { name: 'Werkzeugmessarm', use: 'vermisst Werkzeuge per Knopfdruck', price: 8000, locked: 'ab Kapitel 3' },
  { name: 'Messsteuerung', use: 'misst im Prozess und korrigiert den Verschleiß', price: 15000, locked: 'ab Kapitel 5' },
  { name: 'Beladeroboter mit Wendestation', use: 'belädt Futterteile und wendet für Seite 2', price: 90000, locked: 'ab Kapitel 4' },
];

export function findLoader(id: string | null | undefined): BarLoaderData | undefined {
  return BAR_LOADERS.find((l) => l.id === id);
}
