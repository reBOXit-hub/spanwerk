import { PALETTE as P } from '../art/palette';
import { allowanceHint, featureAt, gaugeText, measureFeature, type PartInspection, type ProtocolRow } from '../cnc/inspection';
import { formatDecimal } from '../core/decimal';
import type { PartDefinition } from '../data/parts';
import { el } from './dom';
import { FONT } from './theme';
import { MACHINE_LAYOUT } from './machineStyles';

/**
 * Messplatz: Das fertige Teil liegt auf der Werkbank. Ein Klick auf ein Merkmal setzt
 * den Messschieber an und schreibt den Wert ins Prüfprotokoll.
 */

const NS = 'http://www.w3.org/2000/svg';
const WIDTH = MACHINE_LAYOUT.window.width;
const HEIGHT = MACHINE_LAYOUT.window.height;

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export const STATUS_TEXT: Record<string, string> = {
  passend: 'OK',
  uebermass: 'zu groß',
  untermaß: 'zu klein',
  'nicht messbar': 'fehlt',
};

export class InspectionBench {
  readonly element: HTMLDivElement;
  selected: ProtocolRow | null = null;
  private readonly svg: SVGSVGElement;
  private readonly scale: number;
  private readonly left: number;
  private readonly axisY = 104;
  private note = 'Klick auf eine Nummer, ein Merkmal am Teil oder eine Zeile im Protokoll.';
  private hover: string | null = null;

