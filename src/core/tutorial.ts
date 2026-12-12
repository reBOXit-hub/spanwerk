import type { MechanicId } from '../data/mechanics';
import type { WorkshopObjectId } from '../data/workshop';
import type { Game } from './game';
import { tutorialDone, type HeinzMood, type HelpLevel } from './tutorialState';

/**
 * Ablauf des Tutorials: welche Lektion, welcher Schritt, ist er geschafft, was sagt Heinz.
 * Reines TypeScript. Die Oberfläche meldet in jeder Bildfolge, was gerade offen ist (UiView),
 * und zeigt die Karte an, die hier entsteht.
 */

// ------------------------------------------------------------------ Was die Oberfläche meldet

export interface MaskView {
  context: 'kopf' | 'step';
  kind: 'abspanen' | 'stechen' | 'bohren' | 'gewinde' | 'freistich' | 'kontur' | 'konturabspanen' | 'konturstechen' | 'gewindebohren' | null;
  index: number;
  isNew: boolean;
  /** Eingaben, wie sie gerade in der Maske stehen */
  draft: Readonly<Record<string, string>>;
  /** Meldungen, mit denen sich die Maske nicht übernehmen lässt */
  errors?: readonly string[];
  picker: boolean;
}

export interface ControlView {
  mode: 'plan' | 'mask' | 'sim' | 'manager' | 'offset' | 'machine';
  /** offene Zyklusgruppe im Arbeitsplan */
  menu: 'main' | 'drehen' | 'kontur' | 'bohren';
  selected: number;
  marking: boolean;
  /** Schritte in der Zwischenablage */
  copied: number;
  clipboardOpen: boolean;
  mask: MaskView | null;
  sim: { done: boolean; valid: boolean } | null;
  manager: { form: string | null; partId: string; directory: boolean; generator: boolean; folder: string } | null;
  offset: { tab: string; row: string; form: string | null } | null;
  panel: 'start' | 'tsm' | 'werkzeug' | 'werkstueck';
  tsm: { tool: string; rpm: string; dir: string };
  toolPicker: boolean;
  dialog: 'crash' | 'protokoll' | 'rohteil' | null;
  clampLength: number;
  bench: boolean;
  ruler: boolean;
  wheelAxis: 'X' | 'Z';
  wheelStep: number;
}

export interface PcView {
  site: string;
  erpTab: string;
  mailOrder: number | null;
  mailOpen: boolean;
  orderId: number | null;
}

export interface UiView {
  place: 'werkstatt' | 'steuerung';
  /** offenes Fenster der Werkstatt (Kennung des Platzes) */
  window: string | null;
  pc: PcView | null;
  control: ControlView | null;
}

export const EMPTY_VIEW: UiView = { place: 'werkstatt', window: null, pc: null, control: null };

// ------------------------------------------------------------------ Lektionen

/** Wo ein Schritt stattfindet; ist man woanders, zeigt Heinz erst den Weg. */
export type Place = 'werkstatt' | 'pc' | 'steuerung' | 'programm' | 'manager' | 'jog' | 'auto' | 'maschine' | 'offset';

/** Bewegung, die an der Schneide gezeigt wird */
export interface MoveArrow {
  axis: 'X' | 'Z';
  dir: 1 | -1;
  text: string;
}

export interface StepContext {
  game: Game;
  ui: UiView;
  /** Wie oft hat der Spieler das seit Beginn dieses Schritts getan? */
  since(action: string): number;
  /** Merkzettel des Schritts und der Lektion */
  memo: Map<string, number>;
}

type Dynamic<T> = T | ((c: StepContext) => T);

