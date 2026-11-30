import { findDifficulty } from '../data/difficulty';
import { formatMoney } from './economy';
import { parseSave, SAVE_VERSION, type SaveData } from './save';

/** Speicherplätze (Konzept Abschnitt 18): eigene, automatische und der Schnellspeicher. */

export const MANUAL_SLOTS = ['platz-1', 'platz-2', 'platz-3', 'platz-4', 'platz-5'] as const;
export const AUTO_SLOTS = ['auto-1', 'auto-2', 'auto-3'] as const;
export const QUICK_SLOT = 'schnell';
export type SlotId = (typeof MANUAL_SLOTS)[number] | (typeof AUTO_SLOTS)[number] | typeof QUICK_SLOT;
export const ALL_SLOTS: readonly SlotId[] = [...MANUAL_SLOTS, QUICK_SLOT, ...AUTO_SLOTS];

/** Vorschau eines Platzes */
export interface SaveInfo {
  company: string;
  day: number;
  minute: number;
  money: number;
  playSeconds: number;
  difficulty: string;
  /** Zeitpunkt des Speicherns (ms seit 1970) */
  savedAt: number;
}

export interface SlotEntry {
  slot: SlotId;
  info: SaveInfo;
}

export function slotLabel(slot: SlotId): string {
  if (slot === QUICK_SLOT) return 'Schnellspeicher';
  const nr = slot.slice(slot.indexOf('-') + 1);
  return slot.startsWith('auto') ? `Automatisch ${nr}` : `Platz ${nr}`;
}

export function saveInfo(save: SaveData, savedAt = save.savedAt): SaveInfo {
  return { company: save.company, day: save.day, minute: save.minute, money: save.balance, playSeconds: save.playSeconds, difficulty: save.difficulty, savedAt };
}

/** Neueste zuerst (Stände ohne Zeit aus älteren Versionen ans Ende) */
export function newestFirst<T extends { info: SaveInfo }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => b.info.savedAt - a.info.savedAt);
}

/** Der Platz, den der nächste Autosave überschreibt: ein leerer, sonst der älteste */
export function nextAutoSlot(entries: readonly SlotEntry[]): SlotId {
  const free = AUTO_SLOTS.find((slot) => !entries.some((e) => e.slot === slot));
  if (free) return free;
  const autos = entries.filter((e) => (AUTO_SLOTS as readonly string[]).includes(e.slot));
  return autos.reduce((a, b) => (b.info.savedAt < a.info.savedAt ? b : a)).slot;
}

export function formatPlayTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

const two = (n: number) => String(n).padStart(2, '0');

export function formatSavedAt(ms: number): string {
  const d = new Date(ms);
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function describeInfo(info: SaveInfo): string {
  return `Tag ${info.day}, ${two(Math.floor(info.minute / 60))}:${two(Math.floor(info.minute % 60))} Uhr · ${formatMoney(info.money)} · ${findDifficulty(info.difficulty).label} · gespielt ${formatPlayTime(info.playSeconds)}`;
}

// ------------------------------------------------------------------ Datei

const FILE_FORMAT = 'spanwerk-spielstand';

/** Spielstand als Datei: mit Kennung, damit beim Import nichts Fremdes durchgeht */
export function exportText(save: SaveData): string {
  return JSON.stringify({ format: FILE_FORMAT, version: SAVE_VERSION, spielstand: save });
}

export function exportName(info: SaveInfo): string {
  const name = info.company.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'werkstatt';
  return `spanwerk-${name}-tag${info.day}.json`;
}

export type ImportResult = { ok: true; save: SaveData } | { ok: false; message: string };

export function importText(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: 'Die Datei ist kein lesbarer Spielstand.' };
  }
  if (typeof data !== 'object' || data === null) return { ok: false, message: 'Die Datei ist kein lesbarer Spielstand.' };
  const file = data as Record<string, unknown>;
  if (file.format !== FILE_FORMAT) return { ok: false, message: 'Diese Datei stammt nicht aus SPANWERK.' };
  const inner = file.spielstand;
  const version = typeof inner === 'object' && inner !== null ? (inner as Record<string, unknown>).version : undefined;
  if (typeof version === 'number' && version > SAVE_VERSION) return { ok: false, message: 'Der Spielstand stammt aus einer neueren Version des Spiels.' };
  const save = parseSave(JSON.stringify(inner));
  return save ? { ok: true, save } : { ok: false, message: 'Der Spielstand in der Datei ist beschädigt.' };
}
