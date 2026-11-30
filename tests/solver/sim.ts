/**
 * Headless port of the hero's movement (src/game/entities/Player.ts) and of Arcade Physics' body
 * integration and static-body separation, on the whole world laid out as one tile grid.
 * The solver uses it to find which jumps, drops and dashes actually land where, with the real tuning numbers.
 */
import { TILE, TUNING } from '../../src/shared/tuning';
import { ONEWAY, PHANTOM, SOLID, SPIKES } from '../../src/logic/roomParser';

export const VOID = 9;
const P = TUNING.player;
const G = TUNING.gravity;
const DT = 1 / 60;
const DT_MS = 1000 / 60;

export interface WorldGrid {
  /** World tile coordinate of cell (0, 0). */
  x0: number;
  y0: number;
  W: number;
  H: number;
  /** Tile values (0 empty, SOLID, ONEWAY, SPIKES, PHANTOM) or VOID outside every room. */
  cells: Uint8Array;
  /** Index of the room each cell belongs to, -1 outside. */
  roomOf: Int16Array;
  /** 1 where a removable solid (resin, cracked wall, door, gate, iron, barrel) currently stands. */
  dyn: Uint8Array;
  /** Non-zero where something the solver cares about can be touched (pickups, portals). */
  interest: Int32Array;
}

export interface Abilities {
  dash: boolean;
  moon: boolean;
  skylight: boolean;
}

export interface Frame {
  left?: boolean;
  right?: boolean;
  down?: boolean;
  jumpHeld?: boolean;
  jumpPressed?: boolean;
  dashPressed?: boolean;
}

export interface SimResult {
  died: boolean;
  /** Feet position (world grid cell) after landing, or null if it never landed. */
  land: { cx: number; cy: number; x: number; bottom: number } | null;
  touched: Set<number>;
}

export const cellIndex = (w: WorldGrid, cx: number, cy: number) => cy * w.W + cx;

export function cellAt(w: WorldGrid, cx: number, cy: number): number {
  if (cx < 0 || cy < 0 || cx >= w.W || cy >= w.H) return VOID;
  return w.cells[cy * w.W + cx];
}

export function blocksBody(w: WorldGrid, cx: number, cy: number): boolean {
  const c = cellAt(w, cx, cy);
  return c === SOLID || c === VOID || (cx >= 0 && cy >= 0 && cx < w.W && cy < w.H && w.dyn[cy * w.W + cx] === 1);
}

class Body {
  x: number; // centre
  y: number;
  vx = 0;
  vy = 0;
  ax = 0;
  dragX = 0;
  gravY = 0;
  allowGravity = true;
  maxVX: number = P.maxSpeedX;
  maxVY: number = P.maxFall;
  blockedDown = false;
  constructor(
    x: number,
    y: number,
    readonly w: number,
    readonly h: number,
  ) {
    this.x = x;
    this.y = y;
  }
  get left() {
    return this.x - this.w / 2;
  }
  get right() {
    return this.x + this.w / 2;
  }
  get top() {
    return this.y - this.h / 2;
  }
  get bottom() {
    return this.y + this.h / 2;
  }
}

