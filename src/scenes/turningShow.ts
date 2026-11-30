import type * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { PARTICLE_SHARE } from '../core/settings';
import { settings } from '../ui/settingsStore';

/**
 * Schauwerk fürs Menü: Im Maschinenfenster entsteht aus einer Messingstange immer wieder ein
 * Stufenbolzen. Schruppen, abstechen, das Teil fällt, die Stange wird nachgeschoben. Im Futter
 * bleibt die Stange immer so dick, wie sie ist. Reine Deko.
 */

const c = toColorNumber;
const PX = 2;

interface Drop {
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

type Stage = 'schnitt' | 'rueck' | 'wechsel' | 'stechen' | 'fallen' | 'schieben' | 'pause';

/** Längsschnitte: Radius (Anteil der Stange) und wie weit sie reichen (Anteil der freien Länge, vom Ende aus) */
const CUTS = [
  { r: 0.86, reach: 0.8 },
  { r: 0.72, reach: 0.62 },
  { r: 0.58, reach: 0.62 },
  { r: 0.44, reach: 0.34 },
] as const;
/** Hier wird abgestochen (Anteil der freien Länge, vom Ende aus) */
const PART_OFF = 0.86;
const BLADE = 4;

export class TurningShow {
  private time = 0;
  private spin = 0;
  private speed = 1;
  private stage: Stage = 'schnitt';
  private cut = 0;
  /** Lage der Schneide: x von links, Abstand zur Achse */
  private tip = { x: 0, r: 0 };
  /** Radius der Stange je Bildspalte zwischen Futter und freiem Ende */
  private profile: Float32Array;
  private fallen: { radii: Float32Array; x: number; y: number; vy: number; age: number } | null = null;
  private drops: Drop[] = [];
  private spawn = 0;
  private wait = 0;
  /** Stangenende beim Nachschieben (Spalte) */
  private fed = 0;

  private readonly axis: number;
  private readonly jaw: number;
  private readonly end: number;
  private readonly radius: number;

  constructor(private readonly area: Area) {
    const a = area;
    this.axis = Math.round(a.y + a.height * 0.42);
    // vorderes Ende der Backen: links davon wird nie geschnitten
    this.jaw = a.x + Math.round(a.width * 0.25);
    this.end = a.x + Math.round(a.width * 0.72);
    this.radius = Math.round(a.height * 0.23);
    this.profile = new Float32Array(this.end - this.jaw).fill(this.radius);
    this.home();
  }

  private get length(): number {
    return this.end - this.jaw;
  }

  private home(): void {
    this.tip = { x: this.end + 14, r: this.radius + 12 };
  }

  /** Schneide mit Geschwindigkeit v (Pixel je Sekunde) zum Ziel; true = angekommen */
  private move(x: number, r: number, v: number, dt: number): boolean {
    const dx = x - this.tip.x;
    const dr = r - this.tip.r;
    const d = Math.hypot(dx, dr);
    const step = v * dt;
    if (d <= step) {
      this.tip = { x, r };
      return true;
    }
    this.tip.x += (dx / d) * step;
    this.tip.r += (dr / d) * step;
    return false;
  }

  private turnTo(x: number, r: number): void {
    for (let i = Math.max(0, Math.round(x - this.jaw)); i < this.profile.length; i++) if (this.profile[i]! > r) this.profile[i] = r;
  }

