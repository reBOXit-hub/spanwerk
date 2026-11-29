import { PALETTE as P } from './palette';
import { Raster } from './raster';
import type { PixelSprite } from './sprites';

/** Kleinkram, der die Werkstatt lebendig macht. */
const DARK = P.night;

/** Bandsäge mit Stange im Schraubstock */
function bandSaw(): Raster {
  const r = new Raster(30, 34);
  r.rect(1, 32, 28, 2, P.shadow);
  // Maschinenbett
  r.box(1, 20, 28, 13, { edge: DARK, fill: P.blue, light: '#5a86b8', dark: P.blueDark });
  r.rect(4, 25, 8, 5, P.blueDark).rect(5, 26, 6, 1, '#5a86b8').rect(5, 28, 6, 1, '#5a86b8');
  r.rect(20, 25, 4, 4, P.warnYellow).rect(21, 26, 2, 2, P.alarm);
  // Auflage mit Stange
  r.rect(0, 17, 30, 4, DARK).rect(1, 18, 28, 2, P.steel).rect(1, 18, 28, 1, P.steelLight);
  r.box(11, 14, 4, 8, { edge: DARK, fill: P.machineGrey, light: P.concrete });
  r.box(19, 14, 4, 8, { edge: DARK, fill: P.machineGrey, light: P.concrete });
  // Sägebügel mit zwei Rädern
  r.box(3, 1, 24, 14, { edge: DARK, fill: P.machineGreen, light: P.greenLight, dark: P.greenDark });
  r.rect(8, 8, 14, 7, DARK).rect(9, 9, 12, 6, '#2c3238');
  r.box(4, 3, 8, 8, { edge: DARK, fill: P.concreteLight }).rect(7, 6, 2, 2, DARK);
  r.box(18, 3, 8, 8, { edge: DARK, fill: P.concreteLight }).rect(21, 6, 2, 2, DARK);
  r.rect(8, 14, 14, 1, P.steelLight);
  r.rect(13, 3, 4, 2, P.warnYellow);
  return r;
}

/** Schränkchen mit Kaffeemaschine und Tassen */
function coffee(): Raster {
  const r = new Raster(16, 34);
  r.rect(0, 32, 16, 2, P.shadow);
  r.box(0, 18, 16, 15, { edge: P.woodDark, fill: P.wood });
  r.box(0, 15, 16, 5, { edge: P.woodDark, fill: P.woodLight, light: '#cf9c66' });
  r.rect(2, 22, 5, 9, P.woodDark).rect(3, 23, 3, 7, '#8a5a34').rect(9, 22, 5, 9, P.woodDark).rect(10, 23, 3, 7, '#8a5a34');
  // Maschine
  r.box(2, 2, 9, 15, { edge: DARK, fill: '#3a3f45', light: '#6b7680' });
  r.rect(4, 4, 5, 2, P.alarm).px(8, 4, P.ok);
  r.rect(4, 8, 5, 6, DARK).rect(5, 10, 3, 3, '#5a2f16').rect(5, 10, 3, 1, '#8a5a34').rect(4, 9, 1, 3, P.steelLight);
  r.rect(3, 15, 7, 1, P.steel);
  // Tassen
  r.rect(12, 12, 3, 4, P.white).px(15, 13, P.white).rect(12, 12, 3, 1, '#5a2f16');
  r.rect(12, 9, 2, 3, '#7fb8d8');
  return r;
}

/** Blumentopf mit Blüten */
function flowers(): Raster {
  const r = new Raster(16, 28);
  r.rect(3, 26, 10, 2, P.shadow);
  r.box(4, 17, 8, 10, { edge: P.woodDark, fill: '#b5623c', light: '#d78457' }).rect(3, 16, 10, 3, '#b5623c').rect(3, 16, 10, 1, '#d78457');
  r.stamp(1, 1, [
    '...r....y.....',
    '..rRr..yYy..r.',
    '...r.g..y..rRr',
    '.p..gg..g...r.',
    'pPp.Gg.gg..g..',
    '.p.ggG.Gg.gg..',
    '..gGgGgGggG...',
    '.ggGGgGGgGgg..',
    'gGgGgGGGgGGgg.',
    '.gGGgGgGGgGg..',
    '..gGgGGgGgG...',
    '...gGgGGgg....',
    '....ggGGg.....',
    '.....GgG......',
    '......G.......',
  ], { g: '#4f8f46', G: '#2f6a36', r: '#e0503c', R: P.warnYellow, y: P.warnYellow, Y: '#b07a1a', p: '#c98be0', P: P.white });
  return r;
}

