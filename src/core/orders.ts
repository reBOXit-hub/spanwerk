import type { MachineSupply } from '../cnc/supply';
import type { PartIssue } from '../cnc/inspection';
import type { SavedProfile } from '../cnc/stock';
import { generatedPartId } from '../cnc/partGenerator';
import type { ToolTable } from '../cnc/toolTable';
import { CUSTOMERS, findCustomer, type CustomerData } from '../data/customers';
import { findMaterial } from '../data/materials';
import { REFERRAL_TEXT, REPLACEMENT_CHANCE } from '../data/shipping';
import { findPart, type PartDefinition } from '../data/parts';
import { DIAMETERS, MATERIAL_PRICES } from '../data/prices';
import { roundMass } from './materialStore';
import { createRandom, pick } from './random';
import { usualSetups } from '../cnc/workpiece';
import { findMachine } from '../data/machines';
import { FEATURE_DAYS, FIRST_FEATURE_ORDERS, SERIES_ORDER } from '../data/chapters';
import type { PartFeature } from '../data/parts';
import { isInnerKind } from '../data/tools';

/** Aufträge und E-Mails (Konzept Abschnitt 5). Geliefert und abgerechnet wird am Versandtisch. */
export type OrderStatus = 'anfrage' | 'angenommen' | 'maschine' | 'fertig' | 'geliefert' | 'abgelehnt' | 'verfallen';

export interface OrderPart {
  ok: boolean;
  /** Merkmale außerhalb der Toleranz (der Spieler sieht sie erst bei der Abnahme) */
  bad: string[];
  /** dieselben Fehler mit Ist und Soll für die Abnahme */
  issues?: PartIssue[];
}

/** Abnahme und Abrechnung einer Lieferung */
export interface OrderDelivery {
  day: number;
  good: number;
  bad: number;
  late: boolean;
  /** bezahlter Warenwert, Eilzuschlag und Vertragsstrafe (positiv) in € */
  goods: number;
  rush: number;
  penalty: number;
  total: number;
  /** Änderung der Marktstellung (Punkte) und neuer Stand */
  reputation: number;
  reputationAfter: number;
  /** Der Kunde hat sich wegen schlechter Teile schon gemeldet */
  answered: boolean;
}

export interface HalfPart {
  profile: SavedProfile;
  allowance: number | null;
  /** Messwerte der 1. Spannung */
  measured?: Record<string, number>;
  /** beim nächsten Spannen umgedreht (fehlt bei älteren Ständen: umgedreht) */
  turned?: boolean;
  /** Spannungen, die das Teil schon hinter sich hat (fehlt: 1) */
  setups?: number;
}

export interface Order {
  id: number;
  /** Auftragsnummer, z. B. „A-1003“ */
  number: string;
  customerId: string;
  partId: string;
  quantity: number;
  /** € je Stück */
  price: number;
  createdDay: number;
  /** Liefertermin: dieser Tag, Schichtende */
  dueDay: number;
  /** letzter Tag, an dem die Anfrage noch gilt */
  validUntil: number;
  /** Eilzuschlag (Anteil) bei Lieferung bis zu diesem Tag */
  rush: { day: number; bonus: number } | null;
  status: OrderStatus;
  /** Tag, an dem das letzte Teil fertig wurde */
  finishedDay: number | null;
  /** zugewiesenes Material */
  supply: MachineSupply | null;
  machineId: string | null;
  /** Es wurde schon daran gearbeitet */
  begun: boolean;
  parts: OrderPart[];
  half: HalfPart[];
  scrap: number;
  /** gesetzt, sobald der Auftrag verschickt ist */
  delivery?: OrderDelivery | null;
  /** Nachlieferung zu diesem Auftrag */
  replaces?: number | null;
}

export interface Mail {
  id: number;
  day: number;
  from: string;
  subject: string;
  text: string;
  orderId: number | null;
  read: boolean;
}

export interface OrderBookData {
  orders: Order[];
  mails: Mail[];
  reputation: number;
}

/** So viele offene Anfragen liegen höchstens im Postfach. */
const MAX_OPEN = 5;

/**
 * Stückzahl ohne Automation: Jedes Teil wird von Hand gespannt, entnommen und gemessen. Darum
 * bestellen die Kunden 1 bis 3 Stück, nur selten 4.
 */
export const HAND_QUANTITIES: readonly (readonly [number, number])[] = [
  [1, 0.3],
  [2, 0.35],
  [3, 0.3],
  [4, 0.05],
];

