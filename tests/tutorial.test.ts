import { describe, expect, it } from 'vitest';
import { HOME, PROBE, type MachineSession } from '../src/cnc/machineSession';
import { createDefaultHeader, type Program, type ProgramHeader } from '../src/cnc/program';
import { simulateProgram } from '../src/cnc/simulator';
import { createDefaultToolTable, createDefaultWorkOffsets, findTool, loadTool, magazineTools, unloadTool, toolCatalog, updateTool } from '../src/cnc/toolTable';
import { trueToolLengths } from '../src/cnc/toolTruth';
import { effectiveDiameterOffset } from '../src/cnc/wear';
import { caliperReading, createInspection } from '../src/cnc/inspection';
import { heinzPresent } from '../src/core/companion';
import { measurePart } from '../src/cnc/measurement';
import { Game } from '../src/core/game';
import { partLength, partMaxDiameter, usualDiameter } from '../src/core/orders';
import { buildProgram, extraSteps, headerDeviations, orderProblem, programDone, type ProgramTask } from '../src/core/programTasks';
import { createSave, parseSave } from '../src/core/save';
import { EMPTY_VIEW, MAX_SENTENCES, TIP_AFTER_MS, Tutorial, type ControlView, type StepContext, type UiView } from '../src/core/tutorial';
import type { HelpLevel } from '../src/core/tutorialState';
import { INTRO } from '../src/data/intro';
import { LESSON_IDS, NEED_LESSON_IDS } from '../src/data/lessonIds';
import { LESSONS, MAIN_LESSONS, NEED_LESSONS } from '../src/data/lessons';
import { faceMove, probeMove, scratchRange } from '../src/data/lessons/helpers';
import { PROBE_MID } from '../src/cnc/probe';
import { BOLT, BUSH, CAP_1, CAP_2, CONE, CONTOUR_GROOVE, GROOVE, INNER_CONE, SPACER_1, SPACER_2, TAP_M8, THREAD_BOLT } from '../src/data/lessons/tasks';
import { BAUER_DL180 } from '../src/data/machines';
import { MECHANICS } from '../src/data/mechanics';
import { MATERIALS } from '../src/data/materials';
import { findPart } from '../src/data/parts';

// ------------------------------------------------------------------ Automatischer Spieler

const PLAN: ControlView = {
  mode: 'plan', menu: 'main', selected: -1, marking: false, copied: 0, clipboardOpen: false, mask: null, sim: null, manager: null, offset: null,
  panel: 'start', tsm: { tool: '', rpm: '', dir: 'M3' }, toolPicker: false, dialog: null, clampLength: 0, bench: false, ruler: false, wheelAxis: 'Z', wheelStep: 0.01,
};

/** Spielt das Tutorial am Kern durch: macht, was die Oberfläche machen würde. */
class Bot {
  readonly game: Game;
  tutorial: Tutorial;
  time = 0;
  ui: UiView = { ...EMPTY_VIEW };
  /** gesehene Schritte */
  readonly seen: string[] = [];
  /** was dem Spieler gesagt wurde */
  readonly told: string[] = [];

  constructor(help: HelpLevel) {
    this.game = new Game(BAUER_DL180, { toolTable: createDefaultToolTable(BAUER_DL180.turretSlots, () => 0.37), workOffsets: createDefaultWorkOffsets() }, null, 42, { company: 'Bot', difficulty: 'lernmodus', help });
    this.tutorial = new Tutorial(this.game, LESSONS, () => this.time);
  }

  get s(): MachineSession {
    return this.game.session;
  }

  // -------------------------------------------------- Wege

  control(change: Partial<ControlView>): void {
    this.ui = { place: 'steuerung', window: null, pc: null, control: { ...PLAN, ...(this.ui.control ?? {}), ...change } };
  }

  workshop(window: string | null = null): void {
    if (this.ui.place === 'steuerung') this.game.leaveMachine();
    this.ui = { place: 'werkstatt', window, pc: null, control: null };
  }

  pc(site: string, change: Partial<NonNullable<UiView['pc']>> = {}): void {
    if (this.ui.place === 'steuerung') this.game.leaveMachine();
    this.ui = { place: 'werkstatt', window: 'buero', control: null, pc: { site, erpTab: 'auftraege', mailOrder: null, mailOpen: false, orderId: null, ...change } };
  }

  toControl(): void {
    if (this.ui.place === 'steuerung') return;
    this.game.enterMachine();
    this.control({ ...PLAN });
  }

  machine(mode: 'JOG' | 'AUTO'): void {
    this.toControl();
    const lib = this.game.library;
    this.game.prepareJob(lib.partId);
    this.s.loadJob({ id: lib.activeProgramId, program: lib.program, materialId: lib.materialId, part: findPart(lib.partId) });
    if (this.s.mode !== mode) this.ok(this.s.setMode(mode));
    this.control({ mode: 'machine', panel: 'start', dialog: null, bench: false });
  }

  plan(): void {
    this.toControl();
    this.control({ mode: 'plan', bench: false, manager: null, sim: null, offset: null });
  }

  ok(result: { ok: boolean; message?: string }): void {
    expect(result.ok, `${this.tutorial.lesson?.id}/${this.tutorial.step?.id}: ${result.message}`).toBe(true);
  }

  door(state: 'zu' | 'offen'): void {
    if (this.s.spindle.on && state === 'offen') this.s.reset();
    if (this.s.door !== state) this.ok(this.s.toggleDoor());
  }

  // -------------------------------------------------- Handgriffe

  clamp(kind: 'stange' | 'halbfertig' = 'stange'): void {
    this.machine('JOG');
    this.door('offen');
    this.ok(this.s.clampBlank(kind, kind === 'stange' ? this.s.requiredProtrusion : undefined));
    this.door('zu');
  }

  jog(axis: 'X' | 'Z', dir: 1 | -1, seconds: number): void {
    this.s.jogKey = { axis, dir, rapid: false };
    for (let t = 0; t < seconds && this.s.jogKey; t += 0.02) this.s.update(0.02);
    this.s.jogKey = null;
  }

  probe(id: string): void {
    const s = this.s;
    s.override = 1;
    this.machine('JOG');
    s.pos = { x: HOME.x, z: HOME.z };
    if (s.spindle.on) s.reset();
    this.ok(s.applyTsm(id, null, 'M3'));
    if (!s.probeOut) this.ok(s.startToolMeasure());
    this.control({ panel: 'werkzeug' });
    const tool = findTool(s.toolTable, id)!;
    const truth = trueToolLengths(tool);
    s.pos = { x: 2 * (PROBE.rMax + 8) + truth.X, z: PROBE_MID.z - tool.noseRadius + truth.Z };
    this.touch('X');
    s.pos = { x: 2 * (PROBE_MID.r - tool.noseRadius) + truth.X, z: PROBE.zMax + 12 + truth.Z };
    this.touch('Z');
    s.pos = { x: HOME.x, z: HOME.z };
  }

  touch(axis: 'X' | 'Z'): void {
    const s = this.s;
    this.ok(s.selectProbeAxis(axis));
    this.ok(s.startProbing());
    for (let i = 0; i < 2000 && s.probeRun; i++) s.update(0.05);
    expect(s.probeTouched[axis]).toBe(true);
  }

  /** Werkzeug vor die Planfläche: gap in mm, Schneide auf halbem Radius */
  beforeFace(gapZ: number): void {
    const s = this.s;
    const real = s.realGap()!;
    s.pos.z += gapZ - real.Z;
    const [lo, hi] = scratchRange({ game: this.game, ui: this.ui, since: () => 0, memo: new Map() });
    s.pos.x += (lo + hi) / 2 - 2 * (s.clamp!.stock.maxRadius() + real.X);
  }

  scratch(): void {
    this.beforeFace(1);
    for (let i = 0; i < 400 && !this.s.contact; i++) this.s.handwheel('Z', -1, 0.01);
    expect(this.s.contact).not.toBeNull();
  }

  zeroManual(): void {
    const s = this.s;
    s.override = 1;
    this.machine('JOG');
    s.pos = { x: HOME.x, z: HOME.z };
    this.ok(s.applyTsm('SCHLICHTER_35', 1500, 'M3'));
    this.scratch();
    this.ok(s.setZeroManual(Math.round(((s.clamp!.knownAllowance ?? 0.5) - s.scratchDepth) * 100) / 100));
    s.reset();
    s.pos = { x: HOME.x, z: HOME.z };
  }

  runAll(): void {
    const s = this.s;
    s.tempo = 10;
    s.override = 1;
    for (let k = 0; k < 400; k++) {
      if (s.run?.state !== 'laeuft') {
        if (s.run?.state === 'fertig') break;
        this.ok(s.ncStart());
      }
      for (let i = 0; i < 20000 && s.run?.state === 'laeuft'; i++) s.update(0.05);
      expect(s.crash, s.crash?.explanation).toBeNull();
    }
    expect(s.run?.state).toBe('fertig');
  }

  takeOut(): void {
    this.door('offen');
    this.ok(this.s.takePart());
  }

  measureAll(): void {
    const inspection = this.s.inspection!;
    const part = findPart(inspection.partId)!;
    const real = measurePart({ ...part, dimensions: inspection.rows.map((r) => r.dimension) }, inspection.stock);
    inspection.rows.forEach((row, i) => {
      const actual = real[i]!.actual;
      expect(actual, `${row.dimension.label} nicht messbar`).not.toBeNull();
      row.reading = caliperReading(actual!);
      row.status = real[i]!.status;
      expect(`${row.dimension.label} ${row.status}`).toContain('passend');
      this.s.bookMeasurement(row.dimension.label);
    });
  }