  update(dt: number): void {
    this.time += dt;
    const running = this.stage !== 'schieben' && this.stage !== 'pause' && this.stage !== 'fallen';
    this.speed += ((running ? 1 : 0) - this.speed) * Math.min(1, dt * 3);
    this.spin += dt * 14 * this.speed;
    let cutting = false;
    const plan = CUTS[Math.min(this.cut, CUTS.length - 1)]!;
    const r = this.radius * plan.r;
    const stop = this.end - this.length * plan.reach;
    switch (this.stage) {
      case 'schnitt':
        // erst zustellen, dann längs schneiden
        if (Math.abs(this.tip.r - r) > 0.5 && this.tip.x > this.end + 2) this.move(this.tip.x, r, 40, dt);
        else {
          this.tip.r = r;
          if (this.move(stop, r, 15, dt)) this.stage = 'rueck';
          if (this.tip.x < this.end) {
            this.turnTo(this.tip.x, r);
            cutting = true;
          }
        }
        break;
      case 'rueck':
        // erst abheben, dann über der Kontur zurück
        if (this.tip.x < this.end + 1 && this.tip.r < this.radius + 5) this.move(this.tip.x, this.radius + 5, 34, dt);
        else if (this.move(this.end + 10, this.radius + 5, 90, dt)) {
          this.cut++;
          if (this.cut >= CUTS.length) {
            this.stage = 'wechsel';
            this.wait = 0.9;
          } else this.stage = 'schnitt';
        }
        break;
      case 'wechsel':
        this.move(this.end + 14, this.radius + 12, 60, dt);
        this.wait -= dt;
        if (this.wait <= 0) this.stage = 'stechen';
        break;
      case 'stechen': {
        const x = this.end - this.length * PART_OFF;
        if (Math.abs(this.tip.x - x) > 0.5) this.move(x, this.radius + 8, 80, dt);
        else if (this.move(x, 0, 11, dt)) this.partOff(x);
        if (this.tip.r < this.radius && this.stage === 'stechen') {
          cutting = true;
          const from = Math.round(x - this.jaw);
          for (let i = from; i < from + BLADE; i++) if (this.profile[i]! > this.tip.r) this.profile[i] = this.tip.r;
        }
        break;
      }
      case 'fallen':
        if (this.tip.r < this.radius + 11) this.move(this.tip.x, this.radius + 12, 50, dt);
        else if (this.move(this.end + 14, this.radius + 12, 80, dt) && this.speed < 0.05) {
          this.stage = 'schieben';
          this.fed = Math.round(this.length * (1 - PART_OFF));
        }
        break;
      case 'schieben': {
        // die Backen sind offen, die Stange kommt langsam aus dem Futter
        const before = Math.round(this.fed);
        this.fed = Math.min(this.length, this.fed + dt * 34);
        const now = Math.round(this.fed);
        for (let i = 0; i < this.profile.length; i++) this.profile[i] = i < now ? this.radius : 0;
        if (now === before && this.fed >= this.length) {
          this.stage = 'pause';
          this.wait = 0.7;
        }
        break;
      }
      default:
        this.wait -= dt;
        if (this.wait <= 0) {
          this.cut = 0;
          this.home();
          this.stage = 'schnitt';
        }
    }
    const f = this.fallen;
    if (f) {
      f.age += dt;
      f.vy += 240 * dt;
      f.y += f.vy * dt;
      const floor = this.area.y + this.area.height - 8 - Math.max(...f.radii);
      if (f.y > floor) {
        f.y = floor;
        f.vy *= -0.25;
      }
      if (f.age > 2.6) this.fallen = null;
    }
    this.spray(dt, cutting);
  }

  private partOff(x: number): void {
    const from = Math.round(x - this.jaw) + BLADE;
    this.fallen = { radii: this.profile.slice(from), x: this.jaw + from, y: this.axis, vy: 0, age: 0 };
    this.profile.fill(0, Math.round(x - this.jaw));
    this.stage = 'fallen';
  }

  /** Düse oben am Werkzeugblock */
  private nozzle(): { x: number; y: number } {
    return { x: this.tip.x + 15, y: this.axis + this.tip.r + 15 };
  }

