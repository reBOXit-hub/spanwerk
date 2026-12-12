import type { ProgramHeader } from './program';
import type { PartOutlinePoint } from '../data/parts';
import type { PathPoint } from './toolpath';
import { chainAt, sweepPolygon, threadShapeFor, type Hull, type ToolShape } from './toolShape';

/**
 * 2D-Materialmodell (Konzept Abschnitt 20, „Der CNC-Kern“ Punkt 3).
 *
 * Drehteile sind rotationssymmetrisch, darum reicht ein Profil: Das Rohteil
 * wird entlang Z in schmale Scheiben (Breite dz) geteilt. Jede Scheibe merkt
 * sich, in welchen Radiusbereichen Material ist, als Liste [von, bis, von, bis …].
 * Meist ist das ein Bereich (innen bis außen); hinterschnittene Stellen,
 * etwa die leicht schräge Wand, die ein 93°-Drehmeißel an einer Schulter
 * hinterlässt, ergeben mehrere Bereiche.
 *
 * Abtrag: Schneidenrundung und Schneidteil der Platte tragen ab, was sie
 * überstreichen. Was danach noch im Weg von Plattenrest und Halter liegt,
 * ist eine Kollision.
 */

export interface SweepResult {
  /** größte in einer Scheibe abgetragene (bzw. berührte) Länge in mm */
  maxDepth: number;
  /** abgetragene Fläche im Z-R-Schnitt in mm² */
  removedArea: number;
  /** Breite in Z, auf der Material abgetragen wurde (mm) */
  touchedWidth: number;
  /** größte Überdeckung von Plattenrest/Halter mit Material in mm (0 = keine Kollision) */
  bodyContact: number;
  /** Überdeckung der Werkzeugaufnahme (Klemmhalter) mit Material in mm */
  blockContact: number;
}

/** Stößt der Weg irgendwo an: Schneide, Plattenrest/Schaft oder Aufnahme? */
export function collides(hit: SweepResult, depth: number): boolean {
  return hit.maxDepth > depth || hit.bodyContact > depth || hit.blockContact > depth;
}

/** Abtrag unter dieser Länge (mm) zählt nicht als Berührung. */
export const TOUCH_TOLERANCE = 1e-6;
/** Erst ab diesem Abtrag (mm) entsteht eine neue Oberfläche. */
const SURFACE_TOLERANCE = 1e-4;

type Intervals = number[];

/** Zieht den Bereich [a, b] von einer sortierten Bereichsliste ab. */
function subtract(segs: Intervals, a: number, b: number): Intervals {
  const out: Intervals = [];
  for (let k = 0; k < segs.length; k += 2) {
    const lo = segs[k]!;
    const hi = segs[k + 1]!;
    if (b <= lo || a >= hi) {
      out.push(lo, hi);
      continue;
    }
    if (a - lo > TOUCH_TOLERANCE) out.push(lo, a);
    if (hi - b > TOUCH_TOLERANCE) out.push(b, hi);
  }
  return out;
}

/** Wie viel Material liegt im Bereich [a, b]? */
function overlap(segs: Intervals, a: number, b: number): number {
  let sum = 0;
  for (let k = 0; k < segs.length; k += 2) {
    const len = Math.min(b, segs[k + 1]!) - Math.max(a, segs[k]!);
    if (len > 0) sum += len;
  }
  return sum;
}

function total(segs: Intervals): number {
  let sum = 0;
  for (let k = 0; k < segs.length; k += 2) sum += segs[k + 1]! - segs[k]!;
  return sum;
}

/**
 * Radien, die ein Werkzeug bei z überdeckt. Reicht es über die Drehachse (r < 0, etwa ein Bohrer oder der
 * Schaft einer Bohrstange), überstreicht es durch die Drehung alle Radien von 0 bis zum weitesten Punkt.
 */
function hullInterval(hull: Hull | null, z: number): [number, number] | null {
  if (!hull || z < hull.zMin || z > hull.zMax) return null;
  const lo = chainAt(hull.lower, z, 'min');
  const hi = chainAt(hull.upper, z, 'max');
  if (lo === null || hi === null) return null;
  return lo >= 0 ? [lo, hi] : [0, Math.max(-lo, hi)];
}

