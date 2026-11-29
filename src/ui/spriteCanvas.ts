import type { PixelSprite } from '../art/sprites';

/** Pixelbild als kleines HTML-Canvas, z. B. für Avatare in Fenstern. */
export function drawSprite(canvas: HTMLCanvasElement, sprite: PixelSprite): void {
  const height = sprite.rows.length;
  const width = sprite.rows[0]?.length ?? 0;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  sprite.rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = sprite.colors[row[x]!];
      if (!color || row[x] === '.') continue;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    }
  });
}