  // -------------------------------------------------- Programme

  header(partId: string): ProgramHeader {
    const part = findPart(partId)!;
    const order = this.game.orders.active.find((o) => o.partId === partId && this.game.supplyFor(o));
    const XA = (order ? this.game.supplyFor(order)?.diameter : undefined) ?? Math.max(usualDiameter(part), Math.ceil(partMaxDiameter(part)));
    const ZB = -(Math.ceil(partLength(part)) + 8);
    return { ...createDefaultHeader(), XA, ZA: 1, ZB, ZI: ZB - 20, XRA: XA + 6 };
  }

  newProgram(name: string, partId: string): void {
    const program: Program = { name, header: partId ? this.header(partId) : createDefaultHeader(), steps: [] };
    const id = `bot-${name}`;
    this.game.library.managerPrograms.push({ id, program, materialId: findPart(partId)?.material ?? '11SMnPb30', partId, tutorial: false, folder: 'Kunden' });
    this.game.activateProgram(id);
    this.game.track('programm-offen');
  }

  edit(change: (program: Program) => void): void {
    const lib = this.game.library;
    change(lib.program);
    const file = lib.managerPrograms.find((f) => f.id === lib.activeProgramId)!;
    file.program = structuredClone(lib.program);
  }

  fill(task: ProgramTask, count = task.steps.length): void {
    this.edit((p) => {
      const done = buildProgram(p.name, p.header, task);
      p.header = done.header;
      p.steps = done.steps.slice(0, count);
    });
    this.game.track('kopf-ok');
  }

  simulate(): void {
    const { program, materialId } = this.game.library;
    const table = this.game.session.toolTable;
    const result = simulateProgram(program, { materialId, tools: toolCatalog(table), loadedTools: new Set(table.slots.filter((id): id is string => id !== null)) });
    expect(result.issues.filter((i) => i.severity === 'fehler').map((i) => i.message)).toEqual([]);
    expect(result.crash).toBeNull();
    this.control({ mode: 'sim', sim: { done: true, valid: true } });
    this.game.track('sim-gut');
  }

  // -------------------------------------------------- Schleife

  tick(ms = 250): void {
    this.time += ms;
    this.tutorial.update(this.ui);
  }

  /** Bei jedem neuen Schritt erst einmal woanders hingehen: Heinz muss den Weg zurück zeigen. */
  wander = false;
  private readonly wandered = new Set<string>();

  private detour(): void {
    const step = this.tutorial.step;
    const back = this.ui;
    const key = `${this.tutorial.lesson?.id}/${step?.id}`;
    if (this.wandered.has(key)) return;
    this.wandered.add(key);
    if (!step?.place || step.place === 'werkstatt' || this.ui.place !== 'steuerung' || this.s.busy || this.s.crash) return;
    this.workshop('materiallager');
    this.tick();
    const card = this.tutorial.card()!;
    if (!card.done) {
      expect(card.text, `${this.tutorial.lesson?.id}/${step.id}`).toMatch(/Esc|Drehmaschine/);
      expect(card.marks.length, `${this.tutorial.lesson?.id}/${step.id}`).toBeGreaterThan(0);
    }
    this.game.enterMachine();
    this.ui = back;
  }

  /** Spielt, bis die Lektion zu Ende ist (oder der Schritt `until` dran ist). */
  play(lessonId: string, until = ''): void {
    for (let i = 0; i < 400; i++) {
      this.tick();
      const card = this.tutorial.card();
      if (!card || card.kind !== 'schritt' || this.tutorial.step?.id === until) return;
      const id = this.tutorial.step!.id;
      if (this.seen.at(-1) !== `${lessonId}/${id}`) {
        this.seen.push(`${lessonId}/${id}`);
        this.told.push(card.text);
        if (this.wander) this.detour();
        continue;
      }
      if (card.done) continue;
      if (card.canContinue) {
        this.tutorial.next();
        continue;
      }
      const act = ACTIONS[`${lessonId}/${id}`] ?? ACTIONS[id];
      if (!act) throw new Error(`Der Bot weiß nicht, was bei ${lessonId}/${id} zu tun ist (${card.text}).`);
      act(this);
      this.tick(10);
    }
    throw new Error(`Lektion ${lessonId} hängt bei ${this.tutorial.step?.id} (zuletzt ${this.seen.slice(-6).join(', ')}): ${JSON.stringify(this.tutorial.card())}`);
  }
}

const order = (b: Bot) => b.game.orders.find(b.game.tutorial.order!)!;

