import type { PartDefinition, PartDimension, PartOutlinePoint } from '../data/parts';
import type { StockProfile } from './stock';

export type MeasurementStatus = 'passend' | 'uebermass' | 'untermaß' | 'nicht messbar';

export interface MeasurementResult {
  dimension: PartDimension;
  actual: number | null;
  lowerLimit: number;
  upperLimit: number;
  status: MeasurementStatus;
}

function measureDimension(stock: StockProfile, outline: readonly PartOutlinePoint[], dimension: PartDimension): number | null {
  switch (dimension.kind) {
    case 'length':
      return measuredStep(stock, outline, dimension);
    case 'diameter':
      if (dimension.z === undefined) return null;
      return dimension.edgeZ === undefined ? stock.diameterAt(dimension.z) : taperEdge(stock, dimension.z, dimension.edgeZ);
    case 'groove':
      return grooveWidth(stock, dimension);
    case 'bore':
      if (dimension.z === undefined) return null;
      return dimension.edgeZ === undefined ? boreDiameter(stock, dimension) : taperEdge(stock, dimension.z, dimension.edgeZ, true);
    case 'depth':
      return boreDepth(stock, dimension);
    case 'thread':
      return threadFlank(stock, dimension);
    default:
      return dimension.inner ? innerChamfer(stock, dimension) : chamferSize(stock, outline, dimension);
  }
}

/** Kegel: Ø knapp neben der Kante messen und mit der Steigung auf die Kante hochrechnen */
function taperEdge(stock: StockProfile, z: number, edge: number, inner = false): number | null {
  const away = z + Math.sign(z - edge) * 1;
  const at = (p: number) => (inner ? stock.boreDiameterAt(p) : stock.diameterAt(p));
  const a = at(z);
  const b = at(away);
  if (a === null || b === null) return null;
  return a + ((a - b) * (edge - z)) / (z - away);
}

/** Bohrungs-Ø an der Messstelle; null = dort ist kein Material, 0 = keine Bohrung */
function boreDiameter(stock: StockProfile, dimension: PartDimension): number | null {
  return dimension.z === undefined ? null : stock.boreDiameterAt(dimension.z);
}

/**
 * Tiefe einer Bohrung (Tiefenmaß des Messschiebers): von der Planfläche bis dahin, wo der volle Ø
 * endet. Der Ø wird kurz vor dem Grund genommen (zTo ist das Nennmaß des Grunds).
 */
function boreDepth(stock: StockProfile, dimension: PartDimension): number | null {
  const front = stock.faceFront();
  const bottom = dimension.zTo;
  if (front === null || bottom === undefined) return null;
  const probe = Math.min(bottom + 1, (bottom + (dimension.zFrom ?? 0)) / 2);
  const d = stock.boreDiameterAt(probe);
  if (d === null || d < 0.5) return null;
  // Innenkegel: Er endet ohne Stufe in einer Bohrung; die Tiefe ist der Knick, wo sich die Linien schneiden
  const conical = stock.boreDiameterAt(probe + 1);
  if (conical !== null && Math.abs(conical - d) > 0.05) {
    const line = (z1: number, z2: number) => {
      const a = stock.boreDiameterAt(z1);
      const b = stock.boreDiameterAt(z2);
      if (a === null || b === null) return null;
      const k = (b - a) / (z2 - z1);
      return { k, c: a - k * z1 };
    };
    const cone = line(bottom + 0.8, bottom + 2);
    const cylinder = line(bottom - 0.8, bottom - 2);
    if (cone && cylinder && Math.abs(cone.k - cylinder.k) > 1e-6) {
      const at = (cylinder.c - cone.c) / (cone.k - cylinder.k);
      if (Math.abs(at - bottom) < 2) return front - at;
    }
  }
  // vom Messpunkt nach hinten, bis der Ø kleiner wird
  let z = probe;
  const limit = bottom - 10;
  while (z > limit) {
    const here = stock.boreDiameterAt(z - stock.dz);
    if (here === null || here < d - 0.1) break;
    z -= stock.dz;
  }
  // Absatz mit ebenem Boden (dahinter geht eine kleinere Bohrung gerade weiter): Das Tiefenmaß setzt auf
  // der Bodenfläche an, nicht in der gerundeten Ecke
  const next = stock.boreDiameterAt(z - 1.2);
  const further = stock.boreDiameterAt(z - 2);
  if (next !== null && further !== null && next > 1 && Math.abs(next - further) < 0.05 && next < d - 0.5) {
    const ring = (next + d) / 4;
    let floor = z + 1;
    while (floor > z - 1.2) {
      const inner = stock.innerRadiusAt(floor);
      if (inner !== null && inner <= ring) break;
      floor -= stock.dz;
    }
    return front - floor;
  }
  return front - z;
}

