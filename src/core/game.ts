import { MachineSession } from '../cnc/machineSession';
import type { ToolTable, WorkOffsets } from '../cnc/toolTable';
import type { MachineData } from '../data/machines';
import { MINUTES_PER_SECOND, SHIFT_MINUTES, START_MONEY } from '../data/shift';
import { createStartStock, MaterialStore, type Delivery, type MaterialQuery, type StoreResult } from './materialStore';
import { GameClock, type GameSpeed } from './clock';
import { Economy } from './economy';
import type { SaveData } from './save';
import { addProduct, plateType, startPlates, type Plates, type PlateType } from './toolStore';
import { findTool, replaceCuttingEdge } from '../cnc/toolTable';
import { ACTION_MINUTES } from '../data/setupCosts';
import { findProduct } from '../data/toolShop';

/**
 * Das laufende Spiel: Uhr, Kasse und Maschine. Reines TypeScript ohne Grafik.
 * Werkstatt und Steuerung lesen diesen Zustand und rufen Befehle auf.
 */
export class Game {
  readonly clock: GameClock;
  readonly economy: Economy;
  readonly session: MachineSession;
  readonly materials: MaterialStore;
  /** Ersatzplatten je Sorte */
  readonly plates: Plates;
  /** Lieferungen, die noch nicht gemeldet wurden */
  arrivals: Delivery[] = [];
  speed: GameSpeed = 1;
  player: { x: number; y: number } | null;
  /** Spieler steht an der Maschine: Die Zeit vergeht durch Handlungen statt von selbst. */
  private operating = false;

  constructor(machine: MachineData, tables: { toolTable: ToolTable; workOffsets: WorkOffsets }, save: SaveData | null = null, seed = Math.floor(Math.random() * 1e9)) {
    this.clock = new GameClock(save?.day, save?.minute);
    this.economy = new Economy(save?.balance ?? START_MONEY, save?.entries.map((e) => ({ ...e })));
    this.player = save?.player ? { ...save.player } : null;
    this.session = new MachineSession(machine, tables.toolTable, tables.workOffsets);
    this.materials = save?.materials ? new MaterialStore(save.materials) : createStartStock(seed);
    this.plates = save?.plates ? { ...save.plates } : startPlates(tables.toolTable);
    this.session.onTime = (minutes) => {
      if (this.operating) this.bookTime(minutes);
    };
    this.session.onCost = (label, euros) => this.economy.book(this.clock.day, label, -euros);
  }

  get atMachine(): boolean {
    return this.operating;
  }

  enterMachine(): void {
    this.operating = true;
  }

  /**
   * Zurück in die Werkstatt. Nur ein eingefahrenes Programm läuft dann bis zum Ende weiter;
   * beim Einfahren hält die Maschine an und wartet.
   */
  leaveMachine(): void {
    if (!this.operating) return;
    this.session.walkAway();
    this.operating = false;
  }

  private bookTime(minutes: number): void {
    const days = this.clock.book(minutes);
    if (days > 0) this.newDay();
    if (days > 0) this.session.say(`Feierabend! Weiter geht es an Tag ${this.clock.day}.`);
  }

  /** In der Werkstatt: Uhr weiterlaufen lassen; ein laufendes Programm geht mit. */
  tick(realSeconds: number): void {
    if (this.operating || this.speed === 0 || this.clock.shiftOver) return;
    const minutes = this.clock.run(realSeconds * MINUTES_PER_SECOND * this.speed);
    this.session.runUnattended(minutes * 60);
  }

  /** Feierabend: Ein laufendes eingefahrenes Programm läuft noch zu Ende. */
  finishShift(): void {
    this.clock.run(SHIFT_MINUTES);
    this.session.runUnattended(SHIFT_MINUTES * 60);
  }

  startNextDay(): void {
    this.finishShift();
    this.clock.nextDay();
    this.newDay();
  }

  /** Morgens um 6: Lieferungen einlagern */
  private newDay(): void {
    this.arrivals.push(...this.materials.receive(this.clock.day));
  }

  // ------------------------------------------------------------ Einkauf und Lager

  buyMaterial(q: MaterialQuery): StoreResult {
    const offer = this.materials.offer(q);
    if (offer.problem) return { ok: false, message: offer.problem };
    if (!this.economy.canAfford(offer.total)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    this.economy.book(this.clock.day, 'Material', -offer.total);
    this.materials.order(q, this.clock.day);
    return { ok: true, message: q.mode === 'sofort' ? 'Geliefert, liegt im Materiallager.' : 'Bestellt. Die Lieferung kommt morgens um 6 Uhr.' };
  }

  buyTool(productId: string): StoreResult {
    const product = findProduct(productId);
    if (!product) return { ok: false, message: 'Diesen Artikel gibt es nicht.' };
    if (!this.economy.canAfford(product.price)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    const result = addProduct(this.session.toolTable, product);
    if (!result.ok) return result;
    this.session.setTables(result.table, this.session.workOffsets);
    this.session.onTablesChanged(this.session.toolTable, this.session.workOffsets);
    this.economy.book(this.clock.day, `Werkzeug ${result.id}`, -product.price);
    return { ok: true, message: `${result.id} liegt im Magazin. An der Maschine lädst du es unter OFS in den Revolver.` };
  }

  buyPlates(type: PlateType, count: number): StoreResult {
    if (!Number.isInteger(count) || count < 1) return { ok: false, message: 'Die Stückzahl muss eine ganze Zahl ab 1 sein.' };
    const total = type.price * count;
    if (!this.economy.canAfford(total)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    this.plates[type.key] = this.plateCount(type.key) + count;
    this.economy.book(this.clock.day, type.label, -total);
    return { ok: true, message: `${count} × ${type.label} gekauft.` };
  }

  plateCount(key: string): number {
    return this.plates[key] ?? 0;
  }

  /** Neue Platte aus dem Lager einsetzen: Verschleiß auf null, neu vermessen. */
  changePlate(toolId: string): StoreResult {
    const tool = findTool(this.session.toolTable, toolId);
    if (!tool) return { ok: false, message: `Werkzeug „${toolId}“ gibt es nicht.` };
    const type = plateType(tool);
    if (!type) return { ok: false, message: 'Dieses Werkzeug hat keine Platte. Kauf ein neues.' };
    if (this.plateCount(type.key) < 1) return { ok: false, message: `Keine ${type.label} im Lager. Kauf welche am Büro-PC.` };
    const result = replaceCuttingEdge(this.session.toolTable, toolId);
    if (!result.ok) return result;
    this.plates[type.key] = this.plateCount(type.key) - 1;
    this.session.setTables(result.table, this.session.workOffsets);
    this.session.onTablesChanged(this.session.toolTable, this.session.workOffsets);
    this.session.onTime(ACTION_MINUTES.platteWechseln);
    return { ok: true, message: `${toolId}: neue Platte eingesetzt (noch ${this.plateCount(type.key)} im Lager). Vermiss das Werkzeug neu.` };
  }

  /** Material zersägen; die Zeit läuft auf der Uhr. */
  sawBlanks(itemId: number, length: number, count: number): StoreResult {
    const result = this.materials.saw(itemId, length, count);
    if (!result.ok) return result;
    const before = this.clock.total;
    this.bookTime(result.minutes ?? 0);
    // Ein laufendes Programm arbeitet währenddessen weiter
    if (!this.operating) this.session.runUnattended((this.clock.total - before) * 60);
    return { ok: true, message: result.message };
  }
}
