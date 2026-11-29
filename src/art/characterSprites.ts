import { PALETTE as P } from './palette';
import { Raster } from './raster';
import type { PixelSprite } from './sprites';

/** Spielfigur (16 × 32) und Werkstattkatze (20 × 16) als Textraster. */

export type Facing = 'down' | 'up' | 'left' | 'right';
export const FACINGS: readonly Facing[] = ['down', 'up', 'left', 'right'];
export const WALK_FRAMES = 4;

export function playerKey(facing: Facing, frame: number): string {
  return `ws-player-${facing}-${frame}`;
}

/** o Umriss, c/C Mütze, h/H Haar und Bart, s/S Haut, g/G Schutzbrille, t/T Hemd, b/B Latzhose, y Schnallen, l/L Handschuh, k/K Schuhe, r Gürtel */
const COLORS: Readonly<Record<string, string>> = {
  o: '#1d1613',
  c: '#d2492f',
  C: '#9c2f1e',
  h: '#6b3f22',
  H: '#4a2a16',
  s: '#eab68c',
  S: '#c88d63',
  g: '#8fe3ee',
  G: '#2f7f93',
  w: '#ffffff',
  t: '#e9dcc0',
  T: '#c3b08a',
  b: '#35608f',
  B: '#264668',
  y: P.warnYellow,
  l: '#c9853f',
  L: '#9a5f28',
  k: '#3a2a20',
  K: '#241914',
  r: '#5a3a22',
};

const FRONT_TOP = [
  '....oooooooo....',
  '...occcccccco...',
  '..occcccccccCo..',
  '..oCcccccccCCo..',
  '..oCCCCCCCCCCo..',
  '..ohssssssssho..',
  '..oGGGGGGGGGGo..',
  '..oGgwgGGgwgGo..',
  '..osGGGssGGGso..',
  '..oshsSSSSshso..',
  '...ohhhhhhhho...',
  '...oHhhsshhHo...',
  '....oHHHHHHo....',
  '...otbttttbto...',
  '..ottbttttbtto..',
  '.ottTbbbbbbTtto.',
  '.otTobyBBybo' + 'Tto.',
  '.otToBbbbbBoTto.',
  '.otTobbBBbboTto.',
  '.olLorryyrroLlo.',
  '.ollobbbbbbollo.',
  '..oo.obBBbo.oo..',
];

const BACK_TOP = [
  '....oooooooo....',
  '...occcccccco...',
  '..occcccccccco..',
  '..occcccccccco..',
  '..oCcccccccCCo..',
  '..oCCCwwwwCCCo..',
  '..ohhCwwwwChho..',
  '..ohhhhhhhhhho..',
  '..oshhhhhhhhso..',
  '..oshhhhhhhhso..',
  '...oHhhhhhhHo...',
  '...osHHHHHHso...',
  '....oSSSSSSo....',
  '...otbttttbto...',
  '..ottBbttbBtto..',
  '.ottTtBbbBtTtto.',
  '.otTotbBBbtoTto.',
  '.otTobbbbbboTto.',
  '.otTobBbbBboTto.',
  '.olLorrrrrroLlo.',
  '.ollobbbbbbollo.',
  '..oo.obBBbo.oo..',
];

/** Blick nach rechts */
const SIDE_TOP = [
  '....ooooooo.....',
  '...occcccccoo...',
  '..occcccccccco..',
  '..occccccccCooo.',
  '..oCCCCCCCCCCCo.',
  '..ohhhssssssoo..',
  '..oGGGGGGGGGo...',
  '..ohhsGwgggGo...',
  '..ohhssGGGGso...',
  '..oshhsssSSsSo..',
  '...ohhhhhhhho...',
  '...oHhhhhsho....',
  '....oHHHHHo.....',
  '....otbbtto.....',
  '...ottbbttto....',
  '...obtttTtbo....',
  '...obtTTTtbo....',
  '...obttTttbo....',
  '...obbtTtbbo....',
  '...orrllLryo....',
  '...obbllLbbo....',
  '....obbBbbo.....',
];

function stampTop(r: Raster, rows: readonly string[], y: number): void {
  r.stamp(0, y, rows, COLORS);
}

