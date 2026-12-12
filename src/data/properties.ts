/**
 * Gewerbeimmobilien (Konzept Abschnitt 13). Die Garage gehört Heinz; die drei kleinen Hallen verkauft
 * Lindental Gewerbeimmobilien, die Tochter der Hausbank. Größere Hallen sind schon zu sehen, aber
 * für den Anfang zu teuer. Alle Namen und Adressen sind erfunden.
 */
export interface PropertyData {
  id: string;
  name: string;
  /** Bodenfläche in Kacheln (die Wand kommt oben dazu) */
  width: number;
  height: number;
  /** Stromanschluss in kW: begrenzt, wie viele Maschinen laufen dürfen */
  connectedKw: number;
  /** Nebenkosten je Arbeitstag (Strom-Grundpreis, Heizung, Grundsteuer, Versicherung) in € */
  dailyCost: number;
  /** Kaufpreis in € (0 = Heinz' Garage) */
  price: number;
  year: number;
  description: string;
}

export const GARAGE_PROPERTY: PropertyData = {
  id: 'garage', name: 'Garage am Feldrain', width: 10, height: 8, connectedKw: 16, dailyCost: 0, price: 0, year: 1971,
  description: 'Heinz’ alte Garage. Platz und Strom reichen für genau eine Maschine.',
};

export const PROPERTIES: readonly PropertyData[] = [
  GARAGE_PROPERTY,
  {
    id: 'muehlbach', name: 'Werkstatt Am Mühlbach 3', width: 14, height: 8, connectedKw: 40, dailyCost: 22, price: 89000, year: 1978,
    description: 'Alte Schlosserei mit Charme und knarzendem Tor. Am günstigsten, Strom für zwei Maschinen, aber eng.',
  },
  {
    id: 'linden', name: 'Gewerbehof Lindenstraße 7', width: 16, height: 8, connectedKw: 55, dailyCost: 31, price: 124000, year: 1996,
    description: 'Ordentliche Halle im Gewerbehof: Platz und Strom für drei Maschinen.',
  },
  {
    id: 'industrie', name: 'Halle Industriering 12', width: 18, height: 8, connectedKw: 80, dailyCost: 44, price: 158000, year: 2011,
    description: 'Neue Halle am Ortsrand mit breitem Rolltor. Am teuersten, dafür viel Platz und Strom für später.',
  },
];

/** Größere Objekte, die man schon sieht (Konzept: kleine Halle, große Halle, Gewerbepark) */
export const PROPERTY_TEASERS: readonly { name: string; size: string; price: number; locked: string }[] = [
  { name: 'Halle Hafenkante 4', size: '24 × 16 Kacheln, 8 Maschinen', price: 385000, locked: 'ab Kapitel 3' },
  { name: 'Produktionshalle Nordfeld', size: '40 × 24 Kacheln, Messraum, Pausenraum', price: 1150000, locked: 'ab Kapitel 4' },
  { name: 'Gewerbepark Am Kanal', size: 'zwei Hallen und Hof, Roboterzellen', price: 2900000, locked: 'ab Kapitel 5' },
];

export function findProperty(id: string | null | undefined): PropertyData {
  return PROPERTIES.find((p) => p.id === id) ?? GARAGE_PROPERTY;
}
