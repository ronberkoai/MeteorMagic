import Phaser from 'phaser';
import { LANES, Runner, RUNNER, RunnerEvent, TunnelDef } from '../../logic/Runner3D';
import { TUNNELS } from '../../logic/tunnels';
import { bus } from '../../shared/eventBus';
import { T } from '../../shared/i18n';
import { TILE, VIEW_H, VIEW_W } from '../../shared/tuning';
import { session } from '../session';
import { audio } from '../systems/Audio';
import { InputManager } from '../systems/InputManager';
import type { GameSceneData } from './GameScene';

/**
 * Perspective level: the hero flies into the screen down a star tunnel (rules in logic/Runner3D.ts).
 * Everything is projected with a simple pinhole camera: screen = centre + world / depth.
 */
export interface TunnelSceneData {
  tunnel: string;
}

const CX = VIEW_W / 2;
const HORIZON = VIEW_H * 0.36;
const FOCAL = 260;
/** World units: lane spacing and how far below the eye the floor is. */
const LANE_W = 1.25;
const FLOOR = 1.1;
const ROW_DEPTH = 1;
const NEAR = 1.25;
const VISIBLE_ROWS = 26;

interface Prop {
  img: Phaser.GameObjects.Image;
  labels: Phaser.GameObjects.Text[];
}

export class TunnelScene extends Phaser.Scene {
  private def!: TunnelDef;
  private runner!: Runner;
  private inputMgr!: InputManager;
  private gfx!: Phaser.GameObjects.Graphics;
  private hero!: Phaser.GameObjects.Sprite;
  private shadow!: Phaser.GameObjects.Ellipse;
  private props = new Map<string, Prop>();
  private stars: { x: number; y: number; z: number }[] = [];
  private prevLeft = false;
  private prevRight = false;
  private done = false;
  private captionShown = -1;
  private captionTimer: Phaser.Time.TimerEvent | null = null;

  constructor() {
    super('Tunnel');
  }

  init(data: TunnelSceneData) {
    this.def = TUNNELS.find((t) => t.id === data.tunnel)!;
    this.runner = new Runner(this.def);
    this.props = new Map();
    this.done = false;
    this.captionShown = -1;
    this.prevLeft = this.prevRight = false;
  }

  create() {
    const pal = this.def.palette;
    this.cameras.main.setBackgroundColor(pal.sky);
    this.gfx = this.add.graphics().setDepth(0);
    this.stars = Array.from({ length: 140 }, () => ({ x: Phaser.Math.FloatBetween(-6, 6), y: Phaser.Math.FloatBetween(-4, 4), z: Phaser.Math.FloatBetween(0.5, 30) }));
    this.shadow = this.add.ellipse(CX, VIEW_H - 40, 60, 14, 0x000000, 0.35).setDepth(9);
    this.hero = this.add.sprite(CX, VIEW_H - 50, 'hero', 0).setOrigin(0.5, 1).setScale(2.2).setDepth(10);
    this.hero.play('hero-dash');
    this.add.particles(0, 0, 'dot', {
      follow: this.hero, followOffset: { x: 0, y: -40 }, lifespan: 500, speedY: { min: 40, max: 120 }, speedX: { min: -30, max: 30 },
      scale: { start: 0.6, end: 0 }, tint: [pal.glow, 0xffffff, pal.ring], blendMode: 'ADD', frequency: 25,
    }).setDepth(9);
    this.inputMgr = new InputManager(this);
    this.events.on('resume', () => this.inputMgr.reset());
    this.events.once('shutdown', () => {
      this.captionTimer?.remove();
      bus.emit('ui:sign', { text: null });
    });
    audio.setMusic('fantasy');
    bus.emit('ui:room', { name: this.def.name });
    bus.emit('hud:update', { health: this.runner.hp, maxHealth: RUNNER.hp, dash: session.state.powers.dash });
    bus.emit('hud:boss', null);
    this.cameras.main.fadeIn(500);
  }

  /** Project a world point (x right, y down from eye level, z depth) to the screen. */
  private project(x: number, y: number, z: number) {
    const k = FOCAL / Math.max(0.05, z);
    return { x: CX + x * k, y: HORIZON + y * k, k };
  }

