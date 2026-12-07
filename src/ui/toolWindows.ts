import {
  findTool,
  loadTool,
  magazineTools,
  setOverhang,
  slotOf,
  unloadTool,
  updateTool,
  WORK_OFFSET_NAMES,
  type ToolEntry,
  type ToolResult,
  type ToolTable,
  type WorkOffsetName,
} from '../cnc/toolTable';
import { overhangLimit } from '../cnc/toolOverhang';
import { taylorConstants, taylorToolLife, wearState } from '../cnc/wear';
import { formatDecimal, parseDecimal } from '../core/decimal';
import { findMaterial } from '../data/materials';
import { insertCorners, boringBarGeometry, isDrillKind, type ToolKind } from '../data/tools';
import { el, EMPTY, NO_KEYS, type Softkey } from './dom';
import { TOOL_KIND_LABEL, toolIcon, toolSummary } from './toolIcons';
import { dropdown } from './dropdown';
import type { MachineSetup } from './toolStorage';

/**
 * Fenster der Werkzeugverwaltung:
 * - ToolPicker: Werkzeug für einen Zyklus aus Revolver (wählbar) und Magazin (nur sichtbar) wählen
 * - OffsetWindow (OFS): Werkzeugliste, Werkzeugverschleiß und Nullpunkte
 * Die Regeln (Laden, Prüfen, Verschleiß) stecken im CNC-Kern, hier wird nur bedient.
 */

export interface WindowHost {
  setSoftkeys(keys: Softkey[], vertical?: Softkey[]): void;
}

const num = (value: number, digits = 3) => formatDecimal(value, digits);

/** Zeilen einer Werkzeugliste: erst alle Revolverplätze, dann das Magazin. */
interface ToolRow {
  key: string;
  slot: number | null;
  tool: ToolEntry | null;
}

function toolRows(table: ToolTable): ToolRow[] {
  const rows: ToolRow[] = table.slots.map((id, index) => ({
    key: `P${index + 1}`,
    slot: index + 1,
    tool: id ? findTool(table, id) ?? null : null,
  }));
  for (const tool of magazineTools(table)) rows.push({ key: `M:${tool.id}`, slot: null, tool });
  return rows;
}

function placeText(row: ToolRow): string {
  return row.slot === null ? 'W' : `P${row.slot}`;
}

// ------------------------------------------------------------------ Werkzeugauswahl

export interface ToolPickerOptions {
  table: ToolTable;
  current: string;
  allowedKinds: readonly ToolKind[];
  cycleName: string;
  /** Hinweis unten im Fenster (sonst der für Zyklen) */
  note?: string;
  /** Im Programm darf auch ein Werkzeug aus dem Werkzeugwagen gewählt werden (geladen wird vor dem Start). */
  fromMagazine?: boolean;
  onPick(id: string): void;
  onCancel(): void;
}

export class ToolPicker {
  readonly element: HTMLDivElement;
  private selected: string | null;
  private lastClick: { id: string; time: number } | null = null;
  /** Hinweis unten im Fenster, z. B. warum ein Werkzeug nicht wählbar ist */
  private note: string;

  constructor(
    private readonly host: WindowHost,
    private readonly options: ToolPickerOptions,
  ) {
    this.element = el('div', 'dt-tool-window');
    this.note = options.note ?? (options.fromMagazine
      ? 'Wählbar sind alle Werkzeuge, die zum Zyklus passen. Enter übernimmt, Esc bricht ab.'
      : 'Wählbar sind Werkzeuge im Revolver, die zum Zyklus passen. Enter übernimmt, Esc bricht ab.');
    this.selected = this.isSelectable(options.current) ? options.current : (this.selectableIds()[0] ?? null);
    if (this.selected) this.noteFor(this.selected);
    this.render();
  }

  private isSelectable(id: string): boolean {
    const tool = findTool(this.options.table, id);
    const reachable = this.options.fromMagazine === true || slotOf(this.options.table, id) !== null;
    return !!tool && reachable && this.options.allowedKinds.includes(tool.kind);
  }

  /** Liegt das gewählte Werkzeug im Wagen, sagt der Hinweis, was vor dem Start noch fehlt. */
  private noteFor(id: string): void {
    if (this.options.fromMagazine && slotOf(this.options.table, id) === null) {
      this.note = `${id} liegt im Werkzeugwagen. Im Programm geht das, aber vor dem Start muss es unter OFS → Werkzeugliste in den Revolver.`;
    }
  }

