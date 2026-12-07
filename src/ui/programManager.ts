import { dropdown } from './dropdown';
import {
  createFolder,
  cleanProgramName,
  deleteFolder,
  emptyProgram,
  freeCopyName,
  folderDepth,
  folderName,
  isInside,
  MAX_DEPTH,
  movedPath,
  renameFolder,
  TUTORIAL_FOLDER,
} from '../cnc/programLibrary';
import { BAUER_DL180 } from '../data/machines';
import { findMaterial, MATERIALS } from '../data/materials';
import type { ProgramHeader } from '../cnc/program';
import type { DrawingArchive, DrawingDirectory } from '../core/drawings';
import { findPart } from '../data/parts';
import { DrawingDirectoryWindow, itemKey } from './drawingDirectory';
import { el, EMPTY, NO_KEYS, type Softkey } from './dom';
import type { ManagedProgram } from '../core/programStore';

/**
 * Programm-Manager: Ordnerbaum links, Programme des Ordners rechts. Neue Programme und
 * Ordner anlegen, umbenennen, kopieren, verschieben, löschen.
 */
export interface LibraryState {
  programs: ManagedProgram[];
  folders: string[];
}

export interface ProgramManagerHost {
  setSoftkeys(keys: Softkey[], vertical?: Softkey[]): void;
  /** Bibliothek hat sich geändert (übernehmen und speichern) */
  changed(library: LibraryState): void;
  open(file: ManagedProgram): void;
  close(): void;
  /** Programm, das gerade auf der Steuerung liegt */
  activeId(): string;
  drawings: DrawingArchive;
  directory(): DrawingDirectory;
  /** Startwerte für den Programmkopf zu einem Teil */
  blankFor(partId: string, orderId: number | null): Partial<ProgramHeader>;
  /** Auftragsnummer zur Anzeige, null = den Auftrag gibt es nicht (mehr) */
  orderNumber(orderId: number): string | null;
}

type Form =
  | { type: 'programm'; name: string; materialId: string; partId: string; orderId: number | null }
  | { type: 'ordner'; name: string }
  | { type: 'umbenennen'; name: string }
  /** Einfügen, aber der Name ist im Zielordner schon vergeben */
  | { type: 'einfuegen'; name: string; taken: string };

/** Programm einem Auftrag zuordnen (null = keinem) */
function withOrder(file: ManagedProgram, orderId: number | null): ManagedProgram {
  const { orderId: _old, ...rest } = file;
  return orderId === null ? rest : { ...rest, orderId };
}

function uniqueId(programs: readonly ManagedProgram[]): string {
  const ids = new Set(programs.map((p) => p.id));
  const base = `program-${Date.now()}`;
  let id = base;
  for (let n = 1; ids.has(id); n++) id = `${base}-${n}`;
  return id;
}

export class ProgramManager {
  readonly element = el('div', 'dt-program-manager');
  private programs: ManagedProgram[];
  private folders: string[];
  /** geöffneter Ordner */
  private folder: string;
  private selectedId: string | null;
  private clipboard: { action: 'copy' | 'cut'; file: ManagedProgram } | null = null;
  private form: Form | null = null;
  private directory: DrawingDirectoryWindow | null = null;
  private note = '';
  private error = false;
  private lastClick: { id: string; time: number } | null = null;

  constructor(
    private readonly host: ProgramManagerHost,
    library: LibraryState,
  ) {
    this.programs = [...library.programs];
    this.folders = [...library.folders];
    const active = this.programs.find((p) => p.id === host.activeId());
    this.folder = active?.folder ?? TUTORIAL_FOLDER;
    this.selectedId = active?.id ?? null;
    this.render();
  }

  get editing(): boolean {
    return this.form !== null || this.directory !== null;
  }

  /** Was gerade offen ist (fürs Tutorial) */
  get view(): { form: string | null; partId: string; directory: boolean; generator: boolean; folder: string } {
    return {
      form: this.form?.type ?? null,
      partId: this.form?.type === 'programm' ? this.form.partId : '',
      directory: this.directory !== null,
      generator: this.directory?.generatorOpen ?? false,
      folder: this.folder,
    };
  }

  private get selected(): ManagedProgram | undefined {
    return this.programs.find((p) => p.id === this.selectedId);
  }