export interface LessonStep {
  id: string;
  /** Aufgabe in einer Zeile (steht in jeder Hilfestufe) */
  goal: string;
  /** Schritt für Schritt: was, wo und warum */
  voll: Dynamic<string>;
  /** kürzer, ohne genaue Bedienung; fehlt er, gilt der ausführliche Text */
  normal?: Dynamic<string>;
  /** bei wenig Hilfe; Lesetexte ohne diesen Text werden dort übersprungen */
  wenig?: Dynamic<string>;
  /** genauer Tipp; fehlt er, ist es der ausführliche Text */
  tip?: Dynamic<string>;
  /** Werte zum Eintragen */
  values?: (c: StepContext) => readonly (readonly [string, string])[];
  /** Was gerade falsch ist; exact = mit genauen Werten */
  advice?: (c: StepContext, exact: boolean) => string | null;
  /** Was aufleuchtet (siehe ui/tutorialMarks.ts) */
  marks?: Dynamic<readonly string[]>;
  /** Pfeil an der Schneide; ohne Angabe folgt er der markierten Achstaste */
  arrow?: (c: StepContext) => MoveArrow | null;
  /** Fenster der Werkstatt, in denen der Schritt stattfindet (sonst schickt Heinz einen hinaus) */
  windows?: readonly string[];
  /** Beim Betreten schon erfüllt: ohne Worte weiter */
  quiet?: boolean;
  /** Nur über fallback erreichbar, im normalen Ablauf wird der Schritt übergangen */
  hidden?: boolean;
  /** Ist der Weg hierher verloren (Ausschuss, falsches Teil), geht es bei diesem Schritt von vorn weiter */
  fallback?: (c: StepContext) => string | null;
  place?: Place;
  /** Wohin Heinz in der Werkstatt geht */
  object?: WorkshopObjectId;
  /** Geschafft? Fehlt die Prüfung, ist es ein Lesetext mit „Weiter“. */
  done?: (c: StepContext) => boolean;
  /** Gilt das Ergebnis noch? (für requires; fehlt es, zählt done) */
  holds?: (c: StepContext) => boolean;
  /** beim Betreten des Schritts */
  start?: (c: StepContext) => void;
  /** Schritte, deren Ergebnis noch gelten muss; sonst geht es dorthin zurück */
  requires?: readonly string[];
  mood?: HeinzMood;
  teaches?: readonly MechanicId[];
}

/** Wann eine Lektion bei Bedarf fällig ist und wie Heinz sie anbietet */
export interface LessonNeed {
  /** Braucht der Spieler das gerade? */
  when: (game: Game, ui: UiView) => boolean;
  /** Angebot von Heinz (höchstens drei Sätze) */
  offer: string;
}

export interface Lesson {
  id: string;
  title: string;
  /** eine Zeile fürs Menü */
  summary: string;
  /** Merksätze für die Nachbesprechung */
  learned: readonly string[];
  /** Voraussetzungen herstellen, z. B. ein Übungsprogramm; fresh = die Lektion beginnt von vorn */
  prepare?: (game: Game, fresh: boolean) => void;
  /** läuft bei jeder Prüfung mit und hält die Lektion spielbar */
  guard?: (game: Game) => void;
  /** Programm, das bei diesem Schritt auf der Steuerung liegen muss (null = egal) */
  wanted?: (c: StepContext, stepId: string) => string | null;
  /** Musterprogramme, die nach der Lektion in der Bibliothek liegen */
  samples?: readonly string[];
  /** Lektion bei Bedarf: kommt nicht in der festen Reihe, sondern wenn man sie braucht */
  need?: LessonNeed;
  steps: readonly LessonStep[];
}

// ------------------------------------------------------------------ Karte

export interface TutorialCard {
  kind: 'schritt' | 'geschafft' | 'abschluss' | 'angebot';
  lesson: string;
  /** Nummer in der festen Reihe; 0 = Lektion bei Bedarf */
  lessonNr: number;
  lessonCount: number;
  /** Schritt 1 … total */
  nr: number;
  total: number;
  goal: string;
  text: string;
  tip: string | null;
  advice: string | null;
  values: readonly (readonly [string, string])[];
  /** Merksätze (nur Nachbesprechung) */
  learned: readonly string[];
  marks: readonly string[];
  canContinue: boolean;
  continueLabel: string;
  canTip: boolean;
  /** „Kann ich schon“: Angebot ablehnen */
  canDecline: boolean;
  done: boolean;
  mood: HeinzMood;
  object: WorkshopObjectId | null;
  arrow: MoveArrow | null;
}

