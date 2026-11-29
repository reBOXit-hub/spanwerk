import { PALETTE as P } from '../art/palette';
import type { Game, NewGameSetup } from '../core/game';
import { cleanCompany, createSave, DEFAULT_COMPANY, MAX_COMPANY, type SaveData } from '../core/save';
import { AUTO_SLOTS, describeInfo, exportName, exportText, formatSavedAt, importText, MANUAL_SLOTS, QUICK_SLOT, saveInfo, slotLabel, type SaveInfo, type SlotEntry, type SlotId } from '../core/saveSlots';
import { AUTOSAVE_CHOICES, type ParticleAmount, type Settings, type TextSpeed } from '../core/settings';
import { HELP_LEVELS, type HelpLevel } from '../core/tutorialState';
import { DIFFICULTIES, type DifficultyId } from '../data/difficulty';
import { LESSONS } from '../data/lessons';
import { el } from './dom';
import { keycap, keycapPressed } from './theme';
import { freeSlot, loadCurrent, manualSaveAllowed, saveToSlot } from './gameStorage';
import { saveStore } from './saveStore';
import { changeSettings, settings } from './settingsStore';

/** Haupt- und Pausenmenü: Seiten mit Knöpfen, Speicherplätzen, Einstellungen und Lektionen (HTML, interne Pixel). */

