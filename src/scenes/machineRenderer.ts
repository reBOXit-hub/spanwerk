import { PARTICLE_SHARE } from '../core/settings';
import { settings } from '../ui/settingsStore';
import * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { BAR_REST, type MachineSession } from '../cnc/machineSession';
import { BUTTON, buttonFace, buttonFor, PROBE, PROBE_MID, type ProbeButton } from '../cnc/probe';
import { SPARK_LOAD } from '../cnc/programRun';
import type { StockProfile } from '../cnc/stock';
import { buildToolShape, drillTipLength, type Pt, type ToolShape } from '../cnc/toolShape';
import { isDrillKind } from '../data/tools';
import { findTool, isAxialTool, type ToolEntry } from '../cnc/toolTable';
import type { PathPoint } from '../cnc/toolpath';
import { CHIP_COLORS } from '../data/materials';
import { JAWS } from '../data/machines';
import { formatDecimal } from '../core/decimal';
import { machineStatus } from '../core/machineStatus';
import { MACHINE_LAYOUT } from '../ui/machineStyles';
import type { ViewLabel } from '../ui/TestbenchUI';
import { clipLine, clipPolygon, type Rect, type XY } from '../ui/viewTransform';
import { boreCamera, drawBoreView } from './boreView';

/**
 * Blick durch das Fenster in den Arbeitsraum: Futter, Werkstück, Revolver, Messtaster,
 * Späne und Funken. Zeichnet nur den Zustand der MachineSession.
 */

export type MachineZoom = 'auto' | 'nah' | 'weit';
/** Was man bei offener Tür mit der Hand anfassen kann */
export type MachineTarget = 'gefallen' | 'teil' | 'futter';

const c = (hex: string) => toColorNumber(hex);
const COLOR = {
  housing: c(PALETTE.machineGreen),
  housingDark: c('#3c5f46'),
  housingLight: c('#6b9a78'),
  inside: c('#20272b'),
  insideLight: c('#2b3439'),
  grey: c(PALETTE.machineGrey),
  greyDark: c('#3d454c'),
  holder: c('#47525b'),
  greyLight: c('#7d8892'),
  steel: c(PALETTE.steel),
  steelLight: c(PALETTE.steelLight),
  steelMid: c('#7f93a8'),
  steelDark: c('#5b6c80'),
  steelDeep: c('#435163'),
  brass: c(PALETTE.brass),
  alarm: c(PALETTE.alarm),
  warn: c(PALETTE.warnYellow),
  coolant: c(PALETTE.coolant),
  ok: c(PALETTE.ok),
  white: c(PALETTE.white),
  night: c(PALETTE.night),
} as const;

const WINDOW = MACHINE_LAYOUT.window;
const INNER: Rect = { x: WINDOW.x + 7, y: WINDOW.y + 7, width: WINDOW.width - 14, height: WINDOW.height - 14 };
const SCALE_FAR = 1.25;
const SCALE_NEAR = 6;
/** Mitte des Ausschnitts in der Übersicht (mm); unten bleibt Platz für die Sprechblase */
const FAR_CENTER = { z: 92, r: 38 };
/**
 * Revolvertrommel (mm): Radius, Breite, Lage der linken Stirnseite vor dem Bezugspunkt, Abstand der
 * unteren Kante unter dem Bezugspunkt, Schrägansicht (Versatz in z je mm Tiefe)
 */
const DRUM = { radius: 90, width: 46, left: 24, drop: 0, oblique: 0.5 } as const;
/** Boden der Spänewanne (r in mm) und Fallbeschleunigung des Teils in mm/s² */
const TRAY_FLOOR = -36;
const FALL_G = 700;

/** Schattierung eines Zylinders von oben nach unten: Anteil des Radius und Farbe */
const BANDS: readonly (readonly [number, number, number])[] = [
  [1, 0.72, COLOR.steelMid],
  [0.72, 0.42, COLOR.steelLight],
  [0.42, 0.05, COLOR.steel],
  [0.05, -0.4, COLOR.steelMid],
  [-0.4, -0.75, COLOR.steelDark],
  [-0.75, -1, COLOR.steelDeep],
];

export interface GuideArrow {
  axis: 'X' | 'Z';
  dir: 1 | -1;
  text: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
  kind: 'span' | 'funke' | 'rauch' | 'kuehlung';
}

const MAX_PARTICLES = 260;

