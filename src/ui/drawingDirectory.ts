import type { DrawingArchive, DrawingDirectory } from '../core/drawings';
import { findCustomer } from '../data/customers';
import { findMaterial } from '../data/materials';
import { findPart } from '../data/parts';
import { el, EMPTY, NO_KEYS, type Softkey } from './dom';
import { renderPartDrawing } from './partDrawing';

/**
 * Zeichnungsverzeichnis: Fenster über dem Programm-Manager. Oben die laufenden Aufträge, darunter
 * Ordner je Kunde, die Übungsteile und der Zeichnungsgenerator. Rechts die Vorschau.
 */
export interface DrawingDirectoryHost {
  setSoftkeys(keys: Softkey[], vertical?: Softkey[]): void;
  drawings: DrawingArchive;
  directory(): DrawingDirectory;
  /** '' = keine Zeichnung (freies Programm); orderId = Auftrag, wenn die Zeichnung aus den aktuellen Aufträgen kam */
  choose(partId: string, orderId: number | null): void;
  cancel(): void;
  /** Beschriftung der Übernehmen-Taste */
  acceptLabel: string;
}

interface Item {
  /** Zeichnung, bei aktuellen Aufträgen mit Auftrag: „teil@12“ */
  key: string;
  partId: string;
  info: string;
  current?: boolean;
}

interface Folder {
  key: string;
  label: string;
  items: Item[];
}

const CURRENT = 'aktuell';
const GENERATOR = 'generator';
const LEVELS = [1, 2, 3, 4, 5] as const;

/** Schlüssel eines Eintrags: Zeichnung, bei Aufträgen mit Auftragsnummer */
export const itemKey = (partId: string, orderId: number | null) => (orderId === null ? partId : `${partId}@${orderId}`);
const partOf = (key: string) => key.split('@')[0] ?? '';
const orderOf = (key: string): number | null => (key.includes('@') ? Number(key.split('@')[1]) : null);

export class DrawingDirectoryWindow {
  readonly element = el('div', 'dt-drawing-dir');
  private folder = CURRENT;
  private selected: string;
  private lastClick: { id: string; time: number } | null = null;

  constructor(
    private readonly host: DrawingDirectoryHost,
    start: string,
  ) {
    const folders = this.folders();
    // Ohne Auftrag im Schlüssel reicht die Zeichnung, um den Eintrag zu finden
    const found = folders.flatMap((f) => f.items).find((i) => i.key === start) ?? folders.flatMap((f) => f.items).find((i) => start !== '' && i.partId === partOf(start));
    this.selected = found?.key ?? start;
    const home = folders.find((f) => f.items.some((i) => i.key === this.selected)) ?? folders.find((f) => f.items.length > 0);
    this.folder = home?.key ?? CURRENT;
    if (!start) this.selected = home?.items[0]?.key ?? '';
    this.render();
  }

  private folders(): Folder[] {
    const d = this.host.directory();
    const item = (partId: string): Item => ({ key: partId, partId, info: '' });
    return [
      {
        key: CURRENT,
        label: '★ Aktuelle Aufträge',
        items: d.current.map(({ partId, order }) => ({
          key: itemKey(partId, order.id),
          partId,
          current: true,
          info: `${order.number} · ${findCustomer(order.customerId)?.name ?? ''} · ${order.parts.length}/${order.quantity} Stk.${order.status === 'maschine' ? '' : ' · nicht gebucht'}`,
        })),
      },
      ...d.customers.map((c) => ({ key: `kunde:${c.id}`, label: `└ ${c.name}`, items: c.parts.map(item) })),
      { key: 'uebung', label: '└ Tutorials', items: d.tutorials.map(item) },
      { key: GENERATOR, label: '└ Zeichnungsgenerator', items: d.practice.map(item) },
    ];
  }

  private get current(): Folder {
    const folders = this.folders();
    return folders.find((f) => f.key === this.folder) ?? folders[0]!;
  }

  get generatorOpen(): boolean {
    return this.folder === GENERATOR;
  }

  private open(folder: Folder): void {
    this.folder = folder.key;
    if (!folder.items.some((i) => i.key === this.selected)) this.selected = folder.items[0]?.key ?? '';
    this.render();
  }

  private accept(): void {
    if (this.selected) this.host.choose(partOf(this.selected), orderOf(this.selected));
  }

  private generate(level: number): void {
    this.selected = this.host.drawings.generate(level, Math.floor(Math.random() * 1e6));
    this.render();
  }

  private remove(): void {
    this.host.drawings.removePractice(this.selected);
    this.selected = this.current.items[0]?.key ?? '';
    this.render();
  }

