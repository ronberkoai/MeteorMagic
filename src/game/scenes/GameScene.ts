import Phaser from 'phaser';
import { BrazierPuzzle } from '../../logic/BrazierPuzzle';
import { findRoomAt, mergedRuns, ONEWAY, ParsedRoom, PHANTOM, POWER_SHARDS, PowerKind, RoomEntity, SOLID, SPIKES, tileAt } from '../../logic/roomParser';
import { TUNNELS } from '../../logic/tunnels';
import { bus } from '../../shared/eventBus';
import { Bi, T } from '../../shared/i18n';
import { TILE, TUNING, VIEW_H, VIEW_W } from '../../shared/tuning';
import { Boss, BossHost, createBoss, Machine } from '../entities/Bosses';
import { Archer, Brute, Enemy, Shade } from '../entities/Enemies';
import { Player } from '../entities/Player';
import { ShadowTwin } from '../entities/ShadowTwin';
import { Parallax } from '../gfx/backgrounds';
import { PALETTES } from '../gfx/palette';
import { buildTerrainTexture } from '../gfx/terrain';
import { roomById, rooms, session, TOTAL_SHARDS } from '../session';
import { audio } from '../systems/Audio';
import { Darkness, LightSource } from '../systems/Darkness';
import { InputManager } from '../systems/InputManager';

export interface GameSceneData {
  room: string;
  x: number;
  y: number;
  vx?: number;
  vy?: number;
  facing?: 1 | -1;
  mode?: 'start' | 'enter' | 'respawn';
}

interface FireSource {
  kind: 'campfire' | 'torch';
  ent: RoomEntity;
  x: number;
  y: number;
  sprite: Phaser.GameObjects.Image;
  lit: boolean;
  relightAt: number;
  light: LightSource;
  flame: Phaser.GameObjects.Particles.ParticleEmitter;
}

interface Brazier {
  index: number;
  sprite: Phaser.GameObjects.Image;
  zone: Phaser.GameObjects.Zone;
  light: LightSource;
  flame: Phaser.GameObjects.Particles.ParticleEmitter;
}

type Tile = Phaser.Physics.Arcade.Image & { ent?: RoomEntity };

interface Rune {
  index: number;
  img: Phaser.GameObjects.Image;
  zone: Phaser.GameObjects.Zone;
  labels: Phaser.GameObjects.Text[];
}

interface Plate {
  ent: RoomEntity;
  img: Phaser.GameObjects.Image;
  x: number;
  top: number;
  pressed: boolean;
}

interface Beam {
  x: number;
  offset: number;
  img: Phaser.GameObjects.Image;
  lights: LightSource[];
}

const E = TUNING.energy;
const PW = TUNING.powers;
const SHARD_TEXTURE: Record<PowerKind, string> = { moon: 'shard_moon', skylight: 'shard_sky', shadow: 'shard_shadow', titan: 'shard_titan' };
const SHARD_COLOR: Record<PowerKind, number> = { moon: 0xcfd6ff, skylight: 0xffe9a0, shadow: 0xa98cff, titan: 0xff9a4a };

export class GameScene extends Phaser.Scene implements BossHost {
  room!: ParsedRoom;
  private data0!: GameSceneData;
  private player!: Player;
  private inputMgr!: InputManager;
  private darkness!: Darkness;
  private parallax!: Parallax;
  private playerLight!: LightSource;
  private chargeTrail!: Phaser.GameObjects.Particles.ParticleEmitter;

  private solids!: Phaser.Physics.Arcade.StaticGroup;
  private oneways!: Phaser.Physics.Arcade.StaticGroup;
  private spikes!: Phaser.Physics.Arcade.StaticGroup;
  private cracked!: Phaser.Physics.Arcade.StaticGroup;
  private resins!: Phaser.Physics.Arcade.StaticGroup;
  private doors!: Phaser.Physics.Arcade.StaticGroup;
  private gates!: Phaser.Physics.Arcade.StaticGroup;
  private barrels!: Phaser.Physics.Arcade.StaticGroup;
  private pickups!: Phaser.Physics.Arcade.StaticGroup;
  private enemies!: Phaser.Physics.Arcade.Group;
  private fireballs!: Phaser.Physics.Arcade.Group;
  private arrows!: Phaser.Physics.Arcade.Group;
  private brazierZones!: Phaser.Physics.Arcade.StaticGroup;
  private phantoms!: Phaser.Physics.Arcade.StaticGroup;
  private irons!: Phaser.Physics.Arcade.StaticGroup;
  private runeZones!: Phaser.Physics.Arcade.StaticGroup;
  private portals!: Phaser.Physics.Arcade.StaticGroup;
  private bolts!: Phaser.Physics.Arcade.Group;
  private phantomImgs: Phaser.GameObjects.Image[] = [];
  private runes: Rune[] = [];
  private plates: Plate[] = [];
  private beams: Beam[] = [];
  private twin: ShadowTwin | null = null;
  private boss: Boss | null = null;
  private bossBeaten = false;
  private moonMotes: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private portalArmed = false;
  private quizCooldownUntil = 0;
  private titanHitAt = 0;
  private roomDark = false;
  private powersEmitAt = 0;

  private blocked = new Set<string>();
  private fireSources: FireSource[] = [];
  private braziers: Brazier[] = [];
  private puzzle: BrazierPuzzle | null = null;
  private signs: { x: number; y: number; text: Bi }[] = [];
  private currentSign: Bi | null = null;
  private absorbedThisWindow = false;
  private lastSafe = { x: 0, y: 0 };
  private transitioning = false;
  private hitstopUntil = 0;
  private gateOpen = false;
  private ended = false;
  private lastGhost = 0;
  private hadEnemies = false;
  private tufts: { img: Phaser.GameObjects.Image; phase: number; angle: number }[] = [];
  private fog: Phaser.GameObjects.TileSprite | null = null;
  private rays: Phaser.GameObjects.Image[] = [];

  constructor() {
    super('Game');
  }

  init(data: GameSceneData) {
    this.data0 = data;
    this.room = roomById(data.room);
    this.blocked = new Set();
    this.fireSources = [];
    this.braziers = [];
    this.puzzle = null;
    this.signs = [];
    this.currentSign = null;
    this.transitioning = false;
    this.hitstopUntil = 0;
    this.gateOpen = false;
    this.ended = false;
    this.hadEnemies = false;
    this.tufts = [];
    this.fog = null;
    this.rays = [];
    this.phantomImgs = [];
    this.runes = [];
    this.plates = [];
    this.beams = [];
    this.twin = null;
    this.boss = null;
    this.bossBeaten = false;
    this.moonMotes = null;
    this.portalArmed = false;
    this.quizCooldownUntil = 0;
    this.titanHitAt = 0;
    this.roomDark = false;
    this.powersEmitAt = 0;
  }

  // ------------------------------------------------------------------ build

  create() {
    const st = session.state;
    const room = this.room;
    const W = room.width * TILE;
    const H = room.height * TILE;
    const pal = PALETTES[room.def.mood];
    this.physics.world.setBounds(0, 0, W, H);
    this.physics.world.setBoundsCollision(false, false, false, false);

    this.parallax = new Parallax(this, room.def.mood);
    this.add.image(0, 0, buildTerrainTexture(this, room)).setOrigin(0, 0).setDepth(0);
    this.darkness = new Darkness(this, pal.ambient, pal.ambientAlpha);

    this.solids = this.physics.add.staticGroup();
    this.oneways = this.physics.add.staticGroup();
    this.spikes = this.physics.add.staticGroup();
    this.cracked = this.physics.add.staticGroup();
    this.resins = this.physics.add.staticGroup();
    this.doors = this.physics.add.staticGroup();
    this.gates = this.physics.add.staticGroup();
    this.barrels = this.physics.add.staticGroup();
    this.pickups = this.physics.add.staticGroup();
    this.brazierZones = this.physics.add.staticGroup();
    this.phantoms = this.physics.add.staticGroup();
    this.irons = this.physics.add.staticGroup();
    this.runeZones = this.physics.add.staticGroup();
    this.portals = this.physics.add.staticGroup();
    this.bolts = this.physics.add.group({ allowGravity: false });
    this.enemies = this.physics.add.group({ runChildUpdate: false });
    this.fireballs = this.physics.add.group({ allowGravity: false });
    this.arrows = this.physics.add.group({ allowGravity: false });

    for (const run of mergedRuns(room, SOLID)) this.addZone(this.solids, run.tx, run.ty, run.w, 1).setData('solid', true);
    for (const run of mergedRuns(room, ONEWAY)) {
      const z = this.addZone(this.oneways, run.tx, run.ty, run.w, 0.3, 0);
      const b = z.body as Phaser.Physics.Arcade.StaticBody;
      b.checkCollision.down = false;
      b.checkCollision.left = false;
      b.checkCollision.right = false;
    }
    for (const run of mergedRuns(room, SPIKES)) this.addZone(this.spikes, run.tx, run.ty, run.w, 0.5, 0.5);
    // star-glass: solid from above only while Skylight shines
    for (const run of mergedRuns(room, PHANTOM)) {
      const z = this.addZone(this.phantoms, run.tx, run.ty, run.w, 0.3, 0);
      const b = z.body as Phaser.Physics.Arcade.StaticBody;
      b.checkCollision.down = false;
      b.checkCollision.left = false;
      b.checkCollision.right = false;
      for (let i = 0; i < run.w; i++) {
        this.phantomImgs.push(this.add.image((run.tx + i) * TILE + TILE / 2, run.ty * TILE + 6, 'phantom').setDepth(4).setAlpha(0.12));
      }
    }

    // entities
    for (const ent of room.entities) this.spawnEntity(ent);
    const brazierCount = this.braziers.length;
    if (brazierCount > 0) {
      const solved = st.has(`${room.def.id}:solved`);
      this.puzzle = new BrazierPuzzle(brazierCount, room.def.brazierBurnMs ?? TUNING.brazierBurnMs, solved, room.def.brazierOrder ?? null);
      if (solved) this.braziers.forEach((b) => this.setBrazierLit(b, true, true));
    }
    this.hadEnemies = this.enemies.getLength() > 0;
    this.bossBeaten = st.has(`${room.def.id}:boss`);

    // player
    const d = this.data0;
    this.player = new Player(this, d.x, d.y);
    this.player.facing = d.facing ?? 1;
    this.player.dashEnabled = st.powers.dash;
    this.player.arcade.setVelocity(d.vx ?? 0, d.vy ?? 0);
    if (d.mode === 'enter' && (d.vy ?? 0) < 0) this.player.arcade.setVelocityY(Math.min(d.vy ?? 0, -420));
    this.lastSafe = { x: d.x, y: d.y };
    this.player.onJump = () => audio.sfx('jump');
    this.player.onLand = (impact) => {
      if (impact > 320) {
        audio.sfx('land');
        this.dust(this.player.x, this.player.arcade.bottom, 8);
      }
    };
    this.player.onRunDust = (x, y) => this.dust(x, y, 2, room.def.mood === 'fantasy' ? 0xc8d8a8 : 0xa89888);
    this.player.onDash = () => {
      audio.sfx('dash');
      this.dust(this.player.x, this.player.y, 10, 0x9b8cff);
    };

    this.playerLight = this.darkness.add({ x: d.x, y: d.y, radius: 175, color: 0x8f7dff, follow: this.player.body, offsetY: -6, glowAlpha: 0.22 });
    this.chargeTrail = this.add.particles(0, 0, 'dot', {
      follow: this.player.body,
      lifespan: 500,
      speedY: { min: -50, max: -10 },
      speedX: { min: -20, max: 20 },
      scale: { start: 0.45, end: 0 },
      tint: [0xffd27a, 0xff8a3a, 0xff5a1f],
      blendMode: 'ADD',
      frequency: 40,
      emitting: false,
    }).setDepth(52);

    // a boss (after the player exists, so it can aim)
    const bossEnt = room.entities.find((e) => e.kind === 'boss');
    if (room.def.boss && bossEnt && !this.bossBeaten) {
      this.boss = createBoss(room.def.boss, this, this, bossEnt.tx * TILE + TILE / 2, bossEnt.ty * TILE + TILE / 2);
      bus.emit('hud:boss', { name: this.boss.brain.spec.name, hp: this.boss.brain.hp, maxHp: this.boss.brain.maxHp });
    } else bus.emit('hud:boss', null);
    this.events.once('shutdown', () => bus.emit('hud:boss', null));

    this.inputMgr = new InputManager(this);
    this.setupColliders();
    this.portalArmed = !this.physics.overlap(this.player.body, this.portals);
    // powers still running from the previous room carry over
    for (const pk of session.astral.owned) if (session.astral.isActive(pk)) this.applyPower(pk, true);
    this.emitPowers();
    this.setupAmbient();
    this.setupAtmosphere();

    const cam = this.cameras.main;
    cam.setBounds(0, 0, W, H);
    cam.startFollow(this.player.body, true, 0.1, 0.09, -(d.facing ?? 1) * 60, 30);
    cam.setRoundPixels(true);
    cam.fadeIn(d.mode === 'enter' ? 160 : 500);

    audio.setMusic(pal.music);
    if (!st.has(`visited:${room.def.id}`)) {
      st.set(`visited:${room.def.id}`);
      bus.emit('ui:room', { name: room.def.name });
    }
    this.emitHud();
    this.emitCharge();
    bus.emit('ui:sign', { text: null });

    this.events.on('resume', () => this.inputMgr.reset());
  }

