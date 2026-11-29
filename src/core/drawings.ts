import { generatedPartId } from '../cnc/partGenerator';
import { findCustomer } from '../data/customers';
import { findPart, TUTORIAL_PARTS } from '../data/parts';
import type { Order } from './orders';

/**
 * Zeichnungsverzeichnis: Zeichnungen aus Aufträgen, die schon einmal auf die Maschine gebucht
 * waren, und selbst erzeugte Übungszeichnungen aus dem Zeichnungsgenerator.
 */
export interface DrawingEntry {
  partId: string;
  customerId: string;
  /** Aufträge, für die die Zeichnung auf die Maschine gebucht wurde */
  orderIds: number[];
}

export interface DrawingData {
  entries: DrawingEntry[];
  /** Übungszeichnungen, neueste zuerst */
  practice: string[];
}

/** So viele Übungszeichnungen bleiben höchstens im Ordner. */
const MAX_PRACTICE = 40;

export interface DrawingDirectory {
  /** laufende Aufträge, die auf eine Maschine gebucht sind oder waren */
  current: { partId: string; order: Order }[];
  customers: { id: string; name: string; parts: string[] }[];
  tutorials: string[];
  practice: string[];
}

export class DrawingArchive {
  entries: DrawingEntry[];
  practice: string[];

  constructor(saved?: DrawingData | null) {
    this.entries = saved ? structuredClone(saved.entries) : [];
    this.practice = saved ? saved.practice.filter((id) => findPart(id)) : [];
  }

  /** Auftrag wurde auf die Maschine gebucht: seine Zeichnung liegt ab jetzt im Verzeichnis. */
  register(order: Order): void {
    const entry = this.entries.find((e) => e.partId === order.partId && e.customerId === order.customerId);
    if (!entry) this.entries.push({ partId: order.partId, customerId: order.customerId, orderIds: [order.id] });
    else if (!entry.orderIds.includes(order.id)) entry.orderIds.push(order.id);
  }

  /** Neue Übungszeichnung erzeugen */
  generate(level: number, seed: number): string {
    const id = generatedPartId(level, seed);
    this.practice = [id, ...this.practice.filter((p) => p !== id)].slice(0, MAX_PRACTICE);
    return id;
  }

  removePractice(partId: string): void {
    this.practice = this.practice.filter((p) => p !== partId);
  }

  directory(orders: readonly Order[]): DrawingDirectory {
    const current: DrawingDirectory['current'] = [];
    for (const order of orders) {
      if (order.status !== 'maschine' && order.status !== 'angenommen') continue;
      if (this.entries.some((e) => e.orderIds.includes(order.id))) current.push({ partId: order.partId, order });
    }
    // was auf der Maschine liegt, steht ganz oben
    const onMachine = (o: Order) => (o.status === 'maschine' ? 0 : 1);
    current.sort((a, b) => onMachine(a.order) - onMachine(b.order) || a.order.dueDay - b.order.dueDay || a.order.id - b.order.id);
    const running = new Set(current.map((c) => c.order.id));
    const customers: DrawingDirectory['customers'] = [];
    for (const entry of this.entries) {
      if (entry.orderIds.every((id) => running.has(id)) || !findPart(entry.partId)) continue;
      let folder = customers.find((c) => c.id === entry.customerId);
      if (!folder) {
        folder = { id: entry.customerId, name: findCustomer(entry.customerId)?.name ?? entry.customerId, parts: [] };
        customers.push(folder);
      }
      folder.parts.push(entry.partId);
    }
    customers.sort((a, b) => a.name.localeCompare(b.name, 'de'));
    return { current, customers, tutorials: TUTORIAL_PARTS.filter((p) => p.dimensions.length > 0).map((p) => p.id), practice: [...this.practice] };
  }
}