/** So lange bleibt das Häkchen stehen, bevor es weitergeht (ms) */
const DONE_MS = 900;
/** Nach so langem Stillstand kommt der Tipp von selbst (ms) */
export const TIP_AFTER_MS = 60_000;

/** Höchstens so viele Sätze in einer Sprechblase (CLAUDE.md) */
export const MAX_SENTENCES = 3;

const PLACE_OBJECT: Readonly<Record<Place, WorkshopObjectId | null>> = {
  werkstatt: null, pc: 'buero', steuerung: 'drehmaschine', programm: 'drehmaschine', manager: 'drehmaschine', jog: 'drehmaschine', auto: 'drehmaschine', maschine: 'drehmaschine', offset: 'drehmaschine',
};

/** Knopf zurück in die Werkstatt; ist gerade ein Auftrag fertig geworden, der im Fenster dazu */
export const LEAVE = 'text:Zur Werkstatt||sel:.dt-leave:not(.dt-menu)';

export interface Route {
  text: string;
  marks: readonly string[];
  object: WorkshopObjectId | null;
}

/** Weg zum Ort des Schritts; null = schon da */
export function routeTo(place: Place, ui: UiView, game: Game, windows: readonly string[] = []): Route | null {
  const s = game.session;
  if (place === 'werkstatt' || place === 'pc') {
    if (ui.place === 'steuerung') {
      if (ui.control?.mode === 'mask') return { text: 'Schließ zuerst die Maske mit „Übernehmen“ oder „Abbrechen“, dann geht es zurück in die Werkstatt.', marks: ['soft:Übernehmen', 'soft:Abbrechen'], object: null };
      return { text: 'Geh zurück in die Werkstatt: oben rechts auf „◂ Werkstatt“.', marks: [LEAVE], object: null };
    }
    if (place === 'pc' && !ui.pc) {
      if (ui.window) return { text: 'Schließ das Fenster mit Esc.', marks: ['text:Schließen'], object: null };
      return { text: 'Geh ins Büro unten links und setz dich mit {benutzen} an den PC.', marks: ['object:buero'], object: 'buero' };
    }
    if (place === 'werkstatt' && ui.window && !windows.includes(ui.window)) return { text: 'Schließ das Fenster mit Esc.', marks: ['text:Schließen', 'sel:.pc-close'], object: null };
    return null;
  }
  if (ui.place === 'werkstatt') {
    if (ui.window) return { text: 'Schließ das Fenster mit Esc und geh dann an die Drehmaschine.', marks: ['text:Schließen', 'text:Fortsetzen', 'sel:.pc-close'], object: 'drehmaschine' };
    return { text: 'Geh an die Drehmaschine und drück {benutzen}.', marks: ['object:drehmaschine'], object: 'drehmaschine' };
  }
  const control = ui.control;
  if (!control || place === 'steuerung') return null;
  const busy = control.mode === 'machine' && s.busy;
  switch (place) {
    case 'programm':
      if (control.mode === 'plan' || control.mode === 'mask' || control.mode === 'sim') return null;
      if (busy) return { text: 'Brich das Programm mit Reset ab, dann lässt sich der Arbeitsplan öffnen.', marks: ['panel:Reset'], object: null };
      return { text: 'Drück PRG unten rechts: Das öffnet den Arbeitsplan.', marks: ['mode:PRG'], object: null };
    case 'manager':
      if (control.mode === 'manager' || control.mode === 'plan' || control.mode === 'mask') return null;
      if (busy) return { text: 'Brich das Programm mit Reset ab, dann lässt sich der Programm-Manager öffnen.', marks: ['panel:Reset'], object: null };
      return { text: 'Drück PM unten rechts: Das öffnet den Programm-Manager.', marks: ['mode:PM'], object: null };
    case 'offset':
      if (control.mode === 'offset' || control.mode === 'plan' || control.mode === 'machine') return null;
      return { text: 'Drück OFS unten rechts: Dort stehen Werkzeuge, Verschleiß und Nullpunkte.', marks: ['mode:OFS'], object: null };
    case 'maschine':
      if (control.mode === 'machine') return null;
      return { text: control.mode === 'mask' ? 'Schließ zuerst die Maske.' : 'Drück JOG unten rechts, dann stehst du vor der Maschine.', marks: control.mode === 'mask' ? ['soft:Übernehmen', 'soft:Abbrechen'] : ['mode:JOG'], object: null };
    default: {
      const wanted = place === 'jog' ? 'JOG' : 'AUTO';
      if (control.mode === 'machine' && s.mode === wanted) return null;
      if (control.mode === 'mask') return { text: 'Schließ zuerst die Maske mit „Übernehmen“ oder „Abbrechen“.', marks: ['soft:Übernehmen', 'soft:Abbrechen'], object: null };
      if (busy) return { text: 'Das Programm ist noch angehalten. Brich es mit Reset ab.', marks: ['panel:Reset'], object: null };
      if (s.door === 'offen' && wanted === 'AUTO' && control.mode === 'machine') return { text: 'Mach die Tür zu und drück AUTO.', marks: ['panel:Tür', 'mode:AUTO'], object: null };
      return { text: wanted === 'JOG' ? 'Drück JOG unten rechts, dann stehst du vor der Maschine.' : 'Drück AUTO unten rechts. In AUTO fährt die Maschine dein Programm.', marks: [`mode:${wanted}`], object: null };
    }
  }
}

