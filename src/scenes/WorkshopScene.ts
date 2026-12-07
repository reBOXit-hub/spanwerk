import * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { catKey, playerKey, WALK_FRAMES, type Facing } from '../art/characterSprites';
import { heinzKey } from '../art/heinzSprites';
import { LATHE_LAMP, LATHE_WINDOW, PC_SCREEN } from '../art/workshopSprites';
import { LIMITS } from '../cnc/machineSession';
import { Cat } from '../core/cat';
import { Companion, HEINZ_SAYINGS, heinzPresent } from '../core/companion';
import { PARTICLE_SHARE } from '../core/settings';
import type { Game } from '../core/game';
import type { KeyActionId } from '../core/keys';
import { TILE, TileMap, type Point } from '../core/grid';
import { machineStatus, type MachineStatus } from '../core/machineStatus';
import type { Order } from '../core/orders';
import { describeStock } from '../core/materialStore';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/scaling';
import { MAIN_LESSONS } from '../data/lessons';
import { CHIP_COLORS } from '../data/materials';
import { findPart } from '../data/parts';
import { CONDITION_LOW, COOLANT_LOW } from '../data/upkeep';
import { SHIFT_END, SHIFT_START } from '../data/shift';
import { CAT_START, COFFEE_TEXTS, DECOR, DECOR_TILES, GARAGE, HEINZ_START, PLAYER_START, REACH, WALK_SPEED, WORKSHOP_OBJECTS, type WorkshopObject } from '../data/workshop';
import { cue } from '../audio/cues';
import { el } from '../ui/dom';
import { switchRadio } from '../ui/soundscape';
import { autosave, saveGame } from '../ui/gameStorage';
import { keyAction } from '../ui/keyBindings';
import { dismissTutorial, openPause, paused, registerWorkshop, resumeTutorial, tickPlay, tutorialActive, tutorialCard } from '../ui/playSession';
import { settings } from '../ui/settingsStore';
import type { Box } from '../ui/tutorialMarks';
import { deliveryReceipt, shippingList } from '../ui/shippingViews';
import { upkeepTone, upkeepView } from '../ui/upkeepView';
import { materialView, toolView } from '../ui/warehouseViews';
import { WorkshopUI } from '../ui/workshopUI';

/** Werkstatt in der Draufsicht: herumlaufen und Plätze benutzen. Zeichnet nur den Zustand des Kerns. */

const ZOOM = 2;
const ROOM_W = GARAGE.width * TILE;
const ROOM_H = GARAGE.height * TILE;
const WALL_H = 32;
const CENTER = { x: ROOM_W / 2, y: 52 } as const;
const c = toColorNumber;

const MOVES: Readonly<Partial<Record<KeyActionId, readonly [number, number]>>> = { hoch: [0, -1], runter: [0, 1], links: [-1, 0], rechts: [1, 0] };

/** Zeichen zur Signalleuchte (Option „Signalleuchte mit Zeichen“) */
const LAMP_SIGN: Readonly<Record<MachineStatus['lamp'], string>> = { gruen: '▶ ', gelb: '‖ ', rot: '✖ ', aus: '' };

interface Chip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: number;
}

interface Mote {
  kind: 'dampf' | 'staub' | 'note' | 'herz';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

export class WorkshopScene extends Phaser.Scene {
  private state!: Game;
  private ui: WorkshopUI | null = null;
  private readonly map = new TileMap<WorkshopObject>(GARAGE.width, GARAGE.height, WORKSHOP_OBJECTS, DECOR_TILES);
  private pos: Point = { ...PLAYER_START };
  private facing: Facing = 'down';
  private walkTime = 0;
  /** gedrückte Lauftasten mit ihrer Richtung */
  private readonly held = new Map<string, readonly [number, number]>();
  /** Weg nach einem Mausklick und was am Ende benutzt wird */
  private path: Point[] = [];
  private pending: WorkshopObject | null = null;
  private player!: Phaser.GameObjects.Image;
  private latheImage!: Phaser.GameObjects.Image;
  private fx!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.Graphics;
  private light!: Phaser.GameObjects.Graphics;
  private wallClock!: Phaser.GameObjects.Graphics;
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  private cat!: Cat;
  private catImage!: Phaser.GameObjects.Image;
  private catTime = 0;
  private heinz!: Companion;
  private heinzImage!: Phaser.GameObjects.Image;
  private heinzHere = false;
  /** gelaufene Strecke seit der letzten Meldung ans Tutorial */
  private wayDone = 0;
  /** Dampf, Staub, Noten und Herzen */
  private motes: Mote[] = [];
  private mailIcon!: Phaser.GameObjects.Image;
  private parcelIcon!: Phaser.GameObjects.Image;
  private ambient!: Phaser.GameObjects.Graphics;
  private moteSpawn = 0;
  private chips: Chip[] = [];
  private radioImage!: Phaser.GameObjects.Image;
  private spindlePhase = 0;
  private lastFrame = performance.now();
  private overlayKey = '';
  private savedMinute = 0;
  private dayEndShown = false;

  constructor() {
    super('Workshop');
  }

