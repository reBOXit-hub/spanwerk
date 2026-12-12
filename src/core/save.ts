import type { MachineSupply } from '../cnc/supply';
import { isPurchase, type Purchase } from './purchases';
import { parseMachine, type SavedMachine } from '../cnc/machineState';
import { normalizeToolTable, normalizeWorkOffsets, type ToolTable, type WorkOffsets } from '../cnc/toolTable';
import { BAUER_DL180 } from '../data/machines';
import { DIFFICULTIES, type DifficultyId } from '../data/difficulty';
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
import { copyLibrary, parseLibrary, type TestbenchState } from './programStore';
import type { SavedSlot } from './game';
import { isLoan, type Loan } from './finance';
import { isLayoutItem, type LayoutItem } from './layout';
import type { ScrapData } from './scrap';
import { findMachine } from '../data/machines';
import { findLoader } from '../data/automation';
import { parseTutorial, type TutorialData } from './tutorialState';

/**
 * Spielstand. Version 1 (M4) kannte weder Programme noch Werkzeuge noch den Zustand der Maschine;
 * die fehlenden Angaben sind beim Laden null und werden mit Startwerten gefüllt.
 */
export const SAVE_VERSION = 2;
/** Längster Firmenname */
export const MAX_COMPANY = 28;
export const DEFAULT_COMPANY = 'Garagenwerkstatt';

export interface SaveData {
  version: number;
  company: string;
  difficulty: DifficultyId;
  /** echte Spielzeit in Sekunden */
  playSeconds: number;
  /** Zeitpunkt des Speicherns (ms seit 1970) */
  savedAt: number;
  /** Werkzeugtabelle, Nullpunkte, Programme und Maschine; null bei Spielständen vor M5 */
  toolTable: ToolTable | null;
  workOffsets: WorkOffsets | null;
  library: TestbenchState | null;
  machine: SavedMachine | null;
  /** Auftrag, an dem die Maschine gerade arbeitet */
  attachedId: number | null;
  /** Material an der Maschine (fehlt bei älteren Spielständen: dann lag es bei den Aufträgen) */
  machineStock?: MachineSupply[];
  /** Welcher Posten von machineStock gerade in der Maschine steckt (null = freies Übungsmaterial) */
  supplyIndex?: number | null;
  /** Einkaufsaufträge (fehlt bei älteren Spielständen) */
  purchases?: Purchase[];
  tutorial: TutorialData | null;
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
  /** erste Maschine: Kennung und Automation (fehlt bei älteren Ständen) */
  firstMachine?: { id: string; loaderId: string | null; catcher: boolean };
  /** weitere Maschinen (ab M8) */
  moreMachines?: SavedSlot[];
  /** Maschine, an der man zuletzt stand (Index) */
  activeMachine?: number;
  /** Gebäude und Einrichtung */
  property?: string;
  layout?: LayoutItem[];
  unplaced?: LayoutItem[];
  loans?: Loan[];
  scrap?: ScrapData;
  expansion?: { offered: boolean };
}

export function createSave(game: Game, savedAt = Date.now()): SaveData {
  const [first, ...more] = game.machines.map((m) => game.saveSlot(m));
  return {
    version: SAVE_VERSION,
    company: game.company,
    difficulty: game.difficulty.id,
    playSeconds: Math.round(game.playSeconds),
    savedAt,
    toolTable: first!.toolTable,
    workOffsets: first!.workOffsets,
    library: copyLibrary(game.library),
    machine: first!.machine,
    attachedId: first!.attachedId,
    machineStock: first!.machineStock ?? [],
    supplyIndex: first!.supplyIndex ?? null,
    purchases: game.purchases.map((p) => ({ ...p })),
    tutorial: structuredClone(game.tutorial),
    day: game.clock.day,
    minute: game.clock.minute,
    balance: game.economy.balance,
    entries: game.economy.entries.map((e) => ({ ...e })),
    player: game.player ? { ...game.player } : null,
    materials: { items: game.materials.items.map((i) => ({ ...i })), deliveries: game.materials.deliveries.map((d) => ({ ...d })) },
    plates: { ...game.plates },
    orders: saveOrders(game),
    drawings: structuredClone({ entries: game.drawings.entries, practice: game.drawings.practice }),
    zeros: first!.zeros,
    upkeep: first!.upkeep,
    seed: game.seed,
    firstMachine: { id: game.machines[0]!.id, loaderId: first!.loaderId, catcher: first!.catcher },
    moreMachines: more,
    activeMachine: game.machines.indexOf(game.active),
    property: game.property.id,
    layout: game.layout.map((i) => ({ ...i })),
    unplaced: game.unplaced.map((i) => ({ ...i })),
    loans: game.loans.map((l) => ({ ...l })),
    scrap: game.scrap.save(),
    expansion: { ...game.expansion },
  };
}