/** Was bei jedem Schritt zu tun ist, so wie es Heinz sagt */
const ACTIONS: Readonly<Record<string, (b: Bot) => void>> = {
  // Lektion 1
  laufen: (b) => {
    for (let i = 0; i < 3; i++) b.game.track('schritte');
  },
  benutzen: (b) => b.game.track('kaffee'),
  lager: (b) => {
    b.workshop('materiallager');
    b.game.track('lager-offen');
  },
  wagen: (b) => {
    b.workshop('werkzeugwagen');
    b.game.track('wagen-offen');
  },
  tempo: (b) => {
    b.workshop();
    b.game.speed = 2;
  },
  pause: (b) => {
    b.game.track('pause');
    b.game.speed = 1;
  },
  radio: (b) => b.game.track('radio'),
  speichern: (b) => b.game.track('gespeichert'),
  // Lektion 2
  hin: (b) => b.toControl(),
  jog: (b) => b.machine('JOG'),
  'tuer-auf': (b) => b.door('offen'),
  'erster-span/spannen': (b) => b.ok(b.s.clampBlank('stange', 33)),
  'tuer-zu': (b) => b.door('zu'),
  tsm: (b) => b.ok(b.s.applyTsm('SCHRUPPER_80', 2000, 'M3')),
  anfahren: (b) => b.beforeFace(8),
  ankratzen: (b) => {
    b.control({ wheelAxis: 'Z', wheelStep: 0.1 });
    b.scratch();
  },
  'erster-span/regler': (b) => {
    b.s.override = 0.3;
  },
  abheben: (b) => b.s.handwheel('Z', 20, 0.1),
  hoch: (b) => {
    for (let i = 0; i < 400 && b.s.realGap()!.X < 1.5; i++) b.s.handwheel('X', 1, 0.1);
  },
  zustellen: (b) => b.s.handwheel('Z', -25, 0.1),
  planen: (b) => {
    b.jog('X', -1, 8);
    expect(b.s.crash, b.s.crash?.explanation).toBeNull();
  },
  wegfahren: (b) => b.jog('Z', 1, 1),
  'regler-100': (b) => {
    b.s.override = 1;
  },
  verlassen: (b) => b.workshop(),
  'not-aus': (b) => b.s.emergencyStop(),
  reset: (b) => b.ok(b.s.reset()),
  freifahren: (b) => {
    b.s.override = 1;
    b.jog('X', 1, 4);
    b.jog('Z', 1, 3);
  },
  // Lektion 3
  taster: (b) => {
    b.machine('JOG');
    b.s.pos = { x: HOME.x, z: HOME.z };
    b.ok(b.s.startToolMeasure());
    b.control({ panel: 'werkzeug' });
  },
  'x-stellen': (b) => {
    const tool = findTool(b.s.toolTable, 'SCHRUPPER_80')!;
    const truth = trueToolLengths(tool);
    b.s.pos = { x: 2 * (PROBE.rMax + 8) + truth.X, z: PROBE_MID.z - tool.noseRadius + truth.Z };
  },
  'x-antasten': (b) => b.touch('X'),
  'z-stellen': (b) => {
    const tool = findTool(b.s.toolTable, 'SCHRUPPER_80')!;
    const truth = trueToolLengths(tool);
    b.s.pos = { x: 2 * (PROBE_MID.r - tool.noseRadius) + truth.X, z: PROBE.zMax + 12 + truth.Z };
  },
  'z-antasten': (b) => b.touch('Z'),
  'messen-SCHLICHTER_35': (b) => b.probe('SCHLICHTER_35'),
  'messen-ABSTECHER_3': (b) => b.probe('ABSTECHER_3'),
  fertig: (b) => {
    b.s.endToolMeasure();
    b.control({ panel: 'start' });
  },
  ofs: (b) => b.control({ mode: 'offset', offset: { tab: 'liste', row: 'P1', form: null } }),
  zurueck: (b) => b.machine('JOG'),
  rohteil: (b) => b.clamp(),
  'einrichten/auto': (b) => b.ok(b.s.setZeroAuto()),
  // Lektion 4
  pm: (b) => {
    b.toControl();
    b.control({ mode: 'manager', manager: { form: null, partId: '', directory: false, generator: false, folder: 'Tutorials' } });
  },
  'programmieren/neu': (b) => {
    b.newProgram('MEIN_BOLZEN', 'anschlagbolzen');
    b.plan();
  },
  zeichnung: (b) => {
    b.game.track('klemmbrett');
    b.control({ clipboardOpen: true });
  },
  zu: (b) => b.control({ clipboardOpen: false }),
  kopf: (b) => {
    expect(headerDeviations(b.game.library.program, BOLT).length).toBeGreaterThan(0);
    b.fill(BOLT, 0);
  },
  ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`zyklus-anschlagbolzen-${n}`, (b: Bot) => b.fill(BOLT, n)])),
  // Lektion 9 und 10
  'bohren/neu': (b) => {
    b.newProgram('MEINE_BUCHSE', 'buchse');
    b.plan();
  },
  'bohren/kopf': (b) => b.fill(BUSH, 0),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((n) => [`zyklus-buchse-${n}`, (b: Bot) => b.fill(BUSH, n)])),
  'kontur/neu': (b) => {
    b.newProgram('MEIN_KEGEL', 'kegelzapfen');
    b.plan();
  },
  'kontur/kopf': (b) => b.fill(CONE, 0),
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`zyklus-kegelzapfen-${n}`, (b: Bot) => b.fill(CONE, n)])),
  simulation: (b) => b.simulate(),
  // Lektion 5
  'einfahren/spannen': (b) => b.clamp(),
  'ruestprotokoll': (b) => b.control({ mode: 'machine', dialog: 'protokoll' }),
  'ruestprotokoll-zu': (b) => b.control({ dialog: null }),
  werkzeuge: (b) => {
    for (const id of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) b.probe(id);
    b.s.endToolMeasure();
  },
  nullpunkt: (b) => {
    b.machine('JOG');
    b.ok(b.s.setZeroAuto());
  },
  'einfahren/auto': (b) => b.machine('AUTO'),
  einzelsatz: (b) => {
    expect(b.s.single).toBe('aus');
    b.s.single = 'schritt';
  },
  regler: (b) => {
    b.s.override = 0.3;
  },
  'einfahren/start': (b) => {
    b.s.single = 'schritt';
    b.ok(b.s.ncStart());
    for (let i = 0; i < 20000 && b.s.run?.state === 'laeuft'; i++) b.s.update(0.05);
  },
  stopp: (b) => {
    b.s.ncStop();
    b.door('offen');
  },
  lineal: (b) => {
    b.control({ ruler: true });
    expect(b.s.readRuler('X')).not.toBeNull();
    expect(b.s.readRuler('Z')).not.toBeNull();
  },
  weiter: (b) => {
    b.control({ ruler: false });
    b.door('zu');
    b.ok(b.s.ncStart());
  },
  durchlauf: (b) => b.runAll(),
  entnehmen: (b) => b.takeOut(),
  messplatz: (b) => b.control({ bench: true }),
  messen: (b) => b.measureAll(),
  entscheiden: (b) => {
    b.s.decide('fertig');
    b.control({ bench: false });
  },
  'verschleiss/korrektur': (b) => {
    b.toControl();
    b.control({ mode: 'offset', offset: { tab: 'verschleiss', row: 'P2', form: 'verschleiss' } });
    const t = findTool(b.s.toolTable, 'SCHLICHTER_35')!;
    // so viel, wie der Ø gewandert ist: zu dick heißt minus
    const value = Math.round((t.wearX - effectiveDiameterOffset(t)) * 100) / 100;
    const r = updateTool(b.s.toolTable, { ...t, wearX: value });
    if (r.ok) b.s.setTables(r.table, b.s.workOffsets);
    b.control({ offset: { tab: 'verschleiss', row: 'P2', form: null } });
  },
  // Lektion 6
  markieren: (b) => b.control({ mode: 'plan', copied: 5 }),
  'zwei-spannungen/neu': (b) => {
    b.newProgram('DISTANZ_S1', 'distanzbolzen');
    b.plan();
  },
  einfuegen: (b) => b.edit((p) => {
    p.steps = buildProgram('', p.header, BOLT).steps;
  }),
  anpassen: (b) => b.fill(SPACER_1),
  sim1: (b) => {
    b.plan();
    b.simulate();
  },
  spannen1: (b) => b.clamp(),
  werkzeuge1: (b) => {
    for (const id of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) b.probe(id);
    b.s.endToolMeasure();
  },
  nullpunkt1: (b) => {
    b.machine('JOG');
    b.ok(b.s.setZeroAuto());
  },
  ...Object.fromEntries(['1', '2'].flatMap((k) => [
    [`auto${k}`, (b: Bot) => b.machine('AUTO')],
    [`einzelsatz${k}`, (b: Bot) => {
      b.s.single = 'schritt';
    }],
    [`regler${k}`, (b: Bot) => {
      b.s.override = 0.3;
    }],
    [`start${k}`, (b: Bot) => {
      b.ok(b.s.ncStart());
      for (let i = 0; i < 20000 && b.s.run?.state === 'laeuft'; i++) b.s.update(0.05);
    }],
    [`lineal${k}`, (b: Bot) => {
      b.s.ncStop();
      b.door('offen');
      b.control({ ruler: true });
      const soll = b.s.controlGap()!;
      for (const axis of ['X', 'Z'] as const) expect(Math.abs(b.s.readRuler(axis)! - soll[axis]), `Lineal ${axis}`).toBeLessThan(0.75);
    }],
    [`durchlauf${k}`, (b: Bot) => {
      b.control({ ruler: false });
      b.door('zu');
      b.runAll();
    }],
  ])),
  entnehmen1: (b) => b.takeOut(),
  messen1: (b) => {
    b.control({ bench: true });
    b.measureAll();
  },
  halb: (b) => {
    b.s.decide('spannung1');
    b.control({ bench: false });
  },
  neu2: (b) => {
    b.newProgram('DISTANZ_S2', 'distanzbolzen');
    b.plan();
  },
  'zwei-spannungen/kopf2': (b) => b.fill(SPACER_2, 0),
  'zyklus-distanzbolzen-s2-1': (b) => b.fill(SPACER_2),
  'zwei-spannungen/sim2': (b) => {
    b.plan();
    b.simulate();
  },
  umspannen: (b) => b.clamp('halbfertig'),
  tsm2: (b) => {
    b.s.pos = { x: HOME.x, z: HOME.z };
    b.machine('JOG');
    b.ok(b.s.applyTsm('SCHLICHTER_35', 1500, 'M3'));
  },
  anfahren2: (b) => b.beforeFace(5),
  ankratzen2: (b) => b.scratch(),
  nullpunkt2: (b) => b.ok(b.s.setZeroManual(Math.round(((b.s.clamp!.knownAllowance ?? 0.5) - b.s.scratchDepth) * 100) / 100)),
  freifahren2: (b) => {
    b.s.reset();
    b.s.pos = { x: HOME.x, z: HOME.z };
  },
  entnehmen2: (b) => b.takeOut(),
  messen2: (b) => {
    b.control({ bench: true });
    b.measureAll();
  },
  fertig2: (b) => {
    b.s.decide('fertig');
    b.control({ bench: false });
  },
  // Lektion 7
  pc: (b) => b.pc('post'),
  mail: (b) => b.pc('post', { mailOpen: true, mailOrder: order(b).id }),
  annehmen: (b) => {
    expect(b.game.orders.accept(order(b).id)).toBe(true);
  },
  erp: (b) => b.pc('erp', { orderId: order(b).id }),
  reservieren: (b) => {
    const bar = b.game.materials.items.find((i) => i.materialId === 'S235JR' && i.diameter === 30)!;
    b.ok(b.game.assignMaterial(order(b).id, bar.id, 1));
  },
  freigeben: (b) => b.ok(b.game.startOrder(order(b).id)),
  maschine: (b) => {
    b.workshop();
    b.toControl();
  },
  neu1: (b) => {
    b.newProgram('KAPPE_S1', 'hb-0008');
    b.plan();
  },
  programm1: (b) => b.fill(CAP_1),
  erstteil: (b) => {
    b.measureAll();
    b.s.decide('spannung1');
    b.s.single = 'aus';
  },
  weggehen: (b) => {
    b.clamp();
    b.machine('AUTO');
    b.s.single = 'aus';
    b.ok(b.s.ncStart());
    b.workshop();
    for (let i = 0; i < 4000 && b.s.run?.state === 'laeuft'; i++) b.s.runUnattended(1);
    expect(b.s.run?.state).toBe('fertig');
  },
  zweites: (b) => {
    b.machine('AUTO');
    b.takeOut();
    b.measureAll();
    b.s.decide('spannung1');
  },
  'auftrag/neu2': (b) => {
    b.newProgram('KAPPE_S2', 'hb-0008');
    b.plan();
  },
  'auftrag/kopf2': (b) => b.fill(CAP_2, 0),
  'zyklus-hb-0008-s2-1': (b) => b.fill(CAP_2),
  'auftrag/sim2': (b) => {
    b.plan();
    b.simulate();
  },
  teil1: (b) => {
    b.takeOut();
    b.measureAll();
    b.s.decide('fertig');
  },
  fertigstellen: (b) => {
    b.clamp('halbfertig');
    b.machine('AUTO');
    b.runAll();
    b.takeOut();
    b.measureAll();
    b.s.decide('fertig');
    b.door('zu');
  },
  versand: (b) => {
    b.workshop('versandtisch');
    b.ok(b.game.shipOrder(order(b).id));
  },
  // Lektion 8
  generator: (b) => {
    b.game.drawings.generate(1, 5);
  },
  feierabend: (b) => b.game.startNextDay(),
  // Lektionen bei Bedarf
  haendler: (b) => b.pc('werkzeug'),
  'werkzeug-kaufen/kaufen': (b) => {
    for (const id of ['GEWINDE_A60', 'BOHRER_8', 'SENKER_16']) if (!findTool(b.s.toolTable, id)) b.ok(b.game.buyTool(id));
  },
  vorrat: (b) => {
    b.workshop('werkzeugwagen');
    b.game.track('wagen-offen');
  },
  laden: (b) => {
    b.toControl();
    b.control({ mode: 'offset', offset: { tab: 'liste', row: 'P1', form: null } });
    for (const tool of magazineTools(b.s.toolTable)) {
      const r = loadTool(b.s.toolTable, tool.id);
      if (r.ok) b.s.setTables(r.table, b.s.workOffsets);
    }
  },
  'werkzeug-kaufen/vermessen': (b) => {
    // Werkzeuge ohne Messung am Taster: wie beim Vermessen von Hand die Länge übernehmen
    for (const id of b.s.toolTable.slots) {
      const t = id ? findTool(b.s.toolTable, id)! : null;
      if (!t || t.measured) continue;
      const r = updateTool(b.s.toolTable, { ...t, measured: true });
      if (r.ok) b.s.setTables(r.table, b.s.workOffsets);
    }
  },
  'platte/ofs': (b) => {
    b.toControl();
    b.control({ mode: 'offset', offset: { tab: 'verschleiss', row: 'P2', form: null } });
  },
  tauschen: (b) => b.ok(b.game.rotateCorner('SCHLICHTER_35')),
  'platte/vermessen': (b) => {
    b.probe('SCHLICHTER_35');
    b.s.endToolMeasure();
  },
  nachkaufen: (b) => {
    b.pc('werkzeug');
    b.ok(b.game.buyPlates({ key: 'wsp-35-0.4', label: 'Wendeplatte', price: 15 }, 1));
  },
  bestellen: (b) => {
    b.pc('material');
    b.ok(b.game.buyMaterial({ materialId: 'S235JR', diameter: 30, length: 1000, count: 1, mode: 'sofort' }));
  },
  saegen: (b) => {
    b.workshop('saege');
    const bar = b.game.materials.items.find((i) => i.length > 300)!;
    b.ok(b.game.sawBlanks(bar.id, 60, 1));
  },
  'einstich/neu': (b) => {
    b.newProgram('NUT', '');
    b.plan();
  },
  'zyklus--1': (b) => b.fill(GROOVE, 1),
  'einstich/zyklus--2': (b) => b.fill(GROOVE),
  'werkzeuge-kaufen': (b) => {
    b.pc('werkzeug');
    for (const id of ['BOHRER_10', 'BOHRSTANGE_8', 'BOHRER_6_8', 'GEWINDEBOHR_M8']) {
      if (!findTool(b.s.toolTable, id)) b.ok(b.game.buyTool(id));
    }
  },
  'gewindebohren/neu': (b) => {
    b.newProgram('M8', '');
    b.plan();
  },
  ...Object.fromEntries([1, 2].map((n) => [`gewindebohren/zyklus--${n}`, (b: Bot) => b.fill(TAP_M8, n)])),
  'innenkontur/neu': (b) => {
    b.newProgram('KEGEL_I', '');
    b.plan();
  },
  ...Object.fromEntries([1, 2, 3, 4].map((n) => [`innenkontur/zyklus--${n}`, (b: Bot) => b.fill(INNER_CONE, n)])),
  aendern: (b) => {
    const facts = b.game.blankFacts(b.game.library.partId);
    b.edit((p) => {
      if (facts.half) p.header = { ...p.header, XA: facts.half.diameter, ZI: Math.round((p.header.ZA - facts.half.length) * 100) / 100 };
      else if (facts.supplyDiameter !== null) p.header = { ...p.header, XA: facts.supplyDiameter, XRA: facts.supplyDiameter + 6 };
    });
    b.plan();
  },
  'konturnut/neu': (b) => {
    b.newProgram('KNUT', '');
    b.plan();
  },
  ...Object.fromEntries([1, 2, 3].map((n) => [`konturnut/zyklus--${n}`, (b: Bot) => b.fill(CONTOUR_GROOVE, n)])),
  'werkzeuge-laden': (b) => {
    b.toControl();
    b.control({ mode: 'offset', offset: { tab: 'liste', row: 'P1', form: null } });
    // die Werkzeuge der Übungen zuerst, dann der Rest, solange Plätze frei sind
    const first = ['GEWINDEBOHR_M8', 'BOHRER_6_8', 'BOHRSTANGE_8', 'BOHRER_10', 'GEWINDE_A60'];
    const tools = magazineTools(b.s.toolTable).sort((x, y) => (first.includes(y.id) ? 1 : 0) - (first.includes(x.id) ? 1 : 0));
    // Heinz nennt die Werkzeuge, die noch fehlen: die bleiben, Grundwerkzeuge auch
    const named: string[] = [...((b.tutorial.card()?.text ?? '').match(/[A-Z][A-Z0-9_]{3,}/g) ?? [])];
    const keep = new Set(['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3', ...named]);
    for (const tool of tools) {
      // voll: ein Werkzeug entladen, das gerade keiner braucht (wie Heinz es rät)
      const spare = b.s.toolTable.slots.findIndex((id) => id !== null && !keep.has(id));
      if (!b.s.toolTable.slots.includes(null) && named.includes(tool.id) && spare >= 0) {
        const u = unloadTool(b.s.toolTable, spare + 1);
        if (u.ok) b.s.setTables(u.table, b.s.workOffsets);
      }
      const r = loadTool(b.s.toolTable, tool.id);
      if (r.ok) b.s.setTables(r.table, b.s.workOffsets);
    }
  },

  'zyklus-gewindebolzen-7': (b) => b.fill(THREAD_BOLT),
  'zyklus-gewindebolzen-8': (b) => b.fill(THREAD_BOLT),
  'dick/saegen': (b) => {
    const o = b.game.orders.orders.find((x) => x.partId === 'hb-0090')!;
    const bar = b.game.materials.items.find((i) => i.diameter === 50 && i.length >= 32 * o.quantity)!;
    b.workshop('saege');
    b.ok(b.game.sawBlanks(bar.id, 30, o.quantity));
  },
  'material-kaufen': (b) => {
    // was Heinz in der Werteliste nennt: Werkstoff, Ø und Mindestlänge, mit Expresslieferung
    const values = Object.fromEntries(b.tutorial.card()!.values);
    const materialId = MATERIALS.find((m) => m.name === values.Werkstoff)!.id;
    const diameter = Number(/\d+/.exec(values.Durchmesser!)![0]);
    const length = Number(/\d+/.exec(values['Länge']!)![0]);
    b.pc('material');
    b.ok(b.game.buyMaterial({ materialId, diameter, length, count: 1, mode: 'sofort' }));
  },
  'dick/reservieren': (b) => {
    const o = b.game.orders.orders.find((x) => x.partId === 'hb-0090')!;
    const piece = b.game.materials.items.find((i) => i.diameter === 50 && i.length === 30)!;
    b.pc('erp', { orderId: o.id });
    b.ok(b.game.assignMaterial(o.id, piece.id, o.quantity));
  },
  'gewinde/vermessen': (b) => {
    b.probe('GEWINDE_A60');
    b.s.endToolMeasure();
  },
  kss: (b) => {
    b.workshop('werkbank');
    b.ok(b.game.refillCoolant());
  },
  ursache: (b) => {
    b.s.crash = null;
  },
};

