import { PALETTE as P } from '../art/palette';
import type { Game, NewGameSetup } from '../core/game';
import { cleanCompany, createSave, DEFAULT_COMPANY, MAX_COMPANY, type SaveData } from '../core/save';
import { describeInfo, exportName, exportText, formatSavedAt, importText, MANUAL_SLOTS, newestFirst, saveInfo, slotLabel, type SaveInfo, type SlotEntry, type SlotId } from '../core/saveSlots';
import { bindKey, canBind, KEY_ACTIONS, keysOf, keyToken, MAX_KEYS, unbound, type KeyActionId, type KeyArea } from '../core/keys';
import { cue } from '../audio/cues';
import { AUTOSAVE_CHOICES, VOLUME_LABELS, type ParticleAmount, type Settings, type TextSpeed, type VolumeSettings } from '../core/settings';
import type { SoundId } from '../data/sounds';
import { STATIONS } from '../data/songs';
import { HELP_LEVELS, type HelpLevel } from '../core/tutorialState';
import { DIFFICULTIES, type DifficultyId } from '../data/difficulty';
import { MAIN_LESSONS, NEED_LESSONS } from '../data/lessons';
import { el } from './dom';
import { tokenName } from './keyBindings';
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
.mn-slot.flat { grid-template-columns:1fr auto; }
.mn-slot.flat .mn-what span { font-size:8.5px; font-weight:400; color:#8a6a44; }
.mn-slot.empty { background:#f6f1e4; border-style:dashed; }
.mn-slot > b { color:#6a4429; }
.mn-slot .mn-what b { font-size:10px; }
.mn-slot .mn-what div { color:#5a4630; font-size:8.5px; line-height:10px; }
.mn-slot .mn-acts { display:flex; gap:3px; }
.mn-lesson { display:grid; grid-template-columns:20px 1fr auto; gap:6px; align-items:center; margin-bottom:3px; padding:4px 6px; background:#f3e9d2; border:1px solid #cdb98f; border-radius:4px; }
.mn-lesson.done { background:#e4f1dc; border-color:#a7c99a; }
.mn-lesson > i { font-style:normal; font-weight:bold; font-size:11px; text-align:center; color:#8a5a34; }
.mn-lesson.done > i { color:${P.greenDark}; }
.mn-keys { display:grid; grid-template-columns:1fr 74px 74px; gap:2px 5px; align-items:center; }
.mn-keys b { color:#6a4429; }
.mn-key { font:inherit; font-size:9px; line-height:11px; font-weight:600; min-height:15px; padding:1px 4px; text-align:center; color:${P.night}; background:linear-gradient(180deg, #ffffff, #e2d8c2); border:1px solid #8a5a34; border-bottom-width:2px; border-radius:3px; cursor:pointer; }
.mn-key:hover { background:linear-gradient(180deg, #fff6d0, ${P.warnYellow}); }
.mn-key.wait { color:#fff; background:#b8321f; }
.mn-key.none { color:#a08f78; font-weight:400; }
.mn-keys .fix { grid-column:2 / 4; text-align:center; color:#6a5138; }
.mn-range { width:150px; height:14px; margin:0; accent-color:${P.machineGreen}; cursor:pointer; }
.mn-range:focus-visible { outline:2px solid ${P.warnYellow}; }
.mn-range-value { min-width:34px; color:#6a5138; font-variant-numeric:tabular-nums; }
.mn-tabs { display:flex; gap:4px; margin-bottom:6px; }
.mn-steps { display:flex; gap:5px; align-items:center; }
.mn-steps i { width:7px; height:7px; border-radius:50%; background:#d8c9a8; box-shadow:inset 0 0 0 1px #8a5a34; }
.mn-steps i.on { background:${P.machineGreen}; }
.mn-ask { font-size:13px; line-height:17px; font-weight:bold; color:#4a2f1d; }
.mn-ask + .mn-note { margin:-2px 0 6px; }
.mn-menu[data-page=neu] { --mn-width:430px; }
.mn-menu[data-page=neu] .mn-body { padding:5px 9px; }
.mn-menu[data-page=neu] .mn-card { margin-bottom:3px; padding:2px 7px 3px 24px; line-height:10.5px; }
.mn-menu[data-page=neu] .mn-card::before { top:5px; }
.mn-menu[data-page=neu] .mn-ask { margin-bottom:4px; }
.mn-two { display:grid; grid-template-columns:1fr 1fr; gap:0 5px; align-content:start; }
.mn-input.big { font-size:13px; height:24px; padding:0 8px; }
.mn-sum { display:grid; grid-template-columns:104px 1fr; gap:5px 8px; margin-top:4px; }
.mn-sum span { color:#6a5138; }
`;

/** Beispiel beim Verstellen; die Musik läuft ohnehin */
const VOLUME_SAMPLES: Readonly<Partial<Record<keyof VolumeSettings, SoundId>>> = { gesamt: 'gut', maschinen: 'revolver', effekte: 'email', bedienung: 'softkey' };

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
  /** Seite beim neuen Spiel: Name, Hilfe, Schwierigkeit, Speichern, Überblick */
  private wizard = 0;
  private autosave: number | null = null;
  private keyArea: KeyArea = 'werkstatt';
  /** Tastenfeld, das gerade auf einen Tastendruck wartet */
  private waiting: { id: KeyActionId; index: number } | null = null;

  constructor(
    private readonly host: MenuHost,
    private readonly root: 'haupt' | 'pause',
  ) {
    this.page = root;
    this.render();
    window.addEventListener('keydown', this.captureKey, true);
  }

  /** Menü schließen: keine Tasten mehr abfangen */
  destroy(): void {
    window.removeEventListener('keydown', this.captureKey, true);
  }

  get atRoot(): boolean {
    return this.page === this.root;
  }

  open(page: MenuPage): void {
    this.page = page;
    this.note = { text: '', tone: '' };
    this.armed = '';
    this.waiting = null;
    if (page === 'neu') this.wizard = 0;
    if (page === 'laden' || page === 'speichern') {
      this.slots = null;
      void this.refreshSlots();
    }
    this.render();
  }

  /** Esc: eine Seite zurück. Liefert false, wenn es nichts zurückzugehen gibt. */
  back(): boolean {
    if (this.atRoot) return false;
    if (this.page === 'neu' && this.wizard > 0) {
      this.wizard--;
      this.render();
    } else this.open(this.page === 'tasten' ? 'optionen' : this.root);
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
    footer.append(el('div', `mn-note ${this.note.tone}`, this.note.text), ...foot, this.button('Zurück', () => void this.back()));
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
      this.item('Zum Hauptmenü', () => this.host.toTitle(), 'Der Stand wird gesichert'),
    );
    return list;
  }

  /** Neues Spiel: eine Frage je Seite */
  private newGame(): HTMLElement {
    const setup = this.setup;
    const last = 4;
    const next = () => {
      if (this.wizard === last) {
        if (this.autosave !== null) changeSettings({ autosaveMinutes: this.autosave });
        this.host.startNew({ ...setup, company: cleanCompany(setup.company) });
        return;
      }
      this.wizard++;
      this.render();
    };
    const cards = <T extends string | number>(list: readonly { id: T; label: string; note: string }[], value: T | null, pick: (id: T) => void) =>
      list.map((entry) => {
        const card = el('button', entry.id === value ? 'mn-card on' : 'mn-card');
        card.type = 'button';
        card.dataset.choice = String(entry.id);
        card.append(el('b', undefined, entry.label), el('span', undefined, entry.note));
        card.addEventListener('click', () => {
          pick(entry.id);
          this.render();
        });
        return card;
      });
    const ask = (question: string, note = '') => [el('div', 'mn-ask', question), ...(note ? [el('div', 'mn-note', note)] : [])];
    const help = HELP_LEVELS.find((l) => l.id === setup.help)!;
    const difficulty = DIFFICULTIES.find((d) => d.id === setup.difficulty)!;
    const body: Node[] = [];
    let ready = true;
    switch (this.wizard) {
      case 0: {
        const name = el('input', 'mn-input big');
        name.value = setup.company;
        name.placeholder = DEFAULT_COMPANY;
        name.maxLength = MAX_COMPANY;
        name.addEventListener('input', () => {
          setup.company = name.value;
        });
        name.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          next();
        });
        body.push(...ask('Wie heißt deine Werkstatt?', 'Der Name steht auf deinen Spielständen und auf dem Spanführerschein.'), name);
        window.setTimeout(() => name.focus(), 0);
        break;
      }
      case 1:
        body.push(...ask('Wie viel Hilfe möchtest du im Tutorial?'), ...cards(HELP_LEVELS, setup.help, (id) => {
          setup.help = id;
        }));
        break;
      case 2:
        body.push(...ask('Welcher Schwierigkeitsgrad?', 'Er gilt für den ganzen Spielstand.'), ...cards<DifficultyId>(DIFFICULTIES, setup.difficulty, (id) => {
          setup.difficulty = id;
        }));
        break;
      case 3: {
        const choices = AUTOSAVE_CHOICES.map((n) => ({
          id: n,
          label: n === 0 ? 'Nur morgens' : `Alle ${n} Minuten`,
          note: n === 0 ? 'Das Spiel sichert einmal am Anfang jedes Arbeitstags.' : `Das Spiel sichert morgens und alle ${n} Minuten.`,
        }));
        ready = this.autosave !== null;
        const two = el('div', 'mn-two');
        two.append(...cards(choices, this.autosave, (id) => {
          this.autosave = id;
        }));
        body.push(...ask('Wie oft soll das Spiel von selbst speichern?', 'Die letzten drei automatischen Stände bleiben erhalten. Ändern kannst du das in den Optionen.'), two);
        break;
      }
      default: {
        const sum = el('div', 'mn-sum');
        const row = (label: string, value: string) => sum.append(el('span', undefined, label), el('b', undefined, value));
        row('Werkstatt', cleanCompany(setup.company));
        row('Hilfe im Tutorial', help.label);
        row('Schwierigkeitsgrad', difficulty.label);
        row('Von selbst speichern', this.autosave === 0 ? 'nur morgens' : `alle ${this.autosave} Minuten`);
        body.push(...ask('Alles richtig?', 'Mit „Zurück“ änderst du etwas, sonst geht es los.'), sum);
      }
    }
    const steps = el('div', 'mn-steps');
    for (let i = 0; i <= last; i++) steps.append(el('i', i <= this.wizard ? 'on' : undefined));
    const go = this.button(this.wizard === last ? 'Spiel beginnen' : 'Weiter', next, 'go');
    go.disabled = !ready;
    return this.panel(`Neues Spiel · ${this.wizard + 1} von ${last + 1}`, body, [steps, go]);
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
      // alle Stände in einer Liste, der neueste oben
      const current = loadCurrent();
      const list: { slot: SlotId | null; info: SaveInfo }[] = this.slots.map((e) => ({ slot: e.slot, info: e.info }));
      if (!game && current && !this.slots.some((e) => e.info.savedAt === current.savedAt && e.info.company === current.company)) list.push({ slot: null, info: saveInfo(current) });
      for (const entry of newestFirst(list)) {
        const row = entry.slot
          ? this.slotRow(entry.slot, false)
          : this.infoRow('zuletzt gespielt', entry.info, [this.button('Laden', () => current && this.host.load(current), 'go'), this.button('Datei', () => current && this.download(current), '', 'Als Datei sichern')], true);
        if (row) body.push(row);
      }
      if (list.length === 0) body.push(el('div', 'mn-note', 'Noch nichts gespeichert. Eine Datei lässt sich unten einlesen.'));
    }
    const foot: Node[] = [];
    if (saving && game) foot.push(this.button('Als Datei sichern', () => this.exportGame(game), '', 'Spielstand herunterladen, z. B. für einen anderen PC'));
    if (!saving) foot.push(this.button('Datei einlesen', () => this.pickFile(), '', 'Gesicherten Spielstand von einem anderen PC holen'));
    return this.panel(title, body, foot);
  }

  private infoRow(label: string, info: SaveInfo, acts: readonly Node[], flat = false): HTMLElement {
    const row = el('div', flat ? 'mn-slot flat' : 'mn-slot');
    const what = el('div', 'mn-what');
    const name = el('b', undefined, info.company);
    if (flat) name.append(el('span', undefined, `  ${label}`));
    what.append(name, el('div', undefined, describeInfo(info)), el('div', undefined, info.savedAt > 0 ? formatSavedAt(info.savedAt) : 'Stand aus einer älteren Version'));
    const buttons = el('div', 'mn-acts');
    buttons.append(...acts);
    if (flat) row.append(what, buttons);
    else row.append(el('b', undefined, label), what, buttons);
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
    return this.infoRow(label, entry.info, acts, !saving);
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
    const flag = (key: 'shake' | 'lightEffects' | 'lessFlashing' | 'colorBlind' | 'tips' | 'muted') => pick(settings[key], [[true, 'an'], [false, 'aus']], (v) => set({ [key]: v }));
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
      el('div', 'mn-sub', 'Ton'),
      ...VOLUME_LABELS.map(([key, label]) => this.volumeRow(key, label)),
      this.row('Alles stumm', ...flag('muted')),
      this.row('Radio', ...pick(settings.radio, STATIONS.map((s) => [s.id, s.label] as const), (v) => set({ radio: v }))),
      el('div', 'mn-sub', 'Spiel'),
      this.row('Automatisch speichern', ...pick(settings.autosaveMinutes, AUTOSAVE_CHOICES.map((n) => [n, n === 0 ? 'nur morgens' : `${n} min`] as const), (v) => set({ autosaveMinutes: v }))),
      this.row('Tipps von Heinz', ...flag('tips')),
      ...(game ? [this.row('Hilfe im Tutorial', ...pick(game.tutorial.help, HELP_LEVELS.filter((l) => l.id !== 'aus').map((l) => [l.id, l.label] as const), (v) => {
        this.host.setHelp(v);
        this.render();
      }))] : []),
      this.row('Text erscheint', ...pick<TextSpeed>(settings.textSpeed, [['langsam', 'langsam'], ['normal', 'normal'], ['sofort', 'sofort']], (v) => set({ textSpeed: v }))),
      el('div', 'mn-sub', 'Steuerung'),
      this.row('Tastenbelegung', this.button('Werkstatt', () => this.openKeys('werkstatt')), this.button('Maschine', () => this.openKeys('maschine'))),
      el('div', 'mn-sub', 'Barrierefreiheit'),
      this.row('Signalleuchte mit Zeichen', ...flag('colorBlind')),
      this.row('Weniger Blinken', ...flag('lessFlashing')),
    ]);
  }

  /** Schieber für eine Lautstärke; beim Loslassen erklingt ein Beispiel */
  private volumeRow(key: keyof VolumeSettings, label: string): HTMLElement {
    const slider = el('input', 'mn-range');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '5';
    slider.value = String(settings.volumes[key]);
    slider.dataset.volume = key;
    slider.setAttribute('aria-label', `Lautstärke ${label}`);
    const value = el('span', 'mn-range-value', `${settings.volumes[key]} %`);
    slider.addEventListener('input', () => {
      changeSettings({ volumes: { ...settings.volumes, [key]: Number(slider.value) } });
      value.textContent = `${slider.value} %`;
    });
    slider.addEventListener('change', () => {
      const sample = VOLUME_SAMPLES[key];
      if (sample) cue(sample);
    });
    return this.row(label, slider, value);
  }

  private openKeys(area: KeyArea): void {
    this.keyArea = area;
    this.open('tasten');
  }

  /** Tastenbelegung, Werkstatt und Maschine getrennt. Ein Klick wartet auf die neue Taste. */
  private keys(): HTMLElement {
    const tabs = el('div', 'mn-tabs');
    for (const [area, label] of [['werkstatt', 'In der Werkstatt'], ['maschine', 'An der Maschine']] as const) {
      tabs.append(this.button(label, () => {
        this.keyArea = area;
        this.waiting = null;
        this.tell('');
      }, area === this.keyArea ? 'on' : ''));
    }
    const grid = el('div', 'mn-keys');
    grid.append(el('b', undefined, 'Was'), el('b', undefined, 'Taste'), el('b', undefined, 'zweite Taste'));
    for (const action of KEY_ACTIONS) {
      if (action.area !== this.keyArea) continue;
      grid.append(el('span', undefined, action.label));
      const keys = keysOf(settings.keys, action.id);
      for (let index = 0; index < MAX_KEYS; index++) {
        const waits = this.waiting?.id === action.id && this.waiting.index === index;
        const token = keys[index];
        const b = el('button', `mn-key${waits ? ' wait' : token === undefined ? ' none' : ''}`, waits ? 'Taste drücken …' : token === undefined ? 'frei' : tokenName(token));
        b.type = 'button';
        b.dataset.bind = `${action.id}:${index}`;
        b.addEventListener('click', () => {
          this.waiting = waits ? null : { id: action.id, index };
          this.tell(waits ? '' : 'Esc bricht ab, Entf macht den Platz frei.');
        });
        grid.append(b);
      }
    }
    const fixed: readonly (readonly [string, string])[] = this.keyArea === 'werkstatt'
      ? [['Fenster schließen, sonst Pausenmenü', 'Esc'], ['schnell speichern', 'Strg + S'], ['hingehen und benutzen', 'Mausklick']]
      : [['Eingabe übernehmen', 'Enter'], ['abbrechen, zurück', 'Esc'], ['Softkeys rechts', 'Umschalt + Softkey'], ['Achse im Eilgang', 'Umschalt + Achse'], ['Schritte kopieren, ausschneiden, einfügen', 'Strg + C, X, V'], ['Handrad', 'Mausrad'], ['schnell speichern', 'Strg + S']];
    grid.append(el('b', undefined, 'Fest belegt'), el('span', 'fix'));
    for (const [text, key] of fixed) grid.append(el('span', undefined, text), el('span', 'fix', key));
    const reset = this.button('Standard', () => {
      const keys = { ...settings.keys };
      for (const action of KEY_ACTIONS) if (action.area === this.keyArea) delete keys[action.id];
      changeSettings({ keys });
      this.waiting = null;
      this.tell('Die Vorgaben gelten wieder.', 'good');
    });
    return this.panel('Tastenbelegung', [tabs, grid], [reset]);
  }

  /** Wartet ein Feld auf seine Taste, gehört jeder Tastendruck ihm. */
  private readonly captureKey = (event: KeyboardEvent): void => {
    const waiting = this.waiting;
    if (!waiting || this.page !== 'tasten' || !this.element.isConnected) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === 'Escape') {
      this.waiting = null;
      this.tell('');
      return;
    }
    const clear = event.code === 'Delete';
    const token = keyToken(event);
    if (!clear && !canBind(token)) return;
    const { bindings, taken } = bindKey(settings.keys, waiting.id, waiting.index, clear ? null : token);
    changeSettings({ keys: bindings });
    this.waiting = null;
    const loser = taken ? KEY_ACTIONS.find((a) => a.id === taken) : undefined;
    const missing = unbound(bindings, this.keyArea).length;
    if (loser) this.tell(`${tokenName(token)} gehörte vorher zu „${loser.label}“.`, 'bad');
    else this.tell(missing > 0 ? `${missing} ${missing === 1 ? 'Aktion hat' : 'Aktionen haben'} keine Taste.` : 'Gespeichert.', missing > 0 ? 'bad' : 'good');
  };

  private lessons(): HTMLElement {
    const game = this.host.game;
    if (!game) return this.panel('Tutorial', []);
    const t = game.tutorial;
    const row = (lesson: (typeof MAIN_LESSONS)[number], mark: string) => {
      const done = t.finished.includes(lesson.id);
      const running = t.lesson === lesson.id;
      const line = el('div', done ? 'mn-lesson done' : 'mn-lesson');
      const text = el('div');
      text.append(el('b', undefined, lesson.title), el('div', 'mn-note', lesson.summary));
      line.append(el('i', undefined, done ? '✔' : mark), text, this.button(running ? 'läuft' : done ? 'Wiederholen' : 'Beginnen', () => this.host.startLesson(lesson.id), running ? 'on' : done ? '' : 'go'));
      return line;
    };
    // Lektionen bei Bedarf bietet Heinz an, wenn man sie braucht; man kann sie aber jederzeit selbst starten
    const rows = [
      ...MAIN_LESSONS.map((lesson, i) => row(lesson, String(i + 1))),
      el('div', 'mn-note', 'Bei Bedarf: Heinz zeigt sie dir, sobald du sie brauchst.'),
      ...NEED_LESSONS.map((lesson) => row(lesson, '•')),
    ];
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
      p('TypeScript, Vite und Phaser 4. Alle Grafiken, Geräusche und die Musik entstehen im Code, es gibt keine Bild- und keine Audiodateien.'),
      el('div', 'mn-sub', 'Hinweis'),
      p('Die Steuerung DIALOG-T ist erfunden und von dialoggeführten Drehsteuerungen angeregt. Es gibt keine Verbindung zu einem Hersteller. Alle Firmen, Kunden und Maschinen sind erfunden.'),
      p('Schnittwerte sind Spielwerte und keine Freigabe für echte Maschinen. Das Spiel ersetzt keine Unterweisung.'),
    ]);
  }
}
