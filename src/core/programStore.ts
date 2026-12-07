import type { ContourElement } from '../cnc/contour';
import { createDefaultHeader, nextContourName, type AbspanenStep, type EdgeTreatment, type KonturAbspanenStep, type KonturStep, type Program, type ProgramHeader, type ProgramStep, type SpeedMode, type StechenStep } from '../cnc/program';
import {
  createTutorialT2,
  createTutorialT3Setup1,
  createTutorialT3Setup2,
  EXAMPLE_MATERIAL_ID,
  roughFirst,
} from '../data/examplePrograms';

import { DEFAULT_FOLDERS, normalizeFolders, TUTORIAL_FOLDER } from '../cnc/programLibrary';

/**
 * Programmbibliothek und aktives Programm: gehört zum Spielstand. Hier stehen Startzustand,
 * Prüfung gespeicherter Daten und die Anpassung älterer Stände.
 */

export interface ManagedProgram {
  id: string;
  program: Program;
  materialId: string;
  partId: string;
  tutorial: boolean;
  /** Ordner im Programm-Manager (Pfad) */
  folder: string;
  /** Auftrag, für den das Programm geschrieben ist (fehlt = ohne Auftrag, dann zählt nur die Zeichnung) */
  orderId?: number;
}

export interface TestbenchState {
  program: Program;
  materialId: string;
  partId: string;
  tutorial: boolean;
  activeProgramId: string;
  managerPrograms: ManagedProgram[];
  folders: string[];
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

const BOHREN_NUMBERS = ['edge', 'F', 'speed', 'Z0', 'Z1', 'diameter', 'infeed'] as const;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): number | null | undefined => (v === null ? null : num(v) ? v : undefined);

/** Kontur-Elemente; null = kaputt */
function normalizeElements(value: unknown): ContourElement[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) return null;
  const list: ContourElement[] = [];
  for (const raw of value) {
    if (!isRecord(raw) || (raw.kind !== 'gerade' && raw.kind !== 'konvex' && raw.kind !== 'konkav')) return null;
    const X = numOrNull(raw.X);
    const Z = numOrNull(raw.Z);
    const A = numOrNull(raw.A);
    if (X === undefined || Z === undefined || A === undefined || !num(raw.R)) return null;
    const transition = normalizeEdges([raw.transition], 1)?.[0];
    if (!transition) return null;
    list.push({ kind: raw.kind, X, Z, A, R: raw.R, transition });
  }
  return list;
}

function normalizeContourCycle(value: Record<string, unknown>, speedMode: SpeedMode | null): KonturAbspanenStep | null {
  const keys = ['edge', 'F', 'speed', 'XA', 'infeed', 'UX', 'UZ'];
  if (typeof value.tool !== 'string' || !speedMode || !keys.every((k) => num(value[k]))) return null;
  return {
    kind: 'konturabspanen', tool: value.tool, edge: value.edge as number, F: value.F as number, speedMode, speed: value.speed as number,
    machining: value.machining === 'schlichten' ? 'schlichten' : 'schruppen', XA: value.XA as number,
    infeed: value.infeed as number, UX: value.UX as number, UZ: value.UZ as number,
  };
}

