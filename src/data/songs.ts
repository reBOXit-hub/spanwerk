import type { SongData } from '../audio/score';

/** Die Musik des Spiels: eigene Stücke in der Notenschrift aus audio/score.ts. */

export type SongId = 'titel' | 'tag' | 'nacht' | 'fokus' | 'chiptune' | 'blues' | 'erfolg' | 'crash';

/** Nach der Arbeit: warm und ein bisschen feierlich, der Amboss schlägt den Takt */
const TITEL: SongData = {
  id: 'titel', title: 'Werkstattlicht', bpm: 84, bars: 16, swing: 0.16, loop: true, gain: 0.5,
  tracks: [
    {
      instrument: 'epiano', gain: 0.22, pan: -0.15, room: 0.3,
      notes: `Fmaj7@3 - - . Fmaj7@3? - . . | Em7@3 - - . Em7@3? - . . | Dm7@3 - - . Dm7@3? - . . | Cmaj7@3 - - . Cmaj7@3? - . . |
              Fmaj7@3 - - . Fmaj7@3? - . . | G6@3 - - . G6@3? - . . | Am7@3 - - . Am7@3? - . . | Am7@3 - - - - - . .`,
    },
    {
      instrument: 'kalimba', gain: 0.34, pan: 0.12, room: 0.35,
      notes: `. . . . . . . . | . . . . . . . . | . . . . . . . . | . . . . E5? G5? A5 - |
              E5 - D5 C5 A4 - C5 - | B4 - G4 - . . B4 C5 | D5 - C5 A4 F4 - A4 - | G4 - - - . . E4 G4 |
              A4 - C5 E5 D5 - C5 - | B4 - D5 - G5 - E5 - | E5 - - C5 A4 - - - | . . A4? C5? E5? - . . |
              F5 - E5 D5 C5 - A4 - | B4 - D5 - B4 - G4 - | A4 - - - C5 - E5 - | A5? - - - . . . .`,
    },
    { instrument: 'bass', gain: 0.4, notes: 'F2 - - - . . F2 - | E2 - - - . . B2 - | D2 - - - . . A2 - | C2 - - - . G2 C3 - | F2 - - - . . F2 - | G2 - - - . . D3 - | A2 - - - . . E2 - | A2 - - - G2 - E2 -' },
    { instrument: 'kick', gain: 0.42, notes: 'x . . . . x . .', bars: [[4, 16]] },
    { instrument: 'snare', gain: 0.26, notes: '. . x? . . . x . | . . x? . . . x .', bars: [[4, 16]], room: 0.2 },
    { instrument: 'hat', gain: 0.32, notes: 'x? x? x x? x? x? x x?', bars: [[2, 16]], pan: 0.3 },
    { instrument: 'amboss', gain: 0.3, notes: '. . . x? | . . . .', room: 0.5, pan: -0.4 },
  ],
};

/** Sender „Radio Feierabend“, am Tag: Lo-Fi */
const TAG: SongData = {
  id: 'tag', title: 'Späne im Sonnenlicht', bpm: 76, bars: 16, swing: 0.3, loop: true, gain: 0.5,
  tracks: [
    {
      instrument: 'epiano', gain: 0.2, pan: -0.1, room: 0.25,
      notes: `Dm9@3 - - - . . Dm9@3? - | G13@2 - - - . . G13@2? . | Cmaj9@3 - - - . . Cmaj9@3? - | Am7@3 - - - . . . . |
              Dm9@3 - - - . . Dm9@3? - | G13@2 - - - . . G13@2? . | Em7@3 - - - . . Em7@3? - | A7@2 - - - . . A7@2? .`,
    },
    {
      instrument: 'kalimba', gain: 0.26, pan: 0.2, room: 0.4,
      notes: `A4 - . C5 D5 - . . | . . B4 - A4? - G4 - | E4 - - . . . G4 B4 | C5 - - - . . . . |
              . . F5 - E5 - D5 - | B4 - . D5? . B4 - . | G4 - - - E4? - . . | . . C#5? - E5? - G5? - |
              A5 - - G5 F5 - D5 - | E5 - D5 - B4 - . . | D5 - - - G4? - B4? - | C5 - A4 - E4 - . . |
              . . A4 C5 F5 - E5 - | D5 - - - . . B4? D5? | E5 - - B4 G4 - - - | C#5? - - - . . . .`,
    },
    { instrument: 'bass', gain: 0.42, notes: 'D2 - - . . A2 D2 - | G2 - - . . D2 G2 - | C2 - - . . G2 C3 - | A2 - - . . E2 A2 - | D2 - - . . A2 D2 - | G2 - - . . D2 G2 - | E2 - - . . B2 E2 - | A2 - - . . C#3 E2 -' },
    { instrument: 'kick', gain: 0.44, notes: 'x . . . . x . . | x . . x? . x . .' },
    { instrument: 'rim', gain: 0.4, notes: '. . x . . . x . | . . x . . . x x?', room: 0.2 },
    { instrument: 'hat', gain: 0.3, notes: 'x? x? x? x? x? x? x? x?', pan: 0.25, bars: [[0, 7], [8, 15]] },
    { instrument: 'besen', gain: 0.3, notes: '. . . . x? . . .', pan: -0.3 },
  ],
};

