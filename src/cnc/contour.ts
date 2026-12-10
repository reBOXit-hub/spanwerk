import { formatDecimal } from '../core/decimal';
import type { EdgeTreatment } from './program';

/**
 * Konturdrehen (Konzept Abschnitt 10.3): Die Kontur besteht aus Geraden und Kreisbögen, an den Ecken
 * zwischen zwei Geraden darf eine Fase oder ein Radius sitzen. Gefahren wird sie von der Planseite
 * Richtung Futter (Z wird kleiner), außen am Werkstück. Reine Geometrie, ohne Werkzeugbahn.
 *
 * Koordinaten: z wie im Programm, r = Radius (X / 2).
 */
export interface Pt {
  z: number;
  r: number;
}

/** gerade, Kreisbogen nach außen gewölbt (konvex) oder nach innen (Hohlkehle, konkav) */
export type ContourKind = 'gerade' | 'konvex' | 'konkav';

export interface ContourElement {
  kind: ContourKind;
  /** Ziel-Ø; null = der Konturrechner bestimmt ihn aus Z und Winkel */
  X: number | null;
  /** Ziel-Z; null = aus X und Winkel */
  Z: number | null;
  /** nur Gerade: Winkel zur Z-Achse in Grad (positiv: der Ø wird Richtung Futter größer), null = keiner */
  A: number | null;
  /** nur Kreis: Radius in mm */
  R: number;
  /** Übergang am Ende dieses Elements zum nächsten (nur zwischen zwei Geraden) */
  transition: EdgeTreatment;
}

export interface ResolvedContour {
  /** Endpunkte der Elemente (Index 0 = Startpunkt) */
  corners: Pt[];
  /** vollständige Kontur als Linienzug (Bögen und Übergänge fein aufgeteilt) */
  points: Pt[];
  /** null = in Ordnung, sonst Fehlertext und Element (0-basiert) */
  error: { element: number; field: string; message: string } | null;
}

const EPS = 1e-9;
const deg = (d: number) => (d * Math.PI) / 180;
const fmt = (v: number) => formatDecimal(Math.round(v * 1000) / 1000, 3);
/** Bögen in Stücken von höchstens 3° */
const ARC_STEP = deg(3);

export function emptyElement(kind: ContourKind = 'gerade'): ContourElement {
  return { kind, X: null, Z: null, A: null, R: kind === 'gerade' ? 0 : 2, transition: { mode: 'none', value: 0 } };
}

/** Neigung einer Geraden zur Z-Achse, 0…90°, egal in welcher Richtung der Winkel gezählt wurde */
export function acuteTilt(angle: number): number {
  const a = Math.abs(angle) % 180;
  return a > 90 ? 180 - a : a;
}

function sub(a: Pt, b: Pt): Pt {
  return { z: a.z - b.z, r: a.r - b.r };
}

function len(v: Pt): number {
  return Math.hypot(v.z, v.r);
}

function unit(v: Pt): Pt {
  const l = len(v);
  return l < EPS ? { z: 0, r: 0 } : { z: v.z / l, r: v.r / l };
}

/** Kreisbogen von a nach b mit Radius R; outward = nach außen (weg von der Achse) gewölbt */
function arcPoints(a: Pt, b: Pt, R: number, outward: boolean): Pt[] | null {
  const chord = sub(b, a);
  const c = len(chord);
  if (c < EPS || c > 2 * R + 1e-6) return null;
  const mid = { z: (a.z + b.z) / 2, r: (a.r + b.r) / 2 };
  const h = Math.sqrt(Math.max(0, R * R - (c / 2) * (c / 2)));
  const u = unit(chord);
  // rechte Seite der Fahrtrichtung zeigt (Richtung Futter fahrend) nach außen
  const right = { z: u.r, r: -u.z };
  // konvex: Mittelpunkt auf der Achsenseite, die Wölbung zeigt nach außen
  const sign = outward ? -1 : 1;
  const center = { z: mid.z + sign * right.z * h, r: mid.r + sign * right.r * h };
  const a0 = Math.atan2(a.r - center.r, a.z - center.z);
  const a1 = Math.atan2(b.r - center.r, b.z - center.z);
  // kurzer Bogen (höchstens Halbkreis): Drehsinn so wählen, dass er unter 180° bleibt
  let sweep = a1 - a0;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const steps = Math.max(2, Math.ceil(Math.abs(sweep) / ARC_STEP));
  const points: Pt[] = [];
  for (let k = 1; k <= steps; k++) {
    const t = a0 + (sweep * k) / steps;
    points.push({ z: center.z + R * Math.cos(t), r: center.r + R * Math.sin(t) });
  }
  points[points.length - 1] = { ...b };
  return points;
}

