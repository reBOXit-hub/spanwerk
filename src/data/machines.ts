/**
 * Maschinen (Konzept Abschnitt 9): die geerbte Startmaschine und das Angebot der Maschinenbörse.
 * Alle Namen sind erfunden.
 */
export interface MachineData {
  id: string;
  name: string;
  /** Kurzname für Aufträge und Tafeln */
  shortName: string;
  /** größter Drehdurchmesser in mm */
  maxDiameter: number;
  /** größter Durchmesser, den das Futter spannt, in mm */
  maxClampDiameter: number;
  /** Spindeldurchlass: Bis zu diesem Ø geht Material durch das Spindelrohr, in mm */
  spindleBore: number;
  /** größte Drehlänge in mm */
  maxLength: number;
  /** Höchstdrehzahl in 1/min */
  maxRpm: number;
  /** Spindelleistung in kW */
  powerKw: number;
  turretSlots: number;
  /** Eilganggeschwindigkeit je Achse in mm/min (Startwert fürs Balancing) */
  rapidRate: number;
  /** Dauer eines Werkzeugwechsels in s (Startwert fürs Balancing) */
  toolChangeSeconds: number;
  /** Baujahr */
  year: number;
  /** Kaufpreis in der Maschinenbörse (€); 0 = geerbt */
  price: number;
  /** Zustand beim Kauf (0 … 1) */
  condition: number;
  chuck: 'hand' | 'hydraulik';
  /** Späneförderer: Die Späne laufen von selbst in den Spänecontainer. */
  chipConveyor: boolean;
  /** Schnittstelle für einen Stangenlader */
  barFeederReady: boolean;
  /** Spänewanne ohne Förderer in kg */
  chipPan: number;
  /** Anschlussleistung in kW (für den Stromanschluss der Halle) */
  connectedKw: number;
  /** Stellfläche in Kacheln */
  tiles: { width: number; height: number };
  /** Bild in der Werkstatt */
  sprite: string;
  /** Kurzbeschreibung für die Maschinenbörse */
  description: string;
}

/** Maschine, die man in der Maschinenbörse schon sieht, aber noch nicht kaufen kann */
export interface MachineTeaser {
  name: string;
  features: string;
  size: string;
  price: number;
  /** warum noch nicht */
  locked: string;
}

export const BAUER_DL180: MachineData = {
  id: 'BAUER_DL180',
  name: 'Bauer DL 180 (Bj. 1994)',
  shortName: 'Bauer DL 180',
  maxDiameter: 180,
  maxClampDiameter: 160,
  spindleBore: 45,
  maxLength: 300,
  maxRpm: 3000,
  powerKw: 7.5,
  turretSlots: 8,
  rapidRate: 6000,
  toolChangeSeconds: 4,
  year: 1994,
  price: 0,
  condition: 1,
  chuck: 'hand',
  chipConveyor: false,
  barFeederReady: false,
  chipPan: 25,
  connectedKw: 11,
  tiles: { width: 4, height: 2 },
  sprite: 'ws-drehmaschine',
  description: 'Die alte Maschine aus der Garage: Handspannfutter, Tür von Hand, kein Späneförderer.',
};

/** Gebrauchte große Schwester der DL 180, nachgerüstet für einen Stangenlader */
export const BAUER_DL200: MachineData = {
  id: 'BAUER_DL200',
  name: 'Bauer DL 200 (Bj. 2003)',
  shortName: 'Bauer DL 200',
  maxDiameter: 200,
  maxClampDiameter: 175,
  spindleBore: 51,
  maxLength: 350,
  maxRpm: 3500,
  powerKw: 9,
  turretSlots: 8,
  rapidRate: 8000,
  toolChangeSeconds: 3.5,
  year: 2003,
  price: 21500,
  condition: 0.72,
  chuck: 'hydraulik',
  chipConveyor: false,
  barFeederReady: true,
  chipPan: 30,
  connectedKw: 13,
  tiles: { width: 4, height: 2 },
  sprite: 'ws-dl200',
  description: 'Günstig und robust wie die DL 180, mit Hydraulikfutter und nachgerüsteter Stangenlader-Schnittstelle. Kein Späneförderer: Die Wanne fasst 30 kg.',
};

