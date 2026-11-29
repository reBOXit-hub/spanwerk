import type { Placed, TileRect } from '../core/grid';

/** Einrichtung der Garage (Konzept Abschnitt 13): 10 × 8 Kacheln Boden. */
export const GARAGE = { width: 10, height: 8 } as const;

export type WorkshopObjectId = 'drehmaschine' | 'materiallager' | 'werkbank' | 'buero' | 'werkzeugwagen' | 'versandtisch' | 'saege' | 'kaffee';

export interface WorkshopObject extends Placed {
  id: WorkshopObjectId;
  label: string;
  /** Was die Taste E hier macht */
  action: string;
  sprite: string;
}

export const WORKSHOP_OBJECTS: readonly WorkshopObject[] = [
  { id: 'materiallager', label: 'Materiallager', action: 'Bestand ansehen und sägen', sprite: 'ws-lager', tiles: { x: 0, y: 0, width: 2, height: 1 } },
  { id: 'drehmaschine', label: 'Bauer DL 180', action: 'bedienen', sprite: 'ws-drehmaschine', tiles: { x: 3, y: 0, width: 4, height: 2 } },
  { id: 'werkbank', label: 'Werkbank', action: 'benutzen', sprite: 'ws-werkbank', tiles: { x: 8, y: 0, width: 2, height: 1 } },
  { id: 'werkzeugwagen', label: 'Werkzeugwagen', action: 'öffnen', sprite: 'ws-wagen', tiles: { x: 9, y: 3, width: 1, height: 1 } },
  { id: 'buero', label: 'Büro', action: 'an den PC setzen', sprite: 'ws-buero', tiles: { x: 0, y: 5, width: 2, height: 1 } },
  { id: 'versandtisch', label: 'Versandtisch', action: 'benutzen', sprite: 'ws-versand', tiles: { x: 7, y: 6, width: 2, height: 1 } },
  { id: 'saege', label: 'Bandsäge', action: 'Material sägen', sprite: 'ws-saege', tiles: { x: 0, y: 3, width: 2, height: 1 } },
  { id: 'kaffee', label: 'Kaffeemaschine', action: 'Kaffee trinken', sprite: 'ws-kaffee', tiles: { x: 2, y: 0, width: 1, height: 1 } },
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
  { sprite: 'ws-spaene', tiles: { x: 8, y: 1, width: 1, height: 1 } },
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

/** Wo die Spielfigur anfängt (Fußpunkt in Pixeln) */
export const PLAYER_START = { x: 80, y: 76 } as const;
/** Laufgeschwindigkeit in Pixeln je Sekunde */
export const WALK_SPEED = 62;
/** So nah muss man zum Benutzen stehen (Pixel) */
export const REACH = 8;

/** Was an den Plätzen zu tun ist, solange ihr Bauschritt noch fehlt */
export const PLACE_TEXTS: Readonly<Record<'werkbank' | 'versandtisch', string>> = {
  werkbank: 'Hier füllst du später Kühlschmierstoff nach und wartest die Maschine.',
  versandtisch: 'Hier verpackst und versendest du später fertige Aufträge.',
};
