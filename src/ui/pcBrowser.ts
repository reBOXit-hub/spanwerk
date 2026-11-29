import { PALETTE as P } from '../art/palette';
import { formatMoney } from '../core/economy';
import { formatDecimal, parseDecimal } from '../core/decimal';
import type { Game } from '../core/game';
import { matchesMaterial, type MaterialQuery } from '../core/materialStore';
import { findMaterial, MATERIALS } from '../data/materials';
import { BAR_LENGTH, DELIVERIES, DIAMETERS, MATERIAL_PRICES, type DeliveryMode } from '../data/prices';
import { TOOL_PRODUCTS, type ToolCategory } from '../data/toolShop';
import { el } from './dom';
import { allPlateTypes, field, materialView, selectInput, table, textInput, toolView, uiButton } from './warehouseViews';

/** Büro-PC: ein kleiner Browser mit Händlern, Postfach und Lagersystem. */

export const PC_CSS = `
.pc-browser { position:absolute; left:14px; top:24px; width:612px; height:330px; display:flex; flex-direction:column; pointer-events:auto;
  color:${P.night}; background:${P.white}; border:3px solid ${P.machineGrey}; box-shadow:0 0 0 2px ${P.night}; }
.pc-tabs { flex:none; display:flex; gap:2px; padding:3px 3px 0; background:${P.machineGrey}; }
.pc-tab { font:inherit; font-size:8px; line-height:10px; padding:2px 6px; color:${P.white}; background:#3d454c; border:0; cursor:pointer; white-space:nowrap; }
.pc-tab:hover { background:${P.concrete}; }
.pc-tab.on { color:${P.night}; background:${P.white}; font-weight:bold; }
.pc-close { margin-left:auto; color:${P.white}; background:${P.alarm}; font-weight:bold; }
.pc-address { flex:none; display:flex; gap:6px; padding:2px 6px; background:${P.concreteLight}; border-bottom:1px solid ${P.concrete}; }
.pc-address span { flex:1; padding:0 4px; background:${P.white}; color:${P.machineGrey}; }
.pc-page { flex:1; min-height:0; overflow-y:auto; padding:6px 8px; scrollbar-width:thin; }
.pc-head { display:flex; justify-content:space-between; align-items:baseline; margin:-6px -8px 6px; padding:4px 8px; color:${P.white}; }
.pc-head b { font-size:12px; line-height:14px; }
.pc-row { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.pc-field { display:flex; gap:4px; align-items:center; margin:1px 0; }
.pc-form .pc-field > span:first-child { width:64px; }
.pc-unit, .pc-dim { color:${P.machineGrey}; }
.pc-input { font:inherit; font-size:8px; line-height:10px; height:14px; padding:0 3px; color:${P.night}; background:${P.white}; border:1px solid ${P.machineGrey}; border-radius:0; outline:none; }
.pc-input:focus { border-color:${P.woodDark}; background:#fff7d6; }
.pc-table { width:100%; border-collapse:collapse; margin:3px 0; }
.pc-table th { text-align:left; color:${P.machineGrey}; font-weight:normal; border-bottom:1px solid ${P.machineGrey}; padding:1px 4px; }
.pc-table td { padding:1px 4px; border-bottom:1px dotted ${P.concreteLight}; white-space:nowrap; }
.pc-table tr:hover td { background:#efe8d8; }
.pc-sub { margin-top:6px; font-weight:bold; border-bottom:1px solid ${P.machineGrey}; }
.pc-empty { padding:6px; color:${P.machineGrey}; }
.pc-good, .pc-bad { padding:1px 4px; }
.pc-good { color:${P.greenDark}; font-weight:bold; }
.pc-bad { color:#a3281a; font-weight:bold; }
.pc-card { margin:3px 0; padding:4px 6px; background:#f7f0df; border:1px solid ${P.woodLight}; }
.pc-cols { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
.pc-sum { font-size:12px; line-height:15px; font-weight:bold; }
.pc-page .ws-btn, .ws-window .ws-btn { border-color:${P.machineGrey}; }
.ws-btn.go { background:${P.ok}; }
.ws-btn:disabled { color:${P.concrete}; background:#ddd6ca; cursor:default; }
.pc-locked td { color:${P.concrete}; }
.ws-window.wide { left:80px; top:60px; width:480px; }
.ws-window.wide .ws-window-body { max-height:220px; overflow-y:auto; scrollbar-width:thin; }
`;