/** Ölfass und Spänebehälter */
function drum(): Raster {
  const r = new Raster(14, 22);
  r.rect(1, 20, 12, 2, P.shadow);
  r.box(1, 3, 12, 18, { edge: DARK, fill: P.alarm, light: '#f08a78' });
  r.rect(1, 8, 12, 1, '#8f2f22').rect(1, 14, 12, 1, '#8f2f22').rect(2, 3, 3, 17, '#f08a78');
  r.rect(0, 2, 14, 3, '#a53a28').rect(2, 2, 10, 2, '#c95542').rect(4, 2, 2, 1, DARK);
  r.box(5, 9, 6, 5, { edge: DARK, fill: P.warnYellow }).rect(7, 10, 2, 3, DARK);
  return r;
}

function chipBin(): Raster {
  const r = new Raster(18, 18);
  r.rect(1, 16, 16, 2, P.shadow);
  r.box(1, 5, 16, 12, { edge: DARK, fill: P.machineGrey, light: P.concrete, dark: '#3d454c' });
  r.rect(4, 9, 10, 1, '#3d454c').rect(4, 12, 10, 1, '#3d454c');
  r.stamp(2, 0, ['....s..w......', '..sSwsSs.sw...', '.sSsbSswSsSsw.', 'sSsSwsSsbSwsSs', 'SsbSsSwsSsSsSs', 'sSsSsSsSsSbSsS'], { s: P.steel, S: '#7f93a8', w: P.steelLight, b: P.brass });
  return r;
}

function boxes(): Raster {
  const r = new Raster(22, 26);
  r.rect(1, 24, 20, 2, P.shadow);
  const parcel = (x: number, y: number, w: number, h: number) => {
    r.box(x, y, w, h, { edge: P.woodDark, fill: P.cardboard, light: '#e0bd8a' });
    r.rect(x + Math.floor(w / 2) - 1, y + 1, 2, h - 2, '#e9d7b0');
  };
  parcel(0, 13, 12, 12);
  parcel(11, 15, 11, 10);
  parcel(4, 2, 12, 12);
  r.rect(6, 5, 3, 3, P.white).rect(13, 19, 4, 2, P.white);
  return r;
}

function radio(): Raster {
  const r = new Raster(13, 11);
  r.rect(9, 0, 1, 4, P.steelLight);
  r.box(0, 3, 13, 8, { edge: DARK, fill: P.wood, light: P.woodLight });
  r.rect(2, 5, 4, 4, DARK).rect(3, 6, 2, 2, P.concrete);
  r.rect(7, 5, 4, 2, P.warnYellow).px(8, 8, P.white).px(10, 8, P.alarm);
  return r;
}

function poster(): Raster {
  const r = new Raster(13, 16);
  r.box(0, 0, 13, 16, { edge: '#d8cfba', fill: '#1f4e79' });
  r.rect(3, 3, 7, 1, P.white).rect(3, 10, 7, 1, P.white).rect(3, 3, 1, 8, P.white).rect(9, 5, 1, 4, P.white).rect(4, 5, 6, 1, P.white).rect(4, 8, 6, 1, P.white);
  for (let x = 2; x < 11; x += 2) r.px(x, 7, P.skyLight);
  r.rect(2, 13, 9, 1, P.warnYellow);
  return r;
}

function extinguisher(): Raster {
  const r = new Raster(7, 13);
  r.rect(2, 0, 3, 2, DARK).rect(0, 1, 3, 1, DARK);
  r.box(1, 2, 5, 11, { edge: '#7a1d12', fill: P.alarm, light: '#f08a78' });
  r.rect(2, 6, 3, 3, P.white).px(5, 3, DARK).px(6, 4, DARK).px(6, 5, DARK);
  return r;
}

