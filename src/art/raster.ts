import type { PixelSprite } from './sprites';

/**
 * Kleines Zeichenbrett für größere Sprites: Flächen und Linien auf ein Pixelraster setzen
 * und daraus ein PixelSprite (Text plus Farben) machen. Außerhalb wird abgeschnitten.
 */
export class Raster {
  readonly width: number;
  readonly height: number;
  private readonly pixels: (string | null)[];

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = Array.from({ length: width * height }, () => null);
  }

  /** Ein Pixel setzen; color = null macht es durchsichtig */
  px(x: number, y: number, color: string | null): this {
    if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.pixels[y * this.width + x] = color;
    return this;
  }

  rect(x: number, y: number, w: number, h: number, color: string | null): this {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px(i, j, color);
    return this;
  }

  /** Gefüllte Fläche mit Rand, Lichtkante oben und Schattenkante unten */
  box(x: number, y: number, w: number, h: number, colors: { edge: string; fill: string; light?: string; dark?: string }): this {
    this.rect(x, y, w, h, colors.edge).rect(x + 1, y + 1, w - 2, h - 2, colors.fill);
    if (colors.light) this.rect(x + 1, y + 1, w - 2, 1, colors.light);
    if (colors.dark) this.rect(x + 1, y + h - 2, w - 2, 1, colors.dark);
    return this;
  }

  /** Gefüllte Ellipse um die Mitte eines Pixels */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: string | null): this {
    for (let y = -ry; y <= ry; y++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / ((ry + 0.35) * (ry + 0.35)))));
      this.rect(cx - w, cy + y, 2 * w + 1, 1, color);
    }
    return this;
  }

  /** Einzelne Pixel nach einem Textmuster setzen (Punkt = auslassen) */
  stamp(x: number, y: number, rows: readonly string[], colors: Readonly<Record<string, string>>): this {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        const color = colors[row[i]!];
        if (color) this.px(x + i, y + j, color);
      }
    });
    return this;
  }

  /** Waagerecht gespiegelte Kopie */
  flipped(): Raster {
    const copy = new Raster(this.width, this.height);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) copy.px(this.width - 1 - x, y, this.pixels[y * this.width + x]!);
    }
    return copy;
  }

  toSprite(key: string): PixelSprite {
    const chars = new Map<string, string>();
    const colors: Record<string, string> = {};
    const rows: string[] = [];
    for (let y = 0; y < this.height; y++) {
      let row = '';
      for (let x = 0; x < this.width; x++) {
        const color = this.pixels[y * this.width + x]!;
        if (color === null) {
          row += '.';
          continue;
        }
        let char = chars.get(color);
        if (!char) {
          // Zeichen ab „A“; der Punkt (durchsichtig) kommt so nie vor
          char = String.fromCharCode(65 + chars.size);
          chars.set(color, char);
          colors[char] = color;
        }
        row += char;
      }
      rows.push(row);
    }
    return { key, rows, colors };
  }
}