/**
 * Rauheit von unbearbeitetem Material (Ra in µm) und von fertig vorgegebenen Konturen. Intern steht Ra
 * einer noch rohen Fläche (Sägeschnitt, Walzhaut, blanke Stange) mit negativem Vorzeichen: So weiß das
 * Profil auch nach Speichern und Laden, was noch nie ein Werkzeug gesehen hat.
 */
const RAW_SURFACE = 12.5;
const RAW = -RAW_SURFACE;
const MACHINED_SURFACE = 1.6;
/** Ältere Spielstände speicherten rohe Flächen als +12,5 µm */
const legacyRaw = (v: number): number => (Math.abs(v - RAW_SURFACE) < 1e-6 ? RAW : v);
/** Dünnere und kürzere Zapfen an einer Stirn gelten als Butzen (mm) */
const NUB_LIMIT = { radius: 1.1, length: 1.5 } as const;

/** So dünn und so lang ist eine Nadel, die beim Planen wegbricht (mm) */
const NEEDLE = { radius: 0.6, length: 1 } as const;

/** Gespeichertes Profil von vorne nach hinten: Ra vorne, Ra hinten, dann je Lauf Anzahl Scheiben, Außenradius, Ra */
export type SavedProfile = number[];
/** Kennung im gespeicherten Profil: Es folgen Läufe mit Innenradius (Bohrung) */
const BORED = -4;

/** Durchmesser einer Kontur bei z (null außerhalb). Senkrechte Stücke: der erste passende Wert. */
export function outlineDiameter(outline: readonly PartOutlinePoint[], z: number): number | null {
  for (let i = 0; i < outline.length - 1; i++) {
    const a = outline[i]!;
    const b = outline[i + 1]!;
    if (z < Math.min(a.z, b.z) || z > Math.max(a.z, b.z)) continue;
    if (Math.abs(b.z - a.z) < 1e-12) continue;
    return a.diameter + ((b.diameter - a.diameter) * (z - a.z)) / (b.z - a.z);
  }
  return null;
}

/** Verlustfrei gespeichertes Profil: je Lauf Anzahl Scheiben, Ra, Zahl der Grenzen und die Grenzen selbst */
export interface RawProfile {
  zStart: number;
  dz: number;
  front: number;
  back: number;
  runs: number[];
}

export class StockProfile {
  readonly zStart: number;
  readonly zEnd: number;
  readonly dz: number;
  readonly count: number;
  private segs: Intervals[];
  /** Ra je Scheibe in µm: wie das Werkzeug die Außenfläche (oder eine weggedrehte Stirn) hinterlassen hat */
  private ra: Float32Array;
  /** Ra der Stirnflächen, wenn die Nachbarscheiben nicht mehr dazugehören */
  private frontRa = RAW;
  private backRa = RAW;

  constructor(zStart: number, zEnd: number, outerRadius: number, innerRadius: number, dz = 0.01) {
    this.zStart = zStart;
    this.zEnd = zEnd;
    this.dz = dz;
    this.count = Math.max(1, Math.round((zEnd - zStart) / dz));
    this.segs = Array.from({ length: this.count }, () => (outerRadius > innerRadius ? [innerRadius, outerRadius] : []));
    this.ra = new Float32Array(this.count).fill(RAW);
  }

  /** Rohteil laut Programmkopf: von ZI bis ZA, Ø XA (bei Rohr innen Ø XI). */
  static fromHeader(header: ProgramHeader, dz = 0.01): StockProfile {
    const inner = header.blank === 'rohr' ? header.XI / 2 : 0;
    return new StockProfile(header.ZI, header.ZA, header.XA / 2, inner, dz);
  }

