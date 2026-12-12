/** Kunden (Konzept Abschnitt 5, alle Namen erfunden). */
export interface CustomerData {
  id: string;
  name: string;
  branch: string;
  /** Ansprechpartner, unterschreibt die E-Mails */
  contact: string;
  email: string;
  /** ab so vielen Punkten der Marktstellung kommen Anfragen */
  reputation: number;
  /** handgemachte Teile dieses Kunden */
  parts: readonly string[];
  /** Schwierigkeiten für erzeugte Teile [von, bis] */
  levels: readonly [number, number];
  quantity: readonly [number, number];
  /** Anfang der E-Mail */
  greetings: readonly string[];
  /** fragt nur Serien an (erst, wenn die Werkstatt Stangenlader und Teilefänger hat) */
  seriesOnly?: boolean;
}

export const CUSTOMERS: readonly CustomerData[] = [
  {
    id: 'brinkmann',
    name: 'Hof Brinkmann',
    branch: 'Landwirtschaft',
    contact: 'Hanne Brinkmann',
    email: 'hof@brinkmann.example',
    reputation: 0,
    parts: ['hb-0008', 'hb-0017', 'hb-0042', 'hb-0021', 'hb-0033', 'hb-0056', 'hb-0063', 'hb-0071', 'hb-0079', 'hb-0085', 'hb-0090'],
    levels: [1, 2],
    quantity: [1, 5],
    greetings: [
      'Moin! Der Trecker steht, und ohne das Teil geht hier nichts weiter.',
      'Moin, wir brauchen Nachschub für die Anhänger. Schön muss es nicht sein, halten muss es.',
      'Moin, der alte Bolzen ist hin. Kannst du den nachmachen?',
      'Moin, vor der Ernte richten wir die Maschinen her. Dafür fehlt uns noch etwas.',
    ],
  },
  {
    id: 'tornow',
    name: 'Tischlerei Tornow',
    branch: 'Möbel und Innenausbau',
    contact: 'Bernd Tornow',
    email: 'werkstatt@tornow.example',
    reputation: 0,
    parts: ['tt-1004', 'tt-1011', 'tt-1018', 'tt-1025', 'tt-1032', 'tt-1040', 'tt-1047', 'tt-1054', 'tt-1061', 'tt-1068'],
    levels: [1, 2],
    quantity: [2, 6],
    greetings: [
      'Guten Tag, für einen Einbauschrank brauchen wir ein paar Drehteile aus Metall.',
      'Guten Tag, unsere alten Vorrichtungen sind abgenutzt. Könnten Sie uns Ersatz drehen?',
      'Hallo, ein Kunde hat eine Sonderanfertigung bestellt, und im Handel gibt es das Teil nicht.',
    ],
  },
  {
    id: 'lindqvist',
    name: 'Spielplatzbau Lindqvist',
    branch: 'Spielgeräte',
    contact: 'Maja Lindqvist',
    email: 'bau@lindqvist.example',
    reputation: 0,
    parts: ['sl-201', 'sl-208', 'sl-214', 'sl-219', 'sl-226', 'sl-232', 'sl-241', 'sl-248'],
    levels: [1, 2],
    quantity: [2, 6],
    greetings: [
      'Hej! Für ein neues Klettergerüst fehlen uns noch Verbindungsteile.',
      'Hallo, die Prüfung hat ein paar ausgeschlagene Teile gefunden. Wir brauchen Ersatz, bevor wieder Kinder darauf spielen.',
      'Hallo, wir bauen gerade eine Seilbahn und könnten saubere Drehteile gebrauchen.',
    ],
  },
  {
    id: 'haaken',
    name: 'Bootswerft Haaken',
    branch: 'Bootsbau',
    contact: 'Ove Haaken',
    email: 'werft@haaken.example',
    reputation: 0.4,
    parts: ['bw-055', 'bw-061', 'bw-068', 'bw-074', 'bw-081', 'bw-090'],
    levels: [2, 3],
    quantity: [2, 5],
    greetings: [
      'Ahoi! Für eine Restaurierung brauchen wir Beschläge, die es so nicht mehr gibt.',
      'Moin, vor dem Saisonstart müssen die Boote klar sein. Dabei fehlt uns noch ein Teil.',
      'Moin, das Original ist durchgerostet. Aus Aluminium hält es hoffentlich länger.',
    ],
  },
  {
    id: 'kettenblatt',
    name: 'Radladen Kettenblatt',
    branch: 'Fahrradwerkstatt',
    contact: 'Jona Kettler',
    email: 'werkstatt@kettenblatt.example',
    reputation: 1,
    parts: ['kb-0110', 'kb-0123', 'kb-0131', 'kb-0142', 'kb-0150'],
    levels: [2, 3],
    quantity: [2, 6],
    greetings: [
      'Hi! Für ein Custom-Rad bräuchten wir saubere Drehteile, gern mit schöner Oberfläche.',
      'Hi, uns gehen die Distanzstücke aus. Kriegst du das bis zum Termin hin?',
      'Hi, wir restaurieren gerade einen Klassiker, und das Teil gibt es nirgends mehr.',
    ],
  },
  {
    id: 'spur1',
    name: 'Modellbahnclub Spur 1',
    branch: 'Hobby',
    contact: 'Ortrun Weichert',
    email: 'vorstand@spur1-club.example',
    reputation: 1,
    parts: ['sm-0301', 'sm-0307', 'sm-0315', 'sm-0322'],
    levels: [3, 3],
    quantity: [2, 8],
    greetings: [
      'Liebe Werkstatt, unser neues Modell braucht feine Messingteile. Auf saubere Kanten legen wir Wert!',
      'Guten Tag, für die Ausstellung fehlen uns noch ein paar Kleinteile.',
      'Guten Tag, unsere Lokgruppe hat wieder etwas gezeichnet. Trauen Sie sich das zu?',
    ],
  },
  {
    id: 'kupferkessel',
    name: 'Hausbrauerei Kupferkessel',
    branch: 'Brauerei',
    contact: 'Severin Maltz',
    email: 'technik@kupferkessel.example',
    reputation: 1.4,
    parts: ['hk-31', 'hk-37', 'hk-42'],
    levels: [2, 3],
    quantity: [2, 6],
    greetings: [
      'Grüß Gott, an der Zapfanlage ist ein Teil ausgeleiert. Könnten Sie es aus Messing nachdrehen?',
      'Grüß Gott, wir bauen einen zweiten Sudkessel auf und brauchen passende Anschlussteile.',
      'Grüß Gott, der Hersteller der alten Anlage existiert nicht mehr. Wir hoffen auf Sie.',
    ],
  },
  {
    id: 'reinholz',
    name: 'Orgelbau Reinholz',
    branch: 'Musikinstrumente',
    contact: 'Cosima Reinholz',
    email: 'orgelbau@reinholz.example',
    reputation: 2,
    parts: ['ow-11', 'ow-14', 'ow-19'],
    levels: [3, 4],
    quantity: [3, 8],
    greetings: [
      'Sehr geehrte Werkstatt, für eine Orgel von 1904 brauchen wir Ersatzteile mit feiner Oberfläche.',
      'Guten Tag, die Mechanik soll wieder leise laufen. Die Passungen sind uns deshalb wichtig.',
      'Guten Tag, wir hören nur Gutes von Ihnen. Könnten Sie uns diese Teile fertigen?',
    ],
  },
  {
    id: 'sievers',
    name: 'Pumpen-Sievers',
    branch: 'Pumpen und Wassertechnik',
    contact: 'Thies Sievers',
    email: 'einkauf@pumpen-sievers.example',
    reputation: 2,
    parts: ['ps-708', 'ps-715', 'ps-722', 'ps-730'],
    levels: [3, 4],
    quantity: [3, 8],
    greetings: [
      'Guten Tag, im Rahmen einer Instandsetzung benötigen wir Drehteile nach Zeichnung.',
      'Guten Tag, unser Lieferant ist ausgefallen. Können Sie kurzfristig einspringen?',
      'Guten Tag, bitte beachten Sie die Passungen, die Teile laufen in Wälzlagern.',
    ],
  },
  {
    id: 'obermaier',
    name: 'Fördertechnik Obermaier',
    branch: 'Förderanlagen',
    contact: 'Veronika Obermaier',
    email: 'beschaffung@obermaier.example',
    reputation: 3.5,
    parts: ['fo-3301', 'fo-3312', 'fo-3320'],
    levels: [4, 5],
    quantity: [4, 10],
    greetings: [
      'Sehr geehrte Damen und Herren, für eine Kundenanlage benötigen wir die folgenden Teile.',
      'Guten Tag, wir suchen einen zuverlässigen Fertiger für unsere Ersatzteilversorgung.',
      'Guten Tag, eine Förderstrecke steht still. Wir sind auf pünktliche Lieferung angewiesen.',
    ],
  },
  {
    id: 'kornelsen',
    name: 'Hydraulik Kornelsen',
    branch: 'Hydraulikzylinder',
    contact: 'Jens Kornelsen',
    email: 'einkauf@kornelsen.example',
    reputation: 2,
    parts: ['kh-0250', 'kh-0262'],
    levels: [1, 2],
    quantity: [100, 300],
    greetings: [
      'Guten Tag, Ihr Name fiel bei uns schon öfter, wenn es um saubere Drehteile ging.',
      'Guten Tag, die nächste Charge Zylinder ist eingeplant. Dafür brauchen wir wieder Teile in Serie.',
    ],
    seriesOnly: true,
  },
];

export function findCustomer(id: string): CustomerData | undefined {
  return CUSTOMERS.find((c) => c.id === id);
}