  constructor(
    private readonly inspection: PartInspection,
    private readonly part: PartDefinition,
    private readonly onMeasured: (row: ProtocolRow, first: boolean) => void,
  ) {
    const { stock } = inspection;
    const back = stock.materialBack() ?? stock.zStart;
    const length = Math.max(1, -back);
    const maxR = Math.max(1, stock.maxRadius());
    this.scale = Math.max(1, Math.floor(Math.min((WIDTH - 130) / length, 84 / (2 * maxR))));
    this.left = Math.round((WIDTH - length * this.scale) / 2 - back * this.scale);
    this.element = el('div', 'mc-bench');
    this.svg = node('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img', 'aria-label': 'Messplatz mit Teil und Messschieber' });
    this.element.append(el('div', 'mc-bench-title', `Messplatz · Teil ${inspection.nr} · ${part.name}${inspection.side === 2 ? ' · 2. Spannung' : ''}`), this.svg);
    this.render();
  }

  private x(z: number): number {
    return this.left + z * this.scale;
  }

  private y(r: number): number {
    return this.axisY - r * this.scale;
  }

  private measureAt(event: MouseEvent): void {
    const rect = this.svg.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const py = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    const z = (px - this.left) / this.scale;
    const r = (this.axisY - py) / this.scale;
    const id = featureAt(this.inspection, z, r);
    if (!id) {
      this.note = 'Für diese Stelle gibt es kein Prüfmaß auf der Zeichnung.';
      this.selected = null;
      this.render();
      return;
    }
    this.measure(id);
  }

  /** Das nächste noch offene Maß, sonst das nächste in der Liste */
  measureNext(): void {
    const rows = this.inspection.rows;
    if (rows.length === 0) return;
    const now = this.selected ? rows.indexOf(this.selected) : -1;
    const order = rows.map((_, i) => rows[(now + 1 + i) % rows.length]!);
    this.measure((order.find((r) => r.status === null) ?? order[0]!).dimension.id);
  }

  /** Wo am Teil sitzt das Merkmal? (z, r) */
  private anchor(row: ProtocolRow): { z: number; r: number; below: boolean } {
    const { stock } = this.inspection;
    const back = stock.faceBack() ?? 0;
    const d = row.dimension;
    const radius = (z: number) => stock.outerRadiusAt(Math.min(-0.05, Math.max(back + 0.05, z))) ?? stock.maxRadius();
    if (d.kind === 'length') {
      const total = (d.zTo ?? back) <= back + 1.2 && (d.zFrom ?? 0) > -0.01;
      const z = total ? back : (d.zFrom ?? 0) < -0.01 && (d.zTo ?? 0) <= back + 1.2 ? d.zFrom! : (d.zTo ?? back);
      return { z, r: radius(z + 0.1), below: true };
    }
    const z = d.z ?? back / 2;
    return { z, r: radius(z), below: false };
  }

  /** Nummerierte Ballons: oben Durchmesser, Fasen und Einstiche, unten Längen */
  private drawBalloons(): void {
    const { rows } = this.inspection;
    const items = rows.map((row, index) => ({ row, index, a: this.anchor(row) }));
    for (const below of [false, true]) {
      const list = items.filter((i) => i.a.below === below).sort((p, q) => p.a.z - q.a.z);
      const spread = this.spread(list.map((i) => this.x(i.a.z)), 20);
      const y = below ? Math.min(HEIGHT - 12, this.y(-this.inspection.stock.maxRadius()) + 20) : Math.max(44, this.y(this.inspection.stock.maxRadius()) - 20);
      list.forEach((item, k) => {
        const { row, index, a } = item;
        const x = spread[k]!;
        const on = this.selected === row;
        const hot = this.hover === row.dimension.id;
        const done = row.status !== null;
        const color = done ? (row.status === 'passend' ? P.ok : P.alarm) : P.warnYellow;
        const group = node('g', { class: 'mc-balloon', style: 'cursor:pointer' });
        group.append(node('line', { x1: r1(x), y1: y, x2: r1(this.x(a.z)), y2: r1(this.y(below ? -a.r : a.r)), stroke: color, 'stroke-width': on || hot ? 1.5 : 0.8 }));
        group.append(node('circle', { cx: r1(this.x(a.z)), cy: r1(this.y(below ? -a.r : a.r)), r: 1.8, fill: color }));
        // große unsichtbare Trefferfläche
        group.append(node('circle', { cx: r1(x), cy: y, r: 11, fill: '#000', 'fill-opacity': 0.001 }));
        group.append(node('circle', { cx: r1(x), cy: y, r: on || hot ? 8.5 : 7.5, fill: on ? P.white : P.night, stroke: color, 'stroke-width': 1.6 }));
        group.append(node('text', { x: r1(x), y: y + 3, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 9, 'font-weight': 'bold', fill: on ? P.night : color }, String(index + 1)));
        group.addEventListener('click', (event) => {
          event.stopPropagation();
          this.measure(row.dimension.id);
        });
        group.addEventListener('mouseenter', () => {
          if (this.hover === row.dimension.id) return;
          this.hover = row.dimension.id;
          this.note = row.dimension.kind === 'length' ? `${index + 1}: Länge ${row.dimension.label}` : `${index + 1}: ${row.dimension.label}`;
          this.render();
        });
        this.svg.append(group);
      });
    }
  }

  /** x-Lagen auf Mindestabstand auseinanderschieben, Reihenfolge bleibt */
  private spread(xs: number[], gap: number): number[] {
    const out = [...xs];
    for (let pass = 0; pass < 20; pass++) {
      for (let i = 1; i < out.length; i++) {
        const d = out[i]! - out[i - 1]!;
        if (d >= gap) continue;
        out[i - 1]! -= (gap - d) / 2;
        out[i]! += (gap - d) / 2;
      }
    }
    return out.map((x) => Math.min(WIDTH - 12, Math.max(12, x)));
  }

  measure(id: string): void {
    const before = this.inspection.rows.find((row) => row.dimension.id === id);
    const first = before?.status === null;
    const row = measureFeature(this.inspection, this.part, id);
    if (!row) return;
    this.selected = row;
    this.note = '';
    this.hover = null;
    this.onMeasured(row, first);
    this.render();
  }

  render(): void {
    const { stock } = this.inspection;
    const svg = this.svg;
    svg.replaceChildren();
    // Werkbank: Bretter
    for (let y = 0; y < HEIGHT; y += 42) {
      svg.append(node('rect', { x: 0, y, width: WIDTH, height: 41, fill: y % 84 === 0 ? P.wood : '#744a2a' }));
      svg.append(node('rect', { x: 0, y: y + 41, width: WIDTH, height: 1, fill: P.woodDark }));
    }
    svg.append(node('ellipse', { cx: this.x(-(-(stock.materialBack() ?? 0)) / 2), cy: this.y(-stock.maxRadius()) + 4, rx: 90, ry: 5, fill: P.woodDark, opacity: 0.7 }));

    // Teil als schattierter Zylinder aus dem wirklichen Profil
    const group = node('g', { class: 'mc-part' });
    const back = stock.materialBack() ?? stock.zStart;
    const step = Math.max(stock.dz, 0.5 / this.scale);
    const outline: { z: number; r: number }[] = [];
    for (let z = back + stock.dz / 2; z < 0; z += step) outline.push({ z, r: stock.outerRadiusAt(z) ?? 0 });
    const lastR = stock.outerRadiusAt(-stock.dz / 2) ?? outline.at(-1)?.r ?? 0;
    outline.push({ z: 0, r: lastR });
    outline.unshift({ z: back, r: outline[0]?.r ?? 0 });
    const bands: readonly (readonly [number, number, string])[] = [
      [1, -1, '#5b6c80'],
      [1, -0.5, P.steel],
      [0.75, 0.35, P.steelLight],
      [-0.1, -0.5, '#7f93a8'],
    ];
    for (const [a, b, color] of bands) {
      const points = [
        ...outline.map((p) => `${r1(this.x(p.z))},${r1(this.y(p.r * a))}`),
        ...outline.slice().reverse().map((p) => `${r1(this.x(p.z))},${r1(this.y(p.r * b))}`),
      ];
      group.append(node('polygon', { points: points.join(' '), fill: color }));
    }
    group.append(node('rect', { x: this.x(0) - 2, y: this.y(lastR), width: 2, height: 2 * lastR * this.scale, fill: P.white, opacity: 0.6 }));
    // Bohrung: unten aufgeschnitten gezeigt, damit man hineinsieht
    const bore = outline.map((p) => ({ z: p.z, r: stock.innerRadiusAt(Math.min(-stock.dz / 2, Math.max(back + stock.dz / 2, p.z))) ?? 0 }));
    if (bore.some((p) => p.r > 0.2)) {
      const cut = [
        ...outline.map((p) => `${r1(this.x(p.z))},${r1(this.y(-p.r))}`),
        ...outline.slice().reverse().map((p) => `${r1(this.x(p.z))},${r1(this.axisY)}`),
      ];
      group.append(node('polygon', { points: cut.join(' '), fill: '#8496a8' }));
      const hole = [
        ...bore.map((p) => `${r1(this.x(p.z))},${r1(this.y(-p.r))}`),
        ...bore.slice().reverse().map((p) => `${r1(this.x(p.z))},${r1(this.y(p.r))}`),
      ];
      group.append(node('polygon', { points: hole.join(' '), fill: '#20262c' }));
    }
    svg.append(group);
    svg.style.cursor = 'crosshair';
    svg.onclick = (event) => this.measureAt(event);

    if (stock.nub('hinten') > 0) {
      const x = this.x(stock.materialBack() ?? 0);
      svg.append(node('line', { x1: r1(x - 22), y1: this.axisY - 14, x2: r1(x), y2: this.axisY, stroke: P.white, 'stroke-width': 0.8 }));
      svg.append(node('text', { x: r1(x - 24), y: this.axisY - 15, 'text-anchor': 'end', 'font-family': FONT, 'font-size': 8.5, fill: P.white }, 'Butzen'));
    }
    this.drawCaliper();
    this.drawBalloons();
    if (this.note) svg.append(node('text', { x: WIDTH / 2, y: 28, 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 9, fill: P.white }, this.note));
  }

  /** Messschieber mit Digitalanzeige, am gewählten Merkmal angesetzt */
  private drawCaliper(): void {
    const row = this.selected;
    const svg = this.svg;
    const body = '#39434b';
    const steel = P.concreteLight;
    const reading = row?.reading ?? null;
    const good = row?.status === 'passend';
    const display = (x: number, y: number) => {
      svg.append(node('rect', { x, y, width: 64, height: 24, fill: body, stroke: P.night }));
      svg.append(node('rect', { x: x + 4, y: y + 4, width: 56, height: 16, fill: '#b9c8a4' }));
      svg.append(node('text', { x: x + 56, y: y + 16, 'text-anchor': 'end', 'font-family': FONT, 'font-size': 12, 'font-weight': 'bold', fill: P.night },
        reading === null ? '–' : reading.toFixed(2).replace('.', ',')));
      if (row) {
        const hint = allowanceHint(row) !== null;
        const text = row.status === null ? '' : `${hint ? 'wenig Aufmaß' : STATUS_TEXT[row.status]}  (${formatDecimal(row.lowerLimit, 2)} bis ${formatDecimal(row.upperLimit, 2)})`;
        svg.append(node('rect', { x: x + 68, y: y + 6, width: text.length * 4.9 + 6, height: 12, fill: hint ? P.warnYellow : good ? P.ok : P.alarm }));
        svg.append(node('text', { x: x + 71, y: y + 15, 'font-family': FONT, 'font-size': 8, 'font-weight': 'bold', fill: good ? P.night : P.white }, text));
      }
    };
    const part = (x: number, y: number, w: number, h: number, fill: string = steel) => svg.append(node('rect', { x: r1(x), y: r1(y), width: r1(w), height: r1(h), fill, stroke: P.night, 'stroke-width': 0.6 }));

    if (!row || reading === null || row.dimension.kind === 'length') {
      const { stock } = this.inspection;
      const back = stock.materialBack() ?? 0;
      const applied = row !== null && reading !== null;
      const y = 168;
      const zRight = row?.dimension.zFrom ?? 0;
      const zLeft = row?.dimension.zTo ?? back;
      // über alles: an den Stirnseiten; Absatz: an der Schulter
      const right = applied && zRight < -0.01 ? zRight : 0;
      const left = applied && reading !== null && zLeft > back + 1 ? right - reading : back;
      const xl = applied ? this.x(left) : 60;
      const xr = applied ? this.x(right) : 60 + 26;
      const top = applied ? this.axisY + 2 : y - 34;
      // waagerecht unter dem Teil, Schnäbel greifen von unten an die Stirnseiten
      part(xl - 14, y, Math.max(150, xr - xl + 90), 10);
      part(xl - 12, top, 12, y - top + 10);
      part(xr, top, 12, y - top + 10, '#d5d0c8');
      part(xr - 2, y - 3, 30, 16, '#d5d0c8');
      display(Math.min(WIDTH - 220, xr + 6), y + 8);
      return;
    }
    const z = row.dimension.z ?? -1;
    if (row.dimension.kind === 'thread') {
      // Gewindelehrring bzw. Lehrdorn: Gut-Seite muss gehen, Ausschuss-Seite nicht
      const inner = row.dimension.inner === true;
      const rr = (inner ? (row.dimension.nominalDiameter ?? 8) : (this.inspection.stock.diameterAt(z) ?? 10)) / 2;
      const x = this.x(z);
      const ring = (dx: number, color: string, label: string) => {
        part(x + dx - 7, this.y(rr) - 9, 14, 2 * rr * this.scale + 18, color);
        svg.append(node('text', { x: r1(x + dx), y: r1(this.y(rr) - 13), 'text-anchor': 'middle', 'font-family': FONT, 'font-size': 8, 'font-weight': 'bold', fill: P.white }, label));
      };
      ring(-12, '#b8c4a8', 'Gut');
      ring(12, '#c99a8a', 'Ausschuss');
      const verdict = gaugeText(inner, row.status);
      const text = row.status === 'passend' ? `${verdict}: in Ordnung` : verdict.startsWith('Gut') ? `${verdict}: ${inner ? 'Gewinde zu eng, zu kurz oder Steigung falsch' : 'Gewinde zu dick oder Steigung falsch'}` : `${verdict}: ${inner ? 'Gewinde zu weit' : 'Gewinde zu tief'}`;
      svg.append(node('rect', { x: 20, y: HEIGHT - 30, width: text.length * 4.9 + 8, height: 14, fill: good ? P.ok : P.alarm }));
      svg.append(node('text', { x: 24, y: HEIGHT - 20, 'font-family': FONT, 'font-size': 8, 'font-weight': 'bold', fill: good ? P.night : P.white }, text));
      return;
    }
    if (row.dimension.kind === 'bore' || row.dimension.kind === 'depth') {
      // Innenschnäbel bzw. Tiefenstange des Messschiebers in der Bohrung
      const x = this.x(row.dimension.kind === 'depth' ? 0 : z);
      const rr = reading / 2;
      if (row.dimension.kind === 'bore') {
        part(x - 3, this.y(-rr) , 6, 3);
        part(x - 3, this.y(rr) - 3, 6, 3, '#d5d0c8');
      } else {
        part(x - reading * this.scale, this.axisY + 6, reading * this.scale + 30, 3);
      }
      display(Math.min(WIDTH - 220, x + 10), Math.min(HEIGHT - 44, this.axisY + 30));
      return;
    }
    if (row.dimension.kind === 'diameter') {
      const rr = reading / 2;
      const x = this.x(z);
      const yt = this.y(rr);
      const yb = this.y(-rr);
      const railX = x + 34;
      // senkrecht, die Schnäbel liegen oben und unten am Durchmesser an
      part(railX, yt - 30, 9, yb - yt + 74);
      part(x - 8, yt - 10, 46, 10);
      part(x - 8, yb, 46, 10, '#d5d0c8');
      part(railX - 3, yb - 2, 15, 26, '#d5d0c8');
      display(Math.min(WIDTH - 220, railX + 4), Math.min(HEIGHT - 44, yb + 14));
      return;
    }
    // Fase oder Einstich: Breite von oben
    const x = this.x(z);
    const width = reading * this.scale;
    const y = this.y(this.inspection.stock.maxRadius());
    part(x - width / 2 - 9, y - 34, 9, 34);
    part(x + width / 2, y - 34, 9, 34, '#d5d0c8');
    part(x - width / 2 - 9, y - 42, 96, 9);
    display(Math.min(WIDTH - 220, Math.max(6, x - 30)), Math.max(18, y - 68));
  }
}
