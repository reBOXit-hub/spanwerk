import { halfInClamp, MachineSession, type SavedZeros } from '../cnc/machineSession';
import { blankHints, type BlankFacts } from '../cnc/blankCheck';
import type { Issue } from '../cnc/program';
import { createDefaultToolTable, createDefaultWorkOffsets, type ToolTable, type WorkOffsets } from '../cnc/toolTable';
import { findMachine, MARKET_MACHINES, type MachineData } from '../data/machines';
import type { SavedMachine } from '../cnc/machineState';
import type { Upkeep } from '../cnc/upkeep';
import { findLoader, PARTS_CATCHER } from '../data/automation';
import { findProperty, PROPERTIES, type PropertyData } from '../data/properties';
import { BANK, EXPANSION_MAIL, loanProduct, type LoanKind } from '../data/bank';
import { createLoan, drawMore, headroom, payDay, repay, type Loan } from './finance';
import { ScrapYard } from './scrap';
import { EMPTY_PAN_MINUTES, PICKUP, SCRAP_DEALER } from '../data/scrap';
import { findSpot, garageLayout, machineItem, movedLayout, placementProblem, type LayoutItem } from './layout';
import { MINUTES_PER_SECOND, RUN_SPEED, SHIFT_MINUTES, START_MONEY } from '../data/shift';
import { createStartStock, MaterialStore, type Delivery, type MaterialQuery, type StoreResult } from './materialStore';
import { finishOf, LEGACY_FINISH, type BarFinish } from '../data/barFinishes';
import { StockProfile } from '../cnc/stock';
import { OrderBook, type Order } from './orders';
import { DrawingArchive } from './drawings';
import { settle } from './shipping';
import { describeIssues, type PartInspection } from '../cnc/inspection';
import { coolantPrice, servicePrice } from '../cnc/upkeep';
import { BREAKDOWN_REPAIR, COOLANT_FILL, SERVICE } from '../data/upkeep';
import { GameClock, type GameSpeed } from './clock';
import { Economy, formatMoney } from './economy';
import { DEFAULT_COMPANY, type SaveData } from './save';
import type { Program } from '../cnc/program';
import { addSamples, createDefaultTestbenchState, emptyProgram, createTutorialLibrary, createTutorialPrograms, type ManagedProgram, type TestbenchState } from './programStore';
import { createTutorialData, type HelpLevel, type TutorialData } from './tutorialState';
import { findDifficulty, type DifficultyData, type DifficultyId } from '../data/difficulty';
import { FIRST_LESSON, LESSON_IDS } from '../data/lessonIds';
import { addProduct, plateType, startPlates, type Plates, type PlateType } from './toolStore';
import { findTool, replaceCuttingEdge, rotateCorner } from '../cnc/toolTable';
import { insertCorners } from '../data/tools';
import { ACTION_MINUTES } from '../data/setupCosts';
import { findProduct } from '../data/toolShop';
import { chapterProgress, congratulate, CHAPTER_ONE_MAIL } from './chapters';
import { isReadings } from '../cnc/machineState';
import { findPart } from '../data/parts';
import { DELIVERIES } from '../data/prices';
import { MAX_PURCHASES, type Purchase } from './purchases';
import { describeStock } from './materialStore';
import { MIN_PIECE, supplyCount, type MachineSupply } from '../cnc/supply';
import { partMaxDiameter } from './orders';

/** Ab diesem Betrag (€) sichert das Spiel vor dem Kauf */
const BIG_PURCHASE = 250;

/** Wie viele Teile eines Auftrags in welchem Zustand sind; zusammen mindestens `quantity` */
export interface OrderProgress {
  quantity: number;
  /** komplett fertig verwendet */
  done: number;
  /** nach der 1. Spannung weggelegt */
  half: number;
  /** liegt am Messplatz, noch nicht entschieden */
  bench: number;
  /** in Arbeit: im Futter oder in den Spänen */
  machine: number;
  open: number;
  scrap: number;
}

/** Wahl beim neuen Spiel */
export interface NewGameSetup {
  company: string;
  difficulty: DifficultyId;
  help: HelpLevel;
}

/** Eine Drehmaschine in der Werkstatt mit allem, was an ihr hängt */
export interface MachineSlot {
  /** Kennung in der Werkstatt (Aufträge merken sie sich); die erste Maschine heißt wie ihr Modell */
  id: string;
  data: MachineData;
  /** Name in Listen, bei zwei gleichen Modellen mit Nummer */
  label: string;
  session: MachineSession;
  /** Material an dieser Maschine */
  stock: MachineSupply[];
  /** Auftrag, an dem sie gerade arbeitet */
  attached: Order | null;
  loaderId: string | null;
  catcher: boolean;
}

/** Was im Spielstand je Maschine steht */
export interface SavedSlot {
  id: string;
  machineId: string;
  toolTable: ToolTable | null;
  workOffsets: WorkOffsets | null;
  machine: SavedMachine | null;
  attachedId: number | null;
  machineStock?: MachineSupply[];
  supplyIndex?: number | null;
  zeros: SavedZeros | null;
  upkeep: Upkeep | null;
  loaderId: string | null;
  catcher: boolean;
}

/** Wie weit der Aufbruch nach Kapitel 1 ist */
export interface ExpansionState {
  /** Bank-Angebot und Großauftrag sind gekommen */
  offered: boolean;
}

/**
 * Das laufende Spiel: Uhr, Kasse und Maschine. Reines TypeScript ohne Grafik.
 * Werkstatt und Steuerung lesen diesen Zustand und rufen Befehle auf.
 */
export class Game {
  readonly clock: GameClock;
  readonly economy: Economy;
  /** alle Drehmaschinen; die aktive ist die, an der man zuletzt stand */
  readonly machines: MachineSlot[] = [];
  private activeIndex = 0;
  /** Gebäude der Werkstatt */
  property: PropertyData;
  /** Was wo steht */
  layout: LayoutItem[] = [];
  /** gekauft, aber noch nicht aufgestellt */
  unplaced: LayoutItem[] = [];
  /** laufende Kredite */
  loans: Loan[] = [];
  private nextLoan = 1;
  readonly scrap: ScrapYard;
  expansion: ExpansionState = { offered: false };
  readonly materials: MaterialStore;
  /** Ersatzplatten je Sorte */
  readonly plates: Plates;
  readonly orders: OrderBook;
  readonly drawings: DrawingArchive;
  readonly seed: number;
  readonly company: string;
  readonly difficulty: DifficultyData;
  /** Programme der Steuerung und das aktive Programm */
  library: TestbenchState;
  tutorial: TutorialData;
  /** steigt, wenn die Bibliothek nicht von der Steuerung selbst geändert wurde (neu einlesen) */
  libraryVersion = 0;
  /** echte Spielzeit in Sekunden */
  playSeconds: number;
  /** Was der Spieler schon getan hat und wie oft (für das Tutorial, nicht im Spielstand) */
  readonly actions = new Map<string, number>();
  /** Vor großen Käufen (zum Sichern) */
  beforeBigPurchase: () => void = () => {};
  /** Auftrag, der gerade fertig wurde (für die Meldung) */
  justCompleted: Order | null = null;
  /** Einkaufsaufträge bei den Händlern, neueste zuletzt */
  purchases: Purchase[] = [];
  private lastDay: number;
  /** Lieferungen, die noch nicht gemeldet wurden */
  arrivals: Delivery[] = [];
  speed: GameSpeed = 1;
  player: { x: number; y: number } | null;
  /** Spieler steht an der Maschine: Die Zeit vergeht durch Handlungen statt von selbst. */
  private operating = false;

