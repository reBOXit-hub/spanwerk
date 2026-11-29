import { SHIFT_END, SHIFT_START } from '../data/shift';
import type { MoneyEntry } from './economy';
import type { Game } from './game';
import type { Delivery, StockItem } from './materialStore';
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
  };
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
    plates: isRecord(data.plates) ? (Object.fromEntries(Object.entries(data.plates).filter(([, n]) => isNumber(n) && n >= 0)) as Plates) : null,
  };
}

function parseMaterials(value: unknown): SaveData['materials'] {
  if (!isRecord(value) || !Array.isArray(value.items) || !Array.isArray(value.deliveries)) return null;
  const piece = (v: unknown): v is Record<string, unknown> =>
    isRecord(v) && typeof v.materialId === 'string' && isNumber(v.diameter) && (v.form === 'stange' || v.form === 'scheibe') && isNumber(v.length) && isNumber(v.count) && v.count > 0;
  return {
    items: value.items.filter((v) => piece(v) && isNumber(v.id)) as StockItem[],
    deliveries: value.deliveries.filter((v) => piece(v) && isNumber(v.day)) as Delivery[],
  };
}
