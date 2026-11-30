import type { MachineSession } from '../cnc/machineSession';
import { feedRateAt } from '../cnc/simulator';
import { chatterFactor } from '../cnc/surface';
import { overhangFactor } from '../cnc/toolOverhang';
import { findTool } from '../cnc/toolTable';
import { CUT_SOUNDS, CYCLE_CUTS, DEFAULT_MACHINE_SOUND, MACHINE_SOUNDS, MATERIAL_SOUNDS, NEUTRAL_MATERIAL, TOOL_CUTS, type CutSoundId, type MachineSound } from '../data/soundProfiles';
import { evaluate } from './curve';
import { silentInputs, type SoundInput, type SoundInputs } from './soundInputs';
import type { LoopLayer } from './soundTypes';

/** Vom Zustand der Maschine zu den Klangwerten. Reines TypeScript, ohne Web Audio. */

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Anteil, um den sich ein Wert in dt Sekunden seinem Ziel nähert (Zeitkonstante tau) */
const ease = (dt: number, tau: number) => (tau <= 0 ? 1 : 1 - Math.exp(-dt / tau));

export function machineSound(machineId: string): MachineSound {
  return MACHINE_SOUNDS[machineId] ?? DEFAULT_MACHINE_SOUND;
}

/** Welches Geräusch die laufende Zerspanung macht: erst der Zyklus, dann das Werkzeug */
export function cutSoundOf(toolKind: string, cycle: string | null): CutSoundId {
  return (cycle ? CYCLE_CUTS[cycle] : undefined) ?? (TOOL_CUTS as Partial<Record<string, CutSoundId>>)[toolKind] ?? 'drehen';
}

/** Wie kurz die Späne brechen 0 … 1: Automatenstahl und Messing immer, sonst hilft mehr Vorschub */
export function chipBreaking(crumble: number, feed: number, depth: number): number {
  const help = clamp01((feed - 0.06) / 0.28) * clamp01(0.4 + depth / 2);
  return clamp01(crumble * 0.55 + crumble * 0.45 * help + 0.35 * help * (1 - crumble));
}

/** Rattern 0 … 1: zu lang ausgespanntes Werkstück oder Werkzeug, Überlast */
export function chatter(workOverhang: number, toolFactor: number, load: number): number {
  return clamp01((chatterFactor(workOverhang) - 1) / 1.5 + (toolFactor - 1) * 1.6 + Math.max(0, load - 1) * 0.7);
}

export interface TrackOptions {
  /** Die Zeit steht (Programmieren, Fenster offen): nichts fährt, nichts schneidet */
  frozen: boolean;
  /** Zeitraffer der Werkstatt: Werte springen, darum stärker glätten */
  blurred: boolean;
}

/** Verfolgt eine Maschine und liefert geglättete Klangwerte. Je Maschine eine. */
export class MachineTracker {
  readonly inputs: SoundInputs = silentInputs();
  cut: CutSoundId = 'drehen';
  private last: { x: number; z: number } | null = null;

  constructor(readonly sound: MachineSound) {}

  update(session: MachineSession, dt: number, options: TrackOptions): void {
    const i = this.inputs;
    const run = session.mode === 'AUTO' ? session.run : null;
    const active = run !== null && run.state === 'laeuft';
    const down = session.emergency || session.crash !== null;
    i.on += ((down || session.upkeep.broken ? 0.25 : 1) - i.on) * ease(dt, 0.4);
    i.condition = session.upkeep.condition;
    i.coolantLevel = session.upkeep.coolant;
    this.spindle(session.spindle.on ? session.spindle.rpm : 0, session.machine.maxRpm, down, dt, options.blurred);
    this.axes(session, dt, options.frozen);

    const change = session.toolChange();
    const turning = active && !options.frozen && change !== null && change.t > 0.2 && change.t < 0.8;
    i.turret += ((turning ? 1 : 0) - i.turret) * ease(dt, 0.04);

    const cut = options.frozen ? null : session.cut;
    const tau = options.blurred ? 0.25 : 0.045;
    const to = (key: SoundInput, value: number, t = tau) => {
      i[key] += (value - i[key]) * ease(dt, t);
    };
    to('cutting', cut ? 1 : 0, options.blurred ? 0.2 : cut ? 0.02 : 0.05);
    const flowing = active && cut !== null;
    to('coolant', flowing ? 1 : 0, flowing ? 0.25 : 0.5);
    if (!cut) {
      to('power', 0);
      to('load', 0);
      return;
    }
    const tool = findTool(session.toolTable, cut.toolId);
    const material = session.material;
    const profile = (material && MATERIAL_SOUNDS[material.id]) || NEUTRAL_MATERIAL;
    const step = active ? run.config.program.steps[run.stepIndex] : undefined;
    if (tool) this.cut = cutSoundOf(tool.kind, step?.kind ?? null);
    const feed = active ? (run.currentMove?.feed ?? 0) : (tool?.feedRange[0] ?? 0.05);
    const range = tool && material ? (tool.cuttingMaterial === 'HM' ? material.vcCarbide : material.vcHss) : null;
    const share = range ? cut.vc / range[1] : 1;
    const wear = clamp01((tool?.wear ?? 0) + (active ? (run.wearAdded.get(cut.toolId)?.wear ?? 0) : 0));
    const overhang = session.clamp ? session.clamp.protrusion / Math.max(1, session.clamp.gripDiameter) : 0;
    const crumble = chipBreaking(profile.crumble, feed, cut.ap);
    to('power', cut.power / session.machine.powerKw);
    to('load', cut.load);
    to('depth', cut.ap);
    to('feed', feed);
    to('chipArea', cut.ap * feed);
    to('speed', cut.vc);
    to('speedShare', share);
    to('diameter', 2 * Math.max(0, cut.point.r));
    to('wear', wear);
    to('chatter', chatter(overhang, tool ? overhangFactor(tool) : 1, cut.load));
    to('bright', profile.bright);
    to('rough', profile.rough);
    to('squeal', clamp01(profile.squeal * (0.45 + 0.6 * share + 0.25 * wear)));
    to('crumble', crumble);
    to('stringy', 1 - crumble);
  }

