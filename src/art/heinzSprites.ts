import type { HeinzMood } from '../core/tutorialState';
import { FACINGS, WALK_FRAMES, type Facing } from './characterSprites';
import { PALETTE as P } from './palette';
import { Raster } from './raster';
import type { PixelSprite } from './sprites';

/** Meister Heinz: Schiebermütze, Brille, weißer Schnauzbart, graublauer Kittel. Figur 16 × 32 und Porträt 40 × 40. */

export function heinzKey(facing: Facing, frame: number): string {
  return `heinz-${facing}-${frame}`;
}

/** o Umriss, c/C Mütze, h/H Haar und Schnauzer, s/S Haut, g Brille, e Auge, t Hemd, k Krawatte, b/B Kittel, p/P Hose, q/Q Schuhe, l Kugelschreiber */
const COLORS: Readonly<Record<string, string>> = {
  o: '#1d1613', c: '#6f7a5c', C: '#525b43', h: '#f2efe6', H: '#c9c3b4', s: '#e9b48e', S: '#c48a66',
  g: '#3a3f46', e: '#2a1d14', t: '#f4efe6', k: '#8c3f3a', b: '#5f7488', B: '#465769', p: '#5b4a3a', P: '#44372b', q: '#2c221b', Q: '#1b1512', l: P.warnYellow, w: '#ffffff',
};

const FRONT = [
  '....oooooooo....',
  '...occcccccco...',
  '..occccccccCco..',
  '..oCccccccCCCo..',
  '.oCCCCCCCCCCCCo.',
  '..oooooooooooo..',
  '..ohssssssssho..',
  '..ohgggssgggho..',
  '..ohgegggeggho..',
  '..osgggSSgggso..',
  '...oshhSShhso...',
  '...ohhhhhhhho...',
  '....ohsSSsho....',
  '...obbtkktbbo...',
  '..obbbtkktbbbo..',
  '.obbBbbtkbbBbbo.',
  '.obbobbbkbbobbo.',
  '.obbobbbbblobbo.',
  '.obBobbbbbBoBbo.',
  '.obBobBbbBboBbo.',
  '.ossobbbbbbosso.',
  '..oo.obBBbo.oo..',
];

const BACK = [
  '....oooooooo....',
  '...occcccccco...',
  '..occcccccccco..',
  '..occcccccccco..',
  '..oCCCCCCCCCCo..',
  '..oooooooooooo..',
  '..ohhhhhhhhhho..',
  '..ohhhhhhhhhho..',
  '..oshhhhhhhhso..',
  '..osHhhhhhhHso..',
  '...oHHhhhhHHo...',
  '...osHHHHHHso...',
  '....oSSSSSSo....',
  '...obbbbbbbbo...',
  '..obbbbBBbbbbo..',
  '.obbBbbBBbbBbbo.',
  '.obbobbBBbbobbo.',
  '.obbobbBBbbobbo.',
  '.obBobBbbBboBbo.',
  '.obBobbbbbboBbo.',
  '.ossobbbbbbosso.',
  '..oo.obBBbo.oo..',
];

/** Blick nach rechts */
const SIDE = [
  '....ooooooo.....',
  '...occccccoo....',
  '..occccccccco...',
  '..ocCcccccCCoo..',
  '..oCCCCCCCCCCCo.',
  '..ooooooooooo...',
  '..ohhhssssso....',
  '..ohhsgggggo....',
  '..ohhssgegso....',
  '..ohhsssggsSo...',
  '...ohsshhhhho...',
  '...ohsshhhho....',
  '....osSSSso.....',
  '....obbbbto.....',
  '...obbbbbto.....',
  '...obbBBbbo.....',
  '...obbBBbbo.....',
  '...obbBBbbo.....',
  '...obBBBbbo.....',
  '...obbssBbo.....',
  '...obbssbbo.....',
  '....obBbbo......',
];