/** Sender „Radio Feierabend“, spät am Tag und beim Feierabend: ruhiger, wenig Schlagzeug */
const NACHT: SongData = {
  id: 'nacht', title: 'Letzte Schicht', bpm: 64, bars: 16, swing: 0.2, loop: true, gain: 0.5,
  tracks: [
    { instrument: 'flaeche', gain: 0.3, room: 0.4, notes: 'Am9@3 - | Fmaj9@2 - | Cmaj9@3 - | G6@2 - | Am9@3 - | Fmaj9@2 - | Dm9@3 - | E7@2 -' },
    { instrument: 'epiano', gain: 0.15, pan: -0.2, room: 0.4, notes: '. . Am7@4? - . . . . | . . Fmaj7@3? - . . . . | . . Cmaj7@4? - . . . . | . . G6@3? - . . . .' },
    {
      instrument: 'glocke', gain: 0.24, pan: 0.2, room: 0.55,
      notes: `E5 - - - C5 - - - | A4 - - - . . . . | G4 - B4 - E5 - - - | D5 - - - . . . . |
              C5 - - - E5 - - - | F5 - E5 - C5 - A4 - | D5 - - - A4 - - - | G#4 - - - B4 - - - |
              . . . . E5? - A5? - | G5 - E5 - C5 - - - | B4 - - - G4 - - - | . . D5? - B4? - . . |
              E5 - - - - - C5 - | A4 - C5 - F5 - - - | E5 - D5 - A4 - - - | B4 - - - . . . .`,
    },
    { instrument: 'bass', gain: 0.36, notes: 'A2 - - - - - E2 - | F2 - - - - - C2 - | C2 - - - - - G2 - | G2 - - - - - D2 - | A2 - - - - - E2 - | F2 - - - - - C2 - | D2 - - - - - A2 - | E2 - - - - - B2 -' },
    { instrument: 'besen', gain: 0.22, notes: '. x? . x?', room: 0.2 },
    { instrument: 'kick', gain: 0.28, notes: 'x? . . .' },
  ],
};

/** Beim Programmieren: viel Ruhe, keine auffällige Melodie */
const FOKUS: SongData = {
  id: 'fokus', title: 'Satz für Satz', bpm: 68, bars: 16, swing: 0, loop: true, gain: 0.42,
  tracks: [
    { instrument: 'flaeche', gain: 0.32, room: 0.45, notes: 'Cmaj9@3 | Cmaj9@3 | Am9@3 | Am9@3 | Fmaj9@2 | Fmaj9@2 | G7sus4@3 | G6@2' },
    {
      instrument: 'kalimba', gain: 0.13, pan: 0.25, room: 0.5,
      notes: `E4? . G4? . B4? . D5? . | . . G4? . B4? . . . | C4? . E4? . G4? . B4? . | . . E4? . G4? . . . |
              A3? . C4? . E4? . G4? . | . . C4? . E4? . . . | D4? . G4? . C5? . D5? . | . . B4? . G4? . . .`,
    },
    { instrument: 'epiano', gain: 0.12, pan: -0.2, room: 0.4, notes: '. . . . | G4? - - - | . . . . | E4? - - - | . . . . | C5? - - - | . . . . | B4? - - - | . . . . | D5? - B4? - | . . . . | C5? - G4? - | . . . . | A4? - - - | . . . . | D5? - - -' },
    { instrument: 'bass', gain: 0.28, notes: 'C2 - - - | - - G2? - | A2 - - - | - - E2? - | F2 - - - | - - C2? - | G2 - - - | - - D2? -' },
  ],
};

