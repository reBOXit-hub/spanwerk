import { parseSettings, type Settings } from '../core/settings';

/** Einstellungen im Browser; alle Oberflächen lesen dieses eine Objekt. */
const KEY = 'spanwerk.einstellungen.v1';

function load(): Settings {
  try {
    return parseSettings(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return parseSettings(null);
  }
}

export const settings: Settings = load();

export function changeSettings(change: Partial<Settings>): void {
  Object.assign(settings, change);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Speicher voll oder gesperrt: gilt dann nur bis zum Schließen
  }
}