function playAll(help: HelpLevel, wander = false): Bot {
  const bot = new Bot(help);
  bot.wander = wander;
  for (const id of LESSON_IDS) {
    expect(bot.tutorial.lesson?.id).toBe(id);
    if (id === 'auftrag' || id === 'rundgang' || id === 'betrieb') bot.workshop();
    bot.play(id);
    const card = bot.tutorial.card()!;
    expect(card.kind, `${id} ${bot.tutorial.step?.id}`).toBe('geschafft');
    expect(bot.game.tutorial.finished).toContain(id);
    bot.tutorial.next();
  }
  return bot;
}

// ------------------------------------------------------------------ Durchspielen

describe('Automatischer Spieler', () => {
  for (const help of ['voll', 'normal', 'wenig'] as const) {
    it(`schafft alle Lektionen mit Hilfe „${help}“ bis zum Spanführerschein`, () => {
      const bot = playAll(help);
      expect(bot.tutorial.card()?.kind).toBe('abschluss');
      expect(bot.game.tutorial.certificate).toBe(true);
      bot.tutorial.next();
      expect(bot.tutorial.active).toBe(false);
      // der Auftrag hat Geld und eine bessere Marktstellung gebracht, die Musterprogramme liegen bereit
      const o = order(bot);
      expect(o.status).toBe('geliefert');
      expect(o.parts.flatMap((p) => p.issues?.map((i) => i.text) ?? [])).toEqual([]);
      expect(o.delivery).toMatchObject({ good: 2, bad: 0, late: false });
      expect(bot.game.orders.reputation).toBeGreaterThan(0);
      for (const id of ['t2-anschlagbolzen', 't3-distanzbolzen-s1', 't3-distanzbolzen-s2']) expect(bot.game.library.managerPrograms.some((f) => f.id === id)).toBe(true);
      // ausführlich und normal bekommt man jeden Schritt zu sehen
      if (help !== 'wenig') {
        for (const lesson of MAIN_LESSONS) for (const step of lesson.steps) if (!step.quiet && !step.hidden) expect(bot.seen, `${lesson.id}/${step.id}`).toContain(`${lesson.id}/${step.id}`);
      }
    }, 120000);
  }

  it('führt auch jede Lektion einzeln und ohne Vorkenntnisse durch', () => {
    for (const id of ['erster-span', 'einrichten', 'programmieren', 'einfahren', 'zwei-spannungen', 'auftrag', 'bohren', 'kontur'] as const) {
      const bot = new Bot('voll');
      bot.tutorial.startLesson(id);
      bot.workshop();
      if (id !== 'erster-span' && id !== 'auftrag') bot.toControl();
      // im Auftrag sind die Werkzeuge noch nicht vermessen, das holt der Bot vorher nach
      if (id === 'auftrag' || id === 'zwei-spannungen') {
        bot.toControl();
        for (const t of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) bot.probe(t);
        bot.s.endToolMeasure();
        if (id === 'auftrag') bot.workshop();
        else bot.plan();
      }
      bot.play(id);
      expect(bot.game.tutorial.finished, id).toContain(id);
    }
  }, 120000);

  it('findet nach jedem Abstecher in die Werkstatt zurück und schafft trotzdem alles', () => {
    const bot = playAll('voll', true);
    expect(bot.game.tutorial.certificate).toBe(true);
  }, 120000);

  it('kommt nach Speichern und Laden mitten in der Lektion weiter', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('einfahren');
    bot.toControl();
    bot.play('einfahren', 'start');
    expect(bot.tutorial.step?.id).toBe('start');
    const save = parseSave(JSON.stringify(createSave(bot.game)))!;
    const game = new Game(BAUER_DL180, { toolTable: createDefaultToolTable(BAUER_DL180.turretSlots), workOffsets: createDefaultWorkOffsets() }, save);
    const tutorial = new Tutorial(game, LESSONS, () => 0);
    expect(tutorial.lesson?.id).toBe('einfahren');
    expect(tutorial.step?.id).toBe('start');
    expect(game.session.clamp).not.toBeNull();

    // genau zwischen zwei Lektionen: die Nachbesprechung kommt noch einmal, nicht die ganze Lektion
    const first = new Bot('voll');
    first.workshop();
    first.play('rundgang');
    expect(first.tutorial.card()!.kind).toBe('geschafft');
    const again = new Game(BAUER_DL180, { toolTable: createDefaultToolTable(BAUER_DL180.turretSlots), workOffsets: createDefaultWorkOffsets() }, parseSave(JSON.stringify(createSave(first.game)))!);
    const next = new Tutorial(again, LESSONS, () => 0);
    expect(next.card()!.kind).toBe('geschafft');
    next.next();
    expect(next.lesson?.id).toBe('erster-span');
  }, 60000);
});