/**
 * Konturrechner: fehlende X oder Z einer Geraden aus dem Winkel bestimmen, Bögen und Übergänge
 * auflösen. X ist wie immer ein Durchmesser.
 *
 * inner = Kontur in der Bohrung: Gerechnet wird an der Achse gespiegelt (r → −r), so wie der Innenzyklus.
 * Dann liegt das Material wieder „unten“, konvex heißt weiterhin „vom Material weg gewölbt“ (zur Achse hin),
 * und alle Punkte kommen im gespiegelten Rahmen zurück.
 */
export function resolveContour(X0: number, Z0: number, given: readonly ContourElement[], inner = false): ResolvedContour {
  const elements = inner ? given.map((e) => ({ ...e, X: e.X === null ? null : -e.X, A: e.A === null ? null : -e.A })) : given;
  if (inner) X0 = -X0;
  const corners: Pt[] = [{ z: Z0, r: X0 / 2 }];
  const fail = (element: number, field: string, message: string): ResolvedContour => ({ corners, points: corners, error: { element, field, message } });
  if (elements.length === 0) return fail(0, 'X', 'Die Kontur braucht mindestens ein Element.');
  const pieces: Pt[][] = [];
  for (let k = 0; k < elements.length; k++) {
    const e = elements[k]!;
    const prev = corners[k]!;
    const nr = `Element ${k + 1}`;
    let end: Pt;
    if (e.kind === 'gerade') {
      if (e.X !== null && e.Z !== null) {
        end = { z: e.Z, r: e.X / 2 };
      } else if (e.A !== null) {
        if (e.X !== null) {
          // Mit X ist klar, ob es hinauf oder hinunter geht: Es zählt nur, wie steil (0…90° zur Z-Achse).
          // So ergeben 45°, −45°, 135° und 225° dieselbe Schräge.
          const tilt = acuteTilt(e.A);
          const rise = e.X / 2 - prev.r;
          if (tilt > 89.999 || Math.abs(rise) < 1e-9) end = { z: prev.z, r: e.X / 2 };
          else {
            if (tilt < 1e-6) return fail(k, 'A', `${nr}: Bei 0° bleibt der Ø gleich. Gib Z ein, nicht X.`);
            end = { z: prev.z - Math.abs(rise) / Math.tan(deg(tilt)), r: e.X / 2 };
          }
        } else if (e.Z !== null) {
          if (Math.abs(e.A) > 89.999) {
            return fail(k, 'A', `${nr}: Ist nur Z bekannt, gib den Winkel zwischen −89° und 89° an: positiv wird der Ø größer, negativ kleiner. Senkrechte Geraden brauchen X.`);
          }
          end = { z: e.Z, r: prev.r + (prev.z - e.Z) * Math.tan(deg(e.A)) };
        } else {
          return fail(k, 'X', `${nr}: Gib X oder Z ein; der Winkel allein legt den Endpunkt nicht fest.`);
        }
      } else {
        return fail(k, e.X === null ? 'X' : 'Z', `${nr}: X und Z fehlen. Ist einer davon offen, braucht der Konturrechner den Winkel A.`);
      }
      if (inner ? end.r > 1e-6 : end.r < -1e-6) return fail(k, 'X', `${nr}: Der Endpunkt liegt jenseits der Drehmitte (Ø ${fmt(Math.abs(2 * end.r))}).`);
      pieces.push([end]);
    } else {
      if (e.X === null || e.Z === null) return fail(k, e.X === null ? 'X' : 'Z', `${nr}: Ein Kreisbogen braucht X und Z seines Endpunkts.`);
      if (!(e.R > 0)) return fail(k, 'R', `${nr}: Der Radius R muss größer als 0 sein.`);
      end = { z: e.Z, r: e.X / 2 };
      const arc = arcPoints(prev, end, e.R, e.kind === 'konvex');
      if (!arc) return fail(k, 'R', `${nr}: R ${fmt(e.R)} ist zu klein für den Abstand von ${fmt(len(sub(end, prev)))} mm zwischen Anfang und Ende.`);
      pieces.push(arc);
    }
    corners.push(end);
  }
  // Übergänge an den Ecken: nur zwischen zwei Geraden; sie ersetzen die Ecke
  const points: Pt[] = [corners[0]!];
  for (let k = 0; k < elements.length; k++) {
    const e = elements[k]!;
    const next = elements[k + 1];
    const t = e.transition;
    if (!next || t.mode === 'none' || !(t.value > 0)) {
      points.push(...pieces[k]!);
      continue;
    }
    if (e.kind !== 'gerade' || next.kind !== 'gerade') return fail(k, 'transition', `Element ${k + 1}: Fase und Radius gehen nur zwischen zwei Geraden.`);
    const V = corners[k + 1]!;
    const u1 = unit(sub(V, corners[k]!));
    const u2 = unit(sub(corners[k + 2]!, V));
    const l1 = len(sub(V, corners[k]!));
    const l2 = len(sub(corners[k + 2]!, V));
    const phi = Math.acos(Math.max(-1, Math.min(1, -(u1.z * u2.z + u1.r * u2.r))));
    if (phi > Math.PI - 1e-6) return fail(k, 'transition', `Element ${k + 1}: Hier ist keine Ecke, ein Übergang ist nicht nötig.`);
    const back = t.mode === 'chamfer' ? t.value : t.value / Math.tan(phi / 2);
    if (back > l1 + 1e-6 || back > l2 + 1e-6) return fail(k, 'transition', `Element ${k + 1}: ${t.mode === 'chamfer' ? 'Die Fase' : 'Der Radius'} ${fmt(t.value)} ist zu groß für die Elemente an dieser Ecke.`);
    const p1 = { z: V.z - u1.z * back, r: V.r - u1.r * back };
    const p2 = { z: V.z + u2.z * back, r: V.r + u2.r * back };
    points.push(p1);
    if (t.mode === 'chamfer') points.push(p2);
    else points.push(...(arcPoints(p1, p2, t.value, u1.z * u2.r - u1.r * u2.z > 0) ?? [p2]));
  }
  return { corners, points: dedupe(points), error: null };
}

