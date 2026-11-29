import type { DamageLevel } from '../data/setupCosts';
import { BREAKDOWN_RATE, CONDITION_LOW, COOLANT_FILL, COOLANT_HOURS, COOLANT_LOW, COOLANT_ROUGHNESS, COOLANT_WEAR, CRASH_CONDITION, SERVICE, SERVICE_HOURS, START_UPKEEP } from '../data/upkeep';

/** Maschinenpflege: Kühlschmierstoff (KSS), Maschinenzustand und Störungen. */
export interface Upkeep {
  /** Füllstand des KSS 0 … 1 */
  coolant: number;
  /** Maschinenzustand 0 … 1 */
  condition: number;
  /** Störung: Die Maschine steht, bis sie behoben ist */
  broken: boolean;
}

export function createUpkeep(): Upkeep {
  return { ...START_UPKEEP, broken: false };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Wie schlecht gekühlt wird: 0 = gut, 1 = Tank leer */
function coolantLack(coolant: number): number {
  return clamp01((COOLANT_LOW - coolant) / COOLANT_LOW);
}

/** Faktor auf den Werkzeugverschleiß */
export function coolantWear(coolant: number): number {
  return 1 + (COOLANT_WEAR - 1) * coolantLack(coolant);
}

/** Faktor auf die Rauheit */
export function coolantRoughness(coolant: number): number {
  return 1 + (COOLANT_ROUGHNESS - 1) * coolantLack(coolant);
}

/** Erwartete Ausfälle je Maschinenstunde */
export function breakdownRate(condition: number): number {
  if (condition >= CONDITION_LOW) return 0;
  return BREAKDOWN_RATE.min + (BREAKDOWN_RATE.max - BREAKDOWN_RATE.min) * clamp01((CONDITION_LOW - condition) / CONDITION_LOW);
}

/** Maschinenzeit verbrauchen. true = dabei ist eine Störung aufgetreten. */
export function consume(upkeep: Upkeep, minutes: number, random: () => number): boolean {
  if (minutes <= 0) return false;
  const hours = minutes / 60;
  upkeep.coolant = clamp01(upkeep.coolant - hours / COOLANT_HOURS);
  upkeep.condition = clamp01(upkeep.condition - hours / SERVICE_HOURS);
  const rate = breakdownRate(upkeep.condition);
  if (rate === 0 || upkeep.broken) return false;
  upkeep.broken = random() < 1 - Math.exp(-rate * hours);
  return upkeep.broken;
}

export function crashDamage(upkeep: Upkeep, level: DamageLevel): void {
  upkeep.condition = clamp01(upkeep.condition - CRASH_CONDITION[level]);
}

/** Preise richten sich danach, wie viel fehlt (ganze Euro) */
export function coolantPrice(upkeep: Upkeep): number {
  return Math.max(0, Math.ceil(COOLANT_FILL.euros * (1 - upkeep.coolant) - 1e-9));
}

export function servicePrice(upkeep: Upkeep): number {
  return Math.max(0, Math.ceil(SERVICE.euros * (1 - upkeep.condition) - 1e-9));
}
