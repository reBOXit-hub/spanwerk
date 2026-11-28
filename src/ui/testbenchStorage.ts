import type { AbspanenStep, EdgeTreatment, Program, ProgramHeader, ProgramStep, StechenStep } from '../cnc/program';
import {
  createTutorialT1,
  createTutorialT2,
  createTutorialT3Setup1,
  createTutorialT3Setup2,
  EXAMPLE_MATERIAL_ID,
} from '../data/examplePrograms';

/**
 * Merkt sich Programmbibliothek und aktives Programm im Browser. Das vollständige
 * Speichersystem kommt in M5.
 */
const KEY = 'spanwerk.testbank.v1';

export interface ManagedProgram {
  id: string;
  program: Program;
  materialId: string;
  partId: string;
  setup: 1 | 2;
  tutorial: boolean;
}

export interface TestbenchState {
  program: Program;
  materialId: string;
  partId: string;
  setup: 1 | 2;
  tutorial: boolean;
  activeProgramId: string;
  managerPrograms: ManagedProgram[];
}

const HEADER_NUMBERS: (keyof ProgramHeader)[] = ['XA', 'XI', 'ZA', 'ZI', 'ZB', 'XRA', 'ZRA', 'XT', 'ZT', 'SC', 'S1'];
const ABSPANEN_NUMBERS: (keyof AbspanenStep)[] = ['edge', 'F', 'speed', 'X0', 'Z0', 'X1', 'Z1', 'infeed', 'UX', 'UZ'];
const STECHEN_NUMBERS: (keyof StechenStep)[] = ['edge', 'F', 'speed', 'X1', 'X2', 'Z0', 'B'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeEdges(value: unknown, count: number): EdgeTreatment[] | null {
  const raw = Array.isArray(value) ? value : [];
  const edges: EdgeTreatment[] = [];
  for (let index = 0; index < count; index++) {
    const edge = raw[index];
    if (!isRecord(edge)) {
      edges.push({ mode: 'none', value: 0 });
      continue;
    }
    if (
      (edge.mode !== 'none' && edge.mode !== 'chamfer' && edge.mode !== 'radius') ||
      typeof edge.value !== 'number' ||
      !Number.isFinite(edge.value)
    ) return null;
    edges.push({ mode: edge.mode, value: edge.value });
  }
  return edges;
}

function normalizeStep(value: unknown): ProgramStep | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'stechen') {
    if (
      (value.operation !== 'abstechen' && value.operation !== 'einstechen') ||
      typeof value.tool !== 'string' ||
      (value.speedMode !== 'V' && value.speedMode !== 'S') ||
      !STECHEN_NUMBERS.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]))
    ) return null;
    const edges = normalizeEdges(value.edges, 4);
    if (!edges) return null;
    return { ...value, edges } as unknown as StechenStep;
  }
  if (value.kind !== 'abspanen' || typeof value.tool !== 'string') return null;
  if (value.direction === 'abstechen') {
    const edges = normalizeEdges(value.edges, 4);
    if (!edges) return null;
    return {
      kind: 'stechen',
      operation: 'abstechen',
      tool: value.tool,
      edge: typeof value.edge === 'number' ? value.edge : 1,
      F: typeof value.F === 'number' ? value.F : 0.08,
      speedMode: value.speedMode === 'S' ? 'S' : 'V',
      speed: typeof value.speed === 'number' ? value.speed : 900,
      X1: typeof value.X0 === 'number' ? value.X0 : 25,
      X2: typeof value.X1 === 'number' ? value.X1 : 0,
      Z0: typeof value.Z0 === 'number' ? value.Z0 : 0,
      B: 0,
      edges: edges as StechenStep['edges'],
    };
  }
  if (
    (value.direction !== 'laengs' && value.direction !== 'plan' && value.direction !== 'gerade') ||
    !ABSPANEN_NUMBERS.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key])) ||
    (value.machining !== 'schruppen' && value.machining !== 'schlichten') ||
    (value.speedMode !== 'V' && value.speedMode !== 'S')
  ) return null;
  let edges = normalizeEdges(value.edges, 3);
  if (!edges) return null;
  if (value.direction === 'gerade') {
    const chamfer = Math.abs((value.X0 as number) - (value.X1 as number)) / 2;
    edges = [
      { mode: chamfer > 0 ? 'chamfer' : 'none', value: chamfer },
      edges[1]!,
      edges[2]!,
    ];
    return {
      ...value,
      direction: 'laengs',
      Z0: Math.max(value.Z0 as number, value.Z1 as number),
      Z1: Math.min(value.Z0 as number, value.Z1 as number),
      X0: Math.max(value.X0 as number, value.X1 as number),
      X1: Math.min(value.X0 as number, value.X1 as number),
      edges,
    } as AbspanenStep;
  }
  return { ...value, edges } as AbspanenStep;
}