  /** Profil aus einer Außenkontur; bore = Innenkontur (Bohrung), dort ist kein Material. */
  static fromOutline(outline: readonly PartOutlinePoint[], dz = 0.01, bore: readonly PartOutlinePoint[] = []): StockProfile {
    if (outline.length < 2) throw new Error('Ein Rohteilprofil braucht mindestens zwei Konturpunkte.');
    const zStart = Math.min(...outline.map((point) => point.z));
    const zEnd = Math.max(...outline.map((point) => point.z));
    const stock = new StockProfile(zStart, zEnd, 0, 0, dz);
    stock.segs = Array.from({ length: stock.count }, (_, index) => {
      const z = stock.zAt(index);
      const outer = outlineDiameter(outline, z);
      if (outer === null || outer <= 0) return [];
      const inner = Math.min(outer, outlineDiameter(bore, z) ?? 0);
      return outer - inner > 1e-9 ? [inner / 2, outer / 2] : [];
    });
    stock.ra.fill(MACHINED_SURFACE);
    stock.frontRa = MACHINED_SURFACE;
    stock.backRa = MACHINED_SURFACE;
    return stock;
  }

  clone(): StockProfile {
    const copy = new StockProfile(this.zStart, this.zEnd, 0, 0, this.dz);
    copy.segs = this.segs.map((s) => [...s]);
    return copy.withSurface(this.ra.slice(), this.frontRa, this.backRa);
  }

  private withSurface(ra: Float32Array, front: number, back: number): StockProfile {
    this.ra = ra;
    this.frontRa = front;
    this.backRa = back;
    return this;
  }

  /** Dasselbe Profil, um dz in Z verschoben. */
  shifted(dz: number): StockProfile {
    return StockProfile.fromSlices(this.zStart + dz, this.dz, this.segs.map((s) => [...s])).withSurface(this.ra.slice(), this.frontRa, this.backRa);
  }

  /** Teilstück der Scheiben first … last (einschließlich). */
  section(first: number, last: number): StockProfile {
    return StockProfile.fromSlices(this.zStart + first * this.dz, this.dz, this.segs.slice(first, last + 1).map((s) => [...s])).withSurface(
      this.ra.slice(first, last + 1),
      last + 1 < this.count ? this.ra[last + 1]! : this.frontRa,
      first > 0 ? this.ra[first - 1]! : this.backRa,
    );
  }

  /** Umgespanntes Teil: an Z0 gespiegelt, hinten wird vorne. */
  mirrored(): StockProfile {
    return StockProfile.fromSlices(-this.zEnd, this.dz, this.segs.map((s) => [...s]).reverse()).withSurface(this.ra.slice().reverse(), this.backRa, this.frontRa);
  }

  /** Alles ab Scheibe `first` entfernen (das abgestochene Teil fällt weg). */
  dropFrom(first: number): void {
    for (let i = Math.max(0, first); i < this.count; i++) this.segs[i] = [];
  }

  private static fromSlices(zStart: number, dz: number, segs: Intervals[]): StockProfile {
    const copy = new StockProfile(zStart, zStart + segs.length * dz, 0, 0, dz);
    copy.segs = segs;
    return copy;
  }

  /** Zusammenhängende Materialstücke von hinten (Futter) nach vorne */
  pieces(): { first: number; last: number }[] {
    const list: { first: number; last: number }[] = [];
    for (let i = 0; i < this.count; i++) {
      if (this.segs[i]!.length === 0) continue;
      const current = list.at(-1);
      if (current && current.last === i - 1) current.last = i;
      else list.push({ first: i, last: i });
    }
    return list;
  }

  /**
   * Hauchdünne Verbindungen brechen ab (Butzen beim Abstechen): Scheiben bis zu diesem Radius,
   * hinter denen nach vorne noch dickeres Material hängt, verschwinden.
   */
  breakNecks(radius: number): void {
    let thicker = false;
    for (let i = this.count - 1; i >= 0; i--) {
      const r = this.segs[i]!.at(-1);
      if (r === undefined) continue;
      if (r > radius) thicker = true;
      else if (thicker) this.segs[i] = [];
    }
  }