/** Achstaste unter den Markierungen → Pfeil an der Schneide */
function arrowOf(marks: readonly string[]): MoveArrow | null {
  for (const mark of marks) {
    const m = /^panel:([+−])([XZ])$/.exec(mark);
    if (m) return { axis: m[2] as 'X' | 'Z', dir: m[1] === '+' ? 1 : -1, text: `${m[1]}${m[2]}` };
  }
  return null;
}

export class Tutorial {
  private ui: UiView = EMPTY_VIEW;
  private index = 0;
  private phase: 'schritt' | 'erledigt' | 'geschafft' | 'abschluss' = 'schritt';
  private baseline = new Map<string, number>();
  private memo = new Map<string, number>();
  private doneAt = 0;
  private lastProgress: number;
  private tipOpen = false;
  /** Beim Betreten war die Aufgabe schon erfüllt */
  private already: boolean | null = null;
  /** Lesetext: War die Aufgabe des nächsten Schritts beim Betreten schon erfüllt? */
  private ahead: boolean | null = null;
  /** Nach dem Nachholen einer Voraussetzung geht es hier weiter */
  private resume: number | null = null;
  /** Hinweis beim Nachholen */
  private again = false;

  constructor(
    private readonly game: Game,
    private readonly lessons: readonly Lesson[],
    private readonly now: () => number = () => performance.now(),
  ) {
    this.lastProgress = now();
    const { lesson, step } = game.tutorial;
    if (lesson === null) return;
    const found = this.lesson;
    if (!found) {
      game.tutorial.lesson = null;
      return;
    }
    // gerade geschafft: Die Nachbesprechung steht noch aus
    if (step === null && game.tutorial.finished.includes(found.id)) {
      this.phase = 'geschafft';
      return;
    }
    found.prepare?.(game, false);
    this.enter(Math.max(0, found.steps.findIndex((s) => s.id === step)));
  }

  get lesson(): Lesson | null {
    return this.lessons.find((l) => l.id === this.game.tutorial.lesson) ?? null;
  }

  get active(): boolean {
    return this.lesson !== null || this.phase === 'abschluss' || this.offered !== null;
  }

  /** Lektionen der festen Reihe */
  private get main(): readonly Lesson[] {
    return this.lessons.filter((l) => !l.need);
  }

  /** Lektion bei Bedarf, die Heinz gerade anbietet */
  get offered(): Lesson | null {
    const id = this.game.tutorial.offer;
    return id === null || this.game.tutorial.lesson !== null ? null : (this.lessons.find((l) => l.id === id && l.need) ?? null);
  }

  get step(): LessonStep | null {
    return this.phase === 'geschafft' || this.phase === 'abschluss' ? null : (this.lesson?.steps[this.index] ?? null);
  }

