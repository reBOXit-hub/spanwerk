import * as Phaser from 'phaser';
import { playerKey } from '../art/characterSprites';
import { heinzKey, PORTRAIT_SIZE } from '../art/heinzSprites';
import { PALETTE, toColorNumber } from '../art/palette';
import { BIG_LATHE, GARAGE_FRONT } from '../art/titleSprites';
import type { Game } from '../core/game';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/scaling';
import { TEXT_RATE } from '../core/settings';
import type { HeinzMood } from '../core/tutorialState';
import { INTRO, type IntroLine, type IntroStage } from '../data/intro';
import { el } from '../ui/dom';
import { settings } from '../ui/settingsStore';
import { FONT, keycap, keycapPressed, THEME_CSS } from '../ui/theme';
import { drawFace } from '../ui/tutorialOverlay';
import { afterIntro } from './flow';
import { drawHills, drawSky, skyAt } from './skyShow';

/** Startsequenz: Brief des Großonkels, Morgen vor der Garage, Heinz, das Tor, die alte Maschine. */

const c = toColorNumber;
const GROUND = 216;
const GARAGE = { x: 250, y: GROUND - GARAGE_FRONT.height * 2 + 6 } as const;

const CSS = `
.in-root { position:absolute; left:0; top:0; width:640px; height:360px; transform-origin:0 0; pointer-events:none; font-family:${FONT}; user-select:none; color:${PALETTE.night}; font-size:11px; line-height:15px; -webkit-font-smoothing:antialiased; }
.in-root * { box-sizing:border-box; }
.in-bar { position:absolute; left:0; right:0; height:26px; background:#0b0908; transition:height 400ms; }
.in-bar.top { top:0; } .in-bar.bottom { bottom:0; height:30px; }
.in-box { position:absolute; left:60px; bottom:38px; width:520px; min-height:64px; display:flex; gap:10px; padding:8px 12px 8px 8px; background:#fffaf0; border:2px solid #4a2f1d; border-radius:6px; box-shadow:0 0 0 2px #8a5a34, 0 8px 22px #000000b3; pointer-events:auto; cursor:pointer; }
.in-box[hidden], .in-letter[hidden] { display:none; }
.in-face { flex:none; width:80px; text-align:center; font-size:9px; line-height:11px; color:#6a5138; font-weight:bold; }
.in-face canvas { display:block; width:80px; height:80px; margin-top:-34px; image-rendering:pixelated; border-radius:6px; background:linear-gradient(180deg, #a9c3d3, #dfe8e6); box-shadow:inset 0 0 0 2px #4a2f1d; }
.in-box.noface .in-face { display:none; }
.in-next { position:absolute; right:10px; bottom:4px; color:#b8862b; font-size:10px; animation:in-blink 0.9s ease-in-out infinite; }
@keyframes in-blink { 50% { opacity:0.2; } }
.in-letter { position:absolute; left:124px; top:34px; width:392px; padding:18px 28px 14px; color:#3a2a1c; background:linear-gradient(180deg, #fbf2da, #f0e0b8); border-radius:2px; box-shadow:0 14px 34px #000000cc, inset 0 0 40px #c9a86a55; transform:rotate(-1.4deg);
  font-family:'Segoe Script', 'Bradley Hand', 'Brush Script MT', 'Comic Sans MS', cursive; font-size:11px; line-height:15px; white-space:pre-line; pointer-events:auto; cursor:pointer; min-height:284px; animation:in-letter 600ms ease-out; }
@keyframes in-letter { from { transform:rotate(-9deg) translateY(60px); opacity:0; } }
.in-skip { position:absolute; right:10px; top:4px; pointer-events:auto; ${keycap('#f3e3bd', '#c79a56', '#2b1a0e')} font:inherit; font-size:9px; line-height:12px; font-weight:600; padding:1px 9px; cursor:pointer; }
.in-skip:active { ${keycapPressed} }
.in-black { position:absolute; inset:0; background:#0b0908; opacity:1; transition:opacity 500ms; pointer-events:none; }
.in-black.off { opacity:0; }
.in-caption { position:absolute; left:0; right:0; top:30px; text-align:center; color:#f3e3bd; font-size:10px; letter-spacing:1px; text-shadow:0 1px 2px #000; }
`;

