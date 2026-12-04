import * as Phaser from 'phaser';
import { catKey } from '../art/characterSprites';
import { heinzKey } from '../art/heinzSprites';
import { PALETTE, toColorNumber } from '../art/palette';
import { BIG_LATHE, LOGO, LOGO_SHINE } from '../art/titleSprites';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/scaling';
import { PARTICLE_SHARE } from '../core/settings';
import { audio } from '../audio/director';
import { el } from '../ui/dom';
import { Menu, MENU_CSS } from '../ui/menu';
import { moveFocus } from '../ui/playSession';
import { settings } from '../ui/settingsStore';
import { FONT, THEME_CSS } from '../ui/theme';
import { loadInto, startNewInto } from './flow';
import { drawHills, drawSky, skyAt } from './skyShow';
import { TurningShow } from './turningShow';

/**
 * Hauptmenü: Abend in der Werkstatt. Die Maschine dreht, Heinz trinkt Kaffee, die Katze döst,
 * und ein Drehmeißel dreht den Schriftzug frei. Das Menü selbst ist HTML (ui/menu.ts).
 */
const c = toColorNumber;
const FLOOR = 296;
const WINDOW = { x: 452, y: 34, width: 150, height: 82 } as const;
const LATHE = { x: 318, y: FLOOR - BIG_LATHE.height * 2 + 16 } as const;
const LOGO_AT = { x: 22, y: 18 } as const;
/** So lange braucht der Meißel für den Schriftzug (s) */
const REVEAL = 1.9;
const FLOOR_Y = 268;

const CSS = `
.tm-root { position:absolute; left:0; top:0; width:640px; height:360px; transform-origin:0 0; pointer-events:none; font-family:${FONT}; user-select:none; -webkit-font-smoothing:antialiased; }
.tm-sub { position:absolute; left:28px; top:68px; color:#f3e3bd; font-size:11px; line-height:14px; letter-spacing:2px; text-shadow:0 1px 0 #14110f, 0 0 6px #14110f; }
.tm-menu { position:absolute; left:28px; top:92px; --mn-height:250px; }
.tm-version { position:absolute; right:6px; bottom:3px; color:#b08a5e; font-size:8px; line-height:10px; text-shadow:0 1px 0 #14110f; }
.tm-hint { position:absolute; left:28px; bottom:3px; color:#b08a5e; font-size:8px; line-height:10px; text-shadow:0 1px 0 #14110f; }
.tm-start { position:absolute; inset:0; display:flex; align-items:flex-end; justify-content:center; padding-bottom:58px; pointer-events:auto; cursor:pointer; background:linear-gradient(180deg, #14110f99, #14110fcc); }
.tm-start span { padding:5px 16px; color:#fff7dd; font-size:14px; line-height:18px; font-weight:600; letter-spacing:1px; background:linear-gradient(180deg, #6a4429, #3a2416); border:1px solid #1d120a; border-radius:4px; box-shadow:inset 0 1px 0 #a9744a, 0 2px 6px #000000b3; animation:tm-pulse 1.8s ease-in-out infinite; }
.tm-start.calm span { animation:none; }
@keyframes tm-pulse { 50% { opacity:0.55; } }
.tm-fade { position:absolute; inset:0; background:#14110f; pointer-events:none; animation:tm-fade 700ms ease-out forwards; }
@keyframes tm-fade { to { opacity:0; } }
`;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  kind: 'staub' | 'dampf' | 'note';
}

export class TitleScene extends Phaser.Scene {
  private root: HTMLElement | null = null;
  private style: HTMLStyleElement | null = null;
  private menu: Menu | null = null;
  private time0 = 0;
  private clock = 0;
  private lastFrame = 0;
  private overlayKey = '';
  private sky!: Phaser.GameObjects.Graphics;
  private machine!: Phaser.GameObjects.Graphics;
  private light!: Phaser.GameObjects.Graphics;
  private fx!: Phaser.GameObjects.Graphics;
  private logo!: Phaser.GameObjects.Image;
  private shine!: Phaser.GameObjects.Image;
  private lamps: Phaser.GameObjects.Image[] = [];
  private clouds: { image: Phaser.GameObjects.Image; speed: number; mask: number }[] = [];
  private cat!: Phaser.GameObjects.Image;
  private heinz!: Phaser.GameObjects.Image;
  private show!: TurningShow;
  private sparks: Spark[] = [];
  private motes: Mote[] = [];
  private moteSpawn = 0;
  private catWay = 0;
  private heinzX = 300;
  private heinzGoal = 300;
  private heinzRest = 2;
  private layers: { object: { x: number; y: number }; x: number; y: number; depth: number }[] = [];
  private look = { x: 0, y: 0 };
  private drift = { x: 0, y: 0 };