  get help(): HelpLevel {
    return this.game.tutorial.help === 'aus' ? 'normal' : this.game.tutorial.help;
  }

  // ------------------------------------------------------------ Steuern

  startLesson(id: string): void {
    const lesson = this.lessons.find((l) => l.id === id);
    if (!lesson) return;
    this.game.tutorial.lesson = id;
    if (this.game.tutorial.help === 'aus') this.game.tutorial.help = 'normal';
    if (!lesson.need) this.game.tutorial.paused = null;
    this.game.tutorial.offer = null;
    this.memo.clear();
    this.resume = null;
    this.again = false;
    lesson.prepare?.(this.game, true);
    this.enter(0);
    this.game.tutorialChanged();
  }

  /** Beenden; beim ersten Durchgang merkt sich Heinz, wo es weitergeht. */
  stop(): void {
    const t = this.game.tutorial;
    const lesson = this.lesson;
    // Eine Lektion bei Bedarf, die man abbricht, bietet Heinz nicht noch einmal an; im Pausenmenü gibt es sie weiter.
    if (lesson?.need) {
      if (!t.finished.includes(lesson.id) && !t.skipped.includes(lesson.id)) t.skipped.push(lesson.id);
    } else if (lesson && !tutorialDone(t, this.main.map((l) => l.id))) {
      const here = this.main.indexOf(lesson);
      const open = this.phase === 'geschafft' || t.finished.includes(lesson.id) ? this.main.slice(here + 1).find((l) => !t.finished.includes(l.id)) : undefined;
      if (this.phase !== 'geschafft' && !t.finished.includes(lesson.id)) t.paused = { lesson: lesson.id, step: t.step };
      else if (this.phase === 'geschafft' && open) t.paused = { lesson: open.id, step: null };
    }
    t.lesson = null;
    t.step = null;
    this.phase = 'schritt';
    this.game.tutorialChanged();
  }

  /** Dort weitermachen, wo man das Tutorial verlassen hat */
  resumePaused(): void {
    const paused = this.game.tutorial.paused;
    const lesson = this.lessons.find((l) => l.id === paused?.lesson);
    if (!paused || !lesson) return;
    this.startLesson(lesson.id);
    const index = lesson.steps.findIndex((x) => x.id === paused.step);
    if (index > 0) this.enter(index);
  }

  /** Nicht mehr ans Weitermachen erinnern */
  dismissPaused(): void {
    this.game.tutorial.paused = null;
  }

  setHelp(level: HelpLevel): void {
    this.game.tutorial.help = level;
    this.tipOpen = false;
  }

  /** Angebot ablehnen: „Kann ich schon“ */
  decline(): void {
    const lesson = this.offered;
    const t = this.game.tutorial;
    t.offer = null;
    if (lesson && !t.skipped.includes(lesson.id) && !t.finished.includes(lesson.id)) t.skipped.push(lesson.id);
  }

  /** „Weiter“ (beim Angebot: „Zeig’s mir“) */
  next(): void {
    const offered = this.offered;
    if (offered) {
      this.startLesson(offered.id);
      return;
    }
    if (this.phase === 'abschluss') {
      this.phase = 'schritt';
      return;
    }
    if (this.phase === 'geschafft') {
      this.nextLesson();
      return;
    }
    const step = this.step;
    if (!step) return;
    if (!step.done || this.already || this.phase === 'erledigt') this.advance();
  }

  showTip(): void {
    this.tipOpen = true;
  }

  /** Einen Schritt auslassen, wenn man gar nicht weiterkommt */
  skipStep(): void {
    if (this.step) this.advance();
  }

  skipLesson(): void {
    const lesson = this.lesson;
    if (!lesson) return;
    if (lesson.need) {
      this.finishSamples(lesson);
      this.stop();
      return;
    }
    const { skipped, finished } = this.game.tutorial;
    if (!skipped.includes(lesson.id) && !finished.includes(lesson.id)) skipped.push(lesson.id);
    this.finishSamples(lesson);
    this.nextLesson();
  }

  // ------------------------------------------------------------ Ablauf