  private addZone(group: Phaser.Physics.Arcade.StaticGroup, tx: number, ty: number, w: number, hTiles: number, yOff = 0) {
    const z = this.add.zone(tx * TILE + (w * TILE) / 2, ty * TILE + yOff * TILE + (hTiles * TILE) / 2, w * TILE, hTiles * TILE);
    this.physics.add.existing(z, true);
    group.add(z);
    return z;
  }

  private tileImage(group: Phaser.Physics.Arcade.StaticGroup, ent: RoomEntity, key: string): Tile {
    const img = group.create(ent.tx * TILE + TILE / 2, ent.ty * TILE + TILE / 2, key) as Tile;
    img.ent = ent;
    img.setData('solid', true);
    img.setDepth(4);
    img.refreshBody();
    this.blocked.add(`${ent.tx},${ent.ty}`);
    return img;
  }

  private spawnEntity(ent: RoomEntity) {
    const st = session.state;
    const cx = ent.tx * TILE + TILE / 2;
    const by = ent.ty * TILE + TILE; // bottom of the tile
    switch (ent.kind) {
      case 'spawn':
        break;
      case 'campfire':
      case 'torch': {
        const isCamp = ent.kind === 'campfire';
        const sprite = isCamp ? this.add.image(cx, by - 11, 'campfire').setDepth(5) : this.add.image(cx, by - 18, 'torch').setDepth(5);
        const fx = cx;
        const fy = isCamp ? by - 16 : by - 34;
        const flame = this.add.particles(fx, fy, 'dot', {
          lifespan: { min: 350, max: 700 },
          speedY: { min: isCamp ? -90 : -60, max: -30 },
          speedX: { min: -12, max: 12 },
          scale: { start: isCamp ? 0.9 : 0.55, end: 0 },
          alpha: { start: 1, end: 0 },
          tint: [0xfff1a8, 0xffb347, 0xff6a1f, 0xff3a10],
          blendMode: 'ADD',
          frequency: isCamp ? 22 : 40,
          x: { min: isCamp ? -9 : -3, max: isCamp ? 9 : 3 },
        }).setDepth(52);
        const light = this.darkness.add({ x: fx, y: fy, radius: isCamp ? 230 : 165, color: 0xff8a3a, flicker: 0.07, glowAlpha: 0.4 });
        this.fireSources.push({ kind: ent.kind, ent, x: fx, y: fy, sprite, lit: true, relightAt: 0, light, flame });
        break;
      }
      case 'resin':
        if (!st.has(ent.uid)) this.tileImage(this.resins, ent, 'resin');
        break;
      case 'door':
        if (!st.has(`${this.room.def.id}:solved`)) this.tileImage(this.doors, ent, 'door');
        break;
      case 'cracked':
        if (!st.has(ent.uid)) this.tileImage(this.cracked, ent, 'cracked');
        break;
      case 'gate':
        if (!st.has(`${this.room.def.id}:gate`)) this.tileImage(this.gates, ent, 'gate');
        break;
      case 'iron':
        if (!st.has(ent.uid)) this.tileImage(this.irons, ent, 'iron');
        break;
      case 'shade': {
        const sh = new Shade(this, cx, by - 24, this);
        this.enemies.add(sh);
        sh.arcade.setAllowGravity(false);
        break;
      }
      case 'rune': {
        const solved = st.has(`${this.room.def.id}:solved`);
        const quiz = this.room.def.quiz;
        const isRight = quiz?.correct === ent.index;
        const img = this.add.image(cx, by - 24, solved && isRight ? 'rune_on' : 'rune').setDepth(5);
        const zone = this.add.zone(cx, by - 24, TILE, 48);
        this.physics.add.existing(zone, true);
        this.runeZones.add(zone);
        zone.setData('index', ent.index);
        const ans = quiz?.answers[ent.index];
        const labels: Phaser.GameObjects.Text[] = [];
        if (ans) {
          const style = { fontFamily: 'Rubik, Arial, sans-serif', fontSize: '14px', color: '#ffe9b0', stroke: '#1a1020', strokeThickness: 4, align: 'center' };
          labels.push(this.add.text(cx, by - 74, ans.en, style).setOrigin(0.5, 1).setDepth(53));
          if (ans.he !== ans.en) labels.push(this.add.text(cx, by - 56, ans.he, { ...style, rtl: true }).setOrigin(0.5, 1).setDepth(53));
        }
        this.darkness.add({ x: cx, y: by - 26, radius: 70, color: 0x9a8cff, glowAlpha: 0.18 });
        this.runes.push({ index: ent.index, img, zone, labels });
        break;
      }
      case 'plate': {
        const img = this.add.image(cx, by - 7, 'plate').setDepth(5);
        this.plates.push({ ent, img, x: cx, top: by, pressed: false });
        if (st.has(`${this.room.def.id}:solved`)) img.setTexture('plate_on');
        break;
      }
      case 'portal': {
        const img = this.add.image(cx, by - 40, 'portal').setDepth(5).setBlendMode(Phaser.BlendModes.ADD);
        this.tweens.add({ targets: img, scaleX: 0.85, yoyo: true, repeat: -1, duration: 900, ease: 'Sine.inOut' });
        const zone = this.add.zone(cx, by - 36, 40, 64);
        this.physics.add.existing(zone, true);
        this.portals.add(zone);
        this.darkness.add({ x: cx, y: by - 40, radius: 150, color: 0x9b8cff, glowAlpha: 0.4, flicker: 0.05 });
        this.add.particles(cx, by - 40, 'dot', {
          lifespan: 900, speed: { min: 10, max: 40 }, scale: { start: 0.4, end: 0 }, tint: [0xc8bcff, 0x8f7dff, 0xffffff], blendMode: 'ADD', frequency: 60,
          emitZone: { type: 'edge', source: new Phaser.Geom.Ellipse(0, 0, 44, 80), quantity: 24 },
        }).setDepth(52);
        break;
      }
      case 'boss':
        break;
      case 'brazier': {
        const sprite = this.add.image(cx, by - 16, 'brazier_off').setDepth(5);
        const zone = this.add.zone(cx, by - 20, TILE + 8, TILE + 16);
        this.physics.add.existing(zone, true);
        this.brazierZones.add(zone);
        zone.setData('index', this.braziers.length);
        const flame = this.add.particles(cx, by - 26, 'dot', {
          lifespan: { min: 350, max: 650 },
          speedY: { min: -80, max: -30 },
          speedX: { min: -10, max: 10 },
          x: { min: -9, max: 9 },
          scale: { start: 0.8, end: 0 },
          tint: [0xfff1a8, 0xffb347, 0xff6a1f],
          blendMode: 'ADD',
          frequency: 26,
          emitting: false,
        }).setDepth(52);
        const light = this.darkness.add({ x: cx, y: by - 26, radius: 210, color: 0xffa040, flicker: 0.06, glowAlpha: 0.4 });
        light.enabled = false;
        light.glow?.setVisible(false);
        // rune glow while dormant
        this.darkness.add({ x: cx, y: by - 14, radius: 50, color: 0x8f86ff, glowAlpha: 0.2 });
        this.braziers.push({ index: this.braziers.length, sprite, zone, light, flame });
        break;
      }
      case 'archer':
      case 'brute': {
        const e = ent.kind === 'archer' ? new Archer(this, cx, by - 24, this) : new Brute(this, cx, by - 28, this);
        this.enemies.add(e);
        e.arcade.setMaxVelocityY(TUNING.player.maxFall);
        if (e instanceof Brute) e.onWallSlam = () => this.cameras.main.shake(140, 0.006);
        break;
      }
      case 'barrel': {
        const b = this.barrels.create(cx, by - 16, 'barrel') as Tile;
        b.setDepth(6);
        b.refreshBody();
        b.setData('fuse', false);
        break;
      }
      case 'moonShard':
      case 'skylightShard':
      case 'shadowShard':
      case 'titanShard':
      case 'kineticShard':
      case 'healthShard': {
        if (st.has(ent.uid)) break;
        const power = POWER_SHARDS[ent.kind];
        const key = power ? SHARD_TEXTURE[power] : ent.kind === 'kineticShard' ? 'shard_kinetic' : 'shard_health';
        const p = this.pickups.create(cx, by - 20, key) as Tile;
        p.ent = ent;
        p.setDepth(52);
        p.refreshBody();
        this.tweens.add({ targets: p, y: p.y - 6, yoyo: true, repeat: -1, duration: 900, ease: 'Sine.inOut' });
        const color = power ? SHARD_COLOR[power] : ent.kind === 'kineticShard' ? 0x9b8cff : 0xff5a7a;
        const light = this.darkness.add({ x: cx, y: by - 20, radius: 110, color, glowAlpha: 0.45, flicker: 0.04 });
        p.setData('light', light);
        break;
      }
      case 'sign':
        this.add.image(cx, by - 16, 'sign').setDepth(3);
        this.signs.push({ x: cx, y: by - 16, text: ent.text ?? { en: '', he: '' } });
        break;
    }
  }

