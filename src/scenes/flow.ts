import type * as Phaser from 'phaser';
import type { Game, NewGameSetup } from '../core/game';
import type { SaveData } from '../core/save';
import { closeGame, loadGame, newGame, saveGame } from '../ui/gameStorage';
import { endPlay, startPlay } from '../ui/playSession';

/** Wechsel zwischen Hauptmenü, Startsequenz und Spiel. */

function enter(phaser: Phaser.Game, state: Game): void {
  const parent = phaser.canvas.parentElement;
  if (!parent) throw new Error('Canvas hat kein Elternelement.');
  for (const key of ['Title', 'Intro', 'Testbench', 'Workshop']) phaser.scene.stop(key);
  phaser.registry.set('game', state);
  startPlay(state, parent, {
    toTitle: () => toTitle(phaser),
    load: (save) => void loadInto(phaser, save),
    layout: () => ({ left: phaser.canvas.offsetLeft, top: phaser.canvas.offsetTop, zoom: phaser.scale.zoom }),
  });
  phaser.scene.start('Workshop');
}

export async function startNewInto(phaser: Phaser.Game, setup: NewGameSetup): Promise<void> {
  const state = await newGame(setup);
  endPlay();
  for (const key of ['Title', 'Testbench', 'Workshop']) phaser.scene.stop(key);
  phaser.registry.set('game', state);
  // die Startsequenz gehört zu jedem neuen Spiel, überspringen geht immer
  phaser.scene.start('Intro');
}

/** Startsequenz zu Ende */
export function afterIntro(phaser: Phaser.Game, state: Game): void {
  state.tutorial.intro = true;
  saveGame(state);
  enter(phaser, state);
}

export async function loadInto(phaser: Phaser.Game, save: SaveData): Promise<void> {
  endPlay();
  const state = await loadGame(save);
  // schon beim Vorspann aufgehört: dann beginnt es noch einmal damit
  if (save.tutorial && !save.tutorial.intro && save.playSeconds === 0) {
    for (const key of ['Title', 'Testbench', 'Workshop']) phaser.scene.stop(key);
    phaser.registry.set('game', state);
    phaser.scene.start('Intro');
    return;
  }
  enter(phaser, state);
}

export function toTitle(phaser: Phaser.Game): void {
  closeGame();
  endPlay();
  for (const key of ['Intro', 'Testbench', 'Workshop']) phaser.scene.stop(key);
  phaser.scene.start('Title');
}