/** Ölfleck und verstreute Späne auf dem Boden */
function stain(): Raster {
  return new Raster(22, 9).stamp(0, 0, [
    '.....dddddd...........',
    '...dddDDDDddd....dd...',
    '..ddDDDDDDDDdddddddd..',
    '.ddDDDDDDDDDDDDDDDdd..',
    '.dDDDDDDDDDDDDDDDDDd..',
    '..dDDDDDDDDDDDDDDdd...',
    '...dddDDDDDDDddd......',
    '.....ddddddd....dd....',
    '................d.....',
  ], { d: '#948d82', D: '#857e73' });
}

function floorChips(): Raster {
  return new Raster(30, 8).stamp(0, 0, [
    '..s....w.......s......b.......',
    '.....s....s.w.....s.......w...',
    's..w....s......s....w..s......',
    '...s.s....w..s....s......s..w.',
    '.w.....s.....w.s.....s........',
    '...s.w....s......s.w....s.s...',
    '......s.....s.b......s........',
    '..w.......w......s.......w....',
  ], { s: P.steel, w: P.steelLight, b: P.brass });
}

/** gelb-schwarze Bodenmarkierung, kachelbar */
function hazard(): Raster {
  const r = new Raster(16, 4);
  r.rect(0, 0, 16, 4, P.warnYellow);
  for (let x = -4; x < 16; x += 8) for (let y = 0; y < 4; y++) r.rect(x + y, y, 4, 1, '#3a332a');
  return r;
}

function lampShade(): Raster {
  const r = new Raster(18, 8);
  r.rect(8, 0, 2, 3, DARK);
  r.stamp(0, 2, ['......gggggg......', '....ggggggggggg...', '...gGGGGGGGGGGGg..', '..gGGGGGGGGGGGGGg.', '..yyyyyyyyyyyyyyy.'], { g: P.greenLight, G: P.machineGreen, y: '#fff3bf' });
  return r;
}

function heart(): Raster {
  return new Raster(7, 6).stamp(0, 0, ['.rr.rr.', 'rRrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...'], { r: '#e0503c', R: '#ffb0a0' });
}

/** Paket über dem Versandtisch: Da liegt eine fertige Sendung. */
function parcel(): Raster {
  const r = new Raster(13, 11).box(0, 0, 13, 11, { edge: DARK, fill: P.cardboard, light: '#e0bd8a' });
  return r.rect(5, 1, 3, 9, '#e9d7b0').rect(1, 4, 11, 1, P.woodDark).rect(9, 7, 2, 2, P.white);
}

function mail(): Raster {
  return new Raster(14, 10).stamp(0, 0, [
    'oooooooooooooo',
    'owwwwwwwwwwwwo',
    'oowwwwwwwwwwoo',
    'owowwwwwwwwowo',
    'owwoowwwwoowwo',
    'owwwwoooowwwwo',
    'owwwowwwwowwwo',
    'owwowwwwwwowwo',
    'oowwwwwwwwwwoo',
    'oooooooooooooo',
  ], { o: DARK, w: P.white });
}

export const DECOR_SPRITES: readonly PixelSprite[] = [
  bandSaw().toSprite('ws-saege'),
  coffee().toSprite('ws-kaffee'),
  flowers().toSprite('ws-blumen'),
  drum().toSprite('ws-fass'),
  chipBin().toSprite('ws-spaene'),
  boxes().toSprite('ws-kisten'),
  radio().toSprite('ws-radio'),
  poster().toSprite('ws-poster'),
  extinguisher().toSprite('ws-loescher'),
  stain().toSprite('ws-fleck'),
  floorChips().toSprite('ws-bodenspaene'),
  hazard().toSprite('ws-warnstreifen'),
  lampShade().toSprite('ws-lampe'),
  heart().toSprite('ws-herz'),
  mail().toSprite('ws-mail'),
  parcel().toSprite('ws-paket'),
];
