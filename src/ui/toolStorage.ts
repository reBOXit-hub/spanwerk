import {
  createDefaultToolTable,
  createDefaultWorkOffsets,
  normalizeToolTable,
  normalizeWorkOffsets,
  type ToolTable,
  type WorkOffsets,
} from '../cnc/toolTable';

/** Werkzeugtabelle und Nullpunkte aus der Zeit vor M5: lagen getrennt vom Spielstand im Browser. */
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
