import { describe, expect, it } from 'vitest';
import { actionFor, bindKey, canBind, KEY_ACTIONS, keyName, keysOf, keyToken, parseBindings, unbound, type KeyArea } from '../src/core/keys';
import { parseSettings } from '../src/core/settings';

describe('Tastenbelegung', () => {
  it('hat in jedem Bereich eindeutige Vorgaben', () => {
    for (const area of ['werkstatt', 'maschine'] as KeyArea[]) {
      const keys = KEY_ACTIONS.filter((a) => a.area === area).flatMap((a) => a.keys);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.every(canBind)).toBe(true);
    }
  });

  it('trennt Werkstatt und Maschine: dieselbe Taste tut dort Verschiedenes', () => {
    expect(actionFor({}, 'werkstatt', 'ArrowUp')).toBe('hoch');
    expect(actionFor({}, 'maschine', 'ArrowUp')).toBe('m-plusx');
    const { bindings, taken } = bindKey({}, 'm-ncstart', 0, 'KeyW');
    expect(taken).toBeNull();
    expect(actionFor(bindings, 'maschine', 'KeyW')).toBe('m-ncstart');
    expect(actionFor(bindings, 'werkstatt', 'KeyW')).toBe('hoch');
  });

  it('nimmt die Taste der Aktion weg, der sie im selben Bereich gehörte', () => {
    const { bindings, taken } = bindKey({}, 'benutzen', 0, 'Space');
    expect(taken).toBe('pause');
    expect(keysOf(bindings, 'pause')).toEqual([]);
    expect(unbound(bindings, 'werkstatt')).toEqual(['pause']);
    expect(keysOf(bindings, 'benutzen')).toEqual(['Space', 'Enter']);
  });

  it('leert einen Platz und füllt den zweiten', () => {
    const empty = bindKey({}, 'hoch', 1, null).bindings;
    expect(keysOf(empty, 'hoch')).toEqual(['KeyW']);
    expect(keysOf(bindKey(empty, 'hoch', 1, 'KeyI').bindings, 'hoch')).toEqual(['KeyW', 'KeyI']);
  });

  it('erkennt + und − auf jeder Tastatur und auf dem Ziffernblock', () => {
    expect(keyToken({ code: 'BracketRight', key: '+' })).toBe('Plus');
    expect(keyToken({ code: 'NumpadSubtract', key: '-' })).toBe('Minus');
    expect(keyToken({ code: 'Numpad3', key: '3' })).toBe('Digit3');
    expect(keyToken({ code: 'Digit3', key: '§' })).toBe('Digit3');
  });

  it('benennt Tasten nach der Belegung, sonst nach der deutschen Tastatur', () => {
    expect(keyName('KeyZ')).toBe('Y');
    expect(keyName('KeyZ', new Map([['KeyZ', 'z']]))).toBe('Z');
    expect(keyName('Space')).toBe('Leertaste');
    expect(keyName('Digit4')).toBe('4');
  });

  it('liest nur brauchbare Belegungen ein und behält sie in den Einstellungen', () => {
    expect(parseBindings({ hoch: ['KeyI', 'Escape', 7], quatsch: ['KeyX'] })).toEqual({ hoch: ['KeyI'] });
    expect(parseSettings({ keys: { benutzen: ['KeyF'] } }).keys).toEqual({ benutzen: ['KeyF'] });
    expect(parseSettings(null).keys).toEqual({});
  });
});
