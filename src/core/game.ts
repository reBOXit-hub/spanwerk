import { halfInClamp, MachineSession } from '../cnc/machineSession';
import { blankHints, type BlankFacts } from '../cnc/blankCheck';
import type { Issue } from '../cnc/program';
import type { ToolTable, WorkOffsets } from '../cnc/toolTable';
import type { MachineData } from '../data/machines';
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
import { Economy } from './economy';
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
import { congratulate } from './chapters';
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
  /** Auftrag, an dem die Maschine gerade arbeitet (zum aktiven Programm) */
  private attached: Order | null = null;
  /**
   * Material, das an der Maschine liegt, ein Posten je Werkstoff und Ø. Jeder auf die Maschine
   * gebuchte Auftrag mit passendem Werkstoff nimmt davon.
   */
  machineStock: MachineSupply[] = [];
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
    this.session = new MachineSession(machine, save?.toolTable ?? tables.toolTable, save?.workOffsets ?? tables.workOffsets);
    this.session.damageRules = { cost: this.difficulty.cost, downtime: this.difficulty.downtime };
    this.session.timeTravels = this.difficulty.timeTravels;
    this.session.onAction = (name) => this.track(name);
    this.session.partLookup = (id) => findPart(id) ?? null;
    this.seed = save?.seed ?? seed;
    this.lastDay = this.clock.day;
    this.orders = new OrderBook(this.seed, save?.orders);
    this.drawings = new DrawingArchive(save?.drawings);
    for (const order of this.orders.atMachine) this.drawings.register(order);
    this.machineStock = (save?.machineStock ?? []).map((m) => structuredClone(m));
    this.purchases = (save?.purchases ?? []).map((p) => ({ ...p }));
    // Ältere Spielstände hatten das Material je Auftrag: Es liegt jetzt an der Maschine.
    for (const order of this.orders.orders) {
      if (order.supply) this.mergeStock(order.supply);
      order.supply = null;
    }
    if (save?.upkeep) this.session.upkeep = { ...save.upkeep };
    if (save?.zeros) this.session.loadZeros(save.zeros);
    this.materials = save?.materials ? new MaterialStore(save.materials) : createStartStock(this.seed);
    this.plates = save?.plates ? { ...save.plates } : startPlates(tables.toolTable);
    this.session.onTime = (minutes) => {
      if (this.operating) this.bookTime(minutes);
    };
    this.session.onCost = (label, euros) => this.economy.book(this.clock.day, label, -euros);
    this.session.onPart = (inspection, finished) => this.partDone(inspection, finished);
    this.session.onScrap = (partId) => {
      const order = this.orderForPart(partId);
      if (order) order.scrap++;
    };
    if (!save?.orders) {
      this.orders.welcome(this.clock.day);
      // im Tutorial kommen die ersten Anfragen erst mit der Lektion „Ganzer Auftrag“
      if (!this.teaching) this.orders.startFirstDay(this.clock.day);
    }
    if (save?.machine) this.restoreMachine(save);
    // ältere Spielstände: Material, das kein gebuchter Auftrag mehr braucht, lag vergessen an der Maschine
    this.releaseUnused();
  }

  /** Maschine so herrichten, wie sie beim Speichern war */
  private restoreMachine(save: SaveData): void {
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

  private bookTime(minutes: number): void {
    const days = this.clock.book(minutes);
    if (days > 0) this.newDay();
    if (days > 0) this.session.say(`Feierabend! Weiter geht es an Tag ${this.clock.day}.`);
  }

  /** In der Werkstatt: Uhr weiterlaufen lassen; ein laufendes Programm geht mit. */
  tick(realSeconds: number): void {
    if (this.operating || this.speed === 0 || this.clock.shiftOver) return;
    // Solange ein Programm läuft, vergeht die Zeit im Takt der Maschine (RUN_SPEED × echt)
    const perSecond = this.session.running ? RUN_SPEED / 60 : MINUTES_PER_SECOND;
    const minutes = this.clock.run(realSeconds * perSecond * this.speed);
    this.session.runUnattended(minutes * 60);
  }

  /** Feierabend: Ein laufendes eingefahrenes Programm läuft noch zu Ende. */
  finishShift(): void {
    this.clock.run(SHIFT_MINUTES);
    this.session.runUnattended(SHIFT_MINUTES * 60);
  }

  startNextDay(): void {
    this.track('feierabend');
    this.finishShift();
    this.clock.nextDay();
    this.newDay();
  }

  /** Morgens um 6: Lieferungen einlagern */
  private newDay(): void {
    for (; this.lastDay < this.clock.day; this.lastDay++) this.orders.startDay(this.lastDay + 1, this.teaching);
    congratulate(this.tutorial, this.orders, this.clock.day);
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
    const order = this.orders.atMachine.find((o) => o.partId === partId);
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

  /** Stücke aus dem Lager an die Maschine buchen */
  bookMaterial(itemId: number, count: number): StoreResult {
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
    const result = this.bookMaterial(itemId, count);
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
    const entry = this.supplyFor(order);
    if (entry) this.returnStock(entry);
  }

  /** Material, das kein gebuchter Auftrag mehr braucht, kommt zurück ins Lager */
  private releaseUnused(): void {
    this.adoptSupply();
    for (const entry of [...this.machineStock]) {
      const needed = this.orders.atMachine.some((o) => {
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

  /** Auftrag auf die Maschine buchen. Material darf noch fehlen, gespannt wird erst mit Material. */
  startOrder(orderId: number): StoreResult {
    const order = this.orders.find(orderId);
    if (!order || order.status !== 'angenommen') return { ok: false, message: 'Dieser Auftrag lässt sich gerade nicht buchen.' };
    order.status = 'maschine';
    order.machineId = this.session.machine.id;
    this.drawings.register(order);
    order.begun = false;
    const material = this.supplyFor(order) ? '' : ' Material fehlt noch: Ohne Material an der Maschine lässt sich nichts spannen.';
    return { ok: true, message: `${order.number} ist auf ${this.session.machine.shortName} gebucht.${material}` };
  }

  /**
   * Auftrag von der Maschine nehmen (ohne Angabe: der, an dem sie gerade arbeitet). Fertige und
   * halbe Teile bleiben beim Auftrag; Material, das kein anderer gebuchter Auftrag braucht, kommt ins Lager.
   */
  abortOrder(orderId?: number): StoreResult {
    const order = orderId === undefined ? (this.attached ?? this.orders.onMachine) : this.orders.find(orderId);
    if (!order || order.status !== 'maschine') return { ok: false, message: 'An der Maschine läuft kein Auftrag.' };
    if (this.attached === order) this.detach();
    order.status = 'angenommen';
    order.machineId = null;
    order.begun = false;
    this.releaseUnused();
    return { ok: true, message: `${order.number} ist von der Maschine genommen. ${order.parts.length} von ${order.quantity} Teilen sind fertig.` };
  }

  /** Auftrag zum Programm: der gewählte, sonst der erste gebuchte mit derselben Zeichnung */
  private orderFor(partId: string, orderId: number | null): Order | null {
    const booked = this.orders.atMachine;
    const chosen = orderId === null ? undefined : booked.find((o) => o.id === orderId && o.partId === partId);
    return chosen ?? booked.find((o) => o.partId === partId) ?? null;
  }

  /** Auftrag, zu dem ein Teil dieser Zeichnung zählt: der aktive, sonst der erste gebuchte */
  private orderForPart(partId: string): Order | null {
    if (this.attached?.partId === partId) return this.attached;
    return this.orders.atMachine.find((o) => o.partId === partId) ?? null;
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
    const s = this.session;
    const here = this.attached === order;
    const done = order.parts.length;
    const half = here ? s.halfPartCount(order.partId) + (s.halfWaiting ? 1 : 0) : order.half.length;
    const bench = here ? s.bench.filter((b) => b.inspection.partId === order.partId).length : 0;
    const machine = here && s.partInWork ? 1 : 0;
    return { quantity: order.quantity, done, half, bench, machine, open: Math.max(0, order.quantity - done - half - bench - machine), scrap: order.scrap };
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

  buyTool(productId: string): StoreResult {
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
    return { ok: true, message: `${result.id} liegt im Werkzeugwagen. An der Maschine lädst du es unter OFS in den Revolver.` };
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
    const before = this.clock.total;
    this.track('gesaegt');
    this.bookTime(result.minutes ?? 0);
    // Ein laufendes Programm arbeitet währenddessen weiter
    if (!this.operating) this.session.runUnattended((this.clock.total - before) * 60);
    return { ok: true, message: result.message };
  }
}