  /** keep = Zählstand behalten (der Spieler hat den Schritt schon während des Lesetexts davor erledigt) */
  private enter(index: number, keep = false): void {
    this.index = index;
    this.phase = 'schritt';
    this.already = null;
    this.ahead = null;
    this.tipOpen = false;
    if (!keep) this.baseline = new Map(this.game.actions);
    this.lastProgress = this.now();
    const step = this.lesson?.steps[index] ?? null;
    this.game.tutorial.step = step?.id ?? null;
    step?.start?.(this.context());
  }

  private context(): StepContext {
    return {
      game: this.game,
      ui: this.ui,
      since: (action) => this.game.count(action) - (this.baseline.get(action) ?? 0),
      memo: this.memo,
    };
  }

  /** Nächster Schritt im normalen Ablauf (Nachhol-Schritte liegen daneben) */
  private nextIndex(lesson: Lesson): number {
    let next = this.index + 1;
    if (!lesson.steps[this.index]?.hidden) while (lesson.steps[next]?.hidden) next++;
    return next;
  }

  private advance(): void {
    const lesson = this.lesson;
    if (!lesson) return;
    this.again = false;
    if (this.resume !== null) {
      const target = this.resume;
      this.resume = null;
      this.enter(target);
      return;
    }
    const next = this.nextIndex(lesson);
    if (next < lesson.steps.length) {
      this.enter(next);
      return;
    }
    const t = this.game.tutorial;
    if (!t.finished.includes(lesson.id)) t.finished.push(lesson.id);
    t.skipped = t.skipped.filter((id) => id !== lesson.id);
    t.step = null;
    this.finishSamples(lesson);
    this.phase = 'geschafft';
    this.game.tutorialChanged();
  }

  private finishSamples(lesson: Lesson): void {
    if (lesson.samples) this.game.addSamples(lesson.samples);
  }

  private nextLesson(): void {
    const t = this.game.tutorial;
    // nach einer Lektion bei Bedarf geht es mit dem Spiel weiter, nicht mit der nächsten Lektion
    if (this.lesson?.need) {
      this.stop();
      return;
    }
    const main = this.main;
    const here = main.findIndex((l) => l.id === t.lesson);
    const open = main.slice(here + 1).find((l) => !t.finished.includes(l.id));
    if (open) {
      this.startLesson(open.id);
      return;
    }
    const complete = main.every((l) => t.finished.includes(l.id));
    this.stop();
    if (complete && !t.certificate) {
      t.certificate = true;
      this.phase = 'abschluss';
    }
  }

  /** Einmal je Bildfolge (oder seltener): prüfen, ob der Schritt geschafft ist. */
  update(ui: UiView): void {
    this.ui = ui;
    this.game.session.freeTravel = this.lesson !== null;
    const lesson = this.lesson;
    if (!lesson) this.checkNeeds(ui);
    if (!lesson || this.phase === 'geschafft' || this.phase === 'abschluss') return;
    lesson.guard?.(this.game);
    const step = lesson.steps[this.index];
    if (!step) return;
    if (this.phase === 'erledigt') {
      if (this.now() - this.doneAt >= DONE_MS) this.advance();
      return;
    }
    const c = this.context();
    // solange ein Crash offen ist, geht es nur im Crash-Fenster weiter
    if (this.game.session.crash) return;
    const lost = step.fallback?.(c) ?? null;
    const target = lost ? lesson.steps.findIndex((s) => s.id === lost) : -1;
    if (target >= 0) {
      this.resume = null;
      this.enter(target);
      return;
    }
    for (const id of step.requires ?? []) {
      const back = lesson.steps.findIndex((s) => s.id === id);
      const needed = lesson.steps[back];
      if (back < 0 || back >= this.index || !needed?.done || (needed.holds ?? needed.done)(c)) continue;
      this.resume ??= this.index;
      this.enter(back);
      this.again = true;
      return;
    }
    if (!step.done) {
      // reine Lesetexte gibt es bei wenig Hilfe nur, wenn sie eigens dafür geschrieben sind
      if (this.help === 'wenig' && step.wenig === undefined && !step.hidden) {
        this.advance();
        return;
      }
      // Hat der Spieler schon getan, was als Nächstes kommt, geht es ohne „Weiter“ dorthin, gleich mit Häkchen.
      const next = this.nextIndex(lesson);
      const following = this.resume === null && !step.hidden ? lesson.steps[next] : undefined;
      if (!following?.done) return;
      const ok = following.done(c);
      if (this.ahead === null) this.ahead = ok;
      else if (ok && !this.ahead) {
        this.enter(next, true);
        this.phase = 'erledigt';
        this.doneAt = this.now();
      } else if (!ok) this.ahead = false;
      return;
    }
    const ok = step.done(c);
    if (this.already === null) this.already = ok;
    if (!ok) {
      this.already = false;
      if (!this.tipOpen && this.help === 'normal' && this.now() - this.lastProgress > TIP_AFTER_MS) this.tipOpen = true;
      return;
    }
    // schon erledigt: kurz abhaken und von selbst weiter, ohne dass man „Weiter“ drücken muss
    if (this.already && (this.help === 'wenig' || this.resume !== null || step.quiet)) {
      this.advance();
      return;
    }
    this.phase = 'erledigt';
    this.doneAt = this.now();
  }

