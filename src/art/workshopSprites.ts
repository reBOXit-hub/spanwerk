import { PALETTE as P } from './palette';
import { Raster } from './raster';
import type { PixelSprite } from './sprites';

/** Grafik der Werkstatt-Draufsicht: Kacheln, Einrichtung und Spielfigur (leichte 3/4-Ansicht). */

const DARK = P.night;

// ------------------------------------------------------------------ Boden und Wände

function floor(variant: number): Raster {
  const r = new Raster(16, 16);
  r.rect(0, 0, 16, 16, P.floor);
  // Fugen der Betonplatten
  r.rect(0, 15, 16, 1, P.floorDark).rect(15, 0, 1, 16, P.floorDark);
  r.rect(0, 0, 15, 1, P.floorLight);
  const spots: readonly (readonly [number, number])[][] = [
    [[3, 4], [11, 9]],
    [[6, 11], [7, 11], [12, 3]],
    [[2, 8], [9, 5], [13, 12]],
  ];
  for (const [x, y] of spots[variant]!) r.px(x, y, P.floorDark);
  if (variant === 2) r.rect(5, 9, 3, 1, P.floorLight);
  return r;
}

function wall(): Raster {
  const r = new Raster(16, 32);
  r.rect(0, 0, 16, 32, P.wall);
  // Ziegelreihen
  for (let y = 0; y < 22; y += 5) {
    r.rect(0, y, 16, 1, P.wallDark);
    const shift = (y / 5) % 2 === 0 ? 3 : 11;
    r.rect(shift, y, 1, 5, P.wallDark);
    r.rect(0, y + 1, 16, 1, P.wallLight);
    r.px(shift, y + 1, P.wallDark);
  }
  // Sockel
  r.rect(0, 22, 16, 10, P.machineGrey).rect(0, 22, 16, 1, P.concreteLight).rect(0, 30, 16, 2, DARK);
  return r;
}

function windowSprite(): Raster {
  const r = new Raster(32, 18);
  r.box(0, 0, 32, 18, { edge: P.woodDark, fill: P.wood, light: P.woodLight });
  r.rect(2, 2, 28, 14, P.sky);
  r.rect(2, 9, 28, 7, P.skyLight);
  r.rect(15, 2, 2, 14, P.wood).rect(2, 8, 28, 1, P.wood);
  r.px(5, 4, P.white).px(6, 4, P.white).px(7, 4, P.white).px(20, 5, P.white).px(21, 5, P.white);
  return r;
}

/** Rolltor in der unteren Wand, als Schwelle mit Warnstreifen */
function gate(): Raster {
  const r = new Raster(48, 8);
  r.rect(0, 0, 48, 8, P.machineGrey);
  for (let x = -8; x < 48; x += 8) {
    for (let y = 0; y < 4; y++) r.rect(x + y, y + 2, 4, 1, P.warnYellow);
  }
  r.rect(0, 0, 48, 1, P.concreteLight).rect(0, 7, 48, 1, DARK);
  return r;
}

function rug(): Raster {
  const r = new Raster(48, 32);
  r.box(0, 0, 48, 32, { edge: P.rugDark, fill: P.rug });
  r.rect(3, 3, 42, 26, P.rugDark).rect(4, 4, 40, 24, P.rug);
  for (let x = 8; x < 42; x += 8) r.rect(x, 15, 3, 1, P.woodLight).px(x + 1, 14, P.woodLight).px(x + 1, 16, P.woodLight);
  return r;
}

// ------------------------------------------------------------------ Einrichtung

/** Lage des Sichtfensters im Sprite der Drehmaschine (für die Animation) */
export const LATHE_WINDOW = { x: 12, y: 21, width: 30, height: 14 } as const;
/** Lage der Signalleuchte im Sprite (unterstes von drei Feldern) */
export const LATHE_LAMP = { x: 57, y: 2 } as const;

