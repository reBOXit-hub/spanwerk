import type { SoundId } from '../data/sounds';

/** Merkzettel: Oberflächen melden hier ein Geräusch an, der Tonmeister (director.ts) spielt es im nächsten Bild. */
const queue: SoundId[] = [];

export function cue(id: SoundId): void {
  if (queue.length < 32) queue.push(id);
}

export function takeCues(): SoundId[] {
  return queue.splice(0);
}