  /** Die Anzeige springt, das Ohr hört die Spindel hoch- und auslaufen. */
  private spindle(target: number, maxRpm: number, brake: boolean, dt: number, blurred: boolean): void {
    const i = this.inputs;
    const { spinUp, spinDown, brake: stop } = this.sound;
    const rate = maxRpm / (target > i.rpm ? spinUp : brake ? stop : spinDown);
    const before = i.rpm;
    i.rpm = Math.max(0, before + Math.max(-rate * dt, Math.min(rate * dt, target - before)));
    const strength = dt > 0 && !blurred ? Math.abs(i.rpm - before) / (rate * dt) : 0;
    i.spinUp += ((target > before + 1 ? strength : 0) - i.spinUp) * ease(dt, 0.06);
    i.spinDown += ((target < before - 1 ? strength : 0) - i.spinDown) * ease(dt, 0.06);
  }

  private axes(session: MachineSession, dt: number, frozen: boolean): void {
    const i = this.inputs;
    const run = session.mode === 'AUTO' ? session.run : null;
    const pos = session.carriage();
    let speed = 0;
    let rapid = 0;
    if (!frozen && !session.crash && !session.emergency) {
      const move = run?.currentMove;
      if (run?.state === 'laeuft') {
        // aus dem Programm statt aus dem Weg: im Zeitraffer bleibt die Tonhöhe echt
        if (move && run.toolChangeLeft === null) {
          if (move.type === 'eilgang') {
            speed = session.machine.rapidRate * session.override;
            rapid = session.override;
          } else speed = feedRateAt(move, run.wks, run.config.program.header.S1, session.machine) * session.override;
        }
      } else {
        if (this.last && dt > 0) speed = (Math.hypot((pos.x - this.last.x) / 2, pos.z - this.last.z) / dt) * 60;
        // Sprünge (Werkzeug gewechselt, aufgeräumt) sind keine Fahrt
        if (speed > session.machine.rapidRate * 1.6) speed = 0;
        rapid = session.jogKey?.rapid ? session.override : 0;
      }
    }
    this.last = { x: pos.x, z: pos.z };
    i.axis += (speed - i.axis) * ease(dt, speed > i.axis ? 0.03 : 0.07);
    i.rapid += (rapid - i.rapid) * ease(dt, 0.06);
  }
}

/** Werte einer Schicht, fertig zum Einstellen */
export interface LayerValues {
  gain: number;
  freq: number;
  filter: number;
  q: number;
  rate: number;
  depth: number;
}

export function layerValues(layer: LoopLayer, inputs: SoundInputs, level = 1): LayerValues {
  const { filter, tremolo } = layer;
  return {
    gain: Math.max(0, evaluate(layer.gain, inputs)) * level,
    freq: Math.min(12000, Math.max(0.01, evaluate(layer.freq ?? 1, inputs))),
    filter: filter ? Math.min(16000, Math.max(20, evaluate(filter.freq, inputs))) : 0,
    q: filter ? Math.max(0.0001, evaluate(filter.q ?? 0.7, inputs)) : 0,
    rate: tremolo ? Math.max(0, evaluate(tremolo.rate, inputs)) : 0,
    depth: tremolo ? clamp01(evaluate(tremolo.depth, inputs)) : 0,
  };
}

/** Alle Schichten einer Zerspanung; unbekannt = Drehen */
export function cutLayers(id: string): readonly LoopLayer[] {
  return (CUT_SOUNDS as Partial<Record<string, readonly LoopLayer[]>>)[id] ?? CUT_SOUNDS.drehen;
}

/** Wie laut die Maschine etwa ist 0 … 1 (danach richtet sich die Musik) */
export function loudness(i: SoundInputs): number {
  const spindle = clamp01(i.rpm / 3000) * 0.4;
  const cutting = i.cutting * clamp01(0.25 + Math.sqrt(Math.max(0, i.chipArea)) * 0.6 + i.chatter * 0.4);
  return clamp01(spindle + cutting * 0.75 + i.rapid * 0.2);
}
