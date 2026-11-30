import Phaser from 'phaser';
import { BossBrain, DamageSource } from '../../logic/BossBrain';
import type { BossKind } from '../../logic/roomParser';
import { ONEWAY, SOLID, tileAt } from '../../logic/roomParser';
import { TILE, TUNING } from '../../shared/tuning';
import type { EnemyHost } from './Enemies';

/**
 * Bosses: the Phaser side (movement, art, attacks). What hurts them, their health and their attack loop
 * live in the pure BossBrain (src/logic/BossBrain.ts), which is unit-tested.
 */
export interface BossHost extends EnemyHost {
  spawnArrow(x: number, y: number, vx: number, vy: number, key?: string): void;
  spawnShade(x: number, y: number): void;
  shake(ms: number, intensity: number): void;
  /** Is this point inside a Skylight beam? */
  isLit(x: number, y: number): boolean;
  /** Dim or restore the room's lights (Meteor Machine, last phase). */
  setRoomDark(dark: boolean): void;
  /** Hurt the hero if they are within this rectangle. */
  hurtArea(x: number, y: number, w: number, h: number, fromX: number): void;
}

export abstract class Boss {
  readonly brain: BossBrain;
  /** The object the hero, fireballs and shadow bolts collide with. */
  abstract readonly hitbox: Phaser.Physics.Arcade.Sprite | Phaser.Physics.Arcade.Image;
  dir: 1 | -1 = -1;
  protected flashMs = 0;
  private lastPhase = 0;
  onStateChange?: (state: string) => void;

  constructor(
    protected scene: Phaser.Scene,
    protected host: BossHost,
    kind: BossKind,
  ) {
    this.brain = new BossBrain(kind);
  }

  get x() {
    return this.hitbox.x;
  }
  get y() {
    return this.hitbox.y;
  }
  get dead() {
    return this.brain.dead;
  }
  get state() {
    return this.brain.state;
  }
  /** Touching the boss hurts the hero right now. */
  abstract get harmful(): boolean;

  update(dt: number) {
    if (this.dead) return;
    const changed = this.brain.update(dt);
    if (changed) {
      this.enter(changed);
      this.onStateChange?.(changed);
    }
    this.think(dt);
    if (this.flashMs > 0) {
      this.flashMs -= dt;
      this.tintTargets().forEach((t) => t.setTintFill(0xffffff));
      if (this.flashMs <= 0) this.tintTargets().forEach((t) => this.restoreTint(t));
    }
  }

  protected abstract enter(state: string): void;
  protected abstract think(dt: number): void;
  protected tintTargets(): (Phaser.GameObjects.Sprite | Phaser.GameObjects.Image)[] {
    return [this.hitbox];
  }
  protected restoreTint(t: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image) {
    t.clearTint();
  }

  /** Apply a hit from `source` arriving from `fromX`. Returns damage dealt (0 = blocked or immune). */
  hit(source: DamageSource, fromX: number): number {
    const fromBehind = Math.sign(fromX - this.x) !== this.dir;
    const dmg = this.brain.hit(source, { fromBehind, lit: this.host.isLit(this.x, this.y) });
    if (dmg > 0) {
      this.flashMs = 90;
      if (this.brain.phase !== this.lastPhase) {
        this.lastPhase = this.brain.phase;
        this.enter(this.brain.state);
        this.onPhase?.(this.brain.phase);
      }
    }
    return dmg;
  }

  /** End the current attack early (a wall slam, Titan tearing off armour). */
  forceState(name: string) {
    if (this.brain.interrupt(name)) this.enter(this.brain.state);
  }

  onPhase?(phase: number): void;

  /** Cosmetic death; the scene handles rewards. */
  die() {
    this.scene.tweens.add({ targets: this.tintTargets(), alpha: 0, duration: 900, onComplete: () => this.destroy() });
    (this.hitbox.body as Phaser.Physics.Arcade.Body).enable = false;
  }

  destroy() {
    this.tintTargets().forEach((t) => t.destroy());
  }
}

// ------------------------------------------------------------------ Ash Warlord

export class Warlord extends Boss {
  readonly hitbox: Phaser.Physics.Arcade.Sprite;
  private landed = true;

