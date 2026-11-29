import type { Placed, TileRect } from '../core/grid';

/** Einrichtung der Garage (Konzept Abschnitt 13): 10 × 8 Kacheln Boden. */
export const GARAGE = { width: 10, height: 8 } as const;

export type WorkshopObjectId = 'drehmaschine' | 'materiallager' | 'werkbank' | 'buero' | 'werkzeugwagen' | 'versandtisch';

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
];

/** Pflanzen: nur Schmuck, stehen aber im Weg */
export const DECOR_TILES: readonly TileRect[] = [{ x: 9, y: 7, width: 1, height: 1 }];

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
