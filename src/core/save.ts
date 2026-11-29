import { MIN_PIECE } from '../cnc/supply';
import { SHIFT_END, SHIFT_START } from '../data/shift';
import { MAX_REPUTATION } from '../data/shipping';
import type { MoneyEntry } from './economy';
import type { Game } from './game';
import type { Delivery, StockItem } from './materialStore';
import type { Mail, Order, OrderBookData } from './orders';
import type { SavedZeros } from '../cnc/machineSession';
import type { DrawingData, DrawingEntry } from './drawings';
import type { Upkeep } from '../cnc/upkeep';
import type { Plates } from './toolStore';

/** Automatischer Spielstand. Speicherplätze, Export und Import folgen in M5. */
export const SAVE_VERSION = 1;

export interface SaveData {
  version: number;
  day: number;
  minute: number;
  balance: number;
  entries: MoneyEntry[];
  player: { x: number; y: number } | null;
  /** null bei Spielständen von vor dem Lager: dann gibt es den Startbestand */
  materials: { items: StockItem[]; deliveries: Delivery[] } | null;
  plates: Plates | null;
  orders: OrderBookData | null;
  drawings: DrawingData | null;
  /** gesetzte Nullpunkte je Programm */
  zeros: SavedZeros | null;
  /** null bei älteren Spielständen: dann gelten die Startwerte */
  upkeep: Upkeep | null;
  seed: number | null;
}

export function createSave(game: Game): SaveData {
  return {
    version: SAVE_VERSION,
    day: game.clock.day,
    minute: game.clock.minute,
    balance: game.economy.balance,
    entries: game.economy.entries.map((e) => ({ ...e })),
    player: game.player ? { ...game.player } : null,
    materials: { items: game.materials.items.map((i) => ({ ...i })), deliveries: game.materials.deliveries.map((d) => ({ ...d })) },
    plates: { ...game.plates },
    orders: saveOrders(game),
    drawings: structuredClone({ entries: game.drawings.entries, practice: game.drawings.practice }),
    zeros: game.session.saveZeros(),
    upkeep: { ...game.session.upkeep },
    seed: game.seed,
  };
}

/** Aufträge samt dem Material, das gerade in der Maschine steckt */
function saveOrders(game: Game): OrderBookData {
  game.syncOrder();
  const data = structuredClone({ orders: game.orders.orders, mails: game.orders.mails, reputation: game.orders.reputation });
  const attached = game.attachedOrder;
  const inside = attached ? game.session.materialInside() : null;
  const copy = attached ? data.orders.find((o) => o.id === attached.id) : undefined;
  if (copy?.supply && inside && inside.length >= MIN_PIECE) {
    const end = inside.end?.saveEnd();
    copy.supply.pieces.push({ length: Math.floor(inside.length * 10) / 10, count: 1, ...(end ? { end } : {}) });
  }
  return data;
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Gespeicherten Text lesen; null = unbrauchbar, dann beginnt ein neues Spiel. */
export function parseSave(text: string | null): SaveData | null {
  if (!text) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.version !== SAVE_VERSION) return null;
  if (!isNumber(data.day) || data.day < 1 || !isNumber(data.minute) || !isNumber(data.balance)) return null;
  const entries = Array.isArray(data.entries) ? data.entries : [];
  const player = isRecord(data.player) && isNumber(data.player.x) && isNumber(data.player.y) ? { x: data.player.x, y: data.player.y } : null;
  return {
    version: SAVE_VERSION,
    day: Math.floor(data.day),
    minute: Math.min(SHIFT_END, Math.max(SHIFT_START, data.minute)),
    balance: data.balance,
    entries: entries.filter((e): e is MoneyEntry => isRecord(e) && isNumber(e.day) && typeof e.label === 'string' && isNumber(e.amount)),
    player,
    materials: parseMaterials(data.materials),
    orders: parseOrders(data.orders),
    drawings: parseDrawings(data.drawings),
    zeros: parseZeros(data.zeros),
    upkeep: parseUpkeep(data.upkeep),
    seed: isNumber(data.seed) ? data.seed : null,
    plates: isRecord(data.plates) ? (Object.fromEntries(Object.entries(data.plates).filter(([, n]) => isNumber(n) && n >= 0)) as Plates) : null,
  };
}