export const MENU_CSS = `
.mn-menu { pointer-events:auto; color:${P.white}; font-size:9px; line-height:12px; }
.mn-menu * { box-sizing:border-box; }
.mn-list { display:flex; flex-direction:column; gap:5px; width:168px; }
.mn-item { position:relative; font:inherit; font-size:11px; line-height:14px; font-weight:600; text-align:left; padding:4px 10px 4px 22px; color:#f3e3bd; cursor:pointer;
  background:linear-gradient(180deg, #6a4429, #4a2f1d 60%, #3a2416); border:1px solid #1d120a; border-radius:3px;
  box-shadow:inset 0 1px 0 #a9744a, inset 0 -2px 0 #00000040, 0 2px 3px #00000080; transition:transform 90ms, background 90ms; }
.mn-item::before { content:''; position:absolute; left:8px; top:8px; width:6px; height:6px; background:#8a5a34; transform:rotate(45deg); box-shadow:inset 0 0 0 1px #2b1a0e; }
.mn-item small { display:block; font-size:8px; line-height:10px; font-weight:400; color:#e0b98a; }
.mn-item:hover:not(:disabled), .mn-item:focus-visible { transform:translateX(5px); outline:none; color:#fff7dd; background:linear-gradient(180deg, #8a5a34, #6a4429 60%, #4a2f1d); }
.mn-item:hover:not(:disabled)::before, .mn-item:focus-visible::before { background:${P.warnYellow}; box-shadow:0 0 5px ${P.warnYellow}; }
.mn-item:active:not(:disabled) { transform:translateX(5px) translateY(1px); }
.mn-item:disabled { color:#8b7a66; cursor:default; }
.mn-item.main { background:linear-gradient(180deg, #7fae6a, #4f7a5a 60%, #3c5f46); color:#fffdf2; box-shadow:inset 0 1px 0 #c6f0b5, inset 0 -2px 0 #00000040, 0 2px 3px #00000080; }
.mn-item.main small { color:#dff2d4; }
.mn-item.main:hover { background:linear-gradient(180deg, #94c47d, #5d8f69 60%, #457052); }
.mn-menu .ws-btn { font:inherit; font-size:9px; line-height:11px; font-weight:600; padding:1px 7px; ${keycap('#f3e3bd', '#c79a56', '#2b1a0e')} cursor:pointer; white-space:nowrap; }
.mn-menu .ws-btn:hover:not(:disabled) { background:linear-gradient(180deg, #fff3cf, #efc25a); }
.mn-menu .ws-btn:active:not(:disabled) { ${keycapPressed} }
.mn-menu .ws-btn:focus-visible { outline:2px solid ${P.warnYellow}; }
.mn-menu .ws-btn.on { background:linear-gradient(180deg, #c9f3ec, ${P.coolant}); }
.mn-menu .ws-btn.go { background:linear-gradient(180deg, #c6f0b5, #69b45a); }
.mn-menu .ws-btn.stop { background:linear-gradient(180deg, #f5b3a7, #d0503c); color:${P.white}; }
.mn-panel { display:flex; flex-direction:column; width:var(--mn-width, 372px); max-height:var(--mn-height, 300px); color:${P.night}; background:#fbf6ea; border:2px solid #4a2f1d; border-radius:5px;
  box-shadow:0 0 0 2px #8a5a34, 0 8px 22px #000000b3; overflow:hidden; animation:mn-in 160ms ease-out; }
@keyframes mn-in { from { opacity:0; transform:translateY(8px); } to { opacity:1; transform:none; } }
.mn-title { flex:none; display:flex; justify-content:space-between; align-items:center; padding:3px 8px; color:#fff7dd; background:linear-gradient(180deg, #6a4429, #4a2f1d); font-size:11px; line-height:14px; font-weight:bold; letter-spacing:0.3px; }
.mn-body { flex:1; min-height:0; overflow-y:auto; padding:7px 9px; scrollbar-width:thin; }
.mn-foot { flex:none; display:flex; gap:6px; justify-content:flex-end; align-items:center; padding:5px 9px 7px; border-top:1px solid #d8c9a8; }
.mn-foot .mn-note { flex:1; }
.mn-note { color:#6a5138; }
.mn-note.bad { color:#a3281a; font-weight:bold; }
.mn-note.good { color:${P.greenDark}; font-weight:bold; }
.mn-row { display:grid; grid-template-columns:118px 1fr; gap:3px 8px; align-items:center; margin-bottom:5px; }
.mn-row > span { color:#6a5138; }
.mn-choices { display:flex; flex-wrap:wrap; gap:3px; }
.mn-sub { margin:7px 0 4px; padding-bottom:1px; font-weight:bold; border-bottom:1px solid #b9a27a; }
.mn-sub:first-child { margin-top:0; }
.mn-input { font:inherit; font-size:10px; height:17px; width:100%; padding:0 5px; color:${P.night}; background:#fff; border:1px solid #8a5a34; border-radius:3px; outline:none; user-select:text; }
.mn-input:focus { box-shadow:0 0 0 2px ${P.warnYellow}; }
.mn-card { display:block; width:100%; margin-bottom:4px; padding:4px 7px 5px 24px; position:relative; font:inherit; text-align:left; color:inherit; background:#f3e9d2; border:1px solid #cdb98f; border-radius:4px; cursor:pointer; }
.mn-card::before { content:''; position:absolute; left:8px; top:7px; width:8px; height:8px; border-radius:50%; background:#fff; box-shadow:inset 0 0 0 1px #8a5a34; }
.mn-card:hover { background:#fff7dd; }
.mn-card.on { background:#e4f1dc; border-color:${P.machineGreen}; box-shadow:inset 0 0 0 1px ${P.machineGreen}; }
.mn-card.on::before { background:radial-gradient(circle, ${P.machineGreen} 45%, #fff 50%); }
.mn-card b { display:block; font-size:10px; }
.mn-card span { color:#5a4630; }
.mn-slot { display:grid; grid-template-columns:78px 1fr auto; gap:6px; align-items:center; margin-bottom:3px; padding:4px 6px; background:#f3e9d2; border:1px solid #cdb98f; border-radius:4px; }
.mn-slot.empty { background:#f6f1e4; border-style:dashed; }
.mn-slot > b { color:#6a4429; }
.mn-slot .mn-what b { font-size:10px; }
.mn-slot .mn-what div { color:#5a4630; font-size:8.5px; line-height:10px; }
.mn-slot .mn-acts { display:flex; gap:3px; }
.mn-lesson { display:grid; grid-template-columns:20px 1fr auto; gap:6px; align-items:center; margin-bottom:3px; padding:4px 6px; background:#f3e9d2; border:1px solid #cdb98f; border-radius:4px; }
.mn-lesson.done { background:#e4f1dc; border-color:#a7c99a; }
.mn-lesson > i { font-style:normal; font-weight:bold; font-size:11px; text-align:center; color:#8a5a34; }
.mn-lesson.done > i { color:${P.greenDark}; }
.mn-keys { display:grid; grid-template-columns:130px 1fr; gap:2px 8px; }
.mn-keys b { color:#6a4429; }
`;

