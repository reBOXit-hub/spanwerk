import * as Phaser from 'phaser';
import { audio } from './audio/director';
import { PALETTE } from './art/palette';
import { computeZoom, GAME_HEIGHT, GAME_WIDTH } from './core/scaling';
import { BootScene } from './scenes/BootScene';
import { IntroScene } from './scenes/IntroScene';
import { TestbenchScene } from './scenes/TestbenchScene';
import { TitleScene } from './scenes/TitleScene';
import { WorkshopScene } from './scenes/WorkshopScene';
import { saveOnLeave } from './ui/gameStorage';
import { loadKeyboardLayout } from './ui/keyBindings';
import { startSoundscape } from './ui/soundscape';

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
    zoom: computeZoom(window.innerWidth, window.innerHeight),
  },
  // Ton macht src/audio/ selbst und legt den AudioContext erst beim ersten Klick an.
  // Ohne diese Zeile täte Phaser das schon beim Laden, und der Browser würde warnen.
  audio: { noAudio: true },
  scene: [BootScene, TitleScene, IntroScene, WorkshopScene, TestbenchScene],
});

saveOnLeave();
loadKeyboardLayout();
startSoundscape(game);

// Nur beim Entwickeln: Zugriff aus der Browser-Konsole
if (import.meta.env.DEV) Object.assign(window, { spanwerk: game, spanwerkTon: audio });

// Klangprobe zum Beurteilen der Geräusche: Adresse mit ?klang öffnen
if (new URLSearchParams(window.location.search).has('klang')) void import('./ui/soundLab').then((lab) => lab.openSoundLab());

// Bei Größenänderung des Fensters den Zoom neu berechnen.
window.addEventListener('resize', () => {
  game.scale.setZoom(computeZoom(window.innerWidth, window.innerHeight));
});
