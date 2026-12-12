import { formatMoney } from '../core/economy';
import { formatDecimal, parseDecimal } from '../core/decimal';
import { annuity } from '../core/finance';
import type { Game } from '../core/game';
import { AUTOMATION_TEASERS, BAR_LOADERS, PARTS_CATCHER } from '../data/automation';
import { BANK, LOAN_PRODUCTS, loanProduct, WORKDAYS_PER_YEAR, type LoanKind } from '../data/bank';
import { MACHINE_TEASERS, MARKET_MACHINES } from '../data/machines';
import { findMaterial } from '../data/materials';
import { PROPERTIES, PROPERTY_TEASERS } from '../data/properties';
import { PICKUP, SCRAP_DEALER } from '../data/scrap';
import { el } from './dom';
import { table, textInput, uiButton } from './warehouseViews';

/** Büro-PC: Hausbank, Immobilienmakler und Maschinenbörse; dazu das Fenster am Spänecontainer. */

type Act = (result: { ok: boolean; message: string }) => void;

export const EXPANSION_CSS = `
.pc-offer { margin:3px 0; padding:4px 6px; background:#f7f0df; border:1px solid #c9a36b; }
.pc-offer.special { background:#fff3c4; border:2px solid #e0a020; }
.pc-offer.locked { background:#ece8e0; border-color:#c9c2b4; color:#8a8378; }
.pc-offer h4 { margin:0 0 2px; font-size:10px; line-height:12px; }
.pc-offer .pc-row { margin-top:2px; }
.pc-plan { display:inline-block; margin:2px 6px 2px 0; vertical-align:middle; background:#d9d2c3; border:1px solid #6b5a44; }
.pc-plan i { display:block; background:#4f8f6b; }
.pc-compare td:first-child { color:#6b6358; }
.pc-compare td { white-space:normal; }
.pc-yes { color:#2f6b3a; font-weight:bold; }
.pc-no { color:#a3281a; }
`;

const euro = (v: number) => formatMoney(v);
const yesNo = (v: boolean) => el('span', v ? 'pc-yes' : 'pc-no', v ? 'ja' : 'nein');

// ------------------------------------------------------------------ Hausbank

/** Eingaben auf der Bankseite bleiben beim Neuzeichnen stehen */
const amounts = new Map<string, string>();

export function bankView(game: Game, act: Act): Node[] {
  const nodes: Node[] = [];
  const loans = game.loans;
  nodes.push(el('div', undefined, `Firmenkunde: ${game.company} · Kontostand ${euro(game.economy.balance)} · jeden Morgen gehen ab: ${euro(game.dailyCosts)} (Nebenkosten ${euro(game.property.dailyCost)} und Kreditraten)`));
  nodes.push(el('div', 'pc-sub', 'Ihre Kredite'));
  nodes.push(table(['Kredit', 'Zins', 'Restschuld', 'Rate je Arbeitstag', 'noch Raten', 'Sondertilgung'], loans.map((l) => {
    const key = `tilgen:${l.id}`;
    const input = textInput(amounts.get(key) ?? '1000', (v) => amounts.set(key, v), 50);
    const cell = el('span', 'pc-row nowrap');
    cell.append(input, uiButton('Tilgen', () => act(game.repayLoan(l.id, parseDecimal(amounts.get(key) ?? input.value) ?? Number.NaN))));
    return [loanProduct(l.kind).name, `${formatDecimal(l.rate * 100, 1)} %`, euro(l.rest), euro(l.daily), String(l.daysLeft), cell];
  }), 'Keine Kredite.'));
  nodes.push(el('div', 'pc-dim', `Raten werden jeden Arbeitstag um 6 Uhr abgebucht (${WORKDAYS_PER_YEAR} Arbeitstage im Jahr): Zinsen auf die Restschuld, der Rest tilgt. Sondertilgungen senken die Rate.`));
  nodes.push(el('div', 'pc-sub', 'Angebote für Ihre Werkstatt'));
  for (const product of LOAN_PRODUCTS) {
    const kind: LoanKind = product.kind;
    const special = kind === 'expansion';
    if (special && !game.expansion.offered) continue;
    const open = special ? game.expansionLoan : undefined;
    const box = el('div', special ? 'pc-offer special' : 'pc-offer');
    box.append(el('h4', undefined, `${special ? '★ Ihr persönliches Angebot: ' : ''}${product.name}`));
    const limit = special ? `Rahmen bis ${euro(product.max)}${open ? `, davon frei ${euro(game.creditLeft)}` : ''}` : `${euro(product.min)} bis ${euro(product.max)}`;
    box.append(el('div', undefined, `${formatDecimal(product.rate * 100, 1)} % Zins im Jahr · ${product.years} ${product.years === 1 ? 'Jahr' : 'Jahre'} Laufzeit · ${limit}`));
    box.append(el('div', 'pc-dim', `Für ${product.use}. Bedingung: ${product.condition}.`));
    const key = `kredit:${kind}`;
    const input = textInput(amounts.get(key) ?? String(special ? 20000 : Math.min(product.max, 5000)), () => {}, 70);
    const rate = el('span', 'pc-dim');
    const button = uiButton(open ? 'Im Rahmen abrufen' : 'Kredit aufnehmen', () => act(game.takeLoan(kind, parseDecimal(amounts.get(key) ?? input.value) ?? Number.NaN)), 'go');
    const problem = el('div', 'pc-bad');
    const update = () => {
      const value = parseDecimal(input.value) ?? Number.NaN;
      amounts.set(key, input.value);
      const why = game.loanProblem(kind, value);
      button.disabled = why !== null;
      problem.textContent = why ?? '';
      const days = open ? open.daysLeft : product.years * WORKDAYS_PER_YEAR;
      rate.textContent = Number.isFinite(value) && value > 0 ? `≈ ${euro(annuity((open?.rest ?? 0) + value, product.rate, days))} je Arbeitstag` : '';
    };
    input.addEventListener('input', update);
    const row = el('div', 'pc-row');
    row.append(input, el('span', 'pc-unit', '€'), button, rate);
    box.append(row, problem);
    update();
    nodes.push(box);
  }
  nodes.push(el('div', 'pc-dim', `${BANK.contact} · ${BANK.name}`));
  return nodes;
}