  private selectableIds(): string[] {
    return toolRows(this.options.table)
      .map((row) => row.tool?.id)
      .filter((id): id is string => !!id && this.isSelectable(id));
  }

  private reason(tool: ToolEntry): string {
    if (slotOf(this.options.table, tool.id) === null) {
      return `${tool.id} liegt im Werkzeugwagen. Lade es zuerst unter OFS → Werkzeugliste in den Revolver.`;
    }
    const wanted = this.options.allowedKinds.map((kind) => TOOL_KIND_LABEL[kind]).join(' oder ');
    return `${tool.id} passt nicht: ${this.options.cycleName} braucht einen ${wanted}.`;
  }

  render(): void {
    const table = this.options.table;
    const loaded = table.slots.filter((id) => id !== null).length;
    const title = el('div', 'dt-window-title', `Werkzeugauswahl · ${this.options.cycleName}`);
    const content = el('div', 'dt-manager-content');
    const tree = el('div', 'dt-manager-tree');
    tree.append(
      el('div', 'dt-manager-machine', '▾ Werkzeuge'),
      el('div', 'dt-manager-folder', `├ Revolver ${loaded}/${table.slots.length}`),
      el('div', 'dt-manager-folder', `└ Werkzeugwagen ${magazineTools(table).length}`),
    );
    const list = el('div', 'dt-manager-files');
    list.append(this.header());
    let magazineStarted = false;
    list.append(el('div', 'dt-tool-section', 'Revolver'));
    for (const row of toolRows(table)) {
      if (row.slot === null && !magazineStarted) {
        magazineStarted = true;
        list.append(el('div', 'dt-tool-section', 'Werkzeugwagen'));
      }
      list.append(this.row(row));
    }
    content.append(tree, list);
    const note = el('div', 'dt-offset-footer dt-offset-note', this.note);
    this.element.replaceChildren(title, content, note);
    this.element.querySelector('.dt-selected')?.scrollIntoView({ block: 'nearest' });
    this.host.setSoftkeys(NO_KEYS, [
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
      { label: 'Ab-\nbrechen\n(Esc)', action: () => this.options.onCancel() },
      { label: 'Über-\nnehmen\n(Enter)', action: () => this.pick(), disabled: !this.selected },
    ]);
  }

  private header(): HTMLDivElement {
    const head = el('div', 'dt-tool-row dt-tool-head');
    head.append(el('span', undefined, 'Platz'), el('span'), el('span', undefined, 'Name'), el('span', undefined, 'Schneide'));
    return head;
  }

  private row(row: ToolRow): HTMLElement {
    const button = el('button', 'dt-tool-row');
    button.type = 'button';
    const tool = row.tool;
    if (!tool) {
      button.classList.add('dt-tool-empty');
      button.disabled = true;
      button.append(el('span', undefined, placeText(row)), el('span'), el('span', undefined, '— frei —'), el('span'));
      return button;
    }
    const selectable = this.isSelectable(tool.id);
    if (!selectable) button.classList.add('dt-tool-unavailable');
    if (tool.id === this.selected) button.classList.add('dt-selected');
    button.append(el('span', undefined, placeText(row)), toolIcon(tool), el('span', undefined, tool.id), el('span', undefined, toolSummary(tool)));
    button.addEventListener('click', () => {
      if (!selectable) {
        this.note = this.reason(tool);
        this.render();
        return;
      }
      const now = performance.now();
      const double = this.lastClick?.id === tool.id && now - this.lastClick.time < 400;
      this.lastClick = double ? null : { id: tool.id, time: now };
      this.selected = tool.id;
      this.noteFor(tool.id);
      if (double) this.pick();
      else this.render();
    });
    return button;
  }

  private move(delta: number): void {
    const ids = this.selectableIds();
    if (ids.length === 0) return;
    const index = this.selected ? ids.indexOf(this.selected) : -1;
    this.selected = ids[Math.min(ids.length - 1, Math.max(0, index + delta))] ?? null;
    if (this.selected) this.noteFor(this.selected);
    this.render();
  }

