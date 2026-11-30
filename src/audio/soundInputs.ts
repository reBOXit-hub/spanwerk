/**
 * Alles, wovon ein Maschinengeräusch abhängen kann. Wer ein neues Geräusch braucht (anderer Zyklus,
 * andere Maschine), nimmt diese Werte in den Kennlinien oder ergänzt hier einen neuen.
 */
export interface SoundInputs {
  /** Drehzahl in 1/min, läuft hörbar hoch und aus */
  rpm: number;
  /** Beschleunigung der Spindel 0 … 1 (Hochlaufen) */
  spinUp: number;
  /** Bremsen der Spindel 0 … 1 */
  spinDown: number;
  /** Schnittleistung geteilt durch Maschinenleistung */
  power: number;
  /** Auslastung der Schneide, 1 = Grenze */
  load: number;
  /** Schneide im Material 0 … 1 */
  cutting: number;
  /** Schnitttiefe in mm */
  depth: number;
  /** Vorschub in mm/U */
  feed: number;
  /** Spanquerschnitt ap · f in mm² */
  chipArea: number;
  /** Schnittgeschwindigkeit in m/min */
  speed: number;
  /** vc geteilt durch den oberen Richtwert */
  speedShare: number;
  /** Durchmesser an der Schneide in mm */
  diameter: number;
  /** Verschleiß 0 … 1 */
  wear: number;
  /** Rattern 0 … 1 */
  chatter: number;
  /** Werkstoff: heller Klang 0 … 1 */
  bright: number;
  /** Werkstoff: rauer Klang 0 … 1 */
  rough: number;
  /** Kreischen 0 … 1 */
  squeal: number;
  /** kurze Späne, die knistern 0 … 1 */
  crumble: number;
  /** lange Späne, die zischen 0 … 1 */
  stringy: number;
  /** Verfahrgeschwindigkeit in mm/min */
  axis: number;
  /** Eilgang 0 … 1 */
  rapid: number;
  /** Kühlmittel läuft 0 … 1 */
  coolant: number;
  /** Füllstand 0 … 1 */
  coolantLevel: number;
  /** Maschinenzustand 0 … 1 */
  condition: number;
  /** eingeschaltet 0 … 1 (Lüfter, Hydraulik) */
  on: number;
  /** Revolver dreht 0 … 1 */
  turret: number;
}

export type SoundInput = keyof SoundInputs;

export function silentInputs(): SoundInputs {
  return {
    rpm: 0, spinUp: 0, spinDown: 0, power: 0, load: 0, cutting: 0, depth: 0, feed: 0, chipArea: 0, speed: 0, speedShare: 0, diameter: 0, wear: 0, chatter: 0,
    bright: 0.5, rough: 0.5, squeal: 0, crumble: 0, stringy: 0, axis: 0, rapid: 0, coolant: 0, coolantLevel: 1, condition: 1, on: 0, turret: 0,
  };
}