function dedupe(points: readonly Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (!last || Math.abs(last.z - p.z) > 1e-7 || Math.abs(last.r - p.r) > 1e-7) out.push(p);
  }
  return out;
}

export interface ContourProblem {
  severity: 'fehler' | 'warnung' | 'hinweis';
  /** Element (0-basiert) oder null */
  element: number | null;
  message: string;
}

/**
 * Freiwinkel: Fällt die Kontur Richtung Futter ab, muss die Nebenschneide darüber bleiben. Das geht nur
 * bis 87° − Plattenwinkel (Einstellwinkel 93°), mit 2° Freiwinkel Reserve; die Rundplatte schafft etwa 40°.
 */
export function maxDescent(insertAngle: number | null): number {
  if (insertAngle === 0) return 40;
  return Math.max(0, 87 - (insertAngle ?? 80) - 2);
}

/**
 * Was eine Platte von einem Linienzug erreicht: Fällt er Richtung Futter steiler ab, als die
 * Nebenschneide erlaubt (maxDescent), bleibt die Schneide auf der steilsten erlaubten Linie und
 * darunter bleibt Material stehen. Ergebnis: dichter Linienzug, von der Planseite zum Futter.
 */
export function reachableProfile(points: readonly Pt[], insertAngle: number | null): Pt[] {
  if (points.length < 2) return [...points];
  const slope = Math.tan((maxDescent(insertAngle) * Math.PI) / 180);
  const step = 0.05;
  const zStart = points[0]!.z;
  const zEnd = points.at(-1)!.z;
  const out: Pt[] = [{ ...points[0]! }];
  let r = points[0]!.r;
  for (let z = zStart - step; z > zEnd + 1e-9; z -= step) {
    const wanted = radiusAt(points, z);
    r = Math.max(wanted, r - slope * step);
    out.push({ z, r });
  }
  // senkrechte Stücke am Ende (Schulter): ganz hinauf
  const last = points.at(-1)!;
  out.push({ z: zEnd, r: Math.max(last.r, r - slope * Math.max(0, out.at(-1)!.z - zEnd)) });
  return out;
}

