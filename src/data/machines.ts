/**
 * Maschinen (Konzept Abschnitt 9). Für M1 nur die geerbte Startmaschine.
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
};

/** Spannbacken des Handspannfutters (Spielwerte): Länge in Z und radiale Höhe in mm */
export const JAWS = { length: 12, height: 4 } as const;

/** Dickeres Material steckt höchstens so tief im Futter (Backenbreite, mm) */
export const JAW_DEPTH = JAWS.length;

export const MACHINES: readonly MachineData[] = [BAUER_DL180];

export function findMachine(id: string | null): MachineData | undefined {
  return MACHINES.find((m) => m.id === id);
}
