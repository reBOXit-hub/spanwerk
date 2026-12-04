import { defaultOverhang, OVERHANG_RANGE } from './toolOverhang';
import { boringBar, boringBarGeometry, drillTool, insertCorners, isDrillKind, isInnerKind, isThreadKind, ROUND_INSERT, roundTool, threadTool, TOOLS, type ToolCatalog, type ToolData, type ToolKind } from '../data/tools';

/**
 * Werkzeugtabelle der Maschine (Konzept 10.1 „Werkzeugliste“ und 11 „Einrichten“):
 * Revolverplätze, virtuelles Magazin, Korrekturwerte und Verschleiß.
 * Wird ein Werkzeug in einen Platz geladen, ist es eingebaut. Vermessen wird
 * mit dem Messtaster der Maschine (machineSession.ts).
 */
export interface ToolEntry extends ToolData {
  /** Werkzeuglänge in X (Durchmessermaß wie an der Steuerung) in mm */
  lengthX: number;
  /** Werkzeuglänge in Z in mm */
  lengthZ: number;
  /** Verschleißkorrektur ΔX (Durchmesser) und ΔZ in mm */
  wearX: number;
  wearZ: number;
  /** verbrauchte Standzeit als Anteil 0 … 1 (1 = Schneide verbraucht) */
  wear: number;
  /** gesamte Schnittzeit der Schneide in min */
  cuttingMinutes: number;
  /** true, wenn Länge X und Z mit dem Messtaster vermessen sind */
  measured: boolean;
  /** Nummer der eingesetzten Platte; jede neue Platte sitzt ein paar Hundertstel anders */
  plateNo: number;
  /** Zufallszahl 0 … 1 der Einbaulage: so weit liegen die Schätzwerte daneben, bis vermessen wird */
  mountSeed: number;
  /** Ausspannung in mm: so weit steht das Werkzeug aus der Aufnahme */
  overhang: number;
  /** Schneide gebrochen: erst eine neue Platte einsetzen */
  broken?: boolean;
  /** Ecke der eingesetzten Platte (0 = erste); „Ecke drehen“ zählt hoch */
  cornerNo?: number;
}

export interface ToolTable {
  /** Revolverplätze 1 … n, je der Werkzeugname oder null */
  slots: (string | null)[];
  /** alle Werkzeuge (im Revolver und im Magazin) */
  tools: ToolEntry[];
}

export type WorkOffsetName = 'G54' | 'G55' | 'G56' | 'G57';
export const WORK_OFFSET_NAMES: readonly WorkOffsetName[] = ['G54', 'G55', 'G56', 'G57'];
export type WorkOffsets = Record<WorkOffsetName, { X: number; Z: number }>;

export type ToolResult = { ok: true; table: ToolTable } | { ok: false; message: string };

/** Startlängen: grobe Schätzwerte, bis das Werkzeug vermessen ist */
export const DEFAULT_LENGTHS: Record<'drehen-aussen' | 'abstecher' | 'gewinde-aussen', { X: number; Z: number }> = {
  'drehen-aussen': { X: 60, Z: 30 },
  abstecher: { X: 70, Z: 25 },
  'gewinde-aussen': { X: 62, Z: 28 },
};

/** So weit ragt die Spannzangenaufnahme der Bohrwerkzeuge vor die Revolverfläche (mm) */
const DRILL_MOUNT_Z = 48;

/**
 * Längen eines Werkzeugs, wie sie ungefähr im Revolver sitzen. Bohrwerkzeuge stehen axial in der
 * Drehmitte: X = 0, Z = Aufnahme plus Ausspannung.
 */
export function defaultLengths(tool: Pick<ToolData, 'kind' | 'cuttingWidth'> & { diameter?: number | null; overhang?: number }): { X: number; Z: number } {
  if (isDrillKind(tool.kind)) return { X: 0, Z: DRILL_MOUNT_Z + (tool.overhang ?? defaultOverhang(tool)) };
  // Bohrstange: axial wie ein Bohrer, die Spitze steht um die Spitzenhöhe über der Achse (X ist ein Ø-Maß)
  if (isInnerKind(tool.kind)) {
    return { X: -2 * boringBarGeometry(tool.diameter ?? 8).tipHeight, Z: DRILL_MOUNT_Z + (tool.overhang ?? defaultOverhang(tool)) };
  }
  return DEFAULT_LENGTHS[tool.kind as 'drehen-aussen' | 'abstecher' | 'gewinde-aussen'];
}

