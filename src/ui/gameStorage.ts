import { Game } from '../core/game';
import { createSave, parseSave, type SaveData } from '../core/save';
import { BAUER_DL180 } from '../data/machines';
import { clearMachineSetup, loadMachineSetup, saveMachineSetup } from './toolStorage';

/** Automatischer Spielstand im Browser. Das vollständige Speichersystem kommt in M5. */
const KEY = 'spanwerk.spielstand.v1';

export function loadSave(): SaveData | null {
  try {
    return parseSave(window.localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveGame(game: Game): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(createSave(game)));
  } catch {
    // Speicher voll oder gesperrt: dann eben ohne Merken
  }
}

/** Spiel fortsetzen oder (fresh) ganz neu anfangen. Die Programmbibliothek bleibt erhalten. */
export function startGame(fresh: boolean): Game {
  if (fresh) clearMachineSetup();
  const game = new Game(BAUER_DL180, loadMachineSetup(BAUER_DL180.turretSlots), fresh ? null : loadSave());
  game.session.onTablesChanged = (toolTable, workOffsets) => saveMachineSetup({ toolTable, workOffsets });
  saveGame(game);
  // auch beim Schließen oder Wechseln des Tabs sichern
  const save = () => saveGame(game);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });
  return game;
}