export type MenuPage = 'haupt' | 'pause' | 'neu' | 'laden' | 'speichern' | 'optionen' | 'tasten' | 'credits' | 'tutorial';

export interface MenuHost {
  /** laufendes Spiel (Pausenmenü) oder null im Hauptmenü */
  game: Game | null;
  /** Menü verlassen und weiterspielen (Pausenmenü) */
  close(): void;
  startNew(setup: NewGameSetup): void;
  load(save: SaveData): void;
  toTitle(): void;
  /** Lektion beginnen (Pausenmenü) */
  startLesson(id: string): void;
  stopTutorial(): void;
  setHelp(level: HelpLevel): void;
}

type Tone = 'go' | 'stop' | 'on' | '';

export class Menu {
  readonly element = el('div', 'mn-menu');
  private page: MenuPage;
  private note: { text: string; tone: 'good' | 'bad' | '' } = { text: '', tone: '' };
  private slots: SlotEntry[] | null = null;
  /** zweiter Klick nötig: Überschreiben oder Löschen */
  private armed = '';
  private setup: NewGameSetup = { company: '', difficulty: 'lernmodus', help: 'voll' };

  constructor(
    private readonly host: MenuHost,
    private readonly root: 'haupt' | 'pause',
  ) {
    this.page = root;
    this.render();
  }

  get atRoot(): boolean {
    return this.page === this.root;
  }

  open(page: MenuPage): void {
    this.page = page;
    this.note = { text: '', tone: '' };
    this.armed = '';
    if (page === 'laden' || page === 'speichern') {
      this.slots = null;
      void this.refreshSlots();
    }
    this.render();
  }

  /** Esc: eine Seite zurück. Liefert false, wenn es nichts zurückzugehen gibt. */
  back(): boolean {
    if (this.atRoot) return false;
    this.open(this.root);
    return true;
  }

  private async refreshSlots(): Promise<void> {
    try {
      this.slots = await (await saveStore()).list();
    } catch {
      this.slots = [];
      this.note = { text: 'Die Speicherplätze lassen sich gerade nicht lesen.', tone: 'bad' };
    }
    this.render();
  }

  // ------------------------------------------------------------ Bausteine

  private button(label: string, action: () => void, tone: Tone = '', title = ''): HTMLButtonElement {
    const b = el('button', `ws-btn ${tone}`.trim(), label);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', action);
    return b;
  }

  private item(label: string, action: () => void, sub = '', cls = ''): HTMLButtonElement {
    const b = el('button', `mn-item ${cls}`.trim(), label);
    b.type = 'button';
    b.dataset.menu = label;
    if (sub) b.append(el('small', undefined, sub));
    b.addEventListener('click', action);
    return b;
  }

  private panel(title: string, body: readonly Node[], foot: readonly Node[] = []): HTMLElement {
    const box = el('div', 'mn-panel');
    const content = el('div', 'mn-body');
    content.append(...body);
    const footer = el('div', 'mn-foot');
    footer.append(el('div', `mn-note ${this.note.tone}`, this.note.text), ...foot, this.button('Zurück', () => this.open(this.root)));
    box.append(el('div', 'mn-title', title), content, footer);
    return box;
  }

  private row(label: string, ...content: Node[]): HTMLElement {
    const row = el('div', 'mn-row');
    const right = el('div', 'mn-choices');
    right.append(...content);
    row.append(el('span', undefined, label), right);
    return row;
  }

  private tell(text: string, tone: 'good' | 'bad' | '' = ''): void {
    this.note = { text, tone };
    this.render();
  }

  // ------------------------------------------------------------ Seiten

