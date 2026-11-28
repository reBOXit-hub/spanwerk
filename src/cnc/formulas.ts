/**
 * CNC-Formeln aus dem Konzept (Abschnitte 9 und 10.4).
 * Alle Einheiten stehen jeweils dabei; gerechnet wird in mm, m/min, 1/min und min.
 */

/**
 * Drehzahl aus der Schnittgeschwindigkeit: n = vc · 1000 / (π · d)
 * @param vc Schnittgeschwindigkeit in m/min
 * @param diameter Durchmesser in mm
 * @returns Drehzahl in 1/min
 */
export function spindleSpeed(vc: number, diameter: number): number {
  return (vc * 1000) / (Math.PI * diameter);
}

/**
 * Schnittgeschwindigkeit aus der Drehzahl (Umkehrung): vc = π · d · n / 1000
 * @returns vc in m/min
 */
export function cuttingSpeed(n: number, diameter: number): number {
  return (Math.PI * diameter * n) / 1000;
}

/**
 * Hauptzeit je Schnitt: th = L / (n · f)
 * @param length Vorschubweg L in mm
 * @param n Drehzahl in 1/min
 * @param feed Vorschub f in mm/U
 * @returns Zeit in min
 */
export function mainTime(length: number, n: number, feed: number): number {
  return length / (n * feed);
}

/**
 * Theoretische Rautiefe: Rt ≈ f² / (8 · rε) · 1000
 * @param feed Vorschub f in mm/U
 * @param noseRadius Eckenradius rε in mm
 * @returns Rt in µm
 */
export function theoreticalRoughness(feed: number, noseRadius: number): number {
  return ((feed * feed) / (8 * noseRadius)) * 1000;
}

/**
 * Schnittleistung: Pc = ap · f · vc · kc / 60 000
 * @param ap Schnitttiefe in mm
 * @param feed Vorschub in mm/U
 * @param vc Schnittgeschwindigkeit in m/min
 * @param kc spezifische Schnittkraft in N/mm²
 * @returns Pc in kW
 */
export function cuttingPower(ap: number, feed: number, vc: number, kc: number): number {
  return (ap * feed * vc * kc) / 60000;
}