type Site = 'post' | 'material' | 'werkzeug' | 'erp' | 'maschinen' | 'arbeit';

const SITES: readonly { id: Site; tab: string; url: string; title: string; slogan: string; color: string }[] = [
  { id: 'post', tab: 'Postfach', url: 'post.garagenwerkstatt.example', title: 'Postfach', slogan: '', color: '#3b5f8c' },
  { id: 'erp', tab: 'ERP / Lager', url: 'erp.garagenwerkstatt.example', title: 'ERP', slogan: 'Aufträge, Lager und Konto', color: P.greenDark },
  { id: 'material', tab: 'Stahlkontor Eisenmann', url: 'www.stahlkontor-eisenmann.example', title: 'Stahlkontor Eisenmann', slogan: 'Rundstahl, Alu, Messing. Auf Wunsch gesägt.', color: '#5c6670' },
  { id: 'werkzeug', tab: 'Schneidwerk Kuhn', url: 'www.schneidwerk-kuhn.example', title: 'Schneidwerk Kuhn', slogan: 'Werkzeuge, die Span halten.', color: '#8c3f3a' },
  { id: 'maschinen', tab: 'Maschinenhändler', url: 'www.gebrauchtmaschinen.example', title: 'Maschinenhändler', slogan: '', color: '#4a2f1d' },
  { id: 'arbeit', tab: 'Arbeitsagentur', url: 'www.fachkraefte-vermittlung.example', title: 'Arbeitsagentur', slogan: '', color: '#4a2f1d' },
];

export interface PcHost {
  close(): void;
  /** Geld, Zeit oder Lager haben sich geändert */
  changed(): void;
}

export class PcBrowser {
  readonly element = el('div', 'pc-browser');
  private site: Site = 'erp';
  private erpTab: 'material' | 'werkzeuge' | 'konto' = 'material';
  private note: { text: string; ok: boolean } | null = null;
  private query: MaterialQuery = { materialId: '11SMnPb30', diameter: 25, length: BAR_LENGTH, count: 1, mode: 'morgen' };
  private lengthText = String(BAR_LENGTH);
  private countText = '1';
  private materialSearch = '';
  private category: ToolCategory = 'Drehen außen';

  constructor(
    private readonly game: Game,
    private readonly host: PcHost,
  ) {
    this.render();
  }

  private go(site: Site): void {
    this.site = site;
    this.note = null;
    this.render();
  }

  private act(result: { ok: boolean; message: string }): void {
    this.note = { text: result.message, ok: result.ok };
    this.host.changed();
    this.render();
  }

  private render(): void {
    const old = this.element.querySelector('.pc-page');
    const keep = old?.getAttribute('data-site') === this.site ? (old as HTMLElement).scrollTop : 0;
    const info = SITES.find((s) => s.id === this.site)!;
    const tabs = el('div', 'pc-tabs');
    for (const s of SITES) {
      const b = el('button', s.id === this.site ? 'pc-tab on' : 'pc-tab', s.tab);
      b.type = 'button';
      b.addEventListener('click', () => this.go(s.id));
      tabs.append(b);
    }
    const close = el('button', 'pc-tab pc-close', 'X');
    close.type = 'button';
    close.title = 'PC verlassen (Esc)';
    close.addEventListener('click', () => this.host.close());
    tabs.append(close);

    const address = el('div', 'pc-address');
    address.append(el('span', undefined, `https://${info.url}`), el('b', undefined, formatMoney(this.game.economy.balance)));

    const page = el('div', 'pc-page');
    page.dataset.site = this.site;
    const head = el('div', 'pc-head');
    head.style.background = info.color;
    head.append(el('b', undefined, info.title), el('span', undefined, info.slogan));
    page.append(head);
    if (this.note) page.append(el('div', this.note.ok ? 'pc-good' : 'pc-bad', this.note.text));
    page.append(...this.content());
    this.element.replaceChildren(tabs, address, page);
    page.scrollTop = keep;
  }