  private setupColliders() {
    const pb = this.player.body;
    this.physics.add.collider(pb, this.solids);
    this.physics.add.collider(pb, this.oneways, undefined, () => this.time.now >= this.player.dropThroughUntil && this.player.arcade.velocity.y >= 0, this);
    this.physics.add.collider(pb, this.resins);
    this.physics.add.collider(pb, this.doors);
    this.physics.add.collider(pb, this.gates);
    this.physics.add.collider(pb, this.barrels);
    this.physics.add.collider(pb, this.cracked, (_p, c) => {
      if (this.player.isDashing || this.player.isTitan) this.breakCracked(c as Tile);
    });
    this.physics.add.collider(pb, this.irons, (_p, c) => {
      if (this.player.isTitan) this.breakIron(c as Tile);
    });
    this.physics.add.collider(pb, this.phantoms, undefined, () => session.astral.isActive('skylight') && this.time.now >= this.player.dropThroughUntil && this.player.arcade.velocity.y >= 0, this);
    this.physics.add.overlap(pb, this.portals, () => this.usePortal());
    this.physics.add.overlap(pb, this.spikes, () => this.hazard());
    this.physics.add.overlap(pb, this.pickups, (_p, item) => this.collect(item as Tile));
    this.physics.add.overlap(pb, this.enemies, (_p, e) => this.touchEnemy(e as Enemy));
    this.physics.add.overlap(pb, this.arrows, (_p, a) => {
      const arrow = a as Phaser.Physics.Arcade.Image;
      if (this.player.isInvulnerable) return;
      this.hurtPlayer(1, arrow.x);
      this.destroyProjectile(arrow);
    });

    for (const g of [this.solids, this.resins, this.doors, this.gates, this.cracked, this.barrels, this.irons]) {
      this.physics.add.collider(this.enemies, g, undefined, (e) => !(e instanceof Shade));
    }
    this.physics.add.collider(this.enemies, this.oneways, undefined, (e) => (e as Enemy).arcade.velocity.y >= 0);

    for (const g of [this.solids, this.doors, this.gates, this.cracked, this.irons]) {
      this.physics.add.collider(this.fireballs, g, (f) => this.burst(f as Phaser.Physics.Arcade.Image));
      this.physics.add.collider(this.arrows, g, (a) => this.destroyProjectile(a as Phaser.Physics.Arcade.Image, true));
      this.physics.add.collider(this.bolts, g, (b) => this.destroyProjectile(b as Phaser.Physics.Arcade.Image, true));
    }
    this.physics.add.overlap(this.fireballs, this.runeZones, (f, z) => {
      this.answerRune((z as Phaser.GameObjects.Zone).getData('index') as number);
      this.burst(f as Phaser.Physics.Arcade.Image);
    });
    this.physics.add.overlap(this.bolts, this.enemies, (b, e) => {
      const en = e as Enemy;
      const bolt = b as Phaser.Physics.Arcade.Image;
      if (!bolt.active || en.dead || !en.vulnerable) return;
      this.sparks(bolt.x, bolt.y, 0xa98cff, 8);
      this.destroyProjectile(bolt);
      if (en.damage(1, bolt.x)) this.killEnemy(en);
    });
    if (this.boss) {
      const boss = this.boss;
      if (boss.brain.spec.kind === 'warlord' || boss.brain.spec.kind === 'colossus') this.physics.add.collider(boss.hitbox, this.solids);
      this.physics.add.overlap(pb, boss.hitbox, () => this.touchBoss());
      this.physics.add.overlap(this.fireballs, boss.hitbox, (_b, f) => this.bossHit('fire', f as Phaser.Physics.Arcade.Image));
      this.physics.add.overlap(this.bolts, boss.hitbox, (_b, f) => this.bossHit('shadow', f as Phaser.Physics.Arcade.Image));
      if (boss instanceof Machine) this.physics.add.overlap(pb, boss.bulk, () => this.titanVsMachine(boss));
    }
    this.physics.add.collider(this.arrows, this.resins, (a) => this.destroyProjectile(a as Phaser.Physics.Arcade.Image, true));
    this.physics.add.overlap(this.fireballs, this.resins, (f, r) => {
      this.burnResin(r as Tile);
      this.burst(f as Phaser.Physics.Arcade.Image);
    });
    this.physics.add.overlap(this.fireballs, this.brazierZones, (f, z) => {
      const idx = (z as Phaser.GameObjects.Zone).getData('index') as number;
      if (this.puzzle && !this.puzzle.isLit(idx)) {
        this.lightBrazier(idx);
        this.burst(f as Phaser.Physics.Arcade.Image);
      }
    });
    this.physics.add.overlap(this.fireballs, this.enemies, (f, e) => this.fireballHitsEnemy(f as Phaser.Physics.Arcade.Image, e as Enemy));

    this.physics.add.overlap(this.fireballs, this.barrels, (f, b) => {
      this.igniteBarrel(b as Tile);
      this.burst(f as Phaser.Physics.Arcade.Image);
    });
    this.physics.add.overlap(this.arrows, this.barrels, (a, b) => {
      this.igniteBarrel(b as Tile);
      this.destroyProjectile(a as Phaser.Physics.Arcade.Image);
    });
  }

  private setupAmbient() {
    const kind = PALETTES[this.room.def.mood].particles;
    const base = { blendMode: 'ADD' as const };
    let cfg: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;
    if (kind === 'embers')
      cfg = { ...base, x: { min: 0, max: VIEW_W }, y: VIEW_H + 10, lifespan: 7000, speedY: { min: -55, max: -18 }, speedX: { min: -15, max: 25 }, scale: { start: 0.3, end: 0 }, tint: [0xff7a2a, 0xffb347, 0xff4d1f], frequency: 110 };
    else if (kind === 'ash')
      cfg = { x: { min: 0, max: VIEW_W }, y: -10, lifespan: 9000, speedY: { min: 15, max: 40 }, speedX: { min: -20, max: 10 }, scale: { start: 0.25, end: 0.1 }, alpha: { start: 0.6, end: 0 }, tint: 0xb0a8b8, frequency: 140 };
    else if (kind === 'fireflies')
      cfg = { ...base, x: { min: 0, max: VIEW_W }, y: { min: 120, max: VIEW_H }, lifespan: 5000, speedY: { min: -12, max: 12 }, speedX: { min: -12, max: 12 }, scale: { start: 0.25, end: 0.05 }, alpha: { start: 0, end: 1, ease: 'Sine.inOut' }, tint: [0xe8ff8a, 0xffffaa, 0xb6ff9a], frequency: 220 };
    else cfg = { ...base, x: { min: 0, max: VIEW_W }, y: { min: 0, max: VIEW_H }, lifespan: 6000, speedY: { min: 4, max: 14 }, speedX: { min: -8, max: 8 }, scale: { start: 0.18, end: 0.05 }, alpha: { start: 0.7, end: 0 }, tint: 0xffd59a, frequency: 160 };
    this.add.particles(0, 0, kind === 'ash' ? 'dot' : 'dot', cfg).setScrollFactor(0).setDepth(kind === 'fireflies' ? 21 : 53);
    if (kind === 'fireflies') {
      this.add.particles(0, 0, 'leaf', {
        x: { min: 0, max: VIEW_W + 200 }, y: -10, lifespan: 9000, speedY: { min: 20, max: 45 }, speedX: { min: -50, max: -15 }, rotate: { min: 0, max: 360 }, scale: { min: 0.8, max: 1.4 }, tint: [0x7fd36a, 0xc8e86a, 0x5fbf6a], frequency: 600,
      }).setScrollFactor(0).setDepth(21);
    }
  }