  /**
   * Lange dünne Nadel in der Drehmitte, die beim Planen mit kleinem Überlauf stehen bleibt: In
   * Wirklichkeit bricht sie sofort weg. Ein kurzer Butzen bleibt dagegen stehen.
   */
  dropNeedle(): void {
    const front = this.frontIndex();
    let i = front;
    while (i >= 0 && this.segs[i]!.length > 0 && this.segs[i]!.at(-1)! <= NEEDLE.radius) i--;
    if (i < 0 || this.segs[i]!.length === 0 || (front - i) * this.dz < NEEDLE.length) return;
    this.dropFrom(i + 1);
  }

  /** Lose Stücke, die nicht mehr am Futter hängen (Butzen, Ringe), fallen weg. */
  dropLoose(): void {
    this.dropNeedle();
    this.breakNecks(0.4);
    const loose = this.pieces()[1];
    if (loose) this.dropFrom(loose.first);
  }

  /** Vorderes Ende eines anderen Profils übernehmen (Planfläche an Planfläche). */
  copyEnd(other: StockProfile): this {
    let to = this.frontIndex();
    let from = other.frontIndex();
    this.frontRa = other.faceValue('vorne') ?? RAW;
    for (; to >= 0 && from >= 0 && other.segs[from]!.length > 0; to--, from--) {
      this.segs[to] = [...other.segs[from]!];
      this.ra[to] = other.ra[from]!;
    }
    return this;
  }

  private frontIndex(): number {
    let i = this.count - 1;
    while (i >= 0 && this.segs[i]!.length === 0) i--;
    return i;
  }

  /** Bearbeitetes vorderes Ende zum Speichern; null, wenn es noch roh ist (nur Vollmaterial) */
  saveEnd(): SavedProfile | null {
    const front = this.frontIndex();
    if (front < 0) return null;
    const maxR = this.maxRadius();
    // bis zur letzten Scheibe, die nicht mehr roh ist
    let back = front;
    let last = -1;
    for (; back >= 0 && this.segs[back]!.length > 0; back--) {
      const r = this.segs[back]!.at(-1)!;
      if (r < maxR - 1e-3 || this.ra[back]! >= 0) last = back;
    }
    const face = this.faceValue('vorne') ?? RAW;
    if (last < 0 && face < 0) return null;
    return this.saveRange(front, Math.max(0, last));
  }

  /** Ganzes Teil zum Speichern (Vollmaterial, zusammenhängend) */
  saveWhole(): SavedProfile {
    const front = this.frontIndex();
    let back = front;
    while (back > 0 && this.segs[back - 1]!.length > 0) back--;
    return this.saveRange(front, Math.max(0, back));
  }

  private saveRange(front: number, back: number): SavedProfile {
    const cents = (v: number | null) => Math.round((v ?? RAW) * 100) / 100;
    const runs: SavedProfile = [cents(this.faceValue('vorne')), cents(this.faceValue('hinten'))];
    let bored = false;
    for (let i = front; i >= back && i >= 0; i--) bored ||= (this.segs[i]?.[0] ?? 0) > 1e-6;
    // Mit Bohrung: Kennung BORED, dann je Lauf Anzahl, Außenradius, Ra und Innenradius
    if (bored) runs.push(BORED);
    const width = bored ? 4 : 3;
    for (let i = front; i >= back && i >= 0; i--) {
      const r = Math.round(this.segs[i]!.at(-1)! * 1000) / 1000;
      const ra = Math.round(this.ra[i]! * 100) / 100;
      const inner = Math.round((this.segs[i]![0] ?? 0) * 1000) / 1000;
      const n = runs.length;
      const same = n > 2 + width && runs[n - width + 1] === r && runs[n - width + 2] === ra && (!bored || runs[n - 1] === inner);
      if (same) runs[n - width]!++;
      else runs.push(1, r, ra, ...(bored ? [inner] : []));
    }
    return runs;
  }