/** Radius des Linienzugs bei z; an senkrechten Stücken der kleinste (dort, wo die Schneide hinunter will) */
function radiusAt(points: readonly Pt[], z: number): number {
  let best: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const c = points[i]!;
    const lo = Math.min(a.z, c.z);
    const hi = Math.max(a.z, c.z);
    if (z < lo - 1e-9 || z > hi + 1e-9) continue;
    const r = hi - lo < 1e-9 ? Math.min(a.r, c.r) : a.r + ((c.r - a.r) * (z - a.z)) / (c.z - a.z);
    best = best === null ? r : Math.min(best, r);
  }
  return best ?? points.at(-1)!.r;
}

/** Bleibt hinter der Platte Material stehen? Größte Abweichung in mm (Radius). */
export function unreachedDepth(points: readonly Pt[], insertAngle: number | null): number {
  const reach = reachableProfile(points, insertAngle);
  return Math.max(0, ...reach.map((p) => p.r - radiusAt(points, p.z)));
}

/**
 * Der Teil der Kontur, den ein Drehmeißel fährt: Endet die Kontur mit einer senkrechten Linie
 * Richtung Achse (die Rückseite des Teils, dort wird abgestochen), fällt sie weg. Eine Fläche,
 * die zum Futter zeigt, kann kein Drehmeißel drehen, das macht der Abstecher.
 */
export function turnedPoints(points: readonly Pt[]): Pt[] {
  let end = points.length;
  while (end >= 2) {
    const a = points[end - 2]!;
    const b = points[end - 1]!;
    if (Math.abs(a.z - b.z) > 1e-6 || b.r >= a.r - 1e-9) break;
    end--;
  }
  return points.slice(0, end);
}

/** Prüft eine aufgelöste Kontur gegen das Werkzeug */
export function checkContour(contour: ResolvedContour, elements: readonly ContourElement[], insertAngle: number | null, noseRadius: number): ContourProblem[] {
  const problems: ContourProblem[] = [];
  const { corners } = contour;
  const limit = maxDescent(insertAngle);
  for (let k = 0; k < elements.length; k++) {
    const a = corners[k]!;
    const b = corners[k + 1]!;
    const e = elements[k]!;
    if (b.z > a.z + 1e-6) {
      problems.push({ severity: 'fehler', element: k, message: `Element ${k + 1} läuft zurück (+Z). Konturen laufen hier von der Planseite zum Futter, ohne Hinterschnitt.` });
      continue;
    }
    if (e.kind === 'konkav' && e.R < noseRadius - 1e-9) {
      problems.push({ severity: 'warnung', element: k, message: `Element ${k + 1}: R ${fmt(e.R)} ist kleiner als der Schneidenradius ${fmt(noseRadius)}. Dort bleibt Material stehen.` });
    }
    if (e.transition.mode === 'radius' && e.transition.value > 0 && e.transition.value < noseRadius - 1e-9) {
      const V = corners[k + 1]!;
      const next = corners[k + 2];
      const turnsRight = next ? (b.z - a.z) * (next.r - V.r) - (b.r - a.r) * (next.z - V.z) < 0 : false;
      if (turnsRight) problems.push({ severity: 'warnung', element: k, message: `Element ${k + 1}: Der Radius ${fmt(e.transition.value)} in der Ecke ist kleiner als der Schneidenradius ${fmt(noseRadius)}.` });
    }
  }
  // Abfall gegen den Freiwinkel: am feinen Linienzug, damit auch Bögen zählen; die senkrechte Rückseite am Ende macht der Abstecher
  const pts = turnedPoints(contour.points);
  let worst = 0;
  let where = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const dz = a.z - b.z;
    const dr = a.r - b.r;
    if (dr <= 1e-9) continue;
    const angle = (Math.atan2(dr, Math.max(0, dz)) * 180) / Math.PI;
    if (angle > worst) {
      worst = angle;
      where = i;
    }
  }
  if (worst > limit + 0.01) {
    const a = pts[where]!;
    const b = pts[where + 1]!;
    const element = elementAt(contour, { z: (a.z + b.z) / 2, r: (a.r + b.r) / 2 });
    const plate = insertAngle === 0 ? 'Die Rundplatte' : `Die ${insertAngle ?? 80}°-Platte`;
    // steiler als jede Platte (die Rundplatte schafft am meisten): das geht nur von der anderen Seite
    const nobody = worst > maxDescent(0) + 0.01;
    problems.push({
      severity: 'fehler',
      element,
      message: `Die Kontur fällt ${element !== null ? `bei Element ${element + 1} ` : ''}mit ${fmt(Math.round(worst))}° Richtung Futter ab. ${plate} schafft nur ${fmt(limit)}°, sonst schneidet die Nebenschneide in die Kontur (Freiwinkel). ${nobody ? 'Das schafft keine Drehplatte: So eine Fläche entsteht beim Abstechen oder in der 2. Spannung.' : 'Nimm eine spitzere Platte.'}`,
    });
  }
  return problems;
}