  /** Swaying grass, light rays and drifting fog: small things that make the world feel alive. */
  private setupAtmosphere() {
    const mood = this.room.def.mood;
    const room = this.room;
    if (mood === 'fantasy' || mood === 'dusk') {
      for (let ty = 1; ty < room.height; ty++)
        for (let tx = 0; tx < room.width; tx++) {
          if (tileAt(room, tx, ty) !== SOLID || tileAt(room, tx, ty - 1) !== 0) continue;
          if (room.entities.some((e) => e.tx === tx && e.ty === ty - 1)) continue;
          const n = mood === 'fantasy' ? 2 : 1;
          for (let k = 0; k < n; k++) {
            if (Math.random() > (mood === 'fantasy' ? 0.55 : 0.25)) continue;
            const img = this.add
              .image(tx * TILE + 6 + Math.random() * 20, ty * TILE + 2, 'tuft')
              .setOrigin(0.5, 1)
              .setDepth(21)
              .setScale(0.8 + Math.random() * 0.5)
              .setTint(mood === 'dusk' ? 0x9a8a5a : 0xffffff);
            this.tufts.push({ img, phase: Math.random() * Math.PI * 2, angle: 0 });
          }
        }
    }
    if (mood === 'fantasy') {
      for (let i = 0; i < 4; i++) {
        const ray = this.add
          .image(120 + i * 260 + Math.random() * 60, -20, 'ray')
          .setOrigin(0.5, 0)
          .setScrollFactor(0.25, 0)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(-10)
          .setAngle(-14)
          .setScale(1.4 + Math.random() * 0.6, 1.2)
          .setAlpha(0.18);
        this.tweens.add({ targets: ray, alpha: 0.06, duration: 3000 + i * 700, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
        this.rays.push(ray);
      }
    } else {
      const tints: Record<string, number> = { temple: 0xd9b98a, dusk: 0xb8a0b0, sky: 0xbcd0ff, cave: 0x7a6ab8, forge: 0xff8a50 };
      const tint = tints[mood] ?? 0x6a6a8a;
      const alpha = mood === 'temple' ? 0.35 : mood === 'sky' ? 0.28 : mood === 'forge' ? 0.3 : 0.5;
      this.fog = this.add.tileSprite(0, VIEW_H - 170, VIEW_W, 160, 'fog').setOrigin(0, 0).setScrollFactor(0).setDepth(22).setTint(tint).setAlpha(alpha);
    }
  }

  private updateAtmosphere(time: number, dt: number) {
    const px = this.player.x;
    const py = this.player.arcade.bottom;
    const vx = this.player.arcade.velocity.x;
    for (const t of this.tufts) {
      const dx = t.img.x - px;
      let target = Math.sin(time * 0.0018 + t.phase + t.img.x * 0.01) * 6;
      if (Math.abs(dx) < 24 && Math.abs(t.img.y - py) < 20) target += Math.sign(dx || vx) * 30 * (1 - Math.abs(dx) / 24);
      t.angle += (target - t.angle) * Math.min(1, dt / 90);
      t.img.setAngle(t.angle);
    }
    if (this.fog) this.fog.tilePositionX = this.cameras.main.scrollX * 0.7 + time * 0.012;
    // camera look-ahead in the facing direction, and a peek downward during long falls
    const cam = this.cameras.main;
    const b = this.player.arcade;
    const tx = -this.player.facing * 70 * Phaser.Math.Clamp(Math.abs(b.velocity.x) / 120, 0.3, 1);
    const ty = b.velocity.y > 450 ? -70 : 30;
    cam.followOffset.x += (tx - cam.followOffset.x) * Math.min(1, dt / 600);
    cam.followOffset.y += (ty - cam.followOffset.y) * Math.min(1, dt / 400);
  }

  // ------------------------------------------------------------------ EnemyHost

  isBlockedTile(tx: number, ty: number) {
    return this.blocked.has(`${tx},${ty}`);
  }

  playerPos() {
    return { x: this.player.x, y: this.player.y };
  }

  spawnArrow(x: number, y: number, vx: number, vy: number, key = 'arrow') {
    const a = this.arrows.create(x, y, key) as Phaser.Physics.Arcade.Image;
    a.setDepth(52);
    a.setVelocity(vx, vy);
    a.setRotation(Math.atan2(vy, vx));
    if (key === 'arrow') (a.body as Phaser.Physics.Arcade.Body).setSize(14, 6);
    else (a.body as Phaser.Physics.Arcade.Body).setCircle(8, 3, 3);
    a.setData('born', this.time.now);
    const l = this.darkness.add({ x, y, radius: 60, color: 0xff8a3a, follow: a, glowAlpha: 0.3 });
    a.setData('light', l);
    audio.sfx('arrow');
  }

  // ------------------------------------------------------------------ update

  update(time: number, dt: number) {
    if (this.ended) return;
    const st = session.state;
    st.playMs += dt;
    const input = this.inputMgr.update();
    if (input.pausePressed && !this.transitioning) {
      bus.emit('ui:paused', { paused: true });
      this.scene.pause();
      return;
    }
    audio.tick();
    if (time < this.hitstopUntil) {
      this.darkness.update(time, dt);
      return;
    }
    if (this.physics.world.isPaused) this.physics.world.resume();

    if (!this.transitioning) {
      this.player.update(input, dt, time);
      this.handleEnergy(input, time, dt);
      this.handlePowers(input, dt);
    }

    // enemies
    this.updateSkylight();
    for (const c of this.enemies.getChildren()) if (c instanceof Shade) c.lit = this.isLit(c.x, c.y);
    this.enemies.getChildren().forEach((c) => (c as Enemy).think(dt));
    if (this.boss && !this.boss.dead) this.boss.update(dt);
    this.updateTwin(dt);
    this.updatePlates();
    this.checkPortalArm();
    this.cleanupProjectiles(time);
    this.updateFireSources(time);
    this.updatePuzzle(time);
    this.updateDashGhosts(time);
    this.checkProximity();
    this.checkGate();
    this.trackSafeSpot();
    this.checkBounds();

    const charged = session.energy.charge !== null;
    this.playerLight.color = charged ? 0xffa040 : 0x8f7dff;
    this.playerLight.radius = charged ? 260 : 175;
    this.playerLight.flicker = charged ? 0.06 : 0.02;
    this.playerLight.glowAlpha = charged ? 0.35 : 0.22;
    this.chargeTrail.emitting = charged;

    this.updateAtmosphere(time, dt);
    this.parallax.update(this.cameras.main);
    this.darkness.update(time, dt);
  }

  private hitstop(ms: number) {
    this.hitstopUntil = this.time.now + ms;
    this.physics.world.pause();
  }

  // ------------------------------------------------------------------ energy

  private handleEnergy(input: ReturnType<InputManager['update']>, time: number, dt: number) {
    const energy = session.energy;
    const expired = energy.update(dt);
    if (expired.length) {
      audio.sfx('fizzle');
      this.puff(this.player.x, this.player.y - 6, 0xffa040);
      this.emitCharge();
    }
    if (input.siphonPressed && energy.startSiphon()) {
      this.absorbedThisWindow = false;
      audio.sfx('siphon');
      this.player.setPose('siphon', E.siphonWindowMs);
      const ring = this.add.image(this.player.x, this.player.y, 'ring').setDepth(52).setTint(0xa898ff).setBlendMode('ADD').setScale(0.2).setAlpha(0.9);
      this.tweens.add({ targets: ring, scale: (E.siphonRadius * 2) / 120, alpha: 0, duration: E.siphonWindowMs, ease: 'Quad.out', onComplete: () => ring.destroy(), onUpdate: () => ring.setPosition(this.player.x, this.player.y) });
      bus.emit('hud:siphon', { cooldownMs: E.siphonWindowMs + E.siphonCooldownMs });
    }
    if (energy.isSiphoning) this.trySiphon(time);

    if (input.releasePressed) {
      const type = energy.release();
      if (type) {
        let dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
        const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
        if (dx === 0 && dy === 0) dx = this.player.facing;
        const len = Math.hypot(dx, dy);
        this.spawnFireball(this.player.x + (dx / len) * 16, this.player.y - 6 + (dy / len) * 16, dx / len, dy / len);
        this.player.setPose('release', 200);
        this.emitCharge();
      } else {
        audio.sfx('fizzle');
        this.puff(this.player.x + this.player.facing * 14, this.player.y - 6, 0x8f7dff);
      }
    }
  }

  private trySiphon(time: number) {
    const px = this.player.x;
    const py = this.player.y - 6;
    const R = E.siphonRadius;
    // fire arrows in flight (always absorbable inside the window)
    for (const a of this.arrows.getChildren() as Phaser.Physics.Arcade.Image[]) {
      if (!a.active) continue;
      if (Phaser.Math.Distance.Between(px, py, a.x, a.y) <= R && session.energy.absorb('FIRE')) {
        this.stream(a.x, a.y);
        this.destroyProjectile(a);
        this.absorbed(true);
      }
    }
    if (this.absorbedThisWindow) return;
    for (const s of this.fireSources) {
      if (!s.lit) continue;
      if (Phaser.Math.Distance.Between(px, py, s.x, s.y) <= R + 10 && session.energy.absorb('FIRE')) {
        this.stream(s.x, s.y);
        if (s.kind === 'torch') {
          s.lit = false;
          s.relightAt = time + E.torchRelightMs;
          s.flame.emitting = false;
          s.light.enabled = false;
          s.sprite.setTexture('torch_out');
          this.puff(s.x, s.y, 0x777777);
        }
        this.absorbed(false);
        break;
      }
    }
  }

  private absorbed(fromArrow: boolean) {
    this.absorbedThisWindow = true;
    audio.sfx('absorb');
    this.cameras.main.shake(fromArrow ? 90 : 60, fromArrow ? 0.004 : 0.002);
    if (fromArrow) this.hitstop(55);
    this.player.sprite.setTintFill(0xffd27a);
    this.time.delayedCall(70, () => this.player.sprite.clearTint());
    this.emitCharge();
  }

  private stream(x: number, y: number) {
    const em = this.add.particles(x, y, 'dot', {
      lifespan: 260,
      speed: { min: 20, max: 80 },
      scale: { start: 0.6, end: 0.1 },
      tint: [0xffd27a, 0xff8a3a],
      blendMode: 'ADD',
      moveToX: this.player.x,
      moveToY: this.player.y - 6,
      emitting: false,
    }).setDepth(53);
    em.explode(16);
    this.time.delayedCall(400, () => em.destroy());
  }

  private spawnFireball(x: number, y: number, dx: number, dy: number) {
    const f = this.fireballs.create(x, y, 'fireball') as Phaser.Physics.Arcade.Image;
    f.setDepth(52).setBlendMode('ADD');
    (f.body as Phaser.Physics.Arcade.Body).setCircle(7, 5, 5);
    f.setVelocity(dx * TUNING.fireball.speed, dy * TUNING.fireball.speed);
    f.setData('born', this.time.now);
    const l = this.darkness.add({ x, y, radius: 130, color: 0xffa040, follow: f, glowAlpha: 0.45 });
    f.setData('light', l);
    const trail = this.add.particles(0, 0, 'dot', {
      follow: f,
      lifespan: 280,
      scale: { start: 0.6, end: 0 },
      alpha: { start: 0.9, end: 0 },
      tint: [0xfff1a8, 0xffb347, 0xff5a1f],
      blendMode: 'ADD',
      frequency: 14,
    }).setDepth(51);
    f.setData('trail', trail);
    audio.sfx('release');
    this.player.arcade.setVelocityX(this.player.arcade.velocity.x - dx * 40);
  }

  private destroyProjectile(p: Phaser.Physics.Arcade.Image, sparks = false) {
    if (!p.active) return;
    if (sparks) this.sparks(p.x, p.y, 0xffb347, 5);
    const trail = p.getData('trail') as Phaser.GameObjects.Particles.ParticleEmitter | undefined;
    if (trail) {
      trail.stop();
      this.time.delayedCall(400, () => trail.destroy());
    }
    p.destroy();
  }

  private burst(f: Phaser.Physics.Arcade.Image) {
    if (!f.active) return;
    this.sparks(f.x, f.y, 0xffb347, 12);
    const flash = this.darkness.add({ x: f.x, y: f.y, radius: 160, color: 0xffa040, glowAlpha: 0.5 });
    this.tweens.add({ targets: flash, radius: 10, glowAlpha: 0, duration: 300, onComplete: () => this.darkness.remove(flash) });
    this.destroyProjectile(f);
  }

  private cleanupProjectiles(time: number) {
    const W = this.room.width * TILE;
    const H = this.room.height * TILE;
    for (const f of this.fireballs.getChildren() as Phaser.Physics.Arcade.Image[]) {
      if (time - (f.getData('born') as number) > TUNING.fireball.lifeMs || f.x < -40 || f.x > W + 40 || f.y < -40 || f.y > H + 40) this.burst(f);
    }
    for (const a of this.arrows.getChildren() as Phaser.Physics.Arcade.Image[]) {
      if (time - (a.getData('born') as number) > 3500 || a.x < -40 || a.x > W + 40) this.destroyProjectile(a);
    }
    for (const b of this.bolts.getChildren() as Phaser.Physics.Arcade.Image[]) {
      if (time - (b.getData('born') as number) > 1300 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) this.destroyProjectile(b);
    }
  }

  // ------------------------------------------------------------------ world interactions

  private updateFireSources(time: number) {
    for (const s of this.fireSources) {
      if (!s.lit && s.kind === 'torch' && time >= s.relightAt) {
        s.lit = true;
        s.flame.emitting = true;
        s.light.enabled = true;
        s.sprite.setTexture('torch');
        this.sparks(s.x, s.y, 0xffb347, 6);
      }
    }
  }

  private lightBrazier(idx: number) {
    if (!this.puzzle) return;
    const res = this.puzzle.lightResult(idx, this.time.now);
    if (res === 'wrong') {
      // wrong order: every beacon goes out
      audio.sfx('fizzle');
      this.cameras.main.shake(200, 0.004);
      this.braziers.forEach((b) => {
        this.setBrazierLit(b, false);
        this.puff(b.sprite.x, b.sprite.y - 12, 0x888888);
      });
      this.sparks(this.braziers[idx].sprite.x, this.braziers[idx].sprite.y - 10, 0x8888aa, 10);
      bus.emit('ui:toast', { title: T.toast.orderWrong[0], body: T.toast.orderWrong[1] });
      return;
    }
    if (res === 'ignored') return;
    this.setBrazierLit(this.braziers[idx], true);
    audio.sfx('light');
    if (res === 'solved') {
      session.state.set(`${this.room.def.id}:solved`);
      this.time.delayedCall(450, () => this.openDoors());
    }
  }

  private setBrazierLit(b: Brazier, lit: boolean, silent = false) {
    b.sprite.setTexture(lit ? 'brazier_on' : 'brazier_off');
    b.flame.emitting = lit;
    b.light.enabled = lit;
    if (!silent && lit) this.sparks(b.sprite.x, b.sprite.y - 10, 0xffd27a, 14);
  }

  private updatePuzzle(time: number) {
    if (!this.puzzle) return;
    for (const idx of this.puzzle.update(time)) {
      this.setBrazierLit(this.braziers[idx], false);
      this.puff(this.braziers[idx].sprite.x, this.braziers[idx].sprite.y - 12, 0x888888);
      audio.sfx('fizzle');
    }
    // flame shrinks as the timer runs out
    this.braziers.forEach((b) => {
      if (!this.puzzle!.isLit(b.index)) return;
      const left = this.puzzle!.msLeft(b.index, time);
      const k = left === Infinity ? 1 : Math.max(0.35, left / (this.room.def.brazierBurnMs ?? TUNING.brazierBurnMs));
      b.light.radius = 90 + 130 * k;
      b.flame.setScale(k < 0.4 ? 0.7 : 1);
    });
  }

  private openDoors(toast: Bi[] = T.toast.beacons) {
    this.cameras.main.shake(500, 0.004);
    audio.sfx('door');
    bus.emit('ui:toast', { title: toast[0], body: toast[1] });
    (this.doors.getChildren() as Tile[]).forEach((d, i) => {
      d.setTexture('door_on');
      this.time.delayedCall(200 + i * 120, () => {
        this.blocked.delete(`${d.ent!.tx},${d.ent!.ty}`);
        this.dust(d.x, d.y, 6, 0xbbaa99);
        this.tweens.add({ targets: d, alpha: 0, y: d.y - 10, duration: 400, onComplete: () => d.destroy() });
        (d.body as Phaser.Physics.Arcade.StaticBody).enable = false;
      });
    });
  }

  /** Flood-fill neighbouring tiles of the same group (resin columns, cracked walls). */
  private connected(group: Phaser.Physics.Arcade.StaticGroup, start: Tile): Tile[] {
    const all = group.getChildren() as Tile[];
    const out: Tile[] = [];
    const queue = [start];
    const seen = new Set<Tile>([start]);
    while (queue.length) {
      const t = queue.shift()!;
      out.push(t);
      for (const n of all) {
        if (seen.has(n) || !n.ent || !t.ent) continue;
        if (Math.abs(n.ent.tx - t.ent.tx) + Math.abs(n.ent.ty - t.ent.ty) === 1) {
          seen.add(n);
          queue.push(n);
        }
      }
    }
    return out;
  }

  private burnResin(r: Tile) {
    if (!r.active || r.getData('burning')) return;
    audio.sfx('burn');
    this.connected(this.resins, r).forEach((t, i) => {
      t.setData('burning', true);
      session.state.set(t.ent!.uid);
      this.time.delayedCall(i * 90, () => {
        this.sparks(t.x, t.y, 0xffa040, 10);
        this.puff(t.x, t.y, 0x553322);
        t.setTintFill(0xffc060);
        this.tweens.add({
          targets: t,
          alpha: 0,
          scaleY: 0.2,
          duration: 300,
          onComplete: () => {
            this.blocked.delete(`${t.ent!.tx},${t.ent!.ty}`);
            t.destroy();
          },
        });
        (t.body as Phaser.Physics.Arcade.StaticBody).enable = false;
      });
    });
  }

  private breakCracked(c: Tile) {
    if (!c.active || c.getData('breaking')) return;
    audio.sfx('break');
    this.cameras.main.shake(220, 0.007);
    this.hitstop(60);
    this.connected(this.cracked, c).forEach((t) => {
      t.setData('breaking', true);
      session.state.set(t.ent!.uid);
      this.blocked.delete(`${t.ent!.tx},${t.ent!.ty}`);
      this.debris(t.x, t.y);
      t.destroy();
    });
  }

  private breakIron(c: Tile) {
    if (!c.active || c.getData('breaking')) return;
    audio.sfx('break');
    audio.sfx('explode');
    this.cameras.main.shake(320, 0.012);
    this.hitstop(80);
    this.connected(this.irons, c).forEach((t) => {
      t.setData('breaking', true);
      session.state.set(t.ent!.uid);
      this.blocked.delete(`${t.ent!.tx},${t.ent!.ty}`);
      this.debris(t.x, t.y);
      this.sparks(t.x, t.y, 0xffb347, 6);
      t.destroy();
    });
  }

  private igniteBarrel(b: Tile) {
    if (!b.active || b.getData('fuse')) return;
    b.setData('fuse', true);
    this.tweens.add({ targets: b, scale: 1.15, yoyo: true, repeat: 2, duration: TUNING.barrel.fuseMs / 6 });
    b.setTint(0xffaa66);
    this.time.delayedCall(TUNING.barrel.fuseMs, () => this.explode(b));
  }

  private explode(b: Tile) {
    if (!b.active) return;
    const { x, y } = b;
    b.destroy();
    const R = TUNING.barrel.radius;
    audio.sfx('explode');
    this.cameras.main.shake(380, 0.012);
    this.hitstop(70);
    const em = this.add.particles(x, y, 'dot', {
      lifespan: { min: 300, max: 800 },
      speed: { min: 80, max: 360 },
      scale: { start: 1.4, end: 0 },
      tint: [0xfff1a8, 0xffb347, 0xff5a1f, 0x883311],
      blendMode: 'ADD',
      emitting: false,
    }).setDepth(53);
    em.explode(60);
    this.time.delayedCall(900, () => em.destroy());
    this.puff(x, y, 0x333333, 10);
    const flash = this.darkness.add({ x, y, radius: 340, color: 0xffa040, glowAlpha: 0.8 });
    this.tweens.add({ targets: flash, radius: 20, glowAlpha: 0, duration: 600, onComplete: () => this.darkness.remove(flash) });
    for (const e of [...this.enemies.getChildren()] as Enemy[]) {
      if (Phaser.Math.Distance.Between(x, y, e.x, e.y) < R + 20) {
        if (e instanceof Brute) e.stun();
        if (e.damage(TUNING.barrel.damage, x)) this.killEnemy(e);
      }
    }
    if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y) < R && !this.player.isInvulnerable) this.hurtPlayer(1, x);
    for (const c of [...this.cracked.getChildren()] as Tile[]) if (Phaser.Math.Distance.Between(x, y, c.x, c.y) < R + 16) this.breakCracked(c);
    for (const r of [...this.resins.getChildren()] as Tile[]) if (Phaser.Math.Distance.Between(x, y, r.x, r.y) < R + 16) this.burnResin(r);
    for (const o of [...this.barrels.getChildren()] as Tile[]) if (Phaser.Math.Distance.Between(x, y, o.x, o.y) < R + 30) this.igniteBarrel(o);
  }