function saveOrders(game: Game): OrderBookData {
  game.syncOrders();
  return structuredClone({ orders: game.orders.orders, mails: game.orders.mails, reputation: game.orders.reputation });
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isSupply = (v: unknown): v is MachineSupply =>
  isRecord(v) && typeof v.materialId === 'string' && isNumber(v.diameter) && Array.isArray(v.pieces) && v.pieces.every((p) => isRecord(p) && isNumber(p.length) && isNumber(p.count));

/** Gespeicherten Text lesen; null = unbrauchbar, dann beginnt ein neues Spiel. */
export function parseSave(text: string | null): SaveData | null {
  if (!text) return null;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(data) || (data.version !== 1 && data.version !== SAVE_VERSION)) return null;
  if (!isNumber(data.day) || data.day < 1 || !isNumber(data.minute) || !isNumber(data.balance)) return null;
  const entries = Array.isArray(data.entries) ? data.entries : [];
  const player = isRecord(data.player) && isNumber(data.player.x) && isNumber(data.player.y) ? { x: data.player.x, y: data.player.y } : null;
  const zeros = parseZeros(data.zeros);
  const machineZeros = isRecord(data.machine) ? parseZeros(data.machine.zeros) : null;
  return {
    version: SAVE_VERSION,
    company: cleanCompany(data.company),
    difficulty: DIFFICULTIES.find((d) => d.id === data.difficulty)?.id ?? 'lernmodus',
    playSeconds: isNumber(data.playSeconds) ? Math.max(0, data.playSeconds) : 0,
    savedAt: isNumber(data.savedAt) ? data.savedAt : 0,
    toolTable: normalizeToolTable(data.toolTable, BAUER_DL180.turretSlots),
    workOffsets: isRecord(data.workOffsets) ? normalizeWorkOffsets(data.workOffsets) : null,
    library: parseLibrary(data.library),
    machine: parseMachine(data.machine, machineZeros),
    attachedId: isNumber(data.attachedId) ? data.attachedId : null,
    machineStock: Array.isArray(data.machineStock) ? data.machineStock.filter(isSupply) : [],
    // fehlt bei älteren Ständen ganz (dann rät das Spiel beim Laden), null = freies Übungsmaterial
    ...(isNumber(data.supplyIndex) || data.supplyIndex === null ? { supplyIndex: data.supplyIndex } : {}),
    purchases: Array.isArray(data.purchases) ? data.purchases.filter(isPurchase) : [],
    tutorial: parseTutorial(data.tutorial),
    day: Math.floor(data.day),
    minute: Math.min(SHIFT_END, Math.max(SHIFT_START, data.minute)),
    balance: data.balance,
    entries: entries.filter((e): e is MoneyEntry => isRecord(e) && isNumber(e.day) && typeof e.label === 'string' && isNumber(e.amount)),
    player,
    materials: parseMaterials(data.materials),
    orders: parseOrders(data.orders),
    drawings: parseDrawings(data.drawings),
    zeros,
    upkeep: parseUpkeep(data.upkeep),
    seed: isNumber(data.seed) ? data.seed : null,
    plates: isRecord(data.plates) ? (Object.fromEntries(Object.entries(data.plates).filter(([, n]) => isNumber(n) && n >= 0)) as Plates) : null,
    ...(isRecord(data.firstMachine) && typeof data.firstMachine.id === 'string'
      ? { firstMachine: { id: data.firstMachine.id, loaderId: findLoader(data.firstMachine.loaderId as string) ? (data.firstMachine.loaderId as string) : null, catcher: data.firstMachine.catcher === true } }
      : {}),
    moreMachines: Array.isArray(data.moreMachines) ? data.moreMachines.map(parseSlot).filter((m): m is SavedSlot => m !== null) : [],
    activeMachine: isNumber(data.activeMachine) ? Math.max(0, Math.floor(data.activeMachine)) : 0,
    ...(typeof data.property === 'string' ? { property: data.property } : {}),
    layout: Array.isArray(data.layout) ? data.layout.filter(isLayoutItem) : [],
    unplaced: Array.isArray(data.unplaced) ? data.unplaced.filter(isLayoutItem) : [],
    loans: Array.isArray(data.loans) ? data.loans.filter(isLoan) : [],
    ...(isRecord(data.scrap) ? { scrap: parseScrap(data.scrap) } : {}),
    expansion: { offered: isRecord(data.expansion) && data.expansion.offered === true },
  };
}

function parseKg(value: unknown): Record<string, number> {
  return isRecord(value) ? (Object.fromEntries(Object.entries(value).filter(([, kg]) => isNumber(kg) && kg >= 0)) as Record<string, number>) : {};
}

function parseScrap(value: Record<string, unknown>): ScrapData {
  return { chips: parseKg(value.chips), scrap: parseKg(value.scrap), sold: isNumber(value.sold) ? value.sold : 0 };
}

/** Weitere Maschine aus dem Spielstand; null = unbrauchbar */
function parseSlot(value: unknown): SavedSlot | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.machineId !== 'string') return null;
  const data = findMachine(value.machineId);
  if (!data) return null;
  const zeros = parseZeros(value.zeros);
  const machineZeros = isRecord(value.machine) ? parseZeros(value.machine.zeros) : null;
  return {
    id: value.id,
    machineId: value.machineId,
    toolTable: normalizeToolTable(value.toolTable, data.turretSlots),
    workOffsets: isRecord(value.workOffsets) ? normalizeWorkOffsets(value.workOffsets) : null,
    machine: parseMachine(value.machine, machineZeros),
    attachedId: isNumber(value.attachedId) ? value.attachedId : null,
    machineStock: Array.isArray(value.machineStock) ? value.machineStock.filter(isSupply) : [],
    ...(isNumber(value.supplyIndex) || value.supplyIndex === null ? { supplyIndex: value.supplyIndex } : {}),
    zeros,
    upkeep: parseUpkeep(value.upkeep),
    loaderId: typeof value.loaderId === 'string' && findLoader(value.loaderId) ? value.loaderId : null,
    catcher: value.catcher === true,
  };
}

/** Firmenname: kurz, ohne Sonderzeichen am Rand; leer = Standardname */
export function cleanCompany(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_COMPANY) : '';
  return name || DEFAULT_COMPANY;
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
