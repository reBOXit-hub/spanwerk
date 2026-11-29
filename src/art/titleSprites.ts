import { PALETTE as P } from './palette';
import { Raster } from './raster';
import type { PixelSprite } from './sprites';

/** Grafiken fürs Hauptmenü und die Startsequenz: Schriftzug, große Drehmaschine, Ziegelwand, Wolken. */

// ------------------------------------------------------------------ Schriftzug

const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  S: ['.###.', '#...#', '#....', '.###.', '....#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
};

const BLOCK = 6;
const GAP = 7;
const PAD = 4;
export const LOGO = { key: 'title-logo', word: 'SPANWERK', width: 8 * 5 * BLOCK + 7 * GAP + 2 * PAD, height: 7 * BLOCK + 2 * PAD } as const;
export const LOGO_SHINE = 'title-logo-shine';

function mix(a: string, b: string, t: number): string {
  const n = (hex: string, i: number) => Number.parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(n(a, i) + (n(b, i) - n(a, i)) * t).toString(16).padStart(2, '0')).join('')}`;
}

/** Maske des Schriftzugs: welche Pixel gehören zu einem Buchstaben? Ecken sind abgerundet. */
function logoMask(): boolean[][] {
  const mask = Array.from({ length: LOGO.height }, () => Array.from({ length: LOGO.width }, () => false));
  [...LOGO.word].forEach((letter, i) => {
    const rows = GLYPHS[letter]!;
    const x0 = PAD + i * (5 * BLOCK + GAP);
    const at = (gx: number, gy: number) => rows[gy]?.[gx] === '#';
    rows.forEach((row, gy) => {
      for (let gx = 0; gx < row.length; gx++) {
        if (!at(gx, gy)) continue;
        for (let y = 0; y < BLOCK; y++) {
          for (let x = 0; x < BLOCK; x++) {
            const corner = (dx: number, dy: number, px: boolean, py: boolean) => px && py && !at(gx + dx, gy) && !at(gx, gy + dy) && !at(gx + dx, gy + dy);
            const nearL = x < 2;
            const nearR = x >= BLOCK - 2;
            const nearT = y < 2;
            const nearB = y >= BLOCK - 2;
            const cut =
              (x + y < 2 && corner(-1, -1, nearL, nearT)) ||
              (BLOCK - 1 - x + y < 2 && corner(1, -1, nearR, nearT)) ||
              (x + (BLOCK - 1 - y) < 2 && corner(-1, 1, nearL, nearB)) ||
              (BLOCK - 1 - x + (BLOCK - 1 - y) < 2 && corner(1, 1, nearR, nearB));
            if (!cut) mask[PAD + gy * BLOCK + y]![x0 + gx * BLOCK + x] = true;
          }
        }
      }
    });
  });
  return mask;
}

function logo(): { full: PixelSprite; shine: PixelSprite } {
  const mask = logoMask();
  const r = new Raster(LOGO.width, LOGO.height);
  const s = new Raster(LOGO.width, LOGO.height);
  const on = (x: number, y: number) => mask[y]?.[x] ?? false;
  for (let y = 0; y < LOGO.height; y++) {
    for (let x = 0; x < LOGO.width; x++) {
      if (on(x, y)) {
        // Messing, frisch überdreht: Verlauf mit feinen Drehriefen
        const t = (y - PAD) / (7 * BLOCK - 1);
        let color = t < 0.45 ? mix('#fff0b4', '#f2c230', t / 0.45) : mix('#f2c230', '#a86a1c', (t - 0.45) / 0.55);
        if (y % 3 === 0) color = mix(color, '#7a4e14', 0.16);
        if (!on(x, y - 1) || !on(x - 1, y)) color = '#fff9df';
        if (!on(x, y + 1) || !on(x + 1, y)) color = '#8a5414';
        r.px(x, y, color);
        s.px(x, y, '#ffffff');
        continue;
      }
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2 && !near; dx++) if (Math.abs(dx) + Math.abs(dy) < 4 && on(x + dx, y + dy)) near = true;
      if (near) r.px(x, y, '#1d120a');
      else if (on(x - 2, y - 2) || on(x - 3, y - 3)) r.px(x, y, '#00000070');
    }
  }
  return { full: r.toSprite(LOGO.key), shine: s.toSprite(LOGO_SHINE) };
}

// ------------------------------------------------------------------ Große Drehmaschine

export const BIG_LATHE = { key: 'title-lathe', width: 150, height: 94, window: { x: 38, y: 24, width: 68, height: 38 }, screen: { x: 117, y: 30, width: 22, height: 15 }, lamp: { x: 112, y: 0 } } as const;

function bigLathe(): Raster {
  const L = BIG_LATHE;
  const r = new Raster(L.width, L.height);
  const o = '#1a1512';
  const g = P.machineGreen;
  const gl = P.greenLight;
  const gd = P.greenDark;
  const grey = P.machineGrey;
  // Schatten und Füße
  r.rect(4, 91, 142, 3, '#00000060');
  for (const x of [10, 60, 128]) r.rect(x, 88, 12, 5, o).rect(x + 1, 88, 10, 4, '#39424a');
  // Späneschublade und Sockel
  r.box(6, 72, 138, 17, { edge: o, fill: '#4a545d', light: '#66727c', dark: '#333b42' });
  r.box(40, 75, 62, 11, { edge: o, fill: '#3a434b', light: '#56626c', dark: '#2a3138' });
  r.rect(64, 79, 14, 2, '#8d99a3').rect(64, 81, 14, 1, o);
  for (let x = 8; x < 38; x += 4) r.rect(x, 76, 2, 8, '#39424a');
  for (let x = 106; x < 142; x += 4) r.rect(x, 76, 2, 8, '#39424a');
  // Gehäuse
  r.box(4, 12, 142, 61, { edge: o, fill: g, light: gl, dark: gd });
  r.rect(5, 13, 140, 2, gl).rect(5, 66, 140, 6, gd).rect(5, 69, 140, 3, '#335240');
  // Spindelkasten links
  r.box(6, 18, 30, 46, { edge: gd, fill: '#587f62', light: gl, dark: gd });
  for (let y = 24; y < 40; y += 3) r.rect(11, y, 20, 1, gd);
  r.box(10, 44, 22, 14, { edge: o, fill: '#d8c9a0', light: '#f0e6c8', dark: '#a8986c' });
  // Typenschild „BAUER“
  const letters: Readonly<Record<string, readonly string[]>> = { B: ['##.', '#.#', '##.', '#.#', '##.'], A: ['.#.', '#.#', '###', '#.#', '#.#'], U: ['#.#', '#.#', '#.#', '#.#', '###'], E: ['##', '#.', '##', '#.', '##'], R: ['##.', '#.#', '##.', '#.#', '#.#'] };
  let lx = 12;
  for (const ch of 'BAUER') {
    const rows = letters[ch]!;
    r.stamp(lx, 46, rows, { '#': '#5a2d22' });
    lx += rows[0]!.length + 1;
  }
  r.rect(13, 53, 16, 1, '#8c7c50').rect(13, 55, 11, 1, '#8c7c50');
  // Türrahmen und Fenster
  const w = L.window;
  r.box(w.x - 5, w.y - 6, w.width + 10, w.height + 13, { edge: o, fill: '#6f9f7c', light: '#9ac6a5', dark: gd });
  r.rect(w.x - 1, w.y - 1, w.width + 2, w.height + 2, o).rect(w.x, w.y, w.width, w.height, '#1d262b');
  r.rect(w.x - 4, w.y + 12, 2, 16, '#d8e4ef').rect(w.x - 2, w.y + 12, 1, 16, o);
  // Schienen der Schiebetür
  r.rect(w.x - 5, w.y + w.height + 9, w.width + 10, 1, o);
  // Bedienpult rechts
  r.box(112, 18, 32, 46, { edge: o, fill: grey, light: '#8794a0', dark: '#3d454c' });
  r.box(L.screen.x - 1, L.screen.y - 1, L.screen.width + 2, L.screen.height + 2, { edge: o, fill: '#0f1a18' });
  r.rect(115, 21, 26, 6, '#465059').rect(116, 23, 10, 1, P.warnYellow).rect(116, 25, 6, 1, '#9fb3c8');
  for (let i = 0; i < 5; i++) r.rect(116 + i * 5, 48, 4, 3, i === 1 ? '#8fd3c8' : '#d8d2c4').rect(116 + i * 5, 51, 4, 1, o);
  r.ellipse(120, 58, 3, 3, o).ellipse(120, 58, 2, 2, '#bdb7ae').px(120, 56, '#e0503c');
  r.rect(126, 56, 5, 4, o).rect(127, 56, 3, 3, P.ok).rect(132, 56, 5, 4, o).rect(133, 56, 3, 3, '#d63a26');
  r.ellipse(140, 58, 2, 2, P.warnYellow).ellipse(140, 58, 1, 1, '#d63a26');
  // Warnstreifen
  for (let x = 38; x < 108; x += 6) r.rect(x, 14, 3, 2, P.warnYellow).rect(x + 3, 14, 3, 2, o);
  // Signalsäule
  r.rect(113, 8, 3, 5, grey);
  r.box(111, 0, 7, 9, { edge: o, fill: '#2c3238' });
  // Schrauben und Ölfleck
  for (const [x, y] of [[7, 15], [142, 15], [7, 62], [142, 62]] as const) r.px(x, y, '#c8d2da').px(x, y + 1, o);
  r.rect(52, 70, 3, 1, '#2a3f31').rect(84, 71, 5, 1, '#2a3f31');
  return r;
}

// ------------------------------------------------------------------ Wand, Wolken, Garage

function bricks(): Raster {
  const r = new Raster(32, 16);
  r.rect(0, 0, 32, 16, '#4b2c22');
  const colors = ['#7d4a38', '#74432f', '#83503d', '#6d3f2f', '#794837'];
  for (let row = 0; row < 4; row++) {
    const shift = row % 2 === 0 ? 0 : 4;
    for (let i = -1; i < 4; i++) {
      const x = i * 8 + shift;
      const color = colors[(row * 3 + i + 5) % colors.length]!;
      r.rect(x, row * 4, 7, 3, color).rect(x, row * 4, 7, 1, mix(color, '#b97a5b', 0.35)).rect(x + 5, row * 4 + 2, 2, 1, '#5a3526');
    }
  }
  return r;
}

function cloud(w: number, seed: number): Raster {
  const r = new Raster(w, 14);
  const bumps = 4 + (seed % 3);
  for (let i = 0; i < bumps; i++) {
    const cx = Math.round(6 + ((w - 12) * i) / (bumps - 1));
    const ry = 2 + ((i * 7 + seed) % 4);
    r.ellipse(cx, 10 - ry, 6 + ((i + seed) % 3), ry, '#ffffff');
  }
  r.rect(3, 9, w - 6, 3, '#ffffff').rect(5, 12, w - 10, 1, '#ffffffa0');
  return r;
}

/** Garage von außen, 150 × 92; das Tor ist 64 × 46 bei (43, 40) */
export const GARAGE_FRONT = { key: 'intro-garage', width: 150, height: 92, gate: { x: 43, y: 40, width: 64, height: 46 } } as const;

function garageFront(): Raster {
  const G = GARAGE_FRONT;
  const r = new Raster(G.width, G.height);
  const o = '#1a1512';
  // Dach
  for (let y = 0; y < 22; y++) {
    const inset = Math.round((21 - y) * 0.9);
    r.rect(inset, y + 4, G.width - 2 * inset, 1, y % 4 === 3 ? '#5a2d22' : y % 4 === 0 ? '#9a5240' : '#8a4636');
  }
  for (let y = 0; y < 22; y++) {
    const inset = Math.round((21 - y) * 0.9);
    for (let x = inset + ((y >> 2) % 2) * 4; x < G.width - inset; x += 8) r.px(x, y + 4, '#5a2d22');
  }
  r.rect(0, 25, G.width, 2, o).rect(1, 25, G.width - 2, 1, '#c8beb0');
  // Wand
  r.rect(6, 27, G.width - 12, 62, '#c9b48f').rect(6, 27, 1, 62, '#8c7a58').rect(G.width - 7, 27, 1, 62, '#8c7a58');
  for (let i = 0; i < 60; i++) r.px(8 + ((i * 37) % (G.width - 16)), 30 + ((i * 23) % 56), i % 2 === 0 ? '#bda680' : '#d6c39f');
  r.rect(6, 82, G.width - 12, 7, '#8f8577').rect(6, 82, G.width - 12, 1, '#a89e8f');
  // Schild
  r.box(40, 28, 70, 10, { edge: o, fill: '#4a2f1d', light: '#8a5a34', dark: '#2e1c10' });
  const text = [
    '.##.###..#..#..#.#.#.####.###..#.#',
    '#...#.#.#.#.##.#.#.#.#....#.#..##.',
    '.#..###.###.#.##.#.#.###..###..#..',
    '..#.#...#.#.#..#.#.#.#....#.#..##.',
    '##..#...#.#.#..#..#..####.#..#.#.#',
  ];
  r.stamp(58, 30, text, { '#': P.warnYellow });
  // Torrahmen (das Tor selbst malt die Szene)
  const t = G.gate;
  r.rect(t.x - 3, t.y - 3, t.width + 6, t.height + 3, '#5d4636').rect(t.x - 2, t.y - 2, t.width + 4, t.height + 2, o);
  // Fenster und Lampe
  r.box(14, 44, 20, 18, { edge: o, fill: '#2d3c46', light: '#4f6675' }).rect(23, 44, 2, 18, '#e6dcc8').rect(14, 52, 20, 2, '#e6dcc8').rect(12, 62, 24, 2, '#8c7a58');
  r.box(116, 46, 16, 40, { edge: o, fill: '#6a4429', light: '#8a5a34', dark: '#3a2416' }).rect(128, 66, 2, 2, P.brass);
  r.rect(122, 38, 6, 3, '#39424a').rect(123, 41, 4, 2, '#ffe9a8');
  return r;
}

const BIG = logo();

export const TITLE_SPRITES: readonly PixelSprite[] = [
  BIG.full,
  BIG.shine,
  bigLathe().toSprite(BIG_LATHE.key),
  bricks().toSprite('title-bricks'),
  cloud(44, 1).toSprite('title-cloud-0'),
  cloud(60, 2).toSprite('title-cloud-1'),
  cloud(34, 5).toSprite('title-cloud-2'),
  garageFront().toSprite(GARAGE_FRONT.key),
];