/** One Arcade step: integrate (computeVelocity), move, then separate from static bodies (Y first, as gravity is vertical). */
function physicsStep(w: WorldGrid, b: Body, ab: Abilities, dropping: boolean): 'ok' | 'dead' {
  let vx = b.vx;
  let vy = b.vy;
  if (b.allowGravity) vy += (G + b.gravY) * DT;
  if (b.ax) vx += b.ax * DT;
  else if (b.dragX) {
    const drag = b.dragX * DT;
    if (vx - drag > 0) vx -= drag;
    else if (vx + drag < 0) vx += drag;
    else vx = 0;
  }
  vx = Math.max(-b.maxVX, Math.min(b.maxVX, vx));
  vy = Math.max(-b.maxVY, Math.min(b.maxVY, vy));
  b.vx = vx;
  b.vy = vy;
  const dx = vx * DT;
  const dy = vy * DT;
  b.x += dx;
  b.y += dy;
  b.blockedDown = false;

  const c0 = Math.floor(b.left / TILE);
  const c1 = Math.floor((b.right - 0.001) / TILE);
  const r0 = Math.floor(b.top / TILE);
  const r1 = Math.floor((b.bottom - 0.001) / TILE);
  for (let cy = r0; cy <= r1; cy++) {
    for (let cx = c0; cx <= c1; cx++) {
      const c = cellAt(w, cx, cy);
      const tl = cx * TILE;
      const tt = cy * TILE;
      if (c === SPIKES) {
        // spike zone: lower half of the tile
        if (b.right > tl && b.left < tl + TILE && b.bottom > tt + TILE / 2 && b.top < tt + TILE) return 'dead';
        continue;
      }
      const oneway = c === ONEWAY || (c === PHANTOM && ab.skylight);
      const solid = blocksBody(w, cx, cy);
      if (!solid && !oneway) continue;
      // overlap test against the current position (earlier separations may have moved the body)
      const zt = tt;
      const zb = oneway ? tt + TILE * 0.3 : tt + TILE;
      if (!(b.right > tl && b.left < tl + TILE && b.bottom > zt && b.top < zb)) continue;
      if (oneway) {
        if (dropping || b.vy < 0) continue;
        const ov = b.bottom - zt;
        if (dy > 0 && ov <= Math.abs(dy) + 4) {
          b.y -= ov;
          b.vy = 0;
          b.blockedDown = true;
        }
        continue;
      }
      if (c === VOID && dy > 0 && b.bottom - zt <= Math.abs(dy) + 4) return 'dead'; // fell out of the world
      // Y first
      if (dy > 0) {
        const ov = b.bottom - zt;
        if (ov <= Math.abs(dy) + 4) {
          b.y -= ov;
          b.vy = 0;
          b.blockedDown = true;
          continue;
        }
      } else if (dy < 0) {
        const ov = zb - b.top;
        if (ov <= Math.abs(dy) + 4) {
          b.y += ov;
          b.vy = 0;
          continue;
        }
      }
      // then X
      if (dx > 0) {
        const ov = b.right - tl;
        if (ov <= Math.abs(dx) + 4) {
          b.x -= ov;
          b.vx = 0;
        }
      } else if (dx < 0) {
        const ov = tl + TILE - b.left;
        if (ov <= Math.abs(dx) + 4) {
          b.x += ov;
          b.vx = 0;
        }
      }
    }
  }
  return 'ok';
}

/** The hero's per-frame control logic (Player.update), minus cosmetics. */
class Hero {
  facing: 1 | -1 = 1;
  coyote = 0;
  buffer = 0;
  dashMs = 0;
  dashCooldown = 0;
  airDashUsed = false;
  speedCap: number = P.maxSpeedX;
  dropUntil = 0;
  time = 0;
  constructor(
    readonly b: Body,
    readonly ab: Abilities,
    readonly moon: boolean,
  ) {}

  update(input: Frame) {
    const b = this.b;
    const grounded = b.blockedDown;
    const dt = DT_MS;
    this.time += dt;
    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (grounded) this.airDashUsed = false;
    if (this.dashMs > 0) {
      this.dashMs -= dt;
      b.allowGravity = false;
      const t = 1 - Math.max(0, this.dashMs) / TUNING.dash.durationMs;
      this.speedCap = TUNING.dash.speed;
      b.maxVX = this.speedCap;
      b.vx = this.facing * (TUNING.dash.speed + (P.maxSpeedX * 1.2 - TUNING.dash.speed) * t * t);
      b.vy = 0;
      if (this.dashMs <= 0) {
        b.allowGravity = true;
        this.speedCap = P.maxSpeedX * 1.15;
        b.maxVX = this.speedCap;
        b.vx = this.facing * this.speedCap;
      }
      return;
    }
    // horizontal
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let accel = grounded ? P.groundAccel : P.airAccel;
    if (dir !== 0) {
      this.facing = dir as 1 | -1;
      if (Math.sign(b.vx) === -dir) accel *= P.turnAccelMultiplier;
      b.ax = dir * accel;
      b.dragX = 0;
    } else {
      b.ax = 0;
      b.dragX = grounded ? P.groundDrag : P.airDrag;
    }
    this.speedCap = Math.max(P.maxSpeedX, this.speedCap - 900 * (dt / 1000));
    b.maxVX = this.speedCap;
    // jump
    this.coyote = grounded ? P.coyoteMs : Math.max(0, this.coyote - dt);
    this.buffer = input.jumpPressed ? P.jumpBufferMs : Math.max(0, this.buffer - dt);
    if (input.jumpPressed && input.down && grounded) {
      this.dropUntil = this.time + 220;
      this.buffer = 0;
    } else if (this.buffer > 0 && this.coyote > 0) {
      b.vy = P.jumpVelocity;
      this.coyote = 0;
      this.buffer = 0;
    }
    // gravity shaping (and Moon Drift)
    let extra = 0;
    let maxFall: number = P.maxFall;
    const vy = b.vy;
    if (!grounded) {
      if (vy < 0 && !input.jumpHeld) extra = P.releaseGravity;
      else if (Math.abs(vy) < P.apexThreshold && input.jumpHeld) extra = P.apexGravity;
      else if (vy > 0) extra = P.fallGravity;
      if (vy > 0 && input.down) {
        extra = P.fastFallGravity;
        maxFall = P.maxFallFast;
      }
    }
    if (this.moon) {
      const M = TUNING.powers.moon;
      b.gravY = G * ((1 + extra) * M.gravityScale - 1);
      b.maxVY = Math.min(maxFall, M.maxFall);
    } else {
      b.gravY = extra * G;
      b.maxVY = maxFall;
    }
    // dash
    if (input.dashPressed && this.ab.dash && this.dashCooldown <= 0 && (grounded || !this.airDashUsed)) {
      if (dir !== 0) this.facing = dir as 1 | -1;
      this.dashMs = TUNING.dash.durationMs;
      this.dashCooldown = TUNING.dash.durationMs + TUNING.dash.cooldownMs;
      if (!grounded) this.airDashUsed = true;
    }
  }