export function handQuantity(random: () => number): number {
  let rest = random();
  for (const [count, share] of HAND_QUANTITIES) {
    rest -= share;
    if (rest < 0) return count;
  }
  return HAND_QUANTITIES.at(-1)![0];
}

/** Stückzahl mit Automation: der Bereich, den der Kunde üblicherweise bestellt */
function serialQuantity(random: () => number, customer: CustomerData): number {
  const [lo, hi] = customer.quantity;
  return lo + Math.floor(random() * (hi - lo + 1));
}
/** So viele Anfragen zurück zählt, wer sich zuletzt gemeldet hat */
const CUSTOMER_MEMORY = 8;
/** Mindestzugabe am Durchmesser (mm) */
const MIN_STOCK = 2;

export function partMaxDiameter(part: PartDefinition): number {
  return Math.max(...part.outline.map((p) => p.diameter));
}

export function partLength(part: PartDefinition): number {
  return -Math.min(...part.outline.map((p) => p.z));
}

/** Übliches Rohmaterial: nächster Lagerdurchmesser mit etwas Zugabe */
export function usualDiameter(part: PartDefinition): number {
  const max = partMaxDiameter(part);
  return DIAMETERS.find((d) => d >= max + MIN_STOCK) ?? DIAMETERS.at(-1)!;
}

/** Preis je Stück nach der Stückkostenrechnung (Konzept Abschnitt 14) plus Gewinn */
export function estimatePrice(part: PartDefinition, quantity: number): number {
  const two = usualSetups(part) === 2;
  const sections = part.dimensions.filter((d) => /^d\d+$/.test(d.id) || d.id === 'diameter').length;
  const material = findMaterial(part.material);
  const mass = roundMass(usualDiameter(part), partLength(part) + 6, material?.density ?? 7.85);
  const matCost = mass * (MATERIAL_PRICES[part.material] ?? 3) * 1.1;
  const setupTime = two ? 65 : 45;
  const features = part.features ?? [];
  const extra = (f: PartFeature, minutes: number) => (features.includes(f) ? minutes : 0);
  const pieceTime = 4 + 1.2 * sections + (part.grooveWidth ? 1.5 : 0) + (two ? 5 : 0)
    + extra('bohrung', 2.5) + extra('innendrehen', 2) + extra('gewinde', 3) + extra('freistich', 1) + extra('kontur', 2)
    + extra('gewindebohren', 1.5) + extra('innenkontur', 2) + extra('gewinde-innen', 3.5) + extra('konturnut', 2);
  const cost = matCost + setupTime / quantity + pieceTime + 1.5;
  return Math.round(cost * (1.45 + 0.08 * part.difficulty) * 2) / 2;
}

/** Was der Werkstatt für dieses Teil fehlt (Machbarkeit im Lernmodus, Tipps von Heinz) */
export function missingTools(part: PartDefinition, table: ToolTable): string[] {
  const missing: string[] = [];
  if (!table.tools.some((t) => t.kind === 'drehen-aussen')) missing.push('Dir fehlt ein Drehmeißel für außen.');
  if (!table.tools.some((t) => t.kind === 'abstecher')) missing.push('Dir fehlt ein Abstechwerkzeug.');
  const width = part.grooveWidth;
  if (width && !table.tools.some((t) => t.kind === 'abstecher' && t.cuttingWidth <= width + 1e-9)) {
    missing.push(`Für den Einstich brauchst du ein Stechwerkzeug mit höchstens ${String(width).replace('.', ',')} mm Breite.`);
  }
  const features = part.features ?? [];
  const drills = table.tools.filter((t) => t.kind === 'bohrer').map((t) => t.diameter ?? 0);
  for (const dim of part.dimensions.filter((d) => d.kind === 'bore')) {
    const turned = features.includes('innendrehen') && dim.nominal > Math.min(...drills.filter((d) => d <= dim.nominal), dim.nominal);
    if (!drills.some((d) => Math.abs(d - dim.nominal) < 1e-6) && !(turned && table.tools.some((t) => isInnerKind(t.kind)))) {
      missing.push(`Für die Bohrung Ø ${String(dim.nominal).replace('.', ',')} brauchst du einen passenden Bohrer${dim.nominal > 12 ? ' oder eine Bohrstange' : ''}.`);
    }
  }
  if (part.dimensions.some((d) => d.kind === 'chamfer' && d.inner) && !table.tools.some((t) => t.kind === 'senker' || t.kind === 'anbohrer' || t.kind === 'drehen-innen')) {
    missing.push('Für die Fase an der Bohrung brauchst du einen Senker, einen Anbohrer oder eine Bohrstange.');
  }
  if (features.includes('gewinde') && !table.tools.some((t) => t.kind === 'gewinde-aussen')) missing.push('Für das Gewinde brauchst du einen Gewindedrehmeißel außen.');
  for (const dim of part.dimensions.filter((d) => d.kind === 'thread' && d.inner)) {
    const d = dim.nominalDiameter ?? 0;
    if (features.includes('gewindebohren') && !table.tools.some((t) => t.kind === 'gewindebohrer' && t.diameter === d)) missing.push(`Für das Innengewinde M${String(d).replace('.', ',')} brauchst du einen Gewindebohrer M${String(d).replace('.', ',')} und den Kernlochbohrer.`);
    if (features.includes('gewinde-innen') && !table.tools.some((t) => t.kind === 'gewinde-innen')) missing.push('Für das große Innengewinde brauchst du einen Gewindedrehmeißel innen.');
  }
  if (features.includes('innenkontur') && !table.tools.some((t) => t.kind === 'drehen-innen')) missing.push('Für die Innenkontur brauchst du eine Bohrstange.');
  if ((features.includes('freistich') || features.includes('kontur')) && !table.tools.some((t) => t.kind === 'drehen-aussen' && (t.insertAngle === 35 || t.insertAngle === 55))) {
    missing.push('Freistich und Kontur brauchen eine spitze Platte (35° oder 55°).');
  }
  return missing;
}