  /** Braucht der Spieler gerade eine Lektion bei Bedarf? Dann bietet Heinz sie an. */
  private checkNeeds(ui: UiView): void {
    const t = this.game.tutorial;
    const open = (l: Lesson) => !t.finished.includes(l.id) && !t.skipped.includes(l.id);
    if (t.offer !== null) {
      const offered = this.lessons.find((l) => l.id === t.offer);
      if (!offered?.need || !open(offered)) t.offer = null;
      return;
    }
    if (t.help === 'aus' || this.phase === 'abschluss') return;
    const due = this.lessons.find((l) => l.need && open(l) && l.need.when(this.game, ui));
    if (due) t.offer = due.id;
  }

  // ------------------------------------------------------------ Anzeige

  /** An der Maschine liegt das falsche Programm: erst das richtige öffnen */
  private programRoute(lesson: Lesson, step: LessonStep, c: StepContext): Route | null {
    const id = lesson.wanted?.(c, step.id) ?? null;
    const control = this.ui.control;
    if (!id || !control || id === this.game.library.activeProgramId || this.game.session.busy || this.game.session.inspection) return null;
    const file = this.game.library.managerPrograms.find((f) => f.id === id);
    if (!file || control.mode === 'mask') return null;
    if (control.mode === 'manager') return { text: `Wähl dein Programm „${file.program.name}“ und drück „Öffnen“.`, marks: [`text:${file.program.name}`, 'soft:Öffnen'], object: null };
    return { text: `Auf der Steuerung liegt ein anderes Programm. Drück PM und öffne „${file.program.name}“.`, marks: ['mode:PM'], object: null };
  }

  private crashCard(base: Pick<TutorialCard, 'lesson' | 'lessonNr' | 'lessonCount' | 'total'>): TutorialCard {
    const travel = this.game.session.canTimeTravel;
    return {
      ...base, kind: 'schritt', nr: this.index + 1, goal: 'Crash! Lies, was passiert ist.', tip: null, advice: null, values: [], learned: [],
      text: travel
        ? 'Kein Drama, dafür üben wir. Im Fenster steht die Ursache; mit „Zeitreise“ machst du den Crash ungeschehen, im Tutorial kostet das nichts.'
        : 'Kein Drama, das ist jedem schon passiert. Im Fenster steht die Ursache; „Reparieren“ kostet Zeit und Geld, danach geht es weiter.',
      marks: [travel ? 'text:Zeitreise' : 'text:Reparieren'],
      canContinue: false, continueLabel: 'Weiter', canTip: false, canDecline: false, done: false, mood: 'ernst', object: null, arrow: null,
    };
  }

  private text(value: Dynamic<string> | undefined, c: StepContext): string {
    return value === undefined ? '' : typeof value === 'function' ? value(c) : value;
  }