function heinz(facing: Facing, frame: number): Raster {
  if (facing === 'left') return heinz('right', frame).flipped();
  const r = new Raster(16, 32);
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const y = step === 0 ? 3 : 2;
  const c = COLORS;
  r.rect(4, 30, 8, 1, P.shadow).rect(3, 31, 10, 1, P.shadow);
  if (facing === 'right') {
    const leg = (x: number, lift: number, pants: string, boot: string) => {
      r.rect(x - 1, 24, 5, 6 - lift, c.o!).rect(x, 24, 3, 4 - lift, pants);
      r.rect(x - 1, 28 - lift, 6, 3, c.o!).rect(x, 28 - lift, 4, 2, boot);
    };
    if (step === 0) {
      leg(6, 0, c.P!, c.Q!);
      leg(6, 0, c.p!, c.q!);
    } else {
      leg(6 - step * 2, step > 0 ? 1 : 0, c.P!, c.Q!);
      leg(6 + step * 2, step < 0 ? 1 : 0, c.p!, c.q!);
    }
    r.stamp(0, y, SIDE, c);
    return r;
  }
  const leg = (x: number, lift: number) => {
    r.rect(x - 1, 24, 5, 7 - lift, c.o!).rect(x, 24, 3, 4 - lift, c.p!).rect(x, 24, 1, 4 - lift, c.P!);
    r.rect(x, 28 - lift, 3, 2, c.q!).rect(x, 29 - lift, 3, 1, c.Q!);
  };
  leg(5, step > 0 ? 2 : 0);
  leg(9, step < 0 ? 2 : 0);
  r.stamp(0, y, facing === 'down' ? FRONT : BACK, c);
  return r;
}

// ------------------------------------------------------------------ Porträt

export const HEINZ_MOODS: readonly HeinzMood[] = ['normal', 'freut', 'ernst', 'zeigt'];
/** Mund zu, Mund auf, Augen zu */
export type HeinzFace = 'zu' | 'auf' | 'blinzelt';
export const HEINZ_FACES: readonly HeinzFace[] = ['zu', 'auf', 'blinzelt'];
export const PORTRAIT_SIZE = 40;

export function portraitKey(mood: HeinzMood, face: HeinzFace): string {
  return `heinz-portrait-${mood}-${face}`;
}