  /** Gegenstück zu saveEnd und saveWhole: eigenes Profil mit Planfläche bei z = 0 */
  static loadEnd(saved: SavedProfile, dz = 0.01): StockProfile | null {
    const bored = saved[2] === BORED;
    const first = bored ? 3 : 2;
    const width = bored ? 4 : 3;
    const count = saved.slice(first).reduce((sum, v, i) => (i % width === 0 ? sum + v : sum), 0);
    if (count < 1) return null;
    const segs: Intervals[] = [];
    const ra: number[] = [];
    for (let k = first; k + width - 1 < saved.length; k += width) {
      const inner = bored ? saved[k + 3]! : 0;
      for (let n = 0; n < saved[k]!; n++) {
        segs.push(saved[k + 1]! > inner ? [inner, saved[k + 1]!] : []);
        ra.push(saved[k + 2]!);
      }
    }
    segs.reverse();
    ra.reverse();
    return StockProfile.fromSlices(-segs.length * dz, dz, segs).withSurface(Float32Array.from(ra.map(legacyRaw)), legacyRaw(saved[0]!), legacyRaw(saved[1]!));
  }

  /** Ganzes Profil mit Lage, Bohrungen und losen Stücken (für den Zustand der Maschine) */
  saveRaw(): RawProfile {
    const round = (v: number, f: number) => Math.round(v * f) / f;
    const runs: number[] = [];
    let key = '';
    let start = -1;
    for (let i = 0; i < this.count; i++) {
      const segs = this.segs[i]!.map((v) => round(v, 1e5));
      const ra = round(this.ra[i]!, 1e3);
      const next = `${ra}|${segs.join(',')}`;
      if (next === key) {
        runs[start]!++;
        continue;
      }
      key = next;
      start = runs.length;
      runs.push(1, ra, segs.length, ...segs);
    }
    return { zStart: round(this.zStart, 1e6), dz: this.dz, front: round(this.frontRa, 1e3), back: round(this.backRa, 1e3), runs };
  }

  static loadRaw(data: RawProfile): StockProfile | null {
    const segs: Intervals[] = [];
    const ra: number[] = [];
    for (let k = 0; k + 2 < data.runs.length; ) {
      const n = data.runs[k]!;
      const size = data.runs[k + 2]!;
      const list = data.runs.slice(k + 3, k + 3 + size);
      if (!(n >= 1) || n > 200000 || list.length !== size || size % 2 !== 0) return null;
      for (let i = 0; i < n; i++) {
        segs.push([...list]);
        ra.push(data.runs[k + 1]!);
      }
      k += 3 + size;
    }
    if (segs.length < 1) return null;
    return StockProfile.fromSlices(data.zStart, data.dz, segs).withSurface(Float32Array.from(ra.map(legacyRaw)), legacyRaw(data.front), legacyRaw(data.back));
  }

  /** Ra der Außenfläche bei z in µm */
  raAt(z: number): number {
    const i = this.indexAt(z);
    return i < 0 ? RAW_SURFACE : Math.abs(this.ra[i]!);
  }

  /** Ist die Außenfläche bei z noch roh (nie bearbeitet)? */
  rawAt(z: number): boolean {
    const i = this.indexAt(z);
    return i < 0 || this.ra[i]! < 0;
  }

  /** Ra der Stirnfläche vorne (+z) oder hinten in µm, null = kein Material */
  faceRa(side: 'vorne' | 'hinten'): number | null {
    const value = this.faceValue(side);
    return value === null ? null : Math.abs(value);
  }

  /** Ist die Stirnfläche noch roh (gesägt)? */
  rawFace(side: 'vorne' | 'hinten'): boolean {
    return (this.faceValue(side) ?? 0) < 0;
  }

  /** Mantel eines frischen Rohteils: so rau kommt die Stange vom Händler (gewalzt, gezogen, geschliffen) */
  setRawShell(ra: number): this {
    for (let i = 0; i < this.count; i++) if (this.ra[i]! < 0) this.ra[i] = -Math.abs(ra);
    return this;
  }

  /** Ra einer Stirnfläche mit Vorzeichen (negativ = roh) */
  private faceValue(side: 'vorne' | 'hinten'): number | null {
    const step = side === 'vorne' ? -1 : 1;
    let i = side === 'vorne' ? this.count - 1 : 0;
    while (i >= 0 && i < this.count && this.segs[i]!.length === 0) i += step;
    if (i < 0 || i >= this.count) return null;
    const next = i - step;
    if (next < 0 || next >= this.count) return side === 'vorne' ? this.frontRa : this.backRa;
    return this.ra[next]!;
  }