function normalizeNewStep(value: Record<string, unknown>): ProgramStep | ProgramStep[] | null | undefined {
  const speedMode = value.speedMode === 'S' ? 'S' : value.speedMode === 'V' ? 'V' : null;
  if (value.kind === 'gewinde') {
    const keys = ['edge', 'speed', 'P', 'X0', 'Z0', 'Z1', 'H1', 'cuts', 'idle'];
    if (typeof value.tool !== 'string' || !speedMode || !keys.every((k) => num(value[k]))) return null;
    return {
      kind: 'gewinde', position: value.position === 'innen' ? 'innen' : 'aussen', tool: value.tool, edge: value.edge as number, speedMode, speed: value.speed as number,
      P: value.P as number, F: value.P as number, X0: value.X0 as number, Z0: value.Z0 as number, Z1: value.Z1 as number, H1: value.H1 as number,
      cuts: value.cuts as number, infeedMode: value.infeedMode === 'linear' ? 'linear' : 'degressiv', idle: value.idle as number,
    };
  }
  if (value.kind === 'gewindebohren') {
    const keys = ['edge', 'speed', 'P', 'Z0', 'Z1'];
    if (typeof value.tool !== 'string' || !keys.every((k) => num(value[k]))) return null;
    return { kind: 'gewindebohren', tool: value.tool, edge: value.edge as number, speedMode: 'S', speed: value.speed as number, P: value.P as number, F: value.P as number, Z0: value.Z0 as number, Z1: value.Z1 as number };
  }
  if (value.kind === 'freistich') {
    const keys = ['edge', 'F', 'speed', 'X0', 'Z0', 'P'];
    if (typeof value.tool !== 'string' || !speedMode || !keys.every((k) => num(value[k]))) return null;
    if (value.form !== 'E' && value.form !== 'F' && value.form !== 'DIN76') return null;
    return {
      kind: 'freistich', form: value.form, tool: value.tool, edge: value.edge as number, F: value.F as number, speedMode, speed: value.speed as number, X0: value.X0 as number, Z0: value.Z0 as number, P: value.P as number,
      // ältere Programme kannten nur den Schnitt entlang der Form
      machining: value.machining === 'schruppen' ? 'schruppen' : 'schlichten',
      infeed: num(value.infeed) ? (value.infeed as number) : 0.5,
      U: num(value.U) ? (value.U as number) : 0.2,
    };
  }
  if (value.kind === 'kontur') {
    const elements = normalizeElements(value.elements);
    if (!elements || !num(value.X0) || !num(value.Z0)) return null;
    const contour: KonturStep = {
      kind: 'kontur', name: typeof value.name === 'string' ? value.name : 'KONTUR_1', ...(value.position === 'innen' ? { position: 'innen' as const } : {}),
      X0: value.X0, Z0: value.Z0, elements,
    };
    // Früher war die Kontur ein Zyklus mit Werkzeug: Dann wird daraus Kontur + Abspanen Kontur
    if (typeof value.tool !== 'string') return contour;
    const cycle = normalizeContourCycle({ ...value, kind: 'konturabspanen' }, speedMode);
    return cycle ? [contour, cycle] : null;
  }
  if (value.kind === 'konturabspanen') return normalizeContourCycle(value, speedMode);
  if (value.kind === 'konturstechen') {
    const cycle = normalizeContourCycle(value, speedMode);
    return cycle ? { ...cycle, kind: 'konturstechen' } : null;
  }
  return undefined;
}

function normalizeStep(value: unknown): ProgramStep | ProgramStep[] | null {
  if (!isRecord(value)) return null;
  const newer = normalizeNewStep(value);
  if (newer !== undefined) return newer;
  if (value.kind === 'bohren') {
    if (
      typeof value.tool !== 'string' ||
      (value.speedMode !== 'V' && value.speedMode !== 'S') ||
      !BOHREN_NUMBERS.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]))
    ) return null;
    return {
      kind: 'bohren',
      operation: 'mittig',
      tool: value.tool,
      edge: value.edge as number,
      F: value.F as number,
      speedMode: value.speedMode,
      speed: value.speed as number,
      Z0: value.Z0 as number,
      depthMode: value.depthMode === 'durchmesser' ? 'durchmesser' : 'tiefe',
      depthRef: value.depthRef === 'schaft' ? 'schaft' : 'spitze',
      Z1: value.Z1 as number,
      diameter: value.diameter as number,
      infeed: value.infeed as number,
      peck: value.peck === 'spanbruch' ? 'spanbruch' : 'entspaenen',
    };
  }
  if (value.kind === 'stechen') {
    if (
      (value.operation !== 'abstechen' && value.operation !== 'einstechen') ||
      typeof value.tool !== 'string' ||
      (value.speedMode !== 'V' && value.speedMode !== 'S') ||
      !STECHEN_NUMBERS.every((key) => typeof value[key] === 'number' && Number.isFinite(value[key]))
    ) return null;
    const edges = normalizeEdges(value.edges, 4);
    if (!edges) return null;
    // XR/SR gibt es erst seit dem eigenen Abstich-Zyklus: ältere Programme laufen ohne Reduzierung
    const XR = typeof value.XR === 'number' && Number.isFinite(value.XR) ? value.XR : 0;
    const SR = typeof value.SR === 'number' && Number.isFinite(value.SR) ? value.SR : 0;
    return { ...value, edges, XR, SR } as unknown as StechenStep;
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
      XR: 0,
      SR: 0,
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
  // Lage: nur „innen“ wird gespeichert, sonst gilt außen (ältere Programme kennen das Feld nicht)
  const { position, ...rest } = value;
  return { ...rest, edges, ...(position === 'innen' ? { position: 'innen' } : {}) } as AbspanenStep;
}