  private render(): void {
    const keep = this.element.querySelector('.mn-body')?.scrollTop ?? 0;
    const same = this.element.dataset.page === this.page;
    this.element.dataset.page = this.page;
    this.element.replaceChildren(...this.content());
    const body = this.element.querySelector('.mn-body');
    if (body && same) {
      body.scrollTop = keep;
      body.parentElement!.style.animation = 'none';
    }
  }

  private content(): Node[] {
    switch (this.page) {
      case 'haupt':
        return [this.mainList()];
      case 'pause':
        return [this.pauseList()];
      case 'neu':
        return [this.newGame()];
      case 'laden':
        return [this.slotPage(false)];
      case 'speichern':
        return [this.slotPage(true)];
      case 'optionen':
        return [this.options()];
      case 'tasten':
        return [this.keys()];
      case 'tutorial':
        return [this.lessons()];
      default:
        return [this.credits()];
    }
  }

  private mainList(): HTMLElement {
    const list = el('div', 'mn-list');
    const current = loadCurrent();
    if (current) {
      list.append(this.item('Weiterspielen', () => this.host.load(current), `${current.company} · Tag ${current.day}`, 'main'));
    }
    list.append(
      this.item('Neues Spiel', () => this.open('neu'), '', current ? '' : 'main'),
      this.item('Spiel laden', () => this.open('laden')),
      this.item('Optionen', () => this.open('optionen')),
      this.item('Credits', () => this.open('credits')),
    );
    return list;
  }

  private pauseList(): HTMLElement {
    const game = this.host.game;
    const list = el('div', 'mn-list');
    list.append(
      this.item('Weiterspielen', () => this.host.close(), '', 'main'),
      this.item('Speichern', () => this.open('speichern')),
      this.item('Spiel laden', () => this.open('laden')),
      this.item('Tutorial', () => this.open('tutorial'), game && game.tutorial.lesson ? 'Lektion läuft' : ''),
      this.item('Optionen', () => this.open('optionen')),
      this.item('Tastenbelegung', () => this.open('tasten')),
      this.item('Zum Hauptmenü', () => this.host.toTitle(), 'Der Stand wird gesichert'),
    );
    return list;
  }

  private newGame(): HTMLElement {
    const setup = this.setup;
    const name = el('input', 'mn-input');
    name.value = setup.company;
    name.placeholder = DEFAULT_COMPANY;
    name.maxLength = MAX_COMPANY;
    name.addEventListener('input', () => {
      setup.company = name.value;
    });
    const cards = <T extends string>(list: readonly { id: T; label: string; note: string }[], value: T, pick: (id: T) => void) =>
      list.map((entry) => {
        const card = el('button', entry.id === value ? 'mn-card on' : 'mn-card');
        card.type = 'button';
        card.dataset.choice = entry.id;
        card.append(el('b', undefined, entry.label), el('span', undefined, entry.note));
        card.addEventListener('click', () => {
          pick(entry.id);
          this.render();
        });
        return card;
      });
    const start = this.button('Spiel beginnen', () => this.host.startNew({ ...setup, company: cleanCompany(setup.company) }), 'go');
    return this.panel('Neues Spiel', [
      el('div', 'mn-sub', 'Wie heißt deine Werkstatt?'),
      name,
      el('div', 'mn-sub', 'Wie viel Hilfe möchtest du im Tutorial?'),
      ...cards(HELP_LEVELS, setup.help, (id) => {
        setup.help = id;
      }),
      el('div', 'mn-sub', 'Schwierigkeitsgrad'),
      ...cards<DifficultyId>(DIFFICULTIES, setup.difficulty, (id) => {
        setup.difficulty = id;
      }),
    ], [start]);
  }

  // ------------------------------------------------------------ Speicherplätze