  private get filesHere(): ManagedProgram[] {
    return this.programs.filter((p) => p.folder === this.folder);
  }

  private commit(note: string): void {
    this.note = note;
    this.error = false;
    this.host.changed({ programs: [...this.programs], folders: [...this.folders] });
    this.render();
  }

  private fail(message: string): void {
    this.note = message;
    this.error = true;
    this.render();
  }

  // ------------------------------------------------------------ Aktionen

  private openSelected(): void {
    const file = this.selected;
    if (file) this.host.open(file);
  }

  private openForm(form: Form): void {
    this.form = form;
    this.note = '';
    this.error = false;
    this.render();
  }

  private cancelForm(): void {
    this.form = null;
    this.note = '';
    this.error = false;
    this.render();
  }

  private nameTaken(name: string, except: string | null): boolean {
    return this.programs.some((p) => p.id !== except && p.folder === this.folder && p.program.name === name);
  }

  private acceptForm(): void {
    const form = this.form;
    if (!form) return;
    if (form.type === 'ordner') {
      const result = createFolder(this.folders, this.folder, form.name);
      if (!result.ok) return this.fail(result.message);
      this.folders = result.folders;
      this.folder = result.path;
      this.selectedId = null;
      this.form = null;
      return this.commit(`Ordner „${folderName(result.path)}“ angelegt.`);
    }
    if (form.type === 'umbenennen' && !this.selected) {
      const from = this.folder;
      const result = renameFolder(this.folders, from, form.name);
      if (!result.ok) return this.fail(result.message);
      this.folders = result.folders;
      this.folder = result.path;
      this.programs = this.programs.map((p) => ({ ...p, folder: movedPath(p.folder, from, result.path) }));
      this.form = null;
      return this.commit('Ordner umbenannt.');
    }
    const name = cleanProgramName(form.name);
    if (!name) return this.fail('Gib dem Programm einen Namen.');
    const except = form.type === 'umbenennen' ? this.selectedId : form.type === 'einfuegen' && this.clipboard?.action === 'cut' ? this.clipboard.file.id : null;
    if (this.nameTaken(name, except)) return this.fail(`Ein Programm „${name}“ gibt es in diesem Ordner schon.`);
    if (form.type === 'einfuegen') return this.place(name);
    if (form.type === 'umbenennen') {
      this.programs = this.programs.map((p) => (p.id === this.selectedId ? { ...p, program: { ...p.program, name } } : p));
      this.form = null;
      return this.commit('Programm umbenannt.');
    }
    const part = findPart(form.partId);
    const program = emptyProgram(name);
    if (part) Object.assign(program.header, this.host.blankFor(part.id, form.orderId));
    const file: ManagedProgram = withOrder({
      id: uniqueId(this.programs),
      program,
      materialId: part?.material ?? form.materialId,
      partId: part?.id ?? '',
      tutorial: false,
      folder: this.folder,
    }, part ? form.orderId : null);
    this.programs.push(file);
    this.selectedId = file.id;
    this.form = null;
    this.commit(`${name} angelegt.`);
    // gleich weiter in den Arbeitsplan
    this.host.open(file);
  }

  private copy(): void {
    const file = this.selected;
    if (!file) return;
    this.clipboard = { action: 'copy', file: structuredClone(file) };
    this.note = `${file.program.name} kopiert. Öffne den Zielordner und drück „Einfügen“.`;
    this.error = false;
    this.render();
  }

  private cut(): void {
    const file = this.selected;
    if (!file) return;
    this.clipboard = { action: 'cut', file };
    this.note = `${file.program.name} wird verschoben. Öffne den Zielordner und drück „Einfügen“.`;
    this.error = false;
    this.render();
  }

  /** Einfügen; ist der Name im Ordner schon vergeben, fragt ein Fenster nach einem neuen (Vorschlag „(1)“). */
  private paste(): void {
    if (!this.clipboard) return;
    const { action, file } = this.clipboard;
    const name = file.program.name;
    if (action === 'cut' && !this.programs.some((p) => p.id === file.id)) return this.fail('Das Programm gibt es nicht mehr.');
    const except = action === 'cut' ? file.id : null;
    if (!this.nameTaken(name, except)) return this.place(name);
    this.openForm({ type: 'einfuegen', name: freeCopyName(name, (n) => this.nameTaken(n, except)), taken: name });
    this.note = `„${name}“ gibt es in diesem Ordner schon. Zwei Programme mit demselben Namen in einem Ordner gehen nicht: Gib einen anderen Namen ein.`;
    this.error = true;
    this.render();
  }