// ------------------------------------------------------------------ Nur den Hinweisen folgen

describe('Wer nur den Hinweisen folgt', () => {
  const context = (bot: Bot): StepContext => ({ game: bot.game, ui: bot.ui, since: () => 0, memo: new Map() });
  /** die markierte Achstaste kurz drücken */
  const press = (bot: Bot, key: string) => {
    const axis = key.at(-1) as 'X' | 'Z';
    bot.jog(axis, key.includes('+') ? 1 : -1, 0.08);
    expect(bot.s.crash, `${key}: ${bot.s.crash?.explanation}`).toBeNull();
  };

  it('vermisst alle Werkzeuge ohne Crash', () => {
    const bot = new Bot('voll');
    bot.machine('JOG');
    for (const id of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) {
      bot.ok(bot.s.applyTsm(id, null, 'M3'));
      bot.ok(bot.s.startToolMeasure());
      for (let i = 0; i < 4000 && !findTool(bot.s.toolTable, id)!.measured; i++) {
        const key = probeMove(context(bot))!.key;
        if (key.startsWith('soft:Achse')) bot.ok(bot.s.selectProbeAxis(key.at(-1) as 'X' | 'Z'));
        else if (key === 'panel:NC-Start') bot.ok(bot.s.startProbing());
        else if (key === 'sel:.mc-tech') bot.s.update(0.1);
        else press(bot, key);
      }
      for (let i = 0; i < 200 && bot.s.probeRun; i++) bot.s.update(0.1);
      expect(findTool(bot.s.toolTable, id)!.measured, id).toBe(true);
      expect(probeMove(context(bot))).toBeNull();
      bot.s.endToolMeasure();
      bot.jog('X', 1, 4);
      bot.jog('Z', 1, 4);
    }
  }, 60000);

  it('fährt vor das Teil und kratzt es an', () => {
    const bot = new Bot('voll');
    bot.clamp();
    bot.ok(bot.s.applyTsm('SCHRUPPER_80', 2000, 'M3'));
    for (let i = 0; i < 2000; i++) {
      const move = faceMove(context(bot));
      if (!move) break;
      press(bot, move.key);
    }
    expect(faceMove(context(bot))).toBeNull();
    for (let i = 0; i < 400 && !bot.s.contact; i++) bot.s.handwheel('Z', -1, 0.1);
    expect(bot.s.contact).not.toBeNull();
    expect(bot.s.crash).toBeNull();
    // und planen: abheben, hoch, zustellen, zur Mitte, weg, immer was gerade leuchtet
    const front = bot.s.clamp!.stock.materialFront()!;
    bot.control({ wheelAxis: 'Z', wheelStep: 0.1 });
    const c: StepContext = { ...context(bot), ui: bot.ui };
    bot.s.override = 0.3;
    for (const id of ['abheben', 'hoch', 'zustellen', 'planen', 'wegfahren']) {
      const step = LESSONS[1]!.steps.find((x) => x.id === id)!;
      step.start?.(c);
      for (let i = 0; i < 3000 && !step.done!(c); i++) {
        const marks = typeof step.marks === 'function' ? step.marks(c) : step.marks!;
        if (marks[0]!.startsWith('panel:')) press(bot, marks[0]!);
        else bot.s.handwheel('Z', (step.arrow?.(c)?.dir ?? -1), 0.1);
      }
      expect(step.done!(c), id).toBe(true);
    }
    expect(bot.s.clamp!.stock.materialFront()!).toBeCloseTo(front - 0.5, 0);
  });
});

describe('Ausschuss', () => {
  it('schickt nach einem verdorbenen Teil zurück zu Seite 1 und erklärt warum', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('zwei-spannungen');
    bot.toControl();
    for (const t of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) bot.probe(t);
    bot.s.endToolMeasure();
    bot.plan();
    bot.play('zwei-spannungen', 'messen1');
    // ein Absatz zu viel: an den Prüfmaßen sieht man ihn nicht, an der Form schon
    const inspection = bot.s.inspection!;
    const bad = inspection.stock;
    bad.sweep({ z: -8, r: 20 }, { z: -8, r: 8 }, { noseRadius: 2, cutting: [], body: [], insert: [], cuttingEdgeLength: 9 });
    const again = createInspection(1, findPart('distanzbolzen')!, 1, bad);
    expect(again.trulyBad).toEqual(['form']);
    bot.s.inspection = again;
    bot.measureAll();
    bot.control({ bench: true });
    for (let i = 0; i < 6 && bot.tutorial.step?.id !== 'halb'; i++) {
      bot.tick(2000);
      if (bot.tutorial.card()!.canContinue) bot.tutorial.next();
    }
    bot.tick();
    expect(bot.tutorial.step?.id).toBe('halb');
    expect(bot.tutorial.card()!.text).toContain('Ausschuss');
    expect(bot.tutorial.card()!.marks).toEqual(['soft:Ausschuss']);
    bot.s.decide('ausschuss');
    bot.control({ bench: false });
    bot.tick();
    expect(bot.tutorial.step?.id).toBe('ausschuss');
    expect(bot.tutorial.card()!.text).toContain('Ø 20');
    bot.tutorial.next();
    bot.tick();
    bot.tick();
    // das Programm stimmt, also geht es gleich mit dem Spannen weiter
    expect(bot.tutorial.step?.id).toBe('spannen1');
    bot.play('zwei-spannungen');
    expect(bot.game.tutorial.finished).toContain('zwei-spannungen');
  }, 60000);

  it('merkt einen überzähligen Zyklus und nennt die Zeile', () => {
    const header = createDefaultHeader();
    const program = buildProgram('A', { ...header, ZB: -48, ZI: -68 }, SPACER_1);
    expect(programDone(program, SPACER_1)).toBe(true);
    program.steps.splice(2, 0, { ...structuredClone(program.steps[1]!), X1: 15, Z1: -10 } as never);
    expect(programDone(program, SPACER_1)).toBe(false);
    expect(extraSteps(program, SPACER_1)).toEqual([2]);
  });

  it('will erst schruppen (plan vor längs), dann schlichten in beliebiger Folge, abstechen zuletzt', () => {
    const program = buildProgram('A', { ...createDefaultHeader(), XA: 30, ZB: -26, ZI: -46 }, CAP_1);
    const [planRough, turnRough, planFine, turnFine, cut] = program.steps;
    expect(programDone(program, CAP_1)).toBe(true);
    // die Schlichtschnitte dürfen auch andersherum kommen
    program.steps = [planRough!, turnRough!, turnFine!, planFine!, cut!];
    expect(orderProblem(program, CAP_1)).toBeNull();
    // beim Schruppen die Planfläche vor dem Mantel
    program.steps = [turnRough!, planRough!, planFine!, turnFine!, cut!];
    expect(orderProblem(program, CAP_1)).toEqual({ earlier: 1, later: 0 });
    // nicht schruppen, schlichten und dann wieder schruppen
    program.steps = [planRough!, planFine!, turnRough!, turnFine!, cut!];
    expect(orderProblem(program, CAP_1)).toEqual({ earlier: 2, later: 1 });
    program.steps = [planRough!, turnRough!, cut!, planFine!, turnFine!];
    expect(programDone(program, CAP_1)).toBe(false);
  });
});

