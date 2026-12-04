import { isDrillKind, type ToolData } from '../data/tools';

/**
 * Kleine Werkzeugsymbole (12 × 12) aus Code: Wendeschneidplatte mit echtem
 * Plattenwinkel, Abstechklinge, Spiralbohrer, Anbohrer oder Senker mit ihrem Spitzenwinkel.
 * Keine Bilddateien.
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

/**
 * Bohrwerkzeug schräg, Spitze unten links. Die Spitze hat den echten Winkel: Spiralbohrer 118° mit
 * Spannuten, Anbohrer 90° kurz und dick, Senker 90° als breiter Kegel auf dünnem Schaft.
 */
function drillIcon(tool: ToolData): SVGGElement {
  const drill = node('g', { transform: 'rotate(-45 6 6)' });
  const half = tool.kind === 'senker' ? 3.4 : tool.kind === 'anbohrer' ? 2.2 : 1.8;
  const tip = (half / Math.tan((((tool.insertAngle ?? 118) / 2) * Math.PI) / 180));
  const x0 = -2;
  const body = x0 + tip;
  const pts = (list: [number, number][]) => list.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  if (tool.kind === 'gewindebohrer') {
    // gerader Schaft, vorn Gewindezähne als kurze Striche
    drill.append(node('rect', { x: x0 + 0.6, y: 6 - half, width: 14 - x0, height: 2 * half, fill: STEEL, stroke: EDGE, 'stroke-width': 0.5 }));
    for (let x = x0 + 1.2; x < 7; x += 1.2) drill.append(node('line', { x1: x, y1: 6 - half, x2: x + 0.6, y2: 6 + half, stroke: FLUTE, 'stroke-width': 0.5 }));
    return drill;
  }
  if (tool.kind === 'senker') {
    drill.append(
      node('rect', { x: body, y: 4.8, width: 14 - body, height: 2.4, fill: HOLDER, stroke: EDGE, 'stroke-width': 0.5 }),
      node('polygon', { points: pts([[x0, 6], [body, 6 - half], [body + 0.8, 6 - half], [body + 0.8, 6 + half], [body, 6 + half]]), fill: STEEL, stroke: EDGE, 'stroke-width': 0.6 }),
      node('line', { x1: x0, y1: 6, x2: body, y2: 6 - half, stroke: INSERT, 'stroke-width': 0.9 }),
    );
    return drill;
  }
  const flute = tool.kind === 'anbohrer' ? body + 3 : 9.4;
  drill.append(
    node('rect', { x: flute, y: 6 - half - 0.1, width: 14 - flute, height: 2 * half + 0.2, rx: 0.5, fill: HOLDER, stroke: EDGE, 'stroke-width': 0.6 }),
    node('polygon', { points: pts([[x0, 6], [body, 6 - half], [flute, 6 - half], [flute, 6 + half], [body, 6 + half]]), fill: STEEL, stroke: EDGE, 'stroke-width': 0.6 }),
    ...(tool.kind === 'bohrer'
      ? [0.9, 3.7, 6.5].map((x) => node('path', { d: `M${x - 0.6} ${6 + half} C${x + 0.4} ${6 + half - 1} ${x + 0.9} ${6 - half + 1} ${x + 2.1} ${6 - half} L${x + 3.1} ${6 - half} C${x + 1.9} ${6 - half + 1} ${x + 1.4} ${6 + half - 1} ${x + 0.4} ${6 + half} Z`, fill: FLUTE }))
      : [node('rect', { x: body + 0.4, y: 6 - 0.5, width: flute - body - 0.8, height: 1, fill: FLUTE })]),
    node('line', { x1: x0, y1: 6, x2: body, y2: 6 - half, stroke: INSERT, 'stroke-width': 1 }),
  );
  return drill;
}