  private pick(): void {
    if (this.selected) this.options.onPick(this.selected);
  }

  /** true, wenn die Taste hier verarbeitet wurde */
  handleKey(event: KeyboardEvent): boolean {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.move(event.key === 'ArrowUp' ? -1 : 1);
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.pick();
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.options.onCancel();
      return true;
    }
    return false;
  }
}

// ------------------------------------------------------------------ OFS: Werkzeuge, Verschleiß, Nullpunkte

export type OffsetTab = 'liste' | 'verschleiss' | 'nullpunkte';

interface FormField {
  key: string;
  label: string;
  unit?: string;
  options?: readonly { value: string; label: string }[];
  readOnly?: boolean;
}

interface FormState {
  type: 'aendern' | 'verschleiss' | 'nullpunkt';
  draft: Record<string, string>;
  error: string;
}

export interface OffsetWindowOptions {
  setup: MachineSetup;
  materialId: string;
  /** Nullpunkt, den das aktive Programm verwendet */
  activeOffset: string;
  onChange(setup: MachineSetup): void;
  /** neue Platte aus dem Lager einsetzen */
  changePlate(toolId: string): { ok: boolean; message: string };
  /** nächste Ecke derselben Platte nach vorn */
  rotateCorner(toolId: string): { ok: boolean; message: string };
  /** Platten im Lager für dieses Werkzeug, null = braucht keine */
  plateStock(tool: ToolEntry): number | null;
  /** Werkzeuge und Nullpunkte, wie sie gerade gelten */
  currentSetup(): MachineSetup;
  onClose(): void;
}

const KIND_OPTIONS = [
  { value: 'drehen-aussen', label: 'Drehmeißel außen' },
  { value: 'drehen-innen', label: 'Bohrstange' },
  { value: 'abstecher', label: 'Abstecher' },
  { value: 'anbohrer', label: 'Anbohrer' },
  { value: 'bohrer', label: 'Spiralbohrer' },
  { value: 'senker', label: 'Senker' },
] as const;

export class OffsetWindow {
  readonly element: HTMLDivElement;
  private tab: OffsetTab = 'liste';
  private rowKey = 'P1';
  private offsetName: WorkOffsetName = 'G54';
  private form: FormState | null = null;
  private note = '';
  private setup: MachineSetup;
  private inputs = new Map<string, HTMLInputElement | HTMLButtonElement>();
  /** Werkzeug, das gerade einen Revolverplatz sucht („Laden“ gedrückt) */
  private placing: string | null = null;

  constructor(
    private readonly host: WindowHost,
    private readonly options: OffsetWindowOptions,
  ) {
    this.setup = options.setup;
    this.element = el('div', 'dt-tool-window');
    this.render();
  }

  /** Was gerade offen ist (fürs Tutorial) */
  get view(): { tab: string; row: string; form: string | null } {
    return { tab: this.tab, row: this.rowKey, form: this.form?.type ?? null };
  }

  // -------------------------------------------------- Auswahl

  private rows(): ToolRow[] {
    return toolRows(this.setup.toolTable);
  }

  private currentRow(): ToolRow | undefined {
    return this.rows().find((row) => row.key === this.rowKey);
  }

  private moveSelection(delta: number): void {
    if (this.tab === 'nullpunkte') {
      const index = WORK_OFFSET_NAMES.indexOf(this.offsetName);
      this.offsetName = WORK_OFFSET_NAMES[Math.min(WORK_OFFSET_NAMES.length - 1, Math.max(0, index + delta))]!;
    } else {
      const rows = this.tab === 'verschleiss' ? this.rows().filter((row) => row.tool) : this.rows();
      const index = rows.findIndex((row) => row.key === this.rowKey);
      this.rowKey = rows[Math.min(rows.length - 1, Math.max(0, index + delta))]?.key ?? this.rowKey;
    }
    this.render();
  }

  private apply(result: ToolResult, note: string): boolean {
    if (!result.ok) {
      this.note = `✖ ${result.message}`;
      if (this.form) this.form.error = result.message;
      this.render();
      return false;
    }
    this.setup = { ...this.setup, toolTable: result.table };
    this.options.onChange(this.setup);
    this.note = note;
    return true;
  }

  // -------------------------------------------------- Aktionen