  create(): void {
    // Die Szene kann mit einem anderen Spielstand neu beginnen
    this.images.clear();
    this.held.clear();
    this.path = [];
    this.pending = null;
    this.motes = [];
    this.chips = [];
    this.overlayKey = '';
    this.dayEndShown = false;
    this.wayDone = 0;
    this.lastFrame = performance.now();
    this.state = this.registry.get('game') as Game;
    this.savedMinute = this.state.clock.total;
    this.pos = { ...(this.state.player ?? PLAYER_START) };
    // Steht die gespeicherte Stelle jetzt im Weg, beginnt man am Startplatz
    if (!this.map.fits(this.pos.x, this.pos.y)) this.pos = { ...PLAYER_START };
    this.cameras.main.setBackgroundColor(PALETTE.night).setZoom(ZOOM).centerOn(CENTER.x, CENTER.y);

    this.buildRoom();
    const parent = this.game.canvas.parentElement;
    if (!parent) throw new Error('Canvas hat kein Elternelement.');
    this.ui = new WorkshopUI(parent, this.state, { endShift: () => this.endShift(), openMenu: () => openPause() });
    registerWorkshop({ view: () => this.ui?.view ?? { window: null, pc: null }, active: () => this.active, area: (name) => this.objectBox(name), pos: () => this.pos });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onClick(p.worldX, p.worldY));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.input.setDefaultCursor(this.objectAt(p.worldX, p.worldY) || this.radioImage.getBounds().contains(p.worldX, p.worldY) ? 'pointer' : 'default');
    });
    const onSleep = () => {
      this.ui?.setActive(false);
      this.onBlur();
      this.input.setDefaultCursor('default');
      saveGame(this.state);
    };
    const onWake = () => {
      this.ui?.setActive(true);
      this.lastFrame = performance.now();
      saveGame(this.state);
    };
    this.events.on(Phaser.Scenes.Events.SLEEP, onSleep);
    this.events.on(Phaser.Scenes.Events.WAKE, onWake);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.SLEEP, onSleep);
      this.events.off(Phaser.Scenes.Events.WAKE, onWake);
      registerWorkshop(null);
      this.input.setDefaultCursor('default');
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onBlur);
      this.ui?.destroy();
      this.ui = null;
    });
    this.syncOverlay();
  }

  private get active(): boolean {
    return this.ui !== null && this.scene.isActive();
  }

  // ------------------------------------------------------------ Raum aufbauen

  private buildRoom(): void {
    const place = (key: string, x: number, y: number, depth: number) => this.add.image(x, y, key).setOrigin(0, 0).setDepth(depth);
    this.add.rectangle(-6, -WALL_H, ROOM_W + 12, ROOM_H + WALL_H + 8, c(PALETTE.wallDark)).setOrigin(0, 0).setDepth(-200);
    this.add.rectangle(-5, -WALL_H, ROOM_W + 10, ROOM_H + WALL_H + 6, c(PALETTE.wall)).setOrigin(0, 0).setDepth(-199);
    for (let y = 0; y < GARAGE.height; y++) {
      for (let x = 0; x < GARAGE.width; x++) place(`ws-floor-${(x * 7 + y * 5 + ((x * y) % 3)) % 3}`, x * TILE, y * TILE, -190);
    }
    for (let x = 0; x < GARAGE.width; x++) place('ws-wall', x * TILE, -WALL_H, -180);
    place('ws-window', 64, -WALL_H + 2, -179);
    place('ws-rug', 0, 80, -178);
    place('ws-gate', 56, ROOM_H, -178);
    // Wand: Poster, Feuerlöscher, Lampen
    place('ws-poster', 49, -28, -177);
    place('ws-loescher', 116, -18, -177);
    for (const x of [18, 88, 134]) this.add.image(x, -WALL_H - 1, 'ws-lampe').setOrigin(0.5, 0).setDepth(905);
    // Boden: Markierung vor der Maschine, Flecken, Späne
    for (let x = 44; x < 116; x += 16) this.add.image(x, 50, 'ws-warnstreifen').setOrigin(0, 0).setDepth(-176).setAlpha(0.8).setCrop(0, 0, Math.min(16, 116 - x), 4);
    place('ws-bodenspaene', 82, 33, -175);
    place('ws-bodenspaene', 52, 36, -175).setFlipX(true);
    place('ws-fleck', 118, 60, -176);
    place('ws-fleck', 60, 98, -176).setFlipX(true);
    place('ws-fleck', 4, 66, -176);
    place('ws-bodenspaene', 2, 64, -175).setScale(0.8);
    for (const d of DECOR) {
      const bottom = (d.tiles.y + d.tiles.height) * TILE;
      this.add.image((d.tiles.x + d.tiles.width / 2) * TILE, bottom, d.sprite).setOrigin(0.5, 1).setDepth(bottom - 0.5);
    }
    this.radioImage = place('ws-radio', 146, -13, 16.5);
    this.images.set('radio', this.radioImage);
    for (const object of WORKSHOP_OBJECTS) {
      const t = object.tiles;
      const bottom = (t.y + t.height) * TILE;
      const image = this.add.image(t.x * TILE, bottom, object.sprite).setOrigin(0, 1).setDepth(bottom);
      this.images.set(object.id, image);
    }
    this.latheImage = this.images.get('drehmaschine')!;
    this.fx = this.add.graphics().setDepth(this.latheImage.depth + 0.5);
    this.cat = new Cat(this.map, CAT_START);
    this.catImage = this.add.image(this.cat.x, this.cat.y, catKey('sit')).setOrigin(0.5, 1);
    this.heinz = new Companion(this.map, HEINZ_START);
    this.heinzImage = this.add.image(this.heinz.x, this.heinz.y, heinzKey('down', 0)).setOrigin(0.5, 1).setVisible(false);
    this.heinzHere = false;
    this.ambient = this.add.graphics().setDepth(902);
    this.mailIcon = this.add.image(30, 58, 'ws-mail').setDepth(1001).setVisible(false);
    this.parcelIcon = this.add.image(136, 66, 'ws-paket').setDepth(1001).setVisible(false);
    this.player = this.add.image(this.pos.x, this.pos.y, playerKey('down', 0)).setOrigin(0.5, 1);
    this.light = this.add.graphics().setDepth(900);
    this.marker = this.add.graphics().setDepth(1000);
    this.wallClock = this.add.graphics().setDepth(-177);
  }

  // ------------------------------------------------------------ Eingabe

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.active || !this.ui || paused() || event.ctrlKey || event.altKey || event.metaKey) return;
    const action = keyAction(event, 'werkstatt');
    if (this.ui.windowOpen) {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement;
      // Esc schließt immer; die anderen Tasten nur, wenn nichts ausgefüllt wird
      if (event.repeat || (event.code !== 'Escape' && (typing || action !== 'benutzen'))) return;
      event.preventDefault();
      if (event.code === 'Escape') this.ui.closeWindow();
      else this.ui.confirmWindow();
      return;
    }
    const move = action ? MOVES[action] : undefined;
    if (move) {
      event.preventDefault();
      this.held.set(event.code, move);
      this.path = [];
      this.pending = null;
      return;
    }
    if (event.repeat) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      this.onBlur();
      openPause();
      return;
    }
    if (!action) return;
    event.preventDefault();
    if (action === 'benutzen') {
      const target = this.map.nearest(this.pos, REACH);
      if (target) this.use(target);
      else if (this.cat.near(this.pos)) this.petCat();
      else if (this.heinzHere && this.heinz.near(this.pos)) this.talkToHeinz();
    } else if (action === 'pause') this.ui.setSpeed(this.state.speed === 0 ? 1 : 0);
    else if (action === 'radio') this.turnRadio();
    else if (action === 'tempo1') this.ui.setSpeed(1);
    else if (action === 'tempo2') this.ui.setSpeed(2);
    else if (action === 'tempo4') this.ui.setSpeed(4);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.held.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.held.clear();
    this.path = [];
    this.pending = null;
  };

  private objectAt(x: number, y: number): WorkshopObject | null {
    // weiter vorne stehende Dinge verdecken die dahinter
    let best: WorkshopObject | null = null;
    for (const object of WORKSHOP_OBJECTS) {
      const image = this.images.get(object.id);
      if (!image?.getBounds().contains(x, y)) continue;
      if (!best || image.depth > this.images.get(best.id)!.depth) best = object;
    }
    return best;
  }

  private onClick(x: number, y: number): void {
    if (!this.ui || this.ui.windowOpen || paused()) return;
    if (this.radioImage.getBounds().contains(x, y)) {
      this.turnRadio();
      return;
    }
    const object = this.objectAt(x, y);
    if (!object && this.cat.near({ x, y: y + 4 }, 10) && this.cat.near(this.pos, 26)) {
      this.petCat();
      return;
    }
    if (!object && this.heinzHere && this.heinzImage.getBounds().contains(x, y) && this.heinz.near(this.pos, 40)) {
      this.talkToHeinz();
      return;
    }
    if (object) {
      if (this.map.distanceTo(object, this.pos) <= REACH) {
        this.use(object);
        return;
      }
      this.path = this.map.pathTo(object, this.pos) ?? [];
      this.pending = this.path.length > 0 ? object : null;
      return;
    }
    this.pending = null;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    this.path = this.map.findPath(this.pos, (gx, gy) => gx === tx && gy === ty) ?? [];
  }

  /** An die Maschine: Läuft dort schon ein Auftrag, erst fortsetzen oder abbrechen. */
  private approachMachine(): void {
    const order = this.state.attachedOrder ?? this.state.orders.onMachine;
    if (!order?.begun || this.state.session.crash) {
      this.enterMachine();
      return;
    }
    const part = findPart(order.partId);
    const status = machineStatus(this.state.session);
    this.ui?.openWindow(
      `${order.number} · ${part?.name ?? ''}`,
      [
        el('div', undefined, `Auf der Maschine läuft dieser Auftrag: ${order.parts.length} von ${order.quantity} Teilen fertig${order.scrap ? `, ${order.scrap} Ausschuss` : ''}.`),
        el('div', undefined, status.text ? `Maschine: ${status.text}.` : 'Die Maschine steht.'),
        el('div', 'pc-dim', 'Beim Abbrechen kommt der Auftrag von der Maschine, ein angefangenes Teil ist verloren. Fertige Teile bleiben beim Auftrag, Material, das kein anderer Auftrag braucht, kommt ins Lager.'),
      ],
      'Zurück',
      undefined,
      false,
      [
        { label: 'Fortsetzen', tone: 'go', action: () => this.enterMachine() },
        {
          label: 'Auftrag abbrechen',
          tone: 'stop',
          action: () => {
            const result = this.state.abortOrder(order.id);
            this.ui?.tell(result.message);
            saveGame(this.state);
          },
        },
      ],
    );
  }

  private enterMachine(): void {
    this.state.player = { ...this.pos };
    this.state.enterMachine();
    this.scene.switch('Testbench');
  }

  /** Versandtisch: fertige Aufträge verschicken */
  private openShipping(): void {
    this.ui?.openWindow('Versandtisch', shippingList(this.state, (order) => this.ship(order)), 'Schließen', undefined, true, [], 'versandtisch');
  }

  private ship(order: Order): void {
    const result = this.state.shipOrder(order.id);
    saveGame(this.state);
    this.ui?.update();
    if (!result.ok) {
      this.ui?.tell(result.message);
      return;
    }
    const more = this.state.orders.active.some((o) => o.status === 'fertig');
    this.ui?.openWindow(
      `${order.number} verschickt · Abnahme beim Kunden`,
      deliveryReceipt(order),
      'Schließen',
      undefined,
      true,
      more ? [{ label: 'Nächste Sendung', tone: 'go', action: () => this.openShipping() }] : [],
      'abnahme',
    );
  }

  private talkToHeinz(): void {
    this.state.track('heinz');
    const paused = this.state.tutorial.paused;
    const lesson = MAIN_LESSONS.find((l) => l.id === paused?.lesson);
    if (lesson) {
      this.onBlur();
      this.ui?.openWindow(
        'Meister Heinz',
        [
          el('div', undefined, `Schön, dass du wiederkommst! Wir waren bei Lektion ${MAIN_LESSONS.indexOf(lesson) + 1}, „${lesson.title}“.`),
          el('div', 'pc-dim', 'Sollen wir dort weitermachen?'),
        ],
        'Jetzt nicht',
        undefined,
        false,
        [
          { label: 'Tutorial fortsetzen', tone: 'go', action: () => resumeTutorial() },
          { label: 'Nicht mehr erinnern', tone: 'stop', action: () => dismissTutorial() },
        ],
        'heinz',
      );
      return;
    }
    this.ui?.tell(HEINZ_SAYINGS[Math.floor(Math.random() * HEINZ_SAYINGS.length)]!);
  }

  /** Bildausschnitt eines Platzes (interne Pixel), für die Markierungen im Tutorial */
  private objectBox(id: string): Box | null {
    const image = this.images.get(id);
    if (!image) return null;
    const b = image.getBounds();
    return { x: (b.x - CENTER.x) * ZOOM + GAME_WIDTH / 2, y: (b.y - CENTER.y) * ZOOM + GAME_HEIGHT / 2, width: b.width * ZOOM, height: b.height * ZOOM };
  }

  /** Radio: nächster Sender, mit Mausklick oder Taste */
  private turnRadio(): void {
    const station = switchRadio();
    this.state.track('radio');
    this.ui?.tell(station.id === 'aus' ? 'Radio: aus' : `Radio: ${station.label}`);
  }

  private petCat(): void {
    this.cat.pet();
    cue('miau');
    this.state.track('katze');
    for (let i = 0; i < 4; i++) {
      this.motes.push({ kind: 'herz', x: this.cat.x - 8 + i * 5, y: this.cat.y - 14 - (i % 2) * 4, vx: (Math.random() - 0.5) * 6, vy: -10 - Math.random() * 5, age: -i * 0.15, life: 1.4 });
    }
    this.ui?.tell('Span, die Werkstattkatze, schnurrt wie eine gut geschmierte Spindel.');
  }

  private use(object: WorkshopObject): void {
    this.onBlur();
    this.face(object);
    if (object.id === 'drehmaschine') {
      this.approachMachine();
      return;
    }
    const changed = () => {
      saveGame(this.state);
      this.ui?.update();
    };
    switch (object.id) {
      case 'buero':
        this.ui?.openPc(changed);
        break;
      case 'kaffee':
        this.state.track('kaffee');
        this.ui?.tell(COFFEE_TEXTS[Math.floor(Math.random() * COFFEE_TEXTS.length)]!);
        for (let i = 0; i < 5; i++) this.motes.push({ kind: 'dampf', x: 43 + Math.random() * 3, y: -6, vx: 0, vy: -7, age: -i * 0.2, life: 1.6 });
        break;
      case 'saege':
      case 'materiallager':
        this.state.track('lager-offen');
        this.ui?.openWindow(object.label, [materialView(this.state, { changed })], 'Schließen', changed, true, [], object.id);
        break;
      case 'werkzeugwagen':
        this.state.track('wagen-offen');
        this.ui?.openWindow(object.label, [toolView(this.state)], 'Schließen', undefined, true, [], object.id);
        break;
      case 'versandtisch':
        this.openShipping();
        break;
      case 'werkbank':
        this.ui?.openWindow(object.label, [upkeepView(this.state, changed)], 'Schließen', changed, true, [], object.id);
        break;
    }
  }

  // ------------------------------------------------------------ Tagesablauf

  private endShift(): void {
    if (!this.ui || this.dayEndShown) return;
    this.ui.closeWindow();
    this.onBlur();
    this.dayEndShown = true;
    this.state.finishShift();
    this.ui.update();
    this.ui.showDayEnd(() => {
      this.dayEndShown = false;
      this.state.startNextDay();
      saveGame(this.state);
      void autosave(this.state);
      this.ui?.update();
    });
  }

  // ------------------------------------------------------------ Ablauf

  override update(): void {
    this.syncOverlay();
    const now = performance.now();
    const dt = Math.min(0.25, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const ui = this.ui;
    if (!ui) return;
    tickPlay(dt);
    if (paused()) {
      this.held.clear();
      return;
    }
    if (!ui.windowOpen) {
      this.state.tick(dt);
      this.walk(dt);
      if (this.state.clock.shiftOver) this.endShift();
    }
    const arrived = this.state.arrivals.splice(0);
    if (arrived.length > 0) ui.tell(`Lieferung im Materiallager: ${arrived.map((d) => `${d.count} × ${describeStock(d)}`).join(' · ')}`);
    // einmal je Spielstunde sichern
    if (Math.abs(this.state.clock.total - this.savedMinute) >= 60) {
      this.savedMinute = this.state.clock.total;
      this.state.player = { ...this.pos };
      saveGame(this.state);
    }
    this.drawPlayer(dt);
    const status = machineStatus(this.state.session);
    this.drawLathe(dt, status);
    this.drawCat(ui.windowOpen ? 0 : dt);
    this.drawHeinz(ui.windowOpen ? 0 : dt);
    this.drawAmbient(dt, status, ui.windowOpen);
    this.drawLight();
    this.drawMarker(now);
    this.mailIcon.setVisible(this.state.orders.unread > 0 && !ui.windowOpen).setY(Math.round((58 + Math.sin(now / 260) * 2) * 2) / 2);
    const ready = this.state.orders.active.some((o) => o.status === 'fertig');
    this.parcelIcon.setVisible(ready && !ui.windowOpen).setY(Math.round((66 + Math.sin(now / 260 + 1) * 2) * 2) / 2);
    ui.update();
    this.updateLabels(status);
  }

  private walk(dt: number): void {
    let dx = 0;
    let dy = 0;
    for (const way of this.held.values()) {
      dx += way[0];
      dy += way[1];
    }
    const step = WALK_SPEED * dt;
    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      this.turn(dx, dy);
      const next = this.map.move(this.pos, (Math.sign(dx) / length) * step, (Math.sign(dy) / length) * step);
      const way = Math.hypot(next.x - this.pos.x, next.y - this.pos.y);
      const moved = way > 0.01;
      this.noteWay(way);
      this.pos = next;
      this.walkTime = moved ? this.walkTime + dt : 0;
      return;
    }
    let rest = step;
    while (this.path.length > 0 && rest > 0) {
      const target = this.path[0]!;
      const vx = target.x - this.pos.x;
      const vy = target.y - this.pos.y;
      const distance = Math.hypot(vx, vy);
      if (distance <= rest) {
        this.pos = { ...target };
        this.path.shift();
        rest -= distance;
        continue;
      }
      this.turn(vx, vy);
      this.pos = { x: this.pos.x + (vx / distance) * rest, y: this.pos.y + (vy / distance) * rest };
      rest = 0;
    }
    if (rest < step) {
      this.walkTime += dt;
      this.noteWay(step - rest);
    } else this.walkTime = 0;
    if (this.path.length === 0 && this.pending) {
      const object = this.pending;
      this.pending = null;
      this.use(object);
    }
  }

  /** alle 16 Pixel ein „Schritt“ fürs Tutorial */
  private noteWay(way: number): void {
    this.wayDone += way;
    if (this.wayDone < TILE) return;
    this.wayDone = 0;
    this.state.track('schritte');
  }

  /** Meister Heinz: läuft mit oder wartet dort, wo es weitergeht */
  private drawHeinz(dt: number): void {
    const teaching = tutorialActive();
    const here = heinzPresent(this.state, teaching);
    if (here !== this.heinzHere) {
      this.heinzHere = here;
      this.heinzImage.setVisible(here);
      this.heinz.x = HEINZ_START.x;
      this.heinz.y = HEINZ_START.y;
    }
    if (!here) return;
    const card = teaching ? tutorialCard() : null;
    const target = card?.object ? (WORKSHOP_OBJECTS.find((o) => o.id === card.object) ?? null) : null;
    if (dt > 0) this.heinz.update(dt, this.pos, target);
    const h = this.heinz;
    const frame = h.walking ? (1 + Math.floor(h.walkTime * 7)) % WALK_FRAMES : 0;
    this.heinzImage.setTexture(heinzKey(h.facing, frame));
    this.heinzImage.setPosition(Math.round(h.x * ZOOM) / ZOOM, Math.round(h.y * ZOOM) / ZOOM + 1).setDepth(h.y - 0.1);
  }

  /** Zum benutzten Platz hinschauen */
  private face(object: WorkshopObject): void {
    const t = object.tiles;
    if (this.pos.x < t.x * TILE) this.facing = 'right';
    else if (this.pos.x > (t.x + t.width) * TILE) this.facing = 'left';
    else this.facing = t.y * TILE < this.pos.y ? 'up' : 'down';
  }

  private turn(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) this.facing = dx < 0 ? 'left' : 'right';
    else this.facing = dy < 0 ? 'up' : 'down';
  }

  private drawPlayer(dt: number): void {
    const frame = this.walkTime > 0 && dt > 0 ? (1 + Math.floor(this.walkTime * 8)) % WALK_FRAMES : 0;
    this.player.setTexture(playerKey(this.facing, frame));
    // auf halbe Kacheleinheiten runden: ein Bildpixel bei Zoom 2
    this.player.setPosition(Math.round(this.pos.x * ZOOM) / ZOOM, Math.round(this.pos.y * ZOOM) / ZOOM + 1);
    this.player.setDepth(this.pos.y);
  }

  /** Drehmaschine: Futter, Revolver und Späne hinter dem Fenster, Signalleuchte */
  private drawLathe(dt: number, status: MachineStatus): void {
    const g = this.fx;
    const s = this.state.session;
    g.clear();
    const t = WORKSHOP_OBJECTS.find((o) => o.id === 'drehmaschine')!.tiles;
    const homeX = t.x * TILE;
    const top = (t.y + t.height) * TILE - 56;
    const running = status.lamp === 'gruen';
    const paused = this.state.speed === 0 || (this.ui?.windowOpen ?? false);
    const cutting = running && s.cut !== null;
    // beim Schnitt zittert die Maschine ganz leicht
    const shake = settings.shake && cutting && !paused && Math.floor(performance.now() / 60) % 2 === 0 ? 0.5 : 0;
    this.latheImage.setX(homeX + shake);
    const ox = homeX + shake;

    const w = { x: ox + LATHE_WINDOW.x, y: top + LATHE_WINDOW.y, width: LATHE_WINDOW.width, height: LATHE_WINDOW.height };
    if (running) g.fillStyle(c('#39464c'), 1).fillRect(w.x, w.y, w.width, w.height);
    if (s.spindle.on && running && !paused) this.spindlePhase += dt * Math.min(18, s.spindle.rpm / 90);
    const axis = w.y + 8;
    // Futter mit umlaufenden Backen
    g.fillStyle(c(PALETTE.machineGrey), 1).fillRect(w.x, axis - 5, 5, 10);
    for (let i = 0; i < 3; i++) {
      const a = this.spindlePhase + (i * 2 * Math.PI) / 3;
      const y = axis + Math.sin(a) * 4;
      g.fillStyle(c(Math.cos(a) > 0 ? PALETTE.steelLight : PALETTE.steel), 1).fillRect(w.x + 4, Math.round(y) - 1, 2, 2);
    }
    // Werkstück
    const clamp = s.clamp;
    const chip = c((s.job && CHIP_COLORS[s.job.materialId]) ?? PALETTE.steelLight);
    let front = 0;
    if (clamp) {
      front = Math.max(0, Math.min(16, (clamp.stock.materialFront() ?? 0) * 0.28));
      const radius = Math.max(1.5, Math.min(4, clamp.stock.maxRadius() * 0.2));
      g.fillStyle(c(PALETTE.steel), 1).fillRect(w.x + 5, axis - radius, front, radius * 2);
      g.fillStyle(c(PALETTE.steelLight), 1).fillRect(w.x + 5, axis - radius, front, 1);
    }
    // Revolver an seiner wirklichen Stelle, auf das Fenster gestaucht
    const pos = s.carriage();
    const fx = Math.max(0, Math.min(1, (pos.z - LIMITS.zMin) / (LIMITS.zMax - LIMITS.zMin)));
    const fy = Math.max(0, Math.min(1, (pos.x - 40) / 160));
    const tipX = Math.min(w.x + w.width - 8, w.x + 6 + fx * 18);
    const tipY = axis + 3 - fy * 6 + 1;
    g.fillStyle(c(PALETTE.concrete), 1).fillRect(Math.round(tipX), Math.round(tipY), 8, w.y + w.height - Math.round(tipY));
    g.fillStyle(c(PALETTE.brass), 1).fillRect(Math.round(tipX) - 1, Math.round(tipY), 2, 1);

    // Späne und Kühlmittel
    if (cutting && !paused) {
      for (let i = 0; i < Math.round(2 * PARTICLE_SHARE[settings.particles]); i++) {
        const coolant = Math.random() < 0.4;
        this.chips.push({
          x: tipX, y: tipY, vx: -8 + Math.random() * 18, vy: -22 + Math.random() * 16, life: 0.45,
          color: coolant ? c(PALETTE.coolant) : chip,
        });
      }
    }
    this.chips = this.chips.filter((p) => p.life > 0);
    for (const p of this.chips) {
      if (!paused) {
        p.life -= dt;
        p.vy += 90 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      if (p.x < w.x || p.x >= w.x + w.width || p.y < w.y || p.y >= w.y + w.height) continue;
      g.fillStyle(p.color, 1).fillRect(Math.round(p.x * 2) / 2, Math.round(p.y * 2) / 2, 1, 1);
    }
    // Spiegelung der Scheibe
    g.fillStyle(c(PALETTE.white), 0.12).fillRect(w.x + w.width - 7, w.y, 2, w.height).fillRect(w.x + w.width - 4, w.y, 1, w.height);

    // Signalleuchte: Feld nach Farbe, rot und gelb blinken
    const blink = settings.lessFlashing || Math.floor(performance.now() / 450) % 2 === 0;
    const field = { rot: 0, gelb: 1, gruen: 2, aus: -1 }[status.lamp];
    if (field >= 0 && (status.lamp === 'gruen' || blink)) {
      const color = [PALETTE.alarm, PALETTE.warnYellow, PALETTE.ok][field]!;
      const lx = ox + LATHE_LAMP.x;
      const ly = top + LATHE_LAMP.y + field * 2;
      g.fillStyle(c(color), 0.25).fillCircle(lx + 1.5, ly + 1, 5);
      g.fillStyle(c(color), 1).fillRect(lx, ly, 3, 2);
    }
  }

  private drawCat(dt: number): void {
    const cat = this.cat;
    cat.update(dt);
    this.catTime += dt;
    const pose = cat.state === 'laeuft' ? (Math.floor(this.catTime * 6) % 2 === 0 ? 'walkA' : 'walkB') : cat.state === 'schlaeft' ? (Math.floor(this.catTime * 0.8) % 2 === 0 ? 'sleepA' : 'sleepB') : 'sit';
    this.catImage.setTexture(catKey(pose)).setFlipX(cat.flip);
    this.catImage.setPosition(Math.round(cat.x * ZOOM) / ZOOM, Math.round(cat.y * ZOOM) / ZOOM + 1).setDepth(cat.y - 0.2);
  }

  /** Dampf, Staub im Licht, Radiomusik, flackernder Bildschirm, Lampenschein */
  private drawAmbient(dt: number, status: MachineStatus, paused: boolean): void {
    const g = this.ambient;
    g.clear();
    const now = performance.now();
    const { minute } = this.state.clock;
    const day = Math.max(0, Math.min(1, (minute - SHIFT_START) / (SHIFT_END - SHIFT_START)));
    // Lampen: morgens und abends heller
    const lamp = !settings.lightEffects ? 0 : 0.02 + 0.05 * Math.max(0, 1 - day / 0.2, (day - 0.75) / 0.25);
    for (const x of [18, 88, 134]) {
      g.fillStyle(0xffe9a8, lamp).fillTriangle(x - 7, -WALL_H + 7, x + 7, -WALL_H + 7, x + 30, 40).fillTriangle(x - 7, -WALL_H + 7, x + 30, 40, x - 30, 40);
    }
    // PC: laufende Zeile auf dem Bildschirm
    const desk = this.images.get('buero');
    if (desk) {
      const sx = desk.x + PC_SCREEN.x;
      const sy = desk.y - desk.height + PC_SCREEN.y;
      const row = Math.floor(now / 500) % 4;
      g.fillStyle(c(PALETTE.skyLight), 0.8).fillRect(sx + 1, sy + 1 + row * 2, 3 + ((row * 5 + Math.floor(now / 2000)) % 7), 1);
      if (Math.floor(now / 400) % 2 === 0) g.fillStyle(c(PALETTE.ok), 1).fillRect(sx + PC_SCREEN.width - 2, sy + PC_SCREEN.height - 2, 1, 1);
    }
    if (!paused && settings.particles !== 'aus') {
      this.moteSpawn += dt * PARTICLE_SHARE[settings.particles];
      while (this.moteSpawn > 0.16) {
        this.moteSpawn -= 0.16;
        if (Math.random() < 0.35) this.motes.push({ kind: 'dampf', x: 37 + Math.random() * 3, y: -4, vx: (Math.random() - 0.5) * 2, vy: -5 - Math.random() * 3, age: 0, life: 1.6 });
        if (Math.random() < 0.5) this.motes.push({ kind: 'staub', x: 40 + day * 60 + Math.random() * 40, y: 30 + Math.random() * 50, vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2, age: 0, life: 4 });
        if (settings.radio !== 'aus' && Math.random() < 0.1) this.motes.push({ kind: 'note', x: 152, y: -10, vx: (Math.random() - 0.5) * 6, vy: -9, age: 0, life: 1.8 });
        if (status.lamp === 'gruen' && Math.random() < 0.4) this.motes.push({ kind: 'dampf', x: 70 + Math.random() * 20, y: -12, vx: 1, vy: -6, age: 0, life: 1.1 });
      }
    }
    this.motes = this.motes.filter((m) => m.age < m.life).slice(-160);
    for (const m of this.motes) {
      m.age += paused ? 0 : dt;
      if (m.age < 0) continue;
      m.x += m.vx * (paused ? 0 : dt);
      m.y += m.vy * (paused ? 0 : dt);
      const t = m.age / m.life;
      const x = Math.round(m.x * 2) / 2;
      const y = Math.round(m.y * 2) / 2;
      if (m.kind === 'dampf') g.fillStyle(0xffffff, 0.28 * (1 - t)).fillCircle(x + Math.sin(m.age * 4) * 1.2, y, 1 + t * 2.2);
      else if (m.kind === 'staub') g.fillStyle(0xfff6d8, 0.5 * Math.sin(Math.PI * t)).fillRect(x, y, 0.5, 0.5);
      else if (m.kind === 'herz') g.fillStyle(0xe0503c, 1 - t).fillRect(x - 1.5, y, 1.5, 1.5).fillRect(x + 0.5, y, 1.5, 1.5).fillRect(x - 1.5, y + 1, 3.5, 1).fillRect(x - 0.5, y + 2, 1.5, 1);
      else g.fillStyle(c(PALETTE.warnYellow), 1 - t).fillRect(x, y, 1.5, 1.5).fillRect(x + 1, y - 3, 0.5, 3.5).fillRect(x + 1, y - 3, 1.5, 0.5);
    }
  }

  /** Sonnenfleck vom Fenster, Abendstimmung und Wanduhr */
  private drawLight(): void {
    const { minute } = this.state.clock;
    const day = Math.max(0, Math.min(1, (minute - SHIFT_START) / (SHIFT_END - SHIFT_START)));
    const g = this.light;
    g.clear();
    if (settings.lightEffects) this.drawDaylight(g, day);
    this.drawClock(minute);
  }

  private drawDaylight(g: Phaser.GameObjects.Graphics, day: number): void {
    // Der Fleck wandert im Lauf des Tages von links nach rechts
    const x = 34 + day * 60;
    const strength = 0.1 * Math.sin(Math.PI * Math.min(0.95, 0.12 + day * 0.8));
    g.fillStyle(0xfff2c0, strength);
    g.fillPoints([new Phaser.Math.Vector2(x, 44), new Phaser.Math.Vector2(x + 34, 44), new Phaser.Math.Vector2(x + 48, 96), new Phaser.Math.Vector2(x + 8, 96)], true);
    const evening = Math.max(0, (day - 0.7) / 0.3);
    const morning = Math.max(0, 1 - day / 0.12);
    if (evening > 0) g.fillStyle(0xd9632a, 0.14 * evening).fillRect(-6, -WALL_H, ROOM_W + 12, ROOM_H + WALL_H + 8);
    if (morning > 0) g.fillStyle(0x3d5a8c, 0.14 * morning).fillRect(-6, -WALL_H, ROOM_W + 12, ROOM_H + WALL_H + 8);
  }

  private drawClock(minute: number): void {
    const k = this.wallClock;
    k.clear();
    const cx = 40;
    const cy = -24;
    k.fillStyle(c(PALETTE.woodDark), 1).fillCircle(cx, cy, 6);
    k.fillStyle(c(PALETTE.white), 1).fillCircle(cx, cy, 5);
    const hand = (angle: number, length: number) => {
      k.lineStyle(1, c(PALETTE.night), 1).lineBetween(cx, cy, cx + Math.sin(angle) * length, cy - Math.cos(angle) * length);
    };
    hand(((minute / 60) % 12) * (Math.PI / 6), 2.5);
    hand((minute % 60) * (Math.PI / 30), 4);
  }

  /** Pfeil über dem Platz, den E gerade benutzt */
  private drawMarker(now: number): void {
    const g = this.marker;
    g.clear();
    const target = this.ui?.windowOpen ? null : this.map.nearest(this.pos, REACH);
    const cat = !target && this.ui !== null && !this.ui.windowOpen && this.cat.near(this.pos);
    const heinz = !target && !cat && this.ui !== null && !this.ui.windowOpen && this.heinzHere && this.heinz.near(this.pos);
    this.ui?.setHint(target ?? (cat ? { label: 'Werkstattkatze Span', action: 'streicheln' } : heinz ? { label: 'Meister Heinz', action: this.state.tutorial.paused ? 'Tutorial fortsetzen' : 'ansprechen' } : null));
    // Heinz wartet mit dem Tutorial: Pfeil über seinem Kopf
    if (this.heinzHere && this.state.tutorial.paused && this.ui && !this.ui.windowOpen) {
      const hx = Math.round(this.heinz.x * 2) / 2;
      const hy = Math.round((this.heinz.y - 35 + Math.sin(now / 420) * 1.5) * 2) / 2;
      g.fillStyle(c(PALETTE.night), 1).fillTriangle(hx - 4.5, hy - 6, hx + 4.5, hy - 6, hx, hy + 1);
      g.fillStyle(c(PALETTE.ok), 1).fillTriangle(hx - 3, hy - 5, hx + 3, hy - 5, hx, hy - 0.5);
    }
    if (!target) return;
    const image = this.images.get(target.id)!;
    // Über der Drehmaschine steht schon die Statusanzeige, darum zeigt der Pfeil auf ihr Bedienpult
    const lathe = target.id === 'drehmaschine';
    const x = target.tiles.x * TILE + (lathe ? 54 : (target.tiles.width * TILE) / 2);
    const base = lathe ? image.y - 39 : image.y - image.height - 2;
    const top = CENTER.y - GAME_HEIGHT / 2 / ZOOM + 20;
    const y = Math.max(top, Math.round((base + Math.sin(now / 420) * 1.5) * 2) / 2);
    g.fillStyle(c(PALETTE.night), 1).fillTriangle(x - 5, y - 7, x + 5, y - 7, x, y + 1);
    g.fillStyle(c(PALETTE.warnYellow), 1).fillTriangle(x - 3.5, y - 6, x + 3.5, y - 6, x, y - 0.5);
  }

  private updateLabels(status: MachineStatus): void {
    const { upkeep } = this.state.session;
    const t = WORKSHOP_OBJECTS.find((o) => o.id === 'drehmaschine')!.tiles;
    this.ui?.setLabels([
      {
        // endet links neben der Signalleuchte, die bleibt frei
        x: (t.x * TILE + LATHE_LAMP.x - 4 - CENTER.x) * ZOOM + GAME_WIDTH / 2,
        y: ((t.y + t.height) * TILE - 48 - CENTER.y) * ZOOM + GAME_HEIGHT / 2,
        text: `${settings.colorBlind ? LAMP_SIGN[status.lamp] : ''}${status.progress === null ? status.text || 'Maschine steht' : `${status.text} ${Math.round(status.progress * 100)} %`}`,
        tone: status.lamp,
        progress: status.progress === null ? null : Math.round(status.progress * 100) / 100,
        bars: [
          { label: 'KSS', value: upkeep.coolant, tone: upkeepTone(upkeep.coolant, COOLANT_LOW) },
          { label: 'Zustand', value: upkeep.condition, tone: upkeepTone(upkeep.condition, CONDITION_LOW) },
        ].map((b) => ({ ...b, value: Math.round(b.value * 50) / 50 })),
      },
    ]);
  }

  private syncOverlay(): void {
    const canvas = this.game.canvas;
    const zoom = this.scale.zoom;
    const key = `${canvas.offsetLeft},${canvas.offsetTop},${zoom}`;
    if (key === this.overlayKey || !this.ui) return;
    this.overlayKey = key;
    this.ui.sync(canvas.offsetLeft, canvas.offsetTop, zoom);
  }
}