  /** Programm aus der Zwischenablage unter diesem Namen in den offenen Ordner legen */
  private place(name: string): void {
    if (!this.clipboard) return;
    const { action, file } = this.clipboard;
    this.form = null;
    if (action === 'cut') {
      this.programs = this.programs.map((p) => (p.id === file.id ? { ...p, folder: this.folder, program: { ...p.program, name } } : p));
      this.selectedId = file.id;
      this.clipboard = null;
      return this.commit(`${name} verschoben.`);
    }
    const copy: ManagedProgram = { ...structuredClone(file), id: uniqueId(this.programs), folder: this.folder };
    copy.program.name = name;
    this.programs.push(copy);
    this.selectedId = copy.id;
    this.commit(`${name} eingefügt.`);
  }

  private remove(): void {
    const file = this.selected;
    if (!file) {
      const result = deleteFolder(this.folders, this.folder, this.programs.map((p) => p.folder));
      if (!result.ok) return this.fail(result.message);
      const name = folderName(this.folder);
      this.folders = result.folders;
      this.folder = result.path || TUTORIAL_FOLDER;
      return this.commit(`Ordner „${name}“ gelöscht.`);
    }
    if (this.programs.length <= 1) return this.fail('Das letzte Programm bleibt erhalten.');
    if (file.id === this.host.activeId()) return this.fail('Dieses Programm liegt gerade auf der Steuerung. Öffne zuerst ein anderes.');
    if (!window.confirm(`„${file.program.name}“ löschen?`)) return;
    this.programs = this.programs.filter((p) => p.id !== file.id);
    if (this.clipboard?.file.id === file.id && this.clipboard.action === 'cut') this.clipboard = null;
    this.selectedId = null;
    this.commit(`${file.program.name} gelöscht.`);
  }

  private rename(): void {
    if (!this.selected && this.folder === TUTORIAL_FOLDER) return this.fail('Der Ordner Tutorials behält seinen Namen.');
    this.openForm({ type: 'umbenennen', name: this.selected?.program.name ?? folderName(this.folder) });
  }

  // ------------------------------------------------------------ Darstellung

  private render(): void {
    const tree = el('div', 'dt-manager-tree');
    tree.append(el('div', 'dt-manager-machine', `▾ ${BAUER_DL180.name}`));
    for (const path of this.folders) {
      const count = this.programs.filter((p) => isInside(p.folder, path)).length;
      const row = el('button', 'dt-manager-folder', `${'  '.repeat(folderDepth(path))}└ ${folderName(path)}`);
      row.type = 'button';
      row.append(el('span', 'dt-manager-count', String(count)));
      row.classList.toggle('dt-selected', path === this.folder);
      row.addEventListener('click', () => {
        this.folder = path;
        this.selectedId = null;
        this.form = null;
        this.note = '';
        this.render();
      });
      tree.append(row);
    }

    const files = el('div', 'dt-manager-files');
    files.append(el('div', 'dt-manager-path', `${BAUER_DL180.name} / ${this.folder.replaceAll('/', ' / ')}`));
    if (this.filesHere.length === 0) files.append(el('div', 'dt-manager-empty', 'Hier liegen keine Programme. Mit „Neu“ legst du eins an.'));
    for (const file of this.filesHere) files.append(this.fileRow(file));

    const right = el('div', 'dt-manager-right');
    right.append(files);
    if (this.form) right.append(this.renderForm(this.form));
    if (this.note) right.append(el('div', this.error ? 'dt-issue fehler' : 'dt-offset-note', this.error ? `✖ ${this.note}` : this.note));
    const content = el('div', 'dt-manager-content');
    content.append(tree, right);
    this.element.replaceChildren(el('div', 'dt-window-title', 'Programm-Manager'), content);
    if (this.directory) {
      this.element.append(this.directory.element);
      this.directory.render();
      return;
    }
    this.setKeys();
    const first = this.element.querySelector<HTMLInputElement>('input');
    first?.focus();
    first?.select();
  }

