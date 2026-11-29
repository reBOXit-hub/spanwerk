import { PALETTE as P } from '../art/palette';
import { featureAt, measureFeature, type PartInspection, type ProtocolRow } from '../cnc/inspection';
import { formatDecimal } from '../core/decimal';
import type { PartDefinition } from '../data/parts';
import { el } from './dom';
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
  private readonly axisY = 96;
  private note = 'Klick aufs Teil: Zylinder = Ø, Stirn und Schulter = Länge, Kante = Fase';

  constructor(
    private readonly inspection: PartInspection,
    private readonly part: PartDefinition,
    private readonly onMeasured: (row: ProtocolRow, first: boolean) => void,
  ) {
    const { stock } = inspection;
    const back = stock.materialBack() ?? stock.zStart;
    const length = Math.max(1, -back);
    const maxR = Math.max(1, stock.maxRadius());
    this.scale = Math.max(1, Math.floor(Math.min((WIDTH - 130) / length, 100 / (2 * maxR))));
    this.left = Math.round((WIDTH - length * this.scale) / 2 - back * this.scale);
    this.element = el('div', 'mc-bench');
    this.svg = node('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, role: 'img', 'aria-label': 'Messplatz mit Teil und Messschieber' });
    this.element.append(el('div', 'mc-bench-title', `Messplatz · Teil ${inspection.nr} · ${part.name}${inspection.setup === 2 ? ' · Seite 2' : ''}`), this.svg);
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

  measure(id: string): void {
    const before = this.inspection.rows.find((row) => row.dimension.id === id);
    const first = before?.status === null;
    const row = measureFeature(this.inspection, this.part, id);
    if (!row) return;
    this.selected = row;
    this.note = '';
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
    svg.append(group);
    svg.style.cursor = 'crosshair';
    svg.onclick = (event) => this.measureAt(event);

    this.drawCaliper();
    if (this.note) svg.append(node('text', { x: WIDTH / 2, y: 30, 'text-anchor': 'middle', 'font-family': 'monospace', 'font-size': 8, fill: P.white }, this.note));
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
      svg.append(node('text', { x: x + 56, y: y + 16, 'text-anchor': 'end', 'font-family': 'monospace', 'font-size': 12, 'font-weight': 'bold', fill: P.night },
        reading === null ? '–' : reading.toFixed(2).replace('.', ',')));
      if (row) {
        const text = row.status === null ? '' : `${STATUS_TEXT[row.status]}  (${formatDecimal(row.lowerLimit, 2)} bis ${formatDecimal(row.upperLimit, 2)})`;
        svg.append(node('rect', { x: x + 68, y: y + 6, width: text.length * 4.9 + 6, height: 12, fill: good ? P.ok : P.alarm }));
        svg.append(node('text', { x: x + 71, y: y + 15, 'font-family': 'monospace', 'font-size': 8, 'font-weight': 'bold', fill: good ? P.night : P.white }, text));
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