/** Element, zu dem ein Punkt des Linienzugs gehört (nach Z) */
function elementAt(contour: ResolvedContour, p: Pt): number | null {
  const { corners } = contour;
  // zuerst: liegt der Punkt genau auf der Geraden zwischen zwei Ecken (wichtig bei senkrechten Elementen)?
  for (let k = 0; k < corners.length - 1; k++) {
    const a = corners[k]!;
    const b = corners[k + 1]!;
    const len = Math.hypot(b.z - a.z, b.r - a.r);
    if (len < 1e-9) continue;
    const cross = Math.abs((b.z - a.z) * (p.r - a.r) - (b.r - a.r) * (p.z - a.z)) / len;
    const along = ((p.z - a.z) * (b.z - a.z) + (p.r - a.r) * (b.r - a.r)) / (len * len);
    if (cross < 1e-6 && along >= -1e-9 && along <= 1 + 1e-9) return k;
  }
  for (let k = 0; k < corners.length - 1; k++) {
    if (p.z <= corners[k]!.z + 1e-6 && p.z >= corners[k + 1]!.z - 1e-6) return k;
  }
  return null;
}

/** Radius der Kontur bei z (bei senkrechten Stücken der größte); null außerhalb */
export function profileAt(points: readonly Pt[], z: number): number | null {
  let result: number | null = null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const lo = Math.min(a.z, b.z);
    const hi = Math.max(a.z, b.z);
    if (z < lo - 1e-9 || z > hi + 1e-9) continue;
    const r = Math.abs(b.z - a.z) < 1e-12 ? Math.max(a.r, b.r) : a.r + ((b.r - a.r) * (z - a.z)) / (b.z - a.z);
    result = result === null ? r : Math.max(result, r);
  }
  return result;
}

/**
 * Bahn des Rundungsmittelpunkts: Kontur um d nach außen versetzt (Schneidenradiuskorrektur).
 * An äußeren Ecken rollt die Schneide um die Ecke, an inneren treffen sich die versetzten Geraden.
 */
export function offsetPath(points: readonly Pt[], d: number): Pt[] {
  const pts = dedupe(points);
  if (pts.length < 2 || d <= 0) return pts.map((p) => ({ ...p }));
  const dirs: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) dirs.push(unit(sub(pts[i + 1]!, pts[i]!)));
  const normal = (u: Pt): Pt => ({ z: u.r, r: -u.z });
  const out: Pt[] = [];
  const n0 = normal(dirs[0]!);
  out.push({ z: pts[0]!.z + n0.z * d, r: pts[0]!.r + n0.r * d });
  for (let i = 1; i < pts.length - 1; i++) {
    const V = pts[i]!;
    const u1 = dirs[i - 1]!;
    const u2 = dirs[i]!;
    const n1 = normal(u1);
    const n2 = normal(u2);
    const turn = u1.z * u2.r - u1.r * u2.z;
    if (turn > 1e-9) {
      // äußere Ecke: um die Ecke rollen
      const a0 = Math.atan2(n1.r, n1.z);
      let a1 = Math.atan2(n2.r, n2.z);
      while (a1 < a0) a1 += 2 * Math.PI;
      const steps = Math.max(1, Math.ceil((a1 - a0) / ARC_STEP));
      for (let k = 0; k <= steps; k++) {
        const t = a0 + ((a1 - a0) * k) / steps;
        out.push({ z: V.z + d * Math.cos(t), r: V.r + d * Math.sin(t) });
      }
    } else if (turn < -1e-9) {
      // innere Ecke: Schnittpunkt der beiden versetzten Linien
      const p1 = { z: V.z + n1.z * d, r: V.r + n1.r * d };
      const p2 = { z: V.z + n2.z * d, r: V.r + n2.r * d };
      const denom = u1.z * u2.r - u1.r * u2.z;
      const t = ((p2.z - p1.z) * u2.r - (p2.r - p1.r) * u2.z) / denom;
      out.push({ z: p1.z + u1.z * t, r: p1.r + u1.r * t });
    } else {
      out.push({ z: V.z + n1.z * d, r: V.r + n1.r * d });
    }
  }
  const nl = normal(dirs.at(-1)!);
  const last = pts.at(-1)!;
  out.push({ z: last.z + nl.z * d, r: last.r + nl.r * d });
  // Schleifen an engen Innenecken herausnehmen: Die Bahn läuft nur Richtung Futter oder steht
  const clean: Pt[] = [];
  let minZ = Number.POSITIVE_INFINITY;
  for (const p of out) {
    if (p.z > minZ + 1e-6) continue;
    clean.push(p);
    minZ = Math.min(minZ, p.z);
  }
  return dedupe(clean);
}