  constructor(machine: MachineData, tables: { toolTable: ToolTable; workOffsets: WorkOffsets }, save: SaveData | null = null, seed = Math.floor(Math.random() * 1e9), setup: NewGameSetup | null = null) {
    this.company = save?.company ?? setup?.company ?? DEFAULT_COMPANY;
    this.difficulty = findDifficulty(save?.difficulty ?? setup?.difficulty ?? 'lernmodus');
    this.playSeconds = save?.playSeconds ?? 0;
    const help = setup?.help ?? 'aus';
    this.tutorial = save?.tutorial ?? createTutorialData(help, FIRST_LESSON);
    this.library = save?.library ?? (help === 'aus' ? createDefaultTestbenchState() : createTutorialLibrary());
    this.clock = new GameClock(save?.day, save?.minute);
    this.economy = new Economy(save?.balance ?? START_MONEY, save?.entries.map((e) => ({ ...e })));
    this.player = save?.player ? { ...save.player } : null;
    this.seed = save?.seed ?? seed;
    this.lastDay = this.clock.day;
    this.orders = new OrderBook(this.seed, save?.orders);
    this.orders.machineName = (id) => this.slotById(id)?.label ?? null;
    this.drawings = new DrawingArchive(save?.drawings);
    this.scrap = new ScrapYard(save?.scrap);
    this.loans = (save?.loans ?? []).map((l) => ({ ...l }));
    this.nextLoan = Math.max(0, ...this.loans.map((l) => l.id)) + 1;
    this.expansion = { offered: save?.expansion?.offered ?? false };
    this.property = findProperty(save?.property);
    const firstSaved: SavedSlot = {
      id: save?.firstMachine?.id ?? machine.id, machineId: machine.id, toolTable: save?.toolTable ?? tables.toolTable, workOffsets: save?.workOffsets ?? tables.workOffsets,
      machine: save?.machine ?? null, attachedId: save?.attachedId ?? null, machineStock: save?.machineStock ?? [], ...(save && 'supplyIndex' in save ? { supplyIndex: save.supplyIndex ?? null } : {}),
      zeros: save?.zeros ?? null, upkeep: save?.upkeep ?? null, loaderId: save?.firstMachine?.loaderId ?? null, catcher: save?.firstMachine?.catcher ?? false,
    };
    const savedSlots: SavedSlot[] = [firstSaved];
    this.addSlot(firstSaved, machine);
    for (const extra of save?.moreMachines ?? []) {
      const data = findMachine(extra.machineId);
      if (data && !this.slotById(extra.id)) {
        this.addSlot(extra, data);
        savedSlots.push(extra);
      }
    }
    this.layout = save?.layout && save.layout.length > 0 ? save.layout.map((i) => ({ ...i })) : garageLayout(this.machines[0]!.id);
    this.unplaced = (save?.unplaced ?? []).map((i) => ({ ...i }));
    this.activeIndex = Math.min(Math.max(0, save?.activeMachine ?? 0), this.machines.length - 1);
    for (const order of this.orders.atMachine) this.drawings.register(order);
    this.purchases = (save?.purchases ?? []).map((p) => ({ ...p }));
    // Ältere Spielstände hatten das Material je Auftrag: Es liegt jetzt an der ersten Maschine.
    for (const order of this.orders.orders) {
      const supply = order.supply;
      if (supply) this.on(this.machines[0]!, () => this.mergeStock(supply));
      order.supply = null;
      // ältere Stände: Aufträge ohne bekannte Maschine gehören zur ersten
      if (order.status === 'maschine' && !this.slotById(order.machineId)) order.machineId = this.machines[0]!.id;
    }
    this.materials = save?.materials ? new MaterialStore(save.materials) : createStartStock(this.seed);
    this.plates = save?.plates ? { ...save.plates } : startPlates(tables.toolTable);
    if (!save?.orders) {
      this.orders.welcome(this.clock.day);
      // im Tutorial kommen die ersten Anfragen erst mit der Lektion „Ganzer Auftrag“
      if (!this.teaching) this.orders.startFirstDay(this.clock.day);
    }
    this.machines.forEach((slot, i) => {
      const saved = savedSlots[i]!;
      this.on(slot, () => {
        if (saved.machine) this.restoreMachine(saved);
        // ältere Spielstände: Material, das kein gebuchter Auftrag mehr braucht, lag vergessen an der Maschine
        this.releaseUnused();
      });
    });
    this.ensurePlaced();
    this.orders.automation = this.hasSeries;
  }

  // ------------------------------------------------------------ Maschinen

  /** Die Maschine, an der man zuletzt stand (für sie gelten Steuerung, OFS und Werkzeugwagen) */
  get active(): MachineSlot {
    return this.machines[this.activeIndex]!;
  }

  get session(): MachineSession {
    return this.active.session;
  }

  /**
   * Material, das an der aktiven Maschine liegt, ein Posten je Werkstoff und Ø. Jeder auf die Maschine
   * gebuchte Auftrag mit passendem Werkstoff nimmt davon.
   */
  get machineStock(): MachineSupply[] {
    return this.active.stock;
  }

  set machineStock(list: MachineSupply[]) {
    this.active.stock = list;
  }

  /** Auftrag, an dem die aktive Maschine gerade arbeitet */
  private get attached(): Order | null {
    return this.active.attached;
  }

  private set attached(order: Order | null) {
    this.active.attached = order;
  }

  slotById(id: string | null | undefined): MachineSlot | undefined {
    return this.machines.find((m) => m.id === id);
  }

  /** Maschine, auf die ein Auftrag gebucht ist */
  slotOf(order: Order): MachineSlot | undefined {
    return this.slotById(order.machineId);
  }

  /** An diese Maschine gehen (Steuerung, OFS und Material gelten dann für sie); true = gewechselt */
  selectMachine(id: string): boolean {
    const index = this.machines.findIndex((m) => m.id === id);
    if (index < 0) return false;
    const changed = index !== this.activeIndex;
    this.activeIndex = index;
    return changed;
  }

  /** Etwas für eine bestimmte Maschine erledigen (kurz umschalten) */
  on<T>(slot: MachineSlot, task: () => T): T {
    const before = this.activeIndex;
    this.activeIndex = Math.max(0, this.machines.indexOf(slot));
    try {
      return task();
    } finally {
      this.activeIndex = before;
    }
  }

  /** Aufträge, die auf die aktive Maschine gebucht sind */
  get bookedHere(): Order[] {
    const id = this.active.id;
    return this.orders.atMachine.filter((o) => o.machineId === id);
  }

  /** Gibt es eine Maschine mit Stangenlader und Teilefänger? Dann fragen Kunden Serien an. */
  get hasSeries(): boolean {
    return this.machines.some((m) => m.loaderId !== null && m.catcher);
  }

  private addSlot(saved: SavedSlot, data: MachineData): MachineSlot {
    const session = new MachineSession(data, saved.toolTable ?? createDefaultToolTable(data.turretSlots), saved.workOffsets ?? createDefaultWorkOffsets());
    session.damageRules = { cost: this.difficulty.cost, downtime: this.difficulty.downtime };
    session.timeTravels = this.difficulty.timeTravels;
    const loaderId = findLoader(saved.loaderId) ? saved.loaderId : null;
    const slot: MachineSlot = { id: saved.id, data, label: data.shortName, session, stock: (saved.machineStock ?? []).map((m) => structuredClone(m)), attached: null, loaderId, catcher: saved.catcher };
    session.loader = findLoader(loaderId) ?? null;
    session.catcher = slot.catcher;
    if (saved.upkeep) session.upkeep = { ...saved.upkeep };
    if (saved.zeros) session.loadZeros(saved.zeros);
    this.machines.push(slot);
    this.wire(slot);
    // zwei gleiche Modelle: mit Nummer
    for (const m of this.machines) {
      const same = this.machines.filter((o) => o.data.id === m.data.id);
      m.label = same.length > 1 ? `${m.data.shortName} (${same.indexOf(m) + 1})` : m.data.shortName;
    }
    return slot;
  }

  /** Meldungen einer Maschine an das Spiel anschließen */
  private wire(slot: MachineSlot): void {
    const s = slot.session;
    s.onAction = (name) => this.track(name);
    s.partLookup = (id) => findPart(id) ?? null;
    // Die Zeit an der Maschine treibt die Uhr nur, solange man an genau dieser Maschine steht
    s.onTime = (minutes) => {
      if (this.operating && slot === this.active) this.bookTime(minutes);
    };
    s.onCost = (label, euros) => this.economy.book(this.clock.day, label, -euros);
    s.onPart = (inspection, finished) => this.on(slot, () => this.partDone(inspection, finished));
    s.onScrap = (partId) =>
      this.on(slot, () => {
        const order = this.orderForPart(partId);
        if (order) order.scrap++;
      });
    s.onChips = (materialId, kg) => this.scrap.addChips(materialId, kg);
    s.onScrapMetal = (materialId, kg) => this.scrap.addScrap(materialId, kg);
    s.onSampleScrap = (partId) => this.on(slot, () => this.sampleScrapped(partId));
  }