export class MachineRenderer {
  zoom: MachineZoom = 'auto';
  /** Mausposition, solange das Lineal in der Hand ist */
  ruler: { x: number; y: number } | null = null;
  /** Lineal ausgewählt: Nahansicht, auch wenn die Maus noch nicht im Fenster ist */
  rulerActive = false;
  /** Kamera steht still (erst dann wird am Lineal abgelesen) */
  private settled = false;
  hover: MachineTarget | null = null;
  /** Mausposition, solange ein Teil in der Hand ist */
  held: { x: number; y: number } | null = null;
  /** Spann-Fenster offen: so weit ist das Rohteil gerade herausgezogen (length = null: Stange) */
  ghost: { front: number; length: number | null; required: number; radius: number; stock: StockProfile | null } | null = null;
  /** Bewegung, die Heinz gerade meint: Pfeil an der Schneide */
  guide: GuideArrow | null = null;
  /** langsame Drehung für die Streifen am Werkstück (Umdrehungen) */
  private glint = 0;
  private fallSeen: object | null = null;
  private fallTime = 99;
  /** Drehstellung des Revolvers in Plätzen (0 = Platz 1 unten) */
  private turretPos = 0;
  private readonly shapes = new Map<string, ToolShape>();
  private scale = SCALE_FAR;
  private center = { ...FAR_CENTER };
  private near = false;
  private phase = 0;
  private probeSlide = 0;
  /** Schwenk vor die Stirnseite: 0 = Seitenansicht, 1 = 45° */
  private tilt = 0;
  private particles: Particle[] = [];
  private spawn = 0;
  private crashSeen: object | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly g: Phaser.GameObjects.Graphics,
  ) {}

  private x(z: number): number {
    return INNER.x + INNER.width / 2 + (z - this.center.z) * this.scale;
  }

  private y(r: number): number {
    return INNER.y + INNER.height / 2 - (r - this.center.r) * this.scale;
  }

  private r(y: number): number {
    return (INNER.y + INNER.height / 2 - y) / this.scale + this.center.r;
  }

  private z(x: number): number {
    return (x - INNER.x - INNER.width / 2) / this.scale + this.center.z;
  }

  draw(session: MachineSession, dt: number): ViewLabel[] {
    const g = this.g;
    g.clear();
    const labels: ViewLabel[] = [];
    this.camera(session, dt);
    if (session.spindle.on) this.phase += (session.spindle.dir === 'M4' ? -1 : 1) * dt * Math.min(22, session.spindle.rpm / 60);
    // echte Drehzahlen sähen im Bild wie Stillstand aus, darum laufen die Streifen langsamer mit
    if (session.spindle.on) this.glint += (session.spindle.dir === 'M4' ? -1 : 1) * dt * (0.9 + 1.5 * Math.min(1, session.spindle.rpm / 3000));
    const slide = session.probeOut ? 1 : 0;
    this.probeSlide += Math.sign(slide - this.probeSlide) * Math.min(Math.abs(slide - this.probeSlide), dt * 2.5);

    g.fillStyle(COLOR.inside, 1).fillRect(INNER.x, INNER.y, INNER.width, INNER.height);
    // Bohrer oder Bohrstange in der Bohrung: Die Kamera schwenkt vor die Stirnseite
    const tiltTarget = this.wantsBoreView(session) ? 1 : 0;
    this.tilt += Math.sign(tiltTarget - this.tilt) * Math.min(Math.abs(tiltTarget - this.tilt), dt * 1.6);
    if (this.tilt > 0.02 && session.clamp) {
      this.drawBoreView(session, labels);
      this.drawFrame(session);
      return labels;
    }
    this.drawBack();
    // Revolverplätze hinter der Spindelebene verschwinden hinter Futter und Werkstück
    this.drawTurret(session, dt, 'hinten');
    this.drawChuck();
    this.drawChips(session, false);
    // Bohrer und Bohrstange am aktiven Platz: Was in der Bohrung steckt, verdeckt das Werkstück
    this.drawTurret(session, dt, 'achse');
    this.drawChuckInside(session, labels);
    this.drawJaws(session);
    this.drawFallen(session, dt);
    this.drawChips(session, true);
    if (this.probeSlide > 0.01) this.drawProbe(session);
    if (this.probeSlide > 0.95) this.drawProbeArrow(session, labels);
    this.drawTurret(session, dt, 'vorne');
    this.drawParticles(session, dt);
    this.drawGuide(session, labels);
    this.drawSpin(session, labels);
    if (session.crash) this.drawCrash(session.crash.point);
    this.drawRuler(session, labels);
    this.drawHeld(session);
    this.drawHover(session, labels);
    this.drawFrame(session);

    if (session.crash && session.crash !== this.crashSeen) {
      this.crashSeen = session.crash;
      if (settings.shake) this.scene.cameras.main.shake(350, 0.008);
    }
    return labels;
  }

  /**
   * Blick in die Bohrung: in der Nahansicht, wenn Bohrer oder Bohrstange an oder in der Bohrung stehen.
   * Nicht mit offener Tür, am Messtaster oder mit dem Lineal.
   */
  private wantsBoreView(session: MachineSession): boolean {
    const tool = session.tool;
    const tip = session.noseCenter();
    const front = session.clamp?.stock.materialFront();
    if (!tool || !tip || front === null || front === undefined || !isAxialTool(tool.kind)) return false;
    if (!this.near || session.probeOut || session.door === 'offen' || this.rulerActive || session.crash) return false;
    return tip.z < front + 4 && Math.abs(tip.r) < (session.clamp?.stock.maxRadius() ?? 0);
  }

  private drawBoreView(session: MachineSession, labels: ViewLabel[]): void {
    const clamp = session.clamp!;
    const angle = (Math.PI / 4) * (this.tilt * this.tilt * (3 - 2 * this.tilt));
    const tool = session.tool;
    const center = session.noseCenter();
    const camera = boreCamera(clamp.stock, angle, INNER, SCALE_NEAR);
    const painter = {
      fill: (points: readonly { x: number; y: number }[], color: number, alpha = 1) => {
        const clipped = clipPolygon(points, INNER);
        if (clipped.length >= 3) this.g.fillStyle(color, alpha).fillPoints(clipped.map((q) => new Phaser.Math.Vector2(q.x, q.y)), true);
      },
    };
    drawBoreView(painter, INNER, camera, {
      stock: clamp.stock,
      tool: tool && center ? { center, shape: this.toolShape(tool) } : null,
      jaws: { grip: clamp.gripDiameter / 2, length: JAWS.length, height: JAWS.height },
      angle,
    }, {
      body: COLOR.steelMid, bodyLight: COLOR.steelLight, face: COLOR.steel, wall: COLOR.steelDeep, step: COLOR.steelDark, bottom: COLOR.night,
      chuck: COLOR.grey, chuckFace: COLOR.greyLight, jaw: COLOR.brass, tool: COLOR.grey, toolDark: COLOR.greyDark, insert: tool?.kind === 'drehen-innen' || tool?.kind === 'gewinde-innen' ? COLOR.brass : COLOR.steelMid,
    });
    if (this.tilt > 0.9) labels.push({ x: INNER.x + 6, y: INNER.y + 8, text: 'Blick in die Bohrung (45°)', color: PALETTE.white, align: 'left' });
  }

  /** Übersicht oder Nahaufnahme, weich überblendet */
  private camera(session: MachineSession, dt: number): void {
    const tip = session.noseCenter();
    // Mit der Hand in der Maschine braucht man den Überblick, mit dem Lineal die Nahansicht
    const hands = session.door === 'offen' && !this.rulerActive;
    let wantNear = this.zoom === 'nah' && !hands;
    let aim = tip;
    if (tip) {
      // nächster Punkt am Werkstück bzw. am Taster: beide sollen ins Bild
      const front = session.clamp?.stock.materialFront() ?? -100;
      const maxR = session.clamp?.stock.maxRadius() ?? 0;
      const part = { z: Math.min(tip.z, front), r: Math.min(tip.r, maxR) };
      const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
      const probe = { z: clampTo(tip.z, PROBE.zMin, PROBE.zMax + BUTTON.height), r: clampTo(tip.r, PROBE.rMin, PROBE.rMax + BUTTON.height) };
      const dPart = Math.hypot(tip.z - part.z, tip.r - part.r);
      const dProbe = session.probeOut ? Math.hypot(tip.z - probe.z, tip.r - probe.r) : Number.POSITIVE_INFINITY;
      const d = Math.min(dPart, dProbe);
      aim = dProbe < dPart ? probe : part;
      if (d > 30) aim = tip;
      if (this.zoom === 'auto' && !hands) wantNear = this.near ? d < 30 : d < 16;
    }
    this.near = wantNear && tip !== null;
    const target = this.near && tip && aim
      ? { z: (tip.z + aim.z) / 2 + 1, r: (tip.r + aim.r) / 2 - 2, scale: SCALE_NEAR }
      : { ...FAR_CENTER, scale: SCALE_FAR };
    const k = 1 - Math.exp(-dt * 7);
    this.scale += (target.scale - this.scale) * k;
    this.center.z += (target.z - this.center.z) * k;
    this.center.r += (target.r - this.center.r) * k;
    if (Math.abs(this.scale - target.scale) < 0.01) this.scale = target.scale;
    this.settled = Math.abs(this.scale - target.scale) < 0.15 && Math.hypot(this.center.z - target.z, this.center.r - target.r) < 0.5;
  }

  // ------------------------------------------------------------ Grundformen

  private poly(points: readonly { z: number; r: number }[], color: number, alpha = 1, outline: number | null = null): void {
    const clipped = clipPolygon(points.map((p): XY => ({ x: this.x(p.z), y: this.y(p.r) })), INNER);
    if (clipped.length < 3) return;
    const corners = clipped.map((p) => new Phaser.Math.Vector2(p.x, p.y));
    this.g.fillStyle(color, alpha).fillPoints(corners, true);
    if (outline !== null) this.g.lineStyle(1, outline, 0.8).strokePoints(corners, true, true);
  }

  private box(z0: number, z1: number, r0: number, r1: number, color: number, alpha = 1): void {
    this.pxRect(this.x(Math.min(z0, z1)), this.y(Math.max(r0, r1)), Math.abs(z1 - z0) * this.scale, Math.abs(r1 - r0) * this.scale, color, alpha);
  }

  private pxRect(x: number, y: number, w: number, h: number, color: number, alpha = 1): void {
    const x0 = Math.max(INNER.x, x);
    const y0 = Math.max(INNER.y, y);
    const x1 = Math.min(INNER.x + INNER.width, x + w);
    const y1 = Math.min(INNER.y + INNER.height, y + h);
    if (x1 > x0 && y1 > y0) this.g.fillStyle(color, alpha).fillRect(x0, y0, x1 - x0, y1 - y0);
  }

  // ------------------------------------------------------------ Arbeitsraum

  private drawBack(): void {
    // Blechfugen der Rückwand
    for (let z = -60; z <= 220; z += 40) this.box(z, z + 0.6, -80, 140, COLOR.insideLight);
    this.box(-100, 260, TRAY_FLOOR, -80, COLOR.greyDark);
    this.box(-100, 260, TRAY_FLOOR, TRAY_FLOOR + 1, COLOR.grey);
  }

  private drawChuck(): void {
    const back = -JAWS.length;
    this.box(-120, back - 26, -60, 60, COLOR.greyDark);
    this.box(back - 26, back, -42, 42, COLOR.grey);
    this.box(back - 26, back, 30, 42, COLOR.greyLight);
    this.box(back - 26, back, -42, -24, COLOR.greyDark);
    this.box(back - 1, back, -42, 42, COLOR.greyDark);
    // Schrauben laufen mit der Spindel um
    for (let i = 0; i < 3; i++) {
      const a = this.phase * Math.PI * 2 + (i * Math.PI * 2) / 3;
      if (Math.cos(a) > -0.1) this.box(back - 14, back - 10, Math.sin(a) * 34 - 2, Math.sin(a) * 34 + 2, COLOR.night);
    }
  }

  private drawJaws(session: MachineSession): void {
    const grip = (session.clamp?.gripDiameter ?? 20) / 2;
    const back = -JAWS.length;
    const spin = session.spindle.on;
    if (spin) {
      // drehende Backen verschwimmen
      this.box(back, 0, grip, grip + JAWS.height, COLOR.brass, 0.55);
      this.box(back, 0, -grip, -grip - JAWS.height, COLOR.brass, 0.55);
      const flicker = Math.sin(this.phase * Math.PI * 2) > 0;
      this.box(back, 0, flicker ? grip : -grip, flicker ? grip + JAWS.height : -grip - JAWS.height, COLOR.brass, 0.5);
      return;
    }
    for (const sign of [1, -1]) {
      this.box(back, 0, sign * grip, sign * (grip + JAWS.height), COLOR.brass);
      this.box(back, 0, sign * (grip + JAWS.height - 0.8), sign * (grip + JAWS.height), COLOR.warn);
      for (let z = -2; z > back; z -= 2) this.box(z - 0.3, z, sign * grip, sign * (grip + 1), COLOR.greyDark);
    }
  }

  /** Werkstück von außen: schattierter Zylinder, gleiche Durchmesser zusammengefasst */
  private drawStock(stock: StockProfile, dz = 0, dr = 0, zMin = Number.NEGATIVE_INFINITY, spinning = false): void {
    const x0 = Math.max(INNER.x, Math.floor(this.x(Math.max(zMin, stock.zStart + dz))));
    const x1 = Math.min(INNER.x + INNER.width, Math.ceil(this.x(stock.zEnd + dz)));
    let runStart = x0;
    let runR: number | null = null;
    const flush = (end: number) => {
      if (runR === null || end <= runStart) return;
      for (const [a, b, color] of BANDS) {
        this.pxRect(runStart, this.y(dr + runR * a), end - runStart, (a - b) * runR * this.scale, color);
      }
      if (spinning) this.drawStripes(runStart, end, dr, runR);
    };
    for (let x = x0; x < x1; x++) {
      const r = stock.outerRadiusAt(this.z(x + 0.5) - dz);
      const same = r === runR || (r !== null && runR !== null && Math.abs(r - runR) < 0.02);
      if (!same) {
        flush(x);
        runStart = x;
        runR = r;
      }
    }
    flush(x1);
    // Planfläche hell absetzen
    const front = stock.materialFront();
    if (front !== null) {
      const r = stock.outerRadiusAt(front - stock.dz / 2) ?? 0;
      this.pxRect(this.x(front + dz) - 1, this.y(dr + r), 1, r * 2 * this.scale, COLOR.steelLight);
    }
  }

  /** Umlaufende Streifen: So sieht man auch aus der Nähe, dass die Spindel läuft und wohin. */
  private drawStripes(x0: number, x1: number, dr: number, radius: number): void {
    const px = radius * this.scale;
    if (px < 2) return;
    const n = 4;
    for (let i = 0; i < n; i++) {
      const a = (this.glint + i / n) * Math.PI * 2;
      const front = Math.cos(a);
      if (front <= 0) continue;
      const h = Math.max(1, px * 0.16 * front);
      const y = this.y(dr) + Math.sin(a) * px - h / 2;
      // nach oben und unten auslaufende Schliere
      const dark = i % 2 === 0;
      this.pxRect(x0, y - h * 0.6, x1 - x0, h * 2.2, dark ? COLOR.steelDeep : COLOR.white, 0.22 * front);
      this.pxRect(x0, y, x1 - x0, h, dark ? COLOR.steelDeep : COLOR.white, 0.6 * front);
    }
  }

  /** Drehrichtung als umlaufender Pfeil vor der Planfläche */
  private drawSpin(session: MachineSession, labels: ViewLabel[]): void {
    const clamp = session.clamp;
    if (!session.spindle.on || !clamp) return;
    const g = this.g;
    const cx = INNER.x + 20;
    const cy = INNER.y + 20;
    const dir = session.spindle.dir === 'M4' ? -1 : 1;
    const turn = this.glint * Math.PI * 2;
    g.fillStyle(COLOR.night, 0.6).fillCircle(cx, cy, 13);
    for (let k = 0; k < 2; k++) {
      const from = turn + k * Math.PI;
      g.lineStyle(2, COLOR.ok, 1);
      let last: XY | null = null;
      for (let i = 0; i <= 8; i++) {
        const a = from - dir * (i / 8) * 1.9;
        const p = { x: cx + Math.cos(a) * 8, y: cy + Math.sin(a) * 8 };
        if (last) g.lineBetween(last.x, last.y, p.x, p.y);
        last = p;
      }
      // Pfeilspitze in Laufrichtung
      const tip = { x: cx + Math.cos(from) * 8, y: cy + Math.sin(from) * 8 };
      const tx = -Math.sin(from) * dir;
      const ty = Math.cos(from) * dir;
      const nx = Math.cos(from);
      const ny = Math.sin(from);
      g.fillStyle(COLOR.ok, 1).fillTriangle(tip.x + tx * 5, tip.y + ty * 5, tip.x + nx * 3.5, tip.y + ny * 3.5, tip.x - nx * 3.5, tip.y - ny * 3.5);
    }
    labels.push({ x: cx + 16, y: cy, text: `${Math.round(session.spindle.rpm)} 1/min ${session.spindle.dir}`, color: PALETTE.ok, align: 'left' });
  }

  /** Pfeil an der Schneide: dorthin soll sie als Nächstes */
  private drawGuide(session: MachineSession, labels: ViewLabel[]): void {
    const guide = this.guide;
    const tip = session.noseCenter();
    if (!guide || !tip || session.crash || session.door === 'offen') return;
    const rho = session.tool?.noseRadius ?? 0;
    const x = this.x(tip.z - rho);
    const y = this.y(tip.r - rho);
    const inX = guide.axis === 'X';
    // auf dem Bildschirm: +X nach oben, +Z nach rechts
    const dx = inX ? 0 : guide.dir;
    const dy = inX ? -guide.dir : 0;
    const beat = (performance.now() / 1400) % 1;
    const start = 9 + beat * 5;
    const ax = x + dx * start;
    const ay = y + dy * start;
    const bx = ax + dx * 24;
    const by = ay + dy * 24;
    const inside = (px: number, py: number) => px > INNER.x + 4 && px < INNER.x + INNER.width - 4 && py > INNER.y + 4 && py < INNER.y + INNER.height - 4;
    if (!inside(ax, ay) || !inside(bx, by)) return;
    const g = this.g;
    for (const [color, grow] of [[COLOR.night, 1.5], [COLOR.warn, 0]] as const) {
      g.lineStyle(4 + grow * 2, color, 1).lineBetween(ax, ay, bx, by);
      const w = 7 + grow * 1.6;
      g.fillStyle(color, 1).fillTriangle(bx + dx * (11 + grow * 2), by + dy * (11 + grow * 2), bx - dy * w - dx * grow, by - dx * w - dy * grow, bx + dy * w - dx * grow, by + dx * w - dy * grow);
    }
    labels.push({ x: bx + dx * 16 + (inX ? 14 : 0), y: by + dy * 14 + (inX ? 0 : 12), text: guide.text, color: PALETTE.warnYellow, align: inX ? 'left' : 'center' });
  }

  private drawProbe(session: MachineSession): void {
    const t = this.probeSlide;
    const shift = (1 - t) * -150;
    const { zMin, zMax, rMin, rMax } = PROBE;
    const mid = PROBE_MID.r;
    const at = (z0: number, z1: number, r0: number, r1: number, color: number, alpha = 1) => this.box(z0 + shift, z1 + shift, r0, r1, color, alpha);
    // Arm kommt vom Spindelkasten und greift von links an den Würfel
    at(-60, zMin - 12, mid + 24, mid + 29, COLOR.steelMid);
    at(-60, zMin - 12, mid + 27, mid + 29, COLOR.steelLight);
    at(zMin - 18, zMin - 12, mid - 2.5, mid + 29, COLOR.steelDark);
    at(zMin - 18, zMin - 16.6, mid - 2.5, mid + 29, COLOR.steelMid);
    at(zMin - 18, zMin, mid - 2.5, mid + 2.5, COLOR.steelMid);
    at(zMin - 12, zMin, mid + 1, mid + 2.5, COLOR.steelLight);
    at(zMin - 3, zMin, mid - 4, mid + 4, COLOR.steelDeep);
    // Würfel mit Fase, Schrauben und Leuchte
    at(zMin, zMax, rMin, rMax, COLOR.greyLight);
    at(zMin, zMax, rMax - 1, rMax, COLOR.white);
    at(zMin, zMin + 1, rMin, rMax, COLOR.steelLight);
    at(zMin, zMax, rMin, rMin + 1, COLOR.greyDark);
    at(zMax - 1, zMax, rMin, rMax, COLOR.grey);
    at(zMin + 1.6, zMax - 1.6, rMin + 1.6, rMax - 1.6, COLOR.steelMid);
    for (const z of [zMin + 2.6, zMax - 3.6]) for (const r of [rMin + 2.6, rMax - 3.6]) at(z, z + 1, r, r + 1, COLOR.night);
    const busy = session.probeRun !== null;
    at(PROBE_MID.z - 1.1, PROBE_MID.z + 1.1, mid - 1.1, mid + 1.1, COLOR.night);
    at(PROBE_MID.z - 0.7, PROBE_MID.z + 0.7, mid - 0.7, mid + 0.7, session.probeDone ? COLOR.ok : busy ? COLOR.warn : COLOR.alarm);
    // drei Tastknöpfe: oben (X außen), rechts (Z), unten (X innen)
    const { half, height } = BUTTON;
    const state = (done: boolean) => (done ? COLOR.ok : COLOR.alarm);
    const knob = (button: ProbeButton, color: number) => {
      if (button === 'seite') {
        at(zMax, zMax + height, mid - half, mid + half, COLOR.steelDeep);
        at(zMax, zMax + height - 0.5, mid - half + 0.5, mid + half - 0.5, COLOR.steel);
        at(zMax + height - 0.6, zMax + height, mid - half, mid + half, color);
        return;
      }
      const up = button === 'oben';
      const base = up ? rMax : rMin;
      const end = up ? rMax + height : rMin - height;
      at(PROBE_MID.z - half, PROBE_MID.z + half, base, end, COLOR.steelDeep);
      at(PROBE_MID.z - half + 0.5, PROBE_MID.z + half - 0.5, base, end, COLOR.steel);
      at(PROBE_MID.z - half, PROBE_MID.z + half, up ? end - 0.6 : end, up ? end : end + 0.6, color);
    };
    // der X-Knopf, den das Werkzeug braucht, zeigt den Stand; der andere bleibt grau
    const xButton = session.tool && session.probeAxesFor(session.tool).includes('X') ? buttonFor(session.tool, 'X') : null;
    knob('oben', xButton === 'oben' ? state(session.probeTouched.X) : COLOR.grey);
    knob('seite', state(session.probeTouched.Z));
    knob('unten', xButton === 'unten' ? state(session.probeTouched.X) : COLOR.grey);
  }

  /**
   * Pfeile auf die Knöpfe. Ist eine Achse gewählt, zeigt ein kräftiger Pfeil mit Hilfslinie auf ihren Knopf.
   * Ohne Wahl sind alle noch fehlenden Achsen nur leicht markiert und mit X bzw. Z beschriftet.
   */
  private drawProbeArrow(session: MachineSession, labels: ViewLabel[]): void {
    const tool = session.tool;
    if (!tool || session.probeRun) return;
    if (session.probeAxis) {
      const ready = session.probeCheck()?.ready ?? false;
      this.drawButtonArrow(buttonFor(tool, session.probeAxis), ready ? COLOR.ok : COLOR.warn, 1);
      return;
    }
    for (const axis of session.probeAxesFor(tool)) {
      if (session.probeTouched[axis]) continue;
      const button = buttonFor(tool, axis);
      const tip = this.drawButtonArrow(button, COLOR.white, 0.45);
      if (tip) labels.push({ x: tip.x + (button === 'seite' ? -2 : 7), y: tip.y + (button === 'seite' ? -12 : -4), text: axis, color: PALETTE.white, align: 'center' });
    }
  }

  /** Hilfslinie und Pfeil auf einen Knopf; gibt die Lage des Pfeils zurück */
  private drawButtonArrow(button: ProbeButton, color: number, alpha: number): { x: number; y: number } | null {
    const { face, middle } = buttonFace(button);
    const near = Math.round(Math.sin(performance.now() / 420) * 1.5);
    const g = this.g;
    // die Knopfmitte als gestrichelte Linie, daran richtet man die Schneide aus
    const reach = 15;
    for (let d = 1; d < reach; d += 2.4) {
      if (button === 'seite') this.box(face + d, face + d + 1.2, middle - 0.12, middle + 0.12, color, 0.7 * alpha);
      else this.box(middle - 0.12, middle + 0.12, face + (button === 'oben' ? d : -d), face + (button === 'oben' ? d + 1.2 : -d - 1.2), color, 0.7 * alpha);
    }
    // der Pfeil sitzt im Würfel und zeigt nach außen auf den Knopf, dort verdeckt ihn kein Werkzeug
    const [dx, dy] = button === 'seite' ? [1, 0] : [0, button === 'oben' ? -1 : 1];
    const size = alpha < 1 ? 0.7 : 1;
    const x = (button === 'seite' ? this.x(PROBE.zMax) : this.x(middle)) - dx * (7 + near);
    const y = (button === 'seite' ? this.y(middle) : this.y(button === 'oben' ? PROBE.rMax : PROBE.rMin)) - dy * (7 + near);
    if (!this.insideWindow(x, y)) return null;
    for (const [c2, grow] of [[COLOR.night, 1.5], [color, 0]] as const) {
      const a = (6 + grow) * size;
      const w = (5 + grow) * size;
      g.fillStyle(c2, alpha).fillTriangle(x + dx * a, y + dy * a, x - dy * w - dx * grow, y - dx * w - dy * grow, x + dy * w - dx * grow, y + dx * w - dy * grow);
    }
    return { x, y };
  }

  /**
   * Trommelrevolver: Seine Achse liegt parallel zur Spindel. Jeder Platz sitzt auf einer
   * Fläche der Trommel; beim Drehen wandern die Werkzeuge nach vorne oben bzw. hinten oben weg.
   * Leicht schräg gezeichnet, damit man die Nachbarplätze sieht.
   */
  private drawTurret(session: MachineSession, dt: number, pass: 'hinten' | 'achse' | 'vorne'): void {
    const slots = session.toolTable.slots;
    const n = slots.length;
    if (pass === 'hinten') this.turnTurret(session, dt);
    const carriage = session.carriage();
    const rc = carriage.x / 2 - DRUM.drop + DRUM.radius;
    const face = carriage.z - DRUM.left;
    const back = face + DRUM.width;
    const flat = DRUM.radius * Math.cos(Math.PI / n);
    /** Punkt (z, Abstand von der Trommelachse) bei Drehwinkel θ in die Ansicht */
    const at = (z: number, rho: number, theta: number) => ({ z: z + DRUM.oblique * rho * Math.sin(theta), r: rc - rho * Math.cos(theta) });
    const angle = (index: number) => {
      let d = (((index - this.turretPos) % n) + n) % n;
      if (d > n / 2) d -= n;
      return (d * 2 * Math.PI) / n;
    };

    // Schlitten, an dem der Revolver sitzt
    if (pass === 'hinten') {
      this.box(back - 4, back + 300, rc - 16, rc + 200, COLOR.greyDark);
      this.box(back - 4, back + 2, rc - 18, rc + 18, COLOR.grey);
    }

    const stations = slots.map((id, index) => ({ id, index, theta: angle(index), depth: Math.sin(angle(index)) }));
    const onlyActive = session.probeOut && this.near;
    const station = (st: { id: string | null; theta: number; depth: number }) => {
      const { theta } = st;
      const behind = st.depth < -0.05;
      const quad = (z0: number, z1: number, rho0: number, rho1: number, color: number) =>
        this.poly([at(z0, rho0, theta), at(z1, rho0, theta), at(z1, rho1, theta), at(z0, rho1, theta)], color, 1, COLOR.night);
      // Beim Vermessen in der Nahansicht zählt nur das Werkzeug am Taster, die anderen verdecken die Sicht
      if (onlyActive && st.id !== session.toolId) return;
      const tool = st.id ? findTool(session.toolTable, st.id) : undefined;
      // Aufnahme auf der Trommelfläche, sichtbar, wenn die Fläche nach vorne zeigt
      const mount = (z0: number, z1: number, half: number, color: number) =>
        this.poly([at(z0, flat, theta - half), at(z1, flat, theta - half), at(z1, flat, theta + half), at(z0, flat, theta + half)], color, 1, COLOR.night);
      if (st.depth > 0.3) mount(face + 8, face + 30, 0.24, COLOR.greyLight);
      if (!tool) {
        if (st.depth > 0.3) mount(face + 13, face + 25, 0.13, COLOR.night);
        // leerer Platz: Verschlussdeckel
        quad(face + 10, face + 28, flat - 2, flat + 3, behind ? COLOR.greyDark : COLOR.greyLight);
        quad(face + 14, face + 24, flat + 2, flat + 4.5, COLOR.night);
        return;
      }
      const holder = behind ? c('#3b4652') : Math.abs(theta) < 0.02 ? c('#5f6f86') : c('#6f7d92');
      const tip = session.centerFor(tool, carriage);
      const rhoTip = rc - tip.r;
      if (tool.kind === 'drehen-innen' || tool.kind === 'gewinde-innen') {
        // Bohrstange axial in der Aufnahme: Halter, runder Schaft, vorne oben die Wendeplatte
        const shape = this.toolShape(tool);
        const map = (points: readonly Pt[]) => points.map((pt) => at(tip.z + pt.z, rhoTip - pt.r, theta));
        if (shape.block) this.poly(map(shape.block), holder, 1, COLOR.night);
        this.poly(map(shape.body), behind ? COLOR.steelDark : COLOR.grey, 1, COLOR.night);
        this.poly(map(shape.insert), behind ? c('#8f7433') : COLOR.brass);
        if (shape.noseRadius > 0 && Math.abs(theta) < 0.02) this.disc(tip, shape.noseRadius, COLOR.brass);
        return;
      }
      if (isDrillKind(tool.kind)) {
        // axial in der Spannzange: Aufnahme, Schaft, Schneidteil mit echtem Spitzenwinkel
        const shape = this.toolShape(tool);
        const map = (points: readonly Pt[]) => points.map((pt) => at(tip.z + pt.z, rhoTip - pt.r, theta));
        if (shape.block) this.poly(map(shape.block), holder, 1, COLOR.night);
        this.poly(map(shape.body), behind ? COLOR.steelDark : COLOR.grey, 1, COLOR.night);
        this.poly(map(shape.cutting), behind ? COLOR.steelDark : COLOR.steelMid, 1, COLOR.night);
        // Schneidkanten der Spitze hell, beim Spiralbohrer schräge Spannuten
        const R = (tool.diameter ?? 8) / 2;
        const h = drillTipLength(R * 2, tool.insertAngle ?? 118);
        if (!behind) {
          this.poly(map([{ z: 0, r: 0 }, { z: h, r: R }, { z: h, r: R * 0.6 }]), COLOR.steelLight);
          if (tool.kind === 'bohrer') {
            const step = Math.max(2.5, R * 1.6);
            for (let z = h + 1; z + step * 0.6 < shape.cuttingEdgeLength; z += step) {
              this.poly(map([{ z, r: -R }, { z: z + step * 0.35, r: -R }, { z: z + step * 0.6, r: R }, { z: z + step * 0.25, r: R }]), COLOR.steelDark);
            }
          }
        }
        return;
      }
      const shape = this.toolShape(tool);
      const map = (points: readonly Pt[]) => points.map((pt) => at(tip.z + pt.z, rhoTip - pt.r, theta));
      const top = shape.body.reduce((m, pt) => Math.max(m, pt.r), 0);
      const left = shape.body.reduce((m, pt) => Math.min(m, pt.z), 99);
      if (tool.kind === 'abstecher') {
        this.poly(map(shape.body), behind ? COLOR.greyDark : COLOR.grey, 1, COLOR.night);
      } else {
        this.poly(map(shape.body), holder);
        if (!behind) quad(tip.z + left, tip.z + left + 1.2, rhoTip - top, rhoTip - top + 10, COLOR.greyLight);
      }
      // Klemmblock auf der Trommelfläche
      const block = shape.block;
      if (block) {
        const z0 = tip.z + block[0]!.z;
        const z1 = tip.z + block[1]!.z;
        const rho = rhoTip - block[0]!.r;
        quad(z0, z1, flat - 2, rho, behind ? COLOR.greyDark : holder);
        // Klemmschrauben und Kühlmitteldüse
        if (!behind) {
          for (const z of [z0 + 5, z0 + 13, z0 + 21]) quad(z - 1.2, z + 1.2, Math.max(flat, rho - 6), Math.max(flat + 2, rho - 3), COLOR.night);
          const nozzle = this.nozzle(tool, tip);
          quad(nozzle.z - 1.6, nozzle.z + 1.6, rho - 3, rhoTip - (nozzle.r - tip.r), COLOR.coolant);
        }
      }
      this.poly(map(shape.insert), behind ? c('#8f7433') : COLOR.brass);
      if (shape.noseRadius > 0 && Math.abs(theta) < 0.02) this.disc(tip, shape.noseRadius, COLOR.brass);
    };

    // aktiver Platz mit axialem Werkzeug (Bohrer, Bohrstange): eigener Durchgang vor dem Werkstück
    const activeAxial = stations.find((x) => Math.abs(x.theta) < 0.3 && x.id !== null && isAxialTool(findTool(session.toolTable, x.id)?.kind ?? 'drehen-aussen'));
    if (pass === 'achse') {
      if (activeAxial) station(activeAxial);
      return;
    }
    if (pass === 'hinten') {
      for (const st of stations.filter((x) => x.depth < -0.02 && x !== activeAxial).sort((x, y) => x.depth - y.depth)) station(st);
      return;
    }

    // Trommel: hintere Stirnseite, sichtbare Mantelflächen, vordere Stirnseite
    const corner = (z: number, k: number) => at(z, DRUM.radius, angle(0) + ((k + 0.5) * 2 * Math.PI) / n);
    const ring = (z: number) => Array.from({ length: n }, (_, k) => corner(z, k));
    this.poly(ring(back), COLOR.greyDark, 1, COLOR.night);
    for (let k = 0; k < n; k++) {
      const mid = angle(0) + (k * 2 * Math.PI) / n;
      if (Math.sin(mid) < -0.1) continue;
      const shade = Math.cos(mid) > 0.5 ? COLOR.greyDark : Math.cos(mid) > -0.3 ? COLOR.grey : COLOR.greyLight;
      this.poly([corner(face, k - 1), corner(back, k - 1), corner(back, k), corner(face, k)], shade, 1, COLOR.night);
    }
    this.poly(ring(face), COLOR.greyLight, 1, COLOR.night);
    const hub = Array.from({ length: 10 }, (_, k) => at(face, DRUM.radius / 3, (k * Math.PI) / 5));
    this.poly(hub, COLOR.grey);

    for (const st of stations.filter((x) => x.depth >= -0.02 && x !== activeAxial).sort((x, y) => Math.abs(y.theta) - Math.abs(x.theta))) station(st);
  }

  /** Revolverstellung: im Programm nach Wechselfortschritt, im JOG schwenkt er zügig nach */
  private turnTurret(session: MachineSession, dt: number): void {
    const slots = session.toolTable.slots;
    const n = slots.length;
    const way = (from: number, to: number) => {
      let d = (((to - from) % n) + n) % n;
      if (d > n / 2) d -= n;
      return d;
    };
    const change = session.toolChange();
    if (change?.to) {
      const to = slots.indexOf(change.to);
      const from = change.from ? slots.indexOf(change.from) : this.turretPos;
      if (to >= 0 && from >= 0) {
        const t = change.t * change.t * (3 - 2 * change.t);
        this.turretPos = from + way(from, to) * t;
        return;
      }
    }
    const target = session.toolId ? slots.indexOf(session.toolId) : -1;
    if (target < 0) return;
    const rest = way(this.turretPos, target);
    this.turretPos += Math.sign(rest) * Math.min(Math.abs(rest), dt * 3.5);
  }

  private toolShape(tool: ToolEntry): ToolShape {
    const key = `${tool.id}:${tool.kind}:${tool.insertAngle}:${tool.noseRadius}:${tool.cuttingWidth}:${tool.diameter}:${tool.overhang}`;
    let shape = this.shapes.get(key);
    if (!shape) {
      shape = buildToolShape(tool);
      this.shapes.set(key, shape);
    }
    return shape;
  }

  private disc(p: PathPoint, radius: number, color: number): void {
    const x = this.x(p.z);
    const y = this.y(p.r);
    if (x < INNER.x + 2 || x > INNER.x + INNER.width - 2 || y < INNER.y + 2 || y > INNER.y + INNER.height - 2) return;
    this.g.fillStyle(color, 1).fillCircle(x, y, Math.max(1, radius * this.scale));
  }

  // ------------------------------------------------------------ Späne, Funken, Kühlung

  /** Kühlmitteldüse am Klemmhalter: beim Abstecher neben der Klinge, sonst über der Platte */
  private nozzle(tool: ToolEntry, tip: PathPoint): PathPoint {
    // Bohrer und Bohrstange: Düse vorne an der Aufnahme, der Strahl läuft fast parallel zum Werkzeug
    if (isAxialTool(tool.kind)) {
      const shape = this.toolShape(tool);
      const end = shape.body.reduce((m, p) => Math.max(m, p.z), 0);
      const top = (shape.block ?? shape.body).reduce((m, p) => Math.max(m, p.r), 0);
      return { z: tip.z + end + 2, r: tip.r + top - 3 };
    }
    const block = this.toolShape(tool).block;
    const r = tip.r + (block?.[0]?.r ?? 25) - 4;
    return tool.kind === 'abstecher' ? { z: tip.z + tool.cuttingWidth / 2 + 3.4, r } : { z: tip.z + (block?.[0]?.z ?? 4) + 3, r };
  }

  /** Wo Kühlmittel und Späne an die Schneide kommen: Bei Bohrer und Bohrstange ist das die Bohrungsöffnung */
  private cutMouth(tool: ToolEntry, tip: PathPoint, front: number | null): PathPoint {
    if (!isAxialTool(tool.kind)) return { z: tip.z + (tool.kind === 'abstecher' ? tool.cuttingWidth / 2 - 0.3 : 0.4), r: tip.r + 0.4 };
    const edge = tool.kind === 'drehen-innen' || tool.kind === 'gewinde-innen' ? tip.r + tool.noseRadius : tip.r + (tool.diameter ?? 8) / 2;
    return { z: Math.max(tip.z, front ?? tip.z) + 0.3, r: edge };
  }

  /** Strahl von der Düse zur Schneide; beim Abstecher läuft er an der Klinge entlang in die Nut, beim Bohren in die Öffnung */
  private drawCoolant(tool: ToolEntry, tip: PathPoint, front: number | null): void {
    const from = this.nozzle(tool, tip);
    const to = this.cutMouth(tool, tip, front);
    const g = this.g;
    for (let i = 0; i < 3; i++) {
      const wobble = (Math.random() - 0.5) * 0.9;
      const a = { x: this.x(from.z + (i - 1) * 0.5), y: this.y(from.r) };
      const b = { x: this.x(to.z + wobble), y: this.y(to.r) };
      const line = clipLine(a.x, a.y, b.x, b.y, INNER);
      if (!line) continue;
      g.lineStyle(this.scale > 3 ? 2 : 1, i === 1 ? COLOR.white : COLOR.coolant, i === 1 ? 0.5 : 0.75).lineBetween(line[0], line[1], line[2], line[3]);
    }
  }

  private drawParticles(session: MachineSession, dt: number): void {
    const cut = session.cut;
    const running = session.run?.state === 'laeuft';
    if (cut) {
      const tool = session.tool;
      const rho = tool?.noseRadius ?? 0;
      const front = session.clamp?.stock.materialFront() ?? null;
      if (running && tool) this.drawCoolant(tool, cut.point, front);
      // Späne kommen bei Bohrer und Bohrstange aus der Bohrungsöffnung
      const mouth = tool && isAxialTool(tool.kind) ? this.cutMouth(tool, cut.point, front) : null;
      const x = mouth ? this.x(mouth.z) : this.x(cut.point.z - rho * 0.7);
      const y = mouth ? this.y(mouth.r) : this.y(cut.point.r - rho);
      const chip = this.chipColor(session);
      const overload = cut.load > SPARK_LOAD;
      const sparkShare = overload ? Math.min(1, 0.55 + (cut.load - 1) * 3) : 0;
      // Funken zeigen Überlast: ein paar Teilchen bleiben auch bei „aus“
      this.spawn += dt * (overload ? 150 : 45) * Math.max(overload ? 0.4 : 0, PARTICLE_SHARE[settings.particles]);
      while (this.spawn > 1) {
        this.spawn -= 1;
        if (this.particles.length >= MAX_PARTICLES) continue;
        const spark = Math.random() < sparkShare;
        const speed = spark ? 110 + Math.random() * 190 : 40 + Math.random() * 70;
        const angle = -Math.PI * (0.15 + Math.random() * 0.6);
        this.particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: spark ? 0.25 + Math.random() * 0.35 : 0.7 + Math.random() * 0.6,
          color: spark ? (Math.random() < 0.5 ? COLOR.warn : c('#ff8a2a')) : chip,
          kind: spark ? 'funke' : 'span',
        });
      }
      if (cut.load > 1.15 && Math.random() < dt * 14) {
        this.particles.push({ x, y, vx: (Math.random() - 0.5) * 14, vy: -22, life: 1.2, color: COLOR.greyLight, kind: 'rauch' });
      }
      // Spritzer, wo der Strahl auftrifft
      if (running && this.particles.length < MAX_PARTICLES && Math.random() < dt * 60) {
        this.particles.push({ x, y, vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 40, life: 0.35, color: COLOR.coolant, kind: 'kuehlung' });
      }
    }
    const g = this.g;
    this.particles = this.particles.filter((p) => {
      p.life -= dt;
      if (p.life <= 0) return false;
      if (p.kind !== 'rauch') p.vy += dt * (p.kind === 'funke' ? 260 : 330);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < INNER.x + 1 || p.x > INNER.x + INNER.width - 3 || p.y < INNER.y + 1 || p.y > INNER.y + INNER.height - 3) return false;
      if (p.kind === 'funke') {
        const tail = 0.03;
        g.lineStyle(1, p.color, Math.min(1, p.life * 4)).lineBetween(p.x, p.y, Math.max(INNER.x, p.x - p.vx * tail), Math.max(INNER.y, p.y - p.vy * tail));
      } else if (p.kind === 'rauch') {
        g.fillStyle(p.color, p.life * 0.3).fillRect(p.x, p.y, 4, 4);
      } else {
        g.fillStyle(p.color, p.kind === 'kuehlung' ? 0.8 : 1).fillRect(Math.round(p.x), Math.round(p.y), 2, p.kind === 'kuehlung' ? 2 : 1);
      }
      return true;
    });
  }

  private drawCrash(point: PathPoint): void {
    const x = Math.min(INNER.x + INNER.width - 14, Math.max(INNER.x + 14, this.x(point.z)));
    const y = Math.min(INNER.y + INNER.height - 14, Math.max(INNER.y + 14, this.y(point.r)));
    this.g.lineStyle(2, COLOR.alarm, 1).strokeCircle(x, y, 9);
    this.g.lineBetween(x - 9, y - 9, x + 9, y + 9);
    this.g.lineBetween(x - 9, y + 9, x + 9, y - 9);
  }

  /** Worauf zeigt die Hand? (nur bei offener Tür) */
  hitTest(session: MachineSession, x: number, y: number): MachineTarget | null {
    if (!this.insideWindow(x, y) || session.door !== 'offen') return null;
    const z = this.z(x);
    const r = this.r(y);
    if (session.fallen) {
      const { stock } = session.fallen;
      const at = this.fallenPose(session.fallen);
      const back = stock.materialBack() ?? stock.zStart;
      if (z > at.z + back - 3 && z < at.z + 3 && Math.abs(r - at.r) < stock.maxRadius() + 3) return 'gefallen';
    }
    if (session.partInChuck) {
      const front = session.clamp?.stock.materialFront() ?? 0;
      if (z > -JAWS.length && z < front + 3 && Math.abs(r) < (session.clamp?.stock.maxRadius() ?? 0) + 4) return 'teil';
    }
    if (z < (session.clamp && !session.partInChuck ? (session.clamp.stock.materialFront() ?? 0) + 2 : BAR_REST + 2) && Math.abs(r) < 44) return 'futter';
    return null;
  }

  /** Bildausschnitt einer Stelle im Arbeitsraum (interne Pixel), für die Markierungen im Tutorial */
  areaRect(session: MachineSession, name: string): Rect | null {
    const clip = (x: number, y: number, right: number, bottom: number): Rect => {
      const left = Math.max(INNER.x, x);
      const top = Math.max(INNER.y, y);
      return { x: left, y: top, width: Math.max(8, Math.min(INNER.x + INNER.width, right) - left), height: Math.max(8, Math.min(INNER.y + INNER.height, bottom) - top) };
    };
    if (name === 'fenster') return { ...INNER };
    if (name === 'futter') {
      const front = session.clamp && !session.partInChuck ? (session.clamp.stock.materialFront() ?? 0) : BAR_REST;
      return clip(INNER.x, this.y(30), this.x(front + 2), this.y(-30));
    }
    if (name === 'teil') {
      if (session.fallen) {
        const at = this.fallenPose(session.fallen);
        const back = session.fallen.stock.materialBack() ?? session.fallen.stock.zStart;
        const r = session.fallen.stock.maxRadius() + 3;
        return clip(this.x(at.z + back - 3), this.y(at.r + r), this.x(at.z + 3), this.y(at.r - r));
      }
      const r = (session.clamp?.stock.maxRadius() ?? 12) + 4;
      return clip(this.x(-JAWS.length), this.y(r), this.x((session.clamp?.stock.materialFront() ?? 0) + 3), this.y(-r));
    }
    return null;
  }

  insideWindow(x: number, y: number): boolean {
    return x > INNER.x && x < INNER.x + INNER.width && y > INNER.y && y < INNER.y + INNER.height;
  }

  /** An welche Fläche wird das Lineal gehalten? X = steht auf dem Außen-Ø, Z = liegt an der Planfläche */
  rulerAxis(session: MachineSession, x: number, y: number): 'X' | 'Z' | null {
    const front = session.clamp?.stock.materialFront();
    if (front === null || front === undefined || !session.clamp || !this.insideWindow(x, y)) return null;
    const z = this.z(x);
    const r = this.r(y);
    const maxR = session.clamp.stock.maxRadius();
    if (z <= front && z > front - 22 && r > maxR - 3) return 'X';
    if (z > front - 1 && z < front + 30 && r < maxR + 25 && r > -maxR - 6) return 'Z';
    return null;
  }

  /** Stahllineal in der Hand: mm-Teilung, angelegt an Planfläche oder Außen-Ø */
  private drawRuler(session: MachineSession, labels: ViewLabel[]): void {
    const mouse = this.ruler;
    const clamp = session.clamp;
    if (!mouse || !clamp || !session.canUseRuler || !this.settled) return;
    const axis = this.rulerAxis(session, mouse.x, mouse.y);
    const length = 60;
    const width = 5;
    const tick = (n: number) => (n % 10 === 0 ? 3.2 : n % 5 === 0 ? 2.3 : 1.4);
    if (!axis) {
      this.pxRect(mouse.x, mouse.y - 6, 180, 12, COLOR.steelLight);
      for (let i = 0; i < 30; i++) this.pxRect(mouse.x + i * 6, mouse.y - 6, 1, i % 5 === 0 ? 6 : 3, COLOR.night);
      return;
    }
    const tip = session.noseCenter();
    const front = clamp.stock.materialFront() ?? 0;
    const maxR = clamp.stock.maxRadius();
    if (!tip) return;
    const rho = session.tool?.noseRadius ?? 0;
    const gap = session.realGap();
    const value = session.readRuler(axis);
    if (!gap || value === null) return;
    const soll = session.controlGap();
    const text = `Ist ${formatDecimal(value, 1)}${soll ? ` · Soll ${formatDecimal(soll[axis], 1)}` : ''} mm`;
    const tone = !soll ? PALETTE.warnYellow : Math.abs(value - soll[axis]) > 0.75 ? PALETTE.alarm : PALETTE.ok;
    if (axis === 'X') {
      const z0 = this.z(mouse.x);
      this.box(z0, z0 + width, maxR, maxR + length, COLOR.steelLight);
      for (let n = 0; n <= length; n++) this.box(z0, z0 + tick(n), maxR + n - 0.08, maxR + n + 0.08, COLOR.night);
      for (let n = 10; n < length; n += 10) this.pushLabel(labels, this.x(z0 + 3.4), this.y(maxR + n), String(n), PALETTE.night);
      const y = this.y(tip.r - rho);
      this.pxRect(this.x(z0) - 4, y, this.x(tip.z) - this.x(z0) + 8, 1, COLOR.alarm);
      this.pushLabel(labels, Math.max(INNER.x + 56, this.x(z0) - 56), y - 7, text, tone);
    } else {
      const r0 = this.r(mouse.y);
      const dir = gap.Z >= 0 ? 1 : -1;
      this.box(front, front + dir * length, r0 - width, r0, COLOR.steelLight);
      for (let n = 0; n <= length; n++) this.box(front + dir * n - 0.08, front + dir * n + 0.08, r0 - tick(n), r0, COLOR.night);
      for (let n = 10; n < length; n += 10) this.pushLabel(labels, this.x(front + dir * n), this.y(r0 - 3.9), String(n), PALETTE.night);
      const x = this.x(tip.z - rho);
      this.pxRect(x, this.y(tip.r), 1, this.y(r0 - width) - this.y(tip.r) + 4, COLOR.alarm);
      this.pushLabel(labels, x, this.y(r0 - width) + 9, text, tone);
    }
  }

  private pushLabel(labels: ViewLabel[], x: number, y: number, text: string, color: string): void {
    if (this.insideWindow(x, y)) labels.push({ x, y, text, color, align: 'center', plain: color === PALETTE.night });
  }

  // ------------------------------------------------------------ Spänewanne und abgestochenes Teil

  private chipColor(session: MachineSession): number {
    return c(CHIP_COLORS[session.job?.materialId ?? ''] ?? PALETTE.steelLight);
  }

  private chipHeight(session: MachineSession, z: number): number {
    const level = Math.min(1, session.chips / 160);
    if (level <= 0.01) return 0;
    const noise = 0.6 + 0.4 * Math.sin(z * 2.1) * Math.sin(z * 0.73 + 1);
    const hill = Math.exp(-(((z - 30) / 34) ** 2));
    return level * (1.5 + 11 * hill * noise);
  }

  private drawChips(session: MachineSession, front: boolean): void {
    const color = this.chipColor(session);
    const shades = [color, COLOR.steelMid, COLOR.steelDark];
    for (let z = -20; z < 110; z += 1) {
      const h = this.chipHeight(session, z) * (front ? 0.55 : 1);
      if (h <= 0.2) continue;
      this.box(z, z + 1, TRAY_FLOOR, TRAY_FLOOR + h, shades[Math.abs(Math.round(z * 7)) % 3]!, 1);
      this.box(z, z + 0.7, TRAY_FLOOR + h * 0.5, TRAY_FLOOR + h * 0.5 + 0.5, shades[Math.abs(Math.round(z * 5 + 1)) % 3]!);
    }
  }

  /** Ruhelage des Teils in den Spänen */
  private fallenRest(fallen: NonNullable<MachineSession['fallen']>): PathPoint {
    const length = -(fallen.stock.materialBack() ?? fallen.stock.zStart);
    // Lage der vorderen Planfläche: nicht unter den Backen, sondern davor
    return { z: Math.max(14, fallen.z) + length, r: TRAY_FLOOR + fallen.stock.maxRadius() + 1.5 };
  }

  private fallenPose(fallen: NonNullable<MachineSession['fallen']>): PathPoint {
    const rest = this.fallenRest(fallen);
    const length = -(fallen.stock.materialBack() ?? fallen.stock.zStart);
    const t = this.fallTime;
    const total = Math.sqrt((2 * -rest.r) / FALL_G);
    if (t >= total) return rest;
    const from = fallen.z + length;
    return { z: from + (rest.z - from) * (t / total), r: -0.5 * FALL_G * t * t };
  }

  private drawFallen(session: MachineSession, dt: number): void {
    const fallen = session.fallen;
    if (fallen !== this.fallSeen) {
      this.fallSeen = fallen;
      this.fallTime = 0;
    }
    if (!fallen) return;
    this.fallTime += dt;
    if (this.held) return;
    const at = this.fallenPose(fallen);
    this.drawStock(fallen.stock, at.z, at.r);
  }

  /** Teil in der Hand, hängt am Mauszeiger */
  private drawHeld(session: MachineSession): void {
    if (!this.held) return;
    const stock = session.fallen?.stock;
    const z = this.z(this.held.x);
    const r = this.r(this.held.y);
    if (stock) this.drawStock(stock, z - (stock.materialBack() ?? stock.zStart) / 2, r);
    else if (session.clamp) {
      const front = session.clamp.stock.materialFront() ?? 0;
      const back = session.clamp.stock.materialBack() ?? 0;
      this.drawStock(session.clamp.stock, z - (front + back) / 2, r);
    }
  }

  private drawHover(session: MachineSession, labels: ViewLabel[]): void {
    if (session.door !== 'offen' || this.held || this.rulerActive || !this.hover) return;
    const g = this.g;
    const frame = (z0: number, z1: number, r0: number, r1: number) => {
      const x = Math.max(INNER.x + 1, this.x(z0));
      const y = Math.max(INNER.y + 1, this.y(r1));
      const x1 = Math.min(INNER.x + INNER.width - 1, this.x(z1));
      const y1 = Math.min(INNER.y + INNER.height - 1, this.y(r0));
      if (x1 > x && y1 > y) g.lineStyle(1, COLOR.warn, 1).strokeRect(x + 0.5, y + 0.5, x1 - x, y1 - y);
      return { x: (x + x1) / 2, y };
    };
    let at: { x: number; y: number } | null = null;
    let text = '';
    if (this.hover === 'gefallen' && session.fallen) {
      const p = this.fallenPose(session.fallen);
      const R = session.fallen.stock.maxRadius() + 1;
      at = frame(p.z + (session.fallen.stock.materialBack() ?? 0) - 1, p.z + 1, p.r - R, p.r + R);
      text = 'Teil aus den Spänen nehmen';
    } else if (this.hover === 'teil' && session.clamp) {
      const R = session.clamp.stock.maxRadius() + 1;
      at = frame(0, (session.clamp.stock.materialFront() ?? 0) + 1, -R, R);
      text = session.canSawOff ? 'Hängt noch an der Stange' : 'Teil herausnehmen';
    } else if (this.hover === 'futter') {
      at = frame(-JAWS.length - 26, 0, -42, 42);
      text = session.clamp && !session.clamp.remainder ? 'Neu spannen' : session.barInSpindle ? 'Material herausziehen' : 'Teil einlegen';
    }
    if (at) labels.push({ x: Math.max(INNER.x + 62, at.x), y: Math.max(INNER.y + 36, at.y - 6), text, color: PALETTE.warnYellow, align: 'center' });
  }

  /** Was zwischen den Backen steckt: Werkstück, Stange in der Spindel oder der leere Anschlag */
  private drawChuckInside(session: MachineSession, labels: ViewLabel[]): void {
    const face = -JAWS.length;
    const ghost = this.ghost;
    if (ghost) {
      // Rohteil wird gerade von Hand herausgezogen bzw. eingelegt
      const back = ghost.length === null ? face : Math.max(face, ghost.front - ghost.length);
      if (ghost.length !== null && ghost.front - ghost.length > face) this.drawStop(ghost.front - ghost.length);
      // ein Halbteil zeigt gleich seine Form aus der 1. Spannung
      if (ghost.stock) this.drawStock(ghost.stock, 0, 0, face);
      else this.cylinder(back, ghost.front, ghost.radius);
      this.box(ghost.required - 0.3, ghost.required + 0.3, -ghost.radius - 6, ghost.radius + 6, COLOR.warn);
      labels.push({ x: this.x(ghost.required), y: this.y(-ghost.radius - 10), text: `Programm ${formatDecimal(ghost.required, 1)}`, color: PALETTE.warnYellow, align: 'center' });
      return;
    }
    const heldFromChuck = this.held !== null && !session.fallen;
    if (session.clamp && !heldFromChuck) {
      this.drawStock(session.clamp.stock, 0, 0, face, session.spindle.on);
      return;
    }
    if (session.barInSpindle) this.cylinder(face, BAR_REST, (session.blankDiameter || 20) / 2);
    else this.drawStop(session.stop?.back ?? face + 2);
  }

  /** Anschlag im Futter: Stange mit Teller, an dem die Rückseite des Teils anliegt */
  private drawStop(back: number): void {
    const face = -JAWS.length;
    // sitzt er tief im Futter, wird er zum Erkennen etwas vorgezogen gezeichnet
    const front = Math.max(face + 6, Math.min(back, 0));
    this.box(face, front - 2.5, -2.5, 2.5, COLOR.steelMid);
    this.box(front - 3, front, -7, 7, COLOR.steel);
    this.box(front - 1, front, -7, 7, COLOR.steelLight);
  }

  private cylinder(z0: number, z1: number, radius: number): void {
    for (const [a, b, color] of BANDS) this.box(z0, z1, radius * b, radius * a, color);
    this.box(z1 - 0.6, z1, -radius, radius, COLOR.steelLight);
  }

  // ------------------------------------------------------------ Maschinengehäuse und Tür

  private drawFrame(session: MachineSession): void {
    const g = this.g;
    // Verkleidung rund ums Fenster
    g.fillStyle(COLOR.housing, 1);
    g.fillRect(0, 12, 640, WINDOW.y - 12);
    g.fillRect(0, WINDOW.y, WINDOW.x, WINDOW.height);
    g.fillRect(WINDOW.x + WINDOW.width, WINDOW.y, 640 - WINDOW.x - WINDOW.width, WINDOW.height);
    g.fillRect(0, WINDOW.y + WINDOW.height, 640, 360 - WINDOW.y - WINDOW.height);
    g.fillStyle(COLOR.housingLight, 1).fillRect(0, 12, 640, 1);
    // Türrahmen
    const open = session.door === 'offen';
    g.fillStyle(COLOR.housingDark, 1);
    g.fillRect(WINDOW.x, WINDOW.y, WINDOW.width, 7);
    g.fillRect(WINDOW.x, WINDOW.y + WINDOW.height - 7, WINDOW.width, 7);
    g.fillRect(WINDOW.x, WINDOW.y, 7, WINDOW.height);
    g.fillRect(WINDOW.x + WINDOW.width - 7, WINDOW.y, 7, WINDOW.height);
    g.lineStyle(1, COLOR.night, 1).strokeRect(INNER.x - 0.5, INNER.y - 0.5, INNER.width + 1, INNER.height + 1);
    g.lineStyle(1, COLOR.housingLight, 1).strokeRect(WINDOW.x + 0.5, WINDOW.y + 0.5, WINDOW.width - 1, WINDOW.height - 1);
    if (open) {
      // Schiebetür steht rechts, man sieht nur noch ihre Kante
      g.fillStyle(COLOR.housingLight, 1).fillRect(INNER.x + INNER.width - 10, INNER.y, 10, INNER.height);
      g.fillStyle(COLOR.housingDark, 1).fillRect(INNER.x + INNER.width - 10, INNER.y, 1, INNER.height);
      g.fillStyle(COLOR.night, 1).fillRect(INNER.x + INNER.width - 6, INNER.y + INNER.height / 2 - 14, 3, 28);
    } else {
      // Scheibe: Spiegelungen und Griff
      g.fillStyle(COLOR.white, 0.06);
      const p = (x: number, y: number) => new Phaser.Math.Vector2(INNER.x + x, INNER.y + y);
      g.fillPoints([p(40, 0), p(74, 0), p(14, INNER.height), p(0, INNER.height), p(0, 130)], true);
      g.fillPoints([p(92, 0), p(104, 0), p(44, INNER.height), p(32, INNER.height)], true);
      g.fillStyle(COLOR.greyLight, 1).fillRect(WINDOW.x + WINDOW.width - 5, WINDOW.y + WINDOW.height / 2 - 16, 3, 32);
    }
    // Signalleuchte oben am Türrahmen, wie in der Werkstatt: rot = Crash oder Störung, gelb = wartet, grün = läuft
    const lamp = machineStatus(session).lamp;
    const [red, yellow, green] = [lamp === 'rot', lamp === 'gelb', lamp === 'gruen' || session.probeRun !== null];
    const lx = WINDOW.x + WINDOW.width / 2 - 27;
    g.fillStyle(COLOR.night, 1).fillRect(lx, WINDOW.y + 1, 54, 6);
    for (const [i, [on, color, dark]] of ([[red, COLOR.alarm, c('#4a1d17')], [yellow && !green, COLOR.warn, c('#4a3d14')], [green, COLOR.ok, c('#1f3d22')]] as const).entries()) {
      const x = lx + 1 + i * 18;
      if (on) g.fillStyle(color, 0.3).fillRect(x - 1, WINDOW.y - 1, 18, 10);
      g.fillStyle(on ? color : dark, 1).fillRect(x, WINDOW.y + 2, 16, 4);
    }
  }

  /** Für neue Aufträge: Kamera zurück auf die Übersicht */
  reset(): void {
    this.near = false;
    this.scale = SCALE_FAR;
    this.center = { ...FAR_CENTER };
    this.particles = [];
    this.probeSlide = 0;
    this.ruler = null;
    this.rulerActive = false;
    this.held = null;
    this.hover = null;
    this.ghost = null;
    this.guide = null;
  }
}
