import type { RadioStation } from '../data/songs';
import { STATIONS } from '../data/songs';
import { parseBindings, type KeyBindings } from './keys';

/** Einstellungen (Konzept Abschnitt 18). Sie gelten für alle Spielstände und liegen getrennt davon. */

export type ParticleAmount = 'aus' | 'wenig' | 'viel';
export type TextSpeed = 'langsam' | 'normal' | 'sofort';

/** Lautstärken 0 … 100 */
export interface VolumeSettings {
  gesamt: number;
  musik: number;
  maschinen: number;
  effekte: number;
  bedienung: number;
}

export const VOLUME_LABELS: readonly (readonly [keyof VolumeSettings, string])[] = [
  ['gesamt', 'Gesamt'],
  ['musik', 'Musik'],
  ['maschinen', 'Maschinen'],
  ['effekte', 'Werkstatt und Büro'],
  ['bedienung', 'Tasten und Menüs'],
];

export interface Settings {
  particles: ParticleAmount;
  /** Bildschirm wackelt beim Crash, Maschine zittert beim Schnitt */
  shake: boolean;
  /** Tag-Nacht-Licht, Lampenschein, Staub im Licht */
  lightEffects: boolean;
  /** keine blinkenden Flächen */
  lessFlashing: boolean;
  /** Signalleuchte zusätzlich mit Zeichen */
  colorBlind: boolean;
  /** Minuten zwischen zwei automatischen Speicherungen, 0 = nur morgens */
  autosaveMinutes: number;
  /** Heinz gibt in der Werkstatt Tipps */
  tips: boolean;
  textSpeed: TextSpeed;
  volumes: VolumeSettings;
  /** alles stumm */
  muted: boolean;
  /** Sender des Radios */
  radio: RadioStation;
  /** geänderte Tasten, getrennt nach Werkstatt und Maschine */
  keys: KeyBindings;
}

export const AUTOSAVE_CHOICES: readonly number[] = [0, 2, 5, 10, 20];

export const DEFAULT_SETTINGS: Settings = {
  particles: 'viel',
  shake: true,
  lightEffects: true,
  lessFlashing: false,
  colorBlind: false,
  autosaveMinutes: 5,
  tips: true,
  textSpeed: 'normal',
  volumes: { gesamt: 80, musik: 60, maschinen: 75, effekte: 80, bedienung: 60 },
  muted: false,
  radio: 'lofi',
  keys: {},
};

/** Zeichen je Sekunde beim Einblenden von Texten */
export const TEXT_RATE: Readonly<Record<TextSpeed, number>> = { langsam: 28, normal: 65, sofort: Number.POSITIVE_INFINITY };

/** Anteil der Teilchen */
export const PARTICLE_SHARE: Readonly<Record<ParticleAmount, number>> = { aus: 0, wenig: 0.4, viel: 1 };

function parseVolumes(value: unknown): VolumeSettings {
  const v = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const result = { ...DEFAULT_SETTINGS.volumes };
  for (const [key] of VOLUME_LABELS) {
    const n = v[key];
    if (typeof n === 'number' && Number.isFinite(n)) result[key] = Math.round(Math.min(100, Math.max(0, n)));
  }
  return result;
}

export function parseSettings(value: unknown): Settings {
  const v = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const flag = (key: 'shake' | 'lightEffects' | 'lessFlashing' | 'colorBlind' | 'tips') => (typeof v[key] === 'boolean' ? (v[key] as boolean) : DEFAULT_SETTINGS[key]);
  return {
    particles: v.particles === 'aus' || v.particles === 'wenig' || v.particles === 'viel' ? v.particles : DEFAULT_SETTINGS.particles,
    shake: flag('shake'),
    lightEffects: flag('lightEffects'),
    lessFlashing: flag('lessFlashing'),
    colorBlind: flag('colorBlind'),
    tips: flag('tips'),
    autosaveMinutes: AUTOSAVE_CHOICES.find((n) => n === v.autosaveMinutes) ?? DEFAULT_SETTINGS.autosaveMinutes,
    textSpeed: v.textSpeed === 'langsam' || v.textSpeed === 'normal' || v.textSpeed === 'sofort' ? v.textSpeed : DEFAULT_SETTINGS.textSpeed,
    volumes: parseVolumes(v.volumes),
    muted: v.muted === true,
    radio: STATIONS.find((s) => s.id === v.radio)?.id ?? DEFAULT_SETTINGS.radio,
    keys: parseBindings(v.keys),
  };
}