  /** Stand einer Maschine für den Spielstand */
  saveSlot(slot: MachineSlot): SavedSlot {
    return this.on(slot, () => ({
      id: slot.id,
      machineId: slot.data.id,
      toolTable: structuredClone(slot.session.toolTable),
      workOffsets: structuredClone(slot.session.workOffsets),
      machine: slot.session.saveState(),
      attachedId: slot.attached?.id ?? null,
      machineStock: structuredClone(slot.stock),
      supplyIndex: this.supplyIndex,
      zeros: slot.session.saveZeros(),
      upkeep: { ...slot.session.upkeep },
      loaderId: slot.loaderId,
      catcher: slot.catcher,
    }));
  }

  /** Jede Maschine steht im Layout oder wartet aufs Aufstellen */
  private ensurePlaced(): void {
    for (const slot of this.machines) {
      const id = this.objectIdOf(slot);
      if (this.layout.some((i) => i.id === id) || this.unplaced.some((i) => i.id === id)) continue;
      this.placeNew(this.machineLayoutItem(slot));
    }
  }

  /** Kennung der Maschine in der Werkstatt */
  objectIdOf(slot: MachineSlot): string {
    return slot === this.machines[0] ? 'drehmaschine' : `drehmaschine-${slot.id}`;
  }

  /** Maschine samt Stangenlader als Ding im Layout */
  machineLayoutItem(slot: MachineSlot): LayoutItem {
    return machineItem(this.objectIdOf(slot), slot.id, slot.data.tiles, findLoader(slot.loaderId)?.width ?? 0, 0, 0);
  }

  /** Neues Ding aufstellen: an die erste freie Stelle, sonst in die Liste zum Aufstellen */
  private placeNew(item: LayoutItem): boolean {
    const spot = findSpot(this.property, this.layout, item);
    if (spot) {
      this.layout.push({ ...item, ...spot });
      return true;
    }
    this.unplaced.push(item);
    return false;
  }

  /** Warum ein Ding im Baumodus nicht an diese Stelle kann (null = geht) */
  placementProblem(id: string, x: number, y: number): string | null {
    const item = this.layout.find((i) => i.id === id) ?? this.unplaced.find((i) => i.id === id);
    if (!item) return 'Das gibt es nicht.';
    return placementProblem(this.property, this.layout, item, x, y);
  }

  /** Im Baumodus verschieben oder aufstellen */
  moveItem(id: string, x: number, y: number): StoreResult {
    const problem = this.placementProblem(id, x, y);
    if (problem) return { ok: false, message: problem };
    const waiting = this.unplaced.find((i) => i.id === id);
    if (waiting) {
      this.unplaced = this.unplaced.filter((i) => i !== waiting);
      this.layout.push({ ...waiting, x, y });
    } else {
      const item = this.layout.find((i) => i.id === id)!;
      item.x = x;
      item.y = y;
    }
    this.track('gebaut');
    return { ok: true, message: 'Steht.' };
  }

  // ------------------------------------------------------------ Strom und Platz

  /** belegte Anschlussleistung in kW */
  get usedKw(): number {
    return this.machines.reduce((sum, m) => sum + m.data.connectedKw + (findLoader(m.loaderId)?.connectedKw ?? 0), 0);
  }

  // ------------------------------------------------------------ Maschinenbörse

  /** Warum diese Maschine nicht gekauft werden kann (null = geht) */
  machineProblem(data: MachineData): string | null {
    if (!MARKET_MACHINES.includes(data)) return 'Diese Maschine ist nicht im Angebot.';
    if (this.property.id === 'garage') return 'In der Garage reichen weder Platz noch Strom für eine zweite Maschine. Erst braucht es eine größere Halle.';
    if (this.usedKw + data.connectedKw > this.property.connectedKw + 1e-9) return `Der Stromanschluss reicht nicht: ${this.property.connectedKw} kW, belegt ${this.usedKw} kW, die Maschine braucht ${data.connectedKw} kW.`;
    if (!findSpot(this.property, this.layout, machineItem('neu', 'neu', data.tiles, 0, 0, 0))) return 'In der Halle ist kein Platz mehr frei. Rück im Baumodus etwas zusammen.';
    if (!this.economy.canAfford(data.price)) return 'Dafür reicht das Geld nicht. Die Hausbank hilft mit einem Kredit.';
    return null;
  }

  buyMachine(machineId: string): StoreResult {
    const data = MARKET_MACHINES.find((m) => m.id === machineId);
    if (!data) return { ok: false, message: 'Diese Maschine gibt es nicht.' };
    const problem = this.machineProblem(data);
    if (problem) return { ok: false, message: problem };
    this.noteBigPurchase(data.price);
    this.economy.book(this.clock.day, `Maschine ${data.shortName}`, -data.price);
    let n = this.machines.length + 1;
    while (this.slotById(`M${n}`)) n++;
    const slot = this.addSlot({ id: `M${n}`, machineId: data.id, toolTable: null, workOffsets: null, machine: null, attachedId: null, machineStock: [], zeros: null, upkeep: null, loaderId: null, catcher: false }, data);
    slot.session.upkeep = { ...slot.session.upkeep, condition: data.condition };
    const placed = this.placeNew(this.machineLayoutItem(slot));
    this.recordPurchase('Maschinenbörse Nord', data.name, 1, data.price, this.clock.day);
    this.track('maschine-gekauft');
    return { ok: true, message: `${data.shortName} ist geliefert${placed ? ' und steht in der Halle' : '. Stell sie im Baumodus auf'}. Dabei ist die Grundausstattung an Werkzeugen, noch nicht vermessen.` };
  }

  /** Warum dieser Stangenlader nicht an diese Maschine kann (null = geht) */
  loaderProblem(loaderId: string, machineId: string): string | null {
    const loader = findLoader(loaderId);
    const slot = this.slotById(machineId);
    if (!loader || !slot) return 'Das gibt es nicht.';
    if (!slot.data.barFeederReady) return `Die ${slot.label} hat keine Schnittstelle für einen Stangenlader.`;
    if (slot.loaderId) return `An der ${slot.label} hängt schon ein Stangenlader.`;
    if (slot.data.spindleBore < loader.minDiameter) return 'Der Lader passt nicht zum Spindeldurchlass.';
    if (this.usedKw + loader.connectedKw > this.property.connectedKw + 1e-9) return 'Der Stromanschluss reicht nicht mehr.';
    if (!this.economy.canAfford(loader.price)) return 'Dafür reicht das Geld nicht.';
    return null;
  }

  buyLoader(loaderId: string, machineId: string): StoreResult {
    const problem = this.loaderProblem(loaderId, machineId);
    if (problem) return { ok: false, message: problem };
    const loader = findLoader(loaderId)!;
    const slot = this.slotById(machineId)!;
    this.noteBigPurchase(loader.price);
    this.economy.book(this.clock.day, `Stangenlader ${loader.name}`, -loader.price);
    slot.loaderId = loader.id;
    slot.session.loader = loader;
    slot.session.fillMagazine();
    // Der Lader steht links neben der Maschine: Sie wird so viel breiter
    const id = this.objectIdOf(slot);
    const item = this.layout.find((i) => i.id === id) ?? this.unplaced.find((i) => i.id === id);
    let placed = true;
    if (item) {
      const bigger: LayoutItem = { ...item, width: item.width + loader.width };
      const others = this.layout.filter((i) => i.id !== id);
      this.unplaced = this.unplaced.filter((i) => i.id !== id);
      const free = (x: number, y: number) => !placementProblem(this.property, others, bigger, x, y);
      const spot = free(item.x - loader.width, item.y) ? { x: item.x - loader.width, y: item.y } : free(item.x, item.y) ? { x: item.x, y: item.y } : findSpot(this.property, others, bigger);
      this.layout = others;
      if (spot) this.layout.push({ ...bigger, ...spot });
      else {
        this.unplaced.push(bigger);
        placed = false;
      }
    }
    this.recordPurchase('Maschinenbörse Nord', loader.name, 1, loader.price, this.clock.day);
    this.track('lader-gekauft');
    this.orders.automation = this.hasSeries;
    return { ok: true, message: `${loader.name} hängt an der ${slot.label}, das Magazin ist voll.${placed ? '' : ' Für Maschine und Lader fehlt Platz: Stell sie im Baumodus neu auf.'}` };
  }