/** frame 0 und 2 stehen, 1 und 3 sind die Schritte */
function player(facing: Facing, frame: number): Raster {
  if (facing === 'left') return player('right', frame).flipped();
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
      leg(6, 0, c.B!, c.K!);
      leg(6, 0, c.b!, c.k!);
    } else {
      leg(6 - step * 3, step > 0 ? 1 : 0, c.B!, c.K!);
      leg(6 + step * 2, step < 0 ? 1 : 0, c.b!, c.k!);
    }
    stampTop(r, SIDE_TOP, y);
    if (step !== 0) {
      // Arm schwingt mit
      r.rect(5 + step * 2, y + 15, 4, 5, c.t!).rect(5 + step * 2, y + 19, 3, 2, c.l!);
    }
    return r;
  }
  const leg = (x: number, lift: number) => {
    r.rect(x - 1, 24, 5, 7 - lift, c.o!).rect(x, 24, 3, 4 - lift, c.b!).rect(x, 24, 1, 4 - lift, c.B!);
    r.rect(x, 28 - lift, 3, 2, c.k!).rect(x, 29 - lift, 3, 1, c.K!);
  };
  leg(5, step > 0 ? 2 : 0);
  leg(9, step < 0 ? 2 : 0);
  stampTop(r, facing === 'down' ? FRONT_TOP : BACK_TOP, y);
  return r;
}

// ------------------------------------------------------------------ Katze

/** f/F Fell, w Weiß, o Umriss, p Nase und Ohren, e Augen */
const CAT: Readonly<Record<string, string>> = { o: '#2a1d14', f: '#e08a3c', F: '#b5652a', w: '#f7efe0', p: '#e8938c', e: '#8fd36a' };

const CAT_SIT = [
  '....................',
  '....................',
  '......oo...oo.......',
  '......ofo.ofo.......',
  '......offoffo.......',
  '.....offffffo.......',
  '.....ofeffefo.......',
  '.....offwpwfo.......',
  '......owwwwo........',
  '.....offffffo.......',
  '....offFffFffo..oo..',
  '....offfwwfffo.ofo..',
  '....oFffwwffFo.ofo..',
  '....offfwwfffoofo...',
  '....owwowwowwoFo....',
  '.....oo.oo.ooo......',
];

const CAT_WALK_A = [
  '....................',
  '....................',
  '....................',
  '.oo...........o..o..',
  'ofo..........ofoofo.',
  'ofo..........offffo.',
  'oFo.ooooooooofeffeo.',
  '.ofofFffFffFfoffwpo.',
  '.offffffffffffowwo..',
  '..offFffFfffffoo....',
  '..offffffffffo......',
  '..ofowwwwwwofo......',
  '..ofo.oo.oofo.......',
  '.ofo..ofo..ofo......',
  '.owo..owo..owo......',
  '.oo...oo...oo.......',
];

const CAT_WALK_B = [
  '....................',
  '....................',
  '....................',
  'oo............o..o..',
  'ofo..........ofoofo.',
  '.ofo.........offffo.',
  '.oFooooooooooofeffeo',
  '..ofofFffFffFfoffwpo',
  '..offffffffffffowwo.',
  '..offFffFfffffoo....',
  '..offffffffffo......',
  '..ofowwwwwwofo......',
  '...ofoofo.ofo.......',
  '...ofoofo.ofo.......',
  '...owoowo.owo.......',
  '...oo.oo..oo........',
];

const CAT_SLEEP_A = [
  ...Array.from({ length: 7 }, () => '....................'),
  '......ooooooo.......',
  '....oofffffffoo.....',
  '...offFffFffFffo....',
  '..offffffffffffo.oo.',
  '..oFffFffooooofoofo.',
  '..offffffofofoffffo.',
  '..oFffffffwwooofwpo.',
  '...offFFFFFfffowwo..',
  '....oooooooooooo....',
];

const CAT_SLEEP_B = [
  ...Array.from({ length: 6 }, () => '....................'),
  '......ooooooo.......',
  '....oofffffffoo.....',
  '...offFffFffFffo....',
  '..offffffffffffo....',
  '..offffffffffffo.oo.',
  '..oFffFffooooofoofo.',
  '..offffffofofoffffo.',
  '..oFffffffwwooofwpo.',
  '...offFFFFFfffowwo..',
  '....oooooooooooo....',
];

export type CatPose = 'sit' | 'walkA' | 'walkB' | 'sleepA' | 'sleepB';

export function catKey(pose: CatPose): string {
  return `ws-cat-${pose}`;
}

function cat(rows: readonly string[]): Raster {
  return new Raster(20, 16).stamp(0, 0, rows, CAT);
}

export const CHARACTER_SPRITES: readonly PixelSprite[] = [
  ...FACINGS.flatMap((f) => Array.from({ length: WALK_FRAMES }, (_, i) => player(f, i).toSprite(playerKey(f, i)))),
  cat(CAT_SIT).toSprite(catKey('sit')),
  cat(CAT_WALK_A).toSprite(catKey('walkA')),
  cat(CAT_WALK_B).toSprite(catKey('walkB')),
  cat(CAT_SLEEP_A).toSprite(catKey('sleepA')),
  cat(CAT_SLEEP_B).toSprite(catKey('sleepB')),
];