function lathe(): Raster {
  const r = new Raster(64, 56);
  // Schatten und Sockel
  r.rect(2, 52, 60, 4, P.shadow);
  r.box(1, 42, 62, 12, { edge: DARK, fill: P.machineGrey, light: P.concrete });
  r.rect(4, 48, 56, 1, '#3d454c');
  // Deckel (Draufsicht)
  r.box(0, 10, 64, 8, { edge: DARK, fill: P.greenLight, light: '#8bb897' });
  r.rect(6, 13, 20, 1, P.machineGreen).rect(6, 15, 20, 1, P.machineGreen);
  // Vorderseite
  r.box(0, 17, 64, 27, { edge: DARK, fill: P.machineGreen, light: P.greenLight, dark: P.greenDark });
  // Spindelkasten links
  r.box(2, 20, 8, 20, { edge: P.greenDark, fill: P.machineGreen, light: P.greenLight });
  r.rect(4, 24, 4, 1, P.greenDark).rect(4, 27, 4, 1, P.greenDark).rect(4, 30, 4, 1, P.greenDark).rect(4, 33, 4, 1, P.greenDark);
  // Tür mit Fenster
  r.box(10, 19, 34, 22, { edge: DARK, fill: P.greenLight });
  r.rect(LATHE_WINDOW.x, LATHE_WINDOW.y, LATHE_WINDOW.width, LATHE_WINDOW.height, '#20272b');
  r.rect(41, 26, 2, 8, P.steelLight).rect(41, 33, 2, 1, P.machineGrey);
  r.rect(13, 37, 22, 1, P.machineGreen);
  // Bedienpult
  r.box(46, 18, 16, 24, { edge: DARK, fill: P.concrete, light: P.concreteLight });
  r.box(48, 20, 12, 9, { edge: DARK, fill: P.screenPanel });
  r.rect(50, 22, 6, 1, P.coolant).rect(50, 24, 4, 1, P.ok).rect(50, 26, 7, 1, P.screenLine);
  for (let i = 0; i < 4; i++) r.rect(48 + i * 3, 31, 2, 2, P.white);
  r.rect(48, 35, 2, 2, P.ok).rect(51, 35, 2, 2, P.alarm).rect(56, 34, 4, 4, P.warnYellow).rect(57, 35, 2, 2, P.alarm);
  // Typenschild
  r.rect(4, 12, 1, 1, DARK);
  r.rect(30, 12, 14, 4, P.white).rect(31, 13, 5, 1, DARK).rect(37, 13, 6, 1, DARK).rect(31, 14, 9, 1, P.machineGrey);
  // Signalleuchte: Mast mit drei Feldern (die leuchtende Farbe kommt aus der Szene)
  r.rect(58, 8, 1, 3, P.machineGrey);
  r.rect(56, 1, 5, 8, DARK);
  r.rect(LATHE_LAMP.x, 2, 3, 2, '#5a2018').rect(LATHE_LAMP.x, 4, 3, 2, '#5a4a18').rect(LATHE_LAMP.x, 6, 3, 2, '#22452a');
  return r;
}

function shelf(): Raster {
  const r = new Raster(32, 40);
  r.rect(1, 37, 30, 3, P.shadow);
  // Pfosten und Böden
  r.box(0, 2, 32, 37, { edge: DARK, fill: '#2c3238' });
  r.rect(1, 3, 2, 35, P.blue).rect(29, 3, 2, 35, P.blue);
  for (const y of [13, 25, 36]) r.rect(1, y, 30, 2, P.blueDark).rect(1, y, 30, 1, P.blue);
  // Stangen von vorn (Stirnseiten) nach Werkstoff
  const ends = (x: number, y: number, color: string, light: string) => {
    r.rect(x, y, 3, 3, color).px(x, y, light).px(x + 1, y, light).px(x, y + 1, light);
  };
  for (const [x, y] of [[5, 10], [9, 10], [13, 10], [7, 7], [11, 7]] as const) ends(x, y, P.steel, P.steelLight);
  for (const [x, y] of [[19, 10], [23, 10], [21, 7]] as const) ends(x, y, P.brass, '#f0d27a');
  for (const [x, y] of [[5, 22], [9, 22], [7, 19]] as const) ends(x, y, P.machineGrey, P.steel);
  for (const [x, y] of [[17, 22], [21, 22], [25, 22], [19, 19]] as const) ends(x, y, P.steelLight, P.white);
  // Kiste mit gesägten Scheiben
  r.box(5, 28, 11, 8, { edge: P.woodDark, fill: P.wood, light: P.woodLight });
  r.rect(7, 27, 3, 2, P.steel).rect(11, 27, 3, 2, P.steelLight);
  r.box(18, 29, 9, 7, { edge: P.woodDark, fill: P.woodLight });
  return r;
}

