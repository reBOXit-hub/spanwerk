import { findMaterial } from '../data/materials';
import {
  BAR_LENGTH,
  BLANK_LENGTH,
  CUT_FEE,
  DELIVERIES,
  DIAMETERS,
  MATERIAL_PRICES,
  MIN_REMNANT,
  RACK_CAPACITY,
  SAW_KERF,
  SAW_MINUTES,
  type DeliveryMode,
} from '../data/prices';
import { createRandom, pick } from './random';

/** Materiallager: Stangen und gesägte Scheiben (Konzept Abschnitt 7). Maße in mm, Preise in €. */
export type StockForm = 'stange' | 'scheibe';

export interface StockItem {
  id: number;
  materialId: string;
  diameter: number;
  form: StockForm;
  /** Länge eines Stücks */
  length: number;
  count: number;
}

export interface Delivery {
  materialId: string;
  diameter: number;
  form: StockForm;
  length: number;
  count: number;
  /** Tag, an dem morgens geliefert wird */
  day: number;
}

export interface MaterialQuery {
  materialId: string;
  diameter: number;
  form: StockForm;
  /** nur Scheiben; Stangen haben immer die Handelslänge */
  length: number;
  count: number;
  mode: DeliveryMode;
}

export interface MaterialOffer {
  kgEach: number;
  kgTotal: number;
  priceEach: number;
  total: number;
  /** Grund, warum so nicht bestellt werden kann */
  problem: string | null;
}

export type StoreResult = { ok: true; message: string } | { ok: false; message: string };

const cents = (v: number) => Math.round(v * 100) / 100;

/** Gewicht eines Rundstücks in kg: m = π/4 · d² · L · ρ (d und L in mm, ρ in g/cm³) */
export function roundMass(diameter: number, length: number, density: number): number {
  return ((Math.PI / 4) * diameter * diameter * length * density) / 1e6;
}

export class MaterialStore {
  items: StockItem[] = [];
  deliveries: Delivery[] = [];
  private nextId = 1;

  constructor(saved?: { items: readonly StockItem[]; deliveries: readonly Delivery[] }) {
    if (!saved) return;
    this.items = saved.items.map((i) => ({ ...i }));
    this.deliveries = saved.deliveries.map((d) => ({ ...d }));
    this.nextId = Math.max(0, ...this.items.map((i) => i.id)) + 1;
  }

  // ------------------------------------------------------------ Bestand

  add(materialId: string, diameter: number, form: StockForm, length: number, count = 1): void {
    if (count <= 0) return;
    const same = this.items.find((i) => i.materialId === materialId && i.diameter === diameter && i.form === form && i.length === length);
    if (same) same.count += count;
    else this.items.push({ id: this.nextId++, materialId, diameter, form, length, count });
  }

  private take(item: StockItem, count: number): void {
    item.count -= count;
    if (item.count <= 0) this.items = this.items.filter((i) => i !== item);
  }

  get barCount(): number {
    return this.items.filter((i) => i.form === 'stange').reduce((sum, i) => sum + i.count, 0);
  }

  /** Stangenplätze, die durch Lager und unterwegs befindliche Ware belegt sind */
  private get barsExpected(): number {
    return this.barCount + this.deliveries.filter((d) => d.form === 'stange').reduce((sum, d) => sum + d.count, 0);
  }

  /** Bestand nach Werkstoff, Durchmesser und Länge sortiert; Suchtext trifft Name, Nummer und Durchmesser. */
  search(text: string): StockItem[] {
    return this.items
      .filter((i) => matchesMaterial(i.materialId, i.diameter, text))
      .sort((a, b) => a.materialId.localeCompare(b.materialId) || a.diameter - b.diameter || a.form.localeCompare(b.form) || b.length - a.length);
  }

  // ------------------------------------------------------------ Sägen

  /** So viele Scheiben dieser Länge gibt eine Stange her (je Schnitt 2 mm Verlust) */
  piecesPerBar(barLength: number, length: number): number {
    if (length <= 0) return 0;
    // der letzte Schnitt entfällt, wenn der Rest genau aufgeht
    return Math.floor((barLength + SAW_KERF) / (length + SAW_KERF));
  }

  /** Von einer Stange Scheiben absägen. Der Rest bleibt ab 100 mm im Lager. */
  saw(itemId: number, length: number, count: number): StoreResult & { minutes?: number } {
    const item = this.items.find((i) => i.id === itemId && i.form === 'stange');
    if (!item) return { ok: false, message: 'Diese Stange gibt es nicht mehr.' };
    if (!Number.isFinite(length) || length < BLANK_LENGTH.min || length > BLANK_LENGTH.max) {
      return { ok: false, message: `Die Scheibe muss ${BLANK_LENGTH.min} bis ${BLANK_LENGTH.max} mm lang sein.` };
    }
    if (!Number.isInteger(count) || count < 1) return { ok: false, message: 'Die Stückzahl muss eine ganze Zahl ab 1 sein.' };
    const possible = this.piecesPerBar(item.length, length);
    if (count > possible) return { ok: false, message: `Aus einer Stange mit ${item.length} mm gehen höchstens ${possible} Stück.` };
    const rest = Math.max(0, Math.floor(item.length - count * (length + SAW_KERF)));
    const { materialId, diameter } = item;
    this.take(item, 1);
    this.add(materialId, diameter, 'scheibe', length, count);
    const keep = rest >= MIN_REMNANT;
    if (keep) this.add(materialId, diameter, 'stange', rest, 1);
    return {
      ok: true,
      minutes: count * SAW_MINUTES,
      message: `${count} × ${length} mm gesägt (${count * SAW_MINUTES} min). ${keep ? `Reststange ${rest} mm liegt wieder im Regal.` : `Der Rest (${rest} mm) ist Schrott.`}`,
    };
  }

