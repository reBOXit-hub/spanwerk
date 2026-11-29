import { HEINZ_SPRITES } from './heinzSprites';
import { PALETTE } from './palette';
import { TITLE_SPRITES } from './titleSprites';
import { WORKSHOP_SPRITES } from './workshopSprites';

/**
 * Ein Sprite ist ein kleines Pixelraster als Text.
 * Jedes Zeichen steht für eine Farbe aus `colors`, ein Punkt "." ist durchsichtig.
 * Beim Spielstart wird daraus eine Textur erzeugt (siehe pixelTexture.ts).
 */
export interface PixelSprite {
  /** Name der Textur in Phaser */
  key: string;
  /** Zeilen des Bildes, alle gleich lang */
  rows: readonly string[];
  /** Zuordnung Zeichen → Farbe */
  colors: Readonly<Record<string, string>>;
}

/** Ein Drehmeißel mit Wendeschneidplatte, 16 × 16 Pixel, von der Seite. */
export const TURNING_TOOL: PixelSprite = {
  key: 'sprite-turning-tool',
  rows: [
    '................',
    '................',
    '................',
    '................',
    '..........yy....',
    '.........ywwy...',
    'gggggggggywwy...',
    'GGGGGGGGGGyy....',
    'GGGGGGGGGGG.....',
    'gggggggggggg....',
    'dddddddddddd....',
    '................',
    '................',
    '................',
    '................',
    '................',
  ],
  colors: {
    g: PALETTE.steel,
    G: PALETTE.machineGrey,
    d: PALETTE.woodDark,
    y: PALETTE.warnYellow,
    w: PALETTE.steelLight,
  },
};

/** Alle Sprites, die beim Start erzeugt werden. */
export const ALL_SPRITES: readonly PixelSprite[] = [TURNING_TOOL, ...WORKSHOP_SPRITES, ...HEINZ_SPRITES, ...TITLE_SPRITES];