  // ------------------------------------------------------------------ combat

  private fireballHitsEnemy(f: Phaser.Physics.Arcade.Image, e: Enemy) {
    if (!f.active || e.dead) return;
    if (!e.vulnerable) return; // unlit shades: fire passes straight through
    if (e instanceof Brute && e.shieldBlocks(f.x)) {
      audio.sfx('deflect');
      this.sparks(f.x, f.y, 0xddeeff, 10);
      this.destroyProjectile(f);
      return;
    }
    const dmg = e instanceof Brute && e.stunned ? 2 : TUNING.fireball.damage;
    this.burst(f);
    audio.sfx('hit');
    this.hitstop(45);
    this.cameras.main.shake(90, 0.004);
    if (e.damage(dmg, f.x)) this.killEnemy(e);
  }

  private touchEnemy(e: Enemy) {
    if (e.dead || this.transitioning) return;
    if (this.player.isTitan) {
      // a giant shrugs bandits off
      const last = (e.getData('titanHitAt') as number | undefined) ?? -9999;
      if (this.time.now - last < 600) return;
      e.setData('titanHitAt', this.time.now);
      if (!e.vulnerable) return;
      audio.sfx('hit');
      this.hitstop(60);
      this.cameras.main.shake(140, 0.007);
      this.sparks(e.x, e.y - 10, 0xff9a4a, 14);
      if (e instanceof Brute) e.stun();
      if (e.damage(PW.titan.contactDamage, this.player.x)) this.killEnemy(e);
      return;
    }
    if (e instanceof Shade && !e.lit && this.player.isDashing) return; // dash slips through darkness
    if (this.player.isDashing) {
      const dir = this.player.facing;
      this.player.cancelDash();
      this.player.arcade.setVelocity(-dir * 230, -260);
      this.player.grantInvuln(400);
      audio.sfx('hit');
      this.hitstop(70);
      this.cameras.main.shake(160, 0.007);
      this.sparks(e.x, e.y - 10, 0x9b8cff, 14);
      if (e instanceof Brute) e.stun();
      if (e.damage(1, this.player.x)) this.killEnemy(e);
      return;
    }
    if (e instanceof Brute && e.stunned) return;
    if (!this.player.isInvulnerable) this.hurtPlayer(1, e.x);
  }