export function toolIcon(tool: ToolData): SVGSVGElement {
  const icon = node('svg', { viewBox: '0 0 12 12', width: 12, height: 12, class: 'dt-tool-icon', 'aria-hidden': 'true' });
  if (tool.kind === 'gewinde-aussen' || tool.kind === 'gewinde-innen') {
    // Gewindeplatte: 60°-Spitze nach unten (innen nach oben)
    const down = tool.kind === 'gewinde-aussen';
    const tip = down ? 11.5 : 0.5;
    const base = down ? 6 : 6;
    icon.append(
      node('rect', { x: 5, y: down ? 0.5 : 6.5, width: 7, height: 5, fill: HOLDER }),
      node('polygon', { points: `${3.2},${base} ${8.8},${base} 6,${tip}`, fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }),
    );
  } else if (tool.kind === 'drehen-aussen' && tool.insertAngle === 0) {
    icon.append(node('rect', { x: 7, y: 1, width: 5, height: 6, fill: HOLDER }), node('circle', { cx: 5.5, cy: 7, r: 3.6, fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }));
  } else if (tool.kind === 'drehen-aussen') {
    const points = insertOutline(tool.insertAngle ?? 80);
    icon.append(
      node('rect', { x: 7, y: 1, width: 5, height: 6, fill: HOLDER }),
      node('polygon', { points: points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '), fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }),
    );
  } else if (tool.kind === 'drehen-innen') {
    // Bohrstange: waagrechter Schaft, vorne oben die gespiegelte Platte (Spitze oben links)
    const points = insertOutline(tool.insertAngle ?? 55, 4.5).map((p) => ({ x: p.x, y: 12 - p.y }));
    icon.append(
      node('rect', { x: 2.5, y: 4.2, width: 9.5, height: 4, rx: 1.6, fill: HOLDER, stroke: EDGE, 'stroke-width': 0.5 }),
      node('polygon', { points: points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '), fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }),
    );
  } else if (tool.kind === 'abstecher') {
    icon.append(
      node('rect', { x: 3, y: 0.5, width: 8, height: 4, fill: HOLDER }),
      node('rect', { x: 4.5, y: 3, width: 2.5, height: 8.5, fill: INSERT, stroke: EDGE, 'stroke-width': 0.6 }),
    );
  } else {
    icon.append(drillIcon(tool));
  }
  return icon;
}

/** Kurzbeschreibung für Listen: Typ und wichtigste Schneidenwerte. */
export function toolSummary(tool: ToolData): string {
  const n = (value: number) => String(Math.round(value * 1000) / 1000).replace('.', ',');
  if (tool.kind === 'drehen-aussen' && tool.insertAngle === 0) return `Drehmeißel Rundplatte · Ø ${n(2 * tool.noseRadius)}`;
  if (tool.kind === 'drehen-aussen') return `Drehmeißel außen · ${tool.insertAngle ?? '?'}° · rε ${n(tool.noseRadius)}`;
  if (tool.kind === 'gewinde-aussen' || tool.kind === 'gewinde-innen') return `${TOOL_KIND_LABEL[tool.kind]} · 60°`;
  if (tool.kind === 'abstecher') return `Abstecher · B ${n(tool.cuttingWidth)}`;
  if (tool.kind === 'drehen-innen') return `Bohrstange Ø ${n(tool.diameter ?? 0)} · ${tool.insertAngle ?? '?'}° · rε ${n(tool.noseRadius)}`;
  if (tool.kind === 'gewindebohrer') return `Gewindebohrer M${n(tool.diameter ?? 0)} × ${n(tool.pitch ?? 0)}`;
  if (isDrillKind(tool.kind)) return `${TOOL_KIND_LABEL[tool.kind]} · Ø ${n(tool.diameter ?? 0)} · ${tool.insertAngle ?? '?'}°`;
  return tool.label;
}

export const TOOL_KIND_LABEL: Record<ToolData['kind'], string> = {
  'drehen-aussen': 'Drehmeißel außen',
  'drehen-innen': 'Bohrstange',
  'gewinde-aussen': 'Gewindedrehmeißel außen',
  gewindebohrer: 'Gewindebohrer',
  'gewinde-innen': 'Gewindedrehmeißel innen',
  abstecher: 'Abstecher',
  bohrer: 'Spiralbohrer',
  anbohrer: 'Anbohrer',
  senker: 'Senker',
};
