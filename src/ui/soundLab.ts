import { audio } from '../audio/director';
import { chatter, chipBreaking, machineSound } from '../audio/machineModel';
import { MachineVoice } from '../audio/machineVoice';
import { silentInputs } from '../audio/soundInputs';
import { cuttingPower, cuttingSpeed } from '../cnc/formulas';
import { BAUER_DL180 } from '../data/machines';
import { MATERIALS } from '../data/materials';
import { CUT_SOUNDS, MATERIAL_SOUNDS, NEUTRAL_MATERIAL, type CutSoundId } from '../data/soundProfiles';
import { SOUND_IDS } from '../data/sounds';
import { SONGS, type SongId } from '../data/songs';
import { el } from './dom';

/**
 * Klangprobe zum Beurteilen (Adresse mit ?klang öffnen, lokal und online): Regler für alles, wovon die
 * Maschine klingt, dazu jedes Einzelgeräusch und jedes Stück zum Anklicken.
 */

const CSS = `
.sl { position:fixed; inset:0; z-index:200; overflow:auto; padding:18px; color:#14110f; background:#f4efe6; font:15px/1.4 system-ui, sans-serif; }
.sl h2 { margin:14px 0 6px; font-size:17px; }
.sl label { display:grid; grid-template-columns:190px minmax(120px, 420px) 90px; gap:10px; align-items:center; margin:3px 0; }
.sl button { margin:0 5px 5px 0; padding:4px 10px; font:inherit; cursor:pointer; }
.sl select { font:inherit; }
`;

export function openSoundLab(): void {
  audio.manual = true;
  const style = el('style');
  style.textContent = CSS;
  const root = el('div', 'sl');
  document.head.append(style);
  document.body.append(root);
  // im Labor spielt nur, was man anklickt
  root.addEventListener('keydown', (e) => e.stopPropagation());

  const state = { rpm: 1200, diameter: 40, depth: 1.5, feed: 0.2, wear: 0, overhang: 1.5, axis: 0, coolantLevel: 1, condition: 1 };
  let material = 'C45';
  let cut: CutSoundId = 'drehen';
  let cutting = false;
  let voice: MachineVoice | null = null;
  const inputs = silentInputs();

  const slider = (key: keyof typeof state, label: string, max: number, step: number, unit: string) => {
    const row = el('label');
    const input = el('input');
    input.type = 'range';
    input.min = '0';
    input.max = String(max);
    input.step = String(step);
    input.value = String(state[key]);
    const value = el('span', undefined, `${state[key]} ${unit}`);
    input.addEventListener('input', () => {
      state[key] = Number(input.value);
      value.textContent = `${state[key]} ${unit}`;
    });
    row.append(el('span', undefined, label), input, value);
    return row;
  };
  const select = <T extends string>(label: string, options: readonly (readonly [T, string])[], value: T, pick: (v: T) => void) => {
    const row = el('label');
    const input = el('select');
    for (const [id, text] of options) {
      const option = el('option', undefined, text);
      option.value = id;
      option.selected = id === value;
      input.append(option);
    }
    input.addEventListener('change', () => pick(input.value as T));
    row.append(el('span', undefined, label), input);
    return row;
  };
  const button = (label: string, action: () => void) => {
    const b = el('button', undefined, label);
    b.type = 'button';
    b.addEventListener('click', () => {
      audio.unlock();
      action();
    });
    return b;
  };

  const info = el('div');
  const cutButton = button('Schnitt an', () => {
    cutting = !cutting;
    cutButton.textContent = cutting ? 'Schnitt aus' : 'Schnitt an';
  });
  const sounds = el('div');
  for (const id of SOUND_IDS) sounds.append(button(id, () => audio.mixer?.play(id)));
  const songs = el('div');
  for (const id of Object.keys(SONGS) as SongId[]) {
    songs.append(button(SONGS[id].title, () => {
      if (id === 'erfolg' || id === 'crash') audio.mixer?.playJingle(id);
      else audio.mixer?.setSong(id);
    }));
  }
  songs.append(button('Musik aus', () => audio.mixer?.setSong(null)));
  root.append(
    el('h2', undefined, 'Maschine'),
    slider('rpm', 'Drehzahl', 4500, 10, '1/min'), slider('diameter', 'Durchmesser', 180, 1, 'mm'), slider('depth', 'Schnitttiefe ap', 6, 0.1, 'mm'), slider('feed', 'Vorschub f', 0.6, 0.01, 'mm/U'),
    slider('wear', 'Verschleiß', 1, 0.01, ''), slider('overhang', 'Ausspannung L/D', 8, 0.1, ''), slider('axis', 'Verfahrgeschwindigkeit', 6000, 10, 'mm/min'),
    slider('coolantLevel', 'Füllstand KSS', 1, 0.01, ''), slider('condition', 'Maschinenzustand', 1, 0.01, ''),
    select('Werkstoff', MATERIALS.map((m) => [m.id, m.name] as const), material, (v) => {
      material = v;
    }),
    select('Zerspanung', (Object.keys(CUT_SOUNDS) as CutSoundId[]).map((id) => [id, id] as const), cut, (v) => {
      cut = v;
    }),
    cutButton, info,
    el('h2', undefined, 'Einzelgeräusche'), sounds, el('h2', undefined, 'Musik'), songs,
  );

  let last = performance.now();
  const frame = () => {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const mixer = audio.mixer;
    if (mixer) {
      voice ??= new MachineVoice(mixer.synth, machineSound(BAUER_DL180.id), mixer.machineBus);
      const m = MATERIALS.find((x) => x.id === material)!;
      const p = MATERIAL_SOUNDS[material] ?? NEUTRAL_MATERIAL;
      const vc = cuttingSpeed(state.rpm, state.diameter);
      const power = cuttingPower(state.depth, state.feed, vc, m.kc);
      const share = vc / m.vcCarbide[1];
      const load = Math.max(share, state.depth / 4, state.feed / 0.5, power / BAUER_DL180.powerKw);
      const crumble = chipBreaking(p.crumble, state.feed, state.depth);
      const rate = (BAUER_DL180.maxRpm / machineSound(BAUER_DL180.id).spinUp) * dt;
      const way = Math.max(-rate, Math.min(rate, state.rpm - inputs.rpm));
      Object.assign(inputs, {
        on: 1, rpm: inputs.rpm + way, spinUp: way > 1 ? 1 : 0, spinDown: way < -1 ? 1 : 0, cutting: cutting ? 1 : 0, depth: state.depth, feed: state.feed, chipArea: state.depth * state.feed,
        speed: vc, speedShare: share, diameter: state.diameter, wear: state.wear, power: cutting ? power / BAUER_DL180.powerKw : 0, load: cutting ? load : 0, chatter: chatter(state.overhang, 1, load),
        bright: p.bright, rough: p.rough, squeal: Math.min(1, p.squeal * (0.45 + 0.6 * share + 0.25 * state.wear)), crumble, stringy: 1 - crumble, axis: state.axis, rapid: state.axis > 5000 ? 1 : 0,
        coolant: cutting ? 1 : 0, coolantLevel: state.coolantLevel, condition: state.condition,
      });
      voice.update(inputs, cut, { gain: 1, pan: 0, cutoff: 14000 }, dt);
      info.textContent = `vc ${Math.round(vc)} m/min · Pc ${power.toFixed(1)} kW · Auslastung ${Math.round(load * 100)} % · ${voice.active} Schichten`;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
