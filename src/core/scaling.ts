/**
 * Interne Bildgröße des Spiels (Konzept Abschnitt 16).
 * Alles wird in dieser Auflösung gezeichnet und dann ganzzahlig hochskaliert.
 */
export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

/**
 * Berechnet den größten ganzzahligen Zoom (×1, ×2, ×3 …), bei dem das Spiel
 * noch komplett in den verfügbaren Platz passt. Ganzzahlig, damit Pixel scharf
 * bleiben und nicht unterschiedlich breit werden.
 *
 * Der Zoom ist nie kleiner als 1, auch wenn das Fenster winzig ist.
 */
export function computeIntegerZoom(
  availableWidth: number,
  availableHeight: number,
  gameWidth: number = GAME_WIDTH,
  gameHeight: number = GAME_HEIGHT,
): number {
  if (!Number.isFinite(availableWidth) || !Number.isFinite(availableHeight)) {
    return 1;
  }
  const zoomX = Math.floor(availableWidth / gameWidth);
  const zoomY = Math.floor(availableHeight / gameHeight);
  return Math.max(1, Math.min(zoomX, zoomY));
}