/** Steht das Werkzeug axial im Revolver (Bohrer, Bohrstange)? Dann ändert die Ausspannung die Länge Z, sonst X. */
export function isAxialTool(kind: ToolKind): boolean {
  return isDrillKind(kind) || isInnerKind(kind);
}

export function toEntry(tool: ToolData, lengths = defaultLengths(tool), mountSeed = Math.random()): ToolEntry {
  return { ...tool, lengthX: lengths.X, lengthZ: lengths.Z, wearX: 0, wearZ: 0, wear: 0, cuttingMinutes: 0, measured: false, plateNo: 0, mountSeed, overhang: defaultOverhang(tool) };
}

/** Start der Testbank: Schrupper, Schlichter, Abstecher im Revolver, Bohrer im Magazin. */
export function createDefaultToolTable(slotCount: number, random: () => number = Math.random): ToolTable {
  const slots: (string | null)[] = Array.from({ length: slotCount }, () => null);
  const loaded = ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3'];
  loaded.forEach((id, index) => {
    if (index < slotCount) slots[index] = id;
  });
  return { slots, tools: TOOLS.map((tool) => toEntry(tool, undefined, random())) };
}

export function findTool(table: ToolTable, id: string): ToolEntry | undefined {
  return table.tools.find((tool) => tool.id === id);
}

/** Platznummer (1 …) eines geladenen Werkzeugs oder null, wenn es im Magazin liegt. */
export function slotOf(table: ToolTable, id: string): number | null {
  const index = table.slots.indexOf(id);
  return index < 0 ? null : index + 1;
}

export function magazineTools(table: ToolTable): ToolEntry[] {
  return table.tools.filter((tool) => !table.slots.includes(tool.id));
}

/** Alle Werkzeuge nach Name (für Simulation und Prüfung). */
export function toolCatalog(table: ToolTable): ToolCatalog {
  return new Map(table.tools.map((tool) => [tool.id, tool]));
}

export function loadedToolIds(table: ToolTable): ReadonlySet<string> {
  return new Set(table.slots.filter((id): id is string => id !== null));
}

/** Werkzeug aus dem Magazin in einen Revolverplatz laden (slot = 1 …; ohne Angabe: erster freier). */
export function loadTool(table: ToolTable, id: string, slot?: number): ToolResult {
  if (!findTool(table, id)) return { ok: false, message: `Werkzeug „${id}“ gibt es nicht.` };
  const current = slotOf(table, id);
  if (current !== null) return { ok: false, message: `${id} steckt schon auf Platz ${current}.` };
  const index = slot === undefined ? table.slots.indexOf(null) : slot - 1;
  if (index < 0) return { ok: false, message: 'Der Revolver ist voll. Entlade zuerst ein Werkzeug.' };
  if (index >= table.slots.length) return { ok: false, message: `Den Platz ${slot} gibt es nicht.` };
  if (table.slots[index] !== null) return { ok: false, message: `Platz ${index + 1} ist belegt. Entlade zuerst ${table.slots[index]}.` };
  const slots = [...table.slots];
  slots[index] = id;
  return { ok: true, table: { ...table, slots } };
}

/** Werkzeug von einem Revolverplatz ins Magazin zurücklegen. */
export function unloadTool(table: ToolTable, slot: number): ToolResult {
  const id = table.slots[slot - 1];
  if (!id) return { ok: false, message: `Platz ${slot} ist leer.` };
  const slots = [...table.slots];
  slots[slot - 1] = null;
  return { ok: true, table: { ...table, slots } };
}

