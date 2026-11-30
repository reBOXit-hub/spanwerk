import { actionFor, keyName, keysOf, keyToken, type KeyActionId, type KeyArea } from '../core/keys';
import { settings } from './settingsStore';

/** Verbindet die Tastenbelegung mit Tastaturereignissen und Texten. */

let layout: ReadonlyMap<string, string> | null = null;

/** Beschriftung der Tasten vom Browser holen, wenn er sie kennt (sonst gilt die deutsche Tastatur) */
export function loadKeyboardLayout(): void {
  const keyboard = (navigator as Navigator & { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>> } }).keyboard;
  keyboard?.getLayoutMap?.().then((map) => {
    layout = map;
  }).catch(() => undefined);
}

export function keyAction(event: KeyboardEvent, area: KeyArea): KeyActionId | null {
  return actionFor(settings.keys, area, keyToken(event));
}

export function tokenName(token: string): string {
  return keyName(token, layout);
}

/** Erste Taste einer Aktion zum Anzeigen; „–“ = keine belegt */
export function actionKey(id: KeyActionId): string {
  const token = keysOf(settings.keys, id)[0];
  return token === undefined ? '–' : tokenName(token);
}

/** Ersetzt {benutzen} & Co. in Texten durch die belegte Taste */
export function fillKeys(text: string): string {
  return text.replace(/\{([a-z0-9-]+)\}/g, (_, id: string) => actionKey(id as KeyActionId));
}

/** Softkey-Nummer 0 … 7 einer Taste an der Maschine */
export function softkeyIndex(event: KeyboardEvent): number | null {
  const id = keyAction(event, 'maschine');
  const n = id ? /^m-soft(\d)$/.exec(id)?.[1] : undefined;
  return n === undefined ? null : Number(n) - 1;
}