  card(): TutorialCard | null {
    if (this.phase === 'abschluss') {
      return {
        kind: 'abschluss', lesson: 'Spanführerschein', lessonNr: 0, lessonCount: this.lessons.length, nr: 0, total: 0, goal: '', text: '', tip: null, advice: null, values: [], learned: [], marks: [],
        canContinue: true, continueLabel: 'Danke, Heinz!', canTip: false, canDecline: false, done: true, mood: 'freut', object: null, arrow: null,
      };
    }
    const offered = this.offered;
    if (offered?.need) {
      return {
        kind: 'angebot', lesson: offered.title, lessonNr: 0, lessonCount: this.main.length, nr: 0, total: 0, goal: offered.title, text: offered.need.offer, tip: null, advice: null, values: [], learned: [], marks: [],
        canContinue: true, continueLabel: 'Zeig’s mir', canTip: false, canDecline: true, done: false, mood: 'zeigt', object: null, arrow: null,
      };
    }
    const lesson = this.lesson;
    if (!lesson) return null;
    const lessonNr = lesson.need ? 0 : this.main.indexOf(lesson) + 1;
    const base = { lesson: lesson.title, lessonNr, lessonCount: this.main.length, total: lesson.steps.filter((x) => !x.hidden).length };
    if (this.phase === 'geschafft') {
      const last = lesson.need !== undefined || this.main.every((l) => this.game.tutorial.finished.includes(l.id));
      return {
        ...base, kind: 'geschafft', nr: lesson.steps.length, goal: 'Lektion geschafft!', text: 'Gut gemacht. Das nimmst du mit:', tip: null, advice: null, values: [], learned: lesson.learned, marks: [],
        canContinue: true, continueLabel: last ? 'Weiter' : 'Nächste Lektion', canTip: false, canDecline: false, done: true, mood: 'freut', object: null, arrow: null,
      };
    }
    const step = lesson.steps[this.index];
    if (!step) return null;
    if (this.game.session.crash && this.ui.control?.mode === 'machine') return this.crashCard(base);
    const c = this.context();
    const help = this.help;
    const done = this.phase === 'erledigt';
    const exact = help === 'voll' || this.tipOpen;
    const route = !done && step.place && !(step.done?.(c) ?? false) ? (this.programRoute(lesson, step, c) ?? routeTo(step.place, this.ui, this.game, [...(step.windows ?? []), ...(step.object ? [step.object] : [])])) : null;
    const spoken = help === 'voll' ? this.text(step.voll, c) : help === 'normal' ? this.text(step.normal ?? step.voll, c) : this.text(step.wenig, c);
    const marks = typeof step.marks === 'function' ? step.marks(c) : (step.marks ?? []);
    const raw = route?.object ?? step.object ?? (step.place ? PLACE_OBJECT[step.place] : null);
    // „Die Drehmaschine“ ist die, an der man gerade arbeitet
    const object = raw === 'drehmaschine' ? (this.game.objectIdOf(this.game.active) as WorkshopObjectId) : raw;
    const again = this.again && !done ? 'Das brauchst du noch einmal, dann geht es weiter.' : null;
    return {
      ...base,
      kind: 'schritt',
      nr: lesson.steps.slice(0, this.index + 1).filter((x) => !x.hidden).length,
      goal: step.goal,
      text: route && help !== 'wenig' ? route.text : spoken,
      tip: !route && this.tipOpen && help !== 'voll' ? this.text(step.tip ?? step.voll, c) : null,
      advice: again ?? (route || done || (help === 'wenig' && !this.tipOpen) ? null : (step.advice?.(c, exact) ?? null)),
      values: !route && exact ? (step.values?.(c) ?? []) : [],
      learned: [],
      marks: route ? (help === 'wenig' && !this.tipOpen ? [] : route.marks) : exact && !done ? marks : [],
      canContinue: !step.done,
      continueLabel: 'Weiter',
      canTip: help !== 'voll' && !this.tipOpen && step.done !== undefined && !done,
      canDecline: false,
      done,
      mood: done ? 'freut' : (step.mood ?? 'normal'),
      object,
      arrow: route || done || !exact ? null : step.arrow ? step.arrow(c) : arrowOf(marks),
    };
  }
}