  private setTab(tab: OffsetTab): void {
    this.placing = null;
    this.tab = tab;
    this.form = null;
    this.note = '';
    if (tab === 'verschleiss' && !this.currentRow()?.tool) {
      this.rowKey = this.rows().find((row) => row.tool)?.key ?? this.rowKey;
    }
    this.render();
  }

  /** Laden: erst den Platz wählen. Lange Werkzeuge gehören gegenüber den kurzen, dann stoßen sie nicht ans Futter. */
  private loadSelected(): void {
    const tool = this.currentRow()?.tool;
    if (!tool) return;
    const free = this.setup.toolTable.slots.indexOf(null);
    if (free < 0) {
      this.note = '✖ Der Revolver ist voll. Entlade zuerst ein Werkzeug.';
      this.render();
      return;
    }
    this.placing = tool.id;
    this.rowKey = `P${free + 1}`;
    this.note = `Wähl mit ↑/↓ oder Klick einen freien Platz für ${tool.id} und drück „Hier laden“ (Enter). Lange Werkzeuge am besten gegenüber den kurzen.`;
    this.render();
  }

  /** Ausgewähltes Werkzeug auf den markierten freien Platz setzen */
  private placeHere(): void {
    const id = this.placing;
    const row = this.currentRow();
    if (!id || !row || row.slot === null || row.tool) return;
    this.placing = null;
    if (this.apply(loadTool(this.setup.toolTable, id, row.slot), '')) {
      this.note = `${id} ist auf Platz ${row.slot} eingebaut. Vermiss es vor dem ersten Einsatz in JOG mit dem Messtaster.`;
      this.rowKey = `P${row.slot}`;
    }
    this.render();
  }

  private cancelPlacing(): void {
    if (this.placing) this.rowKey = `M:${this.placing}`;
    this.placing = null;
    this.note = '';
    this.render();
  }

  private unloadSelected(): void {
    const row = this.currentRow();
    if (!row?.tool || row.slot === null) return;
    if (this.apply(unloadTool(this.setup.toolTable, row.slot), `${row.tool.id} liegt wieder im Werkzeugwagen.`)) {
      this.rowKey = `M:${row.tool.id}`;
    }
    this.render();
  }

  private turnCorner(): void {
    const tool = this.currentRow()?.tool;
    if (!tool) return;
    const result = this.options.rotateCorner(tool.id);
    this.setup = this.options.currentSetup();
    this.note = result.ok ? result.message : `✖ ${result.message}`;
    this.render();
  }

  private newEdge(): void {
    const tool = this.currentRow()?.tool;
    if (!tool) return;
    const result = this.options.changePlate(tool.id);
    this.setup = this.options.currentSetup();
    this.note = result.ok ? result.message : `✖ ${result.message}`;
    this.render();
  }

  private openForm(type: FormState['type']): void {
    const tool = this.currentRow()?.tool;
    if (type === 'aendern' && tool) {
      this.form = {
        type,
        error: '',
        draft: {
          kind: tool.kind,
          id: tool.id,
          insertAngle: String(tool.insertAngle ?? 80),
          noseRadius: num(tool.noseRadius),
          cuttingWidth: num(tool.cuttingWidth),
          diameter: num(tool.diameter ?? 8),
          overhang: num(tool.overhang),
          lengthX: num(tool.lengthX),
          lengthZ: num(tool.lengthZ),
        },
      };
    } else if (type === 'verschleiss' && tool) {
      this.form = { type, error: '', draft: { id: tool.id, wearX: num(tool.wearX), wearZ: num(tool.wearZ) } };
    } else if (type === 'nullpunkt') {
      const offset = this.setup.workOffsets[this.offsetName];
      this.form = { type, error: '', draft: { id: this.offsetName, X: num(offset.X), Z: num(offset.Z) } };
    } else {
      return;
    }
    this.render();
  }

