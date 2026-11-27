import * as Phaser from 'phaser';
import { PALETTE } from './art/palette';
import { computeIntegerZoom, GAME_HEIGHT, GAME_WIDTH } from './core/scaling';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';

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
  scene: [BootScene, TitleScene],
});

// Bei Größenänderung des Fensters den ganzzahligen Zoom neu berechnen.
window.addEventListener('resize', () => {
  game.scale.setZoom(computeIntegerZoom(window.innerWidth, window.innerHeight));
});
