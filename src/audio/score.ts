/**
 * Notenschrift für die Musik im Code. Ein Takt hat 4 Schläge, Takte sind mit | getrennt. Im Takt stehen
 * beliebig viele gleich lange Zeichen: C4 = Note, Dm7@3 = Akkord in Oktave 3, A3+E4 = mehrere Noten,
 * . = Pause, - = weiterklingen, x = Schlag (Schlagzeug). Hinten ! = laut, ? = leise.
 * Spuren dürfen kürzer sein als das Stück, sie wiederholen sich.
 */

export interface TrackData {
  instrument: string;
  gain: number;
  notes: string;
  /** Lage im Stereobild −1 … 1 */
  pan?: number;
  /** Anteil im Hall */
  room?: number;
  /** nur in diesen Takten spielen (ab 0, ohne das Ende), sonst immer */
  bars?: readonly (readonly [number, number])[];
}

export interface SongData {
  id: string;
  title: string;
  bpm: number;
  /** Länge in Takten */
  bars: number;
  /** 0 = gerade; 0,33 = triolisch geswingt */
  swing: number;
  loop: boolean;
  gain: number;
  tracks: readonly TrackData[];
}

/** Ein Ton; Zeiten in Schlägen ab Beginn des Stücks */
export interface NoteEvent {
  beat: number;
  beats: number;
  /** Frequenzen in Hz; leer = Schlagzeug */
  freqs: number[];
  velocity: number;
  track: number;
}

const SEMITONES: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11, H: 11 };
const CHORDS: Readonly<Record<string, readonly number[]>> = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9],
  maj9: [0, 4, 7, 11, 14], m9: [0, 3, 7, 10, 14], 9: [0, 4, 7, 10, 14], 13: [0, 4, 10, 14, 21], sus4: [0, 5, 7], add9: [0, 4, 7, 14], dim: [0, 3, 6], '7sus4': [0, 5, 7, 10],
};

/** Tonhöhe als Halbtonnummer (A4 = 69) */
export function pitch(name: string): number | null {
  const m = /^([A-H])([#b]?)(-?\d)$/.exec(name);
  if (!m) return null;
  return SEMITONES[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

export const frequency = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** Zeichen in Halbtonnummern übersetzen; null = unbekannt */
export function notesOf(token: string): number[] | null {
  if (token === 'x') return [];
  const chord = /^([A-H])([#b]?)([a-z0-9]*)@(\d)$/.exec(token);
  if (chord) {
    const root = pitch(`${chord[1]}${chord[2]}${chord[4]}`);
    const steps = CHORDS[chord[3] ?? ''];
    return root === null || !steps ? null : steps.map((s) => root + s);
  }
  const notes = token.split('+').map(pitch);
  return notes.every((n): n is number => n !== null) ? notes : null;
}

export class ScoreError extends Error {}

/** Ganzes Stück in zeitlich geordnete Töne übersetzen. */
export function parseSong(song: SongData): NoteEvent[] {
  const events: NoteEvent[] = [];
  song.tracks.forEach((track, index) => {
    const bars = track.notes.split('|').map((b) => b.trim().split(/\s+/).filter((t) => t !== ''));
    if (song.bars % bars.length !== 0) throw new ScoreError(`${song.id}: Spur ${index} (${track.instrument}) hat ${bars.length} Takte, das Stück ${song.bars}.`);
    let last: NoteEvent | null = null;
    for (let bar = 0; bar < song.bars; bar++) {
      const tokens = bars[bar % bars.length]!;
      const silent = track.bars !== undefined && !track.bars.some(([from, to]) => bar >= from && bar < to);
      tokens.forEach((raw, i) => {
        const beats = 4 / tokens.length;
        const beat = bar * 4 + i * beats;
        if (raw === '-') {
          if (last && !silent) last.beats += beats;
          return;
        }
        last = null;
        if (raw === '.' || silent) return;
        const mark = raw.at(-1);
        const token = mark === '!' || mark === '?' ? raw.slice(0, -1) : raw;
        const notes = notesOf(token);
        if (!notes) throw new ScoreError(`${song.id}: „${raw}“ in Spur ${index}, Takt ${bar + 1} ist keine Note.`);
        last = { beat, beats, freqs: notes.map(frequency), velocity: mark === '!' ? 1.25 : mark === '?' ? 0.55 : 0.9, track: index };
        events.push(last);
      });
    }
  });
  return events.map((e) => swung(e, song.swing)).sort((a, b) => a.beat - b.beat || a.track - b.track);
}

/** Swing: der zweite Achtel jedes Schlags (und die Sechzehntel dazu) kommt später. */
function swung(e: NoteEvent, swing: number): NoteEvent {
  if (swing <= 0) return e;
  const move = (beat: number) => {
    const whole = Math.floor(beat + 1e-9);
    const part = beat - whole;
    const mid = 0.5 + swing / 2;
    return whole + (part < 0.5 ? (part / 0.5) * mid : mid + ((part - 0.5) / 0.5) * (1 - mid));
  };
  const start = move(e.beat);
  return { ...e, beat: start, beats: Math.max(0.05, move(e.beat + e.beats) - start) };
}

export const songBeats = (song: SongData): number => song.bars * 4;
export const songSeconds = (song: SongData): number => (songBeats(song) * 60) / song.bpm;

/**
 * Liefert die Töne eines laufenden Stücks für ein Zeitfenster, Durchlauf für Durchlauf.
 * Die Wiedergabe fragt immer ein Stück voraus.
 */
export class SongCursor {
  private readonly events: NoteEvent[];
  private index = 0;
  private round = 0;

  constructor(readonly song: SongData) {
    this.events = parseSong(song);
  }

  get finished(): boolean {
    return !this.song.loop && this.index >= this.events.length;
  }

  /** alle noch nicht gelieferten Töne, die vor `beat` beginnen (beat zählt über alle Durchläufe) */
  take(beat: number): NoteEvent[] {
    const out: NoteEvent[] = [];
    const total = songBeats(this.song);
    while (this.events.length > 0) {
      if (this.index >= this.events.length) {
        if (!this.song.loop) break;
        this.index = 0;
        this.round++;
      }
      const e = this.events[this.index]!;
      const at = e.beat + this.round * total;
      if (at >= beat) break;
      out.push({ ...e, beat: at });
      this.index++;
    }
    return out;
  }

  /** Verpasstes überspringen (nach einer Pause des Rechners) */
  skipTo(beat: number): void {
    this.take(beat);
  }
}