/** Prüft ein Werkzeug auf sinnvolle Werte. Leere Liste = in Ordnung. */
export function validateToolEntry(tool: ToolEntry): string[] {
  const problems: string[] = [];
  if (!/^[A-Z0-9_]{2,16}$/.test(tool.id)) problems.push('Der Name braucht 2–16 Zeichen: A–Z, 0–9 und _.');
  const finite = [tool.noseRadius, tool.lengthX, tool.lengthZ, tool.wearX, tool.wearZ];
  if (!finite.every(Number.isFinite)) problems.push('Alle Werte müssen gültige Zahlen sein.');
  // Bohrstangen: Die Schneide steht über der Achse der Aufnahme, Länge X ist dann negativ
  const minX = isInnerKind(tool.kind) ? -100 : 0;
  if (tool.lengthX < minX || tool.lengthZ < 0 || tool.lengthX > 300 || tool.lengthZ > 300) {
    problems.push(isInnerKind(tool.kind) ? 'Länge X: −100 bis 300 mm, Länge Z: 0 bis 300 mm.' : 'Länge X und Länge Z müssen zwischen 0 und 300 mm liegen.');
  }
  if (Math.abs(tool.wearX) > 1 || Math.abs(tool.wearZ) > 1) {
    problems.push('Verschleißkorrekturen über ±1 mm sind unrealistisch. Prüfe Maß und Werkzeug.');
  }
  if (!isDrillKind(tool.kind) && !(tool.overhang >= OVERHANG_RANGE.min && tool.overhang <= OVERHANG_RANGE.max)) {
    problems.push(`Ausspannung: ${OVERHANG_RANGE.min} bis ${OVERHANG_RANGE.max} mm.`);
  }
  if (tool.kind === 'drehen-aussen' && tool.insertAngle === ROUND_INSERT) {
    if (!(tool.noseRadius >= 3 && tool.noseRadius <= 8)) problems.push('Rundplatte: Ø 6 bis 16 mm.');
  } else if (tool.kind === 'drehen-aussen') {
    if (tool.insertAngle === null || ![35, 55, 80].includes(tool.insertAngle)) problems.push('Plattenwinkel: 35°, 55° oder 80°.');
    if (!(tool.noseRadius >= 0.2 && tool.noseRadius <= 1.6)) problems.push('Eckenradius rε: 0,2 bis 1,6 mm.');
  } else if (tool.kind === 'drehen-innen') {
    if (tool.insertAngle === null || ![35, 55, 80].includes(tool.insertAngle)) problems.push('Plattenwinkel: 35°, 55° oder 80°.');
    if (!(tool.noseRadius >= 0.2 && tool.noseRadius <= 1.2)) problems.push('Eckenradius rε: 0,2 bis 1,2 mm.');
    if (tool.diameter === null || !(tool.diameter >= 6 && tool.diameter <= 32)) problems.push('Schaft-Ø der Bohrstange: 6 bis 32 mm.');
  } else if (tool.kind === 'abstecher') {
    if (!(tool.cuttingWidth >= 1.5 && tool.cuttingWidth <= 6)) problems.push('Schneidenbreite: 1,5 bis 6 mm.');
  } else if (isDrillKind(tool.kind)) {
    if (tool.diameter === null || !(tool.diameter >= 1 && tool.diameter <= 32)) problems.push('Bohrer-Ø: 1 bis 32 mm.');
  }
  return problems;
}

/**
 * Baut aus den wenigen Eingaben (Typ, Name, Plattenwinkel, rε, Breite, Ø, Längen)
 * ein vollständiges Werkzeug. Die übrigen Einsatzgrenzen sind Spielwerte je Typ.
 */
export function buildTool(input: {
  id: string;
  kind: ToolKind;
  insertAngle?: number;
  noseRadius?: number;
  cuttingWidth?: number;
  diameter?: number;
  lengthX: number;
  lengthZ: number;
}): ToolEntry {
  const id = input.id.trim().toUpperCase();
  const base = { lengthX: input.lengthX, lengthZ: input.lengthZ, wearX: 0, wearZ: 0, wear: 0, cuttingMinutes: 0, measured: false, plateNo: 0, mountSeed: Math.random() };
  const withOverhang = (tool: Omit<ToolEntry, 'overhang'>): ToolEntry => ({ ...tool, overhang: defaultOverhang(tool) });
  if (input.kind === 'abstecher') {
    const width = input.cuttingWidth ?? 3;
    return withOverhang({
      ...base,
      id,
      label: `Abstechwerkzeug ${width} mm`,
      kind: 'abstecher',
      cuttingMaterial: 'HM',
      insertAngle: null,
      noseRadius: 0,
      cuttingWidth: width,
      cuttingEdgePosition: 0,
      diameter: null,
      maxDepth: 10,
      cuttingEdgeLength: width,
      feedRange: [0.03, 0.05 * width],
    });
  }
  if (isDrillKind(input.kind)) {
    const d = input.diameter ?? 8;
    return withOverhang({ ...base, ...drillTool(input.kind, d, id) });
  }
  if (isThreadKind(input.kind)) return withOverhang({ ...base, ...threadTool(input.kind === 'gewinde-innen', id) });
  if (input.kind === 'drehen-aussen' && input.insertAngle === ROUND_INSERT) return withOverhang({ ...base, ...roundTool(2 * (input.noseRadius ?? 6), id) });
  if (input.kind === 'drehen-innen') {
    return withOverhang({ ...base, ...boringBar(input.diameter ?? 8, id, input.insertAngle ?? 55, input.noseRadius ?? 0.4) });
  }
  const angle = input.insertAngle ?? 80;
  const rho = input.noseRadius ?? 0.8;
  // spitzere Platten vertragen weniger Schnitttiefe (Spielwerte)
  const limits: Record<number, { depth: number; edge: number }> = { 80: { depth: 4, edge: 8 }, 55: { depth: 3, edge: 7 }, 35: { depth: 1.5, edge: 6 } };
  const limit = limits[angle] ?? { depth: 2, edge: 6 };
  return withOverhang({
    ...base,
    id,
    label: `Drehmeißel außen, WSP ${angle}°, rε ${String(rho).replace('.', ',')}`,
    kind: 'drehen-aussen',
    cuttingMaterial: 'HM',
    insertAngle: angle,
    noseRadius: rho,
    cuttingWidth: 0,
    cuttingEdgePosition: 3,
    diameter: null,
    maxDepth: limit.depth,
    cuttingEdgeLength: limit.edge,
    feedRange: [Math.round(rho * 0.12 * 100) / 100, Math.round(rho * 0.6 * 100) / 100],
  });
}