  constructor() {
    super('Title');
  }

  create(): void {
    this.time0 = performance.now();
    this.lastFrame = this.time0;
    this.clock = 0;
    this.gate = null;
    this.overlayKey = '';
    this.lamps = [];
    this.clouds = [];
    this.sparks = [];
    this.motes = [];
    this.layers = [];
    this.heinzX = 296;
    this.heinzGoal = 296;
    this.cameras.main.setBackgroundColor(PALETTE.night);
    this.buildScene();
    this.buildMenu();
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.look = { x: p.x / GAME_WIDTH - 0.5, y: p.y / GAME_HEIGHT - 0.5 };
    });
    window.addEventListener('keydown', this.onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', this.onKey);
      this.root?.remove();
      this.style?.remove();
      this.root = null;
      this.style = null;
      this.menu?.destroy();
      this.menu = null;
    });
  }

  // ------------------------------------------------------------ Kulisse

  private layer<T extends { x: number; y: number }>(object: T, depth: number): T {
    this.layers.push({ object, x: object.x, y: object.y, depth });
    return object;
  }

  private buildScene(): void {
    // Himmel hinter dem Fenster, davor die Wand mit Fensterausschnitt
    this.sky = this.add.graphics();
    for (let i = 0; i < 3; i++) {
      const image = this.add.image(WINDOW.x + 30 + i * 60, WINDOW.y + 14 + i * 12, `title-cloud-${i}`).setAlpha(0.5);
      this.clouds.push({ image, speed: 3 + i * 1.7, mask: 0 });
    }
    const wall = this.add.graphics();
    this.brick(wall);
    this.layer(wall, 2);
    // Fensterrahmen
    const frame = this.add.graphics();
    const w = WINDOW;
    frame.fillStyle(c('#2b1a0e'), 1).fillRect(w.x - 8, w.y - 8, w.width + 16, 8).fillRect(w.x - 8, w.y + w.height, w.width + 16, 8).fillRect(w.x - 8, w.y, 8, w.height).fillRect(w.x + w.width, w.y, 8, w.height);
    frame.fillStyle(c(PALETTE.wood), 1).fillRect(w.x - 6, w.y - 6, w.width + 12, 4).fillRect(w.x - 6, w.y + w.height + 2, w.width + 12, 4).fillRect(w.x - 6, w.y, 4, w.height).fillRect(w.x + w.width + 2, w.y, 4, w.height);
    frame.fillStyle(c(PALETTE.woodDark), 1);
    for (const fx of [1 / 3, 2 / 3]) frame.fillRect(Math.round(w.x + w.width * fx) - 2, w.y, 4, w.height);
    frame.fillRect(w.x, w.y + w.height / 2 - 2, w.width, 4);
    frame.fillStyle(c(PALETTE.woodLight), 1).fillRect(w.x - 12, w.y + w.height + 8, w.width + 24, 5);
    this.layer(frame, 2);
    // Blumen am Fenster, Poster, Regalbrett mit Werkzeug
    this.layer(this.add.image(w.x + 24, w.y + w.height + 8, 'ws-blumen').setOrigin(0.5, 1).setScale(2), 2);
    this.layer(this.add.image(394, 70, 'ws-poster').setScale(2), 2);
    const shelf = this.add.graphics();
    shelf.fillStyle(c(PALETTE.woodDark), 1).fillRect(236, 132, 70, 5).fillRect(242, 137, 4, 8).fillRect(296, 137, 4, 8);
    shelf.fillStyle(c(PALETTE.woodLight), 1).fillRect(236, 131, 70, 2);
    this.layer(shelf, 2);
    this.layer(this.add.image(252, 131, 'ws-radio').setOrigin(0.5, 1).setScale(2), 2);
    this.layer(this.add.image(286, 131, 'sprite-turning-tool').setOrigin(0.5, 1).setScale(2), 2);
    // Boden: Dielen
    const floor = this.add.graphics();
    floor.fillStyle(c('#4a3322'), 1).fillRect(-10, FLOOR_Y, GAME_WIDTH + 20, GAME_HEIGHT - FLOOR_Y + 10);
    for (let i = 0; i < 9; i++) {
      const y = FLOOR_Y + Math.round(i * i * 1.25);
      floor.fillStyle(c('#2e1e13'), 1).fillRect(-10, y, GAME_WIDTH + 20, 2);
      floor.fillStyle(c('#5f432d'), 1).fillRect(-10, y + 2, GAME_WIDTH + 20, 1);
      for (let x = (i % 2) * 70 - 20; x < GAME_WIDTH; x += 140 + i * 12) floor.fillStyle(c('#2e1e13'), 1).fillRect(x, y, 2, 6 + i * 2);
    }
    floor.fillStyle(c('#2b1a0e'), 1).fillRect(-10, FLOOR_Y - 8, GAME_WIDTH + 20, 8);
    floor.fillStyle(c('#6a4429'), 1).fillRect(-10, FLOOR_Y - 8, GAME_WIDTH + 20, 2);
    // Maschine mit laufendem Innenleben
    this.add.image(LATHE.x, LATHE.y, BIG_LATHE.key).setOrigin(0, 0).setScale(2);
    // die Maschine steht fest auf dem Boden, nur die Wand dahinter folgt der Maus
    this.machine = this.add.graphics();
    const win = BIG_LATHE.window;
    this.show = new TurningShow({ x: LATHE.x + win.x * 2, y: LATHE.y + win.y * 2, width: win.width * 2, height: win.height * 2 });
    // Fass, Kisten, Werkzeugwagen
    this.add.image(628, FLOOR + 22, 'ws-wagen').setOrigin(1, 1).setScale(3);
    this.add.image(302, FLOOR + 8, 'ws-fass').setOrigin(1, 1).setScale(2);
    this.heinz = this.add.image(this.heinzX, FLOOR + 34, heinzKey('down', 0)).setOrigin(0.5, 1).setScale(3);
    this.cat = this.add.image(560, FLOOR + 44, catKey('sleepA')).setOrigin(0.5, 1).setScale(3);
    // Lampen und Licht
    for (const x of [300, 420, 560]) this.lamps.push(this.add.image(x, -6, 'ws-lampe').setOrigin(0.5, 0).setScale(3));
    this.light = this.add.graphics();
    this.fx = this.add.graphics();
    // Dunkler Verlauf links, damit das Menü gut lesbar ist
    const shade = this.add.graphics();
    for (let i = 0; i < 16; i++) shade.fillStyle(c(PALETTE.night), 0.052).fillRect(0, 0, 330 - i * 14, GAME_HEIGHT);
    for (let i = 0; i < 8; i++) shade.fillStyle(c(PALETTE.night), 0.06).fillRect(0, GAME_HEIGHT - 20 + i * 2, GAME_WIDTH, 20);
    this.logo = this.add.image(LOGO_AT.x, LOGO_AT.y, LOGO.key).setOrigin(0, 0);
    this.logo.setCrop(0, 0, 0, LOGO.height);
    this.shine = this.add.image(LOGO_AT.x, LOGO_AT.y, LOGO_SHINE).setOrigin(0, 0).setAlpha(0.65);
    this.shine.setCrop(0, 0, 0, LOGO.height);
  }

  /** Ziegelwand rund ums Fenster */
  private brick(g: Phaser.GameObjects.Graphics): void {
    const w = WINDOW;
    const part = (x: number, y: number, width: number, height: number) => {
      const tile = this.add.tileSprite(x, y, width, height, 'title-bricks').setOrigin(0, 0);
      tile.tileScaleX = 2;
      tile.tileScaleY = 2;
      tile.tilePositionX = x / 2;
      tile.tilePositionY = y / 2;
      tile.setTint(0xb8a89c);
      this.layer(tile, 2);
    };
    part(-16, -8, w.x + 16, FLOOR_Y + 8);
    part(w.x, -8, w.width, w.y + 8);
    part(w.x, w.y + w.height, w.width, FLOOR_Y - w.y - w.height);
    part(w.x + w.width, -8, GAME_WIDTH - w.x - w.width + 16, FLOOR_Y + 8);
    g.fillStyle(0x14110f, 0.25).fillRect(-10, -8, GAME_WIDTH + 20, 14);
  }

  // ------------------------------------------------------------ Menü

  private buildMenu(): void {
    const parent = this.game.canvas.parentElement;
    if (!parent) throw new Error('Canvas hat kein Elternelement.');
    this.style = el('style');
    this.style.textContent = THEME_CSS + MENU_CSS + CSS;
    document.head.append(this.style);
    this.root = el('div', 'tm-root');
    const holder = el('div', 'tm-menu');
    const busy = { now: false };
    const once = (action: () => Promise<void>) => {
      if (busy.now) return;
      busy.now = true;
      void action().finally(() => {
        busy.now = false;
      });
    };
    this.menu = new Menu(
      {
        game: null,
        close: () => {},
        startNew: (setup) => once(() => startNewInto(this.game, setup)),
        load: (save) => once(() => loadInto(this.game, save)),
        toTitle: () => {},
        startLesson: () => {},
        stopTutorial: () => {},
        setHelp: () => {},
      },
      'haupt',
    );
    holder.append(this.menu.element);
    this.root.append(el('div', 'tm-sub', 'DIE CNC-WERKSTATT'), holder, el('div', 'tm-hint', 'Pfeiltasten und Enter oder Maus'), el('div', 'tm-version', 'M7 · v0.7.0'), el('div', 'tm-fade'));
    if (!audio.unlocked) this.askToStart();
    parent.append(this.root);
    this.syncOverlay();
  }

  /** Browser erlauben Ton erst nach einer Eingabe: einmal klicken oder eine Taste drücken. */
  private askToStart(): void {
    const start = el('div', settings.lessFlashing ? 'tm-start calm' : 'tm-start');
    start.append(el('span', undefined, 'Klicken zum Starten'));
    const go = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      audio.unlock();
      this.clock = 0;
      this.gate = null;
      start.remove();
    };
    start.addEventListener('click', go);
    this.gate = go;
    this.root!.append(start);
  }

  private gate: ((event: Event) => void) | null = null;

  private readonly onKey = (event: KeyboardEvent): void => {
    if (!this.menu) return;
    if (this.gate) {
      this.gate(event);
      return;
    }
    const typing = event.target instanceof HTMLInputElement;
    if (event.key === 'Escape') {
      if (this.menu.back()) event.preventDefault();
    } else if (!typing && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      moveFocus(this.menu.element, event.key === 'ArrowDown' ? 1 : -1);
    }
  };

  private syncOverlay(): void {
    const canvas = this.game.canvas;
    const zoom = this.scale.zoom;
    const key = `${canvas.offsetLeft},${canvas.offsetTop},${zoom}`;
    if (key === this.overlayKey || !this.root) return;
    this.overlayKey = key;
    Object.assign(this.root.style, { left: `${canvas.offsetLeft}px`, top: `${canvas.offsetTop}px`, transform: `scale(${zoom})` });
  }

  // ------------------------------------------------------------ Ablauf

  override update(): void {
    this.syncOverlay();
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.clock += dt;
    this.parallax(dt);
    this.drawWindow();
    this.drawMachine(dt);
    this.drawLight();
    this.walkHeinz(dt);
    this.restCat(dt);
    this.drawFx(dt);
    // der Schriftzug wird erst nach dem Start freigedreht
    if (!this.gate) this.turnLogo(dt);
  }

  /** Die Kulisse folgt der Maus ein paar Pixel weit */
  private parallax(dt: number): void {
    const ease = Math.min(1, dt * 3);
    this.drift.x += (this.look.x - this.drift.x) * ease;
    this.drift.y += (this.look.y - this.drift.y) * ease;
    // ganze Pixel für alle gemeinsam, sonst zittern die Teile gegeneinander
    for (const l of this.layers) {
      l.object.x = l.x - Math.round(this.drift.x * l.depth * 1.6);
      l.object.y = l.y - Math.round(this.drift.y * l.depth * 0.8);
    }
  }

  private drawWindow(): void {
    const g = this.sky;
    g.clear();
    const w = WINDOW;
    const area = { x: w.x - 12, y: w.y - 8, width: w.width + 24, height: w.height + 16 };
    const state = skyAt(0.62 + 0.34 * Math.sin(this.clock / 22));
    drawSky(g, area, state, this.clock);
    drawHills(g, area, state);
    for (const cloud of this.clouds) {
      cloud.image.x += cloud.speed * 0.016;
      if (cloud.image.x > w.x + w.width + 60) cloud.image.x = w.x - 60;
      cloud.image.setTint(state.cloud).setAlpha(0.35 + 0.3 * (1 - state.night));
    }
  }

  private drawMachine(dt: number): void {
    const g = this.machine;
    g.clear();
    this.show.update(dt);
    this.show.draw(g);
    // Bildschirm
    const s = BIG_LATHE.screen;
    const sx = LATHE.x + s.x * 2;
    const sy = LATHE.y + s.y * 2;
    g.fillStyle(c(PALETTE.screenBg), 1).fillRect(sx, sy, s.width * 2, s.height * 2);
    g.fillStyle(c(PALETTE.screenLine), 1).fillRect(sx, sy, s.width * 2, 4);
    for (let i = 0; i < 4; i++) {
      const on = i === Math.floor(this.clock * 0.5) % 4;
      g.fillStyle(c(on ? PALETTE.coolant : PALETTE.screenDim), on ? 1 : 0.6).fillRect(sx + 3, sy + 8 + i * 5, 14 + ((i * 7) % 12), 2);
    }
    const wave = Math.sin(this.clock * 3);
    g.fillStyle(c(PALETTE.warnYellow), 1).fillRect(sx + 30, sy + 16 + Math.round(wave * 4), 10, 2);
    // Signalleuchte grün
    const lx = LATHE.x + BIG_LATHE.lamp.x * 2;
    const ly = LATHE.y + BIG_LATHE.lamp.y * 2;
    const colors = ['#5a2420', '#5c4a18', PALETTE.ok];
    colors.forEach((color, i) => g.fillStyle(c(color), 1).fillRect(lx + 1, ly + 2 + i * 5, 9, 4));
    g.fillStyle(c(PALETTE.ok), 0.16 + 0.06 * Math.sin(this.clock * 2)).fillCircle(lx + 5, ly + 14, 16);
  }

  private drawLight(): void {
    const g = this.light;
    g.clear();
    this.lamps.forEach((lamp, i) => {
      const swing = settings.shake ? Math.sin(this.clock * 0.9 + i * 1.7) * 0.03 : 0;
      lamp.setRotation(swing);
      if (!settings.lightEffects) return;
      const flicker = i === 1 && !settings.lessFlashing && Math.sin(this.clock * 7) > 0.985 ? 0.4 : 1;
      const x = lamp.x - swing * 60;
      const top = 22;
      const spread = 78;
      for (let k = 0; k < 3; k++) {
        const s = spread * (1 - k * 0.24);
        g.fillStyle(0xffe1a0, 0.035 * flicker).fillTriangle(x - 10, top, x + 10, top, x + s, FLOOR).fillTriangle(x - 10, top, x + s, FLOOR, x - s, FLOOR);
      }
      g.fillStyle(0xfff4cf, 0.5 * flicker).fillCircle(x, top, 5);
      g.fillStyle(0xffe1a0, 0.1 * flicker).fillEllipse(x, FLOOR + 22, spread * 1.7, 26);
    });
  }

  private walkHeinz(dt: number): void {
    this.heinzRest -= dt;
    const way = this.heinzGoal - this.heinzX;
    if (Math.abs(way) > 1) {
      this.heinzX += Math.sign(way) * Math.min(Math.abs(way), dt * 26);
      const frame = (1 + Math.floor(this.clock * 6)) % 4;
      this.heinz.setTexture(heinzKey(way > 0 ? 'right' : 'left', frame));
      this.heinzRest = 3 + Math.random() * 4;
    } else {
      this.heinz.setTexture(heinzKey(this.heinzX > 420 ? 'up' : 'down', 0));
      if (this.heinzRest <= 0) this.heinzGoal = 270 + Math.random() * 250;
      // Dampf vom Kaffee
      if (Math.random() < dt * 5 * PARTICLE_SHARE[settings.particles]) this.motes.push({ kind: 'dampf', x: this.heinzX + 18, y: FLOOR - 26, vx: 2, vy: -13, age: 0, life: 1.5 });
    }
    this.heinz.x = Math.round(this.heinzX);
  }

  private restCat(dt: number): void {
    this.catWay += dt;
    const t = this.catWay % 26;
    if (t < 16) this.cat.setTexture(catKey(Math.floor(this.clock * 0.8) % 2 === 0 ? 'sleepA' : 'sleepB'));
    else if (t < 20) this.cat.setTexture(catKey('sit'));
    else {
      const step = t < 23 ? -1 : 1;
      this.cat.setTexture(catKey(Math.floor(this.clock * 6) % 2 === 0 ? 'walkA' : 'walkB')).setFlipX(step < 0);
      this.cat.x += step * dt * 24;
    }
  }

  private drawFx(dt: number): void {
    const g = this.fx;
    g.clear();
    const share = PARTICLE_SHARE[settings.particles];
    this.moteSpawn += dt * share;
    while (this.moteSpawn > 0.09) {
      this.moteSpawn -= 0.09;
      this.motes.push({ kind: 'staub', x: 230 + Math.random() * 400, y: 60 + Math.random() * 200, vx: (Math.random() - 0.5) * 8, vy: -3 - Math.random() * 5, age: 0, life: 4 + Math.random() * 3 });
      if (Math.random() < 0.08) this.motes.push({ kind: 'note', x: 252, y: 104, vx: (Math.random() - 0.5) * 14, vy: -20, age: 0, life: 2 });
    }
    this.motes = this.motes.filter((m) => m.age < m.life).slice(-140);
    for (const m of this.motes) {
      m.age += dt;
      m.x += m.vx * dt + Math.sin(m.age * 2) * 0.1;
      m.y += m.vy * dt;
      const t = m.age / m.life;
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      if (m.kind === 'staub') g.fillStyle(0xfff2cf, 0.55 * Math.sin(Math.PI * t)).fillRect(x, y, 1, 1);
      else if (m.kind === 'dampf') g.fillStyle(0xffffff, 0.22 * (1 - t)).fillCircle(x, y, 2 + t * 4);
      else g.fillStyle(c(PALETTE.warnYellow), 1 - t).fillRect(x, y, 3, 3).fillRect(x + 2, y - 7, 1, 8).fillRect(x + 2, y - 7, 3, 2);
    }
    this.sparks = this.sparks.filter((s) => s.life > 0);
    for (const s of this.sparks) {
      s.life -= dt;
      s.vy += 260 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      g.fillStyle(s.color, Math.min(1, s.life * 2)).fillRect(Math.round(s.x), Math.round(s.y), 2, 2);
    }
  }

  /** Ein Drehmeißel fährt entlang und dreht den Schriftzug frei; danach läuft ab und zu ein Glanz darüber. */
  private turnLogo(dt: number): void {
    const t = Math.min(1, this.clock / REVEAL);
    const edge = Math.round(LOGO.width * t);
    this.logo.setCrop(0, 0, edge, LOGO.height);
    if (t < 1) {
      const g = this.fx;
      const x = LOGO_AT.x + edge;
      const y = LOGO_AT.y + LOGO.height - 4;
      g.fillStyle(0xfff6d8, 0.9).fillRect(x - 1, LOGO_AT.y + 2, 2, LOGO.height - 6);
      g.fillStyle(c(PALETTE.warnYellow), 1).fillTriangle(x - 2, y, x + 10, y + 4, x + 2, y + 12);
      g.fillStyle(c(PALETTE.machineGrey), 1).fillRect(x + 2, y + 6, 10, 26);
      g.fillStyle(c(PALETTE.steel), 1).fillRect(x + 2, y + 6, 3, 26);
      for (let i = 0; i < Math.ceil(dt * 240 * PARTICLE_SHARE[settings.particles]); i++) {
        this.sparks.push({ x, y: LOGO_AT.y + 8 + Math.random() * (LOGO.height - 12), vx: 20 + Math.random() * 120, vy: -90 + Math.random() * 90, life: 0.4 + Math.random() * 0.5, color: Math.random() < 0.6 ? 0xf2c230 : 0xfff0b4 });
      }
      return;
    }
    const s = (this.clock - REVEAL) % 6;
    const pos = Math.round((s / 1.1) * (LOGO.width + 30)) - 30;
    if (s < 1.1 && !settings.lessFlashing) this.shine.setCrop(Math.max(0, pos), 0, Math.max(0, Math.min(22, LOGO.width - pos, pos + 22)), LOGO.height).setVisible(true);
    else this.shine.setVisible(false);
  }
}