  private spray(dt: number, cutting: boolean): void {
    if (cutting) {
      const x = this.tip.x;
      const y = this.axis + this.tip.r;
      this.spawn += dt * 55 * PARTICLE_SHARE[settings.particles];
      while (this.spawn > 1) {
        this.spawn--;
        const wet = Math.random() < 0.4;
        // Späne und Spritzer fliegen von der Schneide weg nach unten rechts
        this.drops.push({
          x, y, vx: 6 + Math.random() * 46, vy: -26 + Math.random() * 50, life: 0.5 + Math.random() * 0.5,
          color: wet ? c(PALETTE.coolant) : Math.random() < 0.5 ? c(PALETTE.brass) : 0xf7e2a0, size: wet ? 1 : 2,
        });
      }
    }
    for (const p of this.drops) {
      p.life -= dt;
      p.vy += 230 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.drops = this.drops.filter((p) => p.life > 0).slice(-140);
    this.wet = cutting;
  }

  private wet = false;

  draw(g: Phaser.GameObjects.Graphics): void {
    const a = this.area;
    const { axis } = this;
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
    for (let i = 0; i < 26; i++) rect(a.x + ((i * 37) % a.width), a.y + a.height - 6 - ((i * 5) % 7), 3, 2, i % 3 === 0 ? 0xd4a73c : 0x9a7426);

    /** schattierter Zylinder */
    const bar = (x0: number, x1: number, r: number, y = axis) => {
      if (r < 0.5) return;
      rect(x0, y - r, x1 - x0, 2 * r, c(PALETTE.brass));
      rect(x0, y - r, x1 - x0, r * 0.35, 0xe9c765);
      rect(x0, y - r * 0.55, x1 - x0, 2, 0xfff3c4, 0.85);
      rect(x0, y + r * 0.35, x1 - x0, r * 0.65, 0xb08a2e);
      rect(x0, y + r * 0.75, x1 - x0, r * 0.25, 0x7d5f1e);
    };
    /** Profil aus Spalten: gleiche Radien zusammenfassen, Schultern dunkel absetzen */
    const shape = (radii: Float32Array, x: number, y: number) => {
      let start = 0;
      for (let i = 1; i <= radii.length; i++) {
        if (i < radii.length && Math.abs(radii[i]! - radii[start]!) < 0.4) continue;
        const r = radii[start]!;
        bar(x + start, x + i, r, y);
        const next = i < radii.length ? radii[i]! : 0;
        if (r > next + 1 && r > 0.5) rect(x + i - 2, y - r, 2, 2 * r, 0xf0d88a);
        start = i;
      }
    };

    // Stange im Futter: immer voller Durchmesser
    bar(a.x, this.jaw, this.radius);
    shape(this.profile, this.jaw, axis);
    // Riefen laufen über das Werkstück, solange sich die Spindel dreht
    if (this.speed > 0.05) {
      for (let i = 0; i < 4; i++) {
        const angle = this.spin * 0.45 + (i * Math.PI) / 2;
        const front = Math.cos(angle);
        if (front <= 0) continue;
        for (let k = 0; k < this.profile.length; k += 4) {
          const r = this.profile[k]!;
          if (r > 2) rect(this.jaw + k, axis + Math.sin(angle) * (r - 1), 4, 2, i % 2 === 0 ? 0xfff6d8 : 0x7d5f1e, 0.35 * front * this.speed);
        }
      }
    }
    if (this.fallen) {
      const f = this.fallen;
      shape(f.radii, f.x, f.y);
    }

    // Futter, davor die umlaufenden Backen
    const chuck = this.jaw - 12;
    rect(a.x, axis - 32, chuck - a.x, 64, 0x6c7883);
    rect(a.x, axis - 32, chuck - a.x, 6, 0x9fb3c8);
    rect(a.x, axis + 24, chuck - a.x, 8, 0x46515a);
    rect(chuck - 4, axis - 28, 4, 56, 0x55616b);
    const grip = this.radius + (this.stage === 'schieben' ? 3 : 0);
    for (const angle of [0, 1, 2].map((i) => this.spin + (i * 2 * Math.PI) / 3).sort((p, q) => Math.cos(p) - Math.cos(q))) {
      const front = Math.cos(angle);
      // Backen sitzen auf dem Umfang der Stange, vorn verdecken sie sie, oben und unten stehen sie über
      const y = axis + Math.sin(angle) * (grip + 4);
      if (front < -0.2) continue;
      const shade = front > 0.5 ? 0xc3ced8 : front > 0 ? 0x9aa6b0 : 0x7b8791;
      rect(chuck, y - 5, 12, 10, shade);
      rect(chuck, y - 5, 12, 2, 0xf0f5fa, 0.6);
      rect(chuck + 10, y - 5, 2, 10, 0x55616b);
    }

    // Werkzeug am Block, der Block hängt am Revolver von unten
    const x = this.tip.x;
    const y = axis + this.tip.r;
    const blade = this.stage === 'stechen' || this.stage === 'fallen' || this.stage === 'schieben' || this.stage === 'pause';
    rect(x + 6, y + 30, 40, 90, 0x39434b);
    rect(x - 2, y + 22, 34, 80, 0x55616b);
    rect(x - 2, y + 22, 34, 3, 0x8794a0);
    if (blade) {
      rect(x, y, BLADE, 24, 0x8794a0);
      rect(x, y, BLADE, 4, c(PALETTE.warnYellow));
    } else {
      rect(x + 3, y + 4, 10, 20, 0x6c7883);
      rect(x + 3, y + 4, 3, 20, 0x9fb3c8);
      rect(x, y, 9, 7, c(PALETTE.warnYellow));
      rect(x, y, 9, 2, 0xfff0b4);
    }
    // Düse am Block und Strahl bis zur Schneide
    const n = this.nozzle();
    rect(n.x, n.y, 5, 9, 0x3f6f8c);
    rect(n.x, n.y, 5, 2, c(PALETTE.coolant));
    if (this.wet) {
      const tx = x + (blade ? BLADE : 4);
      const ty = y + 2;
      for (let i = 0; i < 12; i++) {
        const t = (this.time * 4 + i / 12) % 1;
        rect(n.x + 1 + (tx - n.x - 1) * t, n.y + (ty - n.y) * t - Math.sin(t * Math.PI) * 2, 2, 2, c(PALETTE.coolant), 0.9);
      }
      // was nicht in der Luft bleibt, läuft am Werkzeug herunter
      rect(x + 2, y + 6, 2, 14 + Math.round(Math.sin(this.time * 9) * 3), c(PALETTE.coolant), 0.45);
    }
    for (const p of this.drops) rect(p.x, p.y, p.size + 1, p.size + 1, p.color, Math.min(1, p.life * 2.5));
    // Spiegelung der Scheibe
    g.fillStyle(0xffffff, 0.07).fillTriangle(a.x + a.width * 0.55, a.y, a.x + a.width * 0.8, a.y, a.x + a.width * 0.45, a.y + a.height);
    g.fillStyle(0xffffff, 0.05).fillTriangle(a.x + a.width * 0.85, a.y, a.x + a.width * 0.92, a.y, a.x + a.width * 0.62, a.y + a.height);
  }
}