function normalizeProgram(value: unknown): Program | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !isRecord(value.header) || !Array.isArray(value.steps)) {
    return null;
  }
  const header = value.header;
  // „Halbteil“ gab es kurz als Rohteilform; gespannt wird es jetzt erst an der Maschine
  if (header.blank !== 'rohr') header.blank = 'zylinder';
  if (!HEADER_NUMBERS.every((key) => typeof header[key] === 'number')) return null;
  const steps = value.steps.map(normalizeStep);
  if (steps.some((step) => step === null)) return null;
  const flat = (steps as (ProgramStep | ProgramStep[])[]).flat();
  // Alte Konturen hießen alle KONTUR_1: beim Umwandeln durchzählen
  const names = new Set<string>();
  for (const step of flat) {
    if (step.kind !== 'kontur') continue;
    if (names.has(step.name.toUpperCase())) step.name = nextContourName(flat.filter((s) => s !== step));
    names.add(step.name.toUpperCase());
  }
  return { name: value.name, header: header as unknown as ProgramHeader, steps: flat };
}

function normalizeManagedProgram(value: unknown): ManagedProgram | null {
  if (!isRecord(value)) return null;
  const program = normalizeProgram(value.program);
  if (
    typeof value.id !== 'string' ||
    !program ||
    typeof value.materialId !== 'string' ||
    typeof value.partId !== 'string' ||
    typeof value.tutorial !== 'boolean'
  ) return null;
  return {
    id: value.id,
    program,
    materialId: value.materialId,
    partId: value.partId,
    tutorial: value.tutorial,
    folder: typeof value.folder === 'string' && value.folder !== '' ? value.folder : TUTORIAL_FOLDER,
    ...(typeof value.orderId === 'number' && Number.isFinite(value.orderId) ? { orderId: value.orderId } : {}),
  };
}

/**
 * Gespeicherte Tutorial-Programme aus M2 waren zu kurz ausgespannt: Seit M3 gibt es echte
 * Spannbacken, und der Abstecher wäre hineingefahren. Nur unveränderte alte Köpfe anpassen.
 */
function makeRoomForJaws(file: ManagedProgram): void {
  const h = file.program.header;
  if (file.id === 't2-anschlagbolzen' && h.ZB === -32 && h.ZI === -40) Object.assign(h, { ZB: -36, ZI: -50 });
  if (file.id === 't3-distanzbolzen-s1' && h.ZB === -42 && h.ZI === -45) Object.assign(h, { ZB: -46, ZI: -60 });
  if (file.id === 't3-distanzbolzen-s2' && h.ZB === -37 && h.ZI === -40) Object.assign(h, { ZB: -25 });
  addAllowance(file);
  faceBeforeTurning(file);
  partOffWithReduction(file);
}

/** Tutorial-Abstiche liefen früher mit fester Drehzahl 900: unverändert auf vc 150 mit XR 3 / SR 500 umstellen. */
function partOffWithReduction(file: ManagedProgram): void {
  if (file.id !== 't2-anschlagbolzen' && file.id !== 't3-distanzbolzen-s1') return;
  for (const step of file.program.steps) {
    if (step.kind !== 'stechen' || step.operation !== 'abstechen') continue;
    if (step.speedMode === 'S' && step.speed === 900 && step.XR === 0) Object.assign(step, { speedMode: 'V', speed: 150, XR: 3, SR: 500 });
  }
}

