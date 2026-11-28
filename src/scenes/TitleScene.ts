import * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { TURNING_TOOL } from '../art/sprites';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/scaling';

const FONT = 'monospace';

/**
 * Platzhalter-Titelbild: Schriftzug, ein Pixel-Drehmeißel und
 * „Klicken zum Starten“ (Browser erlauben Ton erst nach dem ersten Klick).
 * Ein Klick öffnet in M1 die DIALOG-T-Testbank.
 */
export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create(): void {
    const centerX = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(PALETTE.night);

    // Boden-Streifen als einfache Werkstatt-Andeutung
    this.add
      .rectangle(0, GAME_HEIGHT - 40, GAME_WIDTH, 40, toColorNumber(PALETTE.woodDark))
      .setOrigin(0, 0);
    this.add
      .rectangle(0, GAME_HEIGHT - 40, GAME_WIDTH, 2, toColorNumber(PALETTE.wood))
      .setOrigin(0, 0);

    this.add
      .text(centerX, 110, 'SPANWERK', {
        fontFamily: FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: PALETTE.warnYellow,
      })
      .setOrigin(0.5);

    this.add
      .text(centerX, 145, 'Die CNC-Werkstatt', {
        fontFamily: FONT,
        fontSize: '12px',
        color: PALETTE.concreteLight,
      })
      .setOrigin(0.5);

    const tool = this.add.image(centerX, 200, TURNING_TOOL.key).setScale(3);
    this.tweens.add({
      targets: tool,
      y: 204,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    const prompt = this.add
      .text(centerX, 265, 'Klicken zum Starten', {
        fontFamily: FONT,
        fontSize: '12px',
        color: PALETTE.white,
      })
      .setOrigin(0.5);
    this.tweens.add({ targets: prompt, alpha: 0.2, duration: 600, yoyo: true, repeat: -1 });

    this.add
      .text(GAME_WIDTH - 6, GAME_HEIGHT - 6, 'M1 · v0.1.0', {
        fontFamily: FONT,
        fontSize: '8px',
        color: PALETTE.woodLight,
      })
      .setOrigin(1, 1);

    this.input.once('pointerdown', () => {
      // M1: Die Werkstatt fehlt noch, darum geht es direkt zur Steuerung (Testbank)
      this.scene.start('Testbench');
    });
  }
}