/** Wie viele Teile ein Stück Material etwa hergibt */
export function partsFromPiece(part: PartDefinition, pieceLength: number, throughSpindle: boolean): number {
  const need = partLength(part);
  // Abstich 3 mm, Planaufmaß 1 mm, zuletzt bleibt ein Spannrest
  if (throughSpindle && pieceLength > need + 30) return Math.max(0, Math.floor((pieceLength - 18) / (need + 4.5)));
  return pieceLength >= need + 9 ? 1 : 0;
}

export class OrderBook {
  orders: Order[] = [];
  mails: Mail[] = [];
  reputation = 0;
  /** Gibt es schon Automation (Teilefänger, Stangenlader)? Erst dann kommen größere Stückzahlen. */
  automation = false;
  /** Name einer Maschine der Werkstatt (setzt das Spiel; sonst das Modell) */
  machineName: (id: string | null) => string | null = (id) => findMachine(id)?.shortName ?? null;
  private nextOrder = 1;
  private nextMail = 1;

  constructor(
    private readonly seed: number,
    saved?: OrderBookData | null,
  ) {
    if (!saved) return;
    this.orders = structuredClone(saved.orders);
    this.mails = structuredClone(saved.mails);
    this.reputation = saved.reputation;
    this.nextOrder = Math.max(0, ...this.orders.map((o) => o.id)) + 1;
    this.nextMail = Math.max(0, ...this.mails.map((m) => m.id)) + 1;
  }

  find(id: number): Order | undefined {
    return this.orders.find((o) => o.id === id);
  }

  get unread(): number {
    return this.mails.filter((m) => !m.read).length;
  }

  /** Angenommene und laufende Aufträge (Quests), dringende zuerst */
  get active(): Order[] {
    return this.orders.filter((o) => o.status === 'angenommen' || o.status === 'maschine' || o.status === 'fertig').sort((a, b) => a.dueDay - b.dueDay || a.id - b.id);
  }

  /** Verschickte Aufträge, neueste zuerst */
  get delivered(): Order[] {
    return this.orders.filter((o) => o.status === 'geliefert').sort((a, b) => (b.delivery?.day ?? 0) - (a.delivery?.day ?? 0) || b.id - a.id);
  }

  /** erster Auftrag auf der Maschine */
  get onMachine(): Order | null {
    return this.orders.find((o) => o.status === 'maschine') ?? null;
  }

  /** alle Aufträge, die auf die Maschine gebucht sind */
  get atMachine(): Order[] {
    return this.orders.filter((o) => o.status === 'maschine');
  }

  // ------------------------------------------------------------ Anfragen

  /** Gruß von Heinz am ersten Morgen */
  welcome(day: number): void {
    this.addMail(day, 'Meister Heinz', 'Viel Glück, Chef!', 'Da ist sie also, deine Werkstatt. Nimm eine Anfrage an, teil im ERP Material und Maschine zu, dann schreib das Programm. Wenn was klemmt: Ich wohn nebenan.', null);
  }