// ------------------------------------------------------------------ Immobilien

/** Kleiner Grundriss im richtigen Seitenverhältnis */
function plan(width: number, height: number, scale = 2.5): HTMLElement {
  const box = el('span', 'pc-plan');
  box.style.width = `${width * scale}px`;
  box.style.height = `${height * scale}px`;
  return box;
}

export function estateView(game: Game, act: Act): Node[] {
  const nodes: Node[] = [];
  const here = game.property;
  nodes.push(el('div', undefined, `Ihr Standort: ${here.name} · ${here.width} × ${here.height} Kacheln · Strom ${here.connectedKw} kW, davon belegt ${formatDecimal(game.usedKw, 1)} kW`));
  if (game.expansion.offered) nodes.push(el('div', 'pc-good', `Finanzierung über die ${BANK.name}: Das Expansionsdarlehen (1,9 %) zahlt den ganzen Kaufpreis, Ihr Geld bleibt für Material.`));
  nodes.push(el('div', 'pc-sub', 'Gewerbehallen im Angebot'));
  for (const p of PROPERTIES.filter((x) => x.price > 0)) {
    const box = el('div', p.id === here.id ? 'pc-offer special' : 'pc-offer');
    const head = el('h4');
    head.append(plan(p.width, p.height), document.createTextNode(`${p.name} · ${euro(p.price)}`));
    box.append(head);
    box.append(el('div', undefined, `${p.width} × ${p.height} Kacheln (Garage 10 × 8) · Strom ${p.connectedKw} kW · Nebenkosten ${euro(p.dailyCost)} je Arbeitstag · Baujahr ${p.year}`));
    box.append(el('div', 'pc-dim', p.description));
    const row = el('div', 'pc-row');
    if (p.id === here.id) row.append(el('b', 'pc-good', 'Gehört Ihnen'));
    else {
      const problem = game.propertyProblem(p.id);
      const financed = problem ? 0 : game.financing(p.price);
      const buy = uiButton(financed > 0 ? 'Mit Expansionsdarlehen kaufen' : 'Kaufen', () => act(game.buyProperty(p.id)), 'go');
      buy.disabled = problem !== null;
      buy.dataset.property = p.id;
      row.append(buy);
      if (problem) row.append(el('span', 'pc-bad', problem));
      else if (financed > 0) row.append(el('span', 'pc-dim', `${financed >= p.price ? 'ganz' : `${euro(financed)}`} aus dem Darlehen, Rate ≈ ${euro(annuity(financed + (game.expansionLoan?.rest ?? 0), loanProduct('expansion').rate, loanProduct('expansion').years * WORKDAYS_PER_YEAR))} je Tag`));
    }
    box.append(row);
    nodes.push(box);
  }
  nodes.push(el('div', 'pc-sub', 'Demnächst'));
  for (const t of PROPERTY_TEASERS) {
    const box = el('div', 'pc-offer locked');
    box.append(el('h4', undefined, `${t.name} · ${euro(t.price)}`), el('div', undefined, `${t.size} · ${t.locked}`));
    nodes.push(box);
  }
  nodes.push(el('div', 'pc-dim', `${BANK.estate}, ein Unternehmen der ${BANK.name}. Beim Kauf ziehen Sie gleich um; einrichten können Sie im Baumodus.`));
  return nodes;
}

