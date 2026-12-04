import { addTool, buildTool, defaultLengths, type ToolEntry, type ToolTable } from '../cnc/toolTable';
import { PLATE_PRICE, type ToolProduct } from '../data/toolShop';
import type { ToolData } from '../data/tools';

/** Werkzeuglager: Ersatzplatten und Kauf neuer Werkzeuge. Die Werkzeuge selbst stehen in der Werkzeugtabelle. */
export type Plates = Record<string, number>;

export interface PlateType {
  key: string;
  label: string;
  price: number;
}

/** Welche Platte passt in dieses Werkzeug? null = Vollwerkzeug ohne Platte (Bohrer) */
export function plateType(tool: Pick<ToolData, 'kind' | 'insertAngle' | 'noseRadius' | 'cuttingWidth'>): PlateType | null {
  const text = (v: number) => String(v).replace('.', ',');
  // Bohrstangen nehmen dieselben Wendeplatten wie die Drehmeißel außen
  if (tool.kind === 'drehen-aussen' && tool.insertAngle === 0) {
    return { key: `rund-${2 * tool.noseRadius}`, label: `Rundplatte Ø ${text(2 * tool.noseRadius)}`, price: PLATE_PRICE['drehen-aussen'] + 4 };
  }
  if (tool.kind === 'drehen-aussen' || tool.kind === 'drehen-innen') {
    return { key: `wsp-${tool.insertAngle}-${tool.noseRadius}`, label: `Wendeplatte ${tool.insertAngle}°, rε ${text(tool.noseRadius)}`, price: PLATE_PRICE['drehen-aussen'] };
  }
  if (tool.kind === 'abstecher') return { key: `stech-${tool.cuttingWidth}`, label: `Stechplatte ${text(tool.cuttingWidth)} mm`, price: PLATE_PRICE.abstecher };
  if (tool.kind === 'gewinde-aussen' || tool.kind === 'gewinde-innen') {
    return { key: `gew-${tool.kind === 'gewinde-innen' ? 'i' : 'a'}60`, label: `Gewindeplatte 60° ${tool.kind === 'gewinde-innen' ? 'innen' : 'außen'}`, price: PLATE_PRICE.gewinde };
  }
  return null;
}

/** Plattensorte eines Artikels aus dem Shop */
export function productPlate(product: ToolProduct): PlateType | null {
  const s = product.spec;
  return s ? plateType({ kind: s.kind, insertAngle: s.insertAngle ?? null, noseRadius: s.noseRadius ?? 0, cuttingWidth: s.cuttingWidth ?? 0 }) : null;
}

/** Freier Name: das erste Werkzeug heißt wie der Artikel, weitere bekommen _B, _C … */
export function freeToolId(table: ToolTable, id: string): string | null {
  const used = new Set(table.tools.map((t) => t.id));
  if (!used.has(id)) return id;
  for (const letter of 'BCDEFGH') {
    const next = `${id.slice(0, 14)}_${letter}`;
    if (!used.has(next)) return next;
  }
  return null;
}

/** Gekauftes Werkzeug ins Magazin legen */
export function addProduct(table: ToolTable, product: ToolProduct): { ok: true; table: ToolTable; id: string } | { ok: false; message: string } {
  const spec = product.spec;
  if (!spec || product.locked) return { ok: false, message: product.locked ?? 'Das ist noch nicht lieferbar.' };
  const id = freeToolId(table, product.id);
  if (!id) return { ok: false, message: 'Davon hast du schon genug.' };
  const built = buildTool({ ...spec, id, lengthX: 0, lengthZ: 0 });
  const lengths = defaultLengths(built);
  const tool: ToolEntry = { ...built, lengthX: lengths.X, lengthZ: lengths.Z, label: product.label };
  const result = addTool(table, tool);
  return result.ok ? { ok: true, table: result.table, id } : result;
}

/** Zum Anfang: je zwei Ersatzplatten für die geerbten Werkzeuge */
export function startPlates(table: ToolTable): Plates {
  const plates: Plates = {};
  for (const tool of table.tools) {
    const type = plateType(tool);
    if (type) plates[type.key] = 2;
  }
  return plates;
}
