import * as Phaser from 'phaser';
import { createPixelTexture } from '../art/pixelTexture';
import { ALL_SPRITES } from '../art/sprites';

/**
 * Erste Szene: erzeugt alle Grafiken aus Code und wechselt dann ins Titelbild.
 */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    for (const sprite of ALL_SPRITES) {
      createPixelTexture(this, sprite);
    }
    this.scene.start('Title');
  }
}