  private formFields(): FormField[] {
    const form = this.form;
    if (!form) return [];
    if (form.type === 'verschleiss') {
      return [
        { key: 'id', label: 'Werkzeug', readOnly: true },
        { key: 'wearX', label: 'ΔX Verschleiß', unit: 'mm Ø' },
        { key: 'wearZ', label: 'ΔZ Verschleiß', unit: 'mm' },
      ];
    }
    if (form.type === 'nullpunkt') {
      return [
        { key: 'id', label: 'Nullpunkt', readOnly: true },
        { key: 'X', label: 'X', unit: 'mm' },
        { key: 'Z', label: 'Z', unit: 'mm' },
      ];
    }
    const kind = form.draft.kind as ToolKind;
    const fields: FormField[] = [
      { key: 'kind', label: 'Typ', options: KIND_OPTIONS, readOnly: true },
      { key: 'id', label: 'Name', readOnly: true },
    ];
    if (kind === 'drehen-aussen' || kind === 'drehen-innen') {
      if (kind === 'drehen-innen') fields.push({ key: 'diameter', label: 'Schaft-Ø', readOnly: true, unit: `mm (ab Bohrung Ø ${num(boringBarGeometry(parseDecimal(form.draft.diameter ?? '8') ?? 8).minBore)})` });
      fields.push(
        { key: 'insertAngle', label: 'Plattenwinkel', readOnly: true, unit: '°', options: ['35', '55', '80'].map((v) => ({ value: v, label: `${v}°` })) },
        { key: 'noseRadius', label: 'Eckenradius rε', readOnly: true, unit: 'mm' },
      );
    } else if (kind === 'abstecher') {
      fields.push({ key: 'cuttingWidth', label: 'Schneidenbreite', readOnly: true, unit: 'mm' });
    } else {
      fields.push(
        { key: 'diameter', label: 'Durchmesser', readOnly: true, unit: 'mm' },
        { key: 'insertAngle', label: 'Spitzenwinkel', readOnly: true, unit: '°' },
      );
    }
    if (!isDrillKind(kind)) fields.push({ key: 'overhang', label: 'Ausspannung', unit: `mm (ruhig bis ${num(overhangLimit({ kind, cuttingWidth: parseDecimal(form.draft.cuttingWidth ?? '3') ?? 3, diameter: parseDecimal(form.draft.diameter ?? '8') }))})` });
    fields.push({ key: 'lengthX', label: 'Länge X', unit: 'mm' }, { key: 'lengthZ', label: 'Länge Z', unit: 'mm' });
    return fields;
  }

  private acceptForm(): void {
    const form = this.form;
    if (!form) return;
    const numberOf = (key: string): number | null => parseDecimal(form.draft[key] ?? '');
    const fields = this.formFields().filter((field) => !field.readOnly && !field.options && field.key !== 'id');
    const bad = fields.filter((field) => numberOf(field.key) === null).map((field) => field.label);
    if (bad.length > 0) {
      form.error = `Keine gültige Zahl: ${bad.join(', ')} (Komma oder Punkt sind erlaubt).`;
      this.render();
      return;
    }
    const table = this.setup.toolTable;
    if (form.type === 'nullpunkt') {
      const name = form.draft.id as WorkOffsetName;
      this.setup = { ...this.setup, workOffsets: { ...this.setup.workOffsets, [name]: { X: numberOf('X')!, Z: numberOf('Z')! } } };
      this.options.onChange(this.setup);
      this.note = `${name} gespeichert.`;
      this.form = null;
      this.render();
      return;
    }
    if (form.type === 'verschleiss') {
      const tool = findTool(table, form.draft.id ?? '');
      if (!tool) return;
      if (this.apply(updateTool(table, { ...tool, wearX: numberOf('wearX')!, wearZ: numberOf('wearZ')! }), `${tool.id}: Verschleißkorrektur gespeichert.`)) {
        this.form = null;
      }
      this.render();
      return;
    }
    // Die Geometrie gehört zum gekauften Werkzeug; ändern lassen sich nur die Längen
    const old = findTool(table, form.draft.id ?? '');
    if (!old) return;
    const changed: ToolEntry = { ...old, lengthX: numberOf('lengthX')!, lengthZ: numberOf('lengthZ')! };
    const overhang = isDrillKind(old.kind) ? old.overhang : numberOf('overhang')!;
    const moved = overhang !== old.overhang;
    const clamped = moved ? setOverhang(table, old.id, overhang) : { ok: true as const, table };
    if (!clamped.ok) {
      this.apply(clamped, '');
      this.render();
      return;
    }
    const result = updateTool(clamped.table, { ...changed, overhang, measured: moved ? false : old.measured });
    const note = !moved
      ? `${old.id} geändert.`
      : `${old.id} ist jetzt ${num(overhang)} mm ausgespannt. Vermiss es neu.${overhang > overhangLimit(old) ? ' Achtung: zu weit, es schwingt. Das gibt raue Flächen und kann die Schneide kosten.' : ''}`;
    if (this.apply(result, note)) this.form = null;
    this.render();
  }

