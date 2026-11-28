import type { AbspanenStep, Program, ProgramHeader } from '../cnc/program';

/**
 * Merkt sich das Programm der Testbank im Browser (localStorage), damit es
 * ein Neuladen der Seite übersteht. Das richtige Speichersystem kommt in M5.
 */
const KEY = 'spanwerk.testbank.v1';

export interface TestbenchState {
  program: Program;
  materialId: string;
  partId?: string;
  setup?: 1 | 2;
  tutorial?: boolean;
}

const HEADER_NUMBERS: (keyof ProgramHeader)[] = ['XA', 'XI', 'ZA', 'ZI', 'ZB', 'XRA', 'ZRA', 'XT', 'ZT', 'SC', 'S1'];
const STEP_NUMBERS: (keyof AbspanenStep)[] = ['edge', 'F', 'speed', 'X0', 'Z0', 'X1', 'Z1', 'infeed', 'UX', 'UZ'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function looksLikeProgram(value: unknown): value is Program {
  if (!isRecord(value) || typeof value.name !== 'string' || !isRecord(value.header) || !Array.isArray(value.steps)) {
    return false;
  }
  const header = value.header;
  if (!HEADER_NUMBERS.every((k) => typeof header[k] === 'number')) return false;
  return value.steps.every(
    (s: unknown) =>
      isRecord(s) && s.kind === 'abspanen' && typeof s.tool === 'string' && STEP_NUMBERS.every((k) => typeof s[k] === 'number'),
  );
}

export function loadTestbench(): TestbenchState | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || typeof data.materialId !== 'string' || !looksLikeProgram(data.program)) return null;
    const partId = typeof data.partId === 'string' ? data.partId : undefined;
    const setup = data.setup === 2 ? 2 : 1;
    const tutorial = typeof data.tutorial === 'boolean' ? data.tutorial : true;
    return { program: data.program, materialId: data.materialId, partId, setup, tutorial };
  } catch {
    return null;
  }
}

export function saveTestbench(state: TestbenchState): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Speicher voll oder gesperrt: dann eben ohne Merken
  }
}
