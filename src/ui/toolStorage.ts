import {
  createDefaultToolTable,
  createDefaultWorkOffsets,
  normalizeToolTable,
  normalizeWorkOffsets,
  type ToolTable,
  type WorkOffsets,
} from '../cnc/toolTable';

/**
 * Merkt sich Werkzeugtabelle und Nullpunkte der Testbank im Browser.
 * Das vollständige Speichersystem kommt in M5.
 */
const KEY = 'spanwerk.werkzeuge.v1';

export interface MachineSetup {
  toolTable: ToolTable;
  workOffsets: WorkOffsets;
}

export function createDefaultMachineSetup(slotCount: number): MachineSetup {
  return { toolTable: createDefaultToolTable(slotCount), workOffsets: createDefaultWorkOffsets() };
}

export function loadMachineSetup(slotCount: number): MachineSetup {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return createDefaultMachineSetup(slotCount);
    const data = JSON.parse(raw) as Record<string, unknown>;
    return {
      toolTable: normalizeToolTable(data.toolTable, slotCount) ?? createDefaultToolTable(slotCount),
      workOffsets: normalizeWorkOffsets(data.workOffsets),
    };
  } catch {
    return createDefaultMachineSetup(slotCount);
  }
}

export function clearMachineSetup(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Speicher gesperrt: nichts zu löschen
  }
}

export function saveMachineSetup(setup: MachineSetup): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(setup));
  } catch {
    // Speicher voll oder gesperrt: dann eben ohne Merken
  }
}