  /** Länge eines dünnen Butzens an der Stirn (mm), 0 = keiner */
  nub(side: 'vorne' | 'hinten'): number {
    const step = side === 'vorne' ? -1 : 1;
    let i = side === 'vorne' ? this.count - 1 : 0;
    while (i >= 0 && i < this.count && this.segs[i]!.length === 0) i += step;
    const tip = this.segs[i]?.at(-1);
    if (tip === undefined || tip > NUB_LIMIT.radius) return 0;
    const reach = Math.round(NUB_LIMIT.length / this.dz);
    for (let k = 1; k <= reach; k++) {
      const r = this.segs[i + step * k]?.at(-1);
      if (r === undefined) return 0;
      if (r >= tip + 1.5) return k * this.dz;
    }
    return 0;
  }

  /** Planfläche vorne bzw. hinten, ohne einen Butzen mitzuzählen */
  faceFront(): number | null {
    const front = this.materialFront();
    return front === null ? null : front - this.nub('vorne');
  }

  faceBack(): number | null {
    const back = this.materialBack();
    return back === null ? null : back + this.nub('hinten');
  }

  /** Dasselbe Teil mit einem Butzen an der Rückseite (Bruch beim Abstechen) */
  withBackNub(radius: number, length: number): StockProfile {
    let first = 0;
    while (first < this.count && this.segs[first]!.length === 0) first++;
    // Durch eine Bohrung hindurch abgestochen: In der Mitte ist nichts, das abbrechen könnte
    if ((this.segs[first]?.[0] ?? 0) > radius) return this.clone();
    const extra = Math.round(length / this.dz);
    const segs: Intervals[] = [...Array.from({ length: extra }, () => [0, radius]), ...this.segs.slice(first).map((s) => [...s])];
    const ra = new Float32Array(segs.length).fill(RAW);
    ra.set(this.ra.slice(first), extra);
    const back = this.faceValue('hinten') ?? RAW;
    return StockProfile.fromSlices(this.zStart + (first - extra) * this.dz, this.dz, segs).withSurface(ra, this.frontRa, back);
  }

  /** Stirnfläche vorne wurde abgesägt: Ra der Nachbarscheibe zurücksetzen */
  markSawnFront(): void {
    const front = this.frontIndex();
    if (front + 1 < this.count) this.ra[front + 1] = RAW;
    this.frontRa = RAW;
  }

  /** Stirnfläche hinten wurde abgesägt */
  markSawnBack(): void {
    this.backRa = RAW;
  }

  /** Z-Mitte der Scheibe i */
  zAt(i: number): number {
    return this.zStart + (i + 0.5) * this.dz;
  }

  /** Index der Scheibe, in der z liegt, oder −1 außerhalb des Rohteils */
  indexAt(z: number): number {
    const i = Math.floor((z - this.zStart) / this.dz);
    return i >= 0 && i < this.count ? i : -1;
  }

  /** Materialbereiche der Scheibe i als [von, bis, von, bis …] (Radien in mm) */
  intervalsAt(i: number): readonly number[] {
    return this.segs[i] ?? [];
  }

  /** Innenradius bei z (0 = voll, ohne Bohrung), oder null, wenn dort kein Material ist */
  innerRadiusAt(z: number): number | null {
    const segs = this.segs[this.indexAt(z)];
    if (!segs || segs.length === 0) return null;
    return segs[0]!;
  }

  /** Bohrungsdurchmesser bei z: 0 = Vollmaterial, null = kein Material */
  boreDiameterAt(z: number): number | null {
    const r = this.innerRadiusAt(z);
    return r === null ? null : r * 2;
  }

  /** Außenradius bei z, oder null, wenn dort kein Material ist */
  outerRadiusAt(z: number): number | null {
    const segs = this.segs[this.indexAt(z)];
    if (!segs || segs.length === 0) return null;
    return segs[segs.length - 1]!;
  }

  /** Größte Z-Position, an der noch Material ist (die Planseite), oder null */
  materialFront(): number | null {
    for (let i = this.count - 1; i >= 0; i--) {
      if ((this.segs[i]?.length ?? 0) > 0) return this.zAt(i) + this.dz / 2;
    }
    return null;
  }