/**
 * Im Tutorial wird erst geschruppt (plan, dann längs), dann geschlichtet. Eine Zeit lang lag T2 als
 * „plan fertig, dann längs“ vor: diese unveränderte Reihenfolge zurückstellen.
 */
function faceBeforeTurning(file: ManagedProgram): void {
  if (file.id !== 't2-anschlagbolzen') return;
  const pattern = file.program.steps.slice(0, 4).map((s) => (s.kind === 'abspanen' ? `${s.direction}-${s.machining}` : s.kind)).join(',');
  if (pattern === 'plan-schruppen,plan-schlichten,laengs-schruppen,laengs-schlichten') file.program.steps = roughFirst(file.program.steps);
}

/** T3 bekam Aufmaß für die zweite Seite (heute 0,2 mm), G54 und 10 mm Ausspannlänge: unveränderte alte Werte nachziehen. */
function addAllowance(file: ManagedProgram): void {
  const { header, steps } = file.program;
  if (file.id === 't3-distanzbolzen-s1') {
    const cutoff = steps.find((step) => step.kind === 'stechen' && step.operation === 'abstechen');
    if (cutoff?.kind !== 'stechen') return;
    if (cutoff.Z0 === -40.5) cutoff.Z0 = -40.2;
    if (cutoff.Z0 !== -40) return;
    cutoff.Z0 = -40.2;
    steps.forEach((step, index) => {
      if (step.kind !== 'abspanen') return;
      if (step.Z1 === -40) step.Z1 = -41;
      if (index === 0 && step.direction === 'plan' && step.UZ === 0.1) step.UZ = 0;
    });
  }
  const face = steps[0];
  if (file.id !== 't3-distanzbolzen-s2' || face?.kind !== 'abspanen') return;
  if ((header.ZA === 0 && face.Z0 === 0.2) || (header.ZA === 0.5 && face.Z0 === 0.5)) {
    header.ZA = 0.2;
    face.Z0 = 0.2;
  }
  if (header.workOffset === 'G55' && header.ZB === -25) Object.assign(header, { workOffset: 'G54', ZB: -10 });
}

export function createTutorialPrograms(): ManagedProgram[] {
  return [
    { id: 't2-anschlagbolzen', program: createTutorialT2(), materialId: EXAMPLE_MATERIAL_ID, partId: 'anschlagbolzen', tutorial: true, folder: TUTORIAL_FOLDER },
    { id: 't3-distanzbolzen-s1', program: createTutorialT3Setup1(), materialId: EXAMPLE_MATERIAL_ID, partId: 'distanzbolzen', tutorial: true, folder: TUTORIAL_FOLDER },
    { id: 't3-distanzbolzen-s2', program: createTutorialT3Setup2(), materialId: EXAMPLE_MATERIAL_ID, partId: 'distanzbolzen', tutorial: true, folder: TUTORIAL_FOLDER },
  ];
}

export function createDefaultTestbenchState(): TestbenchState {
  const managerPrograms = createTutorialPrograms();
  const starter = managerPrograms.find((file) => file.id === 't2-anschlagbolzen') ?? managerPrograms[0];
  if (!starter) throw new Error('Das Tutorialverzeichnis enthält kein Startprogramm.');
  return stateFromProgram(starter, managerPrograms);
}

/** Kein Programm geöffnet: Von Hand drehen geht trotzdem, mit den Startwerten des Programmkopfs. */
export function emptyProgram(): Pick<TestbenchState, 'program' | 'materialId' | 'partId' | 'tutorial' | 'activeProgramId'> {
  return { program: { name: '', header: createDefaultHeader(), steps: [] }, materialId: EXAMPLE_MATERIAL_ID, partId: '', tutorial: false, activeProgramId: '' };
}