function bench(): Raster {
  const r = new Raster(32, 38);
  r.rect(1, 36, 30, 2, P.shadow);
  // Lochwand mit Werkzeug
  r.box(0, 0, 32, 18, { edge: DARK, fill: '#6b5a44', light: '#86714f' });
  for (let x = 3; x < 30; x += 4) for (let y = 4; y < 15; y += 4) r.px(x, y, '#4f4231');
  r.rect(5, 4, 2, 9, P.wood).rect(3, 3, 6, 3, P.machineGrey); // Hammer
  r.rect(12, 4, 2, 10, P.steel).px(11, 4, P.steel).px(14, 4, P.steel).px(11, 13, P.steel).px(14, 13, P.steel); // Schlüssel
  r.rect(18, 4, 2, 5, P.alarm).rect(18, 9, 2, 5, P.steelLight); // Schraubendreher
  r.rect(24, 3, 5, 1, P.machineGrey).rect(24, 3, 1, 8, P.machineGrey).rect(28, 3, 1, 8, P.machineGrey); // Säge
  // Platte und Unterbau
  r.box(0, 17, 32, 7, { edge: P.woodDark, fill: P.woodLight, light: '#cf9c66' });
  r.box(1, 23, 30, 14, { edge: P.woodDark, fill: P.wood });
  r.rect(4, 26, 10, 4, P.woodDark).rect(5, 27, 8, 2, P.wood).rect(8, 28, 2, 1, P.steelLight);
  r.rect(4, 31, 10, 4, P.woodDark).rect(5, 32, 8, 2, P.wood).rect(8, 33, 2, 1, P.steelLight);
  // KSS-Kanister und Schraubstock
  r.box(18, 25, 8, 11, { edge: DARK, fill: P.coolant, light: '#8be0d6' });
  r.rect(20, 23, 3, 2, DARK).rect(20, 29, 4, 3, P.white);
  r.rect(4, 14, 6, 4, P.blue).rect(3, 13, 3, 3, P.blueDark).rect(9, 13, 3, 3, P.blueDark);
  return r;
}

function trolley(): Raster {
  const r = new Raster(16, 26);
  r.rect(1, 24, 14, 2, P.shadow);
  r.box(0, 4, 16, 19, { edge: DARK, fill: P.alarm, light: '#f08a78' });
  r.rect(1, 5, 14, 3, '#f08a78');
  for (const y of [9, 13, 17]) r.rect(1, y, 14, 1, '#8f2f22').rect(5, y + 2, 6, 1, P.steelLight);
  r.rect(2, 23, 3, 2, DARK).rect(11, 23, 3, 2, DARK);
  // Werkzeuge obenauf
  r.rect(3, 2, 2, 4, P.steel).rect(7, 1, 2, 5, P.brass).rect(11, 2, 2, 4, P.machineGrey).px(11, 2, P.warnYellow);
  return r;
}

/** Lage des PC-Bildschirms im Sprite des Schreibtischs */
export const PC_SCREEN = { x: 9, y: 4, width: 12, height: 8 } as const;