  /** Entering another room restarts the scene: a fresh Player keeps only position and velocity. */
  enterRoom() {
    this.coyote = 0;
    this.buffer = 0;
    this.dashMs = 0;
    this.airDashUsed = false;
    this.speedCap = P.maxSpeedX;
    this.b.allowGravity = true;
    this.b.maxVX = P.maxSpeedX;
    this.b.gravY = 0;
    this.b.ax = 0;
    if (this.b.vy < 0) this.b.vy = Math.min(this.b.vy, -420);
    this.b.vx = Math.max(-P.maxSpeedX, Math.min(P.maxSpeedX, this.b.vx));
  }
}

export interface MacroSpec {
  /** Input for frame i. */
  input: (i: number) => Frame;
  /** Start moving at full speed in this direction (a run-up). */
  runStart: -1 | 0 | 1;
  moon: boolean;
  maxFrames: number;
}

/** Run one macro from a standing spot (feet on the top of cell (cx, cy + 1), centred in column cx). */
export function simulate(w: WorldGrid, ab: Abilities, cx: number, cy: number, m: MacroSpec): SimResult {
  const touched = new Set<number>();
  const b = new Body(cx * TILE + TILE / 2, (cy + 1) * TILE - P.bodyH / 2, P.bodyW, P.bodyH);
  b.blockedDown = true;
  b.vx = m.runStart * P.maxSpeedX;
  const hero = new Hero(b, ab, m.moon);
  if (m.runStart) hero.facing = m.runStart;
  let airborne = false;
  let room = w.roomOf[cellIndex(w, cx, cy)];
  for (let i = 0; i < m.maxFrames; i++) {
    const input = m.input(i);
    hero.update(input);
    const res = physicsStep(w, b, ab, hero.time < hero.dropUntil);
    if (res === 'dead') return { died: true, land: null, touched };
    // touch interests
    const c0 = Math.floor(b.left / TILE);
    const c1 = Math.floor((b.right - 0.001) / TILE);
    const r0 = Math.floor(b.top / TILE);
    const r1 = Math.floor((b.bottom - 0.001) / TILE);
    for (let yy = r0; yy <= r1; yy++)
      for (let xx = c0; xx <= c1; xx++) {
        if (xx < 0 || yy < 0 || xx >= w.W || yy >= w.H) continue;
        const k = yy * w.W + xx;
        if (w.interest[k]) touched.add(k);
      }
    // room change (by the body centre, as GameScene.checkBounds does)
    const ccx = Math.floor(b.x / TILE);
    const ccy = Math.floor(b.y / TILE);
    const nr = ccx >= 0 && ccy >= 0 && ccx < w.W && ccy < w.H ? w.roomOf[ccy * w.W + ccx] : -1;
    if (nr === -1) {
      // outside every room: below = fell out (hazard); sides/top are clamped walls in the game
      const above = ccx >= 0 && ccy - 1 >= 0 && ccx < w.W && ccy - 1 < w.H ? w.roomOf[(ccy - 1) * w.W + ccx] : -1;
      if (above !== -1 && b.vy >= 0) return { died: true, land: null, touched };
    } else if (nr !== room) {
      room = nr;
      hero.enterRoom();
    }
    if (!b.blockedDown) airborne = true;
    else if (airborne && b.vy >= 0 && i > 1) {
      const fx = Math.floor(b.x / TILE);
      const fy = Math.floor((b.bottom - 1) / TILE);
      return { died: false, land: { cx: fx, cy: fy, x: b.x, bottom: b.bottom }, touched };
    }
    if (!airborne && i > 45) return { died: false, land: null, touched };
  }
  return { died: false, land: null, touched };
}