  private slotPage(saving: boolean): HTMLElement {
    const title = saving ? 'Spiel speichern' : 'Spiel laden';
    if (!this.slots) return this.panel(title, [el('div', 'mn-note', 'Speicherplätze werden gelesen …')]);
    const game = this.host.game;
    const allowed = !saving || (game !== null && manualSaveAllowed(game));
    const body: Node[] = [];
    if (!allowed) body.push(el('div', 'mn-note bad', 'Im Schwierigkeitsgrad Meister speichert das Spiel nur von selbst.'));
    const section = (label: string, slots: readonly SlotId[]) => {
      const rows = slots.map((slot) => this.slotRow(slot, saving && allowed));
      const shown = rows.filter((r): r is HTMLElement => r !== null);
      if (shown.length > 0) body.push(el('div', 'mn-sub', label), ...shown);
    };
    if (saving) {
      section('Eigene Plätze', MANUAL_SLOTS);
    } else {
      const current = loadCurrent();
      if (!game && current) {
        body.push(el('div', 'mn-sub', 'Zuletzt gespielt'), this.infoRow('Aktuell', saveInfo(current), [this.button('Laden', () => this.host.load(current), 'go'), this.button('Datei', () => this.download(current), '', 'Als Datei sichern')]));
      }
      section('Eigene Plätze', MANUAL_SLOTS);
      section('Schnellspeicher (Strg + S)', [QUICK_SLOT]);
      section('Automatisch gespeichert', AUTO_SLOTS);
      if (this.slots.length === 0 && (game || !current)) body.push(el('div', 'mn-note', 'Noch nichts gespeichert. Eine Datei lässt sich unten einlesen.'));
    }
    const foot: Node[] = [];
    if (saving && game) foot.push(this.button('Als Datei sichern', () => this.exportGame(game), '', 'Spielstand herunterladen, z. B. für einen anderen PC'));
    if (!saving) foot.push(this.button('Datei einlesen', () => this.pickFile(), '', 'Gesicherten Spielstand von einem anderen PC holen'));
    return this.panel(title, body, foot);
  }

  private infoRow(label: string, info: SaveInfo, acts: readonly Node[]): HTMLElement {
    const row = el('div', 'mn-slot');
    const what = el('div', 'mn-what');
    what.append(el('b', undefined, info.company), el('div', undefined, describeInfo(info)), el('div', undefined, info.savedAt > 0 ? formatSavedAt(info.savedAt) : 'Stand aus einer älteren Version'));
    const buttons = el('div', 'mn-acts');
    buttons.append(...acts);
    row.append(el('b', undefined, label), what, buttons);
    return row;
  }

  private slotRow(slot: SlotId, saving: boolean): HTMLElement | null {
    const entry = this.slots?.find((e) => e.slot === slot);
    const label = slotLabel(slot);
    if (!entry) {
      if (!saving) return null;
      const row = el('div', 'mn-slot empty');
      row.append(el('b', undefined, label), el('div', 'mn-note', 'leer'), this.button('Speichern', () => void this.store(slot), 'go'));
      return row;
    }
    const confirm = (key: string, text: string, action: () => void, tone: Tone) => {
      const armed = this.armed === `${key}:${slot}`;
      return this.button(armed ? 'Wirklich?' : text, () => {
        if (armed) {
          this.armed = '';
          action();
          return;
        }
        this.armed = `${key}:${slot}`;
        this.render();
      }, armed ? 'stop' : tone);
    };
    const acts: Node[] = saving
      ? [confirm('schreiben', 'Überschreiben', () => void this.store(slot), 'go')]
      : [
          this.host.game ? confirm('laden', 'Laden', () => void this.loadSlot(slot), 'go') : this.button('Laden', () => void this.loadSlot(slot), 'go'),
          this.button('Datei', () => void this.exportSlot(slot), '', 'Als Datei sichern'),
        ];
    acts.push(confirm('weg', 'Löschen', () => void this.remove(slot), ''));
    return this.infoRow(label, entry.info, acts);
  }

  private async store(slot: SlotId): Promise<void> {
    const game = this.host.game;
    if (!game) return;
    game.track('gespeichert');
    const ok = await saveToSlot(game, slot);
    this.note = ok ? { text: `Gespeichert: ${slotLabel(slot)}.`, tone: 'good' } : { text: 'Speichern hat nicht geklappt. Ist im Browser noch Platz frei?', tone: 'bad' };
    await this.refreshSlots();
  }