  constructor(scene: Phaser.Scene, host: BossHost, x: number, y: number) {
    super(scene, host, 'warlord');
    this.hitbox = scene.physics.add.sprite(x, y - 30, 'brute', 0).setScale(1.7).setDepth(18);
    const b = this.body;
    b.setSize(30, 48).setOffset(9, 8);
    b.setMaxVelocityY(TUNING.player.maxFall);
    this.hitbox.setTint(0xffa58a);
    this.hitbox.play('brute-walk');
  }

  get body() {
    return this.hitbox.body as Phaser.Physics.Arcade.Body;
  }

  get harmful() {
    return this.state !== 'stunned';
  }

  protected restoreTint(t: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image) {
    t.setTint(0xffa58a);
  }

  private canWalk(dir: number) {
    const b = this.body;
    const aheadX = dir > 0 ? b.right + 6 : b.left - 6;
    const room = this.host.room;
    if (aheadX <= 2 || aheadX >= room.width * TILE - 2) return false;
    const tx = Math.floor(aheadX / TILE);
    const below = tileAt(room, tx, Math.floor((b.bottom + 4) / TILE));
    const wall = tileAt(room, tx, Math.floor((b.bottom - 10) / TILE)) === SOLID || this.host.isBlockedTile(tx, Math.floor((b.bottom - 10) / TILE));
    return (below === SOLID || below === ONEWAY) && !wall;
  }

  protected enter(state: string) {
    const p = this.host.playerPos();
    const b = this.body;
    if (state === 'windup') {
      this.dir = p.x > this.x ? 1 : -1;
      b.setVelocityX(0);
      this.hitbox.play('brute-windup');
    } else if (state === 'charge') {
      this.hitbox.play('brute-charge');
    } else if (state === 'stunned') {
      b.setVelocityX(0);
      this.hitbox.play('brute-stunned');
      this.host.shake(260, 0.012);
    } else if (state === 'leap') {
      this.dir = p.x > this.x ? 1 : -1;
      b.setVelocity(Phaser.Math.Clamp((p.x - this.x) * 1.1, -320, 320), -620);
      this.landed = false;
      this.hitbox.play('brute-windup');
    } else {
      this.hitbox.play('brute-walk');
    }
  }

  protected think() {
    const b = this.body;
    const p = this.host.playerPos();
    switch (this.state) {
      case 'stalk': {
        this.dir = p.x > this.x ? 1 : -1;
        const speed = this.brain.phase ? 120 : 85;
        b.setVelocityX(Math.abs(p.x - this.x) > 30 && this.canWalk(this.dir) ? this.dir * speed : 0);
        break;
      }
      case 'windup':
        b.setVelocityX(0);
        this.hitbox.x += Math.sin(this.scene.time.now * 0.2) * 0.8;
        break;
      case 'charge':
        if (!this.canWalk(this.dir)) {
          b.setVelocityX(0);
          this.forceState('stunned');
        } else b.setVelocityX(this.dir * (this.brain.phase ? 420 : 360));
        break;
      case 'leap':
        if (!this.landed && b.blocked.down && b.velocity.y >= 0) {
          this.landed = true;
          b.setVelocityX(0);
          this.host.shake(300, 0.012);
          // shockwave along the floor
          this.host.hurtArea(this.x - 150, b.bottom - 40, 300, 40, this.x);
          this.host.spawnArrow(this.x - 30, b.bottom - 12, -TUNING.bossBolt.speed, 0, 'bossbolt');
          this.host.spawnArrow(this.x + 30, b.bottom - 12, TUNING.bossBolt.speed, 0, 'bossbolt');
        }
        break;
      default:
        b.setVelocityX(0);
    }
    this.hitbox.setFlipX(this.dir < 0);
  }
}

// ------------------------------------------------------------------ Ember Wyrm

export class Wyrm extends Boss {
  readonly hitbox: Phaser.Physics.Arcade.Image;
  private segs: Phaser.GameObjects.Image[] = [];
  private trail: { x: number; y: number }[] = [];
  private t = 0;
  private home: { x: number; y: number };
  private target = { x: 0, y: 0 };
  private fired = false;

  constructor(scene: Phaser.Scene, host: BossHost, x: number, y: number) {
    super(scene, host, 'wyrm');
    this.home = { x, y };
    for (let i = 0; i < 7; i++) this.segs.push(scene.add.image(x, y, 'wyrm_seg').setDepth(17).setScale(1 - i * 0.07));
    this.hitbox = scene.physics.add.image(x, y, 'wyrm_head').setDepth(18);
    const b = this.hitbox.body as Phaser.Physics.Arcade.Body;
    b.setAllowGravity(false);
    b.setCircle(20, 12, 4);
    this.target = { x, y };
  }

