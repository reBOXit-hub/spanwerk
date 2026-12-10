import { formatDecimal } from '../core/decimal';
import { DIAMETERS } from '../data/prices';
import { BAUER_DL180 } from '../data/machines';
import { din509, din76, DIN509_ANGLES, DIN76_FLANK_ANGLE, threadLimits, threadName, undercutName, type UndercutForm } from '../data/norms';
import type { PartDefinition, PartDetail, PartDimension, PartFeature, PartNote, PartOutlinePoint, PartSurface } from '../data/parts';
import type { FormPoint } from '../data/parts';

/**
 * Baut aus wenigen Angaben (Absätze, Fasen, Einstich) ein vollständiges Bauteil mit Kontur,
 * Prüfmaßen und Oberflächen. Reihenfolge der Absätze: von der Planfläche (z = 0) nach hinten.
 */
export type Fit = 'h9' | 'h11';
/** Passungen für Bohrungen (unteres Abmaß 0) */
export type HoleFit = 'H9' | 'H11';

export interface SectionSpec {
  diameter: number;
  length: number;
  fit?: Fit;
  /** geforderter Ra in µm, sonst gilt der allgemeine Wert */
  ra?: number;
  /** Kegel: Ø am anderen Ende des Absatzes (vorne bzw. an der Planfläche gilt diameter) */
  toDiameter?: number;
  /** Radius in der Innenecke zur Schulter des nächsten, größeren Absatzes */
  radius?: number;
  /** Freistich an der Schulter: DIN 509 Form E/F oder Gewindefreistich DIN 76 */
  undercut?: UndercutForm;
  /** metrisches Außengewinde auf diesem Absatz (Ø = Nenn-Ø), Steigung P */
  thread?: { pitch: number };
}

/** Bohrung von der Planfläche aus; die Absätze werden nach hinten kleiner */
export interface BoreSpec {
  /** Ø und Tiefe ab Planfläche bis zum Ende des vollen Ø; toDiameter = Innenkegel bis zu diesem Ø am Ende */
  steps: readonly { diameter: number; depth: number; fit?: HoleFit; toDiameter?: number }[];
  /** Innengewinde im ersten Absatz: dessen Ø ist das Kernloch, depth die Tiefe des vollen Gewindes */
  thread?: { diameter: number; pitch: number; depth: number };
  /** der letzte Absatz geht durch das ganze Teil */
  through?: boolean;
  /** Fase an der Bohrungsöffnung (bei Durchgangsbohrung auch hinten) */
  chamfer: number;
  /** Fase hinten an der Durchgangsbohrung, wenn anders als vorn (0 = keine, z. B. bei nur einer Spannung) */
  backChamfer?: number;
  /** Spitzenwinkel am Grund einer Sacklochbohrung */
  tipAngle?: number;
}

export interface GrooveSpec {
  /** Absatz, in dem der Einstich sitzt */
  section: number;
  /** Abstand der vorderen Kante vom Anfang des Absatzes */
  offset: number;
  /** Breite oben (am Außen-Ø) */
  width: number;
  /** Durchmesser am Grund */
  diameter: number;
  /** Flankenwinkel zur Senkrechten in Grad: schräge Flanken, die Nut wird zum Grund hin schmaler (Konturstechen) */
  flank?: number;
}

/** Wie weit eine schräge Flanke in Z einrückt (mm) */
export function flankRun(groove: GrooveSpec, outer: number): number {
  return groove.flank ? ((outer - groove.diameter) / 2) * Math.tan((groove.flank * Math.PI) / 180) : 0;
}

export interface PartSpec {
  id: string;
  name: string;
  drawingNumber: string;
  material: string;
  difficulty: number;
  sections: readonly SectionSpec[];
  /** Fasen an beiden Enden; die Kanten sind an fertigen Teilen nie scharf */
  chamferFront: number;
  chamferBack: number;
  groove?: GrooveSpec;
  bore?: BoreSpec;
  generalRa?: number;
  hint?: string;
}

/** Aufmaß an der Rückseite für die zweite Aufspannung */
export const SETUP2_ALLOWANCE = 0.2;

const FITS: Readonly<Record<Fit, readonly (readonly [number, number])[]>> = {
  h9: [[10, 0.036], [18, 0.043], [30, 0.052], [50, 0.062], [80, 0.074]],
  h11: [[10, 0.09], [18, 0.11], [30, 0.13], [50, 0.16], [80, 0.19]],
};