  private fileRow(file: ManagedProgram): HTMLButtonElement {
    const row = el('button', 'dt-manager-file', file.program.name);
    row.type = 'button';
    const part = findPart(file.partId);
    const steps = file.program.steps.length;
    const order = file.orderId === undefined ? null : this.host.orderNumber(file.orderId);
    row.append(el('span', 'dt-manager-info', `${order ? `${order} · ` : ''}${part ? `${part.drawingNumber} ${part.name}` : 'frei'} · ${findMaterial(file.materialId)?.name ?? '?'} · ${steps} ${steps === 1 ? 'Schritt' : 'Schritte'}`));
    row.classList.toggle('dt-selected', file.id === this.selectedId);
    row.classList.toggle('dt-cut', this.clipboard?.action === 'cut' && this.clipboard.file.id === file.id);
    // Das Neuzeichnen verschluckt den Doppelklick des Browsers, darum selbst erkennen
    row.addEventListener('click', () => {
      const now = performance.now();
      const isDouble = this.lastClick?.id === file.id && now - this.lastClick.time < 400;
      this.lastClick = isDouble ? null : { id: file.id, time: now };
      this.selectedId = file.id;
      this.form = null;
      this.note = '';
      if (isDouble) this.openSelected();
      else this.render();
    });
    return row;
  }

  private renderForm(form: Form): HTMLElement {
    const box = el('div', 'dt-manager-form');
    const title = form.type === 'programm' ? `Neues Programm in „${folderName(this.folder)}“` : form.type === 'ordner' ? `Neuer Ordner in „${folderName(this.folder)}“` : form.type === 'einfuegen' ? `„${form.taken}“ gibt es hier schon` : 'Umbenennen';
    box.append(el('div', 'dt-title', title));
    const grid = el('div', 'dt-form');
    const label = (text: string) => {
      const l = el('label');
      l.append(el('b', undefined, text));
      return l;
    };
    const name = el('input', 'dt-input');
    name.type = 'text';
    name.spellcheck = false;
    name.autocomplete = 'off';
    name.maxLength = 24;
    name.value = form.name;
    name.addEventListener('input', () => {
      form.name = name.value;
    });
    grid.append(label('Name'), name, el('span', 'dt-unit', form.type === 'programm' ? 'z. B. HB0042_S1' : ''));
    if (form.type === 'programm') {
      const select = (options: readonly (readonly [string, string])[], value: string, onChange: (v: string) => void, disabled = false) => {
        const s = dropdown(options.map(([v, label]) => ({ value: v, label })), value, (v) => {
          onChange(v);
          this.render();
        });
        s.disabled = disabled;
        return s;
      };
      const part = findPart(form.partId);
      const drawing = el('button', 'dt-input dt-tool-button');
      drawing.type = 'button';
      drawing.title = 'Zeichnungsverzeichnis öffnen';
      const order = form.orderId === null ? null : this.host.orderNumber(form.orderId);
      drawing.append(el('span', undefined, part ? `${order ? `${order} · ` : ''}${part.drawingNumber} ${part.name}` : 'keine (freies Programm)'), el('span', 'dt-tool-button-arrow', '▸'));
      drawing.addEventListener('click', () => this.openDirectory());
      grid.append(
        label('Zeichnung'),
        drawing,
        el('span', 'dt-unit', part ? (order ? 'Auftrag' : '') : 'ohne Prüfmaße'),
        label('Werkstoff'),
        select(MATERIALS.map((m) => [m.id, m.name] as const), part?.material ?? form.materialId, (v) => {
          form.materialId = v;
        }, part !== undefined),
        el('span', 'dt-unit', part ? 'laut Zeichnung' : ''),
      );
    }
    box.append(grid);
    return box;
  }

