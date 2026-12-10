import { formatDecimal } from '../core/decimal';
import type { Issue, Program } from './program';

/**
 * Passt das Rohteil im Programmkopf zum Material, das wirklich gespannt wird? Die Steuerung kennt nur den
 * Kopf: Simulation und Vorschau rechnen mit dem Zylinder XA von ZA bis ZI, auch in der 2. Spannung. Darum
 * weist sie freundlich darauf hin, wenn Kopf und Wirklichkeit auseinanderliegen (Hinweis, kein Fehler).
 */
export interface BlankFacts {
  /** Ø des Materials, das für dieses Teil an der Maschine liegt (null = keins oder freies Programm) */
  supplyDiameter: number | null;
  /** Halbteil, das für die nächste Spannung bereitliegt: Länge und größter Ø */
  half: { length: number; diameter: number } | null;
}

const fmt = (v: number) => formatDecimal(Math.round(v * 100) / 100, 2);

/** Rohteil-Ø, das ein Kopf hat, in dem nur ein Teil der Werte stimmt, darf noch ein paar Hundertstel abweichen */
const DIAMETER_SLACK = 0.05;
/** So weit darf die Rohteillänge in der 2. Spannung vom Halbteil abweichen (mm) */
const LENGTH_SLACK = 0.3;

export function isSecondSetup(program: Program, facts: BlankFacts): boolean {
  return facts.half !== null && !program.steps.some((s) => s.kind === 'stechen' && s.operation === 'abstechen');
}

export function blankHints(program: Program, facts: BlankFacts): Issue[] {
  const h = program.header;
  const issues: Issue[] = [];
  const hint = (field: string, message: string) => issues.push({ severity: 'hinweis', step: null, field, message });
  if (facts.half && isSecondSetup(program, facts)) {
    const { length, diameter } = facts.half;
    if (Math.abs(h.XA - diameter) > DIAMETER_SLACK) {
      hint('XA', `2. Spannung: Das Halbteil ist Ø ${fmt(diameter)} dick, im Kopf steht XA ${fmt(h.XA)}. Die Simulation rechnet nur mit dem Rohteil aus dem Kopf.`);
    }
    const raw = h.ZA - h.ZI;
    if (Math.abs(raw - length) > LENGTH_SLACK) {
      hint('ZI', `2. Spannung: Das Halbteil ist ${fmt(length)} mm lang, das Rohteil im Kopf ${fmt(raw)} mm (ZA bis ZI). Mit ZA ${fmt(h.ZA)} gehört ZI auf ${fmt(h.ZA - length)}.`);
    }
    return issues;
  }
  if (facts.supplyDiameter !== null && Math.abs(h.XA - facts.supplyDiameter) > 0.01) {
    hint('XA', `An der Maschine liegt Material Ø ${fmt(facts.supplyDiameter)}, im Kopf steht XA ${fmt(h.XA)}. Trag den Ø des Materials ein, sonst stimmen Schnitte und Abstände nicht.`);
  }
  return issues;
}
