import * as Phaser from 'phaser';
import { PALETTE, toColorNumber } from '../art/palette';
import { TURNING_TOOL } from '../art/sprites';
import { GAME_HEIGHT, GAME_WIDTH } from '../core/scaling';
import { DISPLAY } from '../ui/theme';
import { loadSave, startGame } from '../ui/gameStorage';

/**
 * Platzhalter-Titelbild: Schriftzug, ein Pixel-Drehmeißel und
 * „Klicken zum Starten“ (Browser erlauben Ton erst nach dem ersten Klick).
 * Gibt es einen Spielstand, kann man fortsetzen oder neu anfangen.
 */
const FONT = 'monospace';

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
        fontFamily: DISPLAY,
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

    const save = loadSave();
    const prompt = this.add
      .text(centerX, 258, save ? `Fortsetzen (Tag ${save.day})` : 'Klicken zum Starten', {
        fontFamily: FONT,
        fontSize: '12px',
        color: PALETTE.white,
      })
      .setOrigin(0.5);
    this.tweens.add({ targets: prompt, alpha: 0.2, duration: 600, yoyo: true, repeat: -1 });

    this.add
      .text(GAME_WIDTH - 6, GAME_HEIGHT - 6, 'M4 · v0.1.0', {
        fontFamily: FONT,
        fontSize: '8px',
        color: PALETTE.woodLight,
      })
      .setOrigin(1, 1);

    if (!save) {
      this.input.once('pointerdown', () => this.begin(true));
      return;
    }
    prompt.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.begin(false));
    const fresh = this.add
      .text(centerX, 284, 'Neues Spiel', { fontFamily: FONT, fontSize: '10px', color: PALETTE.concreteLight })
      .setOrigin(0.5)
      .setInteractive({ useHandCursor: true });
    let sure = false;
    fresh.on('pointerdown', () => {
      if (sure) {
        this.begin(true);
        return;
      }
      sure = true;
      fresh.setText('Spielstand überschreiben? Noch einmal klicken').setColor(PALETTE.alarm);
    });
  }

  private begin(fresh: boolean): void {
    this.input.setDefaultCursor('default');
    this.registry.set('game', startGame(fresh));
    this.scene.start('Workshop');
  }
}