  // ------------------------------------------------------------ Einkauf

  offer(q: MaterialQuery): MaterialOffer {
    const material = findMaterial(q.materialId);
    const length = q.form === 'stange' ? BAR_LENGTH : q.length;
    const none = (problem: string): MaterialOffer => ({ kgEach: 0, kgTotal: 0, priceEach: 0, total: 0, problem });
    if (!material || !DIAMETERS.includes(q.diameter)) return none('Das führt der Händler nicht.');
    if (!Number.isInteger(q.count) || q.count < 1 || q.count > 999) return none('Stückzahl: 1 bis 999.');
    if (q.form === 'scheibe' && (!Number.isFinite(length) || length < BLANK_LENGTH.min || length > BLANK_LENGTH.max)) {
      return none(`Scheiben gibt es von ${BLANK_LENGTH.min} bis ${BLANK_LENGTH.max} mm Länge.`);
    }
    const delivery = DELIVERIES[q.mode];
    const kgEach = roundMass(q.diameter, length, material.density);
    const kgTotal = kgEach * q.count;
    const kgPrice = MATERIAL_PRICES[q.materialId] ?? 3;
    const priceEach = cents((kgEach * kgPrice + (q.form === 'scheibe' ? CUT_FEE : 0)) * delivery.factor);
    let problem: string | null = null;
    if (kgTotal < delivery.minKg) problem = `Großmenge erst ab ${delivery.minKg} kg.`;
    else if (q.form === 'stange' && this.barsExpected + q.count > RACK_CAPACITY) {
      problem = `Das Stangenregal fasst ${RACK_CAPACITY} Stangen, ${Math.max(0, RACK_CAPACITY - this.barsExpected)} Plätze sind frei.`;
    }
    return { kgEach, kgTotal, priceEach, total: cents(priceEach * q.count), problem };
  }

  /** Bestellung aufnehmen (bezahlt wird im Spiel, siehe Game). */
  order(q: MaterialQuery, day: number): void {
    const length = q.form === 'stange' ? BAR_LENGTH : q.length;
    const days = DELIVERIES[q.mode].days;
    if (days === 0) this.add(q.materialId, q.diameter, q.form, length, q.count);
    else this.deliveries.push({ materialId: q.materialId, diameter: q.diameter, form: q.form, length, count: q.count, day: day + days });
  }

  /** Lieferungen, die bis zu diesem Tag angekommen sind, einlagern. */
  receive(day: number): Delivery[] {
    const arrived = this.deliveries.filter((d) => d.day <= day);
    this.deliveries = this.deliveries.filter((d) => d.day > day);
    for (const d of arrived) this.add(d.materialId, d.diameter, d.form, d.length, d.count);
    return arrived;
  }
}

/** Passt ein Suchtext („c45 30“) zu Werkstoff und Durchmesser? Alle Wörter müssen vorkommen. */
export function matchesMaterial(materialId: string, diameter: number | null, text: string): boolean {
  const m = findMaterial(materialId);
  if (!m) return false;
  const words = `${m.name} ${m.number} ${m.group}`.toLowerCase();
  return text
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => {
      const number = /^ø?(\d+)(mm)?$/.exec(word)?.[1];
      return words.includes(word) || (number !== undefined && diameter !== null && Number(number) === diameter);
    });
}

/** „11SMnPb30 Ø 25, Stange 3000 mm“ */
export function describeStock(i: { materialId: string; diameter: number; form: StockForm; length: number }): string {
  return `${findMaterial(i.materialId)?.name ?? i.materialId} Ø ${i.diameter}, ${i.form === 'stange' ? 'Stange' : 'Scheibe'} ${i.length} mm`;
}

/** Startbestand in der geerbten Garage: Reste und Stangen, zufällig, aber immer etwas zum Üben. */
export function createStartStock(seed: number): MaterialStore {
  const random = createRandom(seed);
  const store = new MaterialStore();
  // T2 und T3 brauchen Ø 25 aus Automatenstahl
  store.add('11SMnPb30', 25, 'stange', 1000 + Math.floor(random() * 10) * 100);
  const kinds = [
    ['11SMnPb30', 30], ['S235JR', 30], ['C45', 25], ['C45', 30], ['C45', 40], ['EN-AW-6082', 25], ['EN-AW-6082', 30],
  ] as const;
  const used = new Set<string>();
  while (used.size < 3) {
    const [materialId, diameter] = pick(random, kinds);
    if (used.has(`${materialId}${diameter}`)) continue;
    used.add(`${materialId}${diameter}`);
    store.add(materialId, diameter, 'stange', 600 + Math.floor(random() * 15) * 100);
  }
  store.add(pick(random, ['C45', 'S235JR']), 40, 'scheibe', 45, 2 + Math.floor(random() * 4));
  return store;
}