/** Kleine, schnelle Maschine für kleine Teile */
export const HANSE_HT160: MachineData = {
  id: 'HANSE_HT160',
  name: 'Hanse Turn 160 (Bj. 2014)',
  shortName: 'Hanse Turn 160',
  maxDiameter: 160,
  maxClampDiameter: 140,
  spindleBore: 42,
  maxLength: 250,
  maxRpm: 5000,
  powerKw: 11,
  turretSlots: 10,
  rapidRate: 15000,
  toolChangeSeconds: 1.2,
  year: 2014,
  price: 31500,
  condition: 0.9,
  chuck: 'hydraulik',
  chipConveyor: true,
  barFeederReady: true,
  chipPan: 40,
  connectedKw: 15,
  tiles: { width: 4, height: 2 },
  sprite: 'ws-ht160',
  description: 'Kompakt, schnell und gut in Schuss, mit Späneförderer. Der kleine Spindeldurchlass (Ø 42) und die kurze Drehlänge passen zu kleinen Serienteilen.',
};

/** Der Klassiker für die Serie: groß, kräftig, mit Späneförderer */
export const KRAFT_TC250: MachineData = {
  id: 'KRAFT_TC250',
  name: 'Kraft TC 250 (Bj. 2009)',
  shortName: 'Kraft TC 250',
  maxDiameter: 250,
  maxClampDiameter: 220,
  spindleBore: 65,
  maxLength: 500,
  maxRpm: 4500,
  powerKw: 15,
  turretSlots: 12,
  rapidRate: 12000,
  toolChangeSeconds: 2,
  year: 2009,
  price: 38000,
  condition: 0.8,
  chuck: 'hydraulik',
  chipConveyor: true,
  barFeederReady: true,
  chipPan: 60,
  connectedKw: 22,
  tiles: { width: 5, height: 2 },
  sprite: 'ws-tc250',
  description: 'Kräftig, 12 Revolverplätze, Späneförderer und Stangenlader-Schnittstelle. Braucht Platz (5 Kacheln breit) und viel Strom.',
};

/** Spannbacken des Handspannfutters (Spielwerte): Länge in Z und radiale Höhe in mm */
export const JAWS = { length: 12, height: 4 } as const;

/** Dickeres Material steckt höchstens so tief im Futter (Backenbreite, mm) */
export const JAW_DEPTH = JAWS.length;

export const MACHINES: readonly MachineData[] = [BAUER_DL180, BAUER_DL200, HANSE_HT160, KRAFT_TC250];

/** Angebot der Maschinenbörse: jetzt zu haben */
export const MARKET_MACHINES: readonly MachineData[] = [BAUER_DL200, HANSE_HT160, KRAFT_TC250];

/** Schon zu sehen, aber noch zu teuer oder zu früh (Konzept Abschnitt 9) */
export const MACHINE_TEASERS: readonly MachineTeaser[] = [
  { name: 'Kraft TC 250 M', features: 'angetriebene Werkzeuge, C-Achse', size: 'Ø 250 × 500', price: 95000, locked: 'ab Kapitel 4' },
  { name: 'Kraft TC 250 MY', features: 'dazu Y-Achse für außermittiges Fräsen', size: 'Ø 250 × 500', price: 140000, locked: 'ab Kapitel 4' },
  { name: 'Duplex TT 65', features: 'Haupt- und Gegenspindel, Komplettbearbeitung', size: 'Ø 200 × 400', price: 280000, locked: 'Ende Kapitel 4' },
  { name: 'Kraft VMC 600', features: '3-Achs-Fräszentrum', size: '600 × 400 × 400', price: 120000, locked: 'später' },
];

export function findMachine(id: string | null): MachineData | undefined {
  return MACHINES.find((m) => m.id === id);
}