  private content(): Node[] {
    switch (this.site) {
      case 'post':
        return [el('div', 'pc-empty', 'Keine neuen Nachrichten. Anfragen von Kunden kommen mit dem nächsten Bauschritt.')];
      case 'erp':
        return this.erp();
      case 'material':
        return this.materialShop();
      case 'werkzeug':
        return this.toolShop();
      case 'maschinen':
        return [el('div', 'pc-empty', 'Wir öffnen, sobald deine Garage Platz für eine zweite Maschine hat.')];
      default:
        return [el('div', 'pc-empty', 'Fachkräfte vermitteln wir, sobald deine Werkstatt wächst.')];
    }
  }

  // ------------------------------------------------------------ ERP

  private erp(): Node[] {
    const bar = el('div', 'pc-row');
    for (const [id, label] of [['material', 'Material'], ['werkzeuge', 'Werkzeuge'], ['konto', 'Konto']] as const) {
      bar.append(uiButton(label, () => {
        this.erpTab = id;
        this.note = null;
        this.render();
      }, this.erpTab === id ? 'on' : ''));
    }
    if (this.erpTab === 'werkzeuge') return [bar, toolView(this.game)];
    if (this.erpTab === 'konto') {
      const entries = [...this.game.economy.entries].reverse();
      return [bar, table(['Tag', 'Buchung', 'Betrag'], entries.map((e) => [`Tag ${e.day}`, e.label, el('span', e.amount < 0 ? 'pc-bad' : 'pc-good', formatMoney(e.amount))]), 'Noch keine Buchungen.')];
    }
    return [bar, materialView(this.game, { buy: (materialId, diameter) => this.buyMaterial(materialId, diameter), changed: () => this.host.changed() }), this.catalog()];
  }

  /** Alle Werkstoffe, auch ohne Bestand, mit Link zum Händler */
  private catalog(): HTMLElement {
    const box = el('div');
    const list = el('div');
    const draw = () => {
      const found = MATERIALS.filter((m) => matchesMaterial(m.id, null, this.materialSearch.replace(/\b\d{1,3}\b/g, '')));
      list.replaceChildren(table(['Werkstoff', 'Nummer', 'Gruppe', 'Zerspanbarkeit', 'Stück', 'Gesamtlänge', ''], found.map((m) => {
        const items = this.game.materials.items.filter((i) => i.materialId === m.id);
        const pieces = items.reduce((n, i) => n + i.count, 0);
        const total = items.reduce((n, i) => n + i.count * i.length, 0);
        return [m.name, m.number, m.group, m.machinability, String(pieces), pieces > 0 ? `${formatDecimal(total / 1000, 2)} m` : '–', uiButton('Kaufen', () => this.buyMaterial(m.id, this.query.diameter))];
      }), 'Kein Werkstoff gefunden.'));
    };
    const input = textInput(this.materialSearch, (v) => {
      this.materialSearch = v;
      draw();
    }, 140);
    input.placeholder = 'Name, Nummer oder Gruppe';
    box.append(el('div', 'pc-sub', 'Alle Werkstoffe'), field('Suchen', input), list);
    draw();
    return box;
  }

  private buyMaterial(materialId: string, diameter: number): void {
    this.query = { ...this.query, materialId, diameter };
    this.go('material');
  }

  // ------------------------------------------------------------ Materialhändler

