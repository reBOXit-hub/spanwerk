import type { SoundInput, SoundInputs } from './soundInputs';

/**
 * Kennlinie: macht aus einem Messwert der Maschine einen Klangwert (Lautstärke, Tonhöhe, Filter …).
 * Zwischen den Punkten wird gerade verbunden, außerhalb gilt der nächste Punkt.
 * So lassen sich neue dynamische Geräusche als Daten beschreiben.
 */
export interface CurveSpec {
  by: SoundInput;
  points: readonly (readonly [number, number])[];
  /** wird mit dieser Kennlinie malgenommen */
  times?: Curve;
  /** kommt dazu */
  plus?: Curve;
}

export type Curve = number | CurveSpec;

export function interpolate(points: readonly (readonly [number, number])[], x: number): number {
  const first = points[0];
  if (!first) return 0;
  if (x <= first[0]) return first[1];
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    if (x > x1) continue;
    const [x0, y0] = points[i - 1]!;
    return x1 > x0 ? y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) : y1;
  }
  return points[points.length - 1]![1];
}

export function evaluate(curve: Curve, inputs: SoundInputs): number {
  if (typeof curve === 'number') return curve;
  let value = interpolate(curve.points, inputs[curve.by]);
  if (curve.times !== undefined) value *= evaluate(curve.times, inputs);
  if (curve.plus !== undefined) value += evaluate(curve.plus, inputs);
  return value;
}

/** gerade Linie durch null: Wert = Eingang × Faktor */
export function linear(by: SoundInput, factor: number, max = 100000): CurveSpec {
  return { by, points: [[0, 0], [max, max * factor]] };
}
