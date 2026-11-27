import type * as Phaser from 'phaser';
import type { PixelSprite } from './sprites';

/**
 * Malt ein PixelSprite Pixel für Pixel auf eine Canvas-Textur.
 * So brauchen wir keine einzige Bilddatei.
 */
export function createPixelTexture(scene: Phaser.Scene, sprite: PixelSprite): void {
  if (scene.textures.exists(sprite.key)) {
    return;
  }
  const height = sprite.rows.length;
  const width = sprite.rows[0]?.length ?? 0;
  const texture = scene.textures.createCanvas(sprite.key, width, height);
  if (!texture) {
    throw new Error(`Textur "${sprite.key}" konnte nicht erzeugt werden.`);
  }
  const ctx = texture.getContext();

  sprite.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const char = row[x];
      if (char === undefined || char === '.') continue;
      const color = sprite.colors[char];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });

  texture.refresh();
}
