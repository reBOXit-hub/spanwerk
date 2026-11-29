import type * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { PARTICLE_SHARE } from '../core/settings';
import { settings } from '../ui/settingsStore';

/** Schauwerk für Menü und Startsequenz: Im Maschinenfenster wird eine Welle gedreht. Reine Deko. */

const c = toColorNumber;
const PX = 2;

interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
  size: number;
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Durchmesser der Schnitte von grob nach fein (Anteil des Rohteils) */
const PASSES = [0.82, 0.66, 0.52] as const;

export class TurningShow {
  private time = 0;
  private spin = 0;
  private pass = 0;
  /** Lage des Werkzeugs: 0 = rechts vor dem Teil, 1 = am Futter */
  private way = 0;
  private back = false;
  private chips: Chip[] = [];
  private spawn = 0;
  private hold = 0;

  constructor(private readonly area: Area) {}

  update(dt: number): void {
    this.time += dt;
    this.spin += dt * 16;
    if (this.hold > 0) {
      this.hold -= dt;
      if (this.hold <= 0) {
        this.pass = 0;
        this.way = 0;
        this.back = false;
      }
    } else if (this.back) {
      this.way -= dt * 1.6;
      if (this.way <= 0) {
        this.way = 0;
        this.back = false;
        this.pass++;
        if (this.pass >= PASSES.length) this.hold = 1.6;
      }
    } else {
      this.way += dt * 0.16;
      if (this.way >= 1) this.back = true;
    }
    const cutting = this.hold <= 0 && !this.back && this.pass < PASSES.length;
    if (cutting) {
      const tip = this.tip();
      this.spawn += dt * 60 * PARTICLE_SHARE[settings.particles];
      while (this.spawn > 1) {
        this.spawn--;
        const hot = Math.random() < 0.12;
        const wet = Math.random() < 0.3;
        this.chips.push({
          x: tip.x, y: tip.y, vx: -10 + Math.random() * 70, vy: -70 + Math.random() * 60, life: 0.5 + Math.random() * 0.5,
          color: hot ? 0xffd27a : wet ? c(PALETTE.coolant) : Math.random() < 0.5 ? c(PALETTE.brass) : 0xf7e2a0, size: hot || wet ? 1 : 2,
        });
      }
    }
    for (const p of this.chips) {
      p.life -= dt;
      p.vy += 230 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.chips = this.chips.filter((p) => p.life > 0).slice(-160);
  }

  private get geometry() {
    const a = this.area;
    const axis = a.y + Math.round(a.height * 0.46);
    const chuck = a.x + Math.round(a.width * 0.2);
    const end = a.x + Math.round(a.width * 0.74);
    return { axis, chuck, end, radius: Math.round(a.height * 0.24) };
  }

  private radiusOf(pass: number): number {
    return this.geometry.radius * (pass <= 0 ? 1 : PASSES[Math.min(PASSES.length, pass) - 1]!);
  }

  private tip(): { x: number; y: number } {
    const g = this.geometry;
    const r = this.hold > 0 ? g.radius * 1.5 : this.back ? this.radiusOf(this.pass) + 8 : this.radiusOf(this.pass + 1);
    return { x: g.end + 12 - this.way * (g.end + 12 - g.chuck - 16), y: g.axis + r };
  }

  draw(g: Phaser.GameObjects.Graphics): void {
    const a = this.area;
    const { axis, chuck, end } = this.geometry;
    const snap = (v: number) => Math.round(v / PX) * PX;
    const rect = (x: number, y: number, w: number, h: number, color: number, alpha = 1) => {
      const x0 = Math.max(a.x, snap(x));
      const y0 = Math.max(a.y, snap(y));
      const x1 = Math.min(a.x + a.width, snap(x + w));
      const y1 = Math.min(a.y + a.height, snap(y + h));
      if (x1 > x0 && y1 > y0) g.fillStyle(color, alpha).fillRect(x0, y0, x1 - x0, y1 - y0);
    };
    rect(a.x, a.y, a.width, a.height, 0x2b373d);
    rect(a.x, a.y, a.width, 8, 0x39474e);
    rect(a.x, a.y + a.height - 14, a.width, 14, 0x1a2226);
    // Späne am Boden
    for (let i = 0; i < 26; i++) rect(a.x + ((i * 37) % a.width), a.y + a.height - 6 - ((i * 5) % 7), 3, 2, i % 3 === 0 ? 0xd4a73c : 0x9a7426);
    // Werkstück
    const now = this.radiusOf(this.pass);
    const next = this.radiusOf(this.pass + 1);
    const tip = this.tip();
    const cut = this.hold > 0 ? chuck : this.back ? chuck + 16 : Math.max(chuck + 16, tip.x);
    const bar = (x0: number, x1: number, r: number) => {
      rect(x0, axis - r, x1 - x0, 2 * r, c(PALETTE.brass));
      rect(x0, axis - r, x1 - x0, r * 0.3, 0xf7e2a0);
      rect(x0, axis - r * 0.45, x1 - x0, 2, 0xfff3c4, 0.7);
      rect(x0, axis + r * 0.5, x1 - x0, r * 0.5, 0x9a7426);
    };
    if (this.hold > 0) {
      bar(chuck + 10, end, this.radiusOf(PASSES.length));
    } else {
      bar(chuck + 10, Math.min(end, cut), now);
      if (cut < end) bar(Math.max(chuck + 10, cut), end, next);
    }
    // Glanzstreifen laufen über das Teil
    for (let i = 0; i < 3; i++) {
      const y = axis + Math.sin(this.spin * 0.7 + i * 2.1) * next;
      rect(chuck + 12, y, end - chuck - 14, 2, 0xfff6d8, 0.25 + 0.2 * Math.cos(this.spin * 0.7 + i * 2.1));
    }
    // Futter
    rect(a.x, axis - 34, chuck - a.x, 68, 0x6c7883);
    rect(a.x, axis - 34, chuck - a.x, 6, 0x9fb3c8);
    rect(a.x, axis + 26, chuck - a.x, 8, 0x46515a);
    rect(chuck - 4, axis - 30, 6, 60, 0x55616b);
    for (let i = 0; i < 3; i++) {
      const angle = this.spin + (i * 2 * Math.PI) / 3;
      const y = axis + Math.sin(angle) * 22;
      const front = Math.cos(angle);
      rect(chuck - 2, y - 6, 16, 12, front > 0 ? 0xc3ced8 : 0x7b8791);
      rect(chuck - 2, y - 6, 16, 2, front > 0 ? 0xf0f5fa : 0x9aa6b0);
    }
    // Werkzeug mit Revolver
    rect(tip.x + 4, tip.y + 2, 10, 60, 0x55616b);
    rect(tip.x + 4, tip.y + 2, 3, 60, 0x8794a0);
    rect(tip.x - 6, tip.y + 26, 46, 60, 0x46515a);
    rect(tip.x - 6, tip.y + 26, 46, 4, 0x7b8791);
    rect(tip.x, tip.y, 8, 6, c(PALETTE.warnYellow));
    rect(tip.x, tip.y, 8, 2, 0xfff0b4);
    // Kühlmittel
    const cutting = this.hold <= 0 && !this.back;
    if (cutting) {
      for (let i = 0; i < 9; i++) {
        const t = ((this.time * 2.4 + i / 9) % 1 + 1) % 1;
        rect(tip.x + 34 - t * 34, a.y + 8 + (tip.y - a.y - 8) * t * t, 3, 4, c(PALETTE.coolant), 0.8);
      }
    }
    for (const p of this.chips) rect(p.x, p.y, p.size + 1, p.size + 1, p.color, Math.min(1, p.life * 2.5));
    // Spiegelung der Scheibe
    g.fillStyle(0xffffff, 0.07).fillTriangle(a.x + a.width * 0.55, a.y, a.x + a.width * 0.8, a.y, a.x + a.width * 0.45, a.y + a.height);
    g.fillStyle(0xffffff, 0.05).fillTriangle(a.x + a.width * 0.85, a.y, a.x + a.width * 0.92, a.y, a.x + a.width * 0.62, a.y + a.height);
  }
}