function desk(): Raster {
  const r = new Raster(32, 34);
  r.rect(1, 32, 30, 2, P.shadow);
  // Tischplatte und Front
  r.box(0, 13, 32, 9, { edge: P.woodDark, fill: P.woodLight, light: '#cf9c66' });
  r.box(1, 21, 30, 12, { edge: P.woodDark, fill: P.wood });
  r.rect(22, 24, 7, 3, P.woodDark).rect(23, 25, 5, 1, P.woodLight).rect(22, 28, 7, 3, P.woodDark).rect(23, 29, 5, 1, P.woodLight);
  // Monitor
  r.box(7, 2, 16, 12, { edge: DARK, fill: P.concreteLight });
  r.rect(PC_SCREEN.x, PC_SCREEN.y, PC_SCREEN.width, PC_SCREEN.height, '#1d4f6e');
  r.rect(10, 6, 6, 1, P.skyLight).rect(10, 8, 8, 1, P.sky).rect(10, 10, 4, 1, P.sky);
  r.rect(13, 14, 4, 2, P.machineGrey).rect(11, 16, 8, 1, P.machineGrey);
  // Tastatur, Papiere, Kaffee
  r.rect(9, 18, 12, 2, P.concrete).rect(10, 18, 10, 1, P.white);
  r.rect(24, 15, 5, 4, P.white).rect(25, 16, 3, 1, P.concrete).rect(25, 17, 2, 1, P.concrete);
  r.rect(3, 16, 3, 4, P.alarm).rect(3, 16, 3, 1, P.woodDark).px(6, 17, P.alarm);
  return r;
}

function packing(): Raster {
  const r = new Raster(32, 34);
  r.rect(1, 32, 30, 2, P.shadow);
  r.box(0, 14, 32, 8, { edge: P.woodDark, fill: P.woodLight, light: '#cf9c66' });
  r.rect(2, 21, 3, 11, P.woodDark).rect(27, 21, 3, 11, P.woodDark).rect(3, 21, 1, 11, P.wood).rect(28, 21, 1, 11, P.wood);
  // Pakete
  const parcel = (x: number, y: number, w: number, h: number) => {
    r.box(x, y, w, h, { edge: P.woodDark, fill: P.cardboard, light: '#e0bd8a' });
    r.rect(x + Math.floor(w / 2) - 1, y + 1, 2, h - 2, '#e9d7b0');
  };
  parcel(3, 4, 13, 13);
  parcel(17, 9, 11, 8);
  parcel(6, 25, 12, 8);
  r.rect(20, 12, 4, 2, P.white);
  // Klebebandrolle
  r.rect(24, 17, 4, 3, P.warnYellow).rect(25, 18, 2, 1, DARK);
  return r;
}

function plant(): Raster {
  const r = new Raster(16, 26);
  r.rect(3, 24, 10, 2, P.shadow);
  r.box(4, 15, 8, 10, { edge: P.woodDark, fill: '#b5623c', light: '#d78457' });
  r.stamp(1, 1, [
    '....gg....g...',
    '..gGGg..gGg...',
    '.gGGGGggGGGg..',
    'gGGgGGGGGgGGg.',
    '.gGGGgGGGGGGg.',
    'gGGGGGGgGGGGGg',
    '.gGgGGGGGGgGg.',
    '..gGGGgGGGGg..',
    '.gGGGGGGGGGg..',
    '..gg.gGGg.gg..',
    '.....gGg......',
    '......G.......',
    '......G.......',
    '......G.......',
  ], { g: P.greenDark, G: '#5f9a4c' });
  return r;
}

// ------------------------------------------------------------------ Spielfigur

export type Facing = 'down' | 'up' | 'left' | 'right';
export const FACINGS: readonly Facing[] = ['down', 'up', 'left', 'right'];
export const WALK_FRAMES = 4;

export function playerKey(facing: Facing, frame: number): string {
  return `ws-player-${facing}-${frame}`;
}

const SKIN = '#e0ac84';
const SKIN_DARK = '#b98560';
const HAIR = '#5a3a22';