  /** Warum der Teilefänger nicht in diese Maschine kann (null = geht) */
  catcherProblem(machineId: string): string | null {
    const slot = this.slotById(machineId);
    if (!slot) return 'Das gibt es nicht.';
    if (slot.catcher) return `Die ${slot.label} hat schon einen Teilefänger.`;
    if (slot.data.chuck === 'hand') return `In die ${slot.label} passt kein Teilefänger.`;
    if (!this.economy.canAfford(PARTS_CATCHER.price)) return 'Dafür reicht das Geld nicht.';
    return null;
  }

  buyCatcher(machineId: string): StoreResult {
    const problem = this.catcherProblem(machineId);
    if (problem) return { ok: false, message: problem };
    const slot = this.slotById(machineId)!;
    this.economy.book(this.clock.day, PARTS_CATCHER.name, -PARTS_CATCHER.price);
    slot.catcher = true;
    slot.session.catcher = true;
    this.recordPurchase('Maschinenbörse Nord', PARTS_CATCHER.name, 1, PARTS_CATCHER.price, this.clock.day);
    this.track('faenger-gekauft');
    this.orders.automation = this.hasSeries;
    return { ok: true, message: `Der Teilefänger ist in der ${slot.label} eingebaut.` };
  }

  /** Magazin des Stangenladers auffüllen (an der Maschine in der Werkstatt) */
  fillMagazine(machineId: string): StoreResult {
    const slot = this.slotById(machineId);
    if (!slot?.session.loader) return { ok: false, message: 'Diese Maschine hat keinen Stangenlader.' };
    slot.session.fillMagazine();
    this.bookTime(5);
    this.track('magazin');
    return { ok: true, message: `Magazin voll: ${slot.session.magazine} Stangen.` };
  }

  // ------------------------------------------------------------ Immobilien

  /** Was das Expansionsdarlehen noch hergibt */
  get creditLeft(): number {
    const loan = this.expansionLoan;
    return loan ? headroom(loan) : this.expansion.offered ? loanProduct('expansion').max : 0;
  }

  /** Warum diese Halle nicht gekauft werden kann (null = geht) */
  propertyProblem(id: string): string | null {
    const p = PROPERTIES.find((x) => x.id === id);
    if (!p || p.price <= 0) return 'Dieses Objekt ist nicht im Angebot.';
    if (p.id === this.property.id) return 'Das gehört dir schon.';
    if (this.property.id !== 'garage') return 'Eine zweite Halle ist erst später drin.';
    if (this.machines.some((m) => m.session.running)) return 'Umgezogen wird nur, wenn keine Maschine läuft.';
    if (!this.economy.canAfford(p.price) && Math.max(0, this.economy.balance) + this.creditLeft < p.price) return 'Dafür reicht das Geld nicht, auch nicht mit dem Expansionsdarlehen.';
    return null;
  }

  /**
   * Halle kaufen und umziehen. Fehlt Geld und liegt das Angebot der Bank vor, zahlt das
   * Expansionsdarlehen den Rest (die Bank finanziert nur Objekte ihrer Tochter).
   */
  buyProperty(id: string): StoreResult {
    const problem = this.propertyProblem(id);
    if (problem) return { ok: false, message: problem };
    const p = PROPERTIES.find((x) => x.id === id)!;
    this.noteBigPurchase(p.price);
    // Mit dem Angebot der Bank wird der ganze Kaufpreis finanziert: Das eigene Geld bleibt für Material
    const financed = this.financing(p.price);
    if (financed > 0) {
      const result = this.takeLoan('expansion', financed, true);
      if (!result.ok) return result;
    }
    this.economy.book(this.clock.day, `Kaufpreis ${p.name}`, -p.price);
    this.moveTo(p);
    this.recordPurchase(BANK.estate, p.name, 1, p.price, this.clock.day);
    this.track('immobilie-gekauft');
    return { ok: true, message: `${p.name} gehört jetzt dir${financed > 0 ? `, ${formatEuro(financed)} kamen aus dem Expansionsdarlehen` : ''}. Umgezogen ist schon: Im Baumodus stellst du alles um.` };
  }

  /** So viel vom Kaufpreis zahlt das Expansionsdarlehen */
  financing(price: number): number {
    if (this.creditLeft >= price) return price;
    return this.economy.canAfford(price) ? 0 : Math.ceil(price - Math.max(0, this.economy.balance));
  }

  /** Umzug: alles kommt mit und steht erst einmal an den Rändern wie in der Garage */
  private moveTo(p: PropertyData): void {
    const machines = this.machines.map((m) => this.machineLayoutItem(m));
    this.property = p;
    const { items, left } = movedLayout(p, machines);
    this.layout = items;
    this.unplaced = [...left];
    this.player = null;
  }

  // ------------------------------------------------------------ Bank

  /** Das Expansionsdarlehen, falls es eins gibt */
  get expansionLoan(): Loan | undefined {
    return this.loans.find((l) => l.kind === 'expansion' && l.rest > 0);
  }

  /** Warum dieser Kredit nicht geht (null = geht) */
  loanProblem(kind: LoanKind, amount: number, withProperty = false): string | null {
    const product = loanProduct(kind);
    if (!Number.isFinite(amount) || amount <= 0) return 'Gib einen Betrag ein.';
    if (kind === 'expansion') {
      if (!this.expansion.offered) return 'Dieses Angebot gibt es noch nicht.';
      const loan = this.expansionLoan;
      if (!loan && !withProperty && this.property.id === 'garage') return 'Das Expansionsdarlehen gibt es nur zusammen mit dem Kauf einer Halle bei Lindental Gewerbeimmobilien. Kauf dort, dann zahlt die Bank.';
      const free = this.creditLeft;
      if (amount > free + 1e-9) return `Im Rahmen sind noch ${formatEuro(free)} frei.`;
      return null;
    }
    if (kind === 'investition' && this.orders.reputation < 2 - 1e-9) return 'Den Investitionskredit gibt es ab der Marktstellung „Gefragter Zulieferer“.';
    if (this.loans.some((l) => l.kind === kind && l.rest > 0)) return `Ein ${product.name} läuft schon.`;
    if (amount < product.min || amount > product.max) return `Möglich sind ${formatEuro(product.min)} bis ${formatEuro(product.max)}.`;
    return null;
  }

  /** Kredit aufnehmen: Das Geld ist sofort auf dem Konto, die Rate geht jeden Morgen ab. */
  takeLoan(kind: LoanKind, amount: number, withProperty = false): StoreResult {
    const rounded = Math.round(amount * 100) / 100;
    const problem = this.loanProblem(kind, rounded, withProperty);
    if (problem) return { ok: false, message: problem };
    const product = loanProduct(kind);
    const open = kind === 'expansion' ? this.expansionLoan : undefined;
    if (open) drawMore(open, rounded);
    else this.loans.push(createLoan(this.nextLoan++, kind, rounded, this.clock.day, kind === 'expansion' ? product.max : rounded));
    this.economy.book(this.clock.day, `Auszahlung ${product.name}`, rounded);
    this.track('kredit');
    const loan = open ?? this.loans.at(-1)!;
    return { ok: true, message: `${formatEuro(rounded)} sind auf dem Konto. Rate: ${formatEuro(loan.daily)} je Arbeitstag.` };
  }

  /** Sondertilgung aus dem Kontostand */
  repayLoan(id: number, amount: number): StoreResult {
    const loan = this.loans.find((l) => l.id === id);
    if (!loan || loan.rest <= 0) return { ok: false, message: 'Diesen Kredit gibt es nicht mehr.' };
    if (!(amount > 0)) return { ok: false, message: 'Gib einen Betrag ein.' };
    if (!this.economy.canAfford(amount)) return { ok: false, message: 'So viel ist nicht auf dem Konto.' };
    const paid = repay(loan, amount);
    this.economy.book(this.clock.day, `Sondertilgung ${loanProduct(loan.kind).name}`, -paid);
    if (loan.rest <= 0) this.loans = this.loans.filter((l) => l !== loan);
    this.track('sondertilgung');
    return { ok: true, message: loan.rest > 0 ? `${formatEuro(paid)} getilgt. Neue Rate: ${formatEuro(loan.daily)} je Arbeitstag.` : 'Der Kredit ist ganz zurückgezahlt.' };
  }

