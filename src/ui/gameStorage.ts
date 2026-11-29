import { Game, type NewGameSetup } from '../core/game';
import { createSave, parseSave, type SaveData } from '../core/save';
import { MANUAL_SLOTS, nextAutoSlot, QUICK_SLOT, type SlotId } from '../core/saveSlots';
import { BAUER_DL180 } from '../data/machines';
import { saveStore } from './saveStore';
import { settings } from './settingsStore';
import { loadTestbench } from './testbenchStorage';
import { createDefaultMachineSetup, loadMachineSetup } from './toolStorage';

/**
 * Das laufende Spiel und sein Spielstand. Der aktuelle Stand liegt immer griffbereit im Browser
 * („Weiterspielen“), dazu kommen die Speicherplätze aus saveStore.ts.
 */
const CURRENT = 'spanwerk.spielstand.v2';
/** Stand aus der Zeit vor M5 */
const OLD = 'spanwerk.spielstand.v1';

let running: Game | null = null;
let lastAutosave = performance.now();
/** Meldung an die Oberfläche, wenn von selbst gespeichert wurde oder etwas schiefging */
let notify: (text: string) => void = () => {};

export function onSaveMessage(handler: (text: string) => void): void {
  notify = handler;
}

function readText(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Alter Spielstand samt den getrennt gemerkten Programmen und Werkzeugen */
function loadOld(): SaveData | null {
  const save = parseSave(readText(OLD));
  if (!save) return null;
  const setup = loadMachineSetup(BAUER_DL180.turretSlots);
  return { ...save, toolTable: setup.toolTable, workOffsets: setup.workOffsets, library: loadTestbench() };
}

/** Der Stand, mit dem „Weiterspielen“ anfängt */
export function loadCurrent(): SaveData | null {
  return parseSave(readText(CURRENT)) ?? loadOld();
}

/** Aktuellen Stand sofort sichern (auch beim Schließen des Fensters). */
export function saveGame(game: Game): void {
  if (running !== null && game !== running) return;
  try {
    window.localStorage.setItem(CURRENT, JSON.stringify(createSave(game)));
  } catch {
    // Speicher voll oder gesperrt: dann eben ohne Merken
  }
}

export function runningGame(): Game | null {
  return running;
}

function begin(game: Game): Game {
  running = game;
  lastAutosave = performance.now();
  game.beforeBigPurchase = () => void autosave(game);
  saveGame(game);
  return game;
}

/** Den Stand, der gleich überschrieben wird, vorher in einen automatischen Platz legen. */
async function keepCurrent(next: SaveData | null): Promise<void> {
  const old = loadCurrent();
  if (!old || (next && old.seed === next.seed && old.savedAt <= next.savedAt)) return;
  try {
    const store = await saveStore();
    const entries = await store.list();
    // Liegt derselbe Stand schon in einem Platz, ist nichts zu tun
    if (entries.some((e) => e.info.savedAt === old.savedAt && e.info.company === old.company)) return;
    await store.write(nextAutoSlot(entries), old.savedAt > 0 ? old : { ...old, savedAt: Date.now() });
  } catch {
    // ohne Speicherplätze geht es trotzdem weiter
  }
}

export async function newGame(setup: NewGameSetup): Promise<Game> {
  await keepCurrent(null);
  running = null;
  return begin(new Game(BAUER_DL180, createDefaultMachineSetup(BAUER_DL180.turretSlots), null, undefined, setup));
}

export async function loadGame(save: SaveData): Promise<Game> {
  await keepCurrent(save);
  running = null;
  return begin(new Game(BAUER_DL180, createDefaultMachineSetup(BAUER_DL180.turretSlots), save));
}

/** Zurück ins Hauptmenü: Stand sichern, kein Spiel läuft mehr. */
export function closeGame(): void {
  if (running) saveGame(running);
  running = null;
}

export async function saveToSlot(game: Game, slot: SlotId): Promise<boolean> {
  try {
    const store = await saveStore();
    await store.write(slot, createSave(game));
    saveGame(game);
    return true;
  } catch {
    notify('Speichern hat nicht geklappt. Ist im Browser noch Speicherplatz frei?');
    return false;
  }
}

/** Meister speichern nur von selbst am Tagesende. */
export function manualSaveAllowed(game: Game): boolean {
  return game.difficulty.id !== 'meister';
}

/** Strg + S */
export async function quickSave(game: Game): Promise<void> {
  if (!manualSaveAllowed(game)) {
    notify('Im Schwierigkeitsgrad Meister speichert das Spiel nur von selbst.');
    return;
  }
  game.track('gespeichert');
  if (await saveToSlot(game, QUICK_SLOT)) notify('Gespeichert im Schnellspeicher.');
}

export async function autosave(game: Game): Promise<void> {
  lastAutosave = performance.now();
  try {
    const store = await saveStore();
    await store.write(nextAutoSlot(await store.list()), createSave(game));
  } catch {
    notify('Das automatische Speichern hat nicht geklappt.');
  }
}

/** In jeder Bildfolge: Ist es Zeit für einen Autosave? */
export function autosaveTick(game: Game): void {
  const wait = settings.autosaveMinutes * 60_000;
  if (wait > 0 && game === running && performance.now() - lastAutosave > wait) void autosave(game);
}

/** Freier eigener Platz für einen importierten Stand, sonst null */
export async function freeSlot(): Promise<SlotId | null> {
  const entries = await (await saveStore()).list();
  return MANUAL_SLOTS.find((slot) => !entries.some((e) => e.slot === slot)) ?? null;
}

/** Beim Schließen oder Wechseln des Tabs sichern (einmal beim Programmstart einrichten) */
export function saveOnLeave(): void {
  const save = () => {
    if (running) saveGame(running);
  };
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });
}