  update(_time: number, dt: number) {
    const input = this.inputMgr.update();
    if (input.pausePressed && !this.done) {
      bus.emit('ui:paused', { paused: true });
      this.scene.pause();
      return;
    }
    audio.tick();
    const leftPressed = input.left && !this.prevLeft;
    const rightPressed = input.right && !this.prevRight;
    this.prevLeft = input.left;
    this.prevRight = input.right;
    if (!this.done) {
      const events = this.runner.step(Math.min(dt, 50), { leftPressed, rightPressed, jumpPressed: input.jumpPressed });
      events.forEach((e) => this.onEvent(e));
      this.updateCaption();
    }
    this.draw(dt);
  }

  private onEvent(e: RunnerEvent) {
    switch (e.type) {
      case 'hit':
        audio.sfx('hurt');
        this.cameras.main.shake(220, 0.012);
        this.cameras.main.flash(150, 160, 30, 30, false);
        bus.emit('hud:update', { health: this.runner.hp, maxHealth: RUNNER.hp, dash: session.state.powers.dash });
        break;
      case 'orb':
        audio.sfx('absorb');
        break;
      case 'correct':
        audio.sfx('light');
        this.cameras.main.flash(200, 255, 230, 160, false);
        break;
      case 'wrong':
        audio.sfx('fizzle');
        break;
      case 'finished':
        this.complete();
        break;
      case 'failed':
        this.fail();
        break;
    }
  }

  private updateCaption() {
    const caps = this.def.captions ?? [];
    const row = this.runner.row;
    for (let i = caps.length - 1; i >= 0; i--) {
      if (row >= caps[i].row && i > this.captionShown) {
        this.captionShown = i;
        bus.emit('ui:sign', { text: caps[i].text });
        this.captionTimer?.remove();
        this.captionTimer = this.time.delayedCall(6500, () => bus.emit('ui:sign', { text: null }));
        break;
      }
    }
  }

