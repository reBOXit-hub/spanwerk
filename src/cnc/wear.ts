import type { MaterialData } from '../data/materials';
import type { CuttingMaterial } from '../data/tools';

/**
 * Werkzeugverschleiß (Konzept Abschnitt 8 „Verschleiß“).
 *
 * Standzeit nach der vereinfachten Taylor-Gleichung T = (C / vc)^(1/n):
 * T in min, vc in m/min, C und n hängen von Werkstoff und Schneidstoff ab.
 * Verschleiß wächst je Schnittminute um 1 / T. Bei 100 % ist die Schneide verbraucht.
 *
 * Verbucht wird der Verschleiß erst beim echten Bearbeiten an der Maschine (ab M3),
 * nicht in der Simulation.
 */

/** Taylor-Exponent n je Schneidstoff (Hartmetall etwa 0,25 laut Konzept; HSS deutlich kleiner) */
export const TAYLOR_N: Record<CuttingMaterial, number> = { HM: 0.25, HSS: 0.125 };
/** Standzeit in min bei der mittleren Richt-Schnittgeschwindigkeit des Werkstoffs (Spielwert) */
export const REFERENCE_LIFE: Record<CuttingMaterial, number> = { HM: 15, HSS: 30 };
/** So viel wächst der Durchmesser bei vollem Verschleiß (Spielwert, mm am Ø) */
export const DIAMETER_DRIFT_AT_END = 0.06;
/** Ab diesem Verschleiß warnt die Steuerung */
export const WEAR_WARNING = 0.8;

export interface TaylorConstants {
  C: number;
  n: number;
}

/**
 * Standzeit: T = (C / vc)^(1/n)
 * @param vc Schnittgeschwindigkeit in m/min
 * @returns Standzeit T in min
 */
export function taylorToolLife(vc: number, constants: TaylorConstants): number {
  return (constants.C / vc) ** (1 / constants.n);
}

/**
 * C und n für Werkstoff und Schneidstoff. C ist so gewählt, dass die Schneide in der
 * Mitte des Richtwertbereichs die Referenz-Standzeit erreicht: C = vc_mitte · T_ref^n.
 * null, wenn der Schneidstoff für den Werkstoff nicht geeignet ist (z. B. HSS in Titan).
 */
export function taylorConstants(material: MaterialData, cuttingMaterial: CuttingMaterial): TaylorConstants | null {
  const range = cuttingMaterial === 'HM' ? material.vcCarbide : material.vcHss;
  if (!range) return null;
  const n = TAYLOR_N[cuttingMaterial];
  const vcMid = (range[0] + range[1]) / 2;
  return { C: vcMid * REFERENCE_LIFE[cuttingMaterial] ** n, n };
}

/** Verschleißzuwachs (Anteil der Standzeit) für eine Schnittzeit bei vc. */
export function wearIncrement(minutes: number, vc: number, constants: TaylorConstants): number {
  if (minutes <= 0 || vc <= 0) return 0;
  return minutes / taylorToolLife(vc, constants);
}

export interface WearingTool {
  /** verbrauchte Standzeit 0 … 1 */
  wear: number;
  cuttingMinutes: number;
  /** Verschleißkorrektur ΔX (Durchmesser) in mm */
  wearX: number;
}

/** Schneide nach einem Schnitt: Schnittzeit und Verschleiß addieren. */
export function applyCutting<T extends WearingTool>(tool: T, minutes: number, vc: number, constants: TaylorConstants): T {
  return {
    ...tool,
    cuttingMinutes: tool.cuttingMinutes + Math.max(0, minutes),
    wear: tool.wear + wearIncrement(minutes, vc, constants),
  };
}

/** Maßwanderung durch Verschleiß: Außendurchmesser werden dicker (mm am Ø). */
export function diameterDrift(wear: number): number {
  return Math.min(1, Math.max(0, wear)) * DIAMETER_DRIFT_AT_END;
}

/** Wirksame Änderung des Außendurchmessers: Verschleiß plus eingetragene Korrektur ΔX. */
export function effectiveDiameterOffset(tool: WearingTool): number {
  return diameterDrift(tool.wear) + tool.wearX;
}

export type WearState = 'gut' | 'warnung' | 'verbraucht';

export function wearState(wear: number): WearState {
  if (wear >= 1) return 'verbraucht';
  if (wear >= WEAR_WARNING) return 'warnung';
  return 'gut';
}
