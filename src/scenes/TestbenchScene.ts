import * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { contourFor, describeStep, drillTipZ, isContourCycle, type BohrenStep, type KonturStep, type Program, type ProgramHeader, type ProgramStep } from '../cnc/program';
import { resolveContour } from '../cnc/contour';
import { activeTreatment, cornerContour, edgeCorners } from '../cnc/edges';
import { cuttingSpeed, spindleSpeed } from '../cnc/formulas';
import { cuttingDiameter, effectiveRpm, feedRateAt, rapidMoveTime, simulateProgram, type SimulationResult } from '../cnc/simulator';
import { sweepMove, StockProfile } from '../cnc/stock';
import type { Move, PathPoint } from '../cnc/toolpath';
import { buildToolShape, drillTipLength, type ToolShape } from '../cnc/toolShape';
import { formatDecimal } from '../core/decimal';
import type { Game } from '../core/game';
import { BAUER_DL180, JAWS, type MachineData } from '../data/machines';
import { isDrillKind, TOOL_CATALOG, type ToolCatalog } from '../data/tools';
import { saveGame } from '../ui/gameStorage';
import { settings } from '../ui/settingsStore';
import { openPause, paused, registerControl, tickPlay, tutorialActive, tutorialCard } from '../ui/playSession';
import { LAYOUT } from '../ui/testbenchStyles';
import { MachineRenderer } from './machineRenderer';
import { TestbenchUI, type PreviewRequest, type SimCommand, type SimStatus, type ViewLabel } from '../ui/TestbenchUI';
import { clipLine, clipPolygon, ViewTransform, type Rect } from '../ui/viewTransform';

/**
 * Steuerung DIALOG-T an der Maschine: Programm eingeben, Vorschau sehen, simulieren und messen.
 * Die Szene zeichnet nur; Prüfung und Simulation macht der CNC-Kern.
 */

/** Spannbacken: Vorderkante liegt bei ZB, die Länge ist ein Spielwert */
const CHUCK = {
  jawLength: JAWS.length,
  /** radiale Höhe der Backen in mm */
  jawHeight: JAWS.height,
  /** Spalt zwischen Rohteil und Spindelrohr (Radius), in mm */
  boreClearance: 2,
} as const;

const C = {
  bg: toColorNumber(PALETTE.screenBg),
  grid: toColorNumber(PALETTE.screenLine),
  axis: toColorNumber(PALETTE.screenDim),
  blank: toColorNumber(PALETTE.machineGrey),
  stock: toColorNumber(PALETTE.steel),
  stockEdge: toColorNumber(PALETTE.steelLight),
  rapid: toColorNumber(PALETTE.concreteLight),
  feed: toColorNumber(PALETTE.coolant),
  focus: toColorNumber(PALETTE.warnYellow),
  alarm: toColorNumber(PALETTE.alarm),
  insert: toColorNumber(PALETTE.brass),
  holder: toColorNumber(PALETTE.machineGrey),
  marker: toColorNumber(PALETTE.screenText),
};

/** Tempostufen der Simulation als Faktor gegenüber Echtzeit */
const TEMPOS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50] as const;
/** Start mit ×2 */
const DEFAULT_TEMPO = 4;

interface PreviewState {
  request: PreviewRequest;
  result: SimulationResult;
}

interface SimRun {
  program: Program;
  materialId: string;
  partId: string;
  /** Halbteil statt Rohteil */
  initialStock?: StockProfile;
  result: SimulationResult;
  stock: StockProfile;
  shapes: Map<string, ToolShape>;
  /** Bewegungen, vor denen das Werkzeug gewechselt wird */
  changeBefore: Set<number>;
  changesDone: Set<number>;
  /** Restdauer des laufenden Werkzeugwechsels in s, null = kein Wechsel */
  toolChangeLeft: number | null;
  moveIndex: number;
  /** zurückgelegter Weg auf der aktuellen Bewegung in mm */
  progress: number;
  pos: PathPoint;
  playing: boolean;
  tempoIndex: number;
  /** vergangene Maschinenzeit in min */
  time: number;
  done: boolean;
  crashed: boolean;
  resultsShown: boolean;
  lastStatus: number;
}

function lerp(a: PathPoint, b: PathPoint, t: number): PathPoint {
  return { z: a.z + (b.z - a.z) * t, r: a.r + (b.r - a.r) * t };
}

function dist(a: PathPoint, b: PathPoint): number {
  return Math.hypot(b.z - a.z, b.r - a.r);
}

export class TestbenchScene extends Phaser.Scene {
  private ui: TestbenchUI | null = null;
  private gfx!: Phaser.GameObjects.Graphics;
  private view!: ViewTransform;
  private preview: PreviewState | null = null;
  /** Werkzeugtabelle der Oberfläche (alle Werkzeuge) und die im Revolver */
  private tools: ToolCatalog = TOOL_CATALOG;
  private loadedTools: ReadonlySet<string> | undefined;
  private sim: SimRun | null = null;
  private overlayKey = '';
  private lastFrame = performance.now();
  /** Blick in die Maschine (JOG/AUTO) */
  private machine: MachineRenderer | null = null;
  private atMachine = false;
  /** Ansicht der Simulation, bleibt beim Neustart erhalten */
  private singleBlock = false;
  private showPath = true;
  private showTool = true;
  private viewRect: Rect = { ...LAYOUT.view, x: LAYOUT.view.x + 1, y: LAYOUT.view.y + 1, width: LAYOUT.view.width - 2, height: LAYOUT.view.height - 2 };

  constructor() {
    super('Testbench');
  }

  /** Maschine, an der die Steuerung hängt */
  private get machineData(): MachineData {
    return (this.registry.get('game') as Game | undefined)?.session.machine ?? BAUER_DL180;
  }