  private killEnemy(e: Enemy) {
    audio.sfx('hit');
    this.puff(e.x, e.y, 0x222222, 10);
    this.sparks(e.x, e.y, 0xff8a3a, 16);
    this.enemies.remove(e);
    (e.body as Phaser.Physics.Arcade.Body).enable = false;
    e.alert.setVisible(false);
    e.setTintFill(0xffffff);
    this.tweens.add({ targets: e, alpha: 0, scaleY: 0.6, y: e.y + 10, duration: 350, onComplete: () => e.destroy() });
  }

  private hurtPlayer(amount: number, fromX: number) {
    if (this.transitioning) return;
    const st = session.state;
    st.health = Math.max(0, st.health - amount);
    audio.sfx('hurt');
    this.cameras.main.shake(180, 0.008);
    this.cameras.main.flash(120, 120, 20, 20, false);
    this.hitstop(80);
    this.player.hurt(fromX);
    this.emitHud();
    if (st.health <= 0) this.die();
  }

  private hazard() {
    if (this.transitioning) return;
    const st = session.state;
    if (!this.player.isInvulnerable || this.player.isDashing) {
      st.health = Math.max(0, st.health - 1);
      audio.sfx('hurt');
      this.emitHud();
      if (st.health <= 0) {
        this.die();
        return;
      }
    }
    this.cameras.main.flash(160, 40, 0, 0, false);
    this.cameras.main.shake(150, 0.006);
    this.player.teleport(this.lastSafe.x, this.lastSafe.y);
    this.player.grantInvuln(TUNING.player.invulnMs);
  }

