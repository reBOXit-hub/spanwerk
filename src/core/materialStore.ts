import type { SavedProfile } from '../cnc/stock';
import { findMaterial } from '../data/materials';
import { BAR_FINISHES, finishesFor, finishOf, type BarFinish } from '../data/barFinishes';
import {
  BAR_LENGTH,
  BLANK_LENGTH,
  CUT_FEE,
  DELIVERIES,
  DIAMETERS,
  MATERIAL_PRICES,
  MIN_REMNANT,
  RACK_CAPACITY,
  RACK_LENGTH,
  SAW_KERF,
  SAW_MINUTES,
  type DeliveryMode,
} from '../data/prices';
import { createRandom, pick } from './random';

/**
 * Materiallager (Konzept Abschnitt 7): Rundmaterial in beliebigen Längen, von der 3-m-Stange bis zur
 * Scheibe. Jedes Stück lässt sich weiter zersägen. Maße in mm, Preise in €.
 */

export interface StockItem {
  id: number;
  materialId: string;
  diameter: number;
  /** Länge eines Stücks */
  length: number;
  count: number;
  /** schon bearbeitetes vorderes Ende (Rest aus der Maschine) */
  end?: SavedProfile;
  /** Lieferzustand der Oberfläche; fehlt bei älteren Spielständen (dann gewalzt) */
  finish?: BarFinish;
}

export interface Delivery {
  materialId: string;
  diameter: number;
  length: number;
  count: number;
  /** Tag, an dem morgens geliefert wird */
  day: number;
  finish?: BarFinish;
}

export interface MaterialQuery {
  materialId: string;
  diameter: number;
  /** Länge je Stück, höchstens die Handelslänge */
  length: number;
  count: number;
  mode: DeliveryMode;
  /** Lieferzustand; ohne Angabe gezogen */
  finish?: BarFinish;
}