  /** Was jeden Morgen abgeht: Nebenkosten und Kreditraten */
  get dailyCosts(): number {
    return Math.round((this.property.dailyCost + this.loans.reduce((sum, l) => sum + (l.rest > 0 ? l.daily : 0), 0)) * 100) / 100;
  }

  /** Morgens: Nebenkosten der Halle und Kreditraten abbuchen */
  private payBills(day: number): void {
    if (this.property.dailyCost > 0) this.economy.book(day, `Nebenkosten ${this.property.name}`, -this.property.dailyCost);
    for (const loan of this.loans) {
      const { total } = payDay(loan);
      this.economy.book(day, `Kreditrate ${loanProduct(loan.kind).name}`, -total);
      if (loan.rest <= 0) this.orders.addMail(day, BANK.name, `${loanProduct(loan.kind).name} getilgt`, `Ihr ${loanProduct(loan.kind).name} ist vollständig zurückgezahlt. Vielen Dank für Ihr Vertrauen!\n\n${BANK.contact}`, null);
    }
    this.loans = this.loans.filter((l) => l.rest > 0);
  }

  /** Nach Kapitel 1: Angebot der Bank und ein Großauftrag als Anlass zum Wachsen */
  private offerExpansion(day: number): void {
    if (this.expansion.offered || chapterProgress(this.tutorial, this.orders).chapter.nr < 2) return;
    if (!this.orders.mails.some((m) => m.subject === CHAPTER_ONE_MAIL)) return;
    this.expansion.offered = true;
    this.orders.addMail(
      day,
      BANK.name,
      EXPANSION_MAIL,
      `Sehr geehrte Damen und Herren,\n\nIhre Werkstatt hat sich herumgesprochen. Für den nächsten Schritt bieten wir Ihnen ein Expansionsdarlehen bis 250.000 € zu 1,9 % Zins und 10 Jahren Laufzeit an. Die einzige Bedingung: Sie kaufen dazu eine Gewerbeimmobilie bei unserer Tochter ${BANK.estate}.\n\nDrei passende Hallen finden Sie auf deren Seite, das Darlehen auf unserer. Mit dem Rest im Rahmen finanzieren Sie Maschinen und Automation.\n\nMit freundlichen Grüßen\n${BANK.contact}\n${BANK.name}`,
      null,
    );
    this.orders.seriesInquiry(day);
  }

  // ------------------------------------------------------------ Späne und Schrott

  /** Spänewannen der Maschinen ohne Förderer in den Container leeren */
  emptyChipPans(): StoreResult {
    const full = this.machines.filter((m) => m.session.chipKg > 0.0005);
    if (full.length === 0) return { ok: false, message: 'Die Spänewannen sind leer.' };
    let kg = 0;
    for (const m of full) {
      for (const [materialId, amount] of Object.entries(m.session.emptyChipPan())) {
        this.scrap.addChips(materialId, amount);
        kg += amount;
      }
    }
    this.bookTime(EMPTY_PAN_MINUTES * full.length);
    this.track('spaene-geleert');
    return { ok: true, message: `${formatKg(kg)} Späne in den Container geschüttet.` };
  }

  /** Container und Schrottkiste an den Schrotthändler verkaufen */
  sellScrap(): StoreResult {
    const value = this.scrap.value;
    if (value <= PICKUP.fee) return { ok: false, message: `Das lohnt sich noch nicht: Der Inhalt bringt ${formatEuro(value)}, die Abholung kostet ${formatEuro(PICKUP.fee)}.` };
    const kg = this.scrap.chipKg + this.scrap.scrapKg;
    this.scrap.sellAll();
    this.economy.book(this.clock.day, `Schrott an ${SCRAP_DEALER}`, value);
    this.economy.book(this.clock.day, 'Abholpauschale Schrott', -PICKUP.fee);
    this.bookTime(PICKUP.minutes);
    this.track('schrott-verkauft');
    return { ok: true, message: `${SCRAP_DEALER} hat ${formatKg(kg)} abgeholt: ${formatEuro(value - PICKUP.fee)} nach Abzug der Abholpauschale.` };
  }

  /** Eine Stichprobe aus dem Teilefänger war Ausschuss: Sie zählt nicht mehr */
  private sampleScrapped(partId: string): void {
    const order = this.orderForPart(partId) ?? this.orders.orders.find((o) => o.partId === partId && o.status === 'fertig');
    if (!order || order.parts.length === 0) return;
    let index = -1;
    order.parts.forEach((p, i) => {
      if (p.ok) index = i;
    });
    order.parts.splice(index >= 0 ? index : order.parts.length - 1, 1);
    order.scrap++;
    if (order.status === 'fertig') {
      order.status = 'angenommen';
      order.finishedDay = null;
    }
  }

  /** Maschine so herrichten, wie sie beim Speichern war */
  private restoreMachine(save: SavedSlot): void {
    const saved = save.machine!;
    const order = save.attachedId === null ? undefined : this.orders.find(save.attachedId);
    this.attached = order?.status === 'maschine' ? order : null;
    const file = this.library.managerPrograms.find((f) => f.id === saved.jobId);
    const job = file ? { id: file.id, program: file.program, materialId: file.materialId, part: findPart(file.partId) } : null;
    // genau der Posten, aus dem die Stange in der Spindel stammt; ältere Stände raten über den Auftrag
    const index = save.supplyIndex ?? null;
    const stored = index !== null ? (this.machineStock[index] ?? null) : null;
    const supply = stored ?? (this.attached ? this.supplyFor(this.attached) : null);
    this.session.restoreState(saved, supply, job);
    // ältere Stände: Stange in der Spindel ohne Posten, aber aus dem Werkstoff des Auftrags: wieder als Material führen
    const part = this.attached ? findPart(this.attached.partId) : undefined;
    const diameter = saved.bar?.diameter ?? (saved.clamp?.kind === 'stange' ? saved.clamp.gripDiameter : null);
    if (save.supplyIndex === undefined && !supply && part && diameter !== null && saved.barMaterial === part.material && this.session.materialInside()) {
      this.session.supply = this.stockEntry(saved.barMaterial, diameter, LEGACY_FINISH);
    }
    this.session.missingMaterial = this.attached && !this.session.supply ? this.noMaterialText(this.attached) : null;
  }

  // ------------------------------------------------------------ Tutorial

  /** Läuft das Tutorial und hat der erste Auftrag noch Zeit? Dann kommen keine Anfragen. */
  get teaching(): boolean {
    const { lesson, finished, skipped } = this.tutorial;
    const early: readonly string[] = LESSON_IDS.slice(0, LESSON_IDS.indexOf('auftrag'));
    return lesson !== null && early.includes(lesson) && ![...finished, ...skipped].includes('auftrag');
  }

  /** Lektion begonnen oder beendet: Anfragen öffnen, sobald der Betrieb losgeht */
  tutorialChanged(): void {
    if (!this.teaching && this.orders.orders.length === 0) this.orders.startFirstDay(this.clock.day);
  }

  addSamples(ids: readonly string[]): void {
    addSamples(this.library, ids);
    this.libraryVersion++;
  }

  /** Programm auf die Steuerung holen (auch ein mitgeliefertes Übungsprogramm) */
  activateProgram(id: string): void {
    const own = this.library.managerPrograms.find((f) => f.id === id);
    const file: ManagedProgram | undefined = own ?? createTutorialPrograms().find((f) => f.id === id);
    if (!file) return;
    if (!own) this.library.managerPrograms.push(file);
    this.library = { ...this.library, activeProgramId: file.id, program: structuredClone(file.program), materialId: file.materialId, partId: file.partId, tutorial: file.tutorial };
    this.libraryVersion++;
  }

  /** Programm auf der Steuerung ändern (das Tutorial verstellt Werte, die der Spieler richtigstellen soll) */
  editProgram(change: (program: Program) => void): void {
    const program = structuredClone(this.library.program);
    change(program);
    const id = this.library.activeProgramId;
    this.library = { ...this.library, program, managerPrograms: this.library.managerPrograms.map((f) => (f.id === id ? { ...f, program: structuredClone(program) } : f)) };
    this.libraryVersion++;
  }

  /** Kein Programm auf der Steuerung: Die ersten Lektionen üben von Hand an einer Stange. */
  clearProgram(): void {
    this.library = { ...this.library, ...emptyProgram() };
    this.libraryVersion++;
  }