/** Innenfase: radiale Höhe zwischen der Bohrung und der Kante an der Planfläche */
function innerChamfer(stock: StockProfile, dimension: PartDimension): number | null {
  const front = stock.faceFront();
  const back = stock.faceBack();
  if (front === null || back === null) return null;
  const z = dimension.z ?? 0;
  const atFront = Math.abs(z - front) < Math.abs(z - back);
  const side = atFront ? -1 : 1;
  const edge = atFront ? front : back;
  const at = stock.boreDiameterAt(edge + (side * stock.dz) / 2);
  // Ø der Bohrung gleich hinter der Fase; in einem Muttergewinde der Nenn-Ø, darum das Größte über ein Stück
  let inside: number | null = null;
  for (let k = 0; k <= 36; k++) {
    const d = stock.boreDiameterAt(edge + side * (dimension.nominal + 0.6 + k * 0.05));
    if (d !== null) inside = inside === null ? d : Math.max(inside, d);
  }
  if (at === null || inside === null) return null;
  return Math.max(0, (at - inside) / 2);
}

/**
 * Gewinde mit der Lehre: Ist ist der Flanken-Ø, an dem Material und Lücke gleich breit sind. Stimmt die
 * Steigung nicht (andere Gangzahl auf der Länge), geht die Lehre gar nicht drauf: sehr großes Ist.
 */
function threadFlank(stock: StockProfile, dimension: PartDimension): number | null {
  const pitch = dimension.pitch ?? 0;
  const top = Math.max(dimension.zFrom ?? 0, dimension.zTo ?? 0);
  const bottom = Math.min(dimension.zFrom ?? 0, dimension.zTo ?? 0);
  // Anfang und Ende auslassen (Fase, Auslauf)
  const a = top - pitch;
  const b = bottom + pitch;
  if (pitch <= 0 || a - b < 2 * pitch) return null;
  // außen der Außenradius, innen (Muttergewinde) der Innenradius des Profils
  const inner = dimension.inner === true;
  const radii: number[] = [];
  for (let z = a; z > b; z -= stock.dz) {
    const r = inner ? stock.innerRadiusAt(z) : stock.outerRadiusAt(z);
    if (r === null) return null;
    radii.push(r);
  }
  // Anteil Material am Radius rho: außen liegt es darunter, innen darüber
  const share = (rho: number) => radii.filter((r) => (inner ? r <= rho : r >= rho)).length / radii.length;
  // Lehre geht gar nicht drauf bzw. hinein: außen zu groß, innen zu klein
  const blocked = inner ? -999 : 999;
  let lo = Math.min(...radii);
  let hi = Math.max(...radii);
  if (hi - lo < 0.05) return inner ? blocked : 2 * hi;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    const more = inner ? share(mid) < 0.5 : share(mid) > 0.5;
    if (more) lo = mid;
    else hi = mid;
  }
  const flank = lo + hi;
  // Gänge zählen: Lücken jenseits des Flanken-Ø
  let gaps = 0;
  let inGap = false;
  for (const r of radii) {
    const gap = inner ? r > flank / 2 : r < flank / 2;
    if (gap && !inGap) gaps++;
    inGap = gap;
  }
  const expected = (a - b) / pitch;
  if (Math.abs(gaps - expected) > 1.5) return blocked;
  return flank;
}

