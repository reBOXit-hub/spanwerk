import type { MachineSession } from '../cnc/machineSession';

/** Signalleuchte (Konzept Abschnitt 12): grün läuft, gelb wartet auf dich, rot Störung */
export type MachineLamp = 'aus' | 'gruen' | 'gelb' | 'rot';

export interface MachineStatus {
  lamp: MachineLamp;
  text: string;
  /** Fortschritt des laufenden Programms 0 … 1, null = keins */
  progress: number | null;
}

export function machineStatus(s: MachineSession): MachineStatus {
  if (s.crash) return { lamp: 'rot', text: 'Crash', progress: null };
  if (s.emergency) return { lamp: 'rot', text: 'Not-Aus', progress: null };
  if (s.upkeep.broken) return { lamp: 'rot', text: 'Störung', progress: null };
  if (s.feeding && s.series.on) return { lamp: 'gruen', text: 'Stange nachschieben', progress: null };
  const run = s.run;
  if (run?.state === 'laeuft') {
    const progress = run.progressShare;
    return s.override > 0 ? { lamp: 'gruen', text: 'läuft', progress } : { lamp: 'gelb', text: 'Vorschub 0 %', progress };
  }
  if (run?.state === 'halt' || run?.state === 'stopp') return { lamp: 'gelb', text: 'angehalten', progress: run.progressShare };
  if (s.fallen || (s.clamp?.finished && !s.clamp.remainder)) return { lamp: 'gelb', text: 'Teil fertig', progress: null };
  if (s.inspection) return { lamp: 'gelb', text: 'Teil messen', progress: null };
  if (s.clamp?.remainder) return { lamp: 'gelb', text: 'neu spannen', progress: null };
  if (s.chipsFull) return { lamp: 'gelb', text: 'Spänewanne voll', progress: null };
  if (s.clamp) return { lamp: 'gelb', text: s.released ? 'bereit' : 'einrichten', progress: null };
  return { lamp: 'aus', text: '', progress: null };
}