/** Ein Schruppschnitt: Mittelpunktsbahn von Anfang bis Ende im Vorschub */
export interface RoughPass {
  from: Pt;
  to: Pt;
  /** Taschen (nicht von vorne erreichbar) werden von oben angefahren */
  plunge: boolean;
}

/**
 * Schruppen parallel zur Achse: Ebenen im Abstand D vom Rohteil-Radius nach unten. Je Ebene wird dort
 * geschnitten, wo die Kontur samt Aufmaß tiefer liegt; die Schneide (Radius rho) bleibt am Aufmaß.
 */
export function roughPasses(points: readonly Pt[], rawRadius: number, infeed: number, UX: number, UZ: number, rho: number): RoughPass[] {
  if (points.length < 2 || !(infeed > 0)) return [];
  const zStart = points[0]!.z;
  const zEnd = points.at(-1)!.z;
  const step = 0.05;
  const zs: number[] = [];
  for (let z = zStart; z >= zEnd - 1e-9; z -= step) zs.push(z);
  const base = zs.map((z) => profileAt(points, z) ?? 0);
  // Aufmaß: radial UX, axial UZ (die Kontur wird um UZ in beide Richtungen verbreitert)
  const reach = Math.round(UZ / step);
  const allowed = base.map((_, i) => {
    let m = base[i]! + UX;
    for (let k = -reach; k <= reach; k++) {
      const v = base[i + k];
      if (v !== undefined) m = Math.max(m, v + (k === 0 ? UX : 0));
    }
    return m;
  });
  const lowest = Math.min(...allowed);
  /** Mittelpunkt bei Index i auf Ebene L: berührt die Schneide das Aufmaß? */
  const clear = (i: number, L: number): boolean => {
    const span = Math.ceil(rho / step);
    for (let k = -span; k <= span; k++) {
      const a = allowed[i + k];
      if (a === undefined) continue;
      const dz = k * step;
      if (Math.abs(dz) > rho) continue;
      const bottom = L + rho - Math.sqrt(Math.max(0, rho * rho - dz * dz));
      if (bottom < a - 1e-6) return false;
    }
    return true;
  };
  const passes: RoughPass[] = [];
  // Was zwischen der letzten Ebene und dem Aufmaß stehen bleibt, nimmt der Schnitt entlang der Kontur mit
  for (let level = rawRadius - infeed; level > lowest + 1e-6; level -= infeed) {
    // zusammenhängende Bereiche, in denen das Aufmaß unter der Ebene liegt
    let i = 0;
    while (i < zs.length) {
      if (allowed[i]! >= level - 1e-9) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < zs.length && allowed[j + 1]! < level - 1e-9) j++;
      // Mittelpunkt so weit wie möglich, ohne das Aufmaß zu verletzen
      let a = i;
      let b = j;
      while (a <= b && !clear(a, level)) a++;
      while (b >= a && !clear(b, level)) b--;
      if (b > a) {
        const open = i === 0;
        passes.push({ from: { z: open ? zStart : zs[a]!, r: level + rho }, to: { z: zs[b]!, r: level + rho }, plunge: !open });
      }
      i = j + 1;
    }
  }
  return passes;
}