  private complete() {
    this.done = true;
    const st = session.state;
    const ex = this.def.exit;
    st.set(`tunnel:${this.def.id}:done`);
    const x = ex.tx * TILE + TILE / 2;
    const y = ex.ty * TILE + TILE - 20;
    st.checkpoint = { room: ex.room, x, y };
    st.health = st.maxHealth;
    session.save();
    audio.sfx('pickup');
    bus.emit('ui:toast', { title: T.toast.tunnelDone[0], body: T.toast.tunnelDone[1] });
    this.cameras.main.fadeOut(900, 255, 240, 220);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('Game', { room: ex.room, x, y, mode: 'start' } satisfies GameSceneData);
    });
  }

  private fail() {
    this.done = true;
    audio.sfx('death');
    bus.emit('ui:toast', { title: T.toast.tunnelFail[0], body: T.toast.tunnelFail[1] });
    this.cameras.main.fadeOut(700, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => this.scene.restart({ tunnel: this.def.id } satisfies TunnelSceneData));
  }

  // ------------------------------------------------------------------ drawing

  private draw(dt: number) {
    const g = this.gfx;
    const pal = this.def.palette;
    const r = this.runner;
    g.clear();
    // stars streaming past
    const speed = this.def.speed * ROW_DEPTH;
    for (const s of this.stars) {
      s.z -= (speed * dt) / 1000;
      if (s.z < 0.4) {
        s.z += 30;
        s.x = Phaser.Math.FloatBetween(-6, 6);
        s.y = Phaser.Math.FloatBetween(-4, 4);
      }
      const p = this.project(s.x * 2, s.y * 2, s.z);
      const q = this.project(s.x * 2, s.y * 2, s.z + 0.6);
      g.lineStyle(Math.min(3, 0.6 + 8 / s.z), 0xffffff, Math.min(1, 3 / s.z));
      g.lineBetween(q.x, q.y, p.x, p.y);
    }
    // tunnel rings
    const frac = r.z - Math.floor(r.z);
    for (let i = VISIBLE_ROWS; i >= 0; i--) {
      const z = NEAR + (i - frac) * ROW_DEPTH;
      if (z <= 0.3) continue;
      const k = FOCAL / z;
      const alpha = Math.max(0, Math.min(0.85, 1.6 / z));
      g.lineStyle(Math.max(1, 6 / z), pal.ring, alpha);
      g.strokeEllipse(CX, HORIZON + 0.4 * k, 5.2 * k, 3.6 * k);
    }
    // lanes on the floor
    for (let l = 0; l <= LANES; l++) {
      const x = (l - LANES / 2) * LANE_W;
      const a = this.project(x, FLOOR, NEAR);
      const b = this.project(x, FLOOR, NEAR + VISIBLE_ROWS);
      g.lineStyle(2, pal.glow, 0.35);
      g.lineBetween(a.x, a.y, b.x, b.y);
    }
    this.drawProps();
    // hero
    const air = r.airMs > 0 ? Math.sin((1 - r.airMs / RUNNER.airMs) * Math.PI) : 0;
    const hp = this.project((r.lanePos - 1) * LANE_W, FLOOR, NEAR);
    this.hero.setPosition(hp.x, hp.y - 6 - air * 70);
    this.hero.setAlpha(r.invulnMs > 0 ? (Math.floor(this.time.now / 70) % 2 ? 0.35 : 1) : 1);
    this.hero.play(air > 0 ? 'hero-jump' : 'hero-dash', true);
    this.shadow.setPosition(hp.x, hp.y - 2).setScale(1 - air * 0.4);
  }

  private drawProps() {
    const r = this.runner;
    const seen = new Set<string>();
    const rows = this.def.rows;
    const quizRows = rows.map((row, i) => (/[abc]/.test(row) ? i : -1)).filter((i) => i >= 0);
    const first = Math.max(0, Math.floor(r.row) - 1);
    for (let row = first; row < Math.min(rows.length, first + VISIBLE_ROWS); row++) {
      const z = NEAR + (row - r.row) * ROW_DEPTH;
      if (z < 0.35) continue;
      for (let lane = 0; lane < LANES; lane++) {
        const c = rows[row][lane];
        if (c === '.') continue;
        const key = `${row}:${lane}`;
        if (c === '*' && r.isTaken(row, lane)) continue;
        seen.add(key);
        let prop = this.props.get(key);
        if (!prop) {
          prop = this.makeProp(c, quizRows.indexOf(row));
          this.props.set(key, prop);
        }
        const x = (lane - 1) * LANE_W;
        const p = this.project(x, FLOOR, z);
        const alpha = Math.min(1, (VISIBLE_ROWS - (row - r.row)) / 6);
        prop.img.setPosition(p.x, p.y).setScale(p.k / 120).setAlpha(alpha).setDepth(5 - z * 0.01);
        prop.labels.forEach((t, i) => t.setPosition(p.x, p.y - p.k * 1.0 + i * p.k * 0.22).setScale(Math.min(2.2, p.k / 150)).setAlpha(alpha).setDepth(6 - z * 0.01));
      }
    }
    for (const [key, prop] of this.props) {
      if (seen.has(key)) continue;
      prop.img.destroy();
      prop.labels.forEach((t) => t.destroy());
      this.props.delete(key);
    }
  }

  private makeProp(c: string, quizIndex: number): Prop {
    const labels: Phaser.GameObjects.Text[] = [];
    let img: Phaser.GameObjects.Image;
    if (c === '#') img = this.add.image(0, 0, 'rock3d').setOrigin(0.5, 0.85);
    else if (c === 'v') img = this.add.image(0, 0, 'arch3d').setOrigin(0.5, 1);
    else if (c === '*') img = this.add.image(0, 0, 'glow').setOrigin(0.5, 1.4).setTint(this.def.palette.glow).setBlendMode(Phaser.BlendModes.ADD);
    else {
      img = this.add.image(0, 0, 'gate3d').setOrigin(0.5, 1);
      const ans = this.def.quizzes[quizIndex]?.answers['abc'.indexOf(c)];
      if (ans) {
        const style = { fontFamily: 'Rubik, Arial, sans-serif', fontSize: '28px', color: '#fff3c8', stroke: '#1a1020', strokeThickness: 6, align: 'center' };
        labels.push(this.add.text(0, 0, ans.en, style).setOrigin(0.5, 1));
        if (ans.he !== ans.en) labels.push(this.add.text(0, 0, ans.he, { ...style, rtl: true }).setOrigin(0.5, 1));
      }
    }
    return { img, labels };
  }
}