/** Durchmesser der Sollkontur knapp neben z (side: +1 rechts, −1 links) */
function outlineBeside(outline: readonly PartOutlinePoint[], z: number, side: 1 | -1): number {
  const at = z + side * 0.05;
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    if (Math.abs(a.z - b.z) < 1e-9 || at < Math.min(a.z, b.z) || at > Math.max(a.z, b.z)) continue;
    return a.diameter + ((b.diameter - a.diameter) * (at - a.z)) / (b.z - a.z);
  }
  return 0;
}

/** Senkrechtes Stück der Kontur bei z (die Planschulter): Mitte seiner Höhe als Ø, sonst null */
function faceMiddle(outline: readonly PartOutlinePoint[], z: number): number | null {
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    if (Math.abs(a.z - b.z) < 1e-6 && Math.abs(a.z - z) < 0.01 && Math.abs(a.diameter - b.diameter) > 0.2) return (a.diameter + b.diameter) / 2;
  }
  return null;
}

/** Wirkliche Lage einer Schulter nahe z: dort, wo der Durchmesser die halbe Stufenhöhe kreuzt */
function shoulderNear(stock: StockProfile, outline: readonly PartOutlinePoint[], z: number): number | null {
  const right = outlineBeside(outline, z, 1);
  const left = outlineBeside(outline, z, -1);
  if (Math.abs(right - left) < 0.2) return null;
  // Mit Radius oder Freistich in der Ecke misst der Messschieber an der Planschulter selbst
  const middle = faceMiddle(outline, z) ?? (right + left) / 2;
  let best: number | null = null;
  for (let p = z - 2.5; p < z + 2.5; p += stock.dz) {
    const a = stock.diameterAt(p);
    const b = stock.diameterAt(p + stock.dz);
    if (a === null || b === null || (a - middle) * (b - middle) > 0 || a === b) continue;
    // die Stufe muss in dieselbe Richtung gehen
    if (Math.sign(a - b) !== Math.sign(left - right)) continue;
    if (best === null || Math.abs(p + stock.dz / 2 - z) < Math.abs(best - z)) best = p + stock.dz / 2;
  }
  return best;
}

/**
 * Knick ohne Stufe (Kegel läuft in einen Zylinder): Schnittpunkt der beiden Mantellinien links und
 * rechts davon, so wie man ihn auf dem Messprojektor anreißt.
 */
function kinkNear(stock: StockProfile, outline: readonly PartOutlinePoint[], z: number): number | null {
  const slope = (side: 1 | -1) => {
    const a = outlineBeside(outline, z + side * 0.4, side);
    const b = outlineBeside(outline, z + side * 1.2, side);
    return (b - a) / (side * 0.8);
  };
  if (Math.abs(slope(1) - slope(-1)) < 0.02) return null;
  const line = (side: 1 | -1): { k: number; d: number } | null => {
    const z1 = z + side * 0.6;
    const z2 = z + side * 1.6;
    const d1 = stock.diameterAt(z1);
    const d2 = stock.diameterAt(z2);
    if (d1 === null || d2 === null) return null;
    const k = (d2 - d1) / (z2 - z1);
    return { k, d: d1 - k * z1 };
  };
  const right = line(1);
  const left = line(-1);
  if (!right || !left || Math.abs(right.k - left.k) < 1e-6) return null;
  const at = (left.d - right.d) / (right.k - left.k);
  return Math.abs(at - z) < 2 ? at : null;
}

function measuredStep(stock: StockProfile, outline: readonly PartOutlinePoint[], dimension: PartDimension): number | null {
  const zFront = Math.max(...outline.map((p) => p.z));
  const zBack = Math.min(...outline.map((p) => p.z));
  const locate = (z: number): number | null => {
    if (z >= zFront - 1e-6) return stock.faceFront();
    if (z <= zBack + 1e-6) return stock.faceBack();
    return shoulderNear(stock, outline, z) ?? kinkNear(stock, outline, z);
  };
  const a = locate(dimension.zFrom ?? zFront);
  const b = locate(dimension.zTo ?? zBack);
  return a === null || b === null ? null : Math.abs(a - b);
}

