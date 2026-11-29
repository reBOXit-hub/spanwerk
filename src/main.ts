import * as Phaser from 'phaser';
import { PALETTE } from './art/palette';
import { computeIntegerZoom, GAME_HEIGHT, GAME_WIDTH } from './core/scaling';
import { BootScene } from './scenes/BootScene';
import { TestbenchScene } from './scenes/TestbenchScene';
import { TitleScene } from './scenes/TitleScene';
import { WorkshopScene } from './scenes/WorkshopScene';

const parent = document.getElementById('game');
if (!parent) {
  throw new Error('Element #game fehlt in index.html');
}

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent,
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  backgroundColor: PALETTE.night,
  // Pixel-Art-Modus: kein Weichzeichnen beim Hochskalieren
  pixelArt: true,
  scale: {
    mode: Phaser.Scale.NONE,
    zoom: computeIntegerZoom(window.innerWidth, window.innerHeight),
  },
  // Noch keine Sounds (kommen in M6). Ohne diese Zeile legt Phaser schon beim
  // Laden einen AudioContext an, und der Browser warnt, weil noch niemand geklickt hat.
  // In M6 erzeugt src/audio/ den AudioContext selbst beim ersten Klick.
  audio: { noAudio: true },
  scene: [BootScene, TitleScene, WorkshopScene, TestbenchScene],
});

// Bei Größenänderung des Fensters den ganzzahligen Zoom neu berechnen.
window.addEventListener('resize', () => {
  game.scale.setZoom(computeIntegerZoom(window.innerWidth, window.innerHeight));
});
