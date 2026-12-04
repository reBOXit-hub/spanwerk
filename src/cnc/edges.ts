import type { EdgeTreatment, ProgramStep } from './program';

/**
 * Lage der Fasen-/Radiusstellen („Kante 1 … 4“) eines Zyklus an der Kontur.
 * Werkzeugbahn und Vorschau nutzen dieselben Ecken, damit das Hilfebild genau
 * dort markiert, wo der Zyklus später fast oder rundet.
 *
 * Koordinaten: z wie im Programm, r = Radius (X / 2).
 */
export interface EdgeCorner {
  /** Nummer der Kante in der Maske (0 = „Kante 1“) */
  index: number;
  /** Eckpunkt der scharfen Kontur */
  z: number;
  r: number;
  /** Seite der Wand, auf der das Material liegt: −1 = links (kleineres Z), +1 = rechts */
  side: -1 | 1;
  /**
   * outer: Außenkante, die Fase nimmt Material weg (von (z + side·a, r) bis (z, r − a)).
   * inner: Innenecke am Grund, die Fase lässt Material stehen (von (z, r + a) bis (z − side·a, r)).
   */
  kind: 'outer' | 'inner';
  /** Innenbearbeitung: Das Material liegt über der Kontur (größerer Radius), alles ist an der Z-Achse gespiegelt */
  mirrored?: boolean;
}

/** Ecken des Zyklus in Maskenreihenfolge. cuttingWidth = Schneidenbreite des Stechwerkzeugs. */
export function edgeCorners(step: ProgramStep, cuttingWidth = 0): EdgeCorner[] {
  if (step.kind === 'bohren') return [];
  if (step.kind === 'abspanen' && step.position === 'innen') {
    // innen: Kante 1 an der Bohrungsöffnung (Ø X1/Z0), Innenecke Ø X1/Z1 am Absatz, Kante 3 am Übergang zur Bohrung Ø X0/Z1
    const R0 = step.X0 / 2;
    const R1 = step.X1 / 2;
    const corners: EdgeCorner[] = [];
    if (R1 > 0) corners.push({ index: 0, z: step.Z0, r: R1, side: -1, kind: 'outer', mirrored: true });
    if (R0 < R1) corners.push({ index: 1, z: step.Z1, r: R1, side: -1, kind: 'inner', mirrored: true });
    if (R0 > 0 && R0 < R1) corners.push({ index: 2, z: step.Z1, r: R0, side: -1, kind: 'outer', mirrored: true });
    return corners;
  }
  if (step.kind === 'abspanen') {
    // Längs und Plan haben dieselben Ecken: vorne am Ø X1 (Z0), Innenecke Ø X1/Z1, Außenkante Ø X0/Z1
    const R0 = step.X0 / 2;
    const R1 = step.X1 / 2;
    const corners: EdgeCorner[] = [];
    if (R1 > 0) corners.push({ index: 0, z: step.Z0, r: R1, side: -1, kind: 'outer' });
    if (R1 > 0 && R0 > R1) corners.push({ index: 1, z: step.Z1, r: R1, side: -1, kind: 'inner' });
    if (R0 > R1) corners.push({ index: 2, z: step.Z1, r: R0, side: -1, kind: 'outer' });
    return corners;
  }
  if (step.kind !== 'stechen') return [];
  const R = step.X1 / 2;
  const Rb = step.X2 / 2;
  if (step.operation === 'abstechen') {
    return [
      // Kante 1: Teilseite (rechte Wand bei Z0), Kante 2: Stangenseite (linke Wand)
      { index: 0, z: step.Z0, r: R, side: 1, kind: 'outer' },
      { index: 1, z: step.Z0 - cuttingWidth, r: R, side: -1, kind: 'outer' },
    ];
  }
  const left = step.Z0 - step.B;
  return [
    { index: 0, z: left, r: R, side: -1, kind: 'outer' },
    { index: 1, z: left, r: Rb, side: -1, kind: 'inner' },
    { index: 2, z: step.Z0, r: R, side: 1, kind: 'outer' },
    { index: 3, z: step.Z0, r: Rb, side: 1, kind: 'inner' },
  ];
}

export function activeTreatment(edges: readonly EdgeTreatment[], index: number): EdgeTreatment | null {
  const edge = edges[index];
  return edge && edge.mode !== 'none' && edge.value > 0 ? edge : null;
}

export interface CornerContour {
  /** Anfang und Ende der Fase bzw. des Radius an der Kontur */
  start: { z: number; r: number };
  end: { z: number; r: number };
  /** Mittelpunkt des Radius */
  center: { z: number; r: number };
}

/** Fertige Kontur einer Kante mit Fase/Radius der Größe a (Anfang an der waagerechten Fläche). */
export function cornerContour(corner: EdgeCorner, size: number): CornerContour {
  if (corner.mirrored) {
    const flipped = cornerContour({ ...corner, r: -corner.r, mirrored: false }, size);
    const flip = (p: { z: number; r: number }) => ({ z: p.z, r: -p.r });
    return { start: flip(flipped.start), end: flip(flipped.end), center: flip(flipped.center) };
  }
  const { z, r, side } = corner;
  if (corner.kind === 'outer') {
    return {
      start: { z: z + side * size, r },
      end: { z, r: r - size },
      center: { z: z + side * size, r: r - size },
    };
  }
  return {
    start: { z: z - side * size, r },
    end: { z, r: r + size },
    center: { z: z - side * size, r: r + size },
  };
}