  private setKeys(): void {
    if (this.form) {
      this.host.setSoftkeys(NO_KEYS, [
        EMPTY, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY,
        { label: 'Ab-\nbrechen\n(Esc)', action: () => this.cancelForm() },
        { label: 'Über-\nnehmen\n(Enter)', action: () => this.acceptForm() },
      ]);
      return;
    }
    const file = this.selected;
    this.host.setSoftkeys([
      { label: 'Öffnen', action: () => this.openSelected(), disabled: !file },
      { label: 'Neu', action: () => this.openForm({ type: 'programm', name: '', materialId: '11SMnPb30', partId: '', orderId: null }) },
      { label: 'Neuer\nOrdner', action: () => this.openForm({ type: 'ordner', name: '' }), disabled: folderDepth(this.folder) >= MAX_DEPTH },
      { label: 'Kopieren', action: () => this.copy(), disabled: !file },
      { label: 'Aus-\nschneiden', action: () => this.cut(), disabled: !file },
      { label: 'Einfügen', action: () => this.paste(), disabled: !this.clipboard },
      { label: file ? 'Löschen' : 'Ordner\nlöschen', action: () => this.remove() },
      { label: 'Schließen', action: () => this.host.close() },
    ], [
      { label: 'Um-\nbenennen', action: () => this.rename() },
      { label: 'Ordner in\noberster\nEbene', action: () => this.newTopFolder() },
      { label: 'Zeich-\nnungs-\nverzeichnis', action: () => this.openDirectory() }, EMPTY, EMPTY, EMPTY, EMPTY, EMPTY,
    ]);
  }

  // ------------------------------------------------------------ Zeichnungen

  /** Zeichnung fürs neue Programm wählen, dem markierten Programm zuordnen oder ein neues damit beginnen */
  private openDirectory(): void {
    const form = this.form?.type === 'programm' ? this.form : null;
    const file = form ? undefined : this.selected;
    this.directory = new DrawingDirectoryWindow({
      setSoftkeys: (keys, vertical) => this.host.setSoftkeys(keys, vertical),
      drawings: this.host.drawings,
      directory: () => this.host.directory(),
      acceptLabel: form ? 'Über-\nnehmen' : file ? 'Zu-\nordnen' : 'Neues\nProgramm',
      cancel: () => this.closeDirectory(),
      choose: (partId, orderId) => {
        const part = findPart(partId);
        this.directory = null;
        if (form) {
          form.partId = partId;
          form.orderId = orderId;
          this.render();
        } else if (file) {
          this.programs = this.programs.map((p) => (p.id === file.id ? withOrder({ ...p, partId, materialId: part?.material ?? p.materialId }, orderId) : p));
          const order = orderId === null ? null : this.host.orderNumber(orderId);
          this.commit(`${file.program.name}: ${part ? `Zeichnung ${part.drawingNumber}${order ? `, Auftrag ${order}` : ''} zugeordnet` : 'ohne Zeichnung'}.`);
        } else this.openForm({ type: 'programm', name: '', materialId: part?.material ?? '11SMnPb30', partId, orderId });
      },
    }, form ? itemKey(form.partId, form.orderId) : file ? itemKey(file.partId, file.orderId ?? null) : '');
    this.render();
  }

  private closeDirectory(): void {
    this.directory = null;
    this.render();
  }

  private newTopFolder(): void {
    this.folder = '';
    this.selectedId = null;
    this.openForm({ type: 'ordner', name: '' });
  }

  /** true, wenn die Taste hier verarbeitet wurde */
  handleKey(event: KeyboardEvent): boolean {
    if (this.directory) return this.directory.handleKey(event);
    if (this.form) {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.acceptForm();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (this.folder === '') this.folder = TUTORIAL_FOLDER;
        this.cancelForm();
      } else return false;
      return true;
    }
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (event.key === 'Escape') this.host.close();
    else if (event.key === 'Enter') this.openSelected();
    else if (event.key === 'Delete') this.remove();
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') this.step(event.key === 'ArrowUp' ? -1 : 1);
    else if (ctrl && key === 'c') this.copy();
    else if (ctrl && key === 'x') this.cut();
    else if (ctrl && key === 'v') this.paste();
    else return false;
    event.preventDefault();
    return true;
  }

  private step(delta: number): void {
    const files = this.filesHere;
    if (files.length === 0) return;
    const now = files.findIndex((f) => f.id === this.selectedId);
    this.selectedId = files[Math.min(files.length - 1, Math.max(0, now + delta))]!.id;
    this.render();
  }
}
