import { findMaterial } from '../data/materials';
import { DEFAULT_SCRAP_PRICE, SCRAP_PRICES } from '../data/scrap';

/**
 * Spänecontainer und Schrottkiste (Konzept Abschnitt 14): Was beim Drehen abfällt, wird je Werkstoff
 * gesammelt und an den Schrotthändler verkauft. Reines TypeScript.
 */
export interface ScrapData {
  /** Späne je Werkstoff in kg */
  chips: Record<string, number>;
  /** Stückschrott (Reste, Ausschuss, abgetrennte Ringe) je Werkstoff in kg */
  scrap: Record<string, number>;
  /** insgesamt verkauft (€) */
  sold: number;
}

const round = (v: number) => Math.round(v * 1000) / 1000;

export function priceOf(materialId: string): { chips: number; scrap: number } {
  const group = findMaterial(materialId)?.group ?? '';
  return SCRAP_PRICES[group] ?? DEFAULT_SCRAP_PRICE;
}

export class ScrapYard {
  chips: Record<string, number>;
  scrap: Record<string, number>;
  sold: number;

  constructor(saved?: ScrapData | null) {
    this.chips = { ...(saved?.chips ?? {}) };
    this.scrap = { ...(saved?.scrap ?? {}) };
    this.sold = saved?.sold ?? 0;
  }

  addChips(materialId: string, kg: number): void {
    if (kg > 0) this.chips[materialId] = round((this.chips[materialId] ?? 0) + kg);
  }

  addScrap(materialId: string, kg: number): void {
    if (kg > 0) this.scrap[materialId] = round((this.scrap[materialId] ?? 0) + kg);
  }

  get chipKg(): number {
    return round(Object.values(this.chips).reduce((a, b) => a + b, 0));
  }

  get scrapKg(): number {
    return round(Object.values(this.scrap).reduce((a, b) => a + b, 0));
  }

  /** Zeilen je Werkstoff: kg und Wert */
  rows(): { materialId: string; chips: number; scrap: number; value: number }[] {
    const ids = [...new Set([...Object.keys(this.chips), ...Object.keys(this.scrap)])];
    return ids.map((id) => {
      const chips = this.chips[id] ?? 0;
      const scrap = this.scrap[id] ?? 0;
      const p = priceOf(id);
      return { materialId: id, chips, scrap, value: Math.round((chips * p.chips + scrap * p.scrap) * 100) / 100 };
    }).filter((r) => r.chips + r.scrap > 0.0005).sort((a, b) => b.value - a.value);
  }

  /** Gesamtwert in € */
  get value(): number {
    return Math.round(this.rows().reduce((sum, r) => sum + r.value, 0) * 100) / 100;
  }

  /** Alles abholen lassen; gibt den Erlös zurück */
  sellAll(): number {
    const value = this.value;
    this.chips = {};
    this.scrap = {};
    this.sold = Math.round((this.sold + value) * 100) / 100;
    return value;
  }

  save(): ScrapData {
    return { chips: { ...this.chips }, scrap: { ...this.scrap }, sold: this.sold };
  }
}