function normalizeProgram(value: unknown): Program | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !isRecord(value.header) || !Array.isArray(value.steps)) {
    return null;
  }
  const header = value.header;
  if (!HEADER_NUMBERS.every((key) => typeof header[key] === 'number')) return null;
  const steps = value.steps.map(normalizeStep);
  if (steps.some((step) => step === null)) return null;
  return { name: value.name, header: header as unknown as ProgramHeader, steps: steps as ProgramStep[] };
}

function normalizeManagedProgram(value: unknown): ManagedProgram | null {
  if (!isRecord(value)) return null;
  const program = normalizeProgram(value.program);
  if (
    typeof value.id !== 'string' ||
    !program ||
    typeof value.materialId !== 'string' ||
    typeof value.partId !== 'string' ||
    (value.setup !== 1 && value.setup !== 2) ||
    typeof value.tutorial !== 'boolean'
  ) return null;
  return {
    id: value.id,
    program,
    materialId: value.materialId,
    partId: value.partId,
    setup: value.setup,
    tutorial: value.tutorial,
  };
}

export function createTutorialPrograms(): ManagedProgram[] {
  return [
    { id: 't1-probestueck', program: createTutorialT1(), materialId: EXAMPLE_MATERIAL_ID, partId: 'probestueck', setup: 1, tutorial: true },
    { id: 't2-anschlagbolzen', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, partId: 'anschlagbolzen', setup: 1, tutorial: true },
    { id: 't3-distanzbolzen-s1', program: createTutorialT3Setup1(), materialId: EXAMPLE_MATERIAL_ID, partId: 'distanzbolzen', setup: 1, tutorial: true },
    { id: 't3-distanzbolzen-s2', program: createTutorialT3Setup2(), materialId: EXAMPLE_MATERIAL_ID, partId: 'distanzbolzen', setup: 2, tutorial: true },
  ];
}

export function createDefaultTestbenchState(): TestbenchState {
  const managerPrograms = createTutorialPrograms();
  const starter = managerPrograms.find((file) => file.id === 't2-anschlagbolzen') ?? managerPrograms[0];
  if (!starter) throw new Error('Das Tutorialverzeichnis enthält kein Startprogramm.');
  return stateFromProgram(starter, managerPrograms);
}

function stateFromProgram(file: ManagedProgram, managerPrograms: ManagedProgram[]): TestbenchState {
  return {
    program: file.program,
    materialId: file.materialId,
    partId: file.partId,
    setup: file.setup,
    tutorial: file.tutorial,
    activeProgramId: file.id,
    managerPrograms,
  };
}

function migrateLegacy(data: Record<string, unknown>): TestbenchState | null {
  const program = normalizeProgram(data.program);
  if (!program || typeof data.materialId !== 'string') return null;
  const managerPrograms = createTutorialPrograms();
  const partId = typeof data.partId === 'string' ? data.partId : '';
  const setup = data.setup === 2 ? 2 : 1;
  const tutorial = typeof data.tutorial === 'boolean' ? data.tutorial : true;
  const matching = managerPrograms.find((file) => file.program.name === program.name);
  const file: ManagedProgram = matching
    ? { ...matching, program, materialId: data.materialId, partId, setup, tutorial }
    : {
        id: 'restored-current',
        program,
        materialId: data.materialId,
        partId,
        setup,
        tutorial,
      };
  if (matching) {
    const index = managerPrograms.findIndex((candidate) => candidate.id === matching.id);
    managerPrograms[index] = file;
  } else {
    managerPrograms.push(file);
  }
  return stateFromProgram(file, managerPrograms);
}

export function loadTestbench(): TestbenchState | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data)) return null;

    if (!Array.isArray(data.managerPrograms)) return migrateLegacy(data);
    const managerPrograms = data.managerPrograms.map(normalizeManagedProgram).filter((file): file is ManagedProgram => file !== null);
    const activeId = typeof data.activeProgramId === 'string' ? data.activeProgramId : '';
    const active = managerPrograms.find((file) => file.id === activeId) ?? managerPrograms[0];
    if (active) return stateFromProgram(active, managerPrograms);

    const fallback = createTutorialPrograms();
    const starter = fallback[0];
    if (!starter) return null;
    if (
      normalizeProgram(data.program) &&
      typeof data.materialId === 'string' &&
      typeof data.partId === 'string' &&
      (data.setup === 1 || data.setup === 2) &&
      typeof data.tutorial === 'boolean'
    ) {
      return {
        program: normalizeProgram(data.program)!,
        materialId: data.materialId,
        partId: data.partId,
        setup: data.setup,
        tutorial: data.tutorial,
        activeProgramId: '',
        managerPrograms: [],
      };
    }
    return stateFromProgram({ ...starter, id: '' }, []);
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