/** Unteres Abmaß einer Passung h (oberes ist 0); bei H dasselbe als oberes Abmaß */
export function fitTolerance(fit: Fit | HoleFit, diameter: number): number {
  return FITS[fit.toLowerCase() as Fit].find(([max]) => diameter <= max)?.[1] ?? 0.2;
}

/** Punkte (Abstand u von der Schulter, Radius) eines Schulterübergangs, von der freien Seite zur Schulter */
export function shoulderProfile(section: SectionSpec): { u: number; r: number }[] {
  const r0 = section.diameter / 2;
  if (section.undercut === 'DIN76') {
    const n = din76(section.thread?.pitch ?? 1.5);
    const bottom = r0 - n.delta / 2;
    const ramp = n.delta / 2 / Math.tan((DIN76_FLANK_ANGLE * Math.PI) / 180);
    return [{ u: n.g2, r: r0 }, { u: n.g2 - ramp, r: bottom }, ...arc(n.r, bottom, 0)];
  }
  if (section.undercut === 'E' || section.undercut === 'F') {
    const n = din509(section.diameter);
    const t2 = section.undercut === 'F' ? n.t2 : 0;
    const bottom = r0 - n.t1;
    const ramp = n.t1 / Math.tan((DIN509_ANGLES.cylinder * Math.PI) / 180);
    const points = [{ u: n.f, r: r0 }, { u: n.f - ramp, r: bottom }, ...arc(n.r, bottom, -t2)];
    if (t2 > 0) points.push({ u: 0, r: bottom + n.r + t2 / Math.tan((DIN509_ANGLES.face * Math.PI) / 180) });
    return points;
  }
  if (section.radius) return arc(section.radius, r0, 0);
  return [{ u: 0, r: r0 }];
}

/** Viertelkreis in der Innenecke: vom Grund (Radius bottom) bis an die Planschulter bei u = face */
function arc(radius: number, bottom: number, face: number): { u: number; r: number }[] {
  const points: { u: number; r: number }[] = [];
  const steps = 6;
  for (let k = 0; k <= steps; k++) {
    const a = ((Math.PI / 2) * k) / steps;
    points.push({ u: face + radius - radius * Math.sin(a), r: bottom + radius - radius * Math.cos(a) });
  }
  return points;
}

/** So weit reicht der Schulterübergang in den Absatz hinein (mm) */
export function shoulderReach(section: SectionSpec): number {
  return Math.max(0, ...shoulderProfile(section).map((p) => p.u));
}

/** Allgemeintoleranz ISO 2768-m für Längen und Durchmesser (±) */
/**
 * Grenzen des Zwischenmaßes: Zu kurz ist ein Teil nach der 1. Spannung erst, wenn es auch als
 * fertiges Teil zu kurz wäre. Wenig Aufmaß ist nur ein Hinweis.
 */
export function rawLengthLimits(finishedLower: number): { lowerDeviation: number; upperDeviation: number } {
  return { lowerDeviation: Math.round((finishedLower - SETUP2_ALLOWANCE) * 1000) / 1000, upperDeviation: 2.5 };
}

export function generalTolerance(nominal: number): number {
  if (nominal <= 6) return 0.1;
  if (nominal <= 30) return 0.2;
  if (nominal <= 120) return 0.3;
  return 0.5;
}

const chamferTolerance = (size: number) => (size <= 3 ? 0.2 : 0.5);
const round = (v: number) => Math.round(v * 1000) / 1000;
const fmt = (v: number) => formatDecimal(v, 2);

/** Größter Absatz; ab hier werden die Durchmesser nach hinten wieder kleiner */
export function collarIndex(sections: readonly SectionSpec[]): number {
  let best = 0;
  sections.forEach((s, i) => {
    if (s.diameter >= sections[best]!.diameter) best = i;
  });
  return best;
}

/** Hat die Rückseite eigene Absätze (nicht nur Planfläche und Fase)? */
export function hasBackSteps(spec: PartSpec): boolean {
  return collarIndex(spec.sections) < spec.sections.length - 1;
}

