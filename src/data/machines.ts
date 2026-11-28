/**
 * Maschinen (Konzept Abschnitt 9). Für M1 nur die geerbte Startmaschine.
 */
export interface MachineData {
  id: string;
  name: string;
  /** größter Drehdurchmesser in mm */
  maxDiameter: number;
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
  maxDiameter: 180,
  maxLength: 300,
  maxRpm: 3000,
  powerKw: 7.5,
  turretSlots: 8,
  rapidRate: 6000,
  toolChangeSeconds: 4,
};

/** Spannbacken des Handspannfutters (Spielwerte): Länge in Z und radiale Höhe in mm */
export const JAWS = { length: 12, height: 4 } as const;

export const MACHINES: readonly MachineData[] = [BAUER_DL180];
