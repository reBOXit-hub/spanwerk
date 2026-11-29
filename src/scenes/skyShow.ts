import type * as Phaser from 'phaser';

/** Himmel in Streifen, Sterne, Mond oder Sonne und Hügel: für Menü und Startsequenz. */

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SkyState {
  top: number;
  bottom: number;
  hill: number;
  hillFar: number;
  cloud: number;
  /** 0 = Tag, 1 = Nacht */
  night: number;
  /** Höhe der Sonne bzw. des Mondes 0 … 1 */
  light: number;
}

function mix(a: number, b: number, t: number): number {
  const part = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t) << shift;
  return part(16) | part(8) | part(0);
}

const DAY = { top: 0x5fa8d8, bottom: 0xcfe8f0, hill: 0x5f8a56, hillFar: 0x8fb0a0, cloud: 0xffffff };
const DUSK = { top: 0x4a3f7c, bottom: 0xf2955a, hill: 0x3c3a4a, hillFar: 0x7a5a72, cloud: 0xffc79a };
const NIGHT = { top: 0x0e1530, bottom: 0x2a3560, hill: 0x141a2a, hillFar: 0x1f2740, cloud: 0x6a78a8 };

/** t = 0 Tag, 0,5 Dämmerung, 1 Nacht */
export function skyAt(t: number): SkyState {
  const v = Math.max(0, Math.min(1, t));
  const [a, b, f] = v < 0.5 ? [DAY, DUSK, v * 2] : [DUSK, NIGHT, (v - 0.5) * 2];
  return {
    top: mix(a.top, b.top, f), bottom: mix(a.bottom, b.bottom, f), hill: mix(a.hill, b.hill, f), hillFar: mix(a.hillFar, b.hillFar, f), cloud: mix(a.cloud, b.cloud, f),
    night: Math.max(0, (v - 0.5) * 2), light: v < 0.5 ? 1 - v * 2 : (v - 0.5) * 2,
  };
}

const BAND = 6;

export function drawSky(g: Phaser.GameObjects.Graphics, area: Area, state: SkyState, time: number): void {
  for (let y = 0; y < area.height; y += BAND) {
    const t = y / area.height;
    g.fillStyle(mix(state.top, state.bottom, t * t), 1).fillRect(area.x, area.y + y, area.width, Math.min(BAND, area.height - y));
  }
  // Sterne
  if (state.night > 0.1) {
    for (let i = 0; i < Math.round(area.width / 5); i++) {
      const x = area.x + ((i * 73) % area.width);
      const y = area.y + ((i * 41) % Math.round(area.height * 0.62));
      const twinkle = 0.5 + 0.5 * Math.sin(time * 1.6 + i * 2.3);
      g.fillStyle(0xfff6e0, state.night * (0.3 + 0.6 * twinkle)).fillRect(x, y, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1);
    }
  }
  // Mond bzw. Sonne
  const cx = area.x + area.width * 0.72;
  const cy = area.y + area.height * (0.62 - 0.4 * state.light);
  if (state.night > 0.02) {
    g.fillStyle(0xfdf3d0, 0.12 * state.night).fillCircle(cx, cy, 17);
    g.fillStyle(0xfdf3d0, state.night).fillCircle(cx, cy, 9);
    g.fillStyle(0xd9cfae, state.night).fillCircle(cx - 3, cy - 2, 2).fillCircle(cx + 3, cy + 3, 1.5);
  } else {
    g.fillStyle(0xffe08a, 0.2).fillCircle(cx, cy, 24);
    g.fillStyle(0xffe9b0, 1).fillCircle(cx, cy, 11);
  }
}

export function drawHills(g: Phaser.GameObjects.Graphics, area: Area, state: SkyState): void {
  const base = area.y + area.height;
  const hills = (color: number, height: number, wave: number, shift: number) => {
    for (let x = 0; x < area.width; x += 2) {
      const h = height + Math.sin((x + shift) / wave) * height * 0.35 + Math.sin((x + shift) / (wave * 0.37)) * height * 0.12;
      g.fillStyle(color, 1).fillRect(area.x + x, Math.round(base - h), 2, Math.round(h));
    }
  };
  hills(state.hillFar, area.height * 0.32, 34, 20);
  hills(state.hill, area.height * 0.2, 22, 90);
  // Dorf mit erleuchteten Fenstern
  for (let i = 0; i < 4; i++) {
    const x = area.x + Math.round(area.width * (0.12 + i * 0.2));
    const y = Math.round(base - area.height * 0.2 - (i % 2) * 4);
    g.fillStyle(mix(state.hill, 0x000000, 0.35), 1).fillRect(x, y, 13, 10).fillTriangle(x - 2, y, x + 15, y, x + 6, y - 7);
    g.fillStyle(0xffd27a, 0.25 + 0.75 * state.night).fillRect(x + 3, y + 3, 2, 3).fillRect(x + 8, y + 3, 2, 3);
  }
}
