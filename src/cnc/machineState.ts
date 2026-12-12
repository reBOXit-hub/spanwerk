import { findPart } from '../data/parts';
import { createInspection, judge, judgeFinished, type Decision, type PartInspection } from './inspection';
import type { ActiveCrash, SavedZeros } from './machineSession';
import type { SingleBlock } from './programRun';
import { StockProfile, type RawProfile } from './stock';
import type { BlankKind } from './workpiece';

/** Zustand der Maschine im Spielstand: was gespannt ist, was am Messplatz liegt, was eingefahren ist. */

export interface SavedInspection {
  nr: number;
  partId: string;
  side: number;
  stock: RawProfile;
  /** abgelesene Werte je Merkmal */
  readings: Record<string, number>;
  decision: Decision;
  finished: boolean;
  /** aus der 1. Spannung übernommene Maße */
  carried?: string[];
}

export interface SavedHalf {
  stock: RawProfile;
  allowance: number | null;
  /** Messwerte der 1. Spannung (fehlen bei älteren Spielständen) */
  measured?: Record<string, number>;
  /** beim nächsten Spannen umgedreht (fehlt bei älteren Ständen: umgedreht) */
  turned?: boolean;
  /** Spannungen, die das Teil schon hinter sich hat (fehlt: 1) */
  setups?: number;
}

export interface SavedClamp {
  kind: BlankKind;
  id: number;
  stock: RawProfile;
  gripDiameter: number;
  protrusion: number;
  knownAllowance: number | null;
  behind: number;
  remainder: boolean;
  touched: boolean;
  finished: boolean;
}

export interface SavedMachine {
  /** Programm, das zuletzt an der Maschine lag */
  jobId: string;
  clampKey: string;
  toolId: string | null;
  pos: { x: number; z: number };
  door: 'zu' | 'offen';
  emergency: boolean;
  override: number;
  single: SingleBlock;
  /** eingefahrene Programme (Kennung, Programmtext) */
  proven: [string, string][];
  timeTravels: number;
  chips: number;
  /** Späne in der Wanne je Werkstoff (kg; fehlt bei älteren Ständen) */
  chipPan?: Record<string, number>;
  series?: { on: boolean; target: number; made: number };
  magazine?: number;
  caughtCount?: number;
  caught?: SavedInspection[];
  loaderWait?: number;
  clamp: SavedClamp | null;
  /** selbst gefertigtes Halbteil, das gerade gespannt ist */
  ownHalf: SavedHalf | null;
  bar: { materialId: string; diameter: number; length: number; end: RawProfile | null } | null;
  barMaterial: string;
  lastClamp: { kind: BlankKind; protrusion: number; back: number; required: number } | null;
  lastClampId: number;
  nextClampId: number;
  clampFront: number;
  fallen: { stock: RawProfile; z: number } | null;
  bench: SavedInspection | null;
  benchJob: string;
  benchSide: number;
  partComplete: boolean;
  /** alle Teile auf dem Messplatz (ältere Spielstände haben nur bench) */
  benchList?: { inspection: SavedInspection; job: string; complete: boolean; turned?: boolean; sample?: boolean }[];
  benchIndex?: number;
  parts: SavedInspection[];
  halves: { partId: string; list: SavedHalf[] }[];
  crash: ActiveCrash | null;
  snapshot: { stock: RawProfile; touched: boolean; pos: { x: number; z: number }; toolId: string | null } | null;
  zeros: SavedZeros;
}

export function saveInspection(i: PartInspection): SavedInspection {
  const readings: Record<string, number> = {};
  for (const row of i.rows) if (row.reading !== null) readings[row.dimension.id] = row.reading;
  const carried = i.rows.filter((r) => r.carried).map((r) => r.dimension.id);
  return { nr: i.nr, partId: i.partId, side: i.side, stock: i.stock.saveRaw(), readings, decision: i.decision, finished: i.finished, ...(carried.length > 0 ? { carried } : {}) };
}

export function loadInspection(saved: SavedInspection): PartInspection | null {
  const part = findPart(saved.partId);
  const stock = StockProfile.loadRaw(saved.stock);
  if (!part || !stock) return null;
  const inspection = createInspection(saved.nr, part, saved.side, stock);
  for (const row of inspection.rows) {
    const reading = saved.readings[row.dimension.id];
    if (reading === undefined) continue;
    row.reading = reading;
    row.status = judge(reading, row.lowerLimit, row.upperLimit);
    if (Array.isArray(saved.carried) && saved.carried.includes(row.dimension.id)) row.carried = true;
  }
  inspection.decision = saved.decision;
  inspection.finished = saved.finished;
  if (saved.finished) judgeFinished(inspection, part);
  return inspection;
}

// ------------------------------------------------------------------ Prüfen

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isText = (v: unknown): v is string => typeof v === 'string';
const KINDS: readonly unknown[] = ['stange', 'gesaegt', 'halbfertig'];

function isRaw(v: unknown): v is RawProfile {
  return (
    isRecord(v) && isNumber(v.zStart) && isNumber(v.dz) && v.dz > 0 && isNumber(v.front) && isNumber(v.back) &&
    Array.isArray(v.runs) && v.runs.every(isNumber) && StockProfile.loadRaw(v as unknown as RawProfile) !== null
  );
}

const isPoint = (v: unknown): v is { x: number; z: number } => isRecord(v) && isNumber(v.x) && isNumber(v.z);
/** Messwerte: Kennung → Zahl */
export const isReadings = (v: unknown): v is Record<string, number> => isRecord(v) && Object.values(v).every(isNumber);
const isHalf = (v: unknown): v is SavedHalf => isRecord(v) && isRaw(v.stock) && (v.allowance === null || isNumber(v.allowance)) && (v.measured === undefined || isReadings(v.measured));