/** Sender „Welle 8 Bit“ */
const CHIPTUNE: SongData = {
  id: 'chiptune', title: 'Vorschub mit Schwung', bpm: 132, bars: 16, swing: 0, loop: true, gain: 0.72,
  tracks: [
    {
      instrument: 'chip-lead', gain: 0.3, pan: 0.1, room: 0.1,
      notes: `E5 - G5 - A5 - G5 E5 | D5 - E5 - . . B4 - | C5 - E5 - G5 - E5 C5 | D5 - - - . . . . |
              E5 - G5 - A5 - C6 A5 | G5 - E5 - . . D5 - | F5 - E5 D5 C5 - D5 - | E5 - - - . . G4 B4 |
              C5 C5 . C5 E5 - G5 - | A5 - G5 E5 D5 - . . | B4 B4 . B4 D5 - F5 - | G5 - F5 D5 C5 - . . |
              A4 - C5 - E5 - A5 - | G5 - E5 - C5 - E5 - | F5 - A5 - G5 - F5 - | E5 - D5 - C5 - . .`,
    },
    {
      instrument: 'chip-echo', gain: 0.1, pan: -0.45, room: 0.2, bars: [[4, 16]],
      notes: `. E5 - G5 - A5 - G5 | . D5 - E5 - . . . | . C5 - E5 - G5 - E5 | . D5 - - - . . .`,
    },
    {
      instrument: 'chip-arp', gain: 0.12, pan: -0.2,
      notes: `C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 C4 E4 G4 E4 | G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 G3 B3 D4 B3 | A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 A3 C4 E4 C4 | F3 A3 C4 A3 F3 A3 C4 A3 G3 B3 D4 B3 G3 B3 D4 B3`,
    },
    { instrument: 'chip-bass', gain: 0.4, notes: 'C2 . C3 . C2 . C3 C2 | G2 . G3 . G2 . G3 G2 | A2 . A3 . A2 . A3 A2 | F2 . F3 . G2 . G3 B2' },
    { instrument: 'chip-kick', gain: 0.4, notes: 'x . . . x . x .' },
    { instrument: 'chip-snare', gain: 0.32, notes: '. . x . . . x . | . . x . . . x x?' },
    { instrument: 'hat', gain: 0.22, notes: 'x? x x? x x? x x? x', pan: 0.3 },
  ],
};

/** Sender „Werkstatt-Blues“: zwölf Takte in A, zwei Durchgänge */
const BLUES: SongData = {
  id: 'blues', title: 'Blues in A wie Aufmaß', bpm: 106, bars: 24, swing: 0.33, loop: true, gain: 0.42,
  tracks: [
    {
      instrument: 'orgel', gain: 0.15, pan: -0.25, room: 0.25,
      notes: `. . A7@3 . . A7@3? . . | . . A7@3 . . . . . | . . A7@3 . . A7@3? . . | . . A7@3 - - . . . |
              . . D7@3 . . D7@3? . . | . . D7@3 . . . . . | . . A7@3 . . A7@3? . . | . . A7@3 . . . . . |
              . . E7@3 . . E7@3? . . | . . D7@3 . . D7@3? . . | . . A7@3 . . . . . | E7@3 - - - . . . .`,
    },
    {
      instrument: 'gitarre', gain: 0.22, pan: 0.2, room: 0.3,
      notes: `. . E4 G4 A4 - - . | . . C5 A4 G4 - E4 - | A4 - - . . . . . | . . . . G4? A4? C5 - |
              D5 - C5 A4 C5 - - . | . . A4 G4 E4 - G4 - | A4 - - - . . . . | . . E5 D5 C5 A4 G4 A4 |
              B4 - - E4 G4 - B4 - | A4 - F#4 - D4 - . . | E4 G4 A4 - C5 A4 - . | G4 - E4 - . . . . |
              A4 . A4 C5 . A4 - . | E5 - D5 C5 A4 - - . | . . C5 D5 D#5 E5 - . | G5 - E5 D5 C5 A4 - . |
              F#5 - D5 - C5 - A4 - | . . D5 C5 A4 - G4 - | A4 - - - E4? - G4? - | A4 - - . . . . . |
              B4 D5 E5 - G5 - E5 - | D5 - C5 - A4 - F#4 - | A4 - C5 A4 E5 - D5 C5 | B4 - - - . . . .`,
    },
    {
      instrument: 'kontrabass', gain: 0.5, notes: `A2 C#3 E3 F#3 | G3 F#3 E3 C#3 | A2 C#3 E3 F#3 | G3 E3 C#3 A2 | D2 F#2 A2 B2 | C3 B2 A2 F#2 |
              A2 C#3 E3 F#3 | G3 F#3 E3 C#3 | E2 G#2 B2 D3 | D2 F#2 A2 C3 | A2 C#3 E3 C#3 | E2 G#2 B2 E2`,
    },
    { instrument: 'ride', gain: 0.5, notes: 'x . x? x? x . x? x?', pan: 0.3 },
    { instrument: 'snare', gain: 0.2, notes: '. . x . . . x . | . . x . . . x . | . . x . . . x . | . . x . . . x x?', room: 0.2 },
    { instrument: 'kick', gain: 0.36, notes: 'x? . . . x? . . .' },
    { instrument: 'hat', gain: 0.22, notes: '. x . x', pan: -0.3 },
  ],
};