  private materialShop(): Node[] {
    const q = this.query;
    const form = el('div', 'pc-form');
    const result = el('div', 'pc-card');
    const buy = uiButton('Bestellen', () => {
      this.act(this.game.buyMaterial(this.query));
    }, 'go');
    const update = () => {
      this.query.length = parseDecimal(this.lengthText) ?? Number.NaN;
      this.query.count = parseDecimal(this.countText) ?? Number.NaN;
      const offer = this.game.materials.offer(this.query);
      const enough = this.game.economy.canAfford(offer.total);
      buy.disabled = offer.problem !== null || !enough;
      const problem = offer.problem ?? (enough ? null : 'Dafür reicht das Geld nicht.');
      result.replaceChildren(
        el('div', undefined, `${formatDecimal(offer.kgEach, 2)} kg je Stück · ${formatDecimal(offer.kgTotal, 2)} kg gesamt · ${formatMoney(MATERIAL_PRICES[q.materialId] ?? 0)} je kg`),
        el('div', undefined, `${formatMoney(offer.priceEach)} je Stück`),
        el('div', 'pc-sum', formatMoney(offer.total)),
        ...(problem ? [el('div', 'pc-bad', problem)] : []),
        buy,
      );
    };
    const redraw = () => this.render();
    form.append(
      field('Werkstoff', selectInput(MATERIALS.map((m) => [m.id, `${m.name} (${m.group})`] as const), q.materialId, (v) => { q.materialId = v; redraw(); })),
      field('Durchmesser', selectInput(DIAMETERS.map((d) => [String(d), `Ø ${d}`] as const), String(q.diameter), (v) => { q.diameter = Number(v); redraw(); }), 'mm'),
    );
    const length = el('div', 'pc-row');
    length.append(field('Länge', textInput(this.lengthText, (v) => { this.lengthText = v; update(); }, 50), 'mm'));
    for (const l of [BAR_LENGTH, 1000, 50]) {
      length.append(uiButton(l >= 1000 ? `${l / 1000} m` : `${l} mm`, () => { this.lengthText = String(l); redraw(); }));
    }
    form.append(
      length,
      field('Stück', textInput(this.countText, (v) => { this.countText = v; update(); }, 40)),
      field('Lieferung', selectInput(Object.entries(DELIVERIES).map(([id, d]) => [id, d.label] as const), q.mode, (v) => { q.mode = v as DeliveryMode; redraw(); })),
    );
    const m = findMaterial(q.materialId)!;
    const stock = this.game.materials.items.filter((i) => i.materialId === q.materialId && i.diameter === q.diameter);
    const right = el('div');
    right.append(result, el('div', 'pc-dim', `Auf Lager: ${stock.length === 0 ? 'nichts davon' : stock.map((i) => `${i.count} × ${i.length} mm`).join(', ')}`));
    const left = el('div');
    left.append(form, el('div', 'pc-dim', `${m.name} (${m.number}): ${m.machinability} zerspanbar, ${m.note}.`));
    const cols = el('div', 'pc-cols');
    cols.append(left, right);
    update();
    return [cols];
  }

  // ------------------------------------------------------------ Werkzeughändler

  private toolShop(): Node[] {
    const bar = el('div', 'pc-row');
    const categories = [...new Set(TOOL_PRODUCTS.map((p) => p.category))];
    for (const c of categories) {
      bar.append(uiButton(c, () => {
        this.category = c;
        this.note = null;
        this.render();
      }, this.category === c ? 'on' : ''));
    }
    const owned = this.game.session.toolTable.tools;
    const rows = TOOL_PRODUCTS.filter((p) => p.category === this.category).map((p) => {
      const count = owned.filter((t) => t.id === p.id || t.id.startsWith(`${p.id.slice(0, 14)}_`) && /_[B-H]$/.test(t.id)).length;
      if (p.locked) return [el('span', 'pc-dim', p.label), el('span', 'pc-dim', p.locked), formatMoney(p.price), count ? `${count} vorhanden` : '', ''];
      const buy = uiButton('Kaufen', () => this.act(this.game.buyTool(p.id)), 'go');
      buy.disabled = !this.game.economy.canAfford(p.price);
      return [p.label, p.use, formatMoney(p.price), count ? `${count} vorhanden` : '', buy];
    });
    const nodes: Node[] = [bar, table(['Artikel', 'Einsatz', 'Preis', '', ''], rows, '')];
    if (this.category === 'Drehen außen' || this.category === 'Stechen') {
      const prefix = this.category === 'Stechen' ? 'stech' : 'wsp';
      const types = allPlateTypes(this.game).filter((t) => t.key.startsWith(prefix));
      nodes.push(el('div', 'pc-sub', 'Ersatzplatten'), table(['Platte', 'Preis', 'Im Lager', ''], types.map((t) => {
        const buttons = el('span', 'pc-row');
        for (const n of [1, 5]) {
          const b = uiButton(`${n} kaufen`, () => this.act(this.game.buyPlates(t, n)), 'go');
          b.disabled = !this.game.economy.canAfford(t.price * n);
          buttons.append(b);
        }
        return [t.label, formatMoney(t.price), `${this.game.plateCount(t.key)} Stück`, buttons];
      }), ''));
    }
    return nodes;
  }
}