  /** Merken, dass der Spieler etwas getan hat */
  track(name: string): void {
    this.actions.set(name, (this.actions.get(name) ?? 0) + 1);
  }

  count(name: string): number {
    return this.actions.get(name) ?? 0;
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

  /** Zeit vergeht durch eine Handlung; die anderen Maschinen laufen solange weiter. */
  private bookTime(minutes: number): void {
    const days = this.clock.book(minutes);
    for (const m of this.machines) if (!(this.operating && m === this.active)) m.session.runUnattended(minutes * 60);
    if (days > 0) this.newDay();
    if (days > 0) this.session.say(`Feierabend! Weiter geht es an Tag ${this.clock.day}.`);
  }

  /** In der Werkstatt: Uhr weiterlaufen lassen; laufende Programme gehen mit. */
  tick(realSeconds: number): void {
    if (this.operating || this.speed === 0 || this.clock.shiftOver) return;
    // Solange ein Programm läuft, vergeht die Zeit im Takt der Maschine (RUN_SPEED × echt)
    const perSecond = this.machines.some((m) => m.session.running) ? RUN_SPEED / 60 : MINUTES_PER_SECOND;
    const minutes = this.clock.run(realSeconds * perSecond * this.speed);
    for (const m of this.machines) m.session.runUnattended(minutes * 60);
  }

  /**
   * Feierabend: Ein laufendes eingefahrenes Programm läuft noch zu Ende. Eine Serie läuft nachts
   * nur an Maschinen mit Späneförderer weiter (Geisterschicht), sonst hält sie nach dem Teil an.
   */
  finishShift(): void {
    this.clock.run(SHIFT_MINUTES);
    for (const m of this.machines) {
      const s = m.session;
      if (s.series.on && !m.data.chipConveyor) {
        s.series = { ...s.series, on: false };
        s.seriesNote = 'Feierabend: Ohne Späneförderer läuft die Serie nachts nicht. Morgen geht es mit „Serie“ und NC-Start weiter.';
      } else if (s.series.on) this.track('geisterschicht');
      s.runUnattended(SHIFT_MINUTES * 60);
    }
  }

  startNextDay(): void {
    this.track('feierabend');
    this.finishShift();
    this.clock.nextDay();
    this.newDay();
  }

  /** Morgens um 6: Lieferungen einlagern */
  private newDay(): void {
    for (; this.lastDay < this.clock.day; this.lastDay++) {
      this.payBills(this.lastDay + 1);
      this.orders.startDay(this.lastDay + 1, this.teaching);
    }
    congratulate(this.tutorial, this.orders, this.clock.day);
    this.offerExpansion(this.clock.day);
    this.arrivals.push(...this.materials.receive(this.clock.day));
  }

  // ------------------------------------------------------------ Aufträge

  // ------------------------------------------------------------ Material an der Maschine

  /** Posten an der Maschine für diesen Werkstoff und Ø (wird angelegt) */
  private stockEntry(materialId: string, diameter: number, finish: BarFinish): MachineSupply {
    let entry = this.machineStock.find((m) => m.materialId === materialId && m.diameter === diameter && finishOf(m.finish) === finish);
    if (!entry) {
      entry = { materialId, diameter, pieces: [], finish };
      this.machineStock.push(entry);
    }
    return entry;
  }

  private mergeStock(supply: MachineSupply): void {
    const entry = this.stockEntry(supply.materialId, supply.diameter, finishOf(supply.finish));
    entry.pieces.push(...supply.pieces.map((p) => ({ ...p })));
  }

  /** Material an der Maschine, das zu diesem Auftrag passt: richtiger Werkstoff, dick genug, der dünnste zuerst */
  supplyFor(order: Order): MachineSupply | null {
    const slot = this.slotOf(order);
    if (slot && slot !== this.active) return this.on(slot, () => this.supplyFor(order));
    const part = findPart(order.partId);
    if (!part) return null;
    const max = partMaxDiameter(part);
    const fitting = this.machineStock.filter((m) => m.materialId === part.material && m.diameter >= max);
    // was gerade in der Maschine steckt, bleibt, solange es passt
    const current = this.session.supply;
    // (auch wenn alles davon schon als Stange in der Spindel steckt)
    if (this.attached === order && current && fitting.includes(current)) return current;
    const sorted = [...fitting].sort((a, b) => a.diameter - b.diameter);
    // ein leerer Posten bleibt, solange davon noch eine Stange in der Spindel stecken kann
    return sorted.find((m) => supplyCount(m) > 0) ?? sorted[0] ?? null;
  }

  private noMaterialText(order: Order): string {
    return `Für ${order.number} liegt kein Material an der Maschine. Buch im ERP am Büro-PC Material an die Maschine.`;
  }

  /** Was für dieses Teil wirklich gespannt wird: Material an der Maschine oder das weggelegte Halbteil */
  blankFacts(partId: string): BlankFacts {
    if (!partId) return { supplyDiameter: null, half: null };
    const order = this.bookedHere.find((o) => o.partId === partId);
    const supply = order ? this.supplyFor(order) : null;
    const saved = this.session.halfPartsOf(partId)[0];
    const clamped = saved ? halfInClamp(saved) : null;
    const half = clamped ? { length: Math.round(((clamped.faceFront() ?? 0) - (clamped.faceBack() ?? 0)) * 100) / 100, diameter: Math.round(2 * clamped.maxRadius() * 100) / 100 } : null;
    return { supplyDiameter: supply?.diameter ?? null, half };
  }

  /** Hinweise der Steuerung, wenn das Rohteil im Kopf nicht zum gespannten Material passt */
  blankHints(program: Program, partId: string): Issue[] {
    return blankHints(program, this.blankFacts(partId));
  }

  /** Stücke aus dem Lager an die Maschine buchen (ohne Angabe: die aktive) */
  bookMaterial(itemId: number, count: number, machineId?: string): StoreResult {
    const slot = machineId ? this.slotById(machineId) : undefined;
    if (slot && slot !== this.active) return this.on(slot, () => this.bookMaterial(itemId, count));
    const item = this.materials.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, message: 'Dieses Stück gibt es nicht mehr.' };
    const taken = this.materials.withdraw(itemId, count);
    if (!taken) return { ok: false, message: 'So viele Stücke sind nicht da.' };
    this.track('reserviert');
    this.stockEntry(item.materialId, item.diameter, finishOf(item.finish)).pieces.push({ length: taken.length, count: taken.count, ...(taken.end ? { end: taken.end } : {}) });
    this.refreshMaterial();
    return { ok: true, message: `${taken.count} × ${taken.length} mm Ø ${taken.diameter} an ${this.session.machine.shortName} gebucht.` };
  }

  /** Material für einen Auftrag an die Maschine buchen (prüft Werkstoff und Ø) */
  assignMaterial(orderId: number, itemId: number, count: number): StoreResult {
    const order = this.orders.find(orderId);
    const part = order ? findPart(order.partId) : undefined;
    const item = this.materials.items.find((i) => i.id === itemId);
    if (!order || !part || (order.status !== 'angenommen' && order.status !== 'maschine')) return { ok: false, message: 'Diesem Auftrag lässt sich gerade kein Material zuweisen.' };
    if (!item) return { ok: false, message: 'Dieses Stück gibt es nicht mehr.' };
    if (item.materialId !== part.material) return { ok: false, message: 'Der Kunde verlangt einen anderen Werkstoff.' };
    if (item.diameter < partMaxDiameter(part)) return { ok: false, message: `Zu dünn: Das Teil hat Ø ${partMaxDiameter(part)}.` };
    const result = this.bookMaterial(itemId, count, order.machineId ?? undefined);
    return result.ok ? { ok: true, message: `${result.message.replace(/ gebucht\.$/, '')} gebucht, passend für ${order.number}.` } : result;
  }

  /**
   * Einen Posten von der Maschine zurück ins Lager. Steckt davon noch eine Stange in der Spindel und
   * wird gerade nichts bearbeitet, kommt sie mit heraus; nur ein angefangenes Teil bleibt in der Maschine.
   */
  returnStock(entry: MachineSupply): void {
    const s = this.session;
    if (entry === s.supply && !s.busy && !s.partInWork) this.detach();
    for (const p of entry.pieces) if (p.length >= MIN_PIECE) this.materials.add(entry.materialId, entry.diameter, p.length, p.count, p.end, finishOf(entry.finish));
    entry.pieces = [];
    if (entry !== s.supply) this.machineStock = this.machineStock.filter((m) => m !== entry);
    this.refreshMaterial();
  }