  render(): void {
    const folders = this.folders();
    const here = this.current;
    const tree = el('div', 'dt-manager-tree');
    for (const folder of folders) {
      const row = el('button', 'dt-manager-folder', folder.label);
      row.type = 'button';
      if (folder.key === CURRENT) row.classList.add('dt-drawing-current');
      row.append(el('span', 'dt-manager-count', String(folder.items.length)));
      row.classList.toggle('dt-selected', folder.key === here.key);
      row.addEventListener('click', () => this.open(folder));
      tree.append(row);
    }

    const files = el('div', 'dt-manager-files');
    if (here.key === GENERATOR) {
      const bar = el('div', 'dt-drawing-levels');
      bar.append(el('span', undefined, 'Neue Zeichnung, Stufe'));
      for (const level of LEVELS) {
        const button = el('button', 'dt-clipboard-control', String(level));
        button.type = 'button';
        button.title = `Zufällige Zeichnung der Stufe ${level} erzeugen`;
        button.addEventListener('click', () => this.generate(level));
        bar.append(button);
      }
      files.append(bar);
    }
    if (here.items.length === 0) {
      files.append(el('div', 'dt-manager-empty', here.key === CURRENT
        ? 'Kein Auftrag ist auf die Maschine gebucht. Buch im Büro unter „Fertigungsaufträge“ einen auf die Maschine.'
        : here.key === GENERATOR ? 'Noch keine Übungszeichnung. Wähle oben eine Stufe.' : 'Hier liegen keine Zeichnungen.'));
    }
    for (const item of here.items) files.append(this.row(item));

    const preview = el('div', 'dt-drawing-preview');
    const part = findPart(partOf(this.selected));
    if (part) {
      const stars = '★'.repeat(part.difficulty) + '☆'.repeat(5 - part.difficulty);
      preview.append(
        renderPartDrawing(part, { selectedDimension: null }),
        el('b', undefined, `${part.drawingNumber} ${part.name}`),
        el('div', undefined, `${findMaterial(part.material)?.name ?? part.material} · ${stars}`),
      );
    } else preview.append(el('div', 'dt-manager-empty', 'Keine Zeichnung gewählt.'));

    const content = el('div', 'dt-manager-content');
    content.append(tree, files, preview);
    this.element.replaceChildren(el('div', 'dt-window-title', 'Zeichnungsverzeichnis'), content);
    this.setKeys(here.key === GENERATOR && here.items.some((i) => i.key === this.selected));
  }

  private row(item: Item): HTMLButtonElement {
    const part = findPart(item.partId);
    const row = el('button', 'dt-manager-file', part ? `${part.drawingNumber} ${part.name}` : item.partId);
    row.type = 'button';
    row.append(el('span', 'dt-manager-info', item.info || (part ? findMaterial(part.material)?.name ?? '' : '')));
    if (item.current) row.classList.add('dt-drawing-current');
    row.classList.toggle('dt-selected', item.key === this.selected);
    // Das Neuzeichnen verschluckt den Doppelklick des Browsers, darum selbst erkennen
    row.addEventListener('click', () => {
      const now = performance.now();
      const isDouble = this.lastClick?.id === item.key && now - this.lastClick.time < 400;
      this.lastClick = isDouble ? null : { id: item.key, time: now };
      this.selected = item.key;
      if (isDouble) this.accept();
      else this.render();
    });
    return row;
  }

  private setKeys(canRemove: boolean): void {
    this.host.setSoftkeys(NO_KEYS, [
      { label: 'Ohne\nZeichnung', action: () => this.host.choose('', null) },
      canRemove ? { label: 'Zeichnung\nlöschen', action: () => this.remove() } : EMPTY,
      EMPTY, EMPTY, EMPTY, EMPTY,
      { label: 'Ab-\nbrechen\n(Esc)', action: () => this.host.cancel() },
      { label: `${this.host.acceptLabel}\n(Enter)`, action: () => this.accept(), disabled: !this.selected },
    ]);
  }

  handleKey(event: KeyboardEvent): boolean {
    if (event.key === 'Escape') this.host.cancel();
    else if (event.key === 'Enter') this.accept();
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') this.step(event.key === 'ArrowUp' ? -1 : 1);
    else return false;
    event.preventDefault();
    return true;
  }

  private step(delta: number): void {
    const { items } = this.current;
    if (items.length === 0) return;
    const now = items.findIndex((i) => i.key === this.selected);
    this.selected = items[Math.min(items.length - 1, Math.max(0, now + delta))]!.key;
    this.render();
  }
}
