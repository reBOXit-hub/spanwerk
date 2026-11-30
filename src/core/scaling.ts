/**
 * Interne Bildgröße des Spiels (Konzept Abschnitt 16).
 * Alles wird in dieser Auflösung gezeichnet und dann auf das Fenster hochskaliert.
 */
export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

/** Kleiner wird das Bild nie, auch wenn das Fenster winzig ist. */
const MIN_ZOOM = 0.5;

/**
 * Größter Zoom, bei dem das ganze Spielbild ins Fenster passt. Das Seitenverhältnis 16:9 bleibt;
 * an mindestens zwei gegenüberliegenden Rändern füllt das Bild das Fenster ganz aus.
 */
export function computeZoom(
  availableWidth: number,
  availableHeight: number,
  gameWidth: number = GAME_WIDTH,
  gameHeight: number = GAME_HEIGHT,
): number {
  if (!Number.isFinite(availableWidth) || !Number.isFinite(availableHeight)) return 1;
  return Math.max(MIN_ZOOM, Math.min(availableWidth / gameWidth, availableHeight / gameHeight));
}
