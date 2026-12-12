import * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { catKey, playerKey, WALK_FRAMES, type Facing } from '../art/characterSprites';
import { heinzKey } from '../art/heinzSprites';
import { latheLamp, LATHE_WINDOW, PC_SCREEN } from '../art/workshopSprites';
import { LIMITS } from '../cnc/machineSession';
import { Cat } from '../core/cat';
import { Companion, HEINZ_SAYINGS, heinzPresent } from '../core/companion';
import { PARTICLE_SHARE } from '../core/settings';
import type { Game, MachineSlot } from '../core/game';
import type { KeyActionId } from '../core/keys';
import { TILE, TileMap, type Point, type TileRect } from '../core/grid';
import { entranceOf, type LayoutItem } from '../core/layout';
import { machineStatus, type MachineStatus } from '../core/machineStatus';
import type { Order } from '../core/orders';
import { describeStock } from '../core/materialStore';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/scaling';
import { findLoader } from '../data/automation';
import { MAIN_LESSONS } from '../data/lessons';
import { CHIP_COLORS } from '../data/materials';
import { findPart } from '../data/parts';
import { CONDITION_LOW, COOLANT_LOW } from '../data/upkeep';
import { SHIFT_END, SHIFT_START } from '../data/shift';
import { CAT_START, COFFEE_TEXTS, HEINZ_START, OBJECT_TEMPLATES, PLAYER_START, REACH, WALK_SPEED, type FixedObjectId, type WorkshopObject, type WorkshopObjectId } from '../data/workshop';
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
import { materialView, toolView, uiButton } from '../ui/warehouseViews';
import { scrapView } from '../ui/expansionViews';
import { WorkshopUI, type WindowButton } from '../ui/workshopUI';

/** Werkstatt in der Draufsicht: herumlaufen und Plätze benutzen. Zeichnet nur den Zustand des Kerns. */

const ZOOM = 2;
const WALL_H = 32;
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

/** Eine Maschine im Bild */
interface MachineView {
  slot: MachineSlot;
  object: WorkshopObject;
  image: Phaser.GameObjects.Image;
  loader: Phaser.GameObjects.Image | null;
  fx: Phaser.GameObjects.Graphics;
  chips: Chip[];
  phase: number;
}

/** Was im Baumodus gerade in der Hand ist */
interface Held {
  item: LayoutItem;
  images: Phaser.GameObjects.Image[];
  /** Kachel unter der Maus */
  x: number;
  y: number;
}

export class WorkshopScene extends Phaser.Scene {
  private state!: Game;
  private ui: WorkshopUI | null = null;
  private map!: TileMap<WorkshopObject>;
  private objects: WorkshopObject[] = [];
  private roomW = 0;
  private roomH = 0;
  private center = { x: 80, y: 52 };
  /** Halle, für die das Bild gebaut ist */
  private roomId = '';
  /** Stand der Einrichtung, für den die Bilder gebaut sind */
  private layoutKey = '';
  private pos: Point = { ...PLAYER_START };
  private facing: Facing = 'down';
  private walkTime = 0;
  /** gedrückte Lauftasten mit ihrer Richtung */
  private readonly held = new Map<string, readonly [number, number]>();
  /** Weg nach einem Mausklick und was am Ende benutzt wird */
  private path: Point[] = [];
  private pending: WorkshopObject | null = null;
  private player!: Phaser.GameObjects.Image;
  private marker!: Phaser.GameObjects.Graphics;
  private light!: Phaser.GameObjects.Graphics;
  private wallClock!: Phaser.GameObjects.Graphics;
  private grid!: Phaser.GameObjects.Graphics;
  private readonly images = new Map<string, Phaser.GameObjects.Image>();
  /** Bilder der Einrichtung (werden beim Umstellen neu gebaut) */
  private furniture: Phaser.GameObjects.GameObject[] = [];
  private machines: MachineView[] = [];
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
  private radioImage!: Phaser.GameObjects.Image;
  private lastFrame = performance.now();
  private overlayKey = '';
  private savedMinute = 0;
  private dayEndShown = false;
  /** Baumodus */
  private building = false;
  private hand: Held | null = null;

  constructor() {
    super('Workshop');
  }