  /** Kleinste Z-Position, an der noch Material ist, oder null */
  materialBack(): number | null {
    for (let i = 0; i < this.count; i++) {
      if ((this.segs[i]?.length ?? 0) > 0) return this.zAt(i) - this.dz / 2;
    }
    return null;
  }

  /** Rauminhalt des Materials in mm³ (für Gewicht von Teilen, Resten und Schrott) */
  volume(): number {
    let sum = 0;
    for (const segs of this.segs) {
      for (let k = 0; k + 1 < segs.length; k += 2) sum += segs[k + 1]! ** 2 - segs[k]! ** 2;
    }
    return sum * Math.PI * this.dz;
  }

  /** Größter Außenradius des ganzen Werkstücks */
  maxRadius(): number {
    let max = 0;
    for (const segs of this.segs) {
      if (segs.length > 0) max = Math.max(max, segs[segs.length - 1]!);
    }
    return max;
  }

  /** Außendurchmesser bei z, oder null */
  diameterAt(z: number): number | null {
    const r = this.outerRadiusAt(z);
    return r === null ? null : r * 2;
  }

  /**
   * Fährt das Werkzeug (Rundungsmittelpunkt von `from` nach `to`) durchs Material.
   * Mit apply = false wird nur geprüft, nichts abgetragen. ra = Rauheit, die der Schnitt hinterlässt.
   */
  sweep(from: PathPoint, to: PathPoint, shape: ToolShape, apply = true, ra: number | null = null): SweepResult {
    const rho = shape.noseRadius;
    const cutHull = sweepPolygon(shape.cutting, from, to);
    const bodyHull = sweepPolygon(shape.body, from, to);
    const blockHull = sweepPolygon(shape.block ?? [], from, to);
    let zMin = Math.min(from.z, to.z) - rho;
    let zMax = Math.max(from.z, to.z) + rho;
    for (const hull of [cutHull, bodyHull, blockHull]) {
      if (!hull) continue;
      zMin = Math.min(zMin, hull.zMin);
      zMax = Math.max(zMax, hull.zMax);
    }
    const iLo = Math.max(0, Math.ceil((zMin - this.zStart) / this.dz - 0.5));
    const iHi = Math.min(this.count - 1, Math.floor((zMax - this.zStart) / this.dz - 0.5));

    let maxDepth = 0;
    let removedArea = 0;
    let bodyContact = 0;
    let blockContact = 0;
    let firstTouched = -1;
    let lastTouched = -1;

    for (let i = iLo; i <= iHi; i++) {
      const before = this.segs[i]!;
      if (before.length === 0) continue;
      const z = this.zAt(i);

      let after = before;
      const lo = lowestPointAt(z, from, to, rho);
      const hi = highestPointAt(z, from, to, rho);
      if (lo !== null && hi !== null) after = subtract(after, lo, hi);
      const cut = hullInterval(cutHull, z);
      if (cut) after = subtract(after, cut[0], cut[1]);

      const removed = after === before ? 0 : total(before) - total(after);
      if (removed > TOUCH_TOLERANCE) {
        maxDepth = Math.max(maxDepth, removed);
        removedArea += removed * this.dz;
        if (firstTouched < 0) firstTouched = i;
        lastTouched = i;
      }

      const body = hullInterval(bodyHull, z);
      if (body && after.length > 0) {
        bodyContact = Math.max(bodyContact, overlap(after, body[0], body[1]));
      }
      const block = hullInterval(blockHull, z);
      if (block && after.length > 0) blockContact = Math.max(blockContact, overlap(after, block[0], block[1]));
      if (apply) {
        this.segs[i] = after;
        if (ra !== null && removed > SURFACE_TOLERANCE) this.ra[i] = ra;
      }
    }

    const touchedWidth = firstTouched < 0 ? 0 : (lastTouched - firstTouched + 1) * this.dz;
    return { maxDepth, removedArea, touchedWidth, bodyContact, blockContact };
  }
}