function portrait(mood: HeinzMood, face: HeinzFace): Raster {
  const r = new Raster(PORTRAIT_SIZE, PORTRAIT_SIZE);
  const o = '#1d1613';
  const skin = '#ecb78f';
  const skinDark = '#c9906a';
  const blush = '#dd9472';
  const hair = '#f4f1e9';
  const hairDark = '#c7c1b3';
  const cap = '#75805f';
  const capDark = '#555e45';
  const capLight = '#8c9774';
  const coat = '#62788d';
  const coatDark = '#465769';

  // Kittel und Hemd
  r.ellipse(20, 41, 18, 10, o).ellipse(20, 41, 17, 9, coat);
  r.ellipse(13, 42, 8, 8, coatDark).ellipse(12, 42, 8, 8, coat);
  r.rect(16, 31, 9, 9, '#f4efe6').rect(16, 31, 1, 9, '#d9d2c2').rect(24, 31, 1, 9, '#d9d2c2');
  r.rect(19, 33, 3, 7, '#8c3f3a').rect(19, 33, 3, 1, '#6a2c2a').rect(20, 35, 1, 5, '#a34f48');
  for (let i = 0; i < 6; i++) r.px(15 - i, 32 + i, coatDark).px(25 + i, 32 + i, coatDark);
  r.rect(29, 35, 5, 5, coatDark).rect(30, 34, 1, 4, P.warnYellow).rect(32, 34, 1, 4, '#d63a26');
  // Hals
  r.rect(15, 28, 11, 4, o).rect(16, 28, 9, 4, skinDark);
  // Ohren, Kopf
  r.ellipse(8, 20, 3, 4, o).ellipse(8, 20, 2, 3, skin).ellipse(32, 20, 3, 4, o).ellipse(32, 20, 2, 3, skin);
  r.ellipse(20, 19, 13, 13, o).ellipse(20, 19, 12, 12, skin);
  r.ellipse(20, 26, 8, 5, skin);
  // Haare an den Seiten
  r.rect(7, 13, 3, 8, hair).rect(7, 13, 1, 8, hairDark).rect(31, 13, 3, 8, hair).rect(33, 13, 1, 8, hairDark);
  // Wangen
  r.ellipse(12, 24, 2, 1, blush).ellipse(28, 24, 2, 1, blush);
  // Schiebermütze
  r.ellipse(20, 8, 15, 7, o).ellipse(20, 8, 14, 6, cap);
  r.ellipse(16, 6, 8, 3, capLight);
  r.rect(6, 10, 28, 3, capDark);
  r.rect(4, 12, 32, 3, o).rect(5, 12, 30, 2, capDark).rect(7, 12, 20, 1, cap);
  r.px(20, 1, capDark).rect(19, 2, 3, 1, capDark);
  for (let x = 9; x < 32; x += 4) r.px(x, 8, capDark).px(x + 2, 6, capDark);

  // Augenbrauen
  const brow = mood === 'ernst' ? 1 : mood === 'freut' ? -1 : 0;
  r.rect(11, 16 + brow, 6, 1, hair).rect(11, 15 + brow, 4, 1, hair).rect(24, 16 + brow, 6, 1, hair).rect(26, 15 + brow, 4, 1, hair);
  if (mood === 'ernst') r.px(17, 17, hair).px(23, 17, hair);
  // Brille
  for (const x of [10, 22]) {
    r.rect(x, 18, 8, 6, '#2f343b').rect(x + 1, 19, 6, 4, '#eaf6fb').rect(x + 1, 19, 6, 1, '#cfe6f0');
  }
  r.rect(18, 20, 4, 1, '#2f343b').rect(7, 19, 3, 1, '#2f343b').rect(30, 19, 3, 1, '#2f343b');
  // Augen
  const look = mood === 'zeigt' ? 1 : 0;
  if (face === 'blinzelt' || mood === 'freut') {
    r.rect(11, 21, 6, 1, skinDark).rect(23, 21, 6, 1, skinDark);
    if (mood === 'freut') r.px(11, 22, skinDark).px(16, 22, skinDark).px(23, 22, skinDark).px(28, 22, skinDark);
  } else {
    r.rect(13 + look, 20, 2, 3, '#2b3d55').px(13 + look, 20, '#ffffff').rect(25 + look, 20, 2, 3, '#2b3d55').px(25 + look, 20, '#ffffff');
  }
  // Nase
  r.ellipse(20, 23, 2, 3, skinDark).ellipse(19, 23, 2, 2, skin).px(19, 25, skinDark).px(21, 25, skinDark);
  // Schnauzbart
  r.ellipse(15, 27, 5, 2, hair).ellipse(25, 27, 5, 2, hair).rect(14, 26, 13, 2, hair);
  r.px(10, 28, hairDark).px(30, 28, hairDark).rect(13, 29, 5, 1, hairDark).rect(23, 29, 5, 1, hairDark).rect(19, 26, 3, 1, hairDark);
  // Mund und Kinn
  if (face === 'auf') r.rect(17, 29, 7, 3, o).rect(18, 30, 5, 1, '#b8453a');
  else if (mood === 'freut') r.rect(16, 29, 9, 2, o).rect(17, 29, 7, 1, '#ffffff');
  else r.rect(18, 30, 5, 1, '#8d5c40');
  r.rect(17, 32, 7, 1, skinDark);

  // erhobener Zeigefinger
  if (mood === 'zeigt') {
    r.rect(33, 22, 5, 9, o).rect(34, 23, 3, 8, skin).rect(34, 29, 5, 6, o).rect(34, 29, 4, 5, skin).rect(34, 31, 4, 1, skinDark);
    r.rect(33, 34, 7, 6, o).rect(34, 35, 6, 5, coat);
  }
  return r;
}

export const PORTRAITS: readonly PixelSprite[] = HEINZ_MOODS.flatMap((m) => HEINZ_FACES.map((f) => portrait(m, f).toSprite(portraitKey(m, f))));

export const HEINZ_SPRITES: readonly PixelSprite[] = [
  ...FACINGS.flatMap((f) => Array.from({ length: WALK_FRAMES }, (_, i) => heinz(f, i).toSprite(heinzKey(f, i)))),
  ...PORTRAITS,
];
