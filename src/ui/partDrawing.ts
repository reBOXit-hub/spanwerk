import type { PartDefinition } from '../data/parts';
import { FONT } from './theme';
import { DIM_FONT, layoutDrawing, type DArrow, type DLine, type DrawingLayout } from './drawingLayout';

/**
 * Zeichnet die technische Zeichnung als SVG auf weißem Papier:
 * breite Volllinien für Kanten, schmale Volllinien für Maße, strichpunktierte Mittellinie.
 */

const NS = 'http://www.w3.org/2000/svg';
const INK = '#111111';
const SELECTED = '#c0281c';
/** Linienbreiten in Zeichnungseinheiten (breit : schmal ≈ 2 : 1 wie nach DIN ISO 128) */
const WIDE = 0.7;
const NARROW = 0.35;

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, text?: string): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  if (text !== undefined) element.textContent = text;
  return element;
}

const r = (n: number) => Math.round(n * 100) / 100;

function line(l: DLine, width: number, color: string, extra: Record<string, string> = {}): SVGLineElement {
  return node('line', { x1: r(l.x1), y1: r(l.y1), x2: r(l.x2), y2: r(l.y2), stroke: color, 'stroke-width': width, ...extra });
}

/** gefüllter Maßpfeil, Länge 3,5 und Öffnungswinkel etwa 15° */
function arrow(a: DArrow, color: string): SVGPolygonElement {
  const length = 3.5;
  const half = 0.9;
  const bx = a.x - Math.cos(a.angle) * length;
  const by = a.y - Math.sin(a.angle) * length;
  const nx = -Math.sin(a.angle) * half;
  const ny = Math.cos(a.angle) * half;
  return node('polygon', { points: `${r(a.x)},${r(a.y)} ${r(bx + nx)},${r(by + ny)} ${r(bx - nx)},${r(by - ny)}`, fill: color });
}

export interface DrawingOptions {
  selectedDimension: string | null;
  onSelect?: (id: string) => void;
  /** nur Bauteil und Maße zeigen (kleines Klemmbrett), ohne Rahmen und Schriftfeld */
  cropToPart?: boolean;
}

export function renderPartDrawing(part: PartDefinition, options: DrawingOptions): SVGSVGElement {
  const layout: DrawingLayout = layoutDrawing(part);
  const box = options.cropToPart ? layout.partBox : { x: 0, y: 0, width: layout.width, height: layout.height };
  const drawing = node('svg', {
    viewBox: `${r(box.x)} ${r(box.y)} ${r(box.width)} ${r(box.height)}`,
    role: 'img',
    'aria-label': `Technische Zeichnung ${part.name}`,
  });
  drawing.append(node('rect', { x: r(box.x), y: r(box.y), width: r(box.width), height: r(box.height), fill: '#ffffff' }));

  if (!options.cropToPart) {
    drawing.append(node('rect', { x: 2, y: 2, width: layout.width - 4, height: layout.height - 4, fill: 'none', stroke: INK, 'stroke-width': WIDE }));
  }

  // Bauteil: Umriss und Körperkanten als breite Volllinie
  drawing.append(
    node('polygon', {
      points: layout.outline.map((p) => `${r(p.x)},${r(p.y)}`).join(' '),
      fill: 'none',
      stroke: INK,
      'stroke-width': WIDE,
      'stroke-linejoin': 'miter',
    }),
  );
  // Halbschnitt: Schnittfläche schraffiert (schmale Linien unter 45°), Rand breit
  if (layout.section) {
    const id = `schraffur-${part.id.replace(/[^a-zA-Z0-9-]/g, '-')}`;
    const defs = node('defs', {});
    const pattern = node('pattern', { id, width: 3, height: 3, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    pattern.append(node('line', { x1: 0, y1: 0, x2: 0, y2: 3, stroke: INK, 'stroke-width': NARROW * 0.8 }));
    defs.append(pattern);
    drawing.append(defs);
    drawing.append(node('polygon', { points: layout.section.map((p) => `${r(p.x)},${r(p.y)}`).join(' '), fill: `url(#${id})`, stroke: INK, 'stroke-width': WIDE, 'stroke-linejoin': 'miter' }));
  }
  for (const edge of layout.edges) drawing.append(line(edge, WIDE, INK));
  for (const thin of layout.thin) drawing.append(line(thin, NARROW, INK));
  for (const note of layout.notes) {
    for (const l of note.lines) drawing.append(line(l, NARROW, INK));
    for (const a of note.arrows) drawing.append(arrow(a, INK));
    const t = note.text;
    drawing.append(node('text', { x: r(t.x), y: r(t.y), 'text-anchor': t.anchor, 'font-family': FONT, 'font-size': DIM_FONT * 0.85, fill: INK, stroke: '#ffffff', 'stroke-width': 2.5, 'paint-order': 'stroke' }, t.text));
  }
  drawing.append(line(layout.centerline, NARROW, INK, { 'stroke-dasharray': '10 2 1.5 2' }));

  // Maße
  for (const dimension of layout.dimensions) {
    const selected = options.selectedDimension === dimension.id;
    const color = selected ? SELECTED : INK;
    const group = node('g', { class: 'dt-drawing-dim', 'data-dimension': dimension.id, tabindex: 0 });
    for (const l of dimension.lines) group.append(line(l, selected ? WIDE : NARROW, color));
    for (const a of dimension.arrows) group.append(arrow(a, color));
    const t = dimension.text;
    const text = node(
      'text',
      {
        x: r(t.x),
        y: r(t.y),
        'text-anchor': t.anchor,
        'font-family': FONT,
        'font-size': DIM_FONT,
        'font-weight': selected ? 'bold' : 'normal',
        fill: color,
        // weißer Rand um die Schrift unterbricht Linien dahinter (wie auf Papier)
        stroke: '#ffffff',
        'stroke-width': 2.5,
        'paint-order': 'stroke',
        ...(t.rotate ? { transform: `rotate(${t.rotate} ${r(t.x)} ${r(t.y)})` } : {}),
      },
      t.text,
    );
    group.append(text);
    if (options.onSelect) {
      const onSelect = options.onSelect;
      group.style.cursor = 'pointer';
      group.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelect(dimension.id);
      });
    }
    drawing.append(group);
  }

  for (const surface of layout.surfaces) {
    // die allgemeine Angabe steht unten auf dem Blatt und fehlt im kleinen Ausschnitt
    for (const l of surface.lines) drawing.append(line(l, NARROW, INK));
    const t = surface.text;
    drawing.append(node('text', { x: r(t.x), y: r(t.y), 'font-family': FONT, 'font-size': 8, fill: INK, stroke: '#ffffff', 'stroke-width': 2, 'paint-order': 'stroke' }, t.text));
  }

  if (!options.cropToPart) {
    for (const cell of layout.titleBlock) {
      drawing.append(node('rect', { x: cell.x, y: cell.y, width: cell.width, height: cell.height, fill: 'none', stroke: INK, 'stroke-width': NARROW }));
      drawing.append(
        node(
          'text',
          {
            x: cell.x + 2.5,
            y: cell.y + cell.height - 3.5,
            'font-family': FONT,
            'font-size': 8,
            'font-weight': cell.bold ? 'bold' : 'normal',
            fill: INK,
          },
          cell.text,
        ),
      );
    }
  }
  return drawing;
}