/** Neues Spiel mit Tutorial: keine Programme, die schreibt der Spieler alle selbst. */
export function createTutorialLibrary(): TestbenchState {
  return { ...emptyProgram(), managerPrograms: [], folders: [...DEFAULT_FOLDERS] };
}

/** Das leere Übungsprogramm T1 gibt es nicht mehr; aus älteren Spielständen verschwindet es, wenn nichts darin steht. */
const isOldT1 = (file: ManagedProgram) => file.id === 't1-probestueck' && file.program.steps.length === 0;

/** Musterprogramm in den Ordner „Tutorials/Muster“ legen (nach der Lektion zum Nachsehen) */
export const SAMPLE_FOLDER = `${TUTORIAL_FOLDER}/Muster`;

export function addSamples(state: TestbenchState, ids: readonly string[]): void {
  for (const file of createTutorialPrograms()) {
    if (!ids.includes(file.id) || state.managerPrograms.some((f) => f.id === file.id)) continue;
    state.managerPrograms.push({ ...file, folder: SAMPLE_FOLDER });
    state.folders = normalizeFolders([...state.folders, SAMPLE_FOLDER], []);
  }
}

function stateFromProgram(file: ManagedProgram, managerPrograms: ManagedProgram[], folders: string[] = [...DEFAULT_FOLDERS]): TestbenchState {
  return {
    program: file.program,
    materialId: file.materialId,
    partId: file.partId,
    tutorial: file.tutorial,
    activeProgramId: file.id,
    managerPrograms,
    folders,
  };
}

function migrateLegacy(data: Record<string, unknown>): TestbenchState | null {
  const program = normalizeProgram(data.program);
  if (!program || typeof data.materialId !== 'string') return null;
  const managerPrograms = createTutorialPrograms();
  const partId = typeof data.partId === 'string' ? data.partId : '';
  const tutorial = typeof data.tutorial === 'boolean' ? data.tutorial : true;
  const matching = managerPrograms.find((file) => file.program.name === program.name);
  const file: ManagedProgram = matching
    ? { ...matching, program, materialId: data.materialId, partId, tutorial }
    : {
        id: 'restored-current',
        program,
        materialId: data.materialId,
        partId,
        tutorial,
        folder: TUTORIAL_FOLDER,
      };
  if (matching) {
    const index = managerPrograms.findIndex((candidate) => candidate.id === matching.id);
    managerPrograms[index] = file;
  } else {
    managerPrograms.push(file);
  }
  makeRoomForJaws(file);
  return stateFromProgram(file, managerPrograms);
}

/** Gespeicherte Bibliothek lesen; null = unbrauchbar */
export function parseLibrary(data: unknown): TestbenchState | null {
  if (!isRecord(data)) return null;
  if (!Array.isArray(data.managerPrograms)) return migrateLegacy(data);
  const managerPrograms = data.managerPrograms.map(normalizeManagedProgram).filter((file): file is ManagedProgram => file !== null && !isOldT1(file));
  const activeId = typeof data.activeProgramId === 'string' ? data.activeProgramId : '';
  managerPrograms.forEach(makeRoomForJaws);
  const folders = normalizeFolders(data.folders, managerPrograms.map((file) => file.folder));
  if (activeId === '' || activeId === 't1-probestueck') return { ...emptyProgram(), managerPrograms, folders };
  const active = managerPrograms.find((file) => file.id === activeId) ?? managerPrograms[0];
  if (active) return stateFromProgram(active, managerPrograms, folders);

  const program = normalizeProgram(data.program);
  if (program && typeof data.materialId === 'string' && typeof data.partId === 'string' && typeof data.tutorial === 'boolean') {
    return { program, materialId: data.materialId, partId: data.partId, tutorial: data.tutorial, activeProgramId: '', managerPrograms: [], folders };
  }
  return { ...emptyProgram(), managerPrograms: [], folders };
}

/** Kopie zum Speichern */
export function copyLibrary(state: TestbenchState): TestbenchState {
  return structuredClone(state);
}
