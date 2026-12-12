import type { Placed, TileRect } from '../core/grid';

/** Einrichtung der Garage (Konzept Abschnitt 13): 10 × 8 Kacheln Boden. */
export const GARAGE = { width: 10, height: 8 } as const;

/** Plätze, die es in jeder Werkstatt einmal gibt */
export type FixedObjectId = 'materiallager' | 'werkbank' | 'buero' | 'werkzeugwagen' | 'versandtisch' | 'saege' | 'kaffee' | 'spaene';

/** Drehmaschinen: die erste heißt „drehmaschine“, weitere „drehmaschine-M2“ … */
export type WorkshopObjectId = FixedObjectId | 'drehmaschine' | `drehmaschine-${string}`;

export interface WorkshopObject extends Placed {
  id: WorkshopObjectId;
  label: string;
  /** Was die Taste E hier macht */
  action: string;
  sprite: string;
}

/** Aussehen und Größe der festen Plätze */
export const OBJECT_TEMPLATES: Readonly<Record<FixedObjectId, { label: string; action: string; sprite: string; width: number; height: number }>> = {
  materiallager: { label: 'Materiallager', action: 'Bestand ansehen und sägen', sprite: 'ws-lager', width: 2, height: 1 },
  werkbank: { label: 'Werkbank', action: 'Maschine pflegen', sprite: 'ws-werkbank', width: 2, height: 1 },
  werkzeugwagen: { label: 'Werkzeugwagen', action: 'öffnen', sprite: 'ws-wagen', width: 1, height: 1 },
  buero: { label: 'Büro', action: 'an den PC setzen', sprite: 'ws-buero', width: 2, height: 1 },
  versandtisch: { label: 'Versandtisch', action: 'Aufträge versenden', sprite: 'ws-versand', width: 2, height: 1 },
  saege: { label: 'Bandsäge', action: 'Material sägen', sprite: 'ws-saege', width: 2, height: 1 },
  kaffee: { label: 'Kaffeemaschine', action: 'Kaffee trinken', sprite: 'ws-kaffee', width: 1, height: 1 },
  spaene: { label: 'Spänecontainer', action: 'Späne leeren und Schrott verkaufen', sprite: 'ws-spaene', width: 1, height: 1 },
};

const fixed = (id: FixedObjectId, x: number, y: number): WorkshopObject => {
  const t = OBJECT_TEMPLATES[id];
  return { id, label: t.label, action: t.action, sprite: t.sprite, tiles: { x, y, width: t.width, height: t.height } };
};

/** Die Garage, wie sie am Anfang eingerichtet ist */
export const WORKSHOP_OBJECTS: readonly WorkshopObject[] = [
  fixed('materiallager', 0, 0),
  { id: 'drehmaschine', label: 'Bauer DL 180', action: 'bedienen', sprite: 'ws-drehmaschine', tiles: { x: 3, y: 0, width: 4, height: 2 } },
  fixed('werkbank', 8, 0),
  fixed('werkzeugwagen', 9, 3),
  fixed('buero', 0, 5),
  fixed('versandtisch', 7, 6),
  fixed('saege', 0, 3),
  fixed('kaffee', 2, 0),
  fixed('spaene', 8, 1),
];

/** Schmuck, der im Weg steht */
export interface DecorObject {
  sprite: string;
  tiles: TileRect;
}

export const DECOR: readonly DecorObject[] = [
  { sprite: 'ws-plant', tiles: { x: 9, y: 7, width: 1, height: 1 } },
  { sprite: 'ws-blumen', tiles: { x: 7, y: 0, width: 1, height: 1 } },
  { sprite: 'ws-fass', tiles: { x: 2, y: 3, width: 1, height: 1 } },
  { sprite: 'ws-kisten', tiles: { x: 9, y: 6, width: 1, height: 1 } },
];
export const DECOR_TILES: readonly TileRect[] = DECOR.map((d) => d.tiles);

/** Wo die Katze anfängt */
export const CAT_START = { x: 40, y: 108 } as const;

/** Sprüche an der Kaffeemaschine (Meister Heinz) */
export const COFFEE_TEXTS: readonly string[] = [
  'Heinz: Schwarz wie das Öl im Revolver. So muss das.',
  'Heinz: Früher haben wir den mit der Feile umgerührt.',
  'Heinz: Erst Kaffee, dann Nullpunkt. Nie umgekehrt.',
  'Heinz: Wer misst, misst Mist. Wer Kaffee trinkt, misst genauer.',
];

/** Wo Meister Heinz hereinkommt */
export const HEINZ_START = { x: 88, y: 118 } as const;

/** Wo die Spielfigur anfängt (Fußpunkt in Pixeln) */
export const PLAYER_START = { x: 80, y: 76 } as const;
/** Laufgeschwindigkeit in Pixeln je Sekunde */
export const WALK_SPEED = 62;
/** So nah muss man zum Benutzen stehen (Pixel) */
export const REACH = 8;

