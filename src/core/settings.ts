import { parseBindings, type KeyBindings } from './keys';

/** Einstellungen (Konzept Abschnitt 18). Sie gelten für alle Spielstände und liegen getrennt davon. */

export type ParticleAmount = 'aus' | 'wenig' | 'viel';
export type TextSpeed = 'langsam' | 'normal' | 'sofort';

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
  keys: {},
};

/** Zeichen je Sekunde beim Einblenden von Texten */
export const TEXT_RATE: Readonly<Record<TextSpeed, number>> = { langsam: 28, normal: 65, sofort: Number.POSITIVE_INFINITY };

/** Anteil der Teilchen */
export const PARTICLE_SHARE: Readonly<Record<ParticleAmount, number>> = { aus: 0, wenig: 0.4, viel: 1 };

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
    keys: parseBindings(v.keys),
  };
}
