import type * as Phaser from 'phaser';
import { cue } from '../audio/cues';
import { AT_MACHINE, audio, IN_BACKGROUND, NO_MACHINE, placeAt, type Situation } from '../audio/director';
import type { Game } from '../core/game';
import type { SoundId } from '../data/sounds';
import { nextStation, type MusicPlace, type StationData } from '../data/songs';
import { keyAction } from './keyBindings';
import { playState } from './playSession';
import { changeSettings, settings } from './settingsStore';

/** Verbindet Spiel und Ton: sagt dem Tonmeister jedes Bild, wo man ist, und lässt Knöpfe klicken. */

/** Mitte der Drehmaschine in der Werkstatt (Pixel) */
const LATHE = { x: 80, y: 26 } as const;

function musicPlace(phaser: Phaser.Game): MusicPlace | null {
  if (phaser.scene.isActive('Title')) return 'titel';
  if (phaser.scene.isActive('Intro')) return 'vorspann';
  const view = playState()?.view;
  if (!view) return null;
  if (view.place === 'steuerung') return view.control?.mode === 'machine' ? 'maschine' : 'programmieren';
  return view.window === 'feierabend' ? 'feierabend' : 'werkstatt';
}

function situation(phaser: Phaser.Game, last: MusicPlace): Situation {
  const place = musicPlace(phaser) ?? last;
  const state = playState();
  const playing = state !== null && place !== 'titel' && place !== 'vorspann';
  const game = playing ? ((phaser.registry.get('game') as Game | undefined) ?? null) : null;
  const atMachine = place === 'maschine';
  const window = state?.view.window ?? null;
  const frozen = !atMachine && (place === 'programmieren' || window !== null || game?.speed === 0);
  const pos = state?.pos ?? null;
  let machine = NO_MACHINE;
  if (atMachine) machine = AT_MACHINE;
  else if (game) machine = frozen || !pos ? IN_BACKGROUND : placeAt(LATHE.x - pos.x, LATHE.y - pos.y);
  return {
    place,
    game,
    paused: state?.paused ?? false,
    frozen,
    blurred: place === 'werkstatt',
    machine,
    volumes: settings.volumes,
    muted: settings.muted,
    station: settings.radio,
  };
}

/** Geräusch beim Anklicken eines Knopfs */
function clickSound(button: HTMLElement): SoundId {
  if (button.closest('.dt-softkey')) return 'softkey';
  if (button.closest('.mc-panel') || button.closest('.dt-mode-key')) return 'taste';
  if (button.closest('.mn-menu')) return 'menue';
  if (button.closest('.pc-root, .pc-window, .pc-browser')) return 'maus';
  return 'klick';
}

const PANEL_KEYS: ReadonlySet<string> = new Set(['m-ncstart', 'm-ncstopp', 'm-reset', 'm-tuer']);

export function startSoundscape(phaser: Phaser.Game): void {
  const unlock = () => audio.unlock();
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  document.addEventListener('visibilitychange', () => audio.setHidden(document.hidden));
  document.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button') : null;
    if (button && !button.disabled) cue(clickSound(button));
  }, true);
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.target instanceof HTMLInputElement) return;
    const state = playState();
    if (!state || state.paused || state.view.control?.mode !== 'machine') return;
    if (PANEL_KEYS.has(keyAction(event, 'maschine') ?? '')) cue('taste');
  });

  let last: MusicPlace = 'titel';
  let time = performance.now();
  phaser.events.on('poststep', () => {
    const now = performance.now();
    const dt = Math.min(0.25, (now - time) / 1000);
    time = now;
    if (!audio.unlocked) return;
    const s = situation(phaser, last);
    last = s.place;
    audio.update(dt, s);
  });
}

/** Radio auf den nächsten Sender schalten */
export function switchRadio(): StationData {
  const station = nextStation(settings.radio);
  changeSettings({ radio: station.id });
  return station;
}