/** Neues Werkzeug ins Magazin legen. */
export function addTool(table: ToolTable, tool: ToolEntry): ToolResult {
  const problems = validateToolEntry(tool);
  if (problems.length > 0) return { ok: false, message: problems[0]! };
  if (findTool(table, tool.id)) return { ok: false, message: `Ein Werkzeug „${tool.id}“ gibt es schon.` };
  return { ok: true, table: { ...table, tools: [...table.tools, tool] } };
}

/** Werte eines Werkzeugs ändern. Der Name bleibt, weil Programme ihn verwenden. */
export function updateTool(table: ToolTable, tool: ToolEntry): ToolResult {
  const index = table.tools.findIndex((candidate) => candidate.id === tool.id);
  if (index < 0) return { ok: false, message: `Werkzeug „${tool.id}“ gibt es nicht.` };
  const problems = validateToolEntry(tool);
  if (problems.length > 0) return { ok: false, message: problems[0]! };
  const tools = [...table.tools];
  tools[index] = tool;
  return { ok: true, table: { ...table, tools } };
}

/** Werkzeug löschen; nur aus dem Magazin, damit nichts Eingebautes verschwindet. */
export function removeTool(table: ToolTable, id: string): ToolResult {
  const slot = slotOf(table, id);
  if (slot !== null) return { ok: false, message: `${id} steckt auf Platz ${slot}. Entlade es zuerst.` };
  if (!findTool(table, id)) return { ok: false, message: `Werkzeug „${id}“ gibt es nicht.` };
  return { ok: true, table: { ...table, tools: table.tools.filter((tool) => tool.id !== id) } };
}

/** Werkzeug anders ausspannen: Es muss danach neu vermessen werden. */
export function setOverhang(table: ToolTable, id: string, overhang: number): ToolResult {
  const tool = findTool(table, id);
  if (!tool) return { ok: false, message: `Werkzeug „${id}“ gibt es nicht.` };
  if (isDrillKind(tool.kind)) return { ok: false, message: 'Bohrwerkzeuge stecken fest in der Spannzange, ihre Ausspannung ändert man nicht.' };
  if (tool.overhang === overhang) return { ok: true, table };
  return updateTool(table, { ...tool, overhang, measured: false });
}

/** Neue Platte: Verschleiß und Korrekturen zurück auf null, erste Ecke, neu vermessen. */
export function replaceCuttingEdge(table: ToolTable, id: string): ToolResult {
  const tool = findTool(table, id);
  if (!tool) return { ok: false, message: `Werkzeug „${id}“ gibt es nicht.` };
  return updateTool(table, { ...tool, wear: 0, cuttingMinutes: 0, wearX: 0, wearZ: 0, measured: false, broken: false, plateNo: tool.plateNo + 1, cornerNo: 0 });
}

/**
 * Ecke drehen: dieselbe Platte, eine frische Ecke nach vorn. Kostet keine Platte, aber die Ecke sitzt
 * wieder ein paar Hundertstel anders: neu vermessen. Eine gebrochene Platte lässt sich nicht drehen.
 */
export function rotateCorner(table: ToolTable, id: string): ToolResult {
  const tool = findTool(table, id);
  if (!tool) return { ok: false, message: `Werkzeug „${id}“ gibt es nicht.` };
  const corners = insertCorners(tool);
  if (corners === 0) return { ok: false, message: `${tool.id} ist ein Vollwerkzeug ohne Wendeplatte.` };
  if (tool.broken) return { ok: false, message: 'Die Platte ist gebrochen. Da hilft kein Drehen, nur eine neue Platte.' };
  const used = (tool.cornerNo ?? 0) + 1;
  if (used >= corners) return { ok: false, message: `Alle ${corners} Ecken dieser Platte sind verbraucht. Setz eine neue Platte ein.` };
  return updateTool(table, { ...tool, wear: 0, cuttingMinutes: 0, wearX: 0, wearZ: 0, measured: false, plateNo: tool.plateNo + 1, cornerNo: used });
}