/** Neu gekauftes Material ohne Angabe ist gezogen (der übliche Lieferzustand für Drehteile) */
export const DEFAULT_FINISH: BarFinish = 'gezogen';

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

  add(materialId: string, diameter: number, length: number, count = 1, end?: SavedProfile, finish: BarFinish = DEFAULT_FINISH): void {
    if (count <= 0) return;
    if (end) {
      this.items.push({ id: this.nextId++, materialId, diameter, length, count, end, finish });
      return;
    }
    const same = this.items.find((i) => i.materialId === materialId && i.diameter === diameter && i.length === length && !i.end && finishOf(i.finish) === finish);
    if (same) same.count += count;
    else this.items.push({ id: this.nextId++, materialId, diameter, length, count, finish });
  }

  private take(item: StockItem, count: number): void {
    item.count -= count;
    if (item.count <= 0) this.items = this.items.filter((i) => i !== item);
  }

  /** Stücke für einen Auftrag herausnehmen */
  withdraw(itemId: number, count: number): StockItem | null {
    const item = this.items.find((i) => i.id === itemId);
    if (!item || !Number.isInteger(count) || count < 1 || count > item.count) return null;
    const taken = { ...item, count };
    this.take(item, count);
    return taken;
  }

  /** lange Stücke, die einen Platz im Regal brauchen */
  get rackCount(): number {
    return this.items.filter((i) => i.length >= RACK_LENGTH).reduce((sum, i) => sum + i.count, 0);
  }

  /** Regalplätze, die durch Lager und unterwegs befindliche Ware belegt sind */
  private get rackExpected(): number {
    return this.rackCount + this.deliveries.filter((d) => d.length >= RACK_LENGTH).reduce((sum, d) => sum + d.count, 0);
  }

  /** Bestand nach Werkstoff, Durchmesser und Länge sortiert; Suchtext trifft Name, Nummer und Durchmesser. */
  search(text: string): StockItem[] {
    return this.items
      .filter((i) => matchesMaterial(i.materialId, i.diameter, text))
      .sort((a, b) => a.materialId.localeCompare(b.materialId) || a.diameter - b.diameter || b.length - a.length);
  }

  // ------------------------------------------------------------ Sägen

  /** So viele Stücke dieser Länge gibt ein Stück her (je Schnitt 2 mm Verlust) */
  piecesFrom(barLength: number, length: number): number {
    if (length <= 0) return 0;
    // der letzte Schnitt entfällt, wenn der Rest genau aufgeht
    return Math.floor((barLength + SAW_KERF) / (length + SAW_KERF));
  }

  /** Ein Stück zersägen, egal wie lang es ist. Der Rest bleibt ab 20 mm im Lager. */
  saw(itemId: number, length: number, count: number): StoreResult & { minutes?: number } {
    const item = this.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, message: 'Dieses Stück gibt es nicht mehr.' };
    if (!Number.isFinite(length) || length < BLANK_LENGTH.min || length >= item.length) {
      return { ok: false, message: `Die Länge muss mindestens ${BLANK_LENGTH.min} mm und kürzer als das Stück (${item.length} mm) sein.` };
    }
    if (!Number.isInteger(count) || count < 1) return { ok: false, message: 'Die Stückzahl muss eine ganze Zahl ab 1 sein.' };
    const possible = this.piecesFrom(item.length, length);
    if (count > possible) return { ok: false, message: `Aus ${item.length} mm gehen höchstens ${possible} Stück.` };
    const rest = Math.max(0, Math.floor(item.length - count * (length + SAW_KERF)));
    const { materialId, diameter } = item;
    const finish = finishOf(item.finish);
    this.take(item, 1);
    this.add(materialId, diameter, length, count, undefined, finish);
    const keep = rest >= MIN_REMNANT;
    if (keep) this.add(materialId, diameter, rest, 1, undefined, finish);
    return {
      ok: true,
      minutes: count * SAW_MINUTES,
      message: `${count} × ${length} mm gesägt (${count * SAW_MINUTES} min). ${keep ? `Der Rest mit ${rest} mm liegt wieder im Lager.` : rest > 0 ? `Der Rest (${rest} mm) ist Schrott.` : ''}`,
    };
  }

  // ------------------------------------------------------------ Einkauf

  offer(q: MaterialQuery): MaterialOffer {
    const material = findMaterial(q.materialId);
    const length = q.length;
    const none = (problem: string): MaterialOffer => ({ kgEach: 0, kgTotal: 0, priceEach: 0, total: 0, problem });
    const finish = q.finish ?? DEFAULT_FINISH;
    if (!material || !DIAMETERS.includes(q.diameter)) return none('Das führt der Händler nicht.');
    if (!finishesFor(q.materialId).includes(finish)) return none(`${material.name} gibt es nicht ${BAR_FINISHES[finish].name}.`);
    if (!Number.isInteger(q.count) || q.count < 1 || q.count > 999) return none('Stückzahl: 1 bis 999.');
    if (!Number.isFinite(length) || length < BLANK_LENGTH.min || length > BLANK_LENGTH.max) {
      return none(`Es gibt Längen von ${BLANK_LENGTH.min} bis ${BLANK_LENGTH.max} mm.`);
    }
    const delivery = DELIVERIES[q.mode];
    const kgEach = roundMass(q.diameter, length, material.density);
    const kgTotal = kgEach * q.count;
    const kgPrice = MATERIAL_PRICES[q.materialId] ?? 3;
    const priceEach = cents((kgEach * kgPrice * BAR_FINISHES[finish].priceFactor + (length < BAR_LENGTH ? CUT_FEE : 0)) * delivery.factor);
    let problem: string | null = null;
    if (kgTotal < delivery.minKg) problem = `Großmenge erst ab ${delivery.minKg} kg.`;
    else if (length >= RACK_LENGTH && this.rackExpected + q.count > RACK_CAPACITY) {
      problem = `Das Regal fasst ${RACK_CAPACITY} lange Stücke, ${Math.max(0, RACK_CAPACITY - this.rackExpected)} Plätze sind frei.`;
    }
    return { kgEach, kgTotal, priceEach, total: cents(priceEach * q.count), problem };
  }

  /** Bestellung aufnehmen (bezahlt wird im Spiel, siehe Game). */
  order(q: MaterialQuery, day: number): void {
    const length = q.length;
    const days = DELIVERIES[q.mode].days;
    const finish = q.finish ?? DEFAULT_FINISH;
    if (days === 0) this.add(q.materialId, q.diameter, length, q.count, undefined, finish);
    else this.deliveries.push({ materialId: q.materialId, diameter: q.diameter, length, count: q.count, day: day + days, finish });
  }

  /** Lieferungen, die bis zu diesem Tag angekommen sind, einlagern. */
  receive(day: number): Delivery[] {
    const arrived = this.deliveries.filter((d) => d.day <= day);
    this.deliveries = this.deliveries.filter((d) => d.day > day);
    for (const d of arrived) this.add(d.materialId, d.diameter, d.length, d.count, undefined, finishOf(d.finish));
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

/** „11SMnPb30 Ø 25 × 3000 mm, gezogen“ */
export function describeStock(i: { materialId: string; diameter: number; length: number; finish?: BarFinish }): string {
  return `${findMaterial(i.materialId)?.name ?? i.materialId} Ø ${i.diameter} × ${i.length} mm, ${BAR_FINISHES[finishOf(i.finish)].name}`;
}

/** Startbestand in der geerbten Garage: Reste und Stangen, zufällig, aber immer etwas zum Üben. */
export function createStartStock(seed: number): MaterialStore {
  const random = createRandom(seed);
  const store = new MaterialStore();
  // T2 und T3 brauchen Ø 25 aus Automatenstahl
  store.add('11SMnPb30', 25, 1000 + Math.floor(random() * 10) * 100, 1, undefined, 'gezogen');
  const kinds = [
    ['11SMnPb30', 30], ['C45', 25], ['C45', 30], ['C45', 40], ['EN-AW-6082', 25], ['EN-AW-6082', 30],
  ] as const;
  // Material für die erste Anfrage von Hof Brinkmann (Ø 28 aus S235JR); die zweite braucht Automatenstahl Ø 25
  // Baustahl liegt gewalzt da: Er muss überall überdreht werden
  store.add('S235JR', 30, 900 + Math.floor(random() * 8) * 100, 1, undefined, 'gewalzt');
  const used = new Set<string>();
  while (used.size < 2) {
    const [materialId, diameter] = pick(random, kinds);
    if (used.has(`${materialId}${diameter}`)) continue;
    used.add(`${materialId}${diameter}`);
    store.add(materialId, diameter, 600 + Math.floor(random() * 15) * 100);
  }
  store.add(pick(random, ['C45', 'S235JR']), 40, 45, 2 + Math.floor(random() * 4), undefined, 'gewalzt');
  return store;
}
