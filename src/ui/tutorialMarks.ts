/**
 * Findet, was das Tutorial hervorheben will. Kennungen:
 * soft:Name (Softkey), mode:JOG (Bedientaste), panel:Tür (Maschinensteuertafel), field:X1 (Maske),
 * offset:wearX (OFS-Formular), row:N2 (Arbeitsplan), text:Wort (Knopf mit diesem Text),
 * a||b nimmt das Erste, das es gerade gibt. sel:.klasse (CSS-Auswahl), object:buero (Platz in der Werkstatt), area:futter (Stelle in der Maschine).
 */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const BUTTONS = 'button, .dt-tool-row, .dt-tab, .dt-tool-window tr';

function visible(node: Element): boolean {
  if (!(node instanceof HTMLElement) && !(node instanceof SVGElement)) return false;
  if (node instanceof HTMLButtonElement && node.disabled) return false;
  const r = node.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  return node instanceof HTMLElement ? node.offsetParent !== null || getComputedStyle(node).position === 'fixed' : true;
}

/** Nur im vordersten Fenster suchen: Ein Verzeichnis über dem Programm-Manager verdeckt ihn. */
function scope(root: ParentNode): ParentNode {
  const top = [...root.querySelectorAll('.dt-drawing-dir, .mc-dialog, .dt-tool-window, .ws-window, .pc-browser')].filter(visible).at(-1);
  return top ?? root;
}

/**
 * Genauer Name zuerst: „speed“ soll das Drehzahlfeld treffen, nicht die Umschaltung „speedMode“ davor.
 * Bei Tasten (words) zählt ein Anfang nur bis zu einer Wortgrenze: „Übernehmen“ trifft „Übernehmen (Enter)“,
 * aber „Neu“ nicht „Neue Kontur“. Sonst bliebe die Markierung auf einer falschen Taste stehen, sobald die
 * gemeinte verschwindet (Menü geschlossen).
 */
function byData(root: ParentNode, attribute: string, value: string, words = false): Element[] {
  const nodes = [...root.querySelectorAll(`[data-${attribute}]`)].filter(visible);
  const name = (node: Element) => (node as HTMLElement).dataset[attribute] ?? '';
  const exact = nodes.filter((node) => name(node) === value);
  if (exact.length > 0 || value.length <= 2) return exact;
  return nodes.filter((node) => (words ? name(node).startsWith(`${value} `) : name(node).startsWith(value)));
}

export function findMarked(root: ParentNode, mark: string): Element[] {
  if (mark.includes('||')) {
    for (const part of mark.split('||')) {
      const found = findMarked(root, part);
      if (found.length > 0) return found;
    }
    return [];
  }
  const cut = mark.indexOf(':');
  const kind = mark.slice(0, cut);
  const value = mark.slice(cut + 1);
  switch (kind) {
    case 'soft':
      return byData(root, 'key', value, true).slice(0, 1);
    case 'mode':
      return byData(root, 'mode', value, true).slice(0, 1);
    case 'panel':
      return byData(root, 'panel', value, true).slice(0, 1);
    case 'field':
      return byData(root, 'field', value).slice(0, 1);
    case 'offset':
      return byData(root, 'offset', value).slice(0, 1);
    case 'row':
      return byData(root, 'row', value).filter((n) => (n as HTMLElement).dataset.row === value).slice(0, 1);
    case 'text':
      return [...scope(root).querySelectorAll(BUTTONS)].filter((n) => visible(n) && (n.textContent ?? '').includes(value)).slice(0, 1);
    case 'sel':
      return [...root.querySelectorAll(value)].filter(visible).slice(0, 1);
    default:
      return [];
  }
}