  /** Posten, der gerade in der Maschine steckt (zum Speichern); null = freies Übungsmaterial */
  get supplyIndex(): number | null {
    this.adoptSupply();
    const index = this.session.supply ? this.machineStock.indexOf(this.session.supply) : -1;
    return index >= 0 ? index : null;
  }

  /**
   * Die Maschine arbeitet mit einem Posten, der nicht mehr in der Liste steht (darf nicht vorkommen):
   * wieder aufnehmen, sonst ginge die Stange in der Spindel verloren.
   */
  adoptSupply(): void {
    const supply = this.session.supply;
    if (supply && !this.machineStock.includes(supply)) this.machineStock.push(supply);
  }

  /** Material, das zu diesem Auftrag passt, zurück ins Lager legen */
  returnMaterial(order: Order): void {
    const slot = this.slotOf(order);
    if (slot && slot !== this.active) {
      this.on(slot, () => this.returnMaterial(order));
      return;
    }
    const entry = this.supplyFor(order);
    if (entry) this.returnStock(entry);
  }

  /** Material, das kein gebuchter Auftrag mehr braucht, kommt zurück ins Lager */
  private releaseUnused(): void {
    this.adoptSupply();
    for (const entry of [...this.machineStock]) {
      const needed = this.bookedHere.some((o) => {
        const part = findPart(o.partId);
        return part && part.material === entry.materialId && entry.diameter >= partMaxDiameter(part);
      });
      if (!needed) this.returnStock(entry);
    }
  }

  /** Material wurde gebucht oder zurückgelegt: Der Auftrag an der Maschine bekommt das passende. */
  private refreshMaterial(): void {
    if (this.attached) this.attach(this.attached);
  }

  // ------------------------------------------------------------ Aufträge an der Maschine

  /** Auftrag auf eine Maschine buchen (ohne Angabe: die aktive). Material darf noch fehlen, gespannt wird erst mit Material. */
  startOrder(orderId: number, machineId?: string): StoreResult {
    const order = this.orders.find(orderId);
    if (!order || order.status !== 'angenommen') return { ok: false, message: 'Dieser Auftrag lässt sich gerade nicht buchen.' };
    const slot = (machineId ? this.slotById(machineId) : undefined) ?? this.active;
    return this.on(slot, () => {
      order.status = 'maschine';
      order.machineId = slot.id;
      this.drawings.register(order);
      order.begun = false;
      const material = this.supplyFor(order) ? '' : ' Material fehlt noch: Ohne Material an der Maschine lässt sich nichts spannen.';
      return { ok: true, message: `${order.number} ist auf ${slot.label} gebucht.${material}` };
    });
  }

  /**
   * Auftrag von der Maschine nehmen (ohne Angabe: der, an dem sie gerade arbeitet). Fertige und
   * halbe Teile bleiben beim Auftrag; Material, das kein anderer gebuchter Auftrag braucht, kommt ins Lager.
   */
  abortOrder(orderId?: number): StoreResult {
    const order = orderId === undefined ? (this.attached ?? this.bookedHere[0] ?? null) : this.orders.find(orderId);
    if (!order || order.status !== 'maschine') return { ok: false, message: 'An der Maschine läuft kein Auftrag.' };
    const slot = this.slotOf(order);
    if (slot && slot !== this.active) return this.on(slot, () => this.abortOrder(order.id));
    if (this.attached === order) this.detach();
    order.status = 'angenommen';
    order.machineId = null;
    order.begun = false;
    this.releaseUnused();
    return { ok: true, message: `${order.number} ist von der Maschine genommen. ${order.parts.length} von ${order.quantity} Teilen sind fertig.` };
  }

  /** Auftrag zum Programm: der gewählte, sonst der erste gebuchte mit derselben Zeichnung */
  private orderFor(partId: string, orderId: number | null): Order | null {
    const booked = this.bookedHere;
    const chosen = orderId === null ? undefined : booked.find((o) => o.id === orderId && o.partId === partId);
    return chosen ?? booked.find((o) => o.partId === partId) ?? null;
  }

  /** Auftrag, zu dem ein Teil dieser Zeichnung zählt: der aktive, sonst der erste gebuchte */
  private orderForPart(partId: string): Order | null {
    if (this.attached?.partId === partId) return this.attached;
    return this.bookedHere.find((o) => o.partId === partId) ?? null;
  }

  /** Maschine auf einen Auftrag einstellen: sein Material ans Futter, seine halben Teile bereit */
  private attach(order: Order): void {
    const supply = this.supplyFor(order);
    this.session.missingMaterial = supply ? null : this.noMaterialText(order);
    if (this.attached === order && this.session.supply === supply) return;
    if (this.attached) this.syncOrder();
    this.session.setSupply(supply);
    this.session.setHalfParts(order.partId, order.half.flatMap((h) => {
      const stock = StockProfile.loadEnd(h.profile);
      return stock ? [{ stock, allowance: h.allowance, turned: h.turned ?? true, setups: h.setups ?? 1, ...(isReadings(h.measured) ? { measured: h.measured } : {}) }] : [];
    }));
    this.attached = order;
  }

  /**
   * Vor dem Bedienen: Gehört das Programm zu einem gebuchten Auftrag, arbeitet die Maschine für ihn
   * und nimmt sein Material. orderId = Auftrag im Programm; fehlt er, zählt die Zeichnung.
   */
  prepareJob(partId: string, orderId: number | null = null): void {
    const order = this.orderFor(partId, orderId);
    if (order) {
      this.attach(order);
      order.begun = true;
      return;
    }
    this.detach();
    // Material, das nach einem fertigen Auftrag noch an der Maschine hing, kommt jetzt ins Lager
    this.releaseUnused();
  }

  get attachedOrder(): Order | null {
    return this.attached;
  }

  progress(order: Order): OrderProgress {
    const slot = this.slotOf(order);
    if (slot && slot !== this.active) return this.on(slot, () => this.progress(order));
    const s = this.session;
    const here = this.attached === order;
    const done = order.parts.length;
    const half = here ? s.halfPartCount(order.partId) + (s.halfWaiting ? 1 : 0) : order.half.length;
    const bench = here ? s.bench.filter((b) => b.inspection.partId === order.partId).length : 0;
    const machine = here && s.partInWork ? 1 : 0;
    return { quantity: order.quantity, done, half, bench, machine, open: Math.max(0, order.quantity - done - half - bench - machine), scrap: order.scrap };
  }

  /** Stand der halben Teile aller Maschinen in die Aufträge schreiben (zum Speichern) */
  syncOrders(): void {
    for (const m of this.machines) this.on(m, () => this.syncOrder());
  }

  /** Stand der halben Teile in den Auftrag schreiben (zum Speichern) */
  syncOrder(): void {
    const order = this.attached;
    if (!order) return;
    order.half = this.session.halfPartsOf(order.partId).map((h) => ({ profile: h.stock.saveWhole(), allowance: h.allowance, turned: h.turned, setups: h.setups, ...(h.measured ? { measured: h.measured } : {}) }));
  }

  private detach(): void {
    this.session.missingMaterial = null;
    if (!this.attached) {
      this.session.setSupply(null);
      return;
    }
    this.syncOrder();
    this.session.setSupply(null);
    this.attached = null;
  }

  private partDone(inspection: PartInspection, finished: boolean): void {
    const order = this.orderForPart(inspection.partId);
    if (!order || !finished) return;
    const bad = inspection.trulyBad;
    const part = findPart(order.partId);
    order.parts.push({ ok: bad.length === 0, bad: [...bad], ...(bad.length > 0 && part ? { issues: describeIssues(inspection, part) } : {}) });
    if (order.parts.length < order.quantity) return;
    // letztes Teil: Auftrag fertig, das Restmaterial verlässt die Maschine
    order.status = 'fertig';
    order.finishedDay = this.clock.day;
    order.machineId = null;
    if (this.attached === order) {
      this.attached = null;
      this.session.missingMaterial = null;
      this.session.setSupply(null);
    }
    order.half = [];
    this.releaseUnused();
    this.justCompleted = order;
  }