describe('Unterbrechen', () => {
  it('merkt sich beim ersten Durchgang, wo es weitergeht, beim Wiederholen nicht', () => {
    const bot = new Bot('voll');
    bot.workshop();
    bot.play('rundgang', 'lager');
    bot.tutorial.stop();
    expect(bot.game.tutorial.paused).toEqual({ lesson: 'rundgang', step: 'lager' });
    expect(heinzPresent(bot.game, false)).toBe(true);
    const save = parseSave(JSON.stringify(createSave(bot.game)))!;
    expect(save.tutorial!.paused).toEqual({ lesson: 'rundgang', step: 'lager' });
    bot.tutorial.resumePaused();
    expect(bot.tutorial.step?.id).toBe('lager');
    expect(bot.game.tutorial.paused).toBeNull();
    // Wiederholen einer geschafften Lektion
    bot.game.tutorial.finished.push('rundgang');
    bot.tutorial.startLesson('rundgang');
    expect(heinzPresent(bot.game, true)).toBe(false);
    bot.tutorial.stop();
    expect(bot.game.tutorial.paused).toBeNull();
    // alles geschafft: Heinz kommt nicht mehr
    bot.game.tutorial.finished = [...LESSON_IDS];
    expect(heinzPresent(bot.game, false)).toBe(false);
  });

  it('führt am Versandtisch zum Versenden und nach dem letzten Teil zurück in die Werkstatt', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('auftrag');
    while (bot.tutorial.step && bot.tutorial.step.id !== 'versand') bot.tutorial.skipStep();
    bot.workshop('versandtisch');
    bot.tick();
    expect(bot.tutorial.card()!.marks).toEqual(['text:Versenden']);
    bot.toControl();
    bot.tick();
    expect(bot.tutorial.card()!.marks[0]).toContain('Zur Werkstatt');
    expect(bot.tutorial.card()!.marks[0]).toContain(':not(.dt-menu)');
  });
});

// ------------------------------------------------------------------ Ablauf

describe('Ablauf', () => {
  it('holt verlorene Voraussetzungen nach und geht dann dort weiter', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('einfahren');
    bot.toControl();
    bot.play('einfahren', 'start');
    expect(bot.tutorial.step?.id).toBe('start');
    // jemand nimmt das Rohteil heraus
    bot.s.clamp = null;
    bot.tick();
    expect(bot.tutorial.step?.id).toBe('spannen');
    expect(bot.tutorial.card()!.advice).toContain('noch einmal');
    bot.clamp();
    bot.machine('AUTO');
    bot.tick();
    bot.tick(2000);
    bot.tick(2000);
    expect(bot.tutorial.step?.id).toBe('start');
  }, 60000);

  it('zeigt erst den Weg, wenn man am falschen Ort ist', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('programmieren');
    bot.workshop();
    bot.tick();
    expect(bot.tutorial.card()!.text).toContain('Drehmaschine');
    expect(bot.tutorial.card()!.marks).toEqual(['object:drehmaschine']);
    bot.workshop('materiallager');
    bot.tick();
    expect(bot.tutorial.card()!.text).toContain('Esc');
  });

  it('hilft bei „normal“ erst nach 60 Sekunden oder auf Wunsch', () => {
    const bot = new Bot('normal');
    bot.workshop();
    for (let i = 0; i < 4 && bot.tutorial.step?.id !== 'benutzen'; i++) {
      bot.tick();
      if (bot.tutorial.card()!.canContinue) bot.tutorial.next();
      else ACTIONS[bot.tutorial.step!.id]?.(bot);
      bot.tick();
      bot.tick(2000);
    }
    expect(bot.tutorial.step?.id).toBe('benutzen');
    bot.tick();
    expect(bot.tutorial.card()!.marks).toEqual([]);
    expect(bot.tutorial.card()!.canTip).toBe(true);
    bot.tick(TIP_AFTER_MS + 1000);
    bot.tick();
    expect(bot.tutorial.card()!.tip).not.toBeNull();
    expect(bot.tutorial.card()!.marks).toEqual(['object:kaffee']);
  });

  it('führt zum richtigen Programm zurück, wenn ein anderes geöffnet ist', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('einfahren');
    bot.machine('JOG');
    bot.play('einfahren', 'nullpunkt');
    bot.game.activateProgram('t2-anschlagbolzen');
    bot.plan();
    bot.tick();
    bot.tick();
    expect(bot.tutorial.card()!.text).toContain('MEIN_BOLZEN');
    expect(bot.tutorial.card()!.marks).toEqual(['mode:PM']);
  }, 30000);

  it('erklärt einen Crash und wartet, bis er erledigt ist', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('einfahren');
    bot.machine('JOG');
    bot.s.crash = { kind: 'futter', level: 'platte', euros: 5, minutes: 5, timeText: '', title: 'Test', explanation: 'Test', stepIndex: 0, toolId: null, point: { z: 0, r: 0 }, loss: null };
    bot.tick();
    expect(bot.tutorial.card()!.goal).toContain('Crash');
    expect(bot.tutorial.card()!.marks).toEqual(['text:Zeitreise']);
  });

  it('lässt sich beenden, überspringen und wiederholen', () => {
    const bot = new Bot('voll');
    bot.tutorial.skipLesson();
    expect(bot.game.tutorial.skipped).toEqual(['rundgang']);
    expect(bot.tutorial.lesson?.id).toBe('erster-span');
    bot.tutorial.stop();
    expect(bot.tutorial.active).toBe(false);
    expect(bot.tutorial.card()).toBeNull();
    // ohne Tutorial öffnet der Betrieb: Anfragen kommen
    expect(bot.game.orders.orders.length).toBeGreaterThan(0);
    bot.tutorial.startLesson('rundgang');
    expect(bot.tutorial.step?.id).toBe('hallo');
  });

  it('hält im Tutorial die Post ruhig, bis der erste Auftrag dran ist', () => {
    const bot = new Bot('voll');
    expect(bot.game.orders.orders).toHaveLength(0);
    bot.game.startNextDay();
    expect(bot.game.orders.orders).toHaveLength(0);
    bot.tutorial.startLesson('auftrag');
    bot.tick();
    expect(order(bot).status).toBe('anfrage');
    bot.game.orders.reject(order(bot).id);
    bot.tick();
    expect(order(bot).status).toBe('anfrage');
  });
});

// ------------------------------------------------------------------ Versteht man alles?

/** Satzenden zählen; „1. Spannung“ und „8. 10.“ sind keine */
function sentences(text: string): number {
  return (text.match(/(?<!\d)[.!?](?=\s|$|“)/g) ?? []).length;
}

describe('Wer vom Weg abweicht', () => {
  /** einen Tick lang Häkchen zeigen lassen, dann weiter */
  const settle = (bot: Bot) => {
    bot.tick();
    bot.tick(2000);
    bot.tick();
  };

  it('überspringt einen Lesetext, wenn man schon tut, was danach kommt', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('auftrag');
    bot.workshop();
    bot.tick();
    expect(bot.tutorial.step?.id).toBe('start');
    expect(bot.tutorial.card()!.canContinue).toBe(true);
    // ohne „Weiter“ ins Büro an den PC
    bot.pc('post');
    bot.tick();
    expect(bot.tutorial.step?.id).toBe('pc');
    expect(bot.tutorial.card()!.done).toBe(true);
    settle(bot);
    expect(bot.tutorial.step?.id).toBe('mail');
    expect(bot.tutorial.card()!.marks.some((m) => m.includes('Anfrage') || m.includes('Posteingang'))).toBe(true);
  });

  it('hakt Schritte ab, die man schon vorher erledigt hat, ohne „Weiter“', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('programmieren');
    bot.toControl();
    bot.play('programmieren', 'zyklus-anschlagbolzen-1');
    // gleich Schruppen und Schlichten der Planfläche auf einmal
    bot.fill(BOLT, 2);
    settle(bot);
    expect(bot.tutorial.step?.id).toBe('zyklus-anschlagbolzen-2');
    settle(bot);
    expect(bot.tutorial.step?.id).toBe('zyklus-anschlagbolzen-3');
    expect(bot.tutorial.card()!.canContinue).toBe(false);
  });

  it('bleibt beim Zyklus der geöffneten Zeile, statt sie umbauen zu wollen', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('programmieren');
    bot.toControl();
    bot.play('programmieren', 'zyklus-anschlagbolzen-3');
    expect(bot.tutorial.step?.id).toBe('zyklus-anschlagbolzen-3');
    // N1 (Planen schruppen) zum Nachsehen öffnen
    const n1 = bot.game.library.program.steps[0]!;
    const draft = Object.fromEntries(Object.entries(n1).filter(([, v]) => typeof v !== 'object').map(([k, v]) => [k, String(v)]));
    bot.control({ mode: 'mask', mask: { context: 'step', kind: 'abspanen', index: 0, isNew: false, draft, picker: false } });
    bot.tick();
    const card = bot.tutorial.card()!;
    expect(card.advice).toContain('N1');
    expect(card.advice).toContain('Planen schruppen');
    expect(card.marks).toEqual(['soft:Übernehmen']);
  });

  it('führt vom Stahlkontor zurück ins ERP zum Freigeben', () => {
    const bot = new Bot('voll');
    bot.tutorial.startLesson('auftrag');
    bot.workshop();
    bot.play('auftrag', 'freigeben');
    expect(bot.tutorial.step?.id).toBe('freigeben');
    bot.pc('material');
    bot.tick();
    expect(bot.tutorial.card()!.marks).toEqual(['sel:.pc-tab[data-site="erp"]']);
    bot.pc('erp', { orderId: order(bot).id });
    bot.tick();
    expect(bot.tutorial.card()!.marks).toEqual(['text:Auf Bauer']);
  });
});