  /** Die ersten beiden Anfragen */
  startFirstDay(day: number): void {
    const farm = findCustomer('brinkmann')!;
    const random = createRandom(this.seed + 11);
    this.addInquiry(day, farm, 'hb-0008', 2, random);
    this.addInquiry(day, findCustomer('tornow')!, 'tt-1004', 3, random);
  }

  /** Übungsauftrag im Tutorial: eine Anfrage über zwei Zaunpfosten-Kappen mit reichlich Zeit */
  practiceOrder(day: number): Order | null {
    return this.addInquiry(day, findCustomer('brinkmann')!, 'hb-0008', 2, createRandom(this.seed + day * 31 + this.nextOrder));
  }

  /** Merkmale, die Kunden an diesem Tag schon anfragen */
  static featuresOpen(day: number): Set<PartFeature> {
    return new Set((Object.keys(FEATURE_DAYS) as PartFeature[]).filter((f) => day >= FEATURE_DAYS[f]));
  }

  /** Teil mit Merkmalen, die es an diesem Tag schon gibt? */
  static partAllowed(partId: string, day: number): boolean {
    const part = findPart(partId);
    const open = OrderBook.featuresOpen(day);
    return !!part && (part.features ?? []).every((f) => open.has(f));
  }

  /** Erster Auftrag mit einem neu freigegebenen Merkmal (Bohren ab Tag 3, Gewinde ab Tag 4 …) */
  private firstFeatureOrder(day: number, random: () => number): number {
    let added = 0;
    const done = new Set<string>();
    for (const first of FIRST_FEATURE_ORDERS) {
      if (done.has(first.feature) || day < FEATURE_DAYS[first.feature]) continue;
      if (this.orders.some((o) => (findPart(o.partId)?.features ?? []).includes(first.feature))) continue;
      if (this.orders.filter((o) => o.status === 'anfrage').length >= MAX_OPEN) break;
      const last = this.orders.filter((o) => !o.replaces).at(-1)?.customerId;
      const customer = findCustomer(first.customer);
      if (!customer || customer.reputation > this.reputation || customer.id === last) continue;
      this.addInquiry(day, customer, first.part, first.quantity, random);
      done.add(first.feature);
      added++;
    }
    return added;
  }

  /** Zufallsteil mit Merkmalen, die es schon gibt (ab Kapitel 1) */
  private generatedFor(level: number, day: number, random: () => number): string {
    const open = OrderBook.featuresOpen(day);
    const choices = [
      ...(open.has('bohrung') ? ['b'] : []),
      ...(open.has('gewinde') ? ['g'] : []),
      ...(open.has('kontur') ? ['k'] : []),
      ...(open.has('gewindebohren') ? ['t'] : []),
    ];
    const flags = choices.length > 0 && random() < 0.5 ? pick(random, choices) : '';
    return generatedPartId(level, Math.floor(random() * 1e6), flags);
  }

  /** Jeden Morgen um 6: alte Anfragen verfallen, neue kommen rein. quiet = im Tutorial bleibt die Post ruhig */
  startDay(day: number, quiet = false): void {
    for (const o of this.orders) if (o.status === 'anfrage' && day > o.validUntil) o.status = 'verfallen';
    this.sendComplaints(day);
    if (quiet) return;
    const random = createRandom(this.seed + day * 977);
    // Die neue Art Auftrag kommt zuerst; sie zählt zu den Anfragen des Tages
    const first = this.firstFeatureOrder(day, random);
    const open = this.orders.filter((o) => o.status === 'anfrage').length;
    const wanted = 1 + (random() < 0.5 ? 1 : 0) + (this.reputation >= 2 && random() < 0.5 ? 1 : 0) - first;
    // Serienkunden fragen erst an, wenn die Werkstatt Serien kann
    const customers = CUSTOMERS.filter((c) => c.reputation <= this.reputation && (!c.seriesOnly || this.automation));
    for (let i = 0; i < Math.min(wanted, MAX_OPEN - open); i++) {
      // Ein neuer Kunde, der durch die Marktstellung dazukommt, meldet sich zuerst
      const fresh = customers.find((c) => c.reputation > 0 && !this.orders.some((o) => o.customerId === c.id));
      const customer = fresh ?? this.pickCustomer(random, customers);
      // Wer oft abgelehnt wird, fragt seltener an
      const refused = this.orders.filter((o) => o.customerId === customer.id && !o.replaces && (o.status === 'abgelehnt' || o.status === 'verfallen')).length;
      const done = this.orders.filter((o) => o.customerId === customer.id && (o.status === 'fertig' || o.status === 'geliefert')).length;
      if (refused > done + 3 && random() < 0.6) continue;
      const [lo, hi] = customer.levels;
      const level = lo + Math.floor(random() * (hi - lo + 1));
      const own = this.pickPart(random, customer, day);
      const partId = own && random() < 0.7 ? own : this.generatedFor(level, day, random);
      this.addInquiry(day, customer, partId, this.automation ? serialQuantity(random, customer) : handQuantity(random), random,fresh ? `${REFERRAL_TEXT}\n` : '');
    }
  }