  get harmful() {
    return true;
  }

  protected tintTargets() {
    return [this.hitbox, ...this.segs];
  }

  protected enter(state: string) {
    const p = this.host.playerPos();
    this.fired = false;
    if (state === 'dive') this.target = { x: p.x, y: p.y };
    if (state === 'rest') {
      const floor = (this.host.room.height - 4) * TILE - 30;
      this.target = { x: p.x < this.host.room.width * TILE * 0.5 ? this.host.room.width * TILE - 200 : 200, y: floor };
    }
  }

  protected think(dt: number) {
    this.t += dt / 1000;
    const W = this.host.room.width * TILE;
    const p = this.host.playerPos();
    let tx = this.target.x;
    let ty = this.target.y;
    let ease = 0.04;
    switch (this.state) {
      case 'hover':
        tx = W / 2 + Math.sin(this.t * 0.7) * W * 0.36;
        ty = this.home.y + Math.sin(this.t * 1.4) * 40;
        break;
      case 'volley':
        tx = this.x;
        ty = this.y;
        if (!this.fired) {
          this.fired = true;
          const base = Math.atan2(p.y - this.y, p.x - this.x);
          const n = this.brain.phase ? 4 : 3;
          for (let i = 0; i < n; i++) {
            const a = base + (i - (n - 1) / 2) * 0.22;
            this.host.spawnArrow(this.x, this.y + 6, Math.cos(a) * TUNING.bossBolt.speed, Math.sin(a) * TUNING.bossBolt.speed, 'bossbolt');
          }
        }
        break;
      case 'dive':
        ease = 0.07;
        break;
      case 'rest':
        ease = 0.06;
        break;
    }
    const nx = this.x + (tx - this.x) * Math.min(1, ease * (dt / 16.67));
    const ny = this.y + (ty - this.y) * Math.min(1, ease * (dt / 16.67));
    this.dir = nx > this.x + 0.5 ? 1 : nx < this.x - 0.5 ? -1 : this.dir;
    this.hitbox.setPosition(nx, ny);
    (this.hitbox.body as Phaser.Physics.Arcade.Body).reset(nx, ny);
    this.hitbox.setFlipX(this.dir < 0);
    // body segments follow the head's path
    this.trail.unshift({ x: nx, y: ny });
    if (this.trail.length > 60) this.trail.pop();
    this.segs.forEach((s, i) => {
      const q = this.trail[Math.min(this.trail.length - 1, (i + 1) * 7)];
      if (q) s.setPosition(q.x, q.y + Math.sin(this.t * 6 + i) * 3);
    });
  }
}

// ------------------------------------------------------------------ Shade Colossus

export class Colossus extends Boss {
  readonly hitbox: Phaser.Physics.Arcade.Image;
  private swung = false;
  private summoned = false;

  constructor(scene: Phaser.Scene, host: BossHost, x: number, y: number) {
    super(scene, host, 'colossus');
    this.hitbox = scene.physics.add.image(x, y - 60, 'colossus').setDepth(17);
    const b = this.hitbox.body as Phaser.Physics.Arcade.Body;
    b.setSize(70, 140).setOffset(25, 10);
    b.setMaxVelocityY(TUNING.player.maxFall);
  }

  get harmful() {
    return true;
  }

  protected restoreTint() {}

  protected enter(state: string) {
    this.swung = false;
    this.summoned = false;
    if (state === 'swipe') this.dir = this.host.playerPos().x > this.x ? 1 : -1;
  }