export class IntroScene extends Phaser.Scene {
  private state!: Game;
  private root: HTMLElement | null = null;
  private style: HTMLStyleElement | null = null;
  private box = el('div');
  private face = el('canvas');
  private text = el('div');
  private letter = el('div');
  private black = el('div');
  private caption = el('div');
  private index = -1;
  private line: IntroLine | null = null;
  private stage: IntroStage | null = null;
  private shown = 0;
  private clock = 0;
  private stageTime = 0;
  private lastFrame = 0;
  private overlayKey = '';
  private finished = false;
  private gate = 0;
  private walk = 0;
  private g!: Phaser.GameObjects.Graphics;
  private top!: Phaser.GameObjects.Graphics;
  private objects: Phaser.GameObjects.Image[] = [];
  private player: Phaser.GameObjects.Image | null = null;
  private heinz: Phaser.GameObjects.Image | null = null;

  constructor() {
    super('Intro');
  }

  create(): void {
    this.state = this.registry.get('game') as Game;
    this.index = -1;
    this.line = null;
    this.stage = null;
    this.clock = 0;
    this.finished = false;
    this.overlayKey = '';
    this.gate = 0;
    this.objects = [];
    this.player = null;
    this.heinz = null;
    this.lastFrame = performance.now();
    this.cameras.main.setBackgroundColor('#0b0908');
    this.g = this.add.graphics();
    this.top = this.add.graphics().setDepth(50);
    this.buildUi();
    window.addEventListener('keydown', this.onKey);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', this.onKey);
      this.root?.remove();
      this.style?.remove();
      this.root = null;
      this.style = null;
    });
    this.next();
  }

  private buildUi(): void {
    const parent = this.game.canvas.parentElement;
    if (!parent) throw new Error('Canvas hat kein Elternelement.');
    this.style = el('style');
    this.style.textContent = THEME_CSS + CSS;
    document.head.append(this.style);
    this.root = el('div', 'in-root');
    this.box = el('div', 'in-box');
    const face = el('div', 'in-face');
    this.face = el('canvas');
    this.face.width = PORTRAIT_SIZE;
    this.face.height = PORTRAIT_SIZE;
    face.append(this.face, el('span', undefined, 'Meister Heinz'));
    this.text = el('div');
    this.box.append(face, this.text, el('span', 'in-next', '▼'));
    this.letter = el('div', 'in-letter');
    this.black = el('div', 'in-black');
    this.caption = el('div', 'in-caption');
    const skip = el('button', 'in-skip', 'Überspringen (Esc)');
    skip.type = 'button';
    skip.addEventListener('click', () => this.end());
    for (const node of [this.box, this.letter]) node.addEventListener('click', () => this.advance());
    this.input.on('pointerdown', () => this.advance());
    this.root.append(el('div', 'in-bar top'), el('div', 'in-bar bottom'), this.caption, this.letter, this.box, this.black, skip);
    parent.append(this.root);
    this.syncOverlay();
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.end();
    else if (['Enter', ' ', 'e', 'E'].includes(event.key) && !event.repeat) {
      event.preventDefault();
      this.advance();
    }
  };

  /** Erst den Text ganz zeigen, dann weiter */
  private advance(): void {
    if (!this.line || this.finished) return;
    if (this.shown < this.line.text.length) {
      this.shown = this.line.text.length;
      return;
    }
    this.next();
  }

  private next(): void {
    this.index++;
    const line = INTRO[this.index];
    if (!line) {
      this.end();
      return;
    }
    this.line = line;
    this.shown = 0;
    if (line.stage !== this.stage) this.enterStage(line.stage);
    const letter = line.stage === 'brief';
    this.letter.hidden = !letter;
    this.box.hidden = letter;
    this.box.classList.toggle('noface', line.speaker === 'erzaehler');
    this.caption.textContent = line.caption ?? '';
  }

  private end(): void {
    if (this.finished) return;
    this.finished = true;
    this.black.classList.remove('off');
    window.setTimeout(() => afterIntro(this.game, this.state), 450);
  }

  // ------------------------------------------------------------ Bühnen

  private enterStage(stage: IntroStage): void {
    this.stage = stage;
    this.stageTime = 0;
    this.walk = 0;
    for (const o of this.objects) o.destroy();
    this.objects = [];
    this.player = null;
    this.heinz = null;
    this.black.classList.remove('off');
    window.setTimeout(() => this.black.classList.add('off'), 60);
    const image = (key: string, x: number, y: number, scale: number, ox = 0.5, oy = 1) => {
      const o = this.add.image(x, y, key).setOrigin(ox, oy).setScale(scale);
      this.objects.push(o);
      return o;
    };
    if (stage === 'ankunft' || stage === 'tor') {
      image(GARAGE_FRONT.key, GARAGE.x, GARAGE.y, 2, 0, 0);
      this.heinz = image(heinzKey('down', 0), GARAGE.x + 246, GROUND + 14, 3);
      this.player = image(playerKey('right', 0), stage === 'tor' ? 330 : 40, GROUND + 24, 3);
      image('ws-cat-sit', 226, GROUND + 20, 2);
    } else if (stage === 'maschine') {
      image(BIG_LATHE.key, 170, 42, 2, 0, 0);
      this.heinz = image(heinzKey('left', 0), 526, 242, 4);
      this.player = image(playerKey('right', 0), 100, 244, 4);
    }
  }

  override update(): void {
    this.syncOverlay();
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.clock += dt;
    this.stageTime += dt;
    this.speak(dt);
    this.g.clear();
    this.top.clear();
    switch (this.stage) {
      case 'brief':
        this.drawDesk();
        break;
      case 'ankunft':
        this.drawOutside(dt, 0.42 - Math.min(0.2, this.stageTime * 0.02));
        break;
      case 'tor':
        this.drawOutside(dt, 0.2);
        break;
      case 'maschine':
        this.drawInside();
        break;
    }
  }

  private speak(dt: number): void {
    const line = this.line;
    if (!line) return;
    this.shown = Math.min(line.text.length, this.shown + TEXT_RATE[settings.textSpeed] * 0.8 * dt);
    const shown = line.text.slice(0, Math.floor(this.shown));
    if (line.stage === 'brief') this.letter.textContent = shown;
    else this.text.textContent = shown;
    const talking = this.shown < line.text.length && line.speaker === 'heinz';
    const blink = this.clock % 3.1 > 2.95;
    drawFace(this.face, (line.mood ?? 'normal') satisfies HeinzMood, talking && Math.floor(this.clock * 9) % 2 === 0 ? 'auf' : blink ? 'blinzelt' : 'zu');
  }

  private syncOverlay(): void {
    const canvas = this.game.canvas;
    const zoom = this.scale.zoom;
    const key = `${canvas.offsetLeft},${canvas.offsetTop},${zoom}`;
    if (key === this.overlayKey || !this.root) return;
    this.overlayKey = key;
    Object.assign(this.root.style, { left: `${canvas.offsetLeft}px`, top: `${canvas.offsetTop}px`, transform: `scale(${zoom})` });
  }

  /** Schreibtisch mit Kerze, darauf der Brief (HTML) */
  private drawDesk(): void {
    const g = this.g;
    g.fillStyle(c('#2a1a10'), 1).fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    for (let y = 0; y < GAME_HEIGHT; y += 24) {
      g.fillStyle(c(y % 48 === 0 ? '#3a2416' : '#33200f'), 1).fillRect(0, y, GAME_WIDTH, 22);
      for (let x = (y * 7) % 60; x < GAME_WIDTH; x += 90) g.fillStyle(c('#2a1a10'), 1).fillRect(x, y + 6, 40, 1).fillRect(x + 12, y + 13, 26, 1);
    }
    // Kerze
    const flick = 1 + Math.sin(this.clock * 9) * 0.06 + Math.sin(this.clock * 23) * 0.04;
    if (settings.lightEffects) for (let i = 0; i < 6; i++) g.fillStyle(0xffb45a, 0.05).fillCircle(86, 92, (60 + i * 34) * flick);
    g.fillStyle(c('#8a5a34'), 1).fillEllipse(86, 168, 56, 18);
    g.fillStyle(c('#e9dcc0'), 1).fillRect(78, 108, 16, 58);
    g.fillStyle(c('#c3b08a'), 1).fillRect(90, 108, 4, 58);
    g.fillStyle(0xffd27a, 1).fillEllipse(86, 98, 8 * flick, 20 * flick);
    g.fillStyle(0xfff6d8, 1).fillEllipse(86, 101, 4, 10);
    // Umschlag, Messschieber und Schlüssel auf dem Tisch
    g.fillStyle(c('#d8c49a'), 1).fillRect(520, 210, 92, 56);
    g.fillStyle(c('#b8a274'), 1).fillTriangle(520, 210, 612, 210, 566, 242);
    g.fillStyle(c('#8c3f3a'), 1).fillCircle(566, 240, 8);
    g.fillStyle(c(PALETTE.steel), 1).fillRect(36, 250, 92, 8).fillRect(36, 244, 6, 24).fillRect(64, 244, 5, 22);
    g.fillStyle(c(PALETTE.steelLight), 1).fillRect(36, 250, 92, 2);
    g.fillStyle(c(PALETTE.brass), 1).fillCircle(540, 120, 11).fillRect(548, 118, 40, 5).fillRect(578, 123, 4, 8).fillRect(586, 123, 4, 6);
    g.fillStyle(c('#3a2416'), 1).fillCircle(540, 120, 5);
  }

  /** Vor der Garage: Himmel, Hügel, Hof; die Figur kommt von links, das Tor geht auf */
  private drawOutside(dt: number, sky: number): void {
    const g = this.g;
    const state = skyAt(sky);
    const area = { x: 0, y: 0, width: GAME_WIDTH, height: GROUND };
    drawSky(g, area, state, this.clock);
    drawHills(g, { ...area, y: 60, height: GROUND - 60 }, state);
    for (let i = 0; i < 3; i++) {
      const x = ((this.clock * (5 + i * 3) + i * 260) % (GAME_WIDTH + 160)) - 80;
      g.fillStyle(state.cloud, 0.5).fillEllipse(x, 46 + i * 20, 70 - i * 10, 12).fillEllipse(x + 18, 40 + i * 20, 40, 12).fillEllipse(x - 16, 42 + i * 20, 30, 9);
    }
    // Hof mit Kies und Zaun
    g.fillStyle(c('#7d8a5a'), 1).fillRect(0, GROUND - 8, GAME_WIDTH, 12);
    g.fillStyle(c('#a89878'), 1).fillRect(0, GROUND, GAME_WIDTH, GAME_HEIGHT - GROUND);
    for (let i = 0; i < 120; i++) g.fillStyle(c(i % 2 === 0 ? '#95866a' : '#b9aa8a'), 1).fillRect((i * 97) % GAME_WIDTH, GROUND + 4 + ((i * 31) % 70), 3, 1);
    for (let x = 4; x < GARAGE.x - 10; x += 22) g.fillStyle(c('#6a4a2e'), 1).fillRect(x, GROUND - 26, 5, 24).fillRect(x, GROUND - 22, 22, 3).fillRect(x, GROUND - 13, 22, 3);
    // Tor
    const t = GARAGE_FRONT.gate;
    const gx = GARAGE.x + t.x * 2;
    const gy = GARAGE.y + t.y * 2;
    const gw = t.width * 2;
    const gh = t.height * 2;
    const opening = this.stage === 'tor';
    if (opening) this.gate = Math.min(1, this.gate + dt * 0.4);
    const closed = Math.round(gh * (1 - this.gate) * 1);
    const top = this.top;
    if (this.gate > 0) {
      top.fillStyle(0x1a1512, 1).fillRect(gx, gy, gw, gh);
      // warmes Licht und Umriss der Maschine
      top.fillStyle(0xffd27a, 0.25 * this.gate).fillRect(gx, gy, gw, gh);
      top.fillStyle(c(PALETTE.greenDark), 1).fillRect(gx + 24, gy + 34, 84, 46);
      top.fillStyle(c(PALETTE.machineGreen), 1).fillRect(gx + 24, gy + 34, 84, 6);
      top.fillStyle(0x14110f, 1).fillRect(gx + 44, gy + 46, 34, 18);
      top.fillStyle(c(PALETTE.warnYellow), 0.6 + 0.4 * Math.sin(this.clock * 4)).fillRect(gx + 96, gy + 24, 5, 8);
      top.fillStyle(c(PALETTE.woodDark), 1).fillRect(gx, gy + gh - 8, gw, 8);
    }
    for (let y = 0; y < closed; y += 11) {
      const yy = gy + closed - y - 11;
      if (yy < gy) continue;
      top.fillStyle(c('#8d99a3'), 1).fillRect(gx, yy, gw, 11);
      top.fillStyle(c('#b4c0c9'), 1).fillRect(gx, yy, gw, 2);
      top.fillStyle(c('#5f6b75'), 1).fillRect(gx, yy + 9, gw, 2);
    }
    if (this.gate > 0.15 && settings.lightEffects) top.fillStyle(0xffd27a, 0.1 * this.gate).fillTriangle(gx, gy + gh, gx + gw, gy + gh, gx + gw + 50, GROUND + 60).fillTriangle(gx, gy + gh, gx + gw + 50, GROUND + 60, gx - 50, GROUND + 60);
    // Figuren stehen vor dem Tor
    for (const o of [this.heinz, this.player]) o?.setDepth(60);
    const player = this.player;
    if (player) {
      const target = opening ? 392 : 330;
      if (player.x < target) {
        player.x = Math.min(target, player.x + dt * 72);
        this.walk += dt;
        player.setTexture(playerKey('right', (1 + Math.floor(this.walk * 8)) % 4));
      } else player.setTexture(playerKey(opening ? 'up' : 'right', 0));
    }
    this.heinz?.setTexture(heinzKey(opening ? 'left' : player && player.x > 150 ? 'left' : 'down', 0));
    // Dampf vom Kaffee
    const hx = (this.heinz?.x ?? 0) - 20;
    for (let i = 0; i < 4; i++) {
      const p = (this.clock * 0.5 + i / 4) % 1;
      top.fillStyle(0xffffff, 0.3 * (1 - p)).fillCircle(hx + Math.sin(this.clock * 2 + i) * 2, GROUND - 46 - p * 26, 2 + p * 4);
    }
    top.fillStyle(c(PALETTE.white), 1).fillRect(hx - 4, GROUND - 42, 8, 8).fillRect(hx - 7, GROUND - 40, 3, 4);
  }

  /** In der Werkstatt: Die alte Maschine geht an */
  private drawInside(): void {
    const g = this.g;
    g.fillStyle(c('#2d1d17'), 1).fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    for (let y = 0; y < 220; y += 12) {
      for (let x = (y % 24 === 0 ? 0 : -14); x < GAME_WIDTH; x += 28) g.fillStyle(c((x + y) % 5 === 0 ? '#4a2c22' : '#40261d'), 1).fillRect(x, y, 26, 10);
    }
    g.fillStyle(c('#3a2818'), 1).fillRect(0, 218, GAME_WIDTH, 142);
    for (let y = 218; y < GAME_HEIGHT; y += 16) g.fillStyle(c('#241710'), 1).fillRect(0, y, GAME_WIDTH, 2);
    // Lichtstrahl durchs Tor
    if (settings.lightEffects) {
      for (let i = 0; i < 4; i++) g.fillStyle(0xffe1a0, 0.05).fillTriangle(0, 10 + i * 10, 0, 300, 380 - i * 40, 300);
      for (let i = 0; i < 40; i++) {
        const t = (this.clock * 0.06 + i * 0.137) % 1;
        g.fillStyle(0xfff2cf, 0.5 * Math.sin(Math.PI * t)).fillRect(20 + ((i * 61) % 320) + t * 30, 60 + ((i * 47) % 210) - t * 20, 2, 2);
      }
    }
    const on = this.stageTime > 2.2;
    const top = this.top;
    const lx = 170;
    const ly = 42;
    const s = BIG_LATHE.screen;
    const sx = lx + s.x * 2;
    const sy = ly + s.y * 2;
    const boot = Math.min(1, Math.max(0, (this.stageTime - 2.2) / 1.8));
    top.fillStyle(on ? c(PALETTE.screenBg) : 0x0a0f0e, 1).fillRect(sx, sy, s.width * 2, s.height * 2);
    if (on) {
      top.fillStyle(c(PALETTE.screenLine), 1).fillRect(sx, sy, s.width * 2, 4);
      for (let i = 0; i < Math.floor(boot * 5); i++) top.fillStyle(c(i === 4 ? PALETTE.warnYellow : PALETTE.ok), 1).fillRect(sx + 3, sy + 7 + i * 4, 10 + ((i * 11) % 22), 2);
    }
    const lamp = BIG_LATHE.lamp;
    const color = !on ? null : boot < 1 ? PALETTE.alarm : this.stageTime > 5 ? PALETTE.ok : PALETTE.warnYellow;
    if (color) {
      const row = color === PALETTE.alarm ? 0 : color === PALETTE.warnYellow ? 1 : 2;
      top.fillStyle(c(color), 1).fillRect(lx + lamp.x * 2 + 1, ly + 2 + row * 5, 9, 4);
      top.fillStyle(c(color), 0.18).fillCircle(lx + lamp.x * 2 + 5, ly + 4 + row * 5, 18);
    }
    if (on) top.fillStyle(0x9fe0d6, 0.06).fillRect(lx + BIG_LATHE.window.x * 2, ly + BIG_LATHE.window.y * 2, BIG_LATHE.window.width * 2, BIG_LATHE.window.height * 2);
    for (const o of [this.heinz, this.player]) o?.setDepth(60);
    this.heinz?.setTexture(heinzKey(this.stageTime < 3 ? 'left' : 'down', 0));
    this.player?.setTexture(playerKey(this.stageTime < 4 ? 'up' : 'right', 0));
  }
}
