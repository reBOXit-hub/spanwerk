/**
 * Farbpalette des Spiels (Konzept Abschnitt 16: warmes Holz, Beton,
 * Maschinengrün, Warngelb, Kühlmittel-Türkis …). Wird mit der Zeit auf
 * etwa 32 Farben wachsen.
 */
export const PALETTE = {
  night: '#14110f',
  woodDark: '#4a2f1d',
  wood: '#7a4e2d',
  woodLight: '#b07a45',
  concrete: '#8a8580',
  concreteLight: '#bdb7ae',
  machineGreen: '#4f7a5a',
  machineGrey: '#5c6670',
  steel: '#9fb3c8',
  steelLight: '#d8e4ef',
  warnYellow: '#f2c230',
  coolant: '#3fbfb0',
  brass: '#d4a73c',
  white: '#f4efe6',
  // Werkstatt
  floor: '#a39c91',
  floorLight: '#b3ac9f',
  floorDark: '#8d867b',
  wall: '#a8664a',
  wallLight: '#b97a5b',
  wallDark: '#7f4a36',
  greenLight: '#6b9a78',
  greenDark: '#3c5f46',
  blue: '#3b5f8c',
  blueDark: '#2a4468',
  rug: '#8c3f3a',
  rugDark: '#6a2c2a',
  cardboard: '#c99a62',
  sky: '#7fb8d8',
  skyLight: '#b9dcec',
  shadow: '#5f5a53',
  // Bildschirm der Steuerung DIALOG-T
  screenBg: '#121c1a',
  screenPanel: '#1b2a26',
  screenLine: '#355247',
  screenText: '#d6e4cf',
  screenDim: '#7f9a8c',
  alarm: '#e0503c',
  ok: '#7ccf6a',
} as const;

export type PaletteColor = keyof typeof PALETTE;

/** Wandelt '#rrggbb' in die Zahl 0xrrggbb um, die Phaser für Formen erwartet. */
export function toColorNumber(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}
