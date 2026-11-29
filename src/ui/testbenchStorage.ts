import { parseLibrary, type TestbenchState } from '../core/programStore';

/** Programmbibliothek aus der Zeit vor M5: lag getrennt vom Spielstand im Browser. Nur noch zum Übernehmen. */
const KEY = 'spanwerk.testbank.v2';

export function loadTestbench(): TestbenchState | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? parseLibrary(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
