import type { NoiseKind } from './soundTypes';

type Samples = Float32Array<ArrayBuffer>;

/** Rauschen als Abtastwerte zwischen −1 und 1. Wiederholt sich ohne Knacken am Übergang. */
export function makeNoise(kind: NoiseKind, length: number, rate: number, random: () => number): Samples {
  const out: Samples = new Float32Array(length);
  const white = () => random() * 2 - 1;
  switch (kind) {
    case 'weiss':
      for (let i = 0; i < length; i++) out[i] = white();
      return out;
    case 'rosa': {
      // Filter nach Paul Kellet
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < length; i++) {
        const w = white();
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        out[i] = b0 + b1 + b2 + w * 0.1848;
      }
      return finish(out, rate);
    }
    case 'braun': {
      let last = 0;
      for (let i = 0; i < length; i++) {
        last = (last + 0.02 * white()) / 1.02;
        out[i] = last;
      }
      return finish(out, rate);
    }
    case 'knister':
      // kurze, schnell abklingende Knackser in zufälligen Abständen
      scatter(length, rate / 45, random, (i) => {
        const size = 0.25 + 0.75 * random() ** 2;
        const decay = rate * (0.0006 + 0.0025 * random());
        for (let k = 0; k < decay * 6 && i + k < length; k++) out[i + k]! += size * white() * Math.exp(-k / decay);
      });
      return finish(out, rate);
    case 'blasen':
      // kurze Töne, die nach oben gleiten
      scatter(length, rate / 16, random, (i) => {
        const f = 220 + 700 * random();
        const n = Math.round(rate * (0.02 + 0.05 * random()));
        const size = 0.3 + 0.7 * random();
        let phase = 0;
        for (let k = 0; k < n && i + k < length; k++) {
          phase += (2 * Math.PI * f * (1 + (0.8 * k) / n)) / rate;
          out[i + k]! += size * Math.sin(phase) * Math.sin((Math.PI * k) / n);
        }
      });
      return finish(out, rate);
  }
}

/** Ereignisse in zufälligen Abständen, im Mittel alle `mean` Abtastwerte */
function scatter(length: number, mean: number, random: () => number, place: (index: number) => void): void {
  for (let i = 0; i < length; i += Math.max(8, Math.round(-Math.log(1 - random() * 0.999) * mean))) place(i);
}

/** Mittelwert entfernen, Übergang überblenden, auf ±0,9 bringen */
function finish(out: Samples, rate: number): Samples {
  let mean = 0;
  for (const v of out) mean += v;
  mean /= out.length || 1;
  const fade = Math.max(1, Math.min(Math.round(rate * 0.02), Math.floor(out.length / 4)));
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) {
    out[i] = (out[i]! - mean) * Math.min(1, i / fade, (out.length - 1 - i) / fade);
    peak = Math.max(peak, Math.abs(out[i]!));
  }
  for (let i = 0; i < out.length; i++) out[i]! *= 0.9 / peak;
  return out;
}
