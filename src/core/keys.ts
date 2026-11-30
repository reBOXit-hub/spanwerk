/**
 * Tastenbelegung (Konzept Abschnitt 19): Werkstatt und Maschine sind streng getrennt, dieselbe Taste
 * darf in beiden Bereichen etwas anderes tun. Reines TypeScript; gespeichert wird in den Einstellungen.
 */

export type KeyArea = 'werkstatt' | 'maschine';

export interface KeyAction {
  id: string;
  area: KeyArea;
  label: string;
  /** Vorgabe, höchstens zwei Tasten */
  keys: readonly string[];
}

const LIST = [
  ['hoch', 'werkstatt', 'nach oben laufen', ['KeyW', 'ArrowUp']],
  ['runter', 'werkstatt', 'nach unten laufen', ['KeyS', 'ArrowDown']],
  ['links', 'werkstatt', 'nach links laufen', ['KeyA', 'ArrowLeft']],
  ['rechts', 'werkstatt', 'nach rechts laufen', ['KeyD', 'ArrowRight']],
  ['benutzen', 'werkstatt', 'benutzen und ansprechen', ['KeyE', 'Enter']],
  ['pause', 'werkstatt', 'Zeit anhalten und fortsetzen', ['Space']],
  ['tempo1', 'werkstatt', 'Zeit 1×', ['Digit1']],
  ['tempo2', 'werkstatt', 'Zeit 2×', ['Digit2']],
  ['tempo4', 'werkstatt', 'Zeit 4×', ['Digit3']],
  ['radio', 'werkstatt', 'Radio: nächster Sender', ['KeyR']],
  ['heinz', 'werkstatt', 'Heinz’ Hinweis ein- und ausklappen', ['KeyH']],
  ['m-plusx', 'maschine', 'Achse +X (JOG)', ['ArrowUp']],
  ['m-minusx', 'maschine', 'Achse −X (JOG)', ['ArrowDown']],
  ['m-plusz', 'maschine', 'Achse +Z (JOG)', ['ArrowRight']],
  ['m-minusz', 'maschine', 'Achse −Z (JOG)', ['ArrowLeft']],
  ['m-radplus', 'maschine', 'Handrad plus', ['Plus']],
  ['m-radminus', 'maschine', 'Handrad minus', ['Minus']],
  ['m-ncstart', 'maschine', 'NC-Start', ['Enter']],
  ['m-ncstopp', 'maschine', 'NC-Stopp', ['Space']],
  ['m-reset', 'maschine', 'Reset', ['Backspace']],
  ['m-tuer', 'maschine', 'Tür auf und zu', ['KeyT']],
  ['m-jog', 'maschine', 'Bedientaste JOG', ['KeyJ']],
  ['m-auto', 'maschine', 'Bedientaste AUTO', ['KeyA']],
  ['m-einzelsatz', 'maschine', 'Bedientaste 1S', ['KeyS']],
  ['m-pm', 'maschine', 'Bedientaste PM', ['KeyM']],
  ['m-prg', 'maschine', 'Bedientaste PRG', ['KeyP']],
  ['m-ofs', 'maschine', 'Bedientaste OFS', ['KeyO']],
  ['m-soft1', 'maschine', 'Softkey 1', ['Digit1']],
  ['m-soft2', 'maschine', 'Softkey 2', ['Digit2']],
  ['m-soft3', 'maschine', 'Softkey 3', ['Digit3']],
  ['m-soft4', 'maschine', 'Softkey 4', ['Digit4']],
  ['m-soft5', 'maschine', 'Softkey 5', ['Digit5']],
  ['m-soft6', 'maschine', 'Softkey 6', ['Digit6']],
  ['m-soft7', 'maschine', 'Softkey 7', ['Digit7']],
  ['m-soft8', 'maschine', 'Softkey 8', ['Digit8']],
  ['m-heinz', 'maschine', 'Heinz’ Hinweis ein- und ausklappen', ['KeyH']],
] as const;

export type KeyActionId = (typeof LIST)[number][0];

export const KEY_ACTIONS: readonly (KeyAction & { id: KeyActionId })[] = LIST.map(([id, area, label, keys]) => ({ id, area, label, keys }));

/** Tasten je Aktion; fehlt eine Aktion, gilt ihre Vorgabe */
export type KeyBindings = Partial<Record<KeyActionId, string[]>>;