  private cancelForm(): void {
    this.form = null;
    this.note = '';
    this.render();
  }

  // -------------------------------------------------- Darstellung

  render(): void {
    const titles: Record<OffsetTab, string> = { liste: 'Werkzeugliste', verschleiss: 'Werkzeugverschleiß', nullpunkte: 'Nullpunktverschiebung' };
    const title = el('div', 'dt-window-title', `Parameter · ${titles[this.tab]}`);
    const tabs = el('div', 'dt-tabs');
    for (const [tab, label] of [['liste', 'Werkzeugliste'], ['verschleiss', 'Werkzeugverschleiß'], ['nullpunkte', 'Nullpunkte']] as const) {
      const button = el('button', this.tab === tab ? 'dt-tab dt-active' : 'dt-tab', label);
      button.type = 'button';
      button.addEventListener('click', () => this.setTab(tab));
      tabs.append(button);
    }
    const body = el('div', 'dt-offset-body');
    body.append(this.tab === 'liste' ? this.toolList() : this.tab === 'verschleiss' ? this.wearList() : this.offsetList());
    const footer = el('div', 'dt-offset-footer');
    if (this.form) footer.append(this.renderForm());
    else footer.append(el('div', this.note.startsWith('✖') ? 'dt-issue fehler' : 'dt-offset-note', this.note || this.defaultNote()));
    this.element.replaceChildren(title, tabs, body, footer);
    this.element.querySelector('.dt-selected')?.scrollIntoView({ block: 'nearest' });
    this.setKeys();
    if (this.form) {
      const first = [...this.inputs.values()].find((input) => !input.disabled);
      first?.focus();
      if (first instanceof HTMLInputElement) first.select();
    }
  }

  private defaultNote(): string {
    if (this.tab === 'liste') return 'Neue Werkzeuge kaufst du am Büro-PC. Im Programm sind alle wählbar, laufen kann es nur mit Werkzeugen im Revolver. Länge X und Z misst du in JOG mit „Werkzeug vermessen“.';
    if (this.tab === 'verschleiss') return 'Verschleiß entsteht beim Bearbeiten an der Maschine. ΔX/ΔZ korrigieren das Maß, z. B. ΔX = −0,05 macht den Ø 0,05 mm kleiner.';
    return 'Nullpunkte setzt du in JOG mit „Werkstück vermessen“ (Auto oder Z ankratzen). Das Programm nutzt ' + this.options.activeOffset + '.';
  }

  private table(headers: string[], className: string): { table: HTMLTableElement; body: HTMLTableSectionElement } {
    const table = el('table', `dt-steps dt-offset-table ${className}`);
    const head = el('tr');
    for (const header of headers) head.append(el('th', undefined, header));
    const body = el('tbody');
    table.append(el('thead'), body);
    table.tHead!.append(head);
    return { table, body };
  }

  private toolRowElement(row: ToolRow, cells: (string | Node)[]): HTMLTableRowElement {
    const tr = el('tr');
    if (row.key === this.rowKey) tr.classList.add('dt-selected');
    if (!row.tool) tr.classList.add('dt-tool-empty');
    if (this.placing && row.slot !== null && !row.tool) tr.classList.add('dt-tool-target');
    for (const cell of cells) {
      const td = el('td');
      td.append(cell);
      tr.append(td);
    }
    tr.addEventListener('click', () => {
      this.rowKey = row.key;
      this.render();
    });
    return tr;
  }

