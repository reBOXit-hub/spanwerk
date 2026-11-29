/**
 * Werkstoffe (Konzept Abschnitt 7).
 * Schnittwerte und kc sind Spiel-Richtwerte zum Balancing, keine Freigabe für echte Maschinen.
 */
export interface MaterialData {
  id: string;
  /** Gruppe, z. B. „Vergütungsstahl“ */
  group: string;
  /** Kurzname, z. B. „C45“ */
  name: string;
  /** Werkstoffnummer oder Normbezeichnung */
  number: string;
  machinability: string;
  /** Richtwert vc mit Hartmetall in m/min [von, bis] */
  vcCarbide: readonly [number, number];
  /** Richtwert vc mit HSS in m/min, null = nicht geeignet */
  vcHss: readonly [number, number] | null;
  /** spezifische Schnittkraft kc in N/mm² (Spielwert) */
  kc: number;
  /** Dichte in g/cm³ */
  density: number;
  note: string;
}

export const MATERIALS: readonly MaterialData[] = [
  {
    id: '11SMnPb30',
    group: 'Automatenstahl',
    name: '11SMnPb30',
    number: '1.0718',
    machinability: 'sehr gut',
    vcCarbide: [200, 300],
    vcHss: [40, 60],
    kc: 1600,
    density: 7.85,
    note: 'Tutorial-Material, kurze Späne',
  },
  {
    id: 'S235JR',
    group: 'Baustahl',
    name: 'S235JR',
    number: '1.0038',
    machinability: 'gut',
    vcCarbide: [180, 260],
    vcHss: [30, 40],
    kc: 1800,
    density: 7.85,
    note: 'günstig, neigt zu Fließspänen',
  },
  {
    id: 'C45',
    group: 'Vergütungsstahl',
    name: 'C45',
    number: '1.0503',
    machinability: 'mittel',
    vcCarbide: [150, 220],
    vcHss: [20, 30],
    kc: 2000,
    density: 7.85,
    note: 'häufigster Kundenwerkstoff',
  },
  {
    id: '42CrMo4',
    group: 'Vergütungsstahl',
    name: '42CrMo4',
    number: '1.7225',
    machinability: 'mittel bis schwer',
    vcCarbide: [120, 180],
    vcHss: [15, 20],
    kc: 2300,
    density: 7.72,
    note: 'höherer Werkzeugverschleiß',
  },
  {
    id: 'X5CrNi18-10',
    group: 'Edelstahl',
    name: 'X5CrNi18-10',
    number: '1.4301',
    machinability: 'schwer',
    vcCarbide: [120, 180],
    vcHss: [10, 15],
    kc: 2400,
    density: 7.9,
    note: 'verfestigt sich, lange Späne',
  },
  {
    id: 'EN-AW-2007',
    group: 'Automaten-Aluminium',
    name: 'EN AW-2007',
    number: 'EN AW-2007',
    machinability: 'sehr gut',
    vcCarbide: [300, 800],
    vcHss: [60, 120],
    kc: 800,
    density: 2.85,
    note: 'Aufbauschneide bei zu kleiner vc',
  },
  {
    id: 'EN-AW-6082',
    group: 'Aluminium',
    name: 'EN AW-6082',
    number: 'EN AW-6082',
    machinability: 'gut',
    vcCarbide: [300, 600],
    vcHss: [60, 100],
    kc: 850,
    density: 2.7,
    note: 'weich, Gratbildung',
  },
  {
    id: 'CuZn39Pb3',
    group: 'Messing',
    name: 'CuZn39Pb3',
    number: 'CW614N',
    machinability: 'sehr gut',
    vcCarbide: [200, 400],
    vcHss: [50, 100],
    kc: 800,
    density: 8.47,
    note: 'Serienliebling, Späne bringen Geld',
  },
  {
    id: 'POM-C',
    group: 'Kunststoff',
    name: 'POM-C',
    number: 'POM-C',
    machinability: 'gut',
    vcCarbide: [200, 400],
    vcHss: [100, 150],
    kc: 250,
    density: 1.41,
    note: 'Wärme, Grat, Maß ändert sich',
  },
  {
    id: 'Ti6Al4V',
    group: 'Titan',
    name: 'Ti6Al4V',
    number: '3.7165',
    machinability: 'sehr schwer',
    vcCarbide: [40, 80],
    vcHss: null,
    kc: 1700,
    density: 4.43,
    note: 'teuer, nur mit Kühlung, Endgame',
  },
];

/** Wie rau der Werkstoff beim Drehen wird (Faktor auf Ra, Spielwert) */
export const SURFACE_FACTORS: Readonly<Record<string, number>> = {
  '11SMnPb30': 1,
  S235JR: 1.35,
  C45: 1.15,
  '42CrMo4': 1.1,
  'X5CrNi18-10': 1.3,
  'EN-AW-2007': 0.95,
  'EN-AW-6082': 1.15,
  CuZn39Pb3: 0.85,
  'POM-C': 1.2,
  Ti6Al4V: 1.25,
};

/** Farbe der Späne je Werkstoff (Konzept Abschnitt 16); nicht genannte sind stahlfarben. */
export const CHIP_COLORS: Readonly<Record<string, string>> = {
  'EN-AW-2007': '#eef3f6',
  'EN-AW-6082': '#eef3f6',
  CuZn39Pb3: '#d4a73c',
  'POM-C': '#f4efe6',
  Ti6Al4V: '#9a86c8',
};

export function findMaterial(id: string): MaterialData | undefined {
  return MATERIALS.find((m) => m.id === id);
}