  create(): void {
    // Die Szene kann mit einem anderen Spielstand oder nach einem Umzug neu beginnen
    this.images.clear();
    this.held.clear();
    this.furniture = [];
    this.machines = [];
    this.path = [];
    this.pending = null;
    this.motes = [];
    this.overlayKey = '';
    this.dayEndShown = false;
    this.wayDone = 0;
    this.building = false;
    this.hand = null;
    this.lastFrame = performance.now();
    this.state = this.registry.get('game') as Game;
    const property = this.state.property;
    this.roomId = property.id;
    this.roomW = property.width * TILE;
    this.roomH = property.height * TILE;
    this.center = { x: this.roomW / 2, y: 52 };
    this.savedMinute = this.state.clock.total;
    this.rebuildMap();
    const door = entranceOf(property.width, property.height);
    const start = property.id === 'garage' ? PLAYER_START : { x: door.x * TILE + TILE / 2, y: door.y * TILE + TILE - 5 };
    this.pos = { ...(this.state.player ?? start) };
    // Steht die gespeicherte Stelle jetzt im Weg, beginnt man am Eingang
    if (!this.map.fits(this.pos.x, this.pos.y)) this.pos = { ...start };
    this.cameras.main.setBackgroundColor(PALETTE.night).setZoom(ZOOM).centerOn(this.center.x, this.center.y);

    this.buildRoom();
    this.buildFurniture();
    const parent = this.game.canvas.parentElement;
    if (!parent) throw new Error('Canvas hat kein Elternelement.');
    this.ui = new WorkshopUI(parent, this.state, { endShift: () => this.endShift(), openMenu: () => openPause(), toggleBuild: () => this.toggleBuild(), place: (id) => this.pickUnplaced(id) });
    registerWorkshop({ view: () => this.ui?.view ?? { window: null, pc: null }, active: () => this.active, area: (name) => this.objectBox(name), pos: () => this.pos });

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onClick(p.worldX, p.worldY));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (this.building) {
        this.moveHand(p.worldX, p.worldY);
        return;
      }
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
    const welcome = this.registry.get('workshopMessage') as string | undefined;
    if (welcome) {
      this.registry.remove('workshopMessage');
      this.ui.tell(welcome);
    }
  }

  private get active(): boolean {
    return this.ui !== null && this.scene.isActive();
  }

  // ------------------------------------------------------------ Einrichtung aus dem Kern

  /** Plätze der Werkstatt aus dem Layout des Kerns */
  private buildObjects(): WorkshopObject[] {
    const list: WorkshopObject[] = [];
    for (const item of this.state.layout) {
      const tiles = { x: item.x, y: item.y, width: item.width, height: item.height };
      if (item.kind === 'maschine') {
        const slot = this.state.slotById(item.machine);
        if (!slot) continue;
        list.push({ id: item.id as WorkshopObjectId, label: slot.label, action: 'bedienen', sprite: slot.data.sprite, tiles });
      } else if (item.kind === 'objekt' && item.id in OBJECT_TEMPLATES) {
        const t = OBJECT_TEMPLATES[item.id as FixedObjectId];
        list.push({ id: item.id as WorkshopObjectId, label: t.label, action: t.action, sprite: t.sprite, tiles });
      }
    }
    return list;
  }

  private layoutSignature(): string {
    const s = this.state;
    return `${s.property.id}|${s.layout.map((i) => `${i.id}:${i.x},${i.y},${i.width}`).join(';')}|${s.unplaced.length}|${s.machines.length}`;
  }

  private rebuildMap(): void {
    this.objects = this.buildObjects();
    const decor: TileRect[] = this.state.layout.filter((i) => i.kind === 'deko').map((i) => ({ x: i.x, y: i.y, width: i.width, height: i.height }));
    this.map = new TileMap<WorkshopObject>(this.state.property.width, this.state.property.height, this.objects, decor);
    this.layoutKey = this.layoutSignature();
    if (this.cat) this.cat.map = this.map;
    if (this.heinz) this.heinz.map = this.map;
  }

  /** Bildpunkt einer Weltstelle auf dem Bildschirm (interne Pixel) */
  private toScreen(x: number, y: number): { x: number; y: number } {
    return { x: (x - this.center.x) * ZOOM + GAME_WIDTH / 2, y: (y - this.center.y) * ZOOM + GAME_HEIGHT / 2 };
  }

  // ------------------------------------------------------------ Raum aufbauen

  private buildRoom(): void {
    const W = this.roomW;
    const H = this.roomH;
    const garage = this.state.property.id === 'garage';
    const place = (key: string, x: number, y: number, depth: number) => this.add.image(x, y, key).setOrigin(0, 0).setDepth(depth);
    this.add.rectangle(-6, -WALL_H, W + 12, H + WALL_H + 8, c(PALETTE.wallDark)).setOrigin(0, 0).setDepth(-200);
    this.add.rectangle(-5, -WALL_H, W + 10, H + WALL_H + 6, c(PALETTE.wall)).setOrigin(0, 0).setDepth(-199);
    const width = this.state.property.width;
    for (let y = 0; y < this.state.property.height; y++) {
      for (let x = 0; x < width; x++) place(`ws-floor-${(x * 7 + y * 5 + ((x * y) % 3)) % 3}`, x * TILE, y * TILE, -190);
    }
    for (let x = 0; x < width; x++) place('ws-wall', x * TILE, -WALL_H, -180);
    // Fenster, Tor, Poster, Feuerlöscher, Lampen
    const windows = garage ? [64] : Array.from({ length: Math.max(1, Math.floor((W - 64) / 96)) }, (_, i) => 64 + i * 96);
    for (const x of windows) place('ws-window', x, -WALL_H + 2, -179);
    place('ws-gate', Math.floor(W / 2) - 24, H, -178);
    place('ws-poster', 49, -28, -177);
    place('ws-loescher', W - 44, -18, -177);
    const count = Math.max(3, Math.round(W / 56));
    const lamps = garage ? [18, 88, 134] : Array.from({ length: count }, (_, i) => Math.round(18 + (i * (W - 44)) / (count - 1)));
    for (const x of lamps) this.add.image(x, -WALL_H - 1, 'ws-lampe').setOrigin(0.5, 0).setDepth(905);
    this.lampX = lamps;
    // Boden: Flecken und Späne
    place('ws-fleck', W - 42, 60, -176);
    place('ws-fleck', 60, 98, -176).setFlipX(true);
    place('ws-fleck', 4, 66, -176);
    place('ws-bodenspaene', 2, 64, -175).setScale(0.8);
    this.radioImage = place('ws-radio', W - 14, -13, 16.5);
    this.images.set('radio', this.radioImage);
    this.cat = new Cat(this.map, garage ? CAT_START : { x: Math.min(W - 24, CAT_START.x + 40), y: CAT_START.y });
    this.catImage = this.add.image(this.cat.x, this.cat.y, catKey('sit')).setOrigin(0.5, 1);
    const door = entranceOf(this.state.property.width, this.state.property.height);
    this.heinzStart = garage ? HEINZ_START : { x: door.x * TILE + TILE / 2 + 8, y: door.y * TILE + TILE - 2 };
    this.heinz = new Companion(this.map, this.heinzStart);
    this.heinzImage = this.add.image(this.heinz.x, this.heinz.y, heinzKey('down', 0)).setOrigin(0.5, 1).setVisible(false);
    this.heinzHere = false;
    this.ambient = this.add.graphics().setDepth(902);
    this.mailIcon = this.add.image(30, 58, 'ws-mail').setDepth(1001).setVisible(false);
    this.parcelIcon = this.add.image(136, 66, 'ws-paket').setDepth(1001).setVisible(false);
    this.player = this.add.image(this.pos.x, this.pos.y, playerKey('down', 0)).setOrigin(0.5, 1);
    this.light = this.add.graphics().setDepth(900);
    this.marker = this.add.graphics().setDepth(1000);
    this.wallClock = this.add.graphics().setDepth(-177);
    this.grid = this.add.graphics().setDepth(950);
  }

  private lampX: number[] = [];
  private heinzStart: Point = { ...HEINZ_START };

  /** Einrichtung zeichnen (nach dem Umstellen neu) */
  private buildFurniture(): void {
    for (const thing of this.furniture) thing.destroy();
    for (const m of this.machines) m.fx.destroy();
    this.furniture = [];
    this.machines = [];
    for (const key of [...this.images.keys()]) if (key !== 'radio') this.images.delete(key);
    const keep = <T extends Phaser.GameObjects.GameObject>(thing: T): T => {
      this.furniture.push(thing);
      return thing;
    };
    // Teppich unter dem Büro
    const desk = this.objects.find((o) => o.id === 'buero');
    if (desk) keep(this.add.image(desk.tiles.x * TILE, desk.tiles.y * TILE, 'ws-rug').setOrigin(0, 0).setDepth(-178));
    for (const item of this.state.layout.filter((i) => i.kind === 'deko' && i.sprite)) {
      const bottom = (item.y + item.height) * TILE;
      keep(this.add.image((item.x + item.width / 2) * TILE, bottom, item.sprite!).setOrigin(0.5, 1).setDepth(bottom - 0.5));
    }
    for (const object of this.objects) {
      const t = object.tiles;
      const bottom = (t.y + t.height) * TILE;
      const slot = object.id.startsWith('drehmaschine') ? this.state.machines.find((m) => this.state.objectIdOf(m) === object.id) : undefined;
      if (!slot) {
        this.images.set(object.id, keep(this.add.image(t.x * TILE, bottom, object.sprite).setOrigin(0, 1).setDepth(bottom)));
        continue;
      }
      const loaderWidth = findLoader(slot.loaderId)?.width ?? 0;
      const loader = loaderWidth > 0 ? keep(this.add.image(t.x * TILE, bottom, `ws-lader-${loaderWidth}`).setOrigin(0, 1).setDepth(bottom - 0.1)) : null;
      const image = keep(this.add.image((t.x + loaderWidth) * TILE, bottom, object.sprite).setOrigin(0, 1).setDepth(bottom));
      this.images.set(object.id, image);
      // Warnstreifen vor der Maschine
      const left = (t.x + loaderWidth) * TILE - 4;
      const right = (t.x + t.width) * TILE + 4;
      for (let x = left; x < right; x += 16) keep(this.add.image(x, bottom + 18, 'ws-warnstreifen').setOrigin(0, 0).setDepth(-176).setAlpha(0.8).setCrop(0, 0, Math.min(16, right - x), 4));
      keep(this.add.image(image.x + 34, bottom + 1, 'ws-bodenspaene').setOrigin(0, 0).setDepth(-175));
      const fx = this.add.graphics().setDepth(image.depth + 0.5);
      this.machines.push({ slot, object, image, loader, fx, chips: [], phase: 0 });
    }
  }

  /** Nach Kauf, Umbau oder Umzug: Bild an den Kern anpassen */
  private followLayout(): void {
    if (this.state.property.id !== this.roomId) {
      this.registry.set('workshopMessage', `Neue Werkstatt: ${this.state.property.name}. Mit „Bauen“ oben stellst du alles um.`);
      this.state.player = null;
      this.scene.restart();
      return;
    }
    if (this.layoutSignature() === this.layoutKey) return;
    this.rebuildMap();
    this.buildFurniture();
    if (!this.map.fits(this.pos.x, this.pos.y)) this.pos = this.entrancePoint();
  }

  private entrancePoint(): Point {
    const door = entranceOf(this.state.property.width, this.state.property.height);
    return { x: door.x * TILE + TILE / 2, y: door.y * TILE + TILE - 5 };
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
    if (this.building) {
      if (event.code === 'Escape') {
        event.preventDefault();
        if (this.hand) this.dropHand();
        else this.toggleBuild();
      }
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
    for (const object of this.objects) {
      const image = this.images.get(object.id);
      const view = this.machines.find((m) => m.object === object);
      const hit = image?.getBounds().contains(x, y) || view?.loader?.getBounds().contains(x, y);
      if (!hit) continue;
      if (!best || image!.depth > this.images.get(best.id)!.depth) best = object;
    }
    return best;
  }

  private onClick(x: number, y: number): void {
    if (!this.ui || this.ui.windowOpen || paused()) return;
    if (this.building) {
      this.buildClick(x, y);
      return;
    }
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

  // ------------------------------------------------------------ Baumodus

  private toggleBuild(): void {
    if (!this.ui) return;
    if (this.building) {
      if (this.hand) this.dropHand();
      this.building = false;
      this.grid.clear();
      this.ui.setBuildPanel(null);
      if (!this.map.fits(this.pos.x, this.pos.y)) this.pos = this.entrancePoint();
      saveGame(this.state);
      return;
    }
    this.ui.closeWindow();
    this.onBlur();
    this.building = true;
    this.state.track('baumodus');
    this.ui.setBuildPanel(this.buildInfo());
  }

  private buildInfo(): { text: string; unplaced: { id: string; label: string }[] } {
    const label = (item: LayoutItem) => (item.kind === 'maschine' ? (this.state.slotById(item.machine)?.label ?? 'Maschine') : item.id in OBJECT_TEMPLATES ? OBJECT_TEMPLATES[item.id as FixedObjectId].label : 'Schmuck');
    const text = this.hand
      ? `${label(this.hand.item)} in der Hand: Klick auf eine freie Stelle stellt es ab, Esc legt es zurück.`
      : 'Klick auf ein Ding, um es aufzuheben. Gänge und Eingang müssen frei bleiben.';
    return { text, unplaced: this.state.unplaced.map((i) => ({ id: i.id, label: label(i) })) };
  }

  /** Kachel unter einer Weltstelle */
  private tileAt(x: number, y: number): { x: number; y: number } {
    return { x: Math.floor(x / TILE), y: Math.floor(y / TILE) };
  }

  private buildClick(x: number, y: number): void {
    const tile = this.tileAt(x, y);
    if (this.hand) {
      const item = this.hand.item;
      const tx = tile.x - Math.floor(item.width / 2);
      const ty = tile.y - (item.height - 1);
      const result = this.state.moveItem(item.id, tx, ty);
      if (!result.ok) {
        this.ui?.tell(result.message);
        return;
      }
      this.clearHand();
      this.followLayout();
      this.ui?.setBuildPanel(this.buildInfo());
      saveGame(this.state);
      return;
    }
    const item = this.state.layout.find((i) => tile.x >= i.x && tile.x < i.x + i.width && tile.y >= i.y && tile.y < i.y + i.height);
    if (item) this.takeHand(item);
  }

  /** Ding aus der Liste der noch nicht aufgestellten in die Hand nehmen */
  private pickUnplaced(id: string): void {
    const item = this.state.unplaced.find((i) => i.id === id);
    if (!item || !this.building) return;
    if (this.hand) this.dropHand();
    this.takeHand(item);
  }

  private takeHand(item: LayoutItem): void {
    const images: Phaser.GameObjects.Image[] = [];
    if (item.kind === 'maschine') {
      const slot = this.state.slotById(item.machine);
      const lw = findLoader(slot?.loaderId)?.width ?? 0;
      if (lw > 0) images.push(this.add.image(0, 0, `ws-lader-${lw}`).setOrigin(0, 1));
      if (slot) images.push(this.add.image(lw * TILE, 0, slot.data.sprite).setOrigin(0, 1));
    } else if (item.kind === 'deko' && item.sprite) images.push(this.add.image(item.width * 8, 0, item.sprite).setOrigin(0.5, 1));
    else if (item.id in OBJECT_TEMPLATES) images.push(this.add.image(0, 0, OBJECT_TEMPLATES[item.id as FixedObjectId].sprite).setOrigin(0, 1));
    // Abstand jedes Bildes zur linken Kante des Dings merken
    for (const image of images) image.setAlpha(0.7).setDepth(960).setData('dx', image.x);
    this.hand = { item, images, x: item.x, y: item.y };
    // das Original wird blass
    this.images.get(item.id)?.setAlpha(0.35);
    this.machines.find((m) => m.object.id === item.id)?.loader?.setAlpha(0.35);
    this.ui?.setBuildPanel(this.buildInfo());
  }

  private moveHand(x: number, y: number): void {
    const hand = this.hand;
    if (!hand) return;
    const tile = this.tileAt(x, y);
    hand.x = tile.x - Math.floor(hand.item.width / 2);
    hand.y = tile.y - (hand.item.height - 1);
    const left = hand.x * TILE;
    const bottom = (hand.y + hand.item.height) * TILE;
    for (const image of hand.images) image.setPosition(left + ((image.getData('dx') as number | undefined) ?? 0), bottom);
  }

  /** Zurücklegen, ohne zu verschieben */
  private dropHand(): void {
    this.clearHand();
    this.ui?.setBuildPanel(this.buildInfo());
  }

  private clearHand(): void {
    if (!this.hand) return;
    for (const image of this.hand.images) image.destroy();
    this.images.get(this.hand.item.id)?.setAlpha(1);
    this.machines.find((m) => m.object.id === this.hand!.item.id)?.loader?.setAlpha(1);
    this.hand = null;
  }

  /** Raster, belegte Kacheln, Eingang und das Ding in der Hand */
  private drawGrid(): void {
    const g = this.grid;
    g.clear();
    if (!this.building) return;
    const { width, height } = this.state.property;
    g.lineStyle(0.5, 0xffffff, 0.18);
    for (let x = 0; x <= width; x++) g.lineBetween(x * TILE, 0, x * TILE, height * TILE);
    for (let y = 0; y <= height; y++) g.lineBetween(0, y * TILE, width * TILE, y * TILE);
    const door = entranceOf(width, height);
    g.fillStyle(c(PALETTE.warnYellow), 0.25).fillRect(door.x * TILE, door.y * TILE, TILE, TILE);
    const hand = this.hand;
    if (!hand) return;
    const problem = this.state.placementProblem(hand.item.id, hand.x, hand.y);
    g.fillStyle(problem ? c(PALETTE.alarm) : c(PALETTE.ok), 0.35).fillRect(hand.x * TILE, hand.y * TILE, hand.item.width * TILE, hand.item.height * TILE);
    g.lineStyle(1, problem ? c(PALETTE.alarm) : c(PALETTE.ok), 0.9).strokeRect(hand.x * TILE, hand.y * TILE, hand.item.width * TILE, hand.item.height * TILE);
  }

  // ------------------------------------------------------------ Maschinen

  /** An die Maschine: Läuft dort schon ein Auftrag, erst fortsetzen oder abbrechen. */
  private approachMachine(slot: MachineSlot): void {
    this.state.selectMachine(slot.id);
    const s = slot.session;
    const order = this.state.attachedOrder ?? this.state.bookedHere[0] ?? null;
    const automated = slot.loaderId !== null || slot.catcher;
    if (!automated && (!order?.begun || s.crash)) {
      this.enterMachine();
      return;
    }
    const part = order ? findPart(order.partId) : undefined;
    const status = machineStatus(s);
    const body: Node[] = [];
    if (order?.begun) body.push(el('div', undefined, `Auf der Maschine läuft ${order.number} · ${part?.name ?? ''}: ${order.parts.length} von ${order.quantity} Teilen fertig${order.scrap ? `, ${order.scrap} Ausschuss` : ''}.`));
    body.push(el('div', undefined, status.text ? `Maschine: ${status.text}.` : 'Die Maschine steht.'));
    if (automated) {
      const loader = s.loader;
      if (loader) body.push(el('div', undefined, `${loader.name}: ${s.magazine} von ${loader.magazine} Stangen im Magazin.`));
      if (slot.catcher) body.push(el('div', undefined, `Teilefänger: ${s.caughtCount} Teile in der Kiste.`));
      if (s.series.on) body.push(el('div', 'pc-good', `Serie läuft: ${s.series.made} von ${s.series.target} Teilen.`));
      else if (s.seriesNote) body.push(el('div', 'pc-dim', s.seriesNote));
    }
    if (order?.begun) body.push(el('div', 'pc-dim', 'Beim Abbrechen kommt der Auftrag von der Maschine, ein angefangenes Teil ist verloren. Fertige Teile bleiben beim Auftrag, Material, das kein anderer Auftrag braucht, kommt ins Lager.'));
    const buttons: WindowButton[] = [{ label: order?.begun ? 'Fortsetzen' : 'Bedienen', tone: 'go', action: () => this.enterMachine() }];
    if (s.loader && s.magazine < s.loader.magazine) {
      buttons.push({ label: 'Magazin füllen', tone: 'go', action: () => {
        this.ui?.tell(this.state.fillMagazine(slot.id).message);
        saveGame(this.state);
      } });
    }
    if (slot.catcher && s.caughtCount > 0) {
      buttons.push({ label: 'Teilefänger leeren', tone: 'go', action: () => {
        const n = s.emptyCatcher();
        this.state.track('faenger-geleert');
        this.ui?.tell(`${n} Teile aus dem Teilefänger in die Gitterbox gelegt. Sie zählen schon beim Auftrag.`);
      } });
    }
    if (order?.begun && !s.series.on) {
      buttons.push({ label: 'Auftrag abbrechen', tone: 'stop', action: () => {
        const result = this.state.abortOrder(order.id);
        this.ui?.tell(result.message);
        saveGame(this.state);
      } });
    }
    this.ui?.openWindow(`${slot.label}${order ? ` · ${order.number}` : ''}`, body, 'Zurück', undefined, false, buttons, 'maschine');
  }

  private enterMachine(): void {
    this.state.player = { ...this.pos };
    this.state.enterMachine();
    // Die Steuerung gehört zu einer Maschine: an einer anderen beginnt sie neu
    const bound = this.registry.get('testbenchSession');
    if (bound && bound !== this.state.session) this.scene.stop('Testbench');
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

  /** Spänecontainer: Wannen leeren, Schrott verkaufen */
  private openScrap(note: string | null = null): void {
    const body: Node[] = [];
    if (note) body.push(el('div', 'pc-good', note));
    body.push(scrapView(this.state, (result) => {
      saveGame(this.state);
      this.ui?.update();
      this.openScrap(result.message);
    }));
    this.ui?.openWindow('Spänecontainer', body, 'Schließen', undefined, true, [], 'spaene');
  }

  /** Bei mehreren Maschinen: Auswahl, für welche das Fenster gilt */
  private machinePicker(again: () => void): Node[] {
    if (this.state.machines.length < 2) return [];
    const row = el('div', 'pc-row');
    for (const m of this.state.machines) {
      row.append(uiButton(m.label, () => {
        this.state.selectMachine(m.id);
        again();
      }, m === this.state.active ? 'on' : ''));
    }
    return [row];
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
    const image = this.images.get(id) ?? (id === 'drehmaschine' ? this.images.get(this.state.objectIdOf(this.state.active)) : undefined);
    if (!image) return null;
    const b = image.getBounds();
    const p = this.toScreen(b.x, b.y);
    return { x: p.x, y: p.y, width: b.width * ZOOM, height: b.height * ZOOM };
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
    const view = this.machines.find((m) => m.object.id === object.id);
    if (view) {
      this.approachMachine(view.slot);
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
      case 'kaffee': {
        this.state.track('kaffee');
        this.ui?.tell(COFFEE_TEXTS[Math.floor(Math.random() * COFFEE_TEXTS.length)]!);
        const kx = object.tiles.x * TILE;
        const ky = object.tiles.y * TILE;
        for (let i = 0; i < 5; i++) this.motes.push({ kind: 'dampf', x: kx + 11 + Math.random() * 3, y: ky - 6, vx: 0, vy: -7, age: -i * 0.2, life: 1.6 });
        break;
      }
      case 'saege':
      case 'materiallager':
        this.state.track('lager-offen');
        this.ui?.openWindow(object.label, [materialView(this.state, { changed })], 'Schließen', changed, true, [], object.id);
        break;
      case 'werkzeugwagen': {
        this.state.track('wagen-offen');
        const open = () => this.ui?.openWindow(`${object.label}${this.state.machines.length > 1 ? ` · ${this.state.active.label}` : ''}`, [...this.machinePicker(open), toolView(this.state)], 'Schließen', undefined, true, [], object.id);
        open();
        break;
      }
      case 'versandtisch':
        this.openShipping();
        break;
      case 'werkbank': {
        const open = () => this.ui?.openWindow(`${object.label}${this.state.machines.length > 1 ? ` · ${this.state.active.label}` : ''}`, [...this.machinePicker(open), upkeepView(this.state, changed)], 'Schließen', changed, true, [], object.id);
        open();
        break;
      }
      case 'spaene':
        this.state.track('container-offen');
        this.openScrap();
        break;
    }
  }

  // ------------------------------------------------------------ Tagesablauf

  private endShift(): void {
    if (!this.ui || this.dayEndShown) return;
    if (this.building) this.toggleBuild();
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
    this.followLayout();
    if (!this.ui) return;
    if (paused()) {
      this.held.clear();
      return;
    }
    if (!ui.windowOpen && !this.building) {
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
    const frozen = this.state.speed === 0 || ui.windowOpen || this.building;
    for (const view of this.machines) this.drawMachine(view, dt, machineStatus(view.slot.session), frozen);
    this.drawCat(ui.windowOpen || this.building ? 0 : dt);
    this.drawHeinz(ui.windowOpen || this.building ? 0 : dt);
    this.drawAmbient(dt, ui.windowOpen);
    this.drawLight();
    this.drawMarker(now);
    this.drawGrid();
    const desk = this.images.get('buero');
    const ship = this.images.get('versandtisch');
    this.mailIcon.setVisible(this.state.orders.unread > 0 && !ui.windowOpen && desk !== undefined);
    if (desk) this.mailIcon.setPosition(desk.x + 30, Math.round((desk.y - 38 + Math.sin(now / 260) * 2) * 2) / 2);
    const ready = this.state.orders.active.some((o) => o.status === 'fertig');
    this.parcelIcon.setVisible(ready && !ui.windowOpen && ship !== undefined);
    if (ship) this.parcelIcon.setPosition(ship.x + 24, Math.round((ship.y - 46 + Math.sin(now / 260 + 1) * 2) * 2) / 2);
    ui.update();
    this.updateLabels();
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
      this.heinz.x = this.heinzStart.x;
      this.heinz.y = this.heinzStart.y;
    }
    if (!here) return;
    const card = teaching ? tutorialCard() : null;
    const wanted = card?.object === 'drehmaschine' ? this.state.objectIdOf(this.state.active) : card?.object;
    const target = wanted ? (this.objects.find((o) => o.id === wanted) ?? null) : null;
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
  private drawMachine(view: MachineView, dt: number, status: MachineStatus, paused: boolean): void {
    const g = view.fx;
    const s = view.slot.session;
    g.clear();
    const image = view.image;
    const homeX = image.getData('homeX') as number | undefined ?? image.x;
    image.setData('homeX', homeX);
    const top = image.y - 56;
    const running = status.lamp === 'gruen';
    const cutting = running && s.cut !== null;
    // beim Schnitt zittert die Maschine ganz leicht
    const shake = settings.shake && cutting && !paused && Math.floor(performance.now() / 60) % 2 === 0 ? 0.5 : 0;
    image.setX(homeX + shake);
    const ox = homeX + shake;

    const w = { x: ox + LATHE_WINDOW.x, y: top + LATHE_WINDOW.y, width: LATHE_WINDOW.width, height: LATHE_WINDOW.height };
    if (running) g.fillStyle(c('#39464c'), 1).fillRect(w.x, w.y, w.width, w.height);
    if (s.spindle.on && running && !paused) view.phase += dt * Math.min(18, s.spindle.rpm / 90);
    const axis = w.y + 8;
    // Futter mit umlaufenden Backen
    g.fillStyle(c(PALETTE.machineGrey), 1).fillRect(w.x, axis - 5, 5, 10);
    for (let i = 0; i < 3; i++) {
      const a = view.phase + (i * 2 * Math.PI) / 3;
      const y = axis + Math.sin(a) * 4;
      g.fillStyle(c(Math.cos(a) > 0 ? PALETTE.steelLight : PALETTE.steel), 1).fillRect(w.x + 4, Math.round(y) - 1, 2, 2);
    }
    // Werkstück
    const clamp = s.clamp;
    const chip = c((s.job && CHIP_COLORS[s.job.materialId]) ?? PALETTE.steelLight);
    if (clamp) {
      const front = Math.max(0, Math.min(16, (clamp.stock.materialFront() ?? 0) * 0.28));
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
        view.chips.push({ x: tipX, y: tipY, vx: -8 + Math.random() * 18, vy: -22 + Math.random() * 16, life: 0.45, color: coolant ? c(PALETTE.coolant) : chip });
      }
    }
    view.chips = view.chips.filter((p) => p.life > 0);
    for (const p of view.chips) {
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

    // Stangenlader: Stange schiebt nach, Magazin-Anzeige
    if (view.loader && s.loader) {
      const lx = view.loader.x;
      const ly = view.loader.y - 56;
      if (s.feeding && Math.floor(performance.now() / 200) % 2 === 0) g.fillStyle(c(PALETTE.warnYellow), 1).fillRect(lx + view.loader.width - 7, ly + 18, 4, 2);
      const share = s.magazine / s.loader.magazine;
      g.fillStyle(c(PALETTE.night), 1).fillRect(lx + 3, ly + 44, view.loader.width - 6, 2);
      g.fillStyle(c(share > 0.2 ? PALETTE.ok : PALETTE.alarm), 1).fillRect(lx + 3, ly + 44, Math.round((view.loader.width - 6) * share), 2);
    }

    // Signalleuchte: Feld nach Farbe, rot und gelb blinken
    const blink = settings.lessFlashing || Math.floor(performance.now() / 450) % 2 === 0;
    const field = { rot: 0, gelb: 1, gruen: 2, aus: -1 }[status.lamp];
    if (field >= 0 && (status.lamp === 'gruen' || blink)) {
      const color = [PALETTE.alarm, PALETTE.warnYellow, PALETTE.ok][field]!;
      const lamp = latheLamp(image.width);
      const lx = ox + lamp.x;
      const ly = top + lamp.y + field * 2;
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
  private drawAmbient(dt: number, paused: boolean): void {
    const g = this.ambient;
    g.clear();
    const now = performance.now();
    const { minute } = this.state.clock;
    const day = Math.max(0, Math.min(1, (minute - SHIFT_START) / (SHIFT_END - SHIFT_START)));
    const span = this.roomW - 100;
    // Lampen: morgens und abends heller
    const lamp = !settings.lightEffects ? 0 : 0.02 + 0.05 * Math.max(0, 1 - day / 0.2, (day - 0.75) / 0.25);
    for (const x of this.lampX) {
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
    const coffee = this.objects.find((o) => o.id === 'kaffee');
    if (!paused && settings.particles !== 'aus') {
      this.moteSpawn += dt * PARTICLE_SHARE[settings.particles];
      while (this.moteSpawn > 0.16) {
        this.moteSpawn -= 0.16;
        if (coffee && Math.random() < 0.35) this.motes.push({ kind: 'dampf', x: coffee.tiles.x * TILE + 5 + Math.random() * 3, y: coffee.tiles.y * TILE - 4, vx: (Math.random() - 0.5) * 2, vy: -5 - Math.random() * 3, age: 0, life: 1.6 });
        if (Math.random() < 0.5) this.motes.push({ kind: 'staub', x: 40 + day * span + Math.random() * 40, y: 30 + Math.random() * 50, vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2, age: 0, life: 4 });
        if (settings.radio !== 'aus' && Math.random() < 0.1) this.motes.push({ kind: 'note', x: this.roomW - 8, y: -10, vx: (Math.random() - 0.5) * 6, vy: -9, age: 0, life: 1.8 });
        for (const view of this.machines) {
          if (machineStatus(view.slot.session).lamp === 'gruen' && Math.random() < 0.4) this.motes.push({ kind: 'dampf', x: view.image.x + 22 + Math.random() * 20, y: view.image.y - 44, vx: 1, vy: -6, age: 0, life: 1.1 });
        }
      }
    }
    this.motes = this.motes.filter((m) => m.age < m.life).slice(-200);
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
    const x = 34 + day * (this.roomW - 100);
    const strength = 0.1 * Math.sin(Math.PI * Math.min(0.95, 0.12 + day * 0.8));
    g.fillStyle(0xfff2c0, strength);
    g.fillPoints([new Phaser.Math.Vector2(x, 44), new Phaser.Math.Vector2(x + 34, 44), new Phaser.Math.Vector2(x + 48, 96), new Phaser.Math.Vector2(x + 8, 96)], true);
    const evening = Math.max(0, (day - 0.7) / 0.3);
    const morning = Math.max(0, 1 - day / 0.12);
    if (evening > 0) g.fillStyle(0xd9632a, 0.14 * evening).fillRect(-6, -WALL_H, this.roomW + 12, this.roomH + WALL_H + 8);
    if (morning > 0) g.fillStyle(0x3d5a8c, 0.14 * morning).fillRect(-6, -WALL_H, this.roomW + 12, this.roomH + WALL_H + 8);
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
    const open = this.ui?.windowOpen ?? true;
    const target = open || this.building ? null : this.map.nearest(this.pos, REACH);
    const cat = !target && this.ui !== null && !open && !this.building && this.cat.near(this.pos);
    const heinz = !target && !cat && this.ui !== null && !open && !this.building && this.heinzHere && this.heinz.near(this.pos);
    this.ui?.setHint(this.building ? { label: 'Baumodus', action: 'Ding anklicken und abstellen, Esc beendet' } : (target ?? (cat ? { label: 'Werkstattkatze Span', action: 'streicheln' } : heinz ? { label: 'Meister Heinz', action: this.state.tutorial.paused ? 'Tutorial fortsetzen' : 'ansprechen' } : null)));
    // Heinz wartet mit dem Tutorial: Pfeil über seinem Kopf
    if (this.heinzHere && this.state.tutorial.paused && this.ui && !open) {
      const hx = Math.round(this.heinz.x * 2) / 2;
      const hy = Math.round((this.heinz.y - 35 + Math.sin(now / 420) * 1.5) * 2) / 2;
      g.fillStyle(c(PALETTE.night), 1).fillTriangle(hx - 4.5, hy - 6, hx + 4.5, hy - 6, hx, hy + 1);
      g.fillStyle(c(PALETTE.ok), 1).fillTriangle(hx - 3, hy - 5, hx + 3, hy - 5, hx, hy - 0.5);
    }
    if (!target) return;
    const image = this.images.get(target.id)!;
    // Über einer Drehmaschine steht schon die Statusanzeige, darum zeigt der Pfeil auf ihr Bedienpult
    const lathe = this.machines.some((m) => m.object.id === target.id);
    const x = lathe ? image.x + image.width - 10 : target.tiles.x * TILE + (target.tiles.width * TILE) / 2;
    const base = lathe ? image.y - 39 : image.y - image.height - 2;
    const top = this.center.y - GAME_HEIGHT / 2 / ZOOM + 20;
    const y = Math.max(top, Math.round((base + Math.sin(now / 420) * 1.5) * 2) / 2);
    g.fillStyle(c(PALETTE.night), 1).fillTriangle(x - 5, y - 7, x + 5, y - 7, x, y + 1);
    g.fillStyle(c(PALETTE.warnYellow), 1).fillTriangle(x - 3.5, y - 6, x + 3.5, y - 6, x, y - 0.5);
  }

  private updateLabels(): void {
    this.ui?.setLabels(
      this.machines.map((view) => {
        const s = view.slot.session;
        const status = machineStatus(s);
        const { upkeep } = s;
        const lamp = latheLamp(view.image.width);
        const p = this.toScreen(view.image.x + lamp.x - 4, view.image.y - 48);
        const series = s.series.on ? ` · Serie ${s.series.made}/${s.series.target}` : '';
        const name = this.machines.length > 1 ? `${view.slot.label}: ` : '';
        const bars: { label: string; value: number; tone: string }[] = [
          { label: 'KSS', value: upkeep.coolant, tone: upkeepTone(upkeep.coolant, COOLANT_LOW) },
          { label: 'Zustand', value: upkeep.condition, tone: upkeepTone(upkeep.condition, CONDITION_LOW) },
        ];
        const fill = Math.min(1, s.chipKg / view.slot.data.chipPan);
        // Die Spänewanne zeigt sich erst, wenn sie sich füllt
        if (!view.slot.data.chipConveyor && fill >= 0.5) {
          bars.push({ label: 'Späne', value: fill, tone: fill >= 1 ? 'schlecht' : fill >= 0.8 ? 'knapp' : 'gut' });
        }
        return {
          x: p.x,
          y: p.y,
          text: `${settings.colorBlind ? LAMP_SIGN[status.lamp] : ''}${name}${status.progress === null ? status.text || 'Maschine steht' : `${status.text} ${Math.round(status.progress * 100)} %`}${series}`,
          tone: status.lamp,
          progress: status.progress === null ? null : Math.round(status.progress * 100) / 100,
          bars: bars.map((b) => ({ ...b, value: Math.round(b.value * 50) / 50 })),
        };
      }),
    );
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
