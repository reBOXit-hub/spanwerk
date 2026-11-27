import { describe, expect, it } from 'vitest';
import { ALL_SPRITES } from '../src/art/sprites';

describe('Pixel-Sprites', () => {
  it('haben eindeutige Namen', () => {
    const keys = ALL_SPRITES.map((s) => s.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  for (const sprite of ALL_SPRITES) {
    describe(sprite.key, () => {
      it('hat Zeilen, die alle gleich lang sind', () => {
        const width = sprite.rows[0]?.length ?? 0;
        expect(width).toBeGreaterThan(0);
        for (const row of sprite.rows) {
          expect(row.length).toBe(width);
        }
      });

      it('nutzt nur Zeichen, für die eine Farbe festgelegt ist', () => {
        for (const row of sprite.rows) {
          for (const char of row) {
            if (char === '.') continue;
            expect(sprite.colors[char], `Zeichen "${char}" hat keine Farbe`).toBeDefined();
          }
        }
      });
    });
  }
});