  /** Fertigen Auftrag verschicken: Abnahme, Zahlung und Marktstellung sofort; Reklamationen kommen morgens per E-Mail. */
  shipOrder(orderId: number): StoreResult {
    const order = this.orders.find(orderId);
    if (!order || order.status !== 'fertig' || order.parts.length < order.quantity) return { ok: false, message: 'Dieser Auftrag ist nicht versandbereit.' };
    const day = this.clock.day;
    const delivery = settle(order, day, this.orders.reputation);
    this.track('verschickt');
    order.status = 'geliefert';
    order.delivery = delivery;
    this.orders.reputation = delivery.reputationAfter;
    this.economy.book(day, `Rechnung ${order.number}`, delivery.goods);
    this.economy.book(day, `Eilzuschlag ${order.number}`, delivery.rush);
    this.economy.book(day, `Vertragsstrafe ${order.number}`, -delivery.penalty);
    return { ok: true, message: `${order.number} ist verschickt.` };
  }

  // ------------------------------------------------------------ Maschinenpflege

  /** Pflegen geht nur an der stehenden Maschine. */
  private get upkeepProblem(): string | null {
    if (this.session.crash) return 'Erst den Crash an der Maschine abschließen.';
    return this.session.run?.state === 'laeuft' ? 'Die Maschine läuft gerade. Warte, bis das Programm fertig ist.' : null;
  }

  private maintain(label: string, euros: number, minutes: number, mustAfford: boolean, done: () => void): StoreResult {
    const problem = this.upkeepProblem;
    if (problem) return { ok: false, message: problem };
    if (mustAfford && !this.economy.canAfford(euros)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    this.economy.book(this.clock.day, label, -euros);
    done();
    this.bookTime(minutes);
    return { ok: true, message: `${label}: erledigt.` };
  }

  refillCoolant(): StoreResult {
    const { upkeep } = this.session;
    return this.maintain('Kühlschmierstoff', coolantPrice(upkeep), COOLANT_FILL.minutes, true, () => {
      upkeep.coolant = 1;
      this.track('kss');
    });
  }

  serviceMachine(): StoreResult {
    const { upkeep } = this.session;
    if (upkeep.broken) return { ok: false, message: 'Beheb zuerst die Störung.' };
    return this.maintain('Wartung', servicePrice(upkeep), SERVICE.minutes, true, () => {
      upkeep.condition = 1;
      this.track('wartung');
    });
  }

  /** Störung beheben; das Konto darf dabei ins Minus rutschen. */
  fixBreakdown(): StoreResult {
    const { upkeep } = this.session;
    if (!upkeep.broken) return { ok: false, message: 'Es gibt keine Störung.' };
    return this.maintain('Störung behoben', BREAKDOWN_REPAIR.euros, BREAKDOWN_REPAIR.minutes, false, () => {
      upkeep.broken = false;
      this.track('reparatur');
    });
  }

  // ------------------------------------------------------------ Einkauf und Lager

  private noteBigPurchase(euros: number): void {
    if (euros >= BIG_PURCHASE) this.beforeBigPurchase();
  }

  /** Einkauf in die Liste der Einkaufsaufträge schreiben */
  private recordPurchase(supplier: string, item: string, count: number, total: number, arrives: number): void {
    const id = (this.purchases.at(-1)?.id ?? 0) + 1;
    this.purchases.push({ id, day: this.clock.day, supplier, item, count, total, arrives });
    if (this.purchases.length > MAX_PURCHASES) this.purchases = this.purchases.slice(-MAX_PURCHASES);
  }

  buyMaterial(q: MaterialQuery): StoreResult {
    const offer = this.materials.offer(q);
    if (offer.problem) return { ok: false, message: offer.problem };
    if (!this.economy.canAfford(offer.total)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    this.noteBigPurchase(offer.total);
    this.economy.book(this.clock.day, 'Material', -offer.total);
    this.track('material-gekauft');
    this.materials.order(q, this.clock.day);
    this.recordPurchase('Stahlkontor Eisenmann', describeStock(q), q.count, offer.total, this.clock.day + DELIVERIES[q.mode].days);
    return { ok: true, message: q.mode === 'sofort' ? 'Geliefert, liegt im Materiallager.' : 'Bestellt. Die Lieferung kommt morgens um 6 Uhr.' };
  }

  buyTool(productId: string, machineId?: string): StoreResult {
    const slot = machineId ? this.slotById(machineId) : undefined;
    if (slot && slot !== this.active) return this.on(slot, () => this.buyTool(productId));
    const product = findProduct(productId);
    if (!product) return { ok: false, message: 'Diesen Artikel gibt es nicht.' };
    if (!this.economy.canAfford(product.price)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    this.noteBigPurchase(product.price);
    const result = addProduct(this.session.toolTable, product);
    if (!result.ok) return result;
    this.session.setTables(result.table, this.session.workOffsets);
    this.session.onTablesChanged(this.session.toolTable, this.session.workOffsets);
    this.economy.book(this.clock.day, `Werkzeug ${result.id}`, -product.price);
    this.recordPurchase('Schneidwerk Kuhn', product.label, 1, product.price, this.clock.day);
    this.track('werkzeug-gekauft');
    const where = this.machines.length > 1 ? ` der ${this.active.label}` : '';
    return { ok: true, message: `${result.id} liegt im Werkzeugwagen${where}. An der Maschine lädst du es unter OFS in den Revolver.` };
  }

  /** Geschenk (Tutorial): Werkzeug ohne Bezahlung in den Werkzeugwagen, wenn es noch keins gibt */
  giftTool(productId: string): boolean {
    const product = findProduct(productId);
    if (!product || findTool(this.session.toolTable, productId)) return false;
    const result = addProduct(this.session.toolTable, product);
    if (!result.ok) return false;
    this.session.setTables(result.table, this.session.workOffsets);
    this.session.onTablesChanged(this.session.toolTable, this.session.workOffsets);
    return true;
  }

  buyPlates(type: PlateType, count: number): StoreResult {
    if (!Number.isInteger(count) || count < 1) return { ok: false, message: 'Die Stückzahl muss eine ganze Zahl ab 1 sein.' };
    const total = type.price * count;
    if (!this.economy.canAfford(total)) return { ok: false, message: 'Dafür reicht das Geld nicht.' };
    this.plates[type.key] = this.plateCount(type.key) + count;
    this.economy.book(this.clock.day, type.label, -total);
    this.recordPurchase('Schneidwerk Kuhn', type.label, count, total, this.clock.day);
    this.track('platte-gekauft');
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
    this.track('platte-gewechselt');
    this.session.setTables(result.table, this.session.workOffsets);
    this.session.onTablesChanged(this.session.toolTable, this.session.workOffsets);
    this.session.onTime(ACTION_MINUTES.platteWechseln);
    return { ok: true, message: `${toolId}: neue Platte eingesetzt (noch ${this.plateCount(type.key)} im Lager). Vermiss das Werkzeug neu.` };
  }

  /** Ecke drehen: dieselbe Platte, frische Ecke; kostet keine Platte, aber Zeit, und es muss neu vermessen werden. */
  rotateCorner(toolId: string): StoreResult {
    const result = rotateCorner(this.session.toolTable, toolId);
    if (!result.ok) return result;
    const tool = findTool(result.table, toolId)!;
    this.track('ecke-gedreht');
    this.session.setTables(result.table, this.session.workOffsets);
    this.session.onTablesChanged(this.session.toolTable, this.session.workOffsets);
    this.session.onTime(ACTION_MINUTES.platteWechseln / 2);
    return { ok: true, message: `${toolId}: Ecke ${(tool.cornerNo ?? 0) + 1} von ${insertCorners(tool)} vorn. Vermiss das Werkzeug neu.` };
  }

  /** Material zersägen; die Zeit läuft auf der Uhr. */
  sawBlanks(itemId: number, length: number, count: number): StoreResult {
    const result = this.materials.saw(itemId, length, count);
    if (!result.ok) return result;
    this.track('gesaegt');
    // Laufende Programme arbeiten währenddessen weiter
    this.bookTime(result.minutes ?? 0);
    return { ok: true, message: result.message };
  }
}

const formatEuro = (v: number) => formatMoney(v);
const formatKg = (v: number) => `${v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
