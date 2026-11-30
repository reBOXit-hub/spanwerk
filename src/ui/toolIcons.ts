import type { ToolData } from '../data/tools';

/**
 * Kleine Werkzeugsymbole (12 × 12) aus Code: Wendeschneidplatte mit echtem
 * Plattenwinkel, Abstechklinge oder Spiralbohrer. Keine Bilddateien.
 */
const NS = 'http://www.w3.org/2000/svg';
const INSERT = '#d4a73c';
const HOLDER = '#8a8580';
const EDGE = '#14110f';
const STEEL = '#c3ced8';
const FLUTE = '#4f5b66';

function node<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const element = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
  return element;
}

/** Eckpunkte einer rhombischen Platte mit Spitze unten links (Schneidenlage 3). */
export function insertOutline(angle: number, size = 7): { x: number; y: number }[] {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  // Hauptschneide nach oben (87° zur Z-Achse), Nebenschneide um den Plattenwinkel gedreht
  const a1 = rad(87);
  const a2 = a1 - rad(angle);
  const tip = { x: 2, y: 10.5 };
  const p1 = { x: tip.x + Math.cos(a1) * size, y: tip.y - Math.sin(a1) * size };
  const p2 = { x: tip.x + Math.cos(a2) * size, y: tip.y - Math.sin(a2) * size };
  const far = { x: p1.x + p2.x - tip.x, y: p1.y + p2.y - tip.y };
  return [tip, p2, far, p1];
}

export function toolIcon(tool: ToolData): SVGSVGElement {
  const icon = node('svg', { viewBox: '0 0 12 12', width: 12, height: 12, class: 'dt-tool-icon', 'aria-hidden': 'true' });
  if (tool.kind === 'drehen-aussen') {
    const points = insertOutline(tool.insertAngle ?? 80);
    icon.append(
      node('rect', { x: 7, y: 1, width: 5, height: 6, fill: HOLDER }),
      node('polygon', { points: points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '), fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }),
    );
  } else if (tool.kind === 'abstecher') {
    icon.append(
      node('rect', { x: 3, y: 0.5, width: 8, height: 4, fill: HOLDER }),
      node('rect', { x: 4.5, y: 3, width: 2.5, height: 8.5, fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }),
    );
  } else {
    // Spiralbohrer schräg, Spitze unten links: Schaft, Spannuten, 118°-Spitze
    const drill = node('g', { transform: 'rotate(-45 6 6)' });
    drill.append(
      node('rect', { x: 9.4, y: 4.1, width: 4.6, height: 3.8, rx: 0.5, fill: HOLDER, stroke: EDGE, 'stroke-width': 0.6 }),
      node('polygon', { points: '-2,6 -0.5,4.2 9.4,4.2 9.4,7.8 -0.5,7.8', fill: STEEL, stroke: EDGE, 'stroke-width': 0.6 }),
      ...[0.9, 3.7, 6.5].map((x) => node('path', { d: `M${x - 0.6} 7.8 C${x + 0.4} 6.8 ${x + 0.9} 5.2 ${x + 2.1} 4.2 L${x + 3.1} 4.2 C${x + 1.9} 5.2 ${x + 1.4} 6.8 ${x + 0.4} 7.8 Z`, fill: FLUTE })),
      node('line', { x1: -2, y1: 6, x2: -0.5, y2: 4.2, stroke: INSERT, 'stroke-width': 1 }),
    );
    icon.append(drill);
  }
  return icon;
}

/** Kurzbeschreibung für Listen: Typ und wichtigste Schneidenwerte. */
export function toolSummary(tool: ToolData): string {
  const n = (value: number) => String(Math.round(value * 1000) / 1000).replace('.', ',');
  if (tool.kind === 'drehen-aussen') return `Drehmeißel außen · ${tool.insertAngle ?? '?'}° · rε ${n(tool.noseRadius)}`;
  if (tool.kind === 'abstecher') return `Abstecher · B ${n(tool.cuttingWidth)}`;
  return `Bohrer · Ø ${n(tool.diameter ?? 0)}`;
}

export const TOOL_KIND_LABEL: Record<ToolData['kind'], string> = {
  'drehen-aussen': 'Drehmeißel außen',
  abstecher: 'Abstecher',
  bohrer: 'Bohrer',
};