  /**
   * Nach Kapitel 1: der erste Großauftrag. Von Hand ist er nicht zu schaffen; er ist der Anlass für
   * Halle, zweite Maschine und Stangenlader. Darum gilt die Anfrage länger und der Termin ist weit.
   */
  seriesInquiry(day: number): Order | null {
    const customer = findCustomer(SERIES_ORDER.customer);
    const part = findPart(SERIES_ORDER.part);
    if (!customer || !part || this.orders.some((o) => o.customerId === customer.id)) return null;
    const price = Math.round(estimatePrice(part, SERIES_ORDER.quantity) * SERIES_ORDER.priceShare * 20) / 20;
    const order = this.create({ customerId: customer.id, partId: part.id, quantity: SERIES_ORDER.quantity, price, createdDay: day, dueDay: day + SERIES_ORDER.days, rush: null });
    order.validUntil = day + SERIES_ORDER.valid;
    this.addMail(
      day,
      customer.name,
      `Anfrage Serie: ${SERIES_ORDER.quantity} Stk. ${part.name}, Zeichnung ${part.drawingNumber}`,
      `${customer.greetings[0]}\n\nWir suchen einen Zulieferer für ${SERIES_ORDER.quantity} Stück ${part.name} laut Zeichnung ${part.drawingNumber}, Werkstoff ${findMaterial(part.material)?.name ?? part.material}, Lieferung bis Tag ${day + SERIES_ORDER.days}. Ihr Angebot gilt bis Tag ${order.validUntil}; läuft das gut, kommen weitere Serien.\n\nMit freundlichen Grüßen\n${customer.contact}\n${customer.name} · ${customer.email}`,
      order.id,
    );
    return order;
  }