/** 16 × 32; frame 0 und 2 stehen, 1 und 3 sind die Schritte */
function player(facing: Facing, frame: number): Raster {
  if (facing === 'left') return player('right', frame).flipped();
  const r = new Raster(16, 32);
  const step = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  const bob = step === 0 ? 0 : 1;
  const y = 7 + bob;

  r.rect(4, 30, 8, 2, P.shadow);
  if (facing === 'right') {
    // Beine in Seitenansicht
    r.rect(6 - step * 2, 24, 4, 5, P.blueDark).rect(6 - step * 2, 28, 5, 2, DARK);
    r.rect(6 + step * 2, 24, 4, 5, P.blue).rect(6 + step * 2, 28, 5, 2, '#2a211b');
    // Rumpf
    r.rect(5, y + 9, 7, 10 - bob, P.blue).rect(5, y + 9, 2, 10 - bob, P.blueDark);
    r.rect(5, y + 9, 7, 2, P.warnYellow);
    // Arm
    r.rect(7 + step, y + 11, 3, 5, '#4d74a3').rect(7 + step, y + 16, 3, 2, SKIN);
    // Kopf mit Kappe
    r.rect(5, y + 2, 7, 7, SKIN).rect(5, y + 3, 2, 5, HAIR).px(10, y + 5, DARK).px(12, y + 6, SKIN).rect(6, y + 8, 5, 1, SKIN_DARK);
    r.rect(4, y, 8, 3, P.warnYellow).rect(12, y + 2, 2, 1, P.warnYellow).rect(5, y - 1, 6, 1, P.warnYellow).rect(4, y + 2, 8, 1, '#c69a1c');
    return r;
  }
  // Beine von vorn oder hinten: das vordere Bein ist etwas länger
  const left = step > 0 ? 1 : 0;
  const right = step < 0 ? 1 : 0;
  r.rect(4, 24, 3, 5 - right, P.blue).rect(9, 24, 3, 5 - left, P.blue);
  r.rect(4, 28 - right, 3, 2, DARK).rect(9, 28 - left, 3, 2, DARK);
  r.rect(7, 24, 2, 1, P.blueDark);
  // Rumpf: Latzhose über Shirt
  r.rect(4, y + 9, 8, 9, P.blue).rect(4, y + 9, 8, 2, P.warnYellow);
  // Arme
  r.rect(2, y + 10, 2, 6 + right, '#4d74a3').rect(12, y + 10, 2, 6 + left, '#4d74a3');
  r.rect(2, y + 15 + right, 2, 2, SKIN).rect(12, y + 15 + left, 2, 2, SKIN);
  if (facing === 'down') {
    r.rect(5, y + 9, 1, 3, P.blueDark).rect(10, y + 9, 1, 3, P.blueDark).rect(6, y + 12, 4, 3, P.blueDark).rect(7, y + 13, 2, 1, P.steelLight);
    r.rect(4, y + 2, 8, 7, SKIN).rect(4, y + 3, 1, 3, HAIR).rect(11, y + 3, 1, 3, HAIR);
    r.px(6, y + 5, DARK).px(9, y + 5, DARK).px(7, y + 7, SKIN_DARK).px(8, y + 7, SKIN_DARK);
    r.rect(4, y, 8, 3, P.warnYellow).rect(5, y - 1, 6, 1, P.warnYellow).rect(4, y + 2, 8, 1, '#c69a1c').rect(5, y + 3, 6, 1, '#c69a1c');
  } else {
    r.rect(5, y + 9, 1, 9, P.blueDark).rect(10, y + 9, 1, 9, P.blueDark);
    r.rect(4, y + 2, 8, 7, HAIR).rect(5, y + 7, 6, 2, SKIN);
    r.rect(4, y, 8, 5, P.warnYellow).rect(5, y - 1, 6, 1, P.warnYellow).rect(4, y + 4, 8, 1, '#c69a1c');
  }
  return r;
}

export const WORKSHOP_SPRITES: readonly PixelSprite[] = [
  floor(0).toSprite('ws-floor-0'),
  floor(1).toSprite('ws-floor-1'),
  floor(2).toSprite('ws-floor-2'),
  wall().toSprite('ws-wall'),
  windowSprite().toSprite('ws-window'),
  gate().toSprite('ws-gate'),
  rug().toSprite('ws-rug'),
  lathe().toSprite('ws-drehmaschine'),
  shelf().toSprite('ws-lager'),
  bench().toSprite('ws-werkbank'),
  trolley().toSprite('ws-wagen'),
  desk().toSprite('ws-buero'),
  packing().toSprite('ws-versand'),
  plant().toSprite('ws-plant'),
  ...FACINGS.flatMap((f) => Array.from({ length: WALK_FRAMES }, (_, i) => player(f, i).toSprite(playerKey(f, i)))),
];