const ERFOLG: SongData = {
  id: 'erfolg', title: 'Maßhaltig!', bpm: 132, bars: 2, swing: 0, loop: false, gain: 0.5,
  tracks: [
    { instrument: 'kalimba', gain: 0.42, room: 0.4, notes: 'G4 C5 E5 G5 - E5 G5 C6! | - - - - . . . .' },
    { instrument: 'epiano', gain: 0.2, room: 0.4, notes: 'C@4 - F@4 - G@4 - - C@4 | - - - - . . . .' },
    { instrument: 'bass', gain: 0.36, notes: 'C3 - F2 - G2 - - C3 | - - - - . . . .' },
    { instrument: 'amboss', gain: 0.5, room: 0.5, notes: '. . . . . . . x! | . . . . . . . .' },
  ],
};

const CRASH: SongData = {
  id: 'crash', title: 'Autsch', bpm: 92, bars: 2, swing: 0, loop: false, gain: 0.5,
  tracks: [
    { instrument: 'epiano', gain: 0.3, room: 0.4, notes: 'Am@3 - G#dim@3 - Gm@3 - F#dim@3 - | Fm@3 - - - . . . .' },
    { instrument: 'bass', gain: 0.42, notes: 'A2 - G#2 - G2 - F#2 - | F2 - - - . . . .' },
    { instrument: 'kick', gain: 0.4, notes: '. . . . . . . . | x . . . . . . .' },
  ],
};

export const SONGS: Readonly<Record<SongId, SongData>> = { titel: TITEL, tag: TAG, nacht: NACHT, fokus: FOKUS, chiptune: CHIPTUNE, blues: BLUES, erfolg: ERFOLG, crash: CRASH };

// ------------------------------------------------------------------ Radio

export type RadioStation = 'lofi' | 'chip' | 'blues' | 'aus';

export interface StationData {
  id: RadioStation;
  label: string;
  /** am Tag und gegen Abend; null = kein Ton */
  day: SongId | null;
  evening: SongId | null;
}

/** In dieser Reihenfolge schaltet das Radio weiter. */
export const STATIONS: readonly StationData[] = [
  { id: 'lofi', label: 'Radio Feierabend (Lo-Fi)', day: 'tag', evening: 'nacht' },
  { id: 'chip', label: 'Welle 8 Bit (Chiptune)', day: 'chiptune', evening: 'chiptune' },
  { id: 'blues', label: 'Werkstatt-Blues', day: 'blues', evening: 'blues' },
  { id: 'aus', label: 'aus', day: null, evening: null },
];

/** Ab dieser Minute des Tages spielt das Abendprogramm */
export const EVENING_FROM = 15 * 60;

export function findStation(id: RadioStation): StationData {
  return STATIONS.find((s) => s.id === id) ?? STATIONS[0]!;
}

export function nextStation(id: RadioStation): StationData {
  return STATIONS[(STATIONS.findIndex((s) => s.id === id) + 1) % STATIONS.length]!;
}

/** Wo man gerade ist */
export type MusicPlace = 'titel' | 'vorspann' | 'werkstatt' | 'maschine' | 'programmieren' | 'feierabend';

/** Welches Stück passt. Im Menü immer die Titelmusik; im Spiel entscheidet das Radio, ob Musik läuft. */
export function songFor(place: MusicPlace, station: RadioStation, minute: number): SongId | null {
  if (place === 'titel') return 'titel';
  if (place === 'vorspann') return 'nacht';
  if (station === 'aus') return null;
  if (place === 'programmieren') return 'fokus';
  if (place === 'feierabend') return 'nacht';
  const s = findStation(station);
  return minute >= EVENING_FROM ? s.evening : s.day;
}