const STATUSES = ['anfrage', 'angenommen', 'maschine', 'fertig', 'geliefert', 'abgelehnt', 'verfallen'];

function parseOrders(value: unknown): OrderBookData | null {
  if (!isRecord(value) || !Array.isArray(value.orders) || !Array.isArray(value.mails)) return null;
  const order = (v: unknown): v is Order =>
    isRecord(v) && isNumber(v.id) && typeof v.number === 'string' && typeof v.customerId === 'string' && typeof v.partId === 'string' && isNumber(v.quantity) &&
    isNumber(v.price) && isNumber(v.dueDay) && isNumber(v.validUntil) && STATUSES.includes(v.status as string) && Array.isArray(v.parts) && Array.isArray(v.half) &&
    (v.supply === null || (isRecord(v.supply) && Array.isArray(v.supply.pieces) && isNumber(v.supply.diameter)));
  const delivery = (v: unknown): boolean =>
    isRecord(v) && [v.day, v.good, v.bad, v.goods, v.rush, v.penalty, v.total, v.reputation, v.reputationAfter].every(isNumber);
  const mail = (v: unknown): v is Mail => isRecord(v) && isNumber(v.id) && isNumber(v.day) && typeof v.from === 'string' && typeof v.subject === 'string' && typeof v.text === 'string';
  // ein gelieferter Auftrag braucht seine Abrechnung
  const orders = value.orders.filter(order).filter((o) => o.status !== 'geliefert' || delivery(o.delivery));
  return { orders, mails: value.mails.filter(mail), reputation: isNumber(value.reputation) ? Math.min(MAX_REPUTATION, Math.max(0, value.reputation)) : 0 };
}

function parseUpkeep(value: unknown): Upkeep | null {
  if (!isRecord(value) || !isNumber(value.coolant) || !isNumber(value.condition)) return null;
  const share = (v: number) => Math.min(1, Math.max(0, v));
  return { coolant: share(value.coolant), condition: share(value.condition), broken: value.broken === true };
}

function parseDrawings(value: unknown): DrawingData | null {
  if (!isRecord(value) || !Array.isArray(value.entries) || !Array.isArray(value.practice)) return null;
  const entry = (v: unknown): v is DrawingEntry => isRecord(v) && typeof v.partId === 'string' && typeof v.customerId === 'string' && Array.isArray(v.orderIds) && v.orderIds.every(isNumber);
  return { entries: value.entries.filter(entry), practice: value.practice.filter((v): v is string => typeof v === 'string') };
}

function parseZeros(value: unknown): SavedZeros | null {
  if (!isRecord(value) || !Array.isArray(value.zeros) || !Array.isArray(value.owners)) return null;
  const offset = (v: unknown) => typeof v === 'string' && /^G5[4-7]$/.test(v);
  const zero = (v: unknown): v is SavedZeros['zeros'][number] =>
    isRecord(v) && typeof v.jobId === 'string' && offset(v.workOffset) && (v.source === 'auto' || v.source === 'manuell') && isNumber(v.clampId) && isNumber(v.front) && isNumber(v.ZB);
  const owner = (v: unknown): v is SavedZeros['owners'][number] => isRecord(v) && offset(v.workOffset) && typeof v.jobId === 'string' && typeof v.name === 'string';
  return { zeros: value.zeros.filter(zero), owners: value.owners.filter(owner) };
}

function parseMaterials(value: unknown): SaveData['materials'] {
  if (!isRecord(value) || !Array.isArray(value.items) || !Array.isArray(value.deliveries)) return null;
  const piece = (v: unknown): v is Record<string, unknown> =>
    isRecord(v) && typeof v.materialId === 'string' && isNumber(v.diameter) && isNumber(v.length) && isNumber(v.count) && v.count > 0;
  return {
    items: value.items.filter((v) => piece(v) && isNumber(v.id)) as StockItem[],
    deliveries: value.deliveries.filter((v) => piece(v) && isNumber(v.day)) as Delivery[],
  };
}