function isInspection(v: unknown): v is SavedInspection {
  return (
    isRecord(v) && isNumber(v.nr) && isText(v.partId) && isNumber(v.side) && v.side >= 1 && isRaw(v.stock) &&
    isRecord(v.readings) && Object.values(v.readings).every(isNumber) &&
    (v.decision === 'offen' || v.decision === 'verwendet' || v.decision === 'ausschuss') && typeof v.finished === 'boolean'
  );
}

function isClamp(v: unknown): v is SavedClamp {
  return (
    isRecord(v) && KINDS.includes(v.kind) && [v.id, v.gripDiameter, v.protrusion, v.behind].every(isNumber) && isRaw(v.stock) &&
    (v.knownAllowance === null || isNumber(v.knownAllowance)) && [v.remainder, v.touched, v.finished].every((b) => typeof b === 'boolean')
  );
}

function isCrash(v: unknown): v is ActiveCrash {
  return isRecord(v) && isText(v.kind) && isText(v.level) && isText(v.title) && isText(v.explanation) && [v.euros, v.minutes].every(isNumber) && isRecord(v.point);
}

/** Gespeicherten Maschinenzustand prüfen. Unbrauchbare Teile fallen weg; null = alles unbrauchbar. */
export function parseMachine(v: unknown, zeros: SavedZeros | null): SavedMachine | null {
  if (!isRecord(v) || !isText(v.jobId) || !isText(v.clampKey) || !isPoint(v.pos)) return null;
  const num = (x: unknown, fallback: number) => (isNumber(x) ? x : fallback);
  const { lastClamp: last, bar, fallen, snapshot } = v;
  return {
    jobId: v.jobId,
    clampKey: v.clampKey,
    toolId: isText(v.toolId) ? v.toolId : null,
    pos: { x: v.pos.x, z: v.pos.z },
    door: v.door === 'offen' ? 'offen' : 'zu',
    emergency: v.emergency === true,
    override: Math.min(1.2, Math.max(0, num(v.override, 1))),
    single: v.single === 'aus' || v.single === 'satz' ? v.single : 'schritt',
    proven: Array.isArray(v.proven) ? v.proven.filter((p): p is [string, string] => Array.isArray(p) && isText(p[0]) && isText(p[1])) : [],
    timeTravels: num(v.timeTravels, 0),
    chips: num(v.chips, 0),
    chipPan: isRecord(v.chipPan) ? (Object.fromEntries(Object.entries(v.chipPan).filter(([, kg]) => isNumber(kg) && kg >= 0)) as Record<string, number>) : {},
    series: isRecord(v.series) && typeof v.series.on === 'boolean' && isNumber(v.series.target) && isNumber(v.series.made) ? { on: v.series.on, target: v.series.target, made: v.series.made } : { on: false, target: 0, made: 0 },
    magazine: Math.max(0, num(v.magazine, 0)),
    caughtCount: Math.max(0, num(v.caughtCount, 0)),
    caught: Array.isArray(v.caught) ? v.caught.filter(isInspection) : [],
    loaderWait: Math.max(0, num(v.loaderWait, 0)),
    clamp: isClamp(v.clamp) ? v.clamp : null,
    ownHalf: isHalf(v.ownHalf) ? v.ownHalf : null,
    bar:
      isRecord(bar) && isText(bar.materialId) && isNumber(bar.diameter) && isNumber(bar.length) && (bar.end === null || isRaw(bar.end))
        ? { materialId: bar.materialId, diameter: bar.diameter, length: bar.length, end: bar.end }
        : null,
    barMaterial: isText(v.barMaterial) ? v.barMaterial : '',
    lastClamp: isRecord(last) && KINDS.includes(last.kind) && [last.protrusion, last.back, last.required].every(isNumber) ? (last as unknown as SavedMachine['lastClamp']) : null,
    lastClampId: num(v.lastClampId, 0),
    nextClampId: num(v.nextClampId, 1),
    clampFront: num(v.clampFront, 0),
    fallen: isRecord(fallen) && isNumber(fallen.z) && isRaw(fallen.stock) ? { stock: fallen.stock, z: fallen.z } : null,
    bench: isInspection(v.bench) ? v.bench : null,
    benchJob: isText(v.benchJob) ? v.benchJob : '',
    benchSide: isNumber(v.benchSide) && v.benchSide >= 1 ? Math.floor(v.benchSide) : 1,
    partComplete: v.partComplete === true,
    benchList: Array.isArray(v.benchList)
      ? v.benchList.filter((b): b is NonNullable<SavedMachine['benchList']>[number] => isRecord(b) && isInspection(b.inspection) && isText(b.job)).map((b) => ({ inspection: b.inspection, job: b.job, complete: b.complete === true, ...(typeof b.turned === 'boolean' ? { turned: b.turned } : {}), ...(b.sample === true ? { sample: true } : {}) }))
      : [],
    benchIndex: num(v.benchIndex, 0),
    parts: Array.isArray(v.parts) ? v.parts.filter(isInspection) : [],
    halves: Array.isArray(v.halves) ? v.halves.filter((h): h is SavedMachine['halves'][number] => isRecord(h) && isText(h.partId) && Array.isArray(h.list) && h.list.every(isHalf)) : [],
    crash: isCrash(v.crash) ? v.crash : null,
    snapshot:
      isRecord(snapshot) && isRaw(snapshot.stock) && isPoint(snapshot.pos) && typeof snapshot.touched === 'boolean'
        ? { stock: snapshot.stock, touched: snapshot.touched, pos: snapshot.pos, toolId: isText(snapshot.toolId) ? snapshot.toolId : null }
        : null,
    zeros: zeros ?? { zeros: [], owners: [] },
  };
}
