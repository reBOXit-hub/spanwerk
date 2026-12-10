import type { MaterialData } from '../data/materials';
import { SURFACE_FACTORS } from '../data/materials';
import type { ToolData } from '../data/tools';
import type { PartDefinition, PartSurface } from '../data/parts';
import { cuttingSpeed, theoreticalRoughness } from './formulas';
import type { StockProfile } from './stock';
import { usualSetups } from './workpiece';
import type { Move } from './toolpath';

/**
 * Oberfläche: Mittenrauwert Ra in µm. Grundlage ist die theoretische Rautiefe Rt aus Vorschub und
 * Eckenradius (Konzept Abschnitt 10.4), Ra ist etwa ein Viertel davon. Werkstoff, zu kleine
 * Schnittgeschwindigkeit, Verschleiß, Kühlung und zu weite Ausspannung machen sie rauer.
 */

/** Glatter wird es auf der alten Maschine nicht (µm) */
export const MIN_RA = 0.3;
/** Stechplatten haben keinen angegebenen Eckenradius; gerechnet wird mit diesem (mm) */
const GROOVE_RADIUS = 0.2;

export interface SurfaceInput {
  /** mm/U */
  feed: number;
  tool: Pick<ToolData, 'noseRadius' | 'cuttingMaterial'>;
  material: MaterialData;
  /** Schnittgeschwindigkeit in m/min */
  vc: number;
  /** Verschleiß 0 … 1 */
  wear?: number;
  /** Ausspannlänge geteilt durch Durchmesser */
  overhang?: number;
  /** Faktor für zu weit ausgespannte Werkzeuge (1 = in Ordnung) */
  toolOverhang?: number;
  /** 1 = gute Kühlung, größer = rauer */
  coolant?: number;
}

/** Werkstoffe ohne Aufbauschneide (sie entsteht in Stahl und Alu) */
const NO_BUILD_UP: ReadonlySet<string> = new Set(['CuZn39Pb3', 'POM-C', 'Ti6Al4V']);

/** Aufbauschneide: unter dem Richtwert wird die Fläche rauer, höchstens 2,5-fach */
export function buildUpFactor(material: MaterialData, cuttingMaterial: 'HM' | 'HSS', vc: number): number {
  const range = cuttingMaterial === 'HM' ? material.vcCarbide : material.vcHss;
  if (!range || vc >= range[0] || NO_BUILD_UP.has(material.id)) return 1;
  return 1 + 1.5 * (1 - Math.max(0, vc) / range[0]);
}

/** Rattern: weiter als 3 × Ø ausgespannt wird es schnell rauer */
export function chatterFactor(overhang: number): number {
  return overhang <= 3 ? 1 : 1 + (overhang - 3) * 0.6;
}

export function roughnessRa(s: SurfaceInput): number {
  const rt = theoreticalRoughness(s.feed, s.tool.noseRadius > 0 ? s.tool.noseRadius : GROOVE_RADIUS);
  const factor =
    (SURFACE_FACTORS[s.material.id] ?? 1) *
    buildUpFactor(s.material, s.tool.cuttingMaterial, s.vc) *
    (1 + 0.8 * Math.min(1, Math.max(0, s.wear ?? 0))) *
    chatterFactor(s.overhang ?? 0) *
    (1 + 1.5 * (Math.max(1, s.toolOverhang ?? 1) - 1)) *
    (s.coolant ?? 1);
  return Math.max(MIN_RA, (rt / 4) * factor);
}

/**
 * Schnittgeschwindigkeit, die für die Oberfläche zählt. Beim Plandrehen fällt vc zur Mitte auf null;
 * bewertet wird die Fläche mit dem Wert am äußeren Durchmesser der Bewegung.
 */
export function surfaceSpeed(move: Move, rpmAt: (diameter: number) => number): number {
  const d = move.toolDiameter ?? Math.max(2 * (Math.max(move.from.r, move.to.r) - move.noseRadius), 0.5);
  return cuttingSpeed(rpmAt(d), d);
}

// ------------------------------------------------------------------ Messen

export interface SurfaceResult {
  surface: PartSurface;
  /** gemessener Ra in µm oder null, wenn die Fläche fehlt */
  ra: number | null;
  ok: boolean;
  /** An dieser Stirn steht noch ein Butzen */
  nub?: boolean;
  /** Die Fläche ist (zum Teil) noch roh: Walzhaut oder Sägeschnitt, nie überdreht */
  raw?: boolean;
}

/** Randbereich einer Mantelfläche, der nicht zählt (Fasen, Eckenradien), in mm */
const MARGIN = 0.6;

function shellRa(stock: StockProfile, zFrom: number, zTo: number): { ra: number; raw: boolean } | null {
  const margin = Math.min(MARGIN, (zFrom - zTo) / 4);
  const values: number[] = [];
  let raw = 0;
  for (let z = zTo + margin; z <= zFrom - margin + 1e-9; z += Math.max(stock.dz, 0.02)) {
    if (stock.outerRadiusAt(z) === null) continue;
    values.push(stock.raAt(z));
    if (stock.rawAt(z)) raw++;
  }
  if (values.length === 0) return null;
  values.sort((a, b) => a - b);
  // fast die ganze Fläche muss gut sein; einzelne Ansatzstellen zählen nicht
  return { ra: values[Math.min(values.length - 1, Math.floor(values.length * 0.9))]!, raw: raw > values.length * 0.1 };
}

/** Alle Oberflächen des Teils (Planfläche bei z = 0) messen. */
export function measureSurfaces(surfaces: readonly PartSurface[], stock: StockProfile): SurfaceResult[] {
  return surfaces.map((surface) => {
    const side = surface.kind === 'stirn-vorne' ? 'vorne' : 'hinten';
    const shell = surface.kind === 'mantel' ? shellRa(stock, surface.zFrom ?? 0, surface.zTo ?? 0) : null;
    const ra = surface.kind === 'mantel' ? (shell?.ra ?? null) : stock.faceRa(side);
    const raw = surface.kind === 'mantel' ? shell?.raw === true : ra !== null && stock.rawFace(side);
    const rounded = ra === null ? null : Math.round(ra * 100) / 100;
    const nub = surface.kind !== 'mantel' && stock.nub(side) > 0;
    if (nub) return { surface, ra: rounded, ok: false, nub };
    const ok = rounded !== null && rounded <= surface.ra + 1e-9;
    return { surface, ra: rounded, ok, ...(raw && !ok ? { raw: true } : {}) };
  });
}

/** Oberflächen, die in dieser Aufspannung geprüft werden */
export function surfacesForSetup(part: PartDefinition, setup: 1 | 2, setups: 1 | 2 = usualSetups(part)): readonly PartSurface[] {
  const all = part.surfaces ?? [];
  if (setup === 2 || setups === 1) return all;
  return part.setup1Surfaces ?? all.filter((s) => s.kind !== 'stirn-hinten');
}