// ------------------------------------------------------------------ Maschinenbörse

export type MarketTab = 'maschinen' | 'automation';

export function marketView(game: Game, tab: MarketTab, setTab: (tab: MarketTab) => void, act: Act): Node[] {
  const bar = el('div', 'pc-row');
  bar.append(uiButton('Drehmaschinen', () => setTab('maschinen'), tab === 'maschinen' ? 'on' : ''), uiButton('Automation', () => setTab('automation'), tab === 'automation' ? 'on' : ''));
  const own = game.machines.map((m) => `${m.label}${m.loaderId ? ' + Stangenlader' : ''}${m.catcher ? ' + Teilefänger' : ''}`).join(', ');
  const nodes: Node[] = [bar, el('div', 'pc-dim', `Ihre Maschinen: ${own} · Strom ${formatDecimal(game.usedKw, 1)} von ${game.property.connectedKw} kW belegt`)];
  return tab === 'maschinen' ? [...nodes, ...machineOffers(game, act)] : [...nodes, ...automationOffers(game, act)];
}

function machineOffers(game: Game, act: Act): Node[] {
  const m = MARKET_MACHINES;
  const row = (label: string, value: (x: (typeof m)[number]) => string | Node) => [label, ...m.map(value)];
  const buttons = m.map((x) => {
    const problem = game.machineProblem(x);
    const cell = el('div');
    const buy = uiButton('Kaufen', () => act(game.buyMachine(x.id)), 'go');
    buy.disabled = problem !== null;
    buy.dataset.machine = x.id;
    cell.append(buy);
    if (problem) cell.append(el('div', 'pc-bad', problem));
    return cell;
  });
  const compare = table(['', ...m.map((x) => x.shortName)], [
    row('Baujahr, Zustand', (x) => `${x.year}, ${Math.round(x.condition * 100)} %`),
    row('Drehdurchmesser × Länge', (x) => `Ø ${x.maxDiameter} × ${x.maxLength} mm`),
    row('Spindeldurchlass', (x) => `Ø ${x.spindleBore} mm`),
    row('Drehzahl, Leistung', (x) => `${x.maxRpm} 1/min, ${formatDecimal(x.powerKw, 1)} kW`),
    row('Revolver, Werkzeugwechsel', (x) => `${x.turretSlots} Plätze, ${formatDecimal(x.toolChangeSeconds, 1)} s`),
    row('Eilgang', (x) => `${x.rapidRate / 1000} m/min`),
    row('Futter', (x) => (x.chuck === 'hydraulik' ? 'Hydraulik' : 'von Hand')),
    row('Späneförderer', (x) => yesNo(x.chipConveyor)),
    row('Spänewanne', (x) => (x.chipConveyor ? '–' : `${x.chipPan} kg`)),
    row('Stangenlader-Schnittstelle', (x) => yesNo(x.barFeederReady)),
    row('Strom, Stellfläche', (x) => `${x.connectedKw} kW, ${x.tiles.width} × ${x.tiles.height} Kacheln`),
    row('Preis', (x) => el('b', undefined, euro(x.price))),
    ['', ...buttons],
  ], '');
  compare.classList.add('pc-compare');
  const notes = m.map((x) => el('div', 'pc-dim', `${x.shortName}: ${x.description}`));
  const teasers = MACHINE_TEASERS.map((t) => {
    const box = el('div', 'pc-offer locked');
    box.append(el('h4', undefined, `${t.name} · ${euro(t.price)}`), el('div', undefined, `${t.features}, ${t.size} · ${t.locked}`));
    return box;
  });
  return [el('div', 'pc-sub', 'Gebrauchtmaschinen'), compare, ...notes, el('div', 'pc-dim', 'Mit jeder Maschine kommt die Grundausstattung an Werkzeugen (Schrupper, Schlichter, Abstecher, Bohrer). Vermessen musst du sie selbst.'), el('div', 'pc-sub', 'Neumaschinen'), ...teasers];
}