/**
 * Abtrag einer Bewegung von a nach b. Beim Gewindeschnitt (pitch) dreht sich das Werkstück unter der Spitze
 * weg: In der Schnittebene entsteht je Umdrehung eine Kerbe, im Abstand der Steigung ab dem Startpunkt start.
 */
export function sweepMove(stock: StockProfile, move: { from: PathPoint; pitch?: number }, a: PathPoint, b: PathPoint, shape: ToolShape, apply = true, ra: number | null = null): SweepResult {
  const pitch = move.pitch;
  if (!pitch || pitch <= 0) return stock.sweep(a, b, shape, apply, ra);
  if (shape.threadInsert) shape = threadShapeFor(shape, pitch);
  const result: SweepResult = { maxDepth: 0, removedArea: 0, touchedWidth: 0, bodyContact: 0, blockContact: 0 };
  const dz = b.z - a.z;
  if (Math.abs(dz) < 1e-12) return result;
  const dir = Math.sign(dz);
  // Kerben bei start + dir·k·P, die in (a, b] liegen (bzw. [a, b] ganz am Anfang)
  const startK = Math.abs(a.z - move.from.z) < 1e-9 ? 0 : Math.floor((a.z - move.from.z) * dir / pitch + 1e-9) + 1;
  for (let k = startK; ; k++) {
    const z = move.from.z + dir * k * pitch;
    if ((z - b.z) * dir > 1e-9) break;
    if ((z - a.z) * dir < -1e-9) continue;
    const t = (z - a.z) / dz;
    const p = { z, r: a.r + (b.r - a.r) * t };
    const hit = stock.sweep(p, p, shape, apply, ra);
    result.maxDepth = Math.max(result.maxDepth, hit.maxDepth);
    result.removedArea += hit.removedArea;
    result.touchedWidth += hit.touchedWidth;
    result.bodyContact = Math.max(result.bodyContact, hit.bodyContact);
    result.blockContact = Math.max(result.blockContact, hit.blockContact);
  }
  return result;
}

/**
 * Tiefster Radius, den ein Kreis (Radius rho), dessen Mittelpunkt die Strecke
 * A→B abfährt, an der Stelle z erreicht. null, wenn der Kreis z nie berührt.
 *
 * Für eine schräge Strecke r = rA + k·(zs − zA) wird
 *   g(u) = k·u − √(ρ² − u²),  u = zs − z
 * minimiert. g ist konvex, das Minimum liegt bei u* = −k·ρ / √(1 + k²),
 * begrenzt auf den Teil der Strecke, der höchstens ρ von z entfernt ist.
 */
export function lowestPointAt(z: number, a: PathPoint, b: PathPoint, rho: number): number | null {
  return extremePointAt(z, a, b, rho, -1);
}

/** Höchster Radius, den der fahrende Kreis bei z erreicht (Gegenstück zu lowestPointAt). */
export function highestPointAt(z: number, a: PathPoint, b: PathPoint, rho: number): number | null {
  return extremePointAt(z, a, b, rho, 1);
}

function extremePointAt(z: number, a: PathPoint, b: PathPoint, rho: number, sign: 1 | -1): number | null {
  const dzSeg = b.z - a.z;
  if (Math.abs(dzSeg) < 1e-12) {
    const u = a.z - z;
    if (Math.abs(u) > rho) return null;
    const base = sign < 0 ? Math.min(a.r, b.r) : Math.max(a.r, b.r);
    return base + sign * Math.sqrt(Math.max(0, rho * rho - u * u));
  }
  const k = (b.r - a.r) / dzSeg;
  const uLo = Math.max(Math.min(a.z, b.z) - z, -rho);
  const uHi = Math.min(Math.max(a.z, b.z) - z, rho);
  if (uLo > uHi) return null;
  // tiefster Punkt: u* = −kρ/√(1+k²), höchster Punkt: u* = +kρ/√(1+k²)
  const uStar = (sign * k * rho) / Math.sqrt(1 + k * k);
  const u = Math.min(uHi, Math.max(uLo, uStar));
  const rs = a.r + k * (z + u - a.z);
  return rs + sign * Math.sqrt(Math.max(0, rho * rho - u * u));
}