  private toolList(): HTMLElement {
    const { table, body } = this.table(['Platz', 'Typ', 'Name', 'D', 'Ausspann.', 'Länge X', 'Länge Z', 'rε', 'SL', 'Winkel', 'B / Ø'], 'dt-tool-list');
    let magazine = false;
    for (const row of this.rows()) {
      if (row.slot === null && !magazine) {
        magazine = true;
        const tr = el('tr', 'dt-tool-section-row');
        const td = el('td', undefined, 'Werkzeugwagen');
        td.colSpan = 11;
        tr.append(td);
        body.append(tr);
      }
      const t = row.tool;
      if (!t) {
        body.append(this.toolRowElement(row, [placeText(row), '', '— frei —', '', '', '', '', '', '', '', '']));
        continue;
      }
      body.append(
        this.toolRowElement(row, [
          placeText(row),
          toolIcon(t),
          t.id,
          '1',
          isDrillKind(t.kind) ? num(t.overhang) : `${num(t.overhang)}${t.overhang > overhangLimit(t) ? ' !' : ''}`,
          num(t.lengthX),
          num(t.lengthZ),
          t.kind === 'drehen-aussen' || t.kind === 'drehen-innen' ? num(t.noseRadius) : '—',
          String(t.cuttingEdgePosition || '—'),
          t.insertAngle === null ? '—' : `${t.insertAngle}°`,
          t.kind === 'abstecher' ? `B ${num(t.cuttingWidth)}` : isDrillKind(t.kind) || t.kind === 'drehen-innen' ? `Ø ${num(t.diameter ?? 0)}` : '—',
        ]),
      );
    }
    return table;
  }

  private wearList(): HTMLElement {
    const material = findMaterial(this.options.materialId);
    const { table, body } = this.table(['Platz', 'Typ', 'Name', 'ΔX', 'ΔZ', 'Standzeit', 'Schnittzeit', 'Verschleiß', 'Ecke', 'Platten'], 'dt-wear-list');
    for (const row of this.rows()) {
      const t = row.tool;
      if (!t) continue;
      const constants = material ? taylorConstants(material, t.cuttingMaterial) : null;
      const range = material ? (t.cuttingMaterial === 'HM' ? material.vcCarbide : material.vcHss) : null;
      const vcMid = range ? Math.round((range[0] + range[1]) / 2) : null;
      const life = constants && vcMid ? `${num(taylorToolLife(vcMid, constants), 1)} min (vc ${vcMid})` : 'ungeeignet';
      const percent = Math.round(t.wear * 100);
      const bar = el('div', 'dt-wear-bar');
      const fill = el('div', `dt-wear-fill ${wearState(t.wear)}`);
      fill.style.width = `${Math.min(100, percent)}%`;
      bar.append(fill);
      const cell = el('div', 'dt-wear-cell');
      cell.append(bar, el('span', undefined, t.broken ? 'gebrochen' : `${percent} %`));
      const plates = this.options.plateStock(t);
      const corners = insertCorners(t);
      body.append(this.toolRowElement(row, [placeText(row), toolIcon(t), t.id, num(t.wearX), num(t.wearZ), life, `${num(t.cuttingMinutes, 1)} min`, cell, corners === 0 ? '–' : `${(t.cornerNo ?? 0) + 1}/${corners}`, plates === null ? '–' : String(plates)]));
    }
    return table;
  }

  private offsetList(): HTMLElement {
    const { table, body } = this.table(['Nullpunkt', 'X', 'Z', ''], 'dt-offset-list');
    for (const name of WORK_OFFSET_NAMES) {
      const offset = this.setup.workOffsets[name];
      const tr = el('tr');
      if (name === this.offsetName) tr.classList.add('dt-selected');
      for (const text of [name, num(offset.X), num(offset.Z), name === this.options.activeOffset ? '◂ im Programm' : '']) tr.append(el('td', undefined, text));
      tr.addEventListener('click', () => {
        this.offsetName = name;
        this.render();
      });
      body.append(tr);
    }
    return table;
  }