describe('Verständlichkeit', () => {
  it('erklärt jede eingebaute Mechanik', () => {
    const taught = new Set(LESSONS.flatMap((l) => l.steps.flatMap((s) => s.teaches ?? [])));
    const missing = MECHANICS.filter((m) => !taught.has(m.id)).map((m) => m.label);
    expect(missing).toEqual([]);
  });

  it('lässt jede wichtige Mechanik auch selbst ausführen', () => {
    const practiced = new Set(LESSONS.flatMap((l) => l.steps.filter((s) => s.done).flatMap((s) => s.teaches ?? [])));
    const onlyRead = MECHANICS.filter((m) => m.practice && !practiced.has(m.id)).map((m) => m.label);
    expect(onlyRead).toEqual([]);
  });

  it('hält sich an höchstens drei Sätze je Sprechblase', () => {
    const bot = new Bot('voll');
    const c: StepContext = { game: bot.game, ui: EMPTY_VIEW, since: () => 0, memo: new Map() };
    const long: string[] = [];
    for (const lesson of LESSONS) {
      for (const step of lesson.steps) {
        for (const key of ['voll', 'normal', 'wenig', 'tip'] as const) {
          const value = step[key];
          const text = typeof value === 'function' ? value(c) : value;
          if (text && sentences(text) > MAX_SENTENCES) long.push(`${lesson.id}/${step.id} ${key}: ${sentences(text)}`);
        }
      }
    }
    for (const line of INTRO) if (line.speaker !== 'brief' && sentences(line.text) > MAX_SENTENCES) long.push(line.text);
    expect(long).toEqual([]);
  });

  it('nennt überall eine Aufgabe, und jede Markierung hat eine bekannte Art', () => {
    const kinds = /^(soft|mode|panel|field|offset|row|text|sel|object|area):.+/;
    const bot = new Bot('voll');
    const c: StepContext = { game: bot.game, ui: { place: 'steuerung', window: null, pc: null, control: PLAN }, since: () => 0, memo: new Map() };
    for (const lesson of LESSONS) {
      expect(lesson.learned.length).toBeGreaterThanOrEqual(3);
      expect(new Set(lesson.steps.map((s) => s.id)).size).toBe(lesson.steps.length);
      for (const step of lesson.steps) {
        expect(step.goal.length, step.id).toBeGreaterThan(5);
        expect(step.goal.length, step.id).toBeLessThan(75);
        const marks = typeof step.marks === 'function' ? step.marks(c) : (step.marks ?? []);
        for (const m of marks) expect(m, `${lesson.id}/${step.id}`).toMatch(kinds);
        for (const id of step.requires ?? []) expect(lesson.steps.some((s) => s.id === id && s.done), `${step.id} → ${id}`).toBe(true);
        if (step.done && !step.marks) expect(['speichern'], `${lesson.id}/${step.id} hat keine Markierung`).toContain(step.id);
      }
    }
    expect(MAIN_LESSONS.map((l) => l.id)).toEqual([...LESSON_IDS]);
    expect(NEED_LESSONS.map((l) => l.id)).toEqual([...NEED_LESSON_IDS]);
    expect(MAIN_LESSONS.every((l) => !l.need) && NEED_LESSONS.every((l) => l.need)).toBe(true);
  });
});

// ------------------------------------------------------------------ Lektionen bei Bedarf

/** Spieler nach der festen Reihe: Lektionen bei Bedarf kommen erst, wenn etwas fällig ist */
function afterTutorial(help: HelpLevel = 'normal'): Bot {
  const bot = new Bot(help);
  bot.game.tutorial.lesson = null;
  bot.game.tutorial.step = null;
  bot.game.tutorial.finished = [...LESSON_IDS];
  bot.game.tutorial.certificate = true;
  bot.workshop();
  return bot;
}

/** Eine Anfrage mit dieser Zeichnung in den Posteingang legen */
function request(bot: Bot, partId: string): void {
  const o = bot.game.orders.practiceOrder(bot.game.clock.day)!;
  o.partId = partId;
  o.status = 'anfrage';
}

function wear(bot: Bot, id: string, change: { wear?: number; wearX?: number }): void {
  const t = findTool(bot.s.toolTable, id)!;
  const r = updateTool(bot.s.toolTable, { ...t, ...change });
  if (r.ok) bot.s.setTables(r.table, bot.s.workOffsets);
}

