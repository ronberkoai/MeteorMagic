import Phaser from 'phaser';
import type { Player } from './Player';

/**
 * Shadow Twin: a dark copy of the hero that follows a step behind and shoots shadow bolts at enemies.
 * It can be left standing on a spot (to hold down a pressure plate) and called back.
 */
export class ShadowTwin {
  readonly sprite: Phaser.GameObjects.Sprite;
  planted = false;
  /** Feet position. */
  x: number;
  feetY: number;
  private boltCd = 600;
  private t = 0;

  constructor(private scene: Phaser.Scene, x: number, feetY: number) {
    this.x = x;
    this.feetY = feetY;
    this.sprite = scene.add.sprite(x, feetY, 'hero', 0).setOrigin(0.5, 1).setDepth(19).setTint(0x4a2a8a).setAlpha(0);
    scene.tweens.add({ targets: this.sprite, alpha: 0.85, duration: 250 });
    this.sprite.play('hero-idle');
  }

  plant(x: number, feetY: number) {
    this.planted = true;
    this.x = x;
    this.feetY = feetY;
  }

  follow() {
    this.planted = false;
  }

  /** Returns true when it is time to shoot. */
  update(dt: number, player: Player): boolean {
    this.t += dt;
    if (!this.planted) {
      const tx = player.x - player.facing * 34;
      const ty = player.arcade.bottom;
      const k = Math.min(1, dt / 120);
      this.x += (tx - this.x) * k;
      this.feetY += (ty - this.feetY) * k;
      this.sprite.setFlipX(player.facing < 0);
      const key = player.sprite.anims.currentAnim?.key;
      if (key && this.sprite.anims.currentAnim?.key !== key) this.sprite.play(key);
    } else if (this.sprite.anims.currentAnim?.key !== 'hero-idle') this.sprite.play('hero-idle');
    this.sprite.setPosition(this.x, this.feetY + 1 + (this.planted ? 0 : Math.sin(this.t * 0.006) * 2));
    this.boltCd -= dt;
    return this.boltCd <= 0;
  }

  resetBolt(ms: number) {
    this.boltCd = ms;
  }

  get centerY() {
    return this.feetY - 22;
  }

  destroy(fade = true) {
    if (!fade) {
      this.sprite.destroy();
      return;
    }
    this.scene.tweens.add({ targets: this.sprite, alpha: 0, duration: 300, onComplete: () => this.sprite.destroy() });
  }
}