  /** Kunden, die sich lange nicht gemeldet haben, sind eher wieder dran; nie zweimal hintereinander derselbe */
  private pickCustomer(random: () => number, customers: readonly CustomerData[]): CustomerData {
    const asked = this.orders.filter((o) => !o.replaces);
    const last = asked.at(-1)?.customerId;
    const others = customers.filter((c) => c.id !== last);
    const pool = others.length > 0 ? others : customers;
    const weights = pool.map((c) => {
      const recent = asked.slice(-CUSTOMER_MEMORY).filter((o) => o.customerId === c.id).length;
      return 1 / (1 + 2 * recent);
    });
    let rest = random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < pool.length; i++) {
      rest -= weights[i]!;
      if (rest <= 0) return pool[i]!;
    }
    return pool.at(-1)!;
  }

  /** Teil des Kunden, das nicht gerade erst dran war; null = alle waren vor Kurzem dran */
  private pickPart(random: () => number, customer: CustomerData, day: number): string | null {
    const recent = new Set(this.orders.filter((o) => o.customerId === customer.id).slice(-Math.max(2, customer.parts.length - 1)).map((o) => o.partId));
    const open = new Set(this.active.map((o) => o.partId));
    const pool = customer.parts.filter((id) => !recent.has(id) && !open.has(id) && OrderBook.partAllowed(id, day));
    return pool.length > 0 ? pick(random, pool) : null;
  }

  private addInquiry(day: number, customer: CustomerData, partId: string, quantity: number, random: () => number, opening = ''): Order | null {
    const part = findPart(partId);
    if (!part) return null;
    const price = estimatePrice(part, quantity);
    const dueDay = day + 2 + Math.floor(random() * 2) + Math.floor(quantity / 3) + (part.setup2StockOutline ? 1 : 0);
    const rush = random() < 0.35 && dueDay - day >= 3 ? { day: dueDay - 2, bonus: 0.3 } : null;
    const order = this.create({ customerId: customer.id, partId, quantity, price, createdDay: day, dueDay, rush });
    const pieces = quantity === 1 ? 'ein Stück' : `${quantity} Stück`;
    this.addMail(
      day,
      customer.name,
      `Anfrage ${part.name}, Zeichnung ${part.drawingNumber}, ${quantity} Stk.`,
      `${opening}${pick(random, customer.greetings)}\n\nBitte um Fertigung von ${pieces} ${part.name} laut Zeichnung ${part.drawingNumber}, Werkstoff ${findMaterial(part.material)?.name ?? part.material}, Lieferung bis Tag ${dueDay}. Die Zeichnung hängt an.\n\nMit freundlichen Grüßen\n${customer.contact}\n${customer.name} · ${customer.email}`,
      order.id,
    );
    return order;
  }

  private create(data: Pick<Order, 'customerId' | 'partId' | 'quantity' | 'price' | 'createdDay' | 'dueDay' | 'rush'>): Order {
    const id = this.nextOrder++;
    const order: Order = {
      ...data, id, number: `A-${1000 + id}`, validUntil: data.createdDay + 1,
      status: 'anfrage', finishedDay: null, supply: null, machineId: null, begun: false, parts: [], half: [], scrap: 0,
    };
    this.orders.push(order);
    return order;
  }

  /** Am Morgen nach einer Lieferung mit schlechten Teilen: Reklamation, oft mit Nachbestellung */
  private sendComplaints(day: number): void {
    for (const o of this.orders.filter((x) => x.status === 'geliefert')) {
      const d = o.delivery;
      const customer = findCustomer(o.customerId);
      const part = findPart(o.partId);
      if (!d || d.answered || d.bad === 0 || d.day >= day || !customer || !part) continue;
      d.answered = true;
      const found = [...new Set(o.parts.flatMap((p) => p.issues?.map((i) => i.text) ?? []))].slice(0, 3);
      const opening = `Bei der Lieferung ${o.number} (${part.name}, Zeichnung ${part.drawingNumber}) ${d.bad === 1 ? 'war ein Teil' : `waren ${d.bad} Teile`} von ${o.parts.length} nicht in Ordnung.${found.map((t) => `\n– ${t}`).join('')}`;
      const closing = `Mit freundlichen Grüßen\n${customer.contact}\n${customer.name} · ${customer.email}`;
      if (createRandom(this.seed + o.id * 7919)() >= REPLACEMENT_CHANCE) {
        this.addMail(day, customer.name, `Reklamation ${o.number}`, `${opening}\n\nDiese Teile bezahlen wir nicht. Eine Nachlieferung brauchen wir nicht mehr.\n\n${closing}`, o.id);
        continue;
      }
      const dueDay = day + 2 + Math.floor(d.bad / 3) + (part.setup2StockOutline ? 1 : 0);
      const again = this.create({ customerId: o.customerId, partId: o.partId, quantity: d.bad, price: o.price, createdDay: day, dueDay, rush: null });
      again.replaces = o.id;
      this.addMail(day, customer.name, `Reklamation ${o.number}: Nachlieferung ${d.bad} Stk.`, `${opening}\n\nBitte um Nachlieferung von ${d.bad === 1 ? 'einem Stück' : `${d.bad} Stück`} zum gleichen Stückpreis bis Tag ${dueDay}.\n\n${closing}`, again.id);
    }
  }

  addMail(day: number, from: string, subject: string, text: string, orderId: number | null): void {
    this.mails.push({ id: this.nextMail++, day, from, subject, text, orderId, read: false });
    if (this.mails.length > 80) this.mails.splice(0, this.mails.length - 80);
  }

  accept(id: number): boolean {
    const order = this.find(id);
    if (order?.status !== 'anfrage') return false;
    order.status = 'angenommen';
    return true;
  }

  reject(id: number): boolean {
    const order = this.find(id);
    if (order?.status !== 'anfrage') return false;
    order.status = 'abgelehnt';
    return true;
  }

  /** Kurzer Stand für Quest und ERP */
  statusText(order: Order): string {
    switch (order.status) {
      case 'anfrage':
        return 'offen';
      case 'angenommen':
        return order.parts.length > 0 ? 'unterbrochen, nicht gebucht' : 'nicht gebucht';
      case 'maschine':
        return this.machineName(order.machineId) ?? 'Maschine';
      case 'fertig':
        return 'versandbereit';
      case 'geliefert':
        return 'geliefert';
      case 'abgelehnt':
        return 'abgesagt';
      default:
        return 'abgelaufen';
    }
  }
}