  protected think(dt: number) {
    const b = this.hitbox.body as Phaser.Physics.Arcade.Body;
    const p = this.host.playerPos();
    const lit = this.host.isLit(this.x, this.y);
    this.hitbox.setAlpha(lit ? 1 : 0.55 + Math.sin(this.scene.time.now * 0.004) * 0.08);
    if (this.flashMs <= 0) {
      if (lit) this.hitbox.setTint(0xd8c8ff);
      else this.hitbox.clearTint();
    }
    switch (this.state) {
      case 'walk':
        this.dir = p.x > this.x ? 1 : -1;
        b.setVelocityX(Math.abs(p.x - this.x) > 50 ? this.dir * (this.brain.phase ? 80 : 55) : 0);
        break;
      case 'swipe':
        b.setVelocityX(0);
        if (!this.swung && this.brain.stateMs < 450) {
          this.swung = true;
          this.host.shake(160, 0.008);
          this.host.hurtArea(this.dir > 0 ? this.x : this.x - 130, this.y - 40, 130, 110, this.x);
        }
        this.hitbox.setAngle(this.swung ? 0 : this.dir * -6);
        break;
      case 'summon':
        b.setVelocityX(0);
        if (!this.summoned) {
          this.summoned = true;
          this.host.spawnShade(this.x - 90, this.y - 60);
          this.host.spawnShade(this.x + 90, this.y - 60);
        }
        break;
    }
    if (this.state !== 'swipe') this.hitbox.setAngle(0);
    this.hitbox.setFlipX(this.dir < 0);
    void dt;
  }
}

// ------------------------------------------------------------------ Meteor Machine

export class Machine extends Boss {
  readonly hitbox: Phaser.Physics.Arcade.Image;
  readonly frame: Phaser.GameObjects.Image;
  /** The machine's bulk: touching it in Titan Form tears the armour off. */
  readonly bulk: Phaser.GameObjects.Zone;
  private armor: Phaser.GameObjects.Image;
  private fired = 0;

  constructor(scene: Phaser.Scene, host: BossHost, x: number, y: number) {
    super(scene, host, 'machine');
    this.dir = -1;
    const baseY = y + TILE / 2;
    this.frame = scene.add.image(x, baseY, 'machine').setOrigin(0.5, 1).setDepth(16);
    this.bulk = scene.add.zone(x + 10, baseY - 110, 120, 210);
    scene.physics.add.existing(this.bulk, true);
    this.hitbox = scene.physics.add.image(x + 4, baseY - 112, 'core').setDepth(17).setBlendMode(Phaser.BlendModes.ADD);
    const b = this.hitbox.body as Phaser.Physics.Arcade.Body;
    b.setAllowGravity(false);
    b.setImmovable(true);
    b.setCircle(22, 10, 10);
    this.armor = scene.add.image(this.hitbox.x, this.hitbox.y, 'armor').setDepth(18).setVisible(false);
    scene.tweens.add({ targets: this.hitbox, scale: 1.12, yoyo: true, repeat: -1, duration: 500, ease: 'Sine.inOut' });
  }

  get harmful() {
    return false;
  }

  get armored() {
    return this.brain.phase === 1 && this.state !== 'exposed';
  }

  protected tintTargets() {
    return [this.hitbox, this.frame];
  }

  protected enter(state: string) {
    this.fired = 0;
    if (state === 'exposed') {
      this.host.shake(300, 0.01);
      this.scene.tweens.add({ targets: this.armor, y: this.armor.y + 60, alpha: 0, duration: 400, onComplete: () => this.armor.setVisible(false).setAlpha(1).setY(this.hitbox.y) });
    }
  }

  onPhase(phase: number) {
    if (phase === 2) this.host.setRoomDark(true);
  }

  protected think() {
    const p = this.host.playerPos();
    this.armor.setVisible(this.armored);
    const lit = this.host.isLit(this.x, this.y);
    this.hitbox.setAlpha(this.brain.phase === 2 && !lit ? 0.35 : 1);
    if (this.state === 'cannons') {
      const due = Math.floor((1000 - this.brain.stateMs) / 300);
      if (this.fired <= due && this.fired < (this.brain.phase === 2 ? 3 : 2)) {
        this.fired++;
        for (const my of [-170, -40]) {
          const mx = this.frame.x - 78;
          const myy = this.frame.y + my;
          const a = Math.atan2(p.y - myy, p.x - mx);
          this.host.spawnArrow(mx, myy, Math.cos(a) * TUNING.bossBolt.speed, Math.sin(a) * TUNING.bossBolt.speed, 'bossbolt');
        }
      }
    }
  }

  destroy() {
    super.destroy();
    this.armor.destroy();
    this.bulk.destroy();
  }
}

export function createBoss(kind: BossKind, scene: Phaser.Scene, host: BossHost, x: number, y: number): Boss {
  switch (kind) {
    case 'warlord':
      return new Warlord(scene, host, x, y);
    case 'wyrm':
      return new Wyrm(scene, host, x, y);
    case 'colossus':
      return new Colossus(scene, host, x, y);
    case 'machine':
      return new Machine(scene, host, x, y);
  }
}
