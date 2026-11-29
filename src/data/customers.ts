/** Kunden (Konzept Abschnitt 5, alle Namen erfunden). */
export interface CustomerData {
  id: string;
  name: string;
  branch: string;
  /** Ansprechpartner, unterschreibt die E-Mails */
  contact: string;
  email: string;
  /** ab diesem Ruf kommen Anfragen */
  reputation: number;
  /** handgemachte Teile dieses Kunden */
  parts: readonly string[];
  /** Schwierigkeiten für erzeugte Teile [von, bis] */
  levels: readonly [number, number];
  quantity: readonly [number, number];
  /** Anfang der E-Mail */
  greetings: readonly string[];
}

export const CUSTOMERS: readonly CustomerData[] = [
  {
    id: 'brinkmann',
    name: 'Hof Brinkmann',
    branch: 'Landwirtschaft',
    contact: 'Hanne Brinkmann',
    email: 'hof@brinkmann.example',
    reputation: 0,
    parts: ['hb-0008', 'hb-0017', 'hb-0042'],
    levels: [1, 2],
    quantity: [1, 5],
    greetings: [
      'Moin! Der Trecker steht, und ohne das Teil geht hier nichts weiter.',
      'Moin, wir brauchen Nachschub für die Anhänger. Schön muss es nicht sein, halten muss es.',
      'Moin, der alte Bolzen ist hin. Kannst du den nachmachen?',
    ],
  },
  {
    id: 'kettenblatt',
    name: 'Radladen Kettenblatt',
    branch: 'Fahrradwerkstatt',
    contact: 'Jona Kettler',
    email: 'werkstatt@kettenblatt.example',
    reputation: 1,
    parts: ['kb-0110', 'kb-0123'],
    levels: [2, 3],
    quantity: [2, 6],
    greetings: ['Hi! Für ein Custom-Rad bräuchten wir saubere Drehteile, gern mit schöner Oberfläche.', 'Hi, uns gehen die Distanzstücke aus. Kriegst du das bis zum Termin hin?'],
  },
  {
    id: 'spur1',
    name: 'Modellbahnclub Spur 1',
    branch: 'Hobby',
    contact: 'Ortrun Weichert',
    email: 'vorstand@spur1-club.example',
    reputation: 1,
    parts: ['sm-0301'],
    levels: [3, 3],
    quantity: [2, 8],
    greetings: ['Liebe Werkstatt, unser neues Modell braucht feine Messingteile. Auf saubere Kanten legen wir Wert!', 'Guten Tag, für die Ausstellung fehlen uns noch ein paar Kleinteile.'],
  },
];

export function findCustomer(id: string): CustomerData | undefined {
  return CUSTOMERS.find((c) => c.id === id);
}