  private renderForm(): HTMLElement {
    const form = this.form!;
    const box = el('div', 'dt-offset-form');
    const titles: Record<FormState['type'], string> = {
      aendern: 'Ausspannung und Längen ändern',
      verschleiss: 'Verschleißkorrektur',
      nullpunkt: 'Nullpunkt ändern',
    };
    box.append(el('div', 'dt-title', titles[form.type]));
    const grid = el('div', 'dt-form');
    this.inputs.clear();
    for (const field of this.formFields()) {
      const label = el('label');
      label.append(el('b', undefined, field.label));
      let input: HTMLInputElement | HTMLButtonElement;
      if (field.options) {
        input = dropdown(field.options, form.draft[field.key] ?? '', (value) => {
          form.draft[field.key] = value;
          this.render();
          this.inputs.get(field.key)?.focus();
        });
      } else {
        const text = el('input', 'dt-input');
        text.type = 'text';
        text.spellcheck = false;
        text.autocomplete = 'off';
        text.value = form.draft[field.key] ?? '';
        text.addEventListener('input', () => {
          form.draft[field.key] = field.key === 'id' ? text.value.toUpperCase() : text.value;
        });
        input = text;
      }
      input.disabled = field.readOnly === true;
      input.dataset.offset = field.key;
      this.inputs.set(field.key, input);
      grid.append(label, input, el('span', 'dt-unit', field.unit ?? ''));
    }
    box.append(grid);
    if (form.error) box.append(el('div', 'dt-issue fehler', `✖ ${form.error}`));
    return box;
  }

  private setKeys(): void {
    const tabs: Softkey[] = [
      { label: 'Werkzeug-\nliste', action: () => this.setTab('liste'), active: this.tab === 'liste' },
      { label: 'Werkzeug-\nverschleiß', action: () => this.setTab('verschleiss'), active: this.tab === 'verschleiss' },
      { label: 'Null-\npunkte', action: () => this.setTab('nullpunkte'), active: this.tab === 'nullpunkte' },
      EMPTY,
      EMPTY,
      EMPTY,
      EMPTY,
      { label: 'Schließen', action: () => this.options.onClose() },
    ];
    if (this.form) {
      this.host.setSoftkeys(tabs.map((key) => ({ ...key, disabled: true })), [
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        { label: 'Ab-\nbrechen\n(Esc)', action: () => this.cancelForm() },
        { label: 'Über-\nnehmen\n(Enter)', action: () => this.acceptForm() },
      ]);
      return;
    }
    const row = this.currentRow();
    const tool = row?.tool ?? null;
    let vertical: Softkey[];
    if (this.tab === 'liste' && this.placing) {
      const target = row && row.slot !== null && !row.tool;
      vertical = [
        { label: 'Hier\nladen\n(Enter)', action: () => this.placeHere(), disabled: !target },
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        { label: 'Ab-\nbrechen\n(Esc)', action: () => this.cancelPlacing() },
        EMPTY,
      ];
    } else if (this.tab === 'liste') {
      vertical = [
        { label: 'Aus-\nspannung\nLängen', action: () => this.openForm('aendern'), disabled: !tool },
        { label: 'Laden', action: () => this.loadSelected(), disabled: !tool || row?.slot !== null },
        { label: 'Entladen', action: () => this.unloadSelected(), disabled: !tool || row?.slot === null },
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
      ];
    } else if (this.tab === 'verschleiss') {
      vertical = [
        { label: 'Ändern\nΔX / ΔZ', action: () => this.openForm('verschleiss'), disabled: !tool },
        { label: 'Neue\nPlatte', action: () => this.newEdge(), disabled: !tool || this.options.plateStock(tool) === null },
        { label: 'Ecke\ndrehen', action: () => this.turnCorner(), disabled: !tool || insertCorners(tool) === 0 },
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
        EMPTY,
      ];
    } else {
      vertical = [{ label: 'Ändern', action: () => this.openForm('nullpunkt') }, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY];
    }
    this.host.setSoftkeys(tabs, vertical);
  }

  /** true, wenn die Taste hier verarbeitet wurde */
  handleKey(event: KeyboardEvent): boolean {
    if (this.form) {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.acceptForm();
        return true;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        this.cancelForm();
        return true;
      }
      return false;
    }
    if (this.placing && (event.key === 'Enter' || event.key === 'Escape')) {
      event.preventDefault();
      if (event.key === 'Enter') this.placeHere();
      else this.cancelPlacing();
      return true;
    }
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      this.moveSelection(event.key === 'ArrowUp' ? -1 : 1);
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.openForm(this.tab === 'liste' ? 'aendern' : this.tab === 'verschleiss' ? 'verschleiss' : 'nullpunkt');
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.options.onClose();
      return true;
    }
    return false;
  }

  /** Formular offen (dann gehen Ziffern ins Eingabefeld statt auf die Softkeys) */
  get editing(): boolean {
    return this.form !== null;
  }
}