export function buildPart(spec: PartSpec): PartDefinition {
  const { sections, groove, bore } = spec;
  const starts: number[] = [];
  let z = 0;
  for (const s of sections) {
    starts.push(round(z));
    z -= s.length;
  }
  const total = round(-z);
  const end = (i: number) => round(starts[i]! - sections[i]!.length);
  const collar = collarIndex(sections);
  const generalRa = spec.generalRa ?? 3.2;
  const last = sections.length - 1;
  /** Ø eines Absatzes bei z (Kegel ändern ihn linear) */
  const dAt = (i: number, pz: number): number => {
    const s = sections[i]!;
    if (s.toDiameter === undefined) return s.diameter;
    return s.diameter + ((s.toDiameter - s.diameter) * (starts[i]! - pz)) / s.length;
  };
  /** Schulter: vordere Absätze enden an einer, hintere beginnen an einer; dir zeigt zum freien Ende */
  const shoulder = (i: number): { z: number; dir: 1 | -1; diameter: number } | null =>
    i < collar ? { z: end(i), dir: 1, diameter: dAt(i, end(i)) } : i > collar ? { z: starts[i]!, dir: -1, diameter: dAt(i, starts[i]!) } : null;
  const profileOf = (i: number) => {
    const sh = shoulder(i)!;
    return shoulderProfile({ ...sections[i]!, diameter: sh.diameter }).map((p) => ({ z: round(sh.z + sh.dir * p.u), diameter: round(2 * p.r) }));
  };

  // ---------------------------------------------------------------- Kontur
  const outline: PartOutlinePoint[] = [];
  let sideOneCount = 0;
  const add = (pz: number, diameter: number) => {
    const p = outline.at(-1);
    if (!p || Math.abs(p.z - pz) > 1e-9 || Math.abs(p.diameter - diameter) > 1e-9) outline.push({ z: round(pz), diameter: round(diameter) });
  };
  sections.forEach((s, i) => {
    const cf = i === 0 ? (spec.chamferFront ?? 0) : 0;
    const cb = i === last ? (spec.chamferBack ?? 0) : 0;
    if (i > collar) {
      for (const p of profileOf(i).reverse()) add(p.z, p.diameter);
    } else {
      if (cf > 0) add(0, dAt(i, 0) - 2 * cf);
      add(starts[i]! - cf, dAt(i, starts[i]! - cf));
    }
    if (groove?.section === i) {
      const g0 = starts[i]! - groove.offset;
      const run = flankRun(groove, s.diameter);
      add(g0, s.diameter);
      add(round(g0 - run), groove.diameter);
      add(round(g0 - groove.width + run), groove.diameter);
      add(g0 - groove.width, s.diameter);
    }
    if (i < collar) {
      for (const p of profileOf(i)) add(p.z, p.diameter);
    } else {
      add(end(i) + cb, dAt(i, end(i) + cb));
      if (i === collar) sideOneCount = outline.length;
      if (cb > 0) add(end(i), dAt(i, end(i)) - 2 * cb);
    }
  });

  // ---------------------------------------------------------------- Bohrung
  const boreDepth = (k: number) => (bore!.through && k === bore!.steps.length - 1 ? total : bore!.steps[k]!.depth);
  const boreLine = (back: number): PartOutlinePoint[] => {
    if (!bore) return [];
    const c = bore.chamfer;
    const list: PartOutlinePoint[] = [];
    const push = (pz: number, d: number) => {
      const p = list.at(-1);
      if (!p || Math.abs(p.z - pz) > 1e-9 || Math.abs(p.diameter - d) > 1e-9) list.push({ z: round(pz), diameter: round(d) });
    };
    const d0 = bore.steps[0]!.diameter;
    if (c > 0) push(0, d0 + 2 * c);
    push(-c, d0);
    bore.steps.forEach((st, k) => {
      const lastStep = k === bore.steps.length - 1;
      const endD = st.toDiameter ?? st.diameter;
      if (!lastStep) {
        push(-st.depth, endD);
        push(-st.depth, bore.steps[k + 1]!.diameter);
      } else if (bore.through) {
        push(-back, endD);
      } else {
        push(-st.depth, endD);
        const tip = endD / 2 / Math.tan((((bore.tipAngle ?? 118) / 2) * Math.PI) / 180);
        push(-st.depth - tip, 0);
      }
    });
    return list;
  };
  // fertig: hinten mit Fase; nach Seite 1 geht die Durchgangsbohrung noch durch das Aufmaß
  const boreOutline = bore
    ? (() => {
        const line = boreLine(total);
        const c = bore.backChamfer ?? bore.chamfer;
        if (!bore.through || c <= 0) return line;
        const dl = bore.steps.at(-1)!.diameter;
        line.pop();
        line.push({ z: round(-total + c), diameter: dl }, { z: -total, diameter: round(dl + 2 * c) });
        return line;
      })()
    : undefined;

  // ---------------------------------------------------------------- Prüfmaße
  const length = (id: string, zFrom: number, zTo: number): PartDimension => {
    const nominal = round(zFrom - zTo);
    const t = generalTolerance(nominal);
    return { id, label: fmt(nominal), kind: 'length', nominal, lowerDeviation: -t, upperDeviation: t, zFrom, zTo, recommendedInstrument: 'Messschieber' };
  };
  /** Bereich, in dem der Absatz glatt zylindrisch ist (ohne Fasen und Schulterübergang) */
  const plainRange = (i: number): [number, number] => {
    let a = starts[i]! - (i === 0 ? (spec.chamferFront ?? 0) : 0);
    let b = end(i) + (i === last ? (spec.chamferBack ?? 0) : 0);
    if (i < collar) b = end(i) + shoulderReach(sections[i]!);
    if (i > collar) a = starts[i]! - shoulderReach(sections[i]!);
    return [round(a), round(b)];
  };
  /** Messstelle: Mitte des Absatzes, aber neben dem Einstich */
  const measureZ = (i: number): number => {
    const [a, b] = plainRange(i);
    if (groove?.section !== i) return round((a + b) / 2);
    const g0 = starts[i]! - groove.offset;
    const g1 = g0 - groove.width;
    return round(a - g0 >= g1 - b ? (a + g0) / 2 : (g1 + b) / 2);
  };
  const threadZone = (i: number): { free: number; inner: number } => {
    const s = sections[i]!;
    const [a, b] = plainRange(i);
    const runout = s.undercut ? 0 : 2 * (s.thread?.pitch ?? 0);
    // freies Ende: vorne an der Planfläche bzw. hinten; das Gewinde endet am Freistich
    return i <= collar ? { free: starts[i]!, inner: round(b + runout) } : { free: end(i), inner: round(a - runout) };
  };
  const diameterOf = (i: number): PartDimension[] => {
    const s = sections[i]!;
    if (s.thread) {
      const lim = threadLimits(s.diameter, s.thread.pitch);
      const zone = threadZone(i);
      return [{
        id: `d${i + 1}`, label: threadName(s.diameter, s.thread.pitch), kind: 'thread', nominal: lim.flank,
        lowerDeviation: round(lim.flankMin - lim.flank), upperDeviation: round(lim.flankMax - lim.flank),
        z: round((zone.free + zone.inner) / 2), zFrom: Math.max(zone.free, zone.inner), zTo: Math.min(zone.free, zone.inner),
        pitch: s.thread.pitch, recommendedInstrument: 'Gewindelehrring',
      }];
    }
    const dim = (id: string, d: number, at: number, edge?: number): PartDimension => {
      const t = generalTolerance(d);
      return {
        id,
        label: s.fit ? `Ø ${fmt(d)} ${s.fit}` : `Ø ${fmt(d)}`,
        kind: 'diameter',
        nominal: round(d),
        lowerDeviation: s.fit ? -fitTolerance(s.fit, d) : -t,
        upperDeviation: s.fit ? 0 : t,
        z: round(at),
        ...(edge !== undefined ? { edgeZ: round(edge) } : {}),
        recommendedInstrument: 'Messschieber',
      };
    };
    if (s.toDiameter === undefined) return [dim(`d${i + 1}`, s.diameter, measureZ(i))];
    // Kegel: beide Kanten-Ø; gemessen wird knapp daneben
    const [a, b] = plainRange(i);
    return [dim(`d${i + 1}`, dAt(i, a), a - 0.6, a), dim(`k${i + 1}`, dAt(i, b), b + 0.6, b)];
  };
  const chamfer = (id: string, size: number, cz: number, inner = false): PartDimension => ({
    id, label: `${fmt(size)} × 45°`, kind: 'chamfer', nominal: size,
    lowerDeviation: -chamferTolerance(size), upperDeviation: chamferTolerance(size), z: round(cz), ...(inner ? { inner: true } : {}), recommendedInstrument: 'Messschieber',
  });
  const grooveDims = (): PartDimension[] => {
    if (!groove) return [];
    const center = round(starts[groove.section]! - groove.offset - groove.width / 2);
    const g0 = round(center + groove.width / 2);
    const position = groove.section > collar ? length('groove-position', round(g0 - groove.width), -total) : length('groove-position', 0, g0);
    return [
      position,
      { id: 'groove-width', label: groove.flank ? `Nut ${fmt(groove.width)} oben` : `Einstich ${fmt(groove.width)}`, kind: 'groove', nominal: groove.width, lowerDeviation: -0.1, upperDeviation: 0.1, z: center, zFrom: round(center + groove.width / 2), zTo: round(center - groove.width / 2), ...(groove.flank ? { atTop: true } : {}), recommendedInstrument: 'Messschieber' },
      { id: 'groove-diameter', label: `Ø ${fmt(groove.diameter)}`, kind: 'diameter', nominal: groove.diameter, lowerDeviation: -0.1, upperDeviation: 0.1, z: center, recommendedInstrument: 'Messschieber' },
    ];
  };
  const boreDims = (): PartDimension[] => {
    if (!bore) return [];
    const list: PartDimension[] = [];
    bore.steps.forEach((st, k) => {
      const from = k === 0 ? -bore.chamfer : -bore.steps[k - 1]!.depth;
      const to = -boreDepth(k) + (bore.through && k === bore.steps.length - 1 ? (bore.backChamfer ?? bore.chamfer) : 0);
      const boreDim = (id: string, d: number, at: number, edge?: number): PartDimension => ({
        id, label: st.fit ? `Ø ${fmt(d)} ${st.fit}` : `Ø ${fmt(d)}`, kind: 'bore', nominal: round(d),
        lowerDeviation: st.fit ? 0 : -generalTolerance(d), upperDeviation: st.fit ? fitTolerance(st.fit, d) : generalTolerance(d),
        z: round(at), ...(edge !== undefined ? { edgeZ: round(edge) } : {}), recommendedInstrument: 'Messschieber',
      });
      if (k === 0 && bore.thread) {
        // Innengewinde: geprüft wird mit dem Lehrdorn, das Kernloch steckt darin
        const th = bore.thread;
        const lim = threadLimits(th.diameter, th.pitch, true);
        list.push({
          id: 'bg1', label: `${threadName(th.diameter, th.pitch)}, ${fmt(th.depth)} tief`, kind: 'thread', inner: true, nominal: lim.flank,
          lowerDeviation: round(lim.flankMin - lim.flank), upperDeviation: round(lim.flankMax - lim.flank),
          z: round(-th.depth / 2), zFrom: round(-bore.chamfer), zTo: round(-th.depth), pitch: th.pitch, nominalDiameter: th.diameter, recommendedInstrument: 'Gewindelehrdorn',
        });
      } else if (st.toDiameter !== undefined) {
        list.push(boreDim(`b${k + 1}`, st.diameter, from - 0.6, from));
        // Endet der Kegel am Ø der nächsten Bohrung, steht dieser Ø schon dort: nicht doppelt bemaßen
        const next = bore.steps[k + 1];
        if (!next || Math.abs(next.diameter - st.toDiameter) > 1e-9) list.push(boreDim(`bk${k + 1}`, st.toDiameter, to + 0.6, to));
      } else {
        list.push(boreDim(`b${k + 1}`, st.diameter, (from + to) / 2));
      }
      if (!(bore.through && k === bore.steps.length - 1)) {
        const depth = length(`bt${k + 1}`, 0, -st.depth);
        list.push({ ...depth, kind: 'depth', label: fmt(st.depth) });
      }
    });
    if (bore.chamfer > 0) list.push(chamfer('bore-chamfer-front', bore.chamfer, -bore.chamfer / 2, true));
    return list;
  };
  const frontDims = (): PartDimension[] => {
    const list: PartDimension[] = [];
    for (let i = 0; i <= collar; i++) list.push(...diameterOf(i));
    for (let i = 0; i < collar; i++) list.push(length(`l${i + 1}`, 0, end(i)));
    if (groove && groove.section <= collar) list.push(...grooveDims());
    if (spec.chamferFront) list.push(chamfer('chamfer-front', spec.chamferFront, -spec.chamferFront / 2));
    list.push(...boreDims());
    return list;
  };
  const backDims = (): PartDimension[] => {
    const list: PartDimension[] = [];
    for (let i = collar + 1; i <= last; i++) list.push(...diameterOf(i));
    for (let i = collar + 1; i <= last; i++) list.push(length(`l${i + 1}`, starts[i]!, -total));
    if (groove && groove.section > collar) list.push(...grooveDims());
    if (spec.chamferBack) list.push(chamfer('chamfer-back', spec.chamferBack, -total + spec.chamferBack / 2));
    const back = bore?.backChamfer ?? bore?.chamfer ?? 0;
    if (bore?.through && back > 0) list.push(chamfer('bore-chamfer-back', back, -total + back / 2, true));
    return list;
  };
  const dimensions: PartDimension[] = [...frontDims(), ...backDims(), length('length', 0, -total)];

  // ---------------------------------------------------------------- Formprüfpunkte, Hinweise, Gewindelinien
  const formPoints: FormPoint[] = [];
  const notes: PartNote[] = [];
  const threadLines: { zFrom: number; zTo: number; diameter: number; inner?: boolean }[] = [];
  if (bore?.thread) threadLines.push({ zFrom: 0, zTo: round(-bore.thread.depth), diameter: bore.thread.diameter, inner: true });
  if (groove?.flank) {
    const s = sections[groove.section]!;
    const g0 = starts[groove.section]! - groove.offset;
    const run = flankRun(groove, s.diameter);
    const mid = round((s.diameter + groove.diameter) / 2);
    const setup: 1 | 2 = groove.section <= collar ? 1 : 2;
    formPoints.push({ z: round(g0 - run / 2), diameter: mid, tolerance: 0.15, label: 'Nutflanke rechts', setup });
    formPoints.push({ z: round(g0 - groove.width + run / 2), diameter: mid, tolerance: 0.15, label: 'Nutflanke links', setup });
    notes.push({ id: 'nut-flanken', text: `Flanken ${fmt(groove.flank)}°`, z: round(g0 - groove.width / 2), diameter: groove.diameter });
  }
  sections.forEach((s, i) => {
    const sh = shoulder(i);
    const setup: 1 | 2 = i <= collar ? 1 : 2;
    if (sh && s.undercut) {
      const prof = shoulderProfile({ ...s, diameter: sh.diameter });
      const bottom = Math.min(...prof.map((p) => p.r));
      const flat = prof.filter((p) => Math.abs(p.r - bottom) < 1e-9).map((p) => p.u);
      const u = (Math.min(...flat) + Math.max(...flat)) / 2;
      const at = round(sh.z + sh.dir * u);
      formPoints.push({ z: at, diameter: round(2 * bottom), tolerance: s.undercut === 'DIN76' ? 0.15 : 0.08, label: s.undercut === 'DIN76' ? 'Freistich DIN 76' : `Freistich DIN 509-${s.undercut}`, setup });
      notes.push({ id: `freistich-${i + 1}`, text: undercutName(s.undercut, sh.diameter, s.thread?.pitch), z: at, diameter: round(2 * bottom) });
    } else if (sh && s.radius) {
      const u = s.radius - s.radius * Math.SQRT1_2;
      const r45 = sh.diameter / 2 + s.radius - s.radius * Math.SQRT1_2;
      const at = round(sh.z + sh.dir * u);
      formPoints.push({ z: at, diameter: round(2 * r45), tolerance: Math.min(0.2, 0.12 * s.radius), label: `Radius R${fmt(s.radius)}`, setup });
      notes.push({ id: `radius-${i + 1}`, text: `R${fmt(s.radius)}`, z: at, diameter: round(2 * r45) });
    }
    if (s.thread) {
      const zone = threadZone(i);
      threadLines.push({ zFrom: zone.free, zTo: zone.inner, diameter: threadLimits(s.diameter, s.thread.pitch).core });
    }
  });

  // ---------------------------------------------------------------- Einzelheiten
  const details: PartDetail[] = [];
  if (groove?.flank) {
    const s = sections[groove.section]!;
    const g0 = starts[groove.section]! - groove.offset;
    const run = flankRun(groove, s.diameter);
    const depth = (s.diameter - groove.diameter) / 2;
    const bottom = groove.width - 2 * run;
    details.push({
      id: 'nut', z: round(g0 - groove.width / 2), diameter: round(groove.diameter + depth), radius: round(Math.max(groove.width / 2, depth) + 1), always: true,
      marks: [
        // Breite am Grund als Hilfsmaß in Klammern: Sie folgt aus Breite oben, Tiefe und Winkel
        { kind: 'width', zFrom: round(g0 - run), zTo: round(g0 - run - bottom), dFrom: groove.diameter, dTo: groove.diameter, at: round(groove.diameter + Math.min(depth, 1.2)), text: `(${fmt(bottom)})` },
        { kind: 'angle', z: g0, diameter: s.diameter, toZ: round(g0 - run), toDiameter: groove.diameter, ref: 'radial', text: `${fmt(groove.flank)}°` },
        { kind: 'angle', z: round(g0 - groove.width), diameter: s.diameter, toZ: round(g0 - groove.width + run), toDiameter: groove.diameter, ref: 'radial', text: `${fmt(groove.flank)}°` },
      ],
    });
  }
  sections.forEach((s, i) => {
    const sh = shoulder(i);
    if (!sh || (!s.undercut && !s.radius)) return;
    const r0 = sh.diameter / 2;
    if (s.undercut) {
      const prof = shoulderProfile({ ...s, diameter: sh.diameter });
      const width = Math.max(...prof.map((p) => p.u));
      const bottom = Math.min(...prof.map((p) => p.r));
      const depth = r0 - bottom;
      const flat = prof.filter((p) => Math.abs(p.r - bottom) < 1e-9).map((p) => p.u);
      const radius = s.undercut === 'DIN76' ? din76(s.thread?.pitch ?? 1.5).r : din509(sh.diameter).r;
      const zAt = (u: number) => round(sh.z + sh.dir * u);
      // Hinweis auf die Mitte der Rundung am Grund (der Viertelkreis hat 7 Punkte, sein mittlerer ist der vierte von hinten)
      const arcPoint = prof[prof.length - (s.undercut === 'F' ? 5 : 4)] ?? prof.at(-1)!;
      details.push({
        id: `freistich-${i + 1}`, z: zAt(width / 2), diameter: round(2 * r0), radius: round(Math.max(width / 2 + 0.6, depth * 2.5, 1.2)),
        marks: [
          { kind: 'width', zFrom: zAt(0), zTo: zAt(width), dFrom: round(2 * r0), dTo: round(2 * r0), at: round(2 * r0 + 2 * Math.max(0.3, width * 0.18)), text: fmt(width) },
          { kind: 'depth', z: zAt((Math.min(...flat) + Math.max(...flat)) / 2), from: round(2 * r0), to: round(2 * bottom), text: fmt(round(depth)) },
          { kind: 'note', z: zAt(arcPoint.u), diameter: round(2 * arcPoint.r), text: `R${fmt(radius)}`, below: true, side: sh.dir > 0 ? -1 : 1 },
        ],
      });
    } else if (s.radius) {
      const u = s.radius - s.radius * Math.SQRT1_2;
      details.push({
        id: `radius-${i + 1}`, z: round(sh.z + sh.dir * (s.radius / 2)), diameter: round(2 * (r0 + s.radius / 2)), radius: round(s.radius + 0.8),
        marks: [{ kind: 'note', z: round(sh.z + sh.dir * u), diameter: round(2 * (r0 + s.radius - s.radius * Math.SQRT1_2)), text: `R${fmt(s.radius)}` }],
      });
    }
  });
  bore?.steps.forEach((st, k) => {
    if (st.toDiameter === undefined) return;
    const from = k === 0 ? -bore.chamfer : -bore.steps[k - 1]!.depth;
    const to = -st.depth;
    const len = from - to;
    const half = (Math.atan(Math.abs(st.diameter - st.toDiameter) / 2 / len) * 180) / Math.PI;
    details.push({
      id: `kegel-${k + 1}`, z: round((from + to) / 2), diameter: round((st.diameter + st.toDiameter) / 2), radius: round(Math.max(len / 2, Math.abs(st.diameter - st.toDiameter) / 2) + 1.2),
      inner: true, always: true,
      marks: [
        { kind: 'angle', z: round(from), diameter: st.diameter, toZ: round(to), toDiameter: st.toDiameter, ref: 'axial', text: `α/2 = ${formatDecimal(Math.round(half * 10) / 10, 1)}°` },
        { kind: 'width', zFrom: round(from), zTo: round(to), dFrom: st.diameter, dTo: st.toDiameter, at: round(Math.min(st.diameter, st.toDiameter) - Math.min(2, Math.min(st.diameter, st.toDiameter) * 0.3)), text: `(${fmt(round(len))})` },
      ],
    });
  });

  // ---------------------------------------------------------------- Oberflächen
  const shell = (i: number): PartSurface => {
    const [a, b] = plainRange(i);
    return { id: `ra${i + 1}`, label: `Ø ${fmt(sections[i]!.diameter)}`, kind: 'mantel', ra: sections[i]!.ra ?? generalRa, zFrom: i === 0 ? starts[i]! : a, zTo: i === last ? end(i) : b, special: sections[i]!.ra !== undefined };
  };
  const front: PartSurface = { id: 'ra-front', label: 'Planfläche vorne', kind: 'stirn-vorne', ra: generalRa };
  const back: PartSurface = { id: 'ra-back', label: 'Planfläche hinten', kind: 'stirn-hinten', ra: generalRa };
  const shells = sections.map((_, i) => shell(i));
  // Ein Einstich unterbricht die Mantelfläche: bewertet wird die Seite der Messstelle
  if (groove) {
    const s = shells[groove.section]!;
    const g0 = starts[groove.section]! - groove.offset;
    if (measureZ(groove.section) > g0) s.zTo = round(g0);
    else s.zFrom = round(g0 - groove.width);
  }
  // Gewinde und Kegel haben keine Oberflächenangabe
  const rated = (i: number) => !sections[i]!.thread && sections[i]!.toDiameter === undefined;
  const shellsRated = shells.filter((_, i) => rated(i));

  const features = new Set<PartFeature>();
  if (bore) {
    features.add('bohrung');
    if (bore.steps.length > 1 || bore.steps[0]!.diameter > 12 || bore.steps.some((st) => st.fit)) features.add('innendrehen');
    if (bore.steps.some((st) => st.toDiameter !== undefined)) features.add('innenkontur');
    if (bore.thread) features.add(bore.thread.diameter <= 12 ? 'gewindebohren' : 'gewinde-innen');
  }
  if (sections.some((s) => s.toDiameter !== undefined || s.radius)) features.add('kontur');
  if (groove?.flank) features.add('konturnut');
  if (sections.some((s) => s.thread)) features.add('gewinde');
  if (sections.some((s) => s.undercut)) features.add('freistich');
  // Die übliche Stange passt nicht durch den Spindeldurchlass: Es wird ein Stück abgesägt
  const stock = DIAMETERS.find((d) => d >= Math.max(...sections.map((s) => s.diameter)) + 2) ?? DIAMETERS.at(-1)!;
  if (stock > BAUER_DL180.spindleBore) features.add('dick');

  const part: PartDefinition = {
    id: spec.id,
    name: spec.name,
    drawingNumber: spec.drawingNumber,
    material: spec.material,
    generalTolerance: 'ISO 2768-m',
    difficulty: spec.difficulty,
    outline,
    dimensions,
    surfaces: [front, ...shellsRated, back],
    generalRa,
    // so schmal muss das Stechwerkzeug sein: bei schrägen Flanken zählt der Grund
    grooveWidth: groove ? round(groove.width - 2 * flankRun(groove, sections[groove.section]!.diameter)) : null,
    tutorialHint: spec.hint ?? '',
    ...(boreOutline ? { bore: boreOutline } : {}),
    ...(features.size > 0 ? { features: [...features] } : {}),
    ...(notes.length > 0 ? { notes } : {}),
    ...(details.length > 0 ? { details } : {}),
    ...(formPoints.length > 0 ? { formPoints } : {}),
    ...(threadLines.length > 0 ? { threadLines } : {}),
  };
  // ---------------------------------------------------------------- zweite Aufspannung
  const L = total;
  const raw = round(L + SETUP2_ALLOWANCE);
  // Seite 1 reicht bis zum Ende des größten Absatzes, eine hintere Fase fehlt noch
  const turned = outline.slice(0, sideOneCount);
  if (turned.at(-1)!.z > end(collar) + 1e-9) turned.push({ z: end(collar), diameter: sections[collar]!.diameter });
  const stockOutline: PartOutlinePoint[] = [
    { z: SETUP2_ALLOWANCE, diameter: sections[collar]!.diameter },
    ...[...turned].reverse().map((p) => ({ z: round(-L - p.z), diameter: p.diameter })),
  ];
  // Bohrung nach Seite 1: Durchgangsbohrungen gehen bis durch das Aufmaß, die hintere Fase fehlt noch
  const sideOneBore = bore ? boreLine(raw) : null;
  const setup2Bore = sideOneBore ? [...sideOneBore].reverse().map((p) => ({ z: round(-L - p.z), diameter: p.diameter })) : null;
  return {
    ...part,
    setup2StockOutline: stockOutline,
    ...(setup2Bore ? { setup2Bore } : {}),
    setup1Dimensions: [
      ...frontDims(),
      { id: 'length', label: `${fmt(raw)} (Zwischenmaß)`, kind: 'length', nominal: raw, ...rawLengthLimits(-generalTolerance(L)), zFrom: 0, zTo: -raw, finishedNominal: L, recommendedInstrument: 'Messschieber' },
    ],
    setup1Surfaces: [front, ...shells.slice(0, collar + 1).filter((_, i) => rated(i))],
  };
}