  create(): void {
    // Die Szene kann mit einem anderen Spielstand neu beginnen
    this.preview = null;
    this.sim = null;
    this.atMachine = false;
    this.overlayKey = '';
    this.ui = null;
    this.lastFrame = performance.now();
    this.cameras.main.setBackgroundColor(PALETTE.screenBg);
    this.gfx = this.add.graphics();
    this.machine = new MachineRenderer(this, this.gfx);

    const parent = this.game.canvas.parentElement;
    if (!parent) throw new Error('Canvas hat kein Elternelement.');
    const state = this.registry.get('game') as Game;
    // Die Steuerung gehört zu dieser Maschine; wechselt man die Maschine, beginnt die Szene neu
    this.registry.set('testbenchSession', state.session);

    this.ui = new TestbenchUI(
      parent,
      {
        preview: (request) => this.showPreview(request),
        startSimulation: (program, materialId, partId, initialStock) => this.startSimulation(program, materialId, partId, DEFAULT_TEMPO, initialStock),
        simCommand: (command) => this.simCommand(command),
        leaveSimulation: () => {
          this.sim = null;
        },
        machineView: (active) => {
          this.atMachine = active;
          if (active) this.machine?.reset();
        },
        machineRenderer: () => this.machine,
        setCursor: (cursor) => this.input.setDefaultCursor(cursor),
        toWorkshop: () => {
          state.leaveMachine();
          this.scene.switch('Workshop');
        },
        openMenu: () => openPause(),
        teaching: () => tutorialActive(),
      },
      state.library,
      state,
    );
    const onSleep = () => this.ui?.setActive(false);
    const onWake = () => {
      this.lastFrame = performance.now();
      this.ui?.setActive(true);
      saveGame(state);
    };
    this.events.on(Phaser.Scenes.Events.SLEEP, onSleep);
    this.events.on(Phaser.Scenes.Events.WAKE, onWake);
    registerControl({
      view: () => this.ui?.view ?? null,
      active: () => this.ui !== null && this.scene.isActive(),
      area: (name) => this.machine?.areaRect(state.session, name) ?? null,
    });
    // Die erste Vorschau lief schon im Konstruktor, als ui noch fehlte: Beschriftung nachholen
    if (this.preview) this.drawPreview();

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.ui?.atMachine) this.ui.machineUi.pointerMove(pointer.x, pointer.y);
      else this.updateMeasure(pointer.x, pointer.y);
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.ui?.atMachine) this.ui.machineUi.pointerDown(pointer.x, pointer.y);
    });
    // auch außerhalb des Bilds loslassen: das Teil kommt dann auf den Messplatz
    for (const type of ['pointerup', 'pointerupoutside']) {
      this.input.on(type, () => {
        if (this.ui?.atMachine) this.ui.machineUi.pointerUp();
      });
    }
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.events.off(Phaser.Scenes.Events.SLEEP, onSleep);
      this.events.off(Phaser.Scenes.Events.WAKE, onWake);
      registerControl(null);
      this.ui?.destroy();
      this.ui = null;
      this.machine = null;
      this.registry.remove('testbenchSession');
    });
    this.syncOverlay();
  }

  update(): void {
    this.syncOverlay();
    // echte vergangene Zeit selbst messen (Phaser glättet sein delta); große Sprünge,
    // etwa nach einem Tabwechsel, auf 0,25 s begrenzen
    const now = performance.now();
    const realSeconds = Math.min(0.25, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    tickPlay(realSeconds);
    if (paused()) return;
    this.ui?.updateClock();
    if (this.atMachine && this.ui && this.machine) {
      this.ui.session.update(realSeconds);
      const card = tutorialCard();
      this.machine.guide = card?.kind === 'schritt' ? card.arrow : null;
      const labels = this.machine.draw(this.ui.session, realSeconds);
      this.ui.setViewLabels(labels);
      if (this.ui.atMachine) this.ui.machineUi.update();
      return;
    }
    if (this.sim) {
      if (this.sim.playing && !this.sim.done) this.advanceSim(realSeconds);
      this.drawSim();
      if (this.sim.done && !this.sim.resultsShown) {
        this.sim.resultsShown = true;
        this.sim.playing = false;
        this.pushSimStatus();
        this.ui?.showSimResults(this.sim.result);
      }
      if (performance.now() - this.sim.lastStatus > 100 || this.sim.done) this.pushSimStatus();
    }
  }

  /** HTML-Oberfläche an Lage und Zoom des Canvas anpassen (nur bei Änderung). */
  private syncOverlay(): void {
    const canvas = this.game.canvas;
    const zoom = this.scale.zoom;
    const key = `${canvas.offsetLeft},${canvas.offsetTop},${zoom}`;
    if (key === this.overlayKey || !this.ui) return;
    this.overlayKey = key;
    this.ui.sync(canvas.offsetLeft, canvas.offsetTop, zoom);
  }

  // ------------------------------------------------------------ Vorschau (Hilfebild)

  private showPreview(request: PreviewRequest): SimulationResult {
    this.tools = request.tools;
    this.loadedTools = request.loadedTools;
    const options = { materialId: request.materialId, tools: this.tools, loadedTools: this.loadedTools, ...(request.initialStock ? { initialStock: request.initialStock } : {}) };
    const result = simulateProgram(request.program, options);
    // Gezeichnet wird das Werkstück so, wie es nach dem gewählten Schritt aussieht
    const focus = request.focusStep;
    const shown =
      typeof focus === 'number' && focus < request.program.steps.length - 1
        ? simulateProgram(
            { ...request.program, steps: request.program.steps.slice(0, focus + 1) },
            options,
          )
        : result;
    this.preview = { request, result: shown.valid ? shown : result };
    if (!this.sim && !this.atMachine) this.drawPreview();
    return result;
  }

  private makeView(h: ProgramHeader, program: Program): ViewTransform {
    const ok = [h.ZI, h.ZA, h.XA].every(Number.isFinite) && h.ZA > h.ZI && h.XA > 0;
    if (!ok) return new ViewTransform(this.viewRect, -50, 10, 20);
    const z0s = program.steps.flatMap((s) => ('Z0' in s ? [s.Z0] : [])).filter(Number.isFinite);
    const zMax = Math.max(h.ZA, ...z0s) + 6;
    // links noch ein Stück Spindelrohr hinter den Backen zeigen
    const zMin = (Number.isFinite(h.ZB) ? h.ZB : h.ZI) - CHUCK.jawLength - 6;
    return new ViewTransform(this.viewRect, zMin, zMax, h.XA / 2 + 5);
  }

  private drawPreview(): void {
    if (!this.preview) return;
    const { request, result } = this.preview;
    const program = request.program;
    const h = program.header;
    this.viewRect = {
      ...LAYOUT.preview,
      x: LAYOUT.preview.x + 1,
      y: LAYOUT.preview.y + 1,
      width: LAYOUT.preview.width - 2,
      height: LAYOUT.preview.height - 2,
    };
    this.view = this.makeView(h, program);
    const labels: ViewLabel[] = [];

    this.drawBase(h, result.stock, labels);

    if (request.tutorial) {
      const focus = request.focusStep;
      const moves = result.toolpath?.moves ?? [];
      for (const move of moves) {
        if (typeof focus === 'number' ? move.stepIndex === focus : false) this.drawMove(move, 1);
      }
      if (typeof focus === 'number') {
        const step = program.steps[focus];
        if (step?.kind === 'abspanen') {
          this.drawStepRegion(step.X0, step.Z0, step.X1, step.Z1);
          this.drawFieldMarker(request.focusField, step as unknown as Record<string, unknown>, h, labels);
        }
      } else if (focus === 'kopf') {
        this.drawFieldMarker(request.focusField, null, h, labels);
      }
    }

    const focusStep = request.focusStep;
    const edgeStep = typeof focusStep === 'number' ? program.steps[focusStep] : undefined;
    // Kontur und ihre Zyklen: die Kontur am Werkstück, beim Zyklus dazu seine Schnittbahnen
    if (typeof focusStep === 'number' && edgeStep) {
      const ref = edgeStep.kind === 'kontur' ? edgeStep : isContourCycle(edgeStep) ? contourFor(program.steps, focusStep) : null;
      if (isContourCycle(edgeStep) && !request.tutorial) {
        for (const move of result.toolpath?.moves ?? []) if (move.stepIndex === focusStep) this.drawMove(move, 0.8);
      }
      if (ref) this.drawContour(ref, labels);
    }
    if (edgeStep) this.drawEdgeMarkers(edgeStep, request.focusField, labels);
    if (edgeStep?.kind === 'bohren' && !result.crash) this.drawDrillTarget(edgeStep, labels);

    if (result.crash) this.drawCrash(result.crash.point, result.toolpath?.moves[result.crash.moveIndex]?.noseRadius ?? 0.8);
    this.ui?.setViewLabels(labels);
  }

  /** Hintergrund, Raster, Achse, Rohteilumriss, Werkstück und ZB */
  private drawBase(h: ProgramHeader, stock: StockProfile, labels: ViewLabel[]): void {
    const g = this.gfx;
    const v = this.view;
    const rect = this.viewRect;
    g.clear();
    g.fillStyle(C.bg, 1).fillRect(rect.x, rect.y, rect.width, rect.height);

    // Raster alle 10 mm
    g.lineStyle(1, C.grid, 0.35);
    const zFirst = Math.ceil(v.z(rect.x) / 10) * 10;
    for (let z = zFirst; v.x(z) < rect.x + rect.width; z += 10) {
      const x = Math.round(v.x(z)) + 0.5;
      g.lineBetween(x, rect.y, x, rect.y + rect.height);
    }

    this.drawChuck(h);

    // Werkstück
    this.drawStock(stock);

    // Rohteilumriss
    if (Number.isFinite(h.XA) && h.XA > 0 && h.ZA > h.ZI) {
      g.lineStyle(1, C.blank, 1);
      const x1 = Math.round(v.x(h.ZI)) + 0.5;
      const x2 = Math.round(v.x(h.ZA)) + 0.5;
      const yTop = Math.round(v.y(h.XA / 2)) + 0.5;
      const yBot = Math.round(v.y(-h.XA / 2)) + 0.5;
      this.dashed(x1, yTop, x2, yTop, C.blank);
      this.dashed(x1, yBot, x2, yBot, C.blank);
      this.dashed(x2, yTop, x2, yBot, C.blank);
    }

    // Drehachse (strichpunktiert)
    const ay = v.axisY + 0.5;
    for (let x = rect.x; x < rect.x + rect.width; x += 12) {
      g.lineStyle(1, C.axis, 0.9);
      g.lineBetween(x, ay, Math.min(x + 7, rect.x + rect.width), ay);
      g.lineBetween(x + 9, ay, Math.min(x + 10, rect.x + rect.width), ay);
    }

    // Z0 und ZB
    const xz0 = Math.round(v.x(0)) + 0.5;
    if (xz0 > rect.x && xz0 < rect.x + rect.width) {
      g.lineStyle(1, C.axis, 0.8).lineBetween(xz0, rect.y, xz0, rect.y + 6);
      labels.push({ x: xz0, y: rect.y + 10, text: 'Z0', color: PALETTE.screenDim, align: 'center' });
    }
    if (Number.isFinite(h.ZB)) {
      const xb = Math.round(v.x(h.ZB)) + 0.5;
      // ZB ist die Vorderkante der Backen: nur beschriften, keine eigene Linie
      if (xb > rect.x && xb < rect.x + rect.width) {
        labels.push({ x: xb + 2, y: rect.y + rect.height - 6, text: 'ZB', color: PALETTE.screenDim, align: 'left' });
      }
    }
  }

  /**
   * Spannmittel: nur zwei glatte Backen ohne Absatz oder Anlage. Ihre Vorderkante
   * liegt bei der Bearbeitungsgrenze ZB, ZB gibt also die Ausspannlänge an. Hinter den
   * Backen ist das Spindelrohr hohl, ein langes Rohteil darf hineinragen.
   */
  private drawChuck(h: ProgramHeader): void {
    if (!Number.isFinite(h.XA) || !Number.isFinite(h.ZB) || h.XA <= 0) return;
    const radius = h.XA / 2;
    const front = h.ZB;
    const rear = front - CHUCK.jawLength;
    const toPoints = (corners: { z: number; r: number }[]) =>
      clipPolygon(corners.map((c) => ({ x: this.view.x(c.z), y: this.view.y(c.r) })), this.viewRect).map(
        (point) => new Phaser.Math.Vector2(point.x, point.y),
      );
    const jaw = (sign: 1 | -1) => {
      const r0 = sign * radius;
      const r1 = sign * (radius + CHUCK.jawHeight);
      const points = toPoints([
        { z: rear, r: r0 },
        { z: front, r: r0 },
        { z: front, r: r1 },
        { z: rear, r: r1 },
      ]);
      if (points.length < 3) return;
      this.gfx.fillStyle(C.insert, 1).fillPoints(points, true);
      this.gfx.lineStyle(1, C.axis, 0.9).strokePoints(points, true);
      // Riffelung der Spannfläche
      for (let z = front - 2; z > rear; z -= 2) {
        this.line(this.view.x(z), this.view.y(r0), this.view.x(z), this.view.y(r0 + sign * 0.8), C.holder);
      }
    };
    jaw(1);
    jaw(-1);
    // Spindelrohr hinter den Backen (gestrichelt), das Rohteil kann hineinragen
    const bore = radius + CHUCK.boreClearance;
    const xRear = this.view.x(rear);
    this.dashed(this.viewRect.x, this.view.y(bore), xRear, this.view.y(bore), C.blank);
    this.dashed(this.viewRect.x, this.view.y(-bore), xRear, this.view.y(-bore), C.blank);
  }

  /**
   * Hilfebild der Fasen-/Radiusstellen: nummerierte Marken an den Konturecken des
   * Zyklus, die Kante mit Eingabefokus gelb, eingegebene Fasen als Zielkontur.
   */
  private drawEdgeMarkers(step: ProgramStep, focusField: string | null, labels: ViewLabel[]): void {
    if (step.kind !== 'abspanen' && step.kind !== 'stechen') return;
    const tool = this.tools.get(step.tool);
    const count = step.kind === 'abspanen' ? 3 : step.operation === 'einstechen' ? 4 : 2;
    const corners = edgeCorners(step, tool?.cuttingWidth ?? 0).filter((corner) => corner.index < count);
    const v = this.view;
    const rect = this.viewRect;
    const focused = focusField ? /^edge(\d)/.exec(focusField)?.[1] : undefined;
    for (const corner of corners) {
      const isFocus = focused !== undefined && Number(focused) === corner.index;
      const color = isFocus ? C.focus : C.marker;
      const treatment = activeTreatment(step.edges, corner.index);
      const x = v.x(corner.z);
      const y = v.y(corner.r);
      if (x < rect.x || x > rect.x + rect.width || y < rect.y || y > rect.y + rect.height) continue;
      if (treatment) {
        const { start, end, center } = cornerContour(corner, treatment.value);
        const points = treatment.mode === 'radius'
          ? Array.from({ length: 9 }, (_, i) => {
              const a0 = Math.atan2(start.r - center.r, start.z - center.z);
              let a1 = Math.atan2(end.r - center.r, end.z - center.z);
              if (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
              if (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
              const a = a0 + ((a1 - a0) * i) / 8;
              return { z: center.z + treatment.value * Math.cos(a), r: center.r + treatment.value * Math.sin(a) };
            })
          : [start, end];
        for (let i = 0; i < points.length - 1; i++) {
          this.line(v.x(points[i]!.z), v.y(points[i]!.r), v.x(points[i + 1]!.z), v.y(points[i + 1]!.r), color);
        }
      }
      // Marke: kleines Quadrat auf der Ecke, Nummer schräg außerhalb des Materials
      this.gfx.lineStyle(1, color, 1).strokeRect(Math.round(x) - 1.5, Math.round(y) - 1.5, 4, 4);
      // Außenkante: Nummer über dem Material, Innenecke: Nummer im freien Grund
      const outward = corner.kind === 'outer' ? corner.side : -corner.side;
      labels.push({
        x: x + outward * 4,
        // innen liegt das Material oben: Nummer unter der Ecke in die freie Bohrung
        y: corner.mirrored ? y + 3 : y - 7,
        text: String(corner.index + 1),
        color: isFocus ? PALETTE.warnYellow : PALETTE.screenText,
        align: outward > 0 ? 'left' : 'right',
      });
    }
  }

  /** Zeichnet den subpixelgenauen Profilumriss oben und gespiegelt unten. */
  private drawStock(stock: StockProfile): void {
    const g = this.gfx;
    const v = this.view;
    const rect = this.viewRect;
    const firstZ = Math.max(stock.zStart, v.z(rect.x - 1));
    const lastZ = Math.min(stock.zEnd, v.z(rect.x + rect.width + 1));
    if (lastZ <= firstZ) return;
    const first = Math.min(stock.count - 1, Math.max(0, Math.floor((firstZ - stock.zStart) / stock.dz)));
    const last = Math.min(stock.count - 1, Math.max(0, Math.floor((lastZ - stock.zStart) / stock.dz)));
    if (last < first) return;

    const stride = Math.max(1, Math.floor(0.5 / (stock.dz * v.scale)));
    const indices: number[] = [];
    for (let i = first; i <= last; i += stride) indices.push(i);
    if (indices.at(-1) !== last) indices.push(last);

    const maxBands = Math.max(...indices.map((i) => stock.intervalsAt(i).length / 2));
    for (let band = 0; band < maxBands; band++) {
      let outer: { x: number; y: number }[] = [];
      let inner: { x: number; y: number }[] = [];
      let lowerInner: { x: number; y: number }[] = [];
      let lowerOuter: { x: number; y: number }[] = [];

      const flush = () => {
        if (outer.length < 2) {
          outer = [];
          inner = [];
          lowerInner = [];
          lowerOuter = [];
          return;
        }
        const fill = (points: { x: number; y: number }[]) => {
          const clipped = clipPolygon(points, rect);
          if (clipped.length >= 3) {
            g.fillStyle(C.stock, 1).fillPoints(clipped.map((point) => new Phaser.Math.Vector2(point.x, point.y)), true);
          }
        };
        fill([...outer, ...inner.slice().reverse()]);
        fill([...lowerInner, ...lowerOuter.slice().reverse()]);

        g.lineStyle(1, C.stockEdge, 1);
        for (let i = 0; i < outer.length - 1; i++) {
          this.line(outer[i]!.x, outer[i]!.y, outer[i + 1]!.x, outer[i + 1]!.y, C.stockEdge);
          this.line(inner[i]!.x, inner[i]!.y, inner[i + 1]!.x, inner[i + 1]!.y, C.stockEdge);
          this.line(lowerInner[i]!.x, lowerInner[i]!.y, lowerInner[i + 1]!.x, lowerInner[i + 1]!.y, C.stockEdge);
          this.line(lowerOuter[i]!.x, lowerOuter[i]!.y, lowerOuter[i + 1]!.x, lowerOuter[i + 1]!.y, C.stockEdge);
        }
        for (const index of [0, outer.length - 1]) {
          this.line(outer[index]!.x, outer[index]!.y, inner[index]!.x, inner[index]!.y, C.stockEdge);
          this.line(lowerInner[index]!.x, lowerInner[index]!.y, lowerOuter[index]!.x, lowerOuter[index]!.y, C.stockEdge);
        }
        outer = [];
        inner = [];
        lowerInner = [];
        lowerOuter = [];
      };

      for (const index of indices) {
        const segments = stock.intervalsAt(index);
        const low = segments[band * 2];
        const high = segments[band * 2 + 1];
        if (low === undefined || high === undefined) {
          flush();
          continue;
        }
        const z = stock.zAt(index);
        const x = v.x(z);
        const lo = Math.max(0, low);
        outer.push({ x, y: v.y(high) });
        inner.push({ x, y: v.y(lo) });
        lowerInner.push({ x, y: v.y(-lo) });
        lowerOuter.push({ x, y: v.y(-high) });
      }
      flush();
    }
  }

  private dashed(x1: number, y1: number, x2: number, y2: number, color: number, alpha = 1): void {
    const clipped = clipLine(x1, y1, x2, y2, this.viewRect);
    if (!clipped) return;
    const [ax, ay, bx, by] = clipped;
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 0.5) return;
    this.gfx.lineStyle(1, color, alpha);
    for (let d = 0; d < len; d += 5) {
      const t1 = d / len;
      const t2 = Math.min(d + 3, len) / len;
      this.gfx.lineBetween(ax + (bx - ax) * t1, ay + (by - ay) * t1, ax + (bx - ax) * t2, ay + (by - ay) * t2);
    }
  }

  private line(x1: number, y1: number, x2: number, y2: number, color: number, alpha = 1): void {
    const clipped = clipLine(x1, y1, x2, y2, this.viewRect);
    if (!clipped) return;
    this.gfx.lineStyle(1, color, alpha).lineBetween(...clipped);
  }

  /** Bahn der Schneidenspitze (Mittelpunkt − rε), oben gezeichnet */
  private drawMove(move: Move, alpha: number, until?: PathPoint): void {
    const v = this.view;
    const rho = move.noseRadius;
    const a = move.from;
    const b = until ?? move.to;
    const x1 = v.x(a.z - rho);
    const y1 = v.y(a.r - rho);
    const x2 = v.x(b.z - rho);
    const y2 = v.y(b.r - rho);
    if (move.type === 'eilgang') this.dashed(x1, y1, x2, y2, C.rapid, alpha);
    else this.line(x1, y1, x2, y2, C.feed, alpha);
  }

  /** Programmierte Kontur als Linie über dem Werkstück, mit Startpunkt und Namen */
  private drawContour(step: KonturStep, labels: ViewLabel[]): void {
    const inner = step.position === 'innen';
    const resolved = resolveContour(step.X0, step.Z0, step.elements, inner);
    const points = (resolved.error ? resolved.corners : resolved.points).map((p) => ({ z: p.z, r: inner ? -p.r : p.r }));
    if (points.length === 0 || !points.every((p) => Number.isFinite(p.z) && Number.isFinite(p.r))) return;
    const v = this.view;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!;
      const b = points[i]!;
      this.line(v.x(a.z), v.y(a.r), v.x(b.z), v.y(b.r), C.focus, 1);
    }
    const start = points[0]!;
    this.gfx.fillStyle(C.focus, 1).fillRect(Math.round(v.x(start.z)) - 1, Math.round(v.y(start.r)) - 1, 3, 3);
    labels.push({ x: v.x(start.z) + 3, y: v.y(start.r) - 9, text: step.name, color: PALETTE.warnYellow });
  }

  private drawStepRegion(X0: number, Z0: number, X1: number, Z1: number): void {
    if (![X0, Z0, X1, Z1].every(Number.isFinite)) return;
    const v = this.view;
    const x1 = v.x(Math.min(Z0, Z1));
    const x2 = v.x(Math.max(Z0, Z1));
    const y1 = v.y(Math.max(X0, X1) / 2);
    const y2 = v.y(Math.min(X0, X1) / 2);
    const r = this.viewRect;
    const cx1 = Math.max(r.x, x1);
    const cx2 = Math.min(r.x + r.width, x2);
    const cy1 = Math.max(r.y, y1);
    const cy2 = Math.min(r.y + r.height, y2);
    if (cx2 > cx1 && cy2 > cy1) this.gfx.fillStyle(C.focus, 0.18).fillRect(cx1, cy1, cx2 - cx1, cy2 - cy1);
  }

  /** Hebt den Parameter mit Eingabefokus in der Ansicht hervor (Hilfebild). */
  private drawFieldMarker(field: string | null, step: Record<string, unknown> | null, h: ProgramHeader, labels: ViewLabel[]): void {
    if (!field) return;
    const v = this.view;
    const rect = this.viewRect;
    const get = (key: string): number | null => {
      const source: Record<string, unknown> = step ?? (h as unknown as Record<string, unknown>);
      const value = source[key];
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    };
    const clampY = (y: number) => Math.min(rect.y + rect.height - 6, Math.max(rect.y + 6, y));
    const clampX = (x: number) => Math.min(rect.x + rect.width - 2, Math.max(rect.x + 2, x));
    const fmt = (n: number) => formatDecimal(n, 3);

    const horizontal = (diameter: number, text: string) => {
      const y = v.y(diameter / 2);
      this.line(rect.x, y, rect.x + rect.width, y, C.focus);
      this.line(rect.x, v.y(-diameter / 2), rect.x + rect.width, v.y(-diameter / 2), C.focus, 0.5);
      labels.push({ x: rect.x + rect.width - 3, y: clampY(y - 5), text, color: PALETTE.warnYellow, align: 'right' });
    };
    const vertical = (z: number, text: string) => {
      const x = v.x(z);
      this.line(x, rect.y, x, rect.y + rect.height, C.focus);
      labels.push({ x: clampX(x + 2), y: rect.y + 18, text, color: PALETTE.warnYellow, align: 'left' });
    };

    const value = get(field === 'speed' ? '_' : field);
    switch (field) {
      case 'X0':
      case 'X1':
      case 'XA':
      case 'XI':
      case 'XRA':
      case 'XT':
        if (value !== null) horizontal(value, `${field} = Ø${fmt(value)}`);
        break;
      case 'Z0':
      case 'Z1':
      case 'ZA':
      case 'ZI':
      case 'ZB':
      case 'ZRA':
      case 'ZT':
        if (value !== null) vertical(value, `${field} = ${fmt(value)}`);
        break;
      case 'UX': {
        const x1 = get('X1');
        if (x1 !== null && value !== null) horizontal(x1 + 2 * value, `X1 + 2·UX = Ø${fmt(x1 + 2 * value)}`);
        break;
      }
      case 'UZ': {
        const z1 = get('Z1');
        if (z1 !== null && value !== null) vertical(z1 + value, `Z1 + UZ = ${fmt(z1 + value)}`);
        break;
      }
      case 'SC': {
        const za = get('ZA');
        if (za !== null && value !== null) vertical(za + value, `ZA + SC = ${fmt(za + value)}`);
        break;
      }
      default:
        break;
    }
  }

  private drawCrash(center: PathPoint, rho: number): void {
    const v = this.view;
    const x = v.x(center.z);
    const y = v.y(center.r);
    const radius = Math.max(4, rho * v.scale + 3);
    this.gfx.lineStyle(1, C.alarm, 1).strokeCircle(x, y, radius);
    this.gfx.lineBetween(x - radius, y - radius, x + radius, y + radius);
    this.gfx.lineBetween(x - radius, y + radius, x + radius, y - radius);
  }

  /** Bohrschritt in der Maske: Werkzeug an der Endtiefe, dazu Spitzenlage und Ø an der Planfläche */
  private drawDrillTarget(step: BohrenStep, labels: ViewLabel[]): void {
    const tool = this.tools.get(step.tool);
    if (!tool || !isDrillKind(tool.kind)) return;
    const tip = drillTipZ(step, tool);
    if (!Number.isFinite(tip)) return;
    this.drawTool({ z: tip, r: 0 }, tool.id);
    const v = this.view;
    const d = tool.diameter ?? 0;
    const cone = drillTipLength(d, tool.insertAngle ?? 118);
    const depth = step.Z0 - tip;
    const atFace = Math.min(d, (2 * depth * d) / (2 * cone));
    const x = v.x(tip);
    const y = v.y(-d / 2) + 4;
    const rect = this.viewRect;
    if (x < rect.x || x > rect.x + rect.width) return;
    const text = depth >= cone - 1e-6
      ? `Spitze Z ${formatDecimal(tip, 2)} · Ø ${formatDecimal(d, 1)} bis Z ${formatDecimal(tip + cone, 2)}`
      : `Spitze Z ${formatDecimal(tip, 2)} · an der Planfläche Ø ${formatDecimal(atFace, 2)}`;
    labels.push({ x, y: Math.min(rect.y + rect.height - 8, y), text, color: PALETTE.screenText, align: 'left' });
  }

  /** Drehmeißel aus der echten Werkzeugform: Halter, Wendeschneidplatte, Schneidenrundung */
  private drawTool(pos: PathPoint, toolId: string | null): void {
    const tool = toolId ? this.tools.get(toolId) : undefined;
    if (!tool) return;
    const shape = buildToolShape(tool);
    const v = this.view;
    const g = this.gfx;
    const toScreen = (p: { z: number; r: number }) => ({ x: v.x(pos.z + p.z), y: v.y(pos.r + p.r) });
    const fill = (points: { z: number; r: number }[], color: number, alpha = 1) => {
      const clipped = clipPolygon(points.map(toScreen), this.viewRect);
      if (clipped.length >= 3) g.fillStyle(color, alpha).fillPoints(clipped.map((p) => new Phaser.Math.Vector2(p.x, p.y)), true);
    };
    if (shape.block) fill(shape.block, C.holder, 0.55);
    fill(shape.body, C.holder);
    fill(shape.insert, C.insert);
    const cx = v.x(pos.z);
    const cy = v.y(pos.r);
    const rpx = Math.max(1, shape.noseRadius * v.scale);
    if (cx > this.viewRect.x && cx < this.viewRect.x + this.viewRect.width && cy > this.viewRect.y && cy < this.viewRect.y + this.viewRect.height) {
      g.fillStyle(C.insert, 1).fillCircle(cx, cy, rpx);
      g.lineStyle(1, C.alarm, 1).strokeCircle(cx, cy, rpx);
    }
  }

  // ------------------------------------------------------------ Simulation

  private startSimulation(
    program: Program,
    materialId: string,
    partId: string,
    tempoIndex = DEFAULT_TEMPO,
    initialStock?: StockProfile,
  ): void {
    const result = simulateProgram(program, { materialId, tools: this.tools, loadedTools: this.loadedTools, ...(initialStock ? { initialStock } : {}) });
    const h = program.header;
    this.viewRect = {
      ...LAYOUT.view,
      x: LAYOUT.view.x + 1,
      y: LAYOUT.view.y + 1,
      width: LAYOUT.view.width - 2,
      height: LAYOUT.view.height - 2,
    };
    this.view = this.makeView(h, program);
    const moves = result.toolpath?.moves ?? [];
    const shapes = new Map<string, ToolShape>();
    for (const move of moves) {
      const tool = move.toolId ? this.tools.get(move.toolId) : undefined;
      if (tool && !shapes.has(tool.id)) shapes.set(tool.id, buildToolShape(tool));
    }
    this.sim = {
      program,
      materialId,
      partId,
      ...(initialStock ? { initialStock } : {}),
      result,
      stock: result.blank.clone(),
      shapes,
      changeBefore: new Set(result.toolpath?.toolChanges.map((c) => c.beforeMove) ?? []),
      changesDone: new Set(),
      toolChangeLeft: null,
      moveIndex: 0,
      progress: 0,
      pos: { z: h.ZT, r: h.XT / 2 },
      playing: result.valid,
      tempoIndex,
      time: 0,
      done: !result.valid || moves.length === 0,
      crashed: false,
      resultsShown: !result.valid,
      lastStatus: 0,
    };
    this.ui?.showSimulation(result);
    const labels: ViewLabel[] = [];
    this.drawBase(h, this.sim.stock, labels);
    this.ui?.setViewLabels(labels);
    this.pushSimStatus();
  }

  private simCommand(command: SimCommand): void {
    // Ansichtsschalter gelten auch ohne laufende Simulation
    if (command === 'single') this.singleBlock = !this.singleBlock;
    if (command === 'path') this.showPath = !this.showPath;
    if (command === 'tool') this.showTool = !this.showTool;
    const sim = this.sim;
    if (!sim || !sim.result.valid) return;
    switch (command) {
      case 'toggle':
        if (sim.done) this.startSimulation(sim.program, sim.materialId, sim.partId, sim.tempoIndex, sim.initialStock);
        else sim.playing = !sim.playing;
        break;
      case 'slower':
        sim.tempoIndex = Math.max(0, sim.tempoIndex - 1);
        break;
      case 'faster':
        sim.tempoIndex = Math.min(TEMPOS.length - 1, sim.tempoIndex + 1);
        break;
      case 'finish':
        if (!sim.done) this.advanceSim(Number.POSITIVE_INFINITY, false);
        break;
      case 'single':
      case 'path':
      case 'tool':
        if (!sim.playing) this.drawSim();
        break;
      case 'restart':
        this.startSimulation(sim.program, sim.materialId, sim.partId, sim.tempoIndex, sim.initialStock);
        return;
    }
    this.pushSimStatus();
  }

  /**
   * Lässt die Maschine `realSeconds` Sekunden Echtzeit weiterlaufen, multipliziert
   * mit dem Tempo. Vorschub- und Eilganggeschwindigkeit sind die echten
   * Maschinenwerte, so passt die Animation zur berechneten Laufzeit.
   */
  private advanceSim(realSeconds: number, stopAtBlockEnd = this.singleBlock): void {
    const sim = this.sim;
    const moves = sim?.result.toolpath?.moves;
    if (!sim || !moves) return;
    const crash = sim.result.crash;
    const s1 = sim.program.header.S1;
    let budget = realSeconds * (TEMPOS[sim.tempoIndex] ?? 1); // Maschinensekunden

    while (budget > 0 && !sim.done) {
      const move = moves[sim.moveIndex];
      if (!move) {
        sim.done = true;
        break;
      }

      // Werkzeugwechsel vor dieser Bewegung: Revolver dreht, Zeit läuft
      if (sim.progress === 0 && sim.changeBefore.has(sim.moveIndex) && !sim.changesDone.has(sim.moveIndex)) {
        sim.toolChangeLeft ??= this.machineData.toolChangeSeconds;
        const used = Math.min(sim.toolChangeLeft, budget);
        sim.toolChangeLeft -= used;
        budget -= used;
        sim.time += used / 60;
        if (sim.toolChangeLeft <= 1e-9) {
          sim.changesDone.add(sim.moveIndex);
          sim.toolChangeLeft = null;
        }
        continue;
      }

      const fullLength = dist(move.from, move.to);
      const crashHere = crash !== null && crash.moveIndex === sim.moveIndex;
      const length = crashHere ? dist(move.from, crash.point) : fullLength;
      const remaining = length - sim.progress;

      // Bahngeschwindigkeit in mm/s
      let speed: number;
      let maxStep = Number.POSITIVE_INFINITY;
      if (move.type === 'eilgang') {
        const axisTime = rapidMoveTime(move, this.machineData) * 60; // s
        speed = axisTime > 0 ? fullLength / axisTime : 1e9;
      } else {
        speed = feedRateAt(move, sim.pos, s1, this.machineData) / 60;
        maxStep = 0.5; // in kleinen Stücken, weil sich n beim Plandrehen ändert
      }
      const step = Math.max(0, Math.min(remaining, speed * budget, maxStep));
      const startPoint = sim.pos;
      const next = sim.progress + step;
      const endPoint = lerp(move.from, move.to, fullLength > 0 ? next / fullLength : 1);
      if (move.type === 'vorschub' && move.toolId) {
        const shape = sim.shapes.get(move.toolId);
        if (shape) sweepMove(sim.stock, move, startPoint, endPoint, shape);
      }
      const used = speed > 0 ? step / speed : 0;
      budget -= used;
      sim.time += used / 60;
      sim.progress = next;
      sim.pos = endPoint;

      if (sim.progress >= length - 1e-9) {
        if (crashHere) {
          sim.crashed = true;
          sim.done = true;
          if (settings.shake) this.cameras.main.shake(250, 0.004);
          break;
        }
        if (move.type === 'vorschub' && sim.program.steps[move.stepIndex]?.kind === 'abspanen') sim.stock.dropLoose();
        sim.moveIndex++;
        sim.progress = 0;
        if (sim.moveIndex < moves.length) sim.pos = { ...moves[sim.moveIndex]!.from };
        else sim.done = true;
        // Einzelsatz: nach jedem Satz anhalten, Start/Pause fährt den nächsten
        if (stopAtBlockEnd && !sim.done) {
          sim.playing = false;
          break;
        }
      }
    }
    if (sim.done && !sim.crashed) sim.time = sim.result.totalTime;
  }

  private drawSim(): void {
    const sim = this.sim;
    if (!sim) return;
    const h = sim.program.header;
    this.drawBase(h, sim.stock, []);
    const moves = sim.result.toolpath?.moves ?? [];
    if (this.showPath) {
      moves.forEach((move, i) => {
        if (i < sim.moveIndex) this.drawMove(move, 0.9);
        else if (i === sim.moveIndex) this.drawMove(move, 0.9, sim.pos);
      });
    }
    const current = moves[Math.min(sim.moveIndex, moves.length - 1)];
    if (sim.result.valid && this.showTool) this.drawTool(sim.pos, current?.toolId ?? null);
    if (sim.crashed && sim.result.crash) this.drawCrash(sim.result.crash.point, current?.noseRadius ?? 0.8);
  }

  private pushSimStatus(): void {
    const sim = this.sim;
    if (!sim || !this.ui || !sim.result.valid) return;
    sim.lastStatus = performance.now();
    const moves = sim.result.toolpath?.moves ?? [];
    const move = sim.done && !sim.crashed ? undefined : moves[Math.min(sim.moveIndex, moves.length - 1)];
    const step = move ? sim.program.steps[move.stepIndex] : undefined;
    const rho = move?.noseRadius ?? 0;
    const s1 = sim.program.header.S1;
    const changing = sim.toolChangeLeft !== null;

    let moveKind: SimStatus['moveKind'] = 'ruhe';
    let moveText = sim.done ? 'Programmende' : '–';
    let feed: number | null = null;
    let rpm: number | null = null;
    let rpmLimit: string | null = null;
    let vc: number | null = null;
    let vf: number | null = null;
    if (move && changing) {
      moveText = `Werkzeugwechsel → ${move.toolId ?? '?'}`;
    } else if (move && move.type === 'eilgang') {
      moveKind = 'eilgang';
      moveText = 'Eilgang G0';
      vf = this.machineData.rapidRate;
    } else if (move) {
      moveKind = 'vorschub';
      moveText = `Vorschub G1  (${move.speedMode === 'V' ? 'G96 konst. vc' : 'G97 feste Drehzahl'})`;
      const d = cuttingDiameter(sim.pos, rho);
      feed = move.feed;
      rpm = effectiveRpm(move, d, s1, this.machineData);
      const wanted = move.speedMode === 'S' ? move.speed : d > 1e-6 ? spindleSpeed(move.speed, d) : Number.POSITIVE_INFINITY;
      if (wanted > rpm + 0.5) rpmLimit = rpm >= this.machineData.maxRpm - 0.5 && s1 > this.machineData.maxRpm ? 'Maschine' : 'S1';
      vc = cuttingSpeed(rpm, d);
      vf = feedRateAt(move, sim.pos, s1, this.machineData);
    }

    this.ui.updateSimStatus({
      state: sim.crashed ? 'crash' : sim.done ? 'fertig' : sim.playing ? 'laeuft' : 'pause',
      tempo: TEMPOS[sim.tempoIndex] ?? 1,
      time: sim.time,
      totalTime: sim.result.totalTime,
      stepText: step && move ? `N${move.stepIndex + 1} ${describeStep(step)}` : 'Werkzeugwechselpunkt',
      moveKind,
      moveText,
      feed,
      rpm,
      rpmLimit,
      vc,
      vf,
      // angezeigt wird die Schneidenspitze, also der programmierte Punkt
      X: move ? 2 * (sim.pos.r - rho) : null,
      Z: move ? sim.pos.z - rho : null,
    });
  }

  // ------------------------------------------------------------ Messen mit der Maus

  private updateMeasure(x: number, y: number): void {
    const rect = this.viewRect;
    if (!this.ui || !this.view || this.atMachine) return;
    if (x < rect.x || x > rect.x + rect.width || y < rect.y || y > rect.y + rect.height) {
      this.ui.setMeasure(null);
      return;
    }
    const stock = this.sim ? this.sim.stock : this.preview?.result.stock;
    if (!stock) return;
    const z = this.view.z(x);
    const d = stock.diameterAt(z);
    const zText = `Z ${formatDecimal(z, 2)}`;
    this.ui.setMeasure(d === null ? `${zText}: kein Material` : `${zText}: Ø ${formatDecimal(d, 3)} mm`);
  }
}