  private die() {
    if (this.transitioning) return;
    this.transitioning = true;
    const st = session.state;
    st.deaths++;
    audio.sfx('death');
    this.player.frozen = true;
    this.player.sprite.setTintFill(0xffffff);
    this.sparks(this.player.x, this.player.y, 0x9b8cff, 30);
    session.energy.clear();
    session.astral.reset();
    this.emitCharge();
    this.time.delayedCall(450, () => {
      this.cameras.main.fadeOut(500, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        st.health = st.maxHealth;
        const cp = st.checkpoint;
        this.scene.restart({ room: cp.room, x: cp.x, y: cp.y, mode: 'respawn' } satisfies GameSceneData);
      });
    });
  }

  private collect(item: Tile) {
    if (!item.active || !item.ent) return;
    const st = session.state;
    st.set(item.ent.uid);
    const light = item.getData('light') as LightSource | undefined;
    if (light) this.darkness.remove(light);
    const pk = POWER_SHARDS[item.ent.kind];
    this.sparks(item.x, item.y, pk ? SHARD_COLOR[pk] : item.ent.kind === 'kineticShard' ? 0x9b8cff : 0xff5a7a, 24);
    audio.sfx('pickup');
    this.hitstop(120);
    this.cameras.main.flash(200, 180, 160, 255, false);
    const power = POWER_SHARDS[item.ent.kind];
    if (power) {
      st.powers[power] = true;
      session.astral.grant(power);
      bus.emit('ui:toast', { title: T.toast.powers[power][0], body: T.toast.powers[power][1] });
      this.emitPowers();
    } else if (item.ent.kind === 'kineticShard') {
      st.powers.dash = true;
      this.player.dashEnabled = true;
      bus.emit('ui:toast', { title: T.toast.kinetic[0], body: T.toast.kinetic[1] });
    } else {
      st.maxHealth += 1;
      st.health = st.maxHealth;
      st.shards += 1;
      bus.emit('ui:toast', { title: T.toast.heart[0], body: T.toast.heart[1] });
    }
    item.destroy();
    this.emitHud();
    session.save();
  }

  // ------------------------------------------------------------------ checks

  private checkProximity() {
    const st = session.state;
    const px = this.player.x;
    const py = this.player.y;
    // campfires = checkpoints
    for (const s of this.fireSources) {
      if (s.kind !== 'campfire') continue;
      if (Math.abs(px - s.x) < 34 && Math.abs(py - s.y) < 40) {
        const cp = st.checkpoint;
        const changed = cp.room !== this.room.def.id || Math.abs(cp.x - s.x) > 4;
        if (changed || st.health < st.maxHealth) {
          st.checkpoint = { room: this.room.def.id, x: s.x, y: s.y - 6 };
          const healed = st.health < st.maxHealth;
          st.health = st.maxHealth;
          this.emitHud();
          audio.sfx('checkpoint');
          this.sparks(s.x, s.y, 0xffd27a, 12);
          if (changed) bus.emit('ui:toast', { title: T.toast.campfire[0], body: T.toast.campfire[1] });
          else if (healed) this.sparks(px, py, 0xff5a7a, 8);
          session.save();
        }
      }
    }
    // signs
    let text: Bi | null = null;
    for (const s of this.signs) if (Math.abs(px - s.x) < 44 && Math.abs(py - s.y) < 48) text = s.text;
    if (text !== this.currentSign) {
      this.currentSign = text;
      bus.emit('ui:sign', { text });
    }
  }

  /** Gates open when the room's boss is beaten, or (no boss) when every enemy is down. They stay open. */
  private checkGate() {
    if (this.gateOpen || this.gates.getLength() === 0) return;
    const clear = this.room.def.boss ? this.bossBeaten : this.hadEnemies && this.enemies.getLength() === 0;
    if (!clear) return;
    this.gateOpen = true;
    session.state.set(`${this.room.def.id}:gate`);
    this.cameras.main.shake(600, 0.006);
    audio.sfx('door');
    if (!this.room.def.boss) bus.emit('ui:toast', { title: T.toast.gate[0], body: T.toast.gate[1] });
    (this.gates.getChildren() as Tile[]).forEach((g, i) => {
      (g.body as Phaser.Physics.Arcade.StaticBody).enable = false;
      this.blocked.delete(`${g.ent!.tx},${g.ent!.ty}`);
      this.tweens.add({ targets: g, y: g.y - 140, alpha: 0.2, delay: i * 60, duration: 900, ease: 'Quad.in', onComplete: () => g.destroy() });
    });
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    const st = session.state;
    st.set('finished');
    session.save();
    this.player.frozen = true;
    this.cameras.main.fadeOut(1200, 255, 240, 220);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      bus.emit('game:end', { timeMs: st.playMs, deaths: st.deaths, shards: st.shards, totalShards: TOTAL_SHARDS });
    });
  }

  private trackSafeSpot() {
    if (!this.player.grounded || this.player.isInvulnerable) return;
    const b = this.player.arcade;
    const ty = Math.floor((b.bottom + 2) / TILE);
    const l = Math.floor(b.left / TILE);
    const r = Math.floor(b.right / TILE);
    const ok = (tx: number) => {
      const t = tileAt(this.room, tx, ty);
      return t === SOLID || t === ONEWAY;
    };
    const hazardNear = [l - 1, l, r, r + 1].some((tx) => tileAt(this.room, tx, ty) === SPIKES || tileAt(this.room, tx, ty - 1) === SPIKES);
    if (ok(l) && ok(r) && !hazardNear) this.lastSafe = { x: this.player.x, y: this.player.y - 2 };
  }

  private checkBounds() {
    if (this.transitioning) return;
    const W = this.room.width * TILE;
    const H = this.room.height * TILE;
    const px = this.player.x;
    const py = this.player.y;
    const b = this.player.arcade;
    const out = px < 0 || px > W || py > H || py < 0;
    if (!out) return;
    const wx = this.room.def.worldX * TILE + px;
    const wy = this.room.def.worldY * TILE + py;
    const next = findRoomAt(rooms, Math.floor(wx / TILE), Math.floor(wy / TILE));
    if (next && next !== this.room) {
      this.transitioning = true;
      const vx = b.velocity.x;
      const vy = b.velocity.y;
      this.cameras.main.fadeOut(110, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.restart({
          room: next.def.id,
          x: wx - next.def.worldX * TILE,
          y: wy - next.def.worldY * TILE,
          vx,
          vy,
          facing: this.player.facing,
          mode: 'enter',
        } satisfies GameSceneData);
      });
      return;
    }
    if (py > H) {
      this.hazard();
      return;
    }
    // no neighbour: treat the edge as a wall / ceiling
    if (px < 0) {
      this.player.body.x = 0;
      b.setVelocityX(Math.max(0, b.velocity.x));
    } else if (px > W) {
      this.player.body.x = W;
      b.setVelocityX(Math.min(0, b.velocity.x));
    }
    if (py < 0) {
      this.player.body.y = 0;
      b.setVelocityY(Math.max(0, b.velocity.y));
    }
  }

  private updateDashGhosts(time: number) {
    if (!this.player.isDashing || time - this.lastGhost < 28) return;
    this.lastGhost = time;
    const s = this.player.sprite;
    const g = this.add.image(s.x, s.y, 'hero', s.frame.name).setOrigin(0.5, 1).setRotation(s.rotation).setFlipX(s.flipX).setTint(0x9b8cff).setAlpha(0.55).setDepth(19).setBlendMode('ADD');
    this.tweens.add({ targets: g, alpha: 0, duration: 220, onComplete: () => g.destroy() });
  }

  // ------------------------------------------------------------------ astral powers

  private handlePowers(input: ReturnType<InputManager['update']>, dt: number) {
    const astral = session.astral;
    for (const p of astral.update(dt)) this.removePower(p);
    if (input.cyclePressed && astral.owned.length > 1) {
      astral.cycle();
      audio.sfx('deflect');
      this.emitPowers();
    }
    if (input.powerPressed) {
      const r = astral.activate();
      if (!r || r.action === 'none') {
        audio.sfx('fizzle');
        this.puff(this.player.x, this.player.y - 6, 0x8f7dff, 4);
      } else if (r.action === 'start') this.applyPower(r.kind, false);
      else if (r.action === 'stop') this.removePower(r.kind);
      else if (r.action === 'toggle') this.toggleTwin();
      this.emitPowers();
    }
    if (this.time.now >= this.powersEmitAt && astral.owned.some((p) => astral.isActive(p) || astral.cooldownLeft(p) > 0)) {
      this.powersEmitAt = this.time.now + 200;
      this.emitPowers();
    }
  }

  /** Turn a power's effect on (also used to carry a running power into a new room, `quiet`). */
  private applyPower(p: PowerKind, quiet: boolean) {
    const pl = this.player;
    if (!quiet) audio.sfx(p === 'titan' ? 'explode' : 'absorb');
    switch (p) {
      case 'moon':
        pl.gravityScale = PW.moon.gravityScale;
        this.moonMotes = this.add.particles(0, 0, 'dot', {
          follow: pl.body, lifespan: 900, speedY: { min: -30, max: 10 }, speedX: { min: -25, max: 25 },
          scale: { start: 0.35, end: 0 }, tint: [0xdfe6ff, 0xb8c4ff, 0xffffff], blendMode: 'ADD', frequency: 45,
        }).setDepth(52);
        if (!quiet) this.sparks(pl.x, pl.y, 0xdfe6ff, 18);
        break;
      case 'skylight':
        this.beams = PW.skylight.beamOffsets.map((offset) => {
          const x = pl.x + offset;
          const img = this.add.image(x, 0, 'beam').setOrigin(0.5, 0).setScrollFactor(1, 0).setDepth(54).setBlendMode(Phaser.BlendModes.ADD).setScale(1, (VIEW_H / 512) * 1.05).setAlpha(quiet ? 0.75 : 0);
          if (!quiet) this.tweens.add({ targets: img, alpha: 0.75, duration: 300 });
          const lights = [0.15, 0.5, 0.85].map((k) => this.darkness.add({ x, y: this.cameras.main.scrollY + VIEW_H * k, radius: 190, color: 0xfff1c8, glowAlpha: 0 }));
          return { x, offset, img, lights };
        });
        this.applyAmbient();
        break;
      case 'shadow':
        this.twin = new ShadowTwin(this, pl.x - pl.facing * 30, pl.arcade.bottom);
        if (!quiet) this.puff(pl.x, pl.y, 0x4a2a8a, 8);
        break;
      case 'titan':
        if (!pl.setTitan(true)) {
          session.astral.stop('titan');
          bus.emit('ui:toast', { title: T.toast.noRoom[0], body: T.toast.noRoom[1] });
          return;
        }
        if (!quiet) {
          this.cameras.main.shake(260, 0.01);
          this.dust(pl.x, pl.arcade.bottom, 12);
        }
        break;
    }
  }

  private removePower(p: PowerKind) {
    const pl = this.player;
    switch (p) {
      case 'moon':
        pl.gravityScale = 1;
        this.moonMotes?.stop();
        this.moonMotes = null;
        break;
      case 'skylight':
        this.beams.forEach((b) => {
          b.lights.forEach((l) => this.darkness.remove(l));
          this.tweens.add({ targets: b.img, alpha: 0, duration: 300, onComplete: () => b.img.destroy() });
        });
        this.beams = [];
        this.applyAmbient();
        break;
      case 'shadow':
        if (this.twin) this.puff(this.twin.x, this.twin.centerY, 0x4a2a8a, 8);
        this.twin?.destroy();
        this.twin = null;
        break;
      case 'titan':
        if (pl.isTitan) pl.setTitan(false);
        break;
    }
    this.emitPowers();
  }

  private toggleTwin() {
    const t = this.twin;
    if (!t) return;
    if (t.planted) {
      t.follow();
      audio.sfx('siphon');
      return;
    }
    // leave the shadow standing on the ground under the hero
    const feet = this.groundBelow(this.player.x, this.player.arcade.bottom - 4);
    t.plant(this.player.x, feet);
    audio.sfx('checkpoint');
    this.puff(this.player.x, feet - 10, 0x4a2a8a, 6);
  }

  /** Top of the first floor (solid or plank) at or below y. */
  private groundBelow(x: number, y: number) {
    const tx = Math.floor(x / TILE);
    for (let ty = Math.floor(y / TILE); ty < this.room.height; ty++) {
      const t = tileAt(this.room, tx, ty);
      if (t === SOLID || t === ONEWAY || this.blocked.has(`${tx},${ty}`)) return ty * TILE;
    }
    return y;
  }

  private applyAmbient() {
    const pal = PALETTES[this.room.def.mood];
    const base = this.roomDark ? 0.93 : pal.ambientAlpha;
    this.darkness.setAmbient(this.roomDark ? 0x010006 : pal.ambient, session.astral.isActive('skylight') ? base * 0.3 : base);
  }

  private updateSkylight() {
    const active = session.astral.isActive('skylight');
    const cam = this.cameras.main;
    for (const b of this.beams) {
      b.x += (this.player.x + b.offset - b.x) * 0.04;
      b.img.x = b.x;
      b.lights.forEach((l, i) => {
        l.x = b.x;
        l.y = cam.scrollY + VIEW_H * [0.15, 0.5, 0.85][i];
      });
    }
    for (const img of this.phantomImgs) img.setAlpha(active ? 0.95 : 0.12 + Math.sin(this.time.now * 0.003 + img.x * 0.05) * 0.04);
  }

  /** Inside a Skylight beam? */
  isLit(x: number, _y: number) {
    if (!session.astral.isActive('skylight')) return false;
    return this.beams.some((b) => Math.abs(b.x - x) < PW.skylight.beamHalfWidth);
  }

  private updateTwin(dt: number) {
    const t = this.twin;
    if (!t) return;
    if (!t.update(dt, this.player)) return;
    // shoot the nearest enemy (or boss) in range
    let best: { x: number; y: number } | null = null;
    let bestD: number = PW.shadow.range;
    const consider = (x: number, y: number) => {
      const d = Phaser.Math.Distance.Between(t.x, t.centerY, x, y);
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    };
    for (const e of this.enemies.getChildren() as Enemy[]) if (!e.dead && e.vulnerable) consider(e.x, e.y);
    if (this.boss && !this.boss.dead) consider(this.boss.x, this.boss.y);
    if (!best) {
      t.resetBolt(200);
      return;
    }
    const target = best as { x: number; y: number };
    const a = Math.atan2(target.y - t.centerY, target.x - t.x);
    const bolt = this.bolts.create(t.x + Math.cos(a) * 14, t.centerY + Math.sin(a) * 14, 'shadowbolt') as Phaser.Physics.Arcade.Image;
    bolt.setDepth(52).setBlendMode(Phaser.BlendModes.ADD);
    bolt.setVelocity(Math.cos(a) * PW.shadow.boltSpeed, Math.sin(a) * PW.shadow.boltSpeed);
    bolt.setData('born', this.time.now);
    (bolt.body as Phaser.Physics.Arcade.Body).setCircle(6, 3, 3);
    const l = this.darkness.add({ x: bolt.x, y: bolt.y, radius: 60, color: 0xa98cff, follow: bolt, glowAlpha: 0.3 });
    bolt.setData('light', l);
    audio.sfx('arrow');
    t.resetBolt(PW.shadow.boltEveryMs);
  }

  // ------------------------------------------------------------------ riddles, plates, portals

  private answerRune(index: number) {
    const quiz = this.room.def.quiz;
    const id = this.room.def.id;
    if (!quiz || session.state.has(`${id}:solved`) || this.time.now < this.quizCooldownUntil) return;
    this.quizCooldownUntil = this.time.now + 900;
    const rune = this.runes.find((r) => r.index === index);
    if (!rune) return;
    if (index === quiz.correct) {
      session.state.set(`${id}:solved`);
      rune.img.setTexture('rune_on');
      audio.sfx('light');
      this.sparks(rune.img.x, rune.img.y, 0xffe39a, 24);
      this.darkness.add({ x: rune.img.x, y: rune.img.y, radius: 160, color: 0xffd27a, glowAlpha: 0.45 });
      this.time.delayedCall(450, () => this.openDoors(T.toast.quizRight));
      session.save();
    } else {
      rune.img.setTexture('rune_wrong');
      this.time.delayedCall(700, () => rune.img.active && rune.img.setTexture('rune'));
      // the rune bites back: a bolt of light to the hero
      const g = this.add.graphics().setDepth(53);
      g.lineStyle(3, 0xff6a6a, 0.9);
      g.lineBetween(rune.img.x, rune.img.y - 10, this.player.x, this.player.y - 6);
      this.tweens.add({ targets: g, alpha: 0, duration: 250, onComplete: () => g.destroy() });
      bus.emit('ui:toast', { title: T.toast.quizWrong[0], body: T.toast.quizWrong[1] });
      if (!this.player.isInvulnerable) this.hurtPlayer(TUNING.quiz.wrongDamage, rune.img.x);
    }
  }

  private updatePlates() {
    if (this.plates.length === 0) return;
    const id = this.room.def.id;
    if (session.state.has(`${id}:solved`)) return;
    const pb = this.player.arcade;
    const t = this.twin;
    for (const p of this.plates) {
      const byHero = this.player.grounded && Math.abs(this.player.x - p.x) < 22 && Math.abs(pb.bottom - p.top) < 8;
      const byTwin = !!t && t.planted && Math.abs(t.x - p.x) < 22 && Math.abs(t.feetY - p.top) < 8;
      const pressed = byHero || byTwin;
      if (pressed !== p.pressed) {
        p.pressed = pressed;
        p.img.setTexture(pressed ? 'plate_on' : 'plate');
        audio.sfx(pressed ? 'land' : 'fizzle');
      }
    }
    if (this.plates.every((p) => p.pressed)) {
      session.state.set(`${id}:solved`);
      this.plates.forEach((p) => this.sparks(p.x, p.top - 6, 0xb49cff, 14));
      this.time.delayedCall(350, () => this.openDoors(T.toast.plates));
      session.save();
    }
  }

  private checkPortalArm() {
    if (!this.portalArmed && !this.physics.overlap(this.player.body, this.portals)) this.portalArmed = true;
  }

  private usePortal() {
    if (!this.portalArmed || this.transitioning || this.ended) return;
    const def = this.room.def.portal;
    if (!def) return;
    this.transitioning = true;
    this.player.frozen = true;
    audio.sfx('pickup');
    this.cameras.main.flash(250, 180, 160, 255, false);
    let dest: { room: string; tx: number; ty: number };
    let tunnel: string | null = null;
    if ('tunnel' in def) {
      const t = TUNNELS.find((x) => x.id === def.tunnel)!;
      dest = t.exit;
      if (!session.state.has(`tunnel:${t.id}:done`)) tunnel = t.id;
    } else dest = def;
    this.cameras.main.fadeOut(450, 20, 10, 40);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (tunnel) this.scene.start('Tunnel', { tunnel });
      else this.scene.restart({ room: dest.room, x: dest.tx * TILE + TILE / 2, y: dest.ty * TILE + TILE - 20, mode: 'start' } satisfies GameSceneData);
    });
  }

  // ------------------------------------------------------------------ bosses

  private touchBoss() {
    const boss = this.boss;
    if (!boss || boss.dead || this.transitioning) return;
    const pl = this.player;
    if (pl.isDashing) {
      const dir = pl.facing;
      pl.cancelDash();
      pl.arcade.setVelocity(-dir * 260, -280);
      pl.grantInvuln(450);
      this.hitstop(70);
      this.cameras.main.shake(160, 0.007);
      this.bossDamaged(boss.hit('dash', pl.x), pl.x, pl.y);
      return;
    }
    if (pl.isTitan) {
      if (this.time.now - this.titanHitAt < 800) return;
      this.titanHitAt = this.time.now;
      pl.arcade.setVelocityX(pl.x < boss.x ? -260 : 260);
      this.cameras.main.shake(200, 0.01);
      this.bossDamaged(boss.hit('titan', pl.x), pl.x, pl.y);
      return;
    }
    if (boss.harmful && !pl.isInvulnerable) this.hurtPlayer(1, boss.x);
  }

  private titanVsMachine(m: Machine) {
    if (!this.player.isTitan || m.dead || this.time.now - this.titanHitAt < 800) return;
    this.titanHitAt = this.time.now;
    this.player.arcade.setVelocityX(-280);
    if (m.armored) m.forceState('exposed');
    this.bossDamaged(m.hit('titan', this.player.x), this.player.x + 30, this.player.y);
  }

  private bossHit(source: 'fire' | 'shadow', p: Phaser.Physics.Arcade.Image) {
    const boss = this.boss;
    if (!boss || boss.dead || !p.active) return;
    const dmg = boss.hit(source, p.x);
    if (source === 'fire') this.burst(p);
    else this.destroyProjectile(p, true);
    this.bossDamaged(dmg, p.x, p.y);
  }

  private bossDamaged(dmg: number, x: number, y: number) {
    const boss = this.boss!;
    if (dmg <= 0) {
      audio.sfx('deflect');
      this.sparks(x, y, 0xddeeff, 10);
      return;
    }
    audio.sfx('hit');
    this.hitstop(50);
    this.sparks(x, y, 0xffb347, 10 + dmg * 6);
    bus.emit('hud:boss', { name: boss.brain.spec.name, hp: boss.brain.hp, maxHp: boss.brain.maxHp });
    if (boss.dead) this.bossDefeated();
  }

  private bossDefeated() {
    const boss = this.boss!;
    const st = session.state;
    this.bossBeaten = true;
    st.set(`${this.room.def.id}:boss`);
    audio.sfx('explode');
    this.cameras.main.shake(900, 0.014);
    this.cameras.main.flash(300, 255, 230, 200, false);
    for (let i = 0; i < 5; i++) this.time.delayedCall(i * 160, () => this.sparks(boss.x + Phaser.Math.Between(-50, 50), boss.y + Phaser.Math.Between(-50, 50), 0xffb347, 24));
    boss.die();
    for (const e of [...this.enemies.getChildren()] as Enemy[]) if (e instanceof Shade) this.killEnemy(e);
    bus.emit('hud:boss', null);
    const name = boss.brain.spec.name;
    bus.emit('ui:toast', { title: { en: `${name.en} ${T.toast.boss[0].en}`, he: `${name.he} ${T.toast.boss[0].he}` }, body: T.toast.boss[1] });
    if (this.roomDark) {
      this.roomDark = false;
      this.applyAmbient();
    }
    session.save();
    if (this.room.def.finale) this.time.delayedCall(2600, () => this.finish());
  }

  spawnShade(x: number, y: number) {
    const sh = new Shade(this, x, y, this);
    this.enemies.add(sh);
    sh.arcade.setAllowGravity(false);
    this.puff(x, y, 0x2a1050, 8);
  }

  shake(ms: number, intensity: number) {
    this.cameras.main.shake(ms, intensity);
  }

  setRoomDark(dark: boolean) {
    this.roomDark = dark;
    this.applyAmbient();
  }

  hurtArea(x: number, y: number, w: number, h: number, fromX: number) {
    const b = this.player.arcade;
    if (this.player.isInvulnerable || this.transitioning) return;
    if (b.right > x && b.left < x + w && b.bottom > y && b.top < y + h) this.hurtPlayer(1, fromX);
  }

  private emitPowers() {
    const a = session.astral;
    bus.emit('hud:powers', {
      owned: [...a.owned],
      selected: a.selected,
      active: a.owned.filter((p) => a.isActive(p)),
      cooling: a.owned.filter((p) => a.cooldownLeft(p) > 0),
    });
  }

  // ------------------------------------------------------------------ fx

  private sparks(x: number, y: number, tint: number, n: number) {
    const em = this.add.particles(x, y, 'spark', {
      lifespan: { min: 200, max: 500 },
      speed: { min: 60, max: 240 },
      scale: { start: 1, end: 0 },
      gravityY: 400,
      tint,
      blendMode: 'ADD',
      emitting: false,
    }).setDepth(53);
    em.explode(n);
    this.time.delayedCall(600, () => em.destroy());
  }

  private puff(x: number, y: number, tint: number, n = 6) {
    const em = this.add.particles(x, y, 'smoke', {
      lifespan: { min: 400, max: 800 },
      speed: { min: 10, max: 50 },
      scale: { start: 0.6, end: 1.4 },
      alpha: { start: 0.5, end: 0 },
      tint,
      emitting: false,
    }).setDepth(22);
    em.explode(n);
    this.time.delayedCall(900, () => em.destroy());
  }

  private dust(x: number, y: number, n: number, tint = 0xc8b8a8) {
    const em = this.add.particles(x, y, 'smoke', {
      lifespan: 400,
      speedX: { min: -90, max: 90 },
      speedY: { min: -40, max: -5 },
      scale: { start: 0.35, end: 0.8 },
      alpha: { start: 0.45, end: 0 },
      tint,
      emitting: false,
    }).setDepth(22);
    em.explode(n);
    this.time.delayedCall(500, () => em.destroy());
  }

  private debris(x: number, y: number) {
    const em = this.add.particles(x, y, 'spark', {
      lifespan: { min: 400, max: 900 },
      speed: { min: 80, max: 260 },
      scale: { min: 1.2, max: 2.4 },
      gravityY: 900,
      tint: [0x6c6476, 0x5a5262, 0x8a8094],
      emitting: false,
    }).setDepth(22);
    em.explode(14);
    this.puff(x, y, 0x8a8094, 4);
    this.time.delayedCall(1000, () => em.destroy());
  }

  // ------------------------------------------------------------------ HUD

  private emitHud() {
    const st = session.state;
    bus.emit('hud:update', { health: st.health, maxHealth: st.maxHealth, dash: st.powers.dash });
  }

  private emitCharge() {
    const c = session.energy.charge;
    bus.emit('hud:charge', { type: c ? 'FIRE' : null, endsAt: performance.now() + (c?.msLeft ?? 0), totalMs: E.chargeMs });
  }
}