export function createDefaultWorkOffsets(): WorkOffsets {
  return { G54: { X: 0, Z: 0 }, G55: { X: 0, Z: 0 }, G56: { X: 0, Z: 0 }, G57: { X: 0, Z: 0 } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Liest eine gespeicherte Werkzeugtabelle. Kaputte Einträge fallen weg; null = ganz unbrauchbar. */
export function normalizeToolTable(value: unknown, slotCount: number): ToolTable | null {
  if (!isRecord(value) || !Array.isArray(value.slots) || !Array.isArray(value.tools)) return null;
  const tools: ToolEntry[] = [];
  for (const raw of value.tools) {
    if (!isRecord(raw) || typeof raw.id !== 'string') continue;
    if (raw.kind !== 'drehen-aussen' && raw.kind !== 'drehen-innen' && raw.kind !== 'abstecher' && !(typeof raw.kind === 'string' && (isDrillKind(raw.kind as ToolKind) || isThreadKind(raw.kind as ToolKind)))) continue;
    const numbers = ['noseRadius', 'cuttingWidth', 'cuttingEdgePosition', 'maxDepth', 'cuttingEdgeLength', 'lengthX', 'lengthZ', 'wearX', 'wearZ', 'wear', 'cuttingMinutes'];
    if (!numbers.every((key) => isNumber(raw[key]))) continue;
    const feed = raw.feedRange;
    if (!Array.isArray(feed) || feed.length !== 2 || !feed.every(isNumber)) continue;
    if (tools.some((tool) => tool.id === raw.id)) continue;
    const kind = raw.kind as ToolKind;
    // Bohrwerkzeuge sind Vollwerkzeuge: Ihre Form steht fest (ältere Stände kannten den Spitzenwinkel nicht)
    const drill = isDrillKind(kind) && isNumber(raw.diameter) ? drillTool(kind, raw.diameter, raw.id) : null;
    tools.push({
      ...(raw as unknown as ToolEntry),
      ...(drill ? { insertAngle: drill.insertAngle, maxDepth: drill.maxDepth, cuttingEdgeLength: drill.cuttingEdgeLength, cuttingMaterial: drill.cuttingMaterial } : {}),
      // ältere Stände kennen die Einbaulage nicht: neu würfeln und neu vermessen lassen
      measured: raw.measured === true && isNumber(raw.mountSeed),
      mountSeed: isNumber(raw.mountSeed) ? raw.mountSeed : Math.random(),
      overhang: drill ? defaultOverhang(drill) : isNumber(raw.overhang) ? raw.overhang : defaultOverhang({ kind, cuttingWidth: raw.cuttingWidth as number, diameter: isNumber(raw.diameter) ? raw.diameter : null }),
      plateNo: isNumber(raw.plateNo) ? raw.plateNo : 0,
      insertAngle: drill ? drill.insertAngle : isNumber(raw.insertAngle) ? raw.insertAngle : null,
      diameter: isNumber(raw.diameter) ? raw.diameter : null,
      cuttingMaterial: drill ? drill.cuttingMaterial : raw.cuttingMaterial === 'HSS' ? 'HSS' : 'HM',
      label: drill ? drill.label : typeof raw.label === 'string' ? raw.label : raw.id,
      feedRange: [feed[0] as number, feed[1] as number],
    });
  }
  const slots: (string | null)[] = Array.from({ length: slotCount }, (_, index) => {
    const id = (value.slots as unknown[])[index];
    return typeof id === 'string' && tools.some((tool) => tool.id === id) ? id : null;
  });
  // ein Werkzeug darf nur auf einem Platz stecken
  slots.forEach((id, index) => {
    if (id !== null && slots.indexOf(id) !== index) slots[index] = null;
  });
  return { slots, tools };
}

export function normalizeWorkOffsets(value: unknown): WorkOffsets {
  const offsets = createDefaultWorkOffsets();
  if (!isRecord(value)) return offsets;
  for (const name of WORK_OFFSET_NAMES) {
    const entry = value[name];
    if (isRecord(entry) && isNumber(entry.X) && isNumber(entry.Z)) offsets[name] = { X: entry.X, Z: entry.Z };
  }
  return offsets;
}