/** Diese Tasten lassen sich nicht belegen, sie gehören dem Spiel oder dem Browser. */
const RESERVED: ReadonlySet<string> = new Set(['', 'Escape', 'Tab', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', 'F11', 'F12']);

export const MAX_KEYS = 2;

/** Name einer Taste, unabhängig von Umschalt; + und − gelten auf jeder Tastatur und auf dem Ziffernblock. */
export function keyToken(event: { code: string; key: string }): string {
  if (event.key === '+') return 'Plus';
  if (event.key === '-') return 'Minus';
  const digit = /^Numpad(\d)$/.exec(event.code)?.[1];
  if (digit !== undefined) return `Digit${digit}`;
  return event.code === 'NumpadEnter' ? 'Enter' : event.code;
}

export function canBind(token: string): boolean {
  return !RESERVED.has(token);
}

export function keysOf(bindings: KeyBindings, id: KeyActionId): readonly string[] {
  return bindings[id] ?? KEY_ACTIONS.find((a) => a.id === id)?.keys ?? [];
}

/** Aktion dieser Taste im Bereich; null = nicht belegt */
export function actionFor(bindings: KeyBindings, area: KeyArea, token: string): KeyActionId | null {
  return KEY_ACTIONS.find((a) => a.area === area && keysOf(bindings, a.id).includes(token))?.id ?? null;
}

/**
 * Taste auf einen der beiden Plätze legen (index 0 oder 1). Im selben Bereich verliert die Aktion,
 * der sie vorher gehörte, diese Taste. token = null leert den Platz.
 */
export function bindKey(bindings: KeyBindings, id: KeyActionId, index: number, token: string | null): { bindings: KeyBindings; taken: KeyActionId | null } {
  const next: KeyBindings = { ...bindings };
  const area = KEY_ACTIONS.find((a) => a.id === id)!.area;
  let taken: KeyActionId | null = null;
  if (token !== null) {
    for (const action of KEY_ACTIONS) {
      if (action.area !== area || action.id === id) continue;
      const keys = keysOf(next, action.id);
      if (!keys.includes(token)) continue;
      taken = action.id;
      next[action.id] = keys.filter((k) => k !== token);
    }
  }
  const own = [...keysOf(next, id)];
  if (token === null) own.splice(index, 1);
  else own[Math.min(index, own.length)] = token;
  next[id] = [...new Set(own)].slice(0, MAX_KEYS);
  return { bindings: next, taken };
}

/** Aktionen eines Bereichs ohne Taste */
export function unbound(bindings: KeyBindings, area: KeyArea): KeyActionId[] {
  return KEY_ACTIONS.filter((a) => a.area === area && keysOf(bindings, a.id).length === 0).map((a) => a.id);
}

const NAMES: Readonly<Record<string, string>> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Leertaste', Enter: 'Enter', Backspace: 'Rücktaste', Delete: 'Entf', Insert: 'Einfg',
  Home: 'Pos1', End: 'Ende', PageUp: 'Bild ↑', PageDown: 'Bild ↓', Plus: '+', Minus: '−', Comma: ',', Period: '.', Backquote: '^', IntlBackslash: '<', Backslash: '#',
  BracketLeft: 'Ü', Semicolon: 'Ö', Quote: 'Ä', Equal: '´', NumpadDecimal: 'Num ,', NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷',
};

/** Beschriftung einer Taste; layout = Zeichen laut Tastaturbelegung des Browsers, sonst gilt die deutsche */
export function keyName(token: string, layout?: ReadonlyMap<string, string> | null): string {
  if (token === 'Plus' || token === 'Minus') return NAMES[token]!;
  const printed = layout?.get(token);
  if (printed && printed.trim() !== '') return printed.toUpperCase();
  if (token === 'KeyY') return 'Z';
  if (token === 'KeyZ') return 'Y';
  return NAMES[token] ?? token.replace(/^Key|^Digit/, '');
}

export function parseBindings(value: unknown): KeyBindings {
  if (typeof value !== 'object' || value === null) return {};
  const source = value as Record<string, unknown>;
  const result: KeyBindings = {};
  for (const action of KEY_ACTIONS) {
    const keys = source[action.id];
    if (!Array.isArray(keys)) continue;
    result[action.id] = keys.filter((k): k is string => typeof k === 'string' && canBind(k)).slice(0, MAX_KEYS);
  }
  return result;
}