  private async loadSlot(slot: SlotId): Promise<void> {
    const save = await (await saveStore()).read(slot).catch(() => null);
    if (save) this.host.load(save);
    else this.tell('Dieser Spielstand ist nicht mehr lesbar.', 'bad');
  }

  private async remove(slot: SlotId): Promise<void> {
    await (await saveStore()).remove(slot).catch(() => undefined);
    this.note = { text: `${slotLabel(slot)} ist gelöscht.`, tone: '' };
    await this.refreshSlots();
  }

  private download(save: SaveData): void {
    const url = URL.createObjectURL(new Blob([exportText(save)], { type: 'application/json' }));
    const link = el('a');
    link.href = url;
    link.download = exportName(saveInfo(save));
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.tell(`Datei ${link.download} heruntergeladen.`, 'good');
  }

  private async exportSlot(slot: SlotId): Promise<void> {
    const save = await (await saveStore()).read(slot).catch(() => null);
    if (save) this.download(save);
  }

  private exportGame(game: Game): void {
    this.download(createSave(game));
  }

  private pickFile(): void {
    const input = el('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (file) void file.text().then((text) => this.importFile(text));
    });
    input.click();
  }

  /** Eingelesener Stand kommt in einen freien Platz und lässt sich dann laden. */
  async importFile(text: string): Promise<void> {
    const result = importText(text);
    if (!result.ok) {
      this.tell(result.message, 'bad');
      return;
    }
    const slot = await freeSlot().catch(() => null);
    if (!slot) {
      this.tell('Alle eigenen Plätze sind belegt. Lösch zuerst einen.', 'bad');
      return;
    }
    await (await saveStore()).write(slot, result.save);
    this.note = { text: `Eingelesen: ${result.save.company}, Tag ${result.save.day}, liegt auf ${slotLabel(slot)}.`, tone: 'good' };
    await this.refreshSlots();
  }

  // ------------------------------------------------------------ Optionen

  private options(): HTMLElement {
    const set = (change: Partial<Settings>) => {
      changeSettings(change);
      this.render();
    };
    const pick = <T>(value: T, choices: readonly (readonly [T, string])[], apply: (v: T) => void) => choices.map(([v, label]) => this.button(label, () => apply(v), v === value ? 'on' : ''));
    const flag = (key: 'shake' | 'lightEffects' | 'lessFlashing' | 'colorBlind' | 'tips') => pick(settings[key], [[true, 'an'], [false, 'aus']], (v) => set({ [key]: v }));
    const full = document.fullscreenElement !== null;
    const toggleFull = () => {
      const change = full ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      void change.then(() => this.render()).catch(() => this.tell('Der Browser erlaubt hier kein Vollbild.', 'bad'));
    };
    const game = this.host.game;
    return this.panel('Optionen', [
      el('div', 'mn-sub', 'Grafik'),
      this.row('Vollbild', ...pick(full, [[true, 'an'], [false, 'aus']], (v) => (v === full ? undefined : toggleFull()))),
      this.row('Teilchen (Späne, Staub)', ...pick<ParticleAmount>(settings.particles, [['viel', 'viele'], ['wenig', 'wenige'], ['aus', 'aus']], (v) => set({ particles: v }))),
      this.row('Wackeln und Zittern', ...flag('shake')),
      this.row('Licht und Tageszeit', ...flag('lightEffects')),
      el('div', 'mn-sub', 'Spiel'),
      this.row('Automatisch speichern', ...pick(settings.autosaveMinutes, AUTOSAVE_CHOICES.map((n) => [n, n === 0 ? 'nur morgens' : `${n} min`] as const), (v) => set({ autosaveMinutes: v }))),
      this.row('Tipps von Heinz', ...flag('tips')),
      ...(game ? [this.row('Hilfe im Tutorial', ...pick(game.tutorial.help, HELP_LEVELS.filter((l) => l.id !== 'aus').map((l) => [l.id, l.label] as const), (v) => {
        this.host.setHelp(v);
        this.render();
      }))] : []),
      this.row('Text erscheint', ...pick<TextSpeed>(settings.textSpeed, [['langsam', 'langsam'], ['normal', 'normal'], ['sofort', 'sofort']], (v) => set({ textSpeed: v }))),
      el('div', 'mn-sub', 'Barrierefreiheit'),
      this.row('Signalleuchte mit Zeichen', ...flag('colorBlind')),
      this.row('Weniger Blinken', ...flag('lessFlashing')),
      el('div', 'mn-note', 'Geräusche und Musik kommen in einem späteren Meilenstein, darum gibt es hier noch keine Lautstärke.'),
    ]);
  }

  private keys(): HTMLElement {
    const grid = el('div', 'mn-keys');
    const list: readonly (readonly [string, string])[] = [
      ['W A S D, Pfeile', 'laufen'],
      ['E, Enter, Mausklick', 'hingehen und benutzen'],
      ['Leertaste', 'Zeit anhalten und fortsetzen'],
      ['1, 2, 3', 'Zeit 1×, 2×, 4×'],
      ['Esc', 'Fenster schließen, sonst dieses Menü'],
      ['Strg + S', 'Schnellspeichern'],
      ['H', 'Heinz’ Hinweis ein- und ausklappen'],
      ['An der Steuerung', ''],
      ['1 bis 8', 'Softkeys unten'],
      ['Umschalt + 1 bis 8', 'Softkeys rechts'],
      ['Enter, Esc', 'übernehmen, abbrechen'],
      ['Pfeile (JOG)', 'Achsen fahren, mit Umschalt im Eilgang'],
      ['+ und −, Mausrad', 'Handrad'],
      ['Enter (AUTO)', 'NC-Start'],
      ['Leertaste (AUTO)', 'NC-Stopp'],
    ];
    for (const [key, text] of list) grid.append(el('b', undefined, key), el('span', undefined, text));
    return this.panel('Tastenbelegung', [grid]);
  }

  private lessons(): HTMLElement {
    const game = this.host.game;
    if (!game) return this.panel('Tutorial', []);
    const t = game.tutorial;
    const rows = LESSONS.map((lesson, i) => {
      const done = t.finished.includes(lesson.id);
      const running = t.lesson === lesson.id;
      const row = el('div', done ? 'mn-lesson done' : 'mn-lesson');
      const text = el('div');
      text.append(el('b', undefined, lesson.title), el('div', 'mn-note', lesson.summary));
      row.append(el('i', undefined, done ? '✔' : String(i + 1)), text, this.button(running ? 'läuft' : done ? 'Wiederholen' : 'Beginnen', () => this.host.startLesson(lesson.id), running ? 'on' : done ? '' : 'go'));
      return row;
    });
    const help = this.row('Hilfe', ...HELP_LEVELS.filter((l) => l.id !== 'aus').map((l) => this.button(l.label, () => {
      this.host.setHelp(l.id);
      this.render();
    }, t.help === l.id ? 'on' : '')));
    return this.panel('Tutorial', [help, ...rows], t.lesson ? [this.button('Tutorial beenden', () => {
      this.host.stopTutorial();
      this.render();
    }, 'stop')] : []);
  }

  private credits(): HTMLElement {
    const p = (text: string) => el('div', 'mn-note', text);
    return this.panel('Credits', [
      el('div', 'mn-sub', 'SPANWERK'),
      p('Eine gemütliche CNC-Werkstatt, gebaut mit Claude Code.'),
      el('div', 'mn-sub', 'Technik'),
      p('TypeScript, Vite und Phaser 4. Alle Grafiken entstehen im Code, es gibt keine Bild- und keine Audiodateien.'),
      el('div', 'mn-sub', 'Hinweis'),
      p('Die Steuerung DIALOG-T ist erfunden und von dialoggeführten Drehsteuerungen angeregt. Es gibt keine Verbindung zu einem Hersteller. Alle Firmen, Kunden und Maschinen sind erfunden.'),
      p('Schnittwerte sind Spielwerte und keine Freigabe für echte Maschinen. Das Spiel ersetzt keine Unterweisung.'),
    ]);
  }
}