describe('Lektionen bei Bedarf', () => {
  it('bietet nichts an, solange nichts fällig ist oder eine Lektion läuft', () => {
    const bot = afterTutorial();
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
    // mitten in einer Lektion wartet das Angebot
    bot.tutorial.startLesson('rundgang');
    wear(bot, 'SCHLICHTER_35', { wear: 0.85 });
    bot.tick();
    expect(bot.tutorial.card()!.kind).toBe('schritt');
    expect(bot.game.tutorial.offer).toBeNull();
    bot.tutorial.stop();
    bot.tick();
    expect(bot.tutorial.card()!.kind).toBe('angebot');
  });

  it('wartet beim Werkzeugkauf, bis eine Anfrage ein fehlendes Werkzeug braucht', () => {
    const bot = afterTutorial();
    request(bot, 'tt-1047');
    bot.tick();
    const card = bot.tutorial.card()!;
    expect(card).toMatchObject({ kind: 'angebot', lesson: 'Neues Werkzeug kaufen', canDecline: true, canContinue: true, lessonNr: 0 });
    // „Kann ich schon“: dann kommt das nächste Fällige, das Gewinde, und der Werkzeugkauf nicht noch einmal
    bot.tutorial.decline();
    expect(bot.game.tutorial.skipped).toContain('werkzeug-kaufen');
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Gewinde drehen');
  });

  it('spielt den Werkzeugkauf vom Angebot bis zum vermessenen Werkzeug durch und kehrt dann ins Spiel zurück', () => {
    const bot = afterTutorial();
    request(bot, 'tt-1047');
    bot.tick();
    bot.tutorial.next();
    expect(bot.tutorial.lesson?.id).toBe('werkzeug-kaufen');
    bot.pc('post');
    bot.play('werkzeug-kaufen');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
    expect(bot.s.toolTable.slots).toContain('GEWINDE_A60');
    bot.tutorial.next();
    // keine Lektion der festen Reihe hängt sich an
    expect(bot.tutorial.lesson).toBeNull();
    expect(bot.game.tutorial.finished).toContain('werkzeug-kaufen');
    expect(bot.game.tutorial.paused).toBeNull();
  }, 30000);

  it('bietet den Plattenwechsel bei der Verschleißwarnung an und spielt ihn durch', () => {
    const bot = afterTutorial();
    wear(bot, 'SCHLICHTER_35', { wear: 0.85 });
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Platte wechseln');
    bot.tutorial.next();
    bot.toControl();
    bot.play('platte');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
    const tool = findTool(bot.s.toolTable, 'SCHLICHTER_35')!;
    expect(tool.cornerNo).toBe(1);
    expect(tool.measured).toBe(true);
  }, 30000);

  it('bietet die Verschleißkorrektur erst an, wenn ein Ø messbar gewandert ist', () => {
    const bot = afterTutorial();
    bot.s.inspection = { rows: [{ dimension: { kind: 'diameter' }, reading: 20.01 }] } as never;
    wear(bot, 'SCHLICHTER_35', { wear: 0.2 });
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
    wear(bot, 'SCHLICHTER_35', { wear: 0.5 });
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Verschleiß korrigieren');
    bot.tutorial.next();
    bot.play('verschleiss');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
    expect(findTool(bot.s.toolTable, 'SCHLICHTER_35')!.wearX).toBeCloseTo(-0.03, 2);
  }, 30000);

  it('zeigt die Bandsäge, sobald man sie öffnet', () => {
    const bot = afterTutorial();
    bot.workshop('saege');
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Bandsäge');
    bot.tutorial.next();
    bot.play('saege');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
  });

  it('erklärt dickes Material, auch wenn die Säge schon gezeigt wurde, und spielt es durch', () => {
    const bot = afterTutorial();
    bot.game.tutorial.finished.push('saege');
    bot.game.materials.add('S235JR', 50, 1000, 1);
    request(bot, 'hb-0090');
    const o = bot.game.orders.orders.find((x) => x.partId === 'hb-0090')!;
    expect(findPart('hb-0090')!.features).toContain('dick');
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
    expect(bot.game.orders.accept(o.id)).toBe(true);
    // erst lang reserviert: Heinz schickt die Stange zurück
    const bar = bot.game.materials.items.find((i) => i.diameter === 50)!;
    bot.ok(bot.game.assignMaterial(o.id, bar.id, 1));
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Dickes Material');
    bot.tutorial.next();
    bot.play('dick', 'zurueck');
    expect(bot.tutorial.step?.id).toBe('zurueck');
    bot.game.returnMaterial(o);
    bot.play('dick');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
    expect(bot.game.supplyFor(o)!.pieces.every((p) => p.length <= 300)).toBe(true);
    bot.tutorial.next();
    // die einfache Säge-Lektion kommt danach nicht mehr
    bot.game.tutorial.finished = bot.game.tutorial.finished.filter((id) => id !== 'saege');
    bot.workshop('saege');
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
  });

  it('bestellt im dicken Auftrag erst das fehlende Material per Express und zeigt an der Säge die richtige Stange', () => {
    const bot = afterTutorial('voll');
    // „Material bestellen“ kennt der Spieler schon; die Lektion zum dicken Material führt trotzdem zum Händler
    bot.game.tutorial.finished.push('saege', 'material', 'lieferzustand');
    // nur zu dünnes Material im Lager
    bot.game.materials.items = bot.game.materials.items.filter((i) => i.materialId !== 'S235JR' || i.diameter < 45);
    request(bot, 'hb-0090');
    const o = bot.game.orders.orders.find((x) => x.partId === 'hb-0090')!;
    expect(bot.game.orders.accept(o.id)).toBe(true);
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Dickes Material');
    bot.tutorial.next();
    bot.play('dick', 'material-kaufen');
    expect(bot.tutorial.step?.id).toBe('material-kaufen');
    bot.pc('erp');
    bot.tick();
    expect(bot.tutorial.card()!.text).toContain('Expresslieferung');
    expect(bot.tutorial.card()!.marks).toEqual(['sel:.pc-tab[data-site="material"]']);
    bot.play('dick', 'saegen');
    const marks = bot.tutorial.card()!.marks;
    bot.workshop('saege');
    bot.tick();
    // die Markierung zielt auf genau diese Stange, nicht auf irgendein „Sägen“
    expect(bot.tutorial.card()!.marks.join()).toContain('data-stock="S235JR|50"');
    expect(marks.length).toBeGreaterThan(0);
    bot.play('dick');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
  });

  it('bietet „Rohteil im Programmkopf“ an, wenn XA nicht zum Material passt, und ist fertig, wenn es stimmt', () => {
    const bot = afterTutorial('voll');
    bot.game.materials.add('S235JR', 30, 1000, 1);
    request(bot, 'hb-0008');
    const o = bot.game.orders.orders.find((x) => x.partId === 'hb-0008')!;
    expect(bot.game.orders.accept(o.id)).toBe(true);
    const bar = bot.game.materials.items.find((i) => i.materialId === 'S235JR' && i.diameter === 30)!;
    bot.ok(bot.game.assignMaterial(o.id, bar.id, 1));
    bot.ok(bot.game.startOrder(o.id));
    bot.toControl();
    bot.newProgram('KAPPE', 'hb-0008');
    bot.edit((p) => {
      p.header = { ...p.header, XA: 25 };
    });
    bot.plan();
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Rohteil im Programmkopf');
    expect(bot.game.blankHints(bot.game.library.program, 'hb-0008')[0]!.field).toBe('XA');
    bot.tutorial.next();
    bot.play('rohteil');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
    expect(bot.game.library.program.header.XA).toBe(30);
  });

  it('zeigt, wie geschenkte Werkzeuge in den Revolver kommen, und schweigt, wenn schon alles geladen ist', () => {
    const bot = afterTutorial('voll');
    bot.tutorial.startLesson('bohren');
    bot.toControl();
    bot.tick();
    bot.tutorial.next();
    bot.tick();
    expect(bot.tutorial.step?.id).toBe('werkzeuge-laden');
    const card = bot.tutorial.card()!;
    expect(card.text).toContain('BOHRER_10');
    expect(card.text).toContain('Werkzeugwagen');
    expect(card.marks).toEqual(['mode:OFS']);
    bot.control({ mode: 'offset', offset: { tab: 'liste', row: 'M:BOHRER_10', form: null } });
    bot.tick();
    expect(bot.tutorial.card()!.marks).toEqual(['soft:Laden', 'soft:Hier laden']);
    // Lektion mit den Grundwerkzeugen: Der Schritt wird ohne Worte übergangen
    const other = new Bot('voll');
    other.tutorial.startLesson('programmieren');
    other.toControl();
    other.play('programmieren', 'pm');
    expect(other.seen).not.toContain('programmieren/werkzeuge-laden');
  });

  it('erklärt einen Crash, wenn einer passiert', () => {
    const bot = afterTutorial();
    bot.machine('JOG');
    bot.s.crash = { kind: 'futter', level: 'platte', euros: 5, minutes: 5, timeText: '', title: 'Test', explanation: 'Test', stepIndex: 0, toolId: null, point: { z: 0, r: 0 }, loss: null };
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Nach einem Crash');
    bot.tutorial.next();
    bot.tick();
    expect(bot.tutorial.card()!.marks).toEqual(['text:Zeitreise']);
    bot.play('crash');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
  });

  it('kommt bei „Kein Tutorial“ nicht ungefragt', () => {
    const bot = afterTutorial('aus');
    bot.game.tutorial.help = 'aus';
    wear(bot, 'SCHLICHTER_35', { wear: 0.9 });
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
  });

  it('merkt sich das Angebot im Spielstand, und Abbrechen bietet die Lektion nicht noch einmal an', () => {
    const bot = afterTutorial();
    wear(bot, 'SCHLICHTER_35', { wear: 0.9 });
    bot.tick();
    const save = parseSave(JSON.stringify(createSave(bot.game)))!;
    expect(save.tutorial!.offer).toBe('platte');
    bot.tutorial.next();
    bot.tutorial.stop();
    expect(bot.game.tutorial.skipped).toContain('platte');
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
    // im Pausenmenü lässt sie sich trotzdem starten
    bot.tutorial.startLesson('platte');
    expect(bot.tutorial.lesson?.id).toBe('platte');
  });

  it('lässt jede Lektion bei Bedarf einzeln durchspielen', () => {
    for (const id of ['material', 'lieferzustand', 'gewinde', 'gewindebohren', 'innenkontur', 'einstich', 'pflege'] as const) {
      const bot = afterTutorial('voll');
      bot.tutorial.startLesson(id);
      if (id === 'einstich' || id === 'gewinde' || id === 'gewindebohren' || id === 'innenkontur') bot.toControl();
      // eingerichtet wird hier nicht noch einmal: die drei Grundwerkzeuge sind vermessen
      if (id === 'gewinde') {
        for (const t of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) bot.probe(t);
        bot.s.endToolMeasure();
        bot.plan();
      }
      bot.play(id);
      expect(bot.tutorial.card()!.kind, id).toBe('geschafft');
    }
  }, 60000);

  it('lässt Freistich und Gewinde nicht vor der Kontur stehen und nicht ohne Simulation an die Maschine', () => {
    const bot = afterTutorial('voll');
    bot.tutorial.startLesson('gewinde');
    bot.toControl();
    for (const t of ['SCHRUPPER_80', 'SCHLICHTER_35', 'ABSTECHER_3']) bot.probe(t);
    bot.s.endToolMeasure();
    bot.plan();
    bot.play('gewinde', 'zyklus-gewindebolzen-7');
    // beide Zyklen ganz oben eingefügt, vor der Außenkontur
    const full = buildProgram('GEWINDEBOLZEN', bot.game.library.program.header, THREAD_BOLT);
    const late = full.steps.filter((s) => s.kind === 'freistich' || s.kind === 'gewinde');
    bot.game.editProgram((p) => p.steps.unshift(...structuredClone(late)));
    for (let i = 0; i < 5; i++) bot.tick();
    expect(bot.tutorial.step?.id).toBe('zyklus-gewindebolzen-7');
    expect(orderProblem(bot.game.library.program, THREAD_BOLT)).not.toBeNull();
    // an die richtige Stelle: dann geht es weiter, aber erst nach der Simulation an die Maschine
    bot.game.editProgram((p) => {
      p.steps = p.steps.filter((s) => s.kind !== 'freistich' && s.kind !== 'gewinde');
      p.steps.splice(p.steps.length - 1, 0, ...structuredClone(late));
    });
    for (let i = 0; i < 20 && bot.tutorial.step?.id !== 'simulation'; i++) {
      bot.tick();
      if (bot.tutorial.card()?.kind !== 'schritt' || bot.tutorial.step?.done === undefined) bot.tutorial.next();
    }
    expect(bot.tutorial.step?.id).toBe('simulation');
    for (let i = 0; i < 5; i++) bot.tick();
    expect(bot.tutorial.step?.id).toBe('simulation');
  }, 60000);

  it('bietet „Schon halb fertig“ beim ersten Wiederholteil an und führt bis zum ersten Teil', () => {
    const bot = afterTutorial('voll');
    // ein früherer Auftrag über den Anschlagbolzen ist geliefert, das Programm liegt noch da
    request(bot, 'anschlagbolzen');
    const old = bot.game.orders.orders.at(-1)!;
    old.status = 'geliefert';
    bot.game.library.managerPrograms.push({ id: 'alt-bolzen', program: buildProgram('BOLZEN_ALT', bot.game.library.program.header, BOLT), materialId: '11SMnPb30', partId: 'anschlagbolzen', tutorial: false, folder: 'Kunden' });
    bot.tick();
    expect(bot.tutorial.card()).toBeNull();
    request(bot, 'anschlagbolzen');
    const order = bot.game.orders.orders.at(-1)!;
    bot.tick();
    expect(bot.tutorial.card()!.lesson).toBe('Schon halb fertig');
    bot.tutorial.next();
    bot.play('wiederholteil', 'buchen');
    expect(bot.game.orders.accept(order.id)).toBe(true);
    bot.ok(bot.game.startOrder(order.id));
    bot.game.materials.add('11SMnPb30', 25, 500);
    bot.ok(bot.game.bookMaterial(bot.game.materials.items.find((i) => i.length === 500)!.id, 1));
    bot.play('wiederholteil', 'zuordnen');
    expect(bot.tutorial.step?.id).toBe('zuordnen');
    const file = bot.game.library.managerPrograms.find((f) => f.id === 'alt-bolzen')!;
    file.orderId = order.id;
    bot.play('wiederholteil', 'oeffnen');
    expect(bot.tutorial.step?.id).toBe('oeffnen');
    bot.game.activateProgram('alt-bolzen');
    bot.play('wiederholteil', 'einfahren');
    expect(bot.tutorial.step?.id).toBe('einfahren');
    order.parts.push({ ok: true, bad: [] });
    bot.play('wiederholteil');
    expect(bot.tutorial.card()!.kind).toBe('geschafft');
  });

  it('hält auch die Angebote kurz', () => {
    for (const lesson of NEED_LESSONS) expect(sentences(lesson.need!.offer), lesson.id).toBeLessThanOrEqual(MAX_SENTENCES);
  });
});