/** Breite eines Einstichs auf halber Tiefe */
function grooveWidth(stock: StockProfile, dimension: PartDimension): number | null {
  const z = dimension.z ?? 0;
  const bottom = stock.diameterAt(z);
  const wallZ = dimension.nominal / 2 + 1.2;
  const right = stock.diameterAt(z + wallZ);
  const left = stock.diameterAt(z - wallZ);
  if (bottom === null || right === null || left === null) return null;
  // schräge Flanken: gemessen wird oben an der Kante, sonst auf halber Tiefe
  const middle = dimension.atTop ? Math.min(right, left) - 0.1 : (bottom + Math.min(right, left)) / 2;
  if (Math.min(right, left) - bottom < 0.2) return null;
  let a = z;
  let b = z;
  while ((stock.diameterAt(a + stock.dz) ?? 1e9) < middle && a < z + 10) a += stock.dz;
  while ((stock.diameterAt(b - stock.dz) ?? 1e9) < middle && b > z - 10) b -= stock.dz;
  return a - b + stock.dz;
}

/** Fase: radiale Höhe zwischen dem Zylinder daneben und der Kante */
function chamferSize(stock: StockProfile, outline: readonly PartOutlinePoint[], dimension: PartDimension): number | null {
  const z = dimension.z ?? 0;
  const front = stock.faceFront();
  const back = stock.faceBack();
  if (front === null || back === null) return null;
  const towardsFront = outlineBeside(outline, z, 1) < outlineBeside(outline, z, -1);
  const side = towardsFront ? 1 : -1;
  const zFront = Math.max(...outline.map((p) => p.z));
  const zBack = Math.min(...outline.map((p) => p.z));
  const nominalEdge = z + (side * dimension.nominal) / 2;
  const edge = Math.abs(nominalEdge - zFront) < 0.05 ? front : Math.abs(nominalEdge - zBack) < 0.05 ? back : nominalEdge;
  const small = stock.diameterAt(Math.min(front - stock.dz / 2, Math.max(back + stock.dz / 2, edge - (side * stock.dz) / 2)));
  // Größter Ø gleich hinter der Fase; auf einem Gewinde liegt dort eine Lücke, darum über ein Stück suchen
  const from = edge - side * (dimension.nominal + 0.4);
  const reference = outlineBeside(outline, from, -side as 1 | -1);
  let big: number | null = null;
  for (let k = 0; k <= 32; k++) {
    const at = from - side * k * 0.05;
    if (Math.abs(outlineBeside(outline, at, -side as 1 | -1) - reference) > 0.01) break;
    const d = stock.diameterAt(at);
    if (d !== null) big = big === null ? d : Math.max(big, d);
  }
  return small === null || big === null ? null : Math.abs(big - small) / 2;
}

export function measurePart(part: PartDefinition, stock: StockProfile, cutoffZ?: number): MeasurementResult[] {
  return part.dimensions.map((dimension) => {
    const front = stock.materialFront();
    const actual = dimension.kind === 'length' && cutoffZ !== undefined
      && (dimension.zTo === undefined || dimension.zTo <= Math.min(...part.outline.map((p) => p.z)) + 1e-6)
      ? front === null ? null : front - cutoffZ
      : measureDimension(stock, part.outline, dimension);
    const lowerLimit = dimension.nominal + dimension.lowerDeviation;
    const upperLimit = dimension.nominal + dimension.upperDeviation;
    const status: MeasurementStatus =
      actual === null
        ? 'nicht messbar'
        : actual > upperLimit
          ? 'uebermass'
          : actual < lowerLimit
            ? 'untermaß'
            : 'passend';
    return { dimension, actual, lowerLimit, upperLimit, status };
  });
}