function automationOffers(game: Game, act: Act): Node[] {
  const ready = game.machines.filter((m) => m.data.barFeederReady);
  const nodes: Node[] = [el('div', 'pc-sub', 'Stangenlader')];
  const l = BAR_LOADERS;
  const row = (label: string, value: (x: (typeof l)[number]) => string | Node) => [label, ...l.map(value)];
  const buyCells = l.map((x) => {
    const cell = el('div');
    if (ready.length === 0) cell.append(el('div', 'pc-dim', 'Keine Maschine mit Schnittstelle'));
    for (const m of ready) {
      const problem = game.loaderProblem(x.id, m.id);
      const buy = uiButton(`An ${m.label}`, () => act(game.buyLoader(x.id, m.id)), 'go');
      buy.disabled = problem !== null;
      buy.dataset.loader = x.id;
      buy.title = problem ?? '';
      cell.append(buy);
      if (problem && m.loaderId === null) cell.append(el('div', 'pc-bad', problem));
    }
    return cell;
  });
  const compare = table(['', ...l.map((x) => x.name)], [
    row('Stangen-Ø', (x) => `${x.minDiameter} bis ${x.maxDiameter} mm`),
    row('Stangenlänge', (x) => `bis ${formatDecimal(x.barLength / 1000, 1)} m`),
    row('Magazin', (x) => `${x.magazine} Stangen`),
    row('Nachschieben', (x) => `${x.feedSeconds} s je Teil`),
    row('Stangenwechsel', (x) => `${x.changeSeconds} s`),
    row('Platz links der Maschine', (x) => `${x.width} Kacheln`),
    row('Preis', (x) => el('b', undefined, euro(x.price))),
    ['', ...buyCells],
  ], '');
  compare.classList.add('pc-compare');
  nodes.push(compare, ...l.map((x) => el('div', 'pc-dim', `${x.name}: ${x.description}`)));
  // Teilefänger als Zubehör
  const catcher = el('div', 'pc-offer');
  catcher.append(el('h4', undefined, `Zubehör: ${PARTS_CATCHER.name} · ${euro(PARTS_CATCHER.price)}`), el('div', 'pc-dim', PARTS_CATCHER.description));
  const crow = el('div', 'pc-row');
  for (const m of game.machines) {
    const problem = game.catcherProblem(m.id);
    if (m.catcher) {
      crow.append(el('span', 'pc-good', `${m.label}: eingebaut`));
      continue;
    }
    const buy = uiButton(`In ${m.label}`, () => act(game.buyCatcher(m.id)), 'go');
    buy.disabled = problem !== null;
    buy.dataset.catcher = m.id;
    buy.title = problem ?? '';
    crow.append(buy);
  }
  catcher.append(crow);
  nodes.push(catcher, el('div', 'pc-dim', 'Für die Serie braucht eine Maschine beides: Der Lader schiebt nach dem Abstich die Stange nach, der Fänger fängt das Teil. Ohne Späneförderer läuft eine Serie nur tagsüber.'));
  nodes.push(el('div', 'pc-sub', 'Demnächst'));
  for (const t of AUTOMATION_TEASERS) {
    const box = el('div', 'pc-offer locked');
    box.append(el('h4', undefined, `${t.name} · ${euro(t.price)}`), el('div', undefined, `${t.use} · ${t.locked}`));
    nodes.push(box);
  }
  return nodes;
}

// ------------------------------------------------------------------ Spänecontainer

export function scrapView(game: Game, act: Act): HTMLElement {
  const box = el('div');
  const yard = game.scrap;
  const rows = yard.rows().map((r) => [findMaterial(r.materialId)?.name ?? r.materialId, `${formatDecimal(r.chips, 1)} kg`, `${formatDecimal(r.scrap, 1)} kg`, euro(r.value)]);
  box.append(el('div', 'pc-sub', 'Spänecontainer und Schrottkiste'), table(['Werkstoff', 'Späne', 'Schrott', 'Wert'], rows, 'Leer.'));
  box.append(el('div', 'pc-dim', `Wert zusammen ${euro(yard.value)} · ${SCRAP_DEALER} holt für ${euro(PICKUP.fee)} Pauschale ab. Sortenrein bringt mehr: Messing ist viel mehr wert als Stahl. Bisher verkauft: ${euro(yard.sold)}.`));
  box.append(el('div', 'pc-sub', 'Spänewannen der Maschinen'));
  for (const m of game.machines) {
    const s = m.session;
    const text = m.data.chipConveyor ? 'Späneförderer: läuft von selbst in den Container' : `${formatDecimal(s.chipKg, 1)} von ${m.data.chipPan} kg${s.chipsFull ? ' – voll, die Maschine startet nicht mehr' : ''}`;
    const line = el('div', 'ws-row');
    line.append(el('span', undefined, m.label), el('b', s.chipsFull ? 'pc-bad' : undefined, text));
    box.append(line);
  }
  const buttons = el('div', 'pc-row');
  buttons.style.marginTop = '4px';
  const empty = uiButton('Spänewannen leeren', () => act(game.emptyChipPans()), 'go');
  empty.disabled = !game.machines.some((m) => m.session.chipKg > 0.0005);
  const sell = uiButton(`An ${SCRAP_DEALER} verkaufen`, () => act(game.sellScrap()), 'go');
  sell.disabled = yard.value <= PICKUP.fee;
  buttons.append(empty, sell);
  box.append(buttons);
  return box;
}
