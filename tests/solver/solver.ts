/**
 * World solver: plays the whole game headlessly to prove every room can be reached and finished.
 *
 * The world is laid out as one grid. Standing spots are nodes; edges are walks to the next tile and
 * "macros" (jumps, running jumps, short hops, drops, dashes, Moon Drift jumps) simulated with the real
 * movement code (sim.ts). Progression is a fixpoint: explore, then collect powers, burn resin, break walls,
 * solve puzzles, beat bosses and walk through portals that the reachable area allows, and explore again,
 * until nothing changes. Puzzle and boss rules mirror GameScene: see the conditions below.
 */
import { ROOMS, START_ROOM } from '../../src/logic/world';
import { TUNNELS } from '../../src/logic/tunnels';
import { planRun } from '../../src/logic/Runner3D';
import { BossKind, ONEWAY, ParsedRoom, parseRoom, PHANTOM, POWER_SHARDS, PowerKind, RoomEntity, SOLID, SPIKES } from '../../src/logic/roomParser';
import { TILE, TUNING } from '../../src/shared/tuning';
import { Abilities, blocksBody, cellAt, Frame, MacroSpec, simulate, VOID, WorldGrid } from './sim';

export interface WEnt {
  ri: number;
  room: ParsedRoom;
  e: RoomEntity;
  cx: number;
  cy: number;
}

interface Group {
  id: string;
  kind: 'resin' | 'cracked' | 'iron' | 'barrel' | 'door' | 'gate';
  ri: number;
  cells: number[];
}

export interface SolveReport {
  finished: boolean;
  roomsReached: Set<string>;
  roomsNotReached: string[];
  pickups: { uid: string; got: boolean }[];
  events: string[];
  stuck: { room: string; tx: number; ty: number }[];
  nodes: number;
  /** Which progression stage (event count) each room was first reached at. */
  firstReach: Map<string, number>;
}

/** Requirements to beat each boss (see BossBrain damage rules). */
export const BOSS_NEEDS: Record<BossKind, PowerKind[]> = {
  warlord: [],
  wyrm: [],
  colossus: ['skylight'],
  machine: ['titan', 'skylight'],
};

const DYN_KINDS: Record<string, Group['kind']> = { resin: 'resin', cracked: 'cracked', iron: 'iron', barrel: 'barrel', door: 'door', gate: 'gate' };

export function buildWorld() {
  const rooms = ROOMS.map(parseRoom);
  const x0 = Math.min(...rooms.map((r) => r.def.worldX));
  const y0 = Math.min(...rooms.map((r) => r.def.worldY));
  const x1 = Math.max(...rooms.map((r) => r.def.worldX + r.width));
  const y1 = Math.max(...rooms.map((r) => r.def.worldY + r.height));
  const W = x1 - x0;
  const H = y1 - y0;
  const w: WorldGrid = {
    x0,
    y0,
    W,
    H,
    cells: new Uint8Array(W * H).fill(VOID),
    roomOf: new Int16Array(W * H).fill(-1),
    dyn: new Uint8Array(W * H),
    interest: new Int32Array(W * H),
  };
  const ents: WEnt[] = [];
  rooms.forEach((r, ri) => {
    for (let ty = 0; ty < r.height; ty++)
      for (let tx = 0; tx < r.width; tx++) {
        const k = (r.def.worldY + ty - y0) * W + (r.def.worldX + tx - x0);
        w.cells[k] = r.grid[ty * r.width + tx];
        w.roomOf[k] = ri;
      }
    for (const e of r.entities) ents.push({ ri, room: r, e, cx: r.def.worldX + e.tx - x0, cy: r.def.worldY + e.ty - y0 });
  });
  // removable solids, grouped like GameScene.connected() (orthogonal neighbours of the same kind)
  const groups: Group[] = [];
  const groupOf = new Map<number, Group>();
  const k = (e: WEnt) => e.cy * W + e.cx;
  for (const ri of rooms.keys()) {
    const mine = ents.filter((e) => e.ri === ri && DYN_KINDS[e.e.kind]);
    const seen = new Set<WEnt>();
    for (const e of mine) {
      if (seen.has(e)) continue;
      const kind = DYN_KINDS[e.e.kind];
      const comp: WEnt[] = [];
      const q = [e];
      seen.add(e);
      while (q.length) {
        const t = q.shift()!;
        comp.push(t);
        if (kind === 'barrel') break;
        for (const n of mine)
          if (!seen.has(n) && n.e.kind === t.e.kind && Math.abs(n.cx - t.cx) + Math.abs(n.cy - t.cy) === 1) {
            seen.add(n);
            q.push(n);
          }
      }
      // doors and gates open per room, not per component
      const id = kind === 'door' || kind === 'gate' ? `${rooms[ri].def.id}:${kind}` : `${rooms[ri].def.id}:${kind}:${comp[0].e.tx},${comp[0].e.ty}`;
      let g = groups.find((x) => x.id === id);
      if (!g) groups.push((g = { id, kind, ri, cells: [] }));
      for (const c of comp) {
        g.cells.push(k(c));
        groupOf.set(k(c), g);
        w.dyn[k(c)] = 1;
      }
    }
  }
  // touchable things
  ents.forEach((e, i) => {
    const kind = e.e.kind;
    if (kind === 'healthShard' || kind === 'kineticShard' || POWER_SHARDS[kind]) w.interest[e.cy * W + e.cx] = i + 1;
    if (kind === 'portal') {
      w.interest[e.cy * W + e.cx] = i + 1;
      if (e.cy > 0) w.interest[(e.cy - 1) * W + e.cx] = i + 1;
    }
  });
  return { w, rooms, ents, groups, groupOf };
}

type World = ReturnType<typeof buildWorld>;

// ------------------------------------------------------------------ macros

const hold = (f: Frame) => () => f;

function macroSet(ab: Abilities, onPlank: boolean, runway: (dir: -1 | 1) => boolean, edge: (dir: -1 | 1) => boolean): MacroSpec[] {
  const out: MacroSpec[] = [];
  const grav = ab.moon ? [false, true] : [false];
  for (const moon of grav) {
    const maxFrames = moon ? 320 : 200;
    // straight up (short and full)
    out.push({ runStart: 0, moon, maxFrames, input: (i) => ({ jumpPressed: i === 0, jumpHeld: i < 6 }) });
    out.push({ runStart: 0, moon, maxFrames, input: (i) => ({ jumpPressed: i === 0, jumpHeld: true }) });
    for (const dir of [-1, 1] as const) {
      const d = (on: boolean): Frame => (on ? (dir < 0 ? { left: true } : { right: true }) : {});
      const run = runway(dir) ? dir : 0;
      // walk off a ledge
      if (!moon && edge(dir)) out.push({ runStart: run, moon, maxFrames, input: () => d(true) });
      // jumps: tap / full, with the direction held all the way or let go early
      for (const jh of [7, 400]) {
        for (const dh of [400, 9, 20]) {
          out.push({ runStart: run, moon, maxFrames, input: (i) => ({ ...d(i < dh), jumpPressed: i === 0, jumpHeld: i < jh }) });
        }
      }
      // standing jump, then steer (to get round a ledge above)
      for (const from of [12, 22]) out.push({ runStart: 0, moon, maxFrames, input: (i) => ({ ...d(i >= from), jumpPressed: i === 0, jumpHeld: true }) });
      if (ab.dash) {
        out.push({ runStart: run, moon, maxFrames, input: (i) => ({ ...d(true), dashPressed: i === 0 }) });
        for (const at of [6, 16, 26, 38]) {
          out.push({ runStart: run, moon, maxFrames, input: (i) => ({ ...d(true), jumpPressed: i === 0, jumpHeld: true, dashPressed: i === at }) });
        }
        out.push({ runStart: run, moon, maxFrames, input: (i) => ({ ...d(i < 34), jumpPressed: i === 0, jumpHeld: true, dashPressed: i === 20 }) });
        if (!moon && edge(dir)) out.push({ runStart: run, moon, maxFrames, input: (i) => ({ ...d(true), dashPressed: i === 8 }) });
      }
    }
  }
  if (onPlank) {
    out.push({ runStart: 0, moon: false, maxFrames: 200, input: (i) => ({ down: i < 2, jumpPressed: i === 0, jumpHeld: i === 0 }) });
    for (const dir of [-1, 1] as const)
      out.push({ runStart: 0, moon: false, maxFrames: 200, input: (i) => ({ down: i < 2, jumpPressed: i === 0, jumpHeld: i === 0, ...(i > 4 ? (dir < 0 ? { left: true } : { right: true }) : {}) }) });
  }
  void hold;
  return out;
}

// ------------------------------------------------------------------ solver

export class Solver {
  readonly world: World;
  ab: Abilities = { dash: false, moon: false, skylight: false };
  powers = new Set<PowerKind | 'dash'>();
  got = new Set<string>();
  opened = new Set<string>();
  done = new Set<string>(); // solved rooms, beaten bosses, opened gates
  events: string[] = [];
  finished = false;
  private cache = new Map<number, { to: number[]; touched: number[]; dies: boolean }>();
  reach = new Set<number>();
  firstReach = new Map<string, number>();

  /** Powers that are never granted (to prove they are needed). */
  constructor(readonly banned: ReadonlySet<PowerKind | 'dash'> = new Set()) {
    this.world = buildWorld();
  }

  get w() {
    return this.world.w;
  }

  node(cx: number, cy: number) {
    return cy * this.w.W + cx;
  }

  supports(cx: number, cy: number) {
    const c = cellAt(this.w, cx, cy);
    if (c === VOID) return false;
    return c === SOLID || c === ONEWAY || (c === PHANTOM && this.ab.skylight) || this.w.dyn[cy * this.w.W + cx] === 1;
  }

  standable(cx: number, cy: number) {
    const w = this.w;
    if (cx < 0 || cy < 1 || cx >= w.W || cy >= w.H - 1) return false;
    if (w.roomOf[cy * w.W + cx] < 0) return false;
    if (cellAt(w, cx, cy) === SPIKES) return false;
    return this.supports(cx, cy + 1) && !blocksBody(w, cx, cy) && !blocksBody(w, cx, cy - 1);
  }

  private onPlank(cx: number, cy: number) {
    const c = cellAt(this.w, cx, cy + 1);
    return c === ONEWAY || (c === PHANTOM && this.ab.skylight);
  }

  private snap(land: { cx: number; cy: number; x: number }): number | null {
    if (this.standable(land.cx, land.cy)) return this.node(land.cx, land.cy);
    const half = TUNING.player.bodyW / 2;
    for (const cx of [Math.floor((land.x - half) / TILE), Math.floor((land.x + half - 0.01) / TILE)])
      if (this.standable(cx, land.cy)) return this.node(cx, land.cy);
    return null;
  }

  edges(n: number) {
    let e = this.cache.get(n);
    if (e) return e;
    const W = this.w.W;
    const cx = n % W;
    const cy = Math.floor(n / W);
    const to = new Set<number>();
    const touched = new Set<number>();
    let dies = false;
    const macros = macroSet(
      this.ab,
      this.onPlank(cx, cy),
      (dir) => this.standable(cx - dir, cy),
      (dir) => !this.standable(cx + dir, cy) && !blocksBody(this.w, cx + dir, cy) && !blocksBody(this.w, cx + dir, cy - 1),
    );
    for (const m of macros) {
      const r = simulate(this.w, this.ab, cx, cy, m);
      if (r.died) {
        dies = true;
        continue;
      }
      if (!r.land) continue;
      const t = this.snap(r.land);
      if (t === null || t === n) continue;
      to.add(t);
      r.touched.forEach((k) => touched.add(k));
    }
    for (const d of [-1, 1]) if (this.standable(cx + d, cy)) to.add(this.node(cx + d, cy));
    for (const k of [n, n - W]) if (this.w.interest[k]) touched.add(k);
    e = { to: [...to], touched: [...touched], dies };
    this.cache.set(n, e);
    return e;
  }

  private portalTarget(entIndex: number): number | null {
    const pe = this.world.ents[entIndex];
    const def = pe.room.def.portal;
    if (!def) return null;
    let dest: { room: string; tx: number; ty: number };
    if ('tunnel' in def) {
      const t = TUNNELS.find((x) => x.id === def.tunnel);
      if (!t || !planRun(t)) return null;
      dest = t.exit;
    } else dest = def;
    const r = this.world.rooms.find((x) => x.def.id === dest.room);
    if (!r) return null;
    const cx = r.def.worldX + dest.tx - this.w.x0;
    const cy = r.def.worldY + dest.ty - this.w.y0;
    return this.standable(cx, cy) ? this.node(cx, cy) : null;
  }

  startNode() {
    const s = this.world.ents.find((e) => e.room.def.id === START_ROOM && e.e.kind === 'spawn')!;
    return this.node(s.cx, s.cy);
  }

  /** Breadth-first search over standing spots; touching a pickup does not change abilities until the next round. */
  explore() {
    const start = this.startNode();
    const seen = new Set<number>([start]);
    const q = [start];
    const touched = new Set<number>();
    while (q.length) {
      const n = q.pop()!;
      const e = this.edges(n);
      for (const t of e.to)
        if (!seen.has(t)) {
          seen.add(t);
          q.push(t);
        }
      for (const k of e.touched) {
        touched.add(k);
        const ent = this.w.interest[k] - 1;
        if (this.world.ents[ent]?.e.kind === 'portal') {
          const t = this.portalTarget(ent);
          if (t !== null && !seen.has(t)) {
            seen.add(t);
            q.push(t);
          }
        }
      }
    }
    this.reach = seen;
    for (const n of seen) {
      const id = this.world.rooms[this.w.roomOf[n]].def.id;
      if (!this.firstReach.has(id)) this.firstReach.set(id, this.events.length);
    }
    return touched;
  }

  private nodesIn(ri: number) {
    return [...this.reach].filter((n) => this.w.roomOf[n] === ri);
  }

  private center(n: number) {
    const cx = n % this.w.W;
    const cy = Math.floor(n / this.w.W);
    return { x: cx * TILE + TILE / 2, y: (cy + 1) * TILE - TUNING.player.bodyH / 2, cx, cy };
  }

  /** Can the hero get a fire charge in this room (siphon a reachable flame, or catch an archer's or boss's bolts)? */
  hasFire(ri: number) {
    const room = this.world.rooms[ri];
    if (room.entities.some((e) => e.kind === 'archer')) return true;
    if (room.def.boss === 'wyrm' || room.def.boss === 'machine') return true;
    const flames = this.world.ents.filter((e) => e.ri === ri && (e.e.kind === 'torch' || e.e.kind === 'campfire'));
    const nodes = this.nodesIn(ri);
    for (const f of flames) {
      const fx = f.cx * TILE + TILE / 2;
      const fy = (f.cy + 1) * TILE - (f.e.kind === 'torch' ? 34 : 16);
      for (const n of nodes) {
        const c = this.center(n);
        // siphon circle around the hero; the jump adds reach upward
        for (const lift of [0, 40, 80]) if (Math.hypot(c.x - fx, c.y - 6 - lift - fy) <= TUNING.energy.siphonRadius + 10) return true;
      }
    }
    return false;
  }

  /** Can a fireball (8 directions, from standing or mid-jump) hit this rectangle from a reachable spot in the room? */
  canShoot(ri: number, rect: { x: number; y: number; w: number; h: number }, targetCells: Set<number> = new Set()) {
    const W = this.w.W;
    const range = TUNING.fireball.speed * (TUNING.fireball.lifeMs / 1000);
    const dirs = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => [dx, dy])).filter(([a, b]) => a || b);
    for (const n of this.nodesIn(ri)) {
      const c = this.center(n);
      for (let lift = 0; lift <= 96; lift += 32) {
        if (lift && blocksBody(this.w, c.cx, c.cy - 1 - lift / 32)) break;
        for (const [dx, dy] of dirs) {
          const len = Math.hypot(dx, dy);
          const ux = dx / len;
          const uy = dy / len;
          let x = c.x + ux * 16;
          let y = c.y - lift - 6 + uy * 16;
          for (let d = 0; d < range; d += 4, x += ux * 4, y += uy * 4) {
            if (x > rect.x - 7 && x < rect.x + rect.w + 7 && y > rect.y - 7 && y < rect.y + rect.h + 7) return true;
            const k = Math.floor(y / TILE) * W + Math.floor(x / TILE);
            const cell = cellAt(this.w, Math.floor(x / TILE), Math.floor(y / TILE));
            if (cell === SOLID || cell === VOID) break;
            if (this.w.dyn[k] && !targetCells.has(k)) break;
          }
        }
      }
    }
    return false;
  }

  /** A reachable spot from which a dash (or a Titan's shove) meets one of these cells at body height. */
  private canTouchSide(ri: number, cells: number[], reach: number, needHeadroom: number) {
    const set = new Set(cells);
    const W = this.w.W;
    for (const n of this.nodesIn(ri)) {
      const c = this.center(n);
      let room = true;
      for (let h = 1; h <= needHeadroom; h++) if (blocksBody(this.w, c.cx, c.cy - 1 - h)) room = false;
      if (!room) continue;
      for (const dir of [-1, 1])
        for (const row of [c.cy, c.cy - 1]) {
          for (let k = 1; k <= reach; k++) {
            const cell = row * W + c.cx + dir * k;
            if (set.has(cell)) return true;
            if (blocksBody(this.w, c.cx + dir * k, row)) break;
          }
        }
    }
    return false;
  }

  private open(g: Group) {
    for (const k of g.cells) this.w.dyn[k] = 0;
    this.opened.add(g.id);
    this.events.push(`open ${g.id}`);
    this.invalidateNear(g.cells);
  }

  private grant(p: PowerKind | 'dash') {
    if (this.powers.has(p) || this.banned.has(p)) return;
    this.powers.add(p);
    this.events.push(`power ${p}`);
    if (p === 'dash' || p === 'moon' || p === 'skylight') {
      this.ab = { ...this.ab, [p]: true };
      this.cache.clear(); // movement changed
    }
  }

  /** One round of "what does the reachable area let us do now?" Returns true if anything changed. */
  progress(touched: Set<number>): boolean {
    const before = this.events.length;
    const { rooms, ents, groups } = this.world;
    for (const k of touched) {
      const e = ents[this.w.interest[k] - 1];
      if (!e || this.got.has(e.e.uid)) continue;
      if (e.e.kind === 'portal') continue;
      this.got.add(e.e.uid);
      this.events.push(`pickup ${e.e.uid}`);
      if (e.e.kind === 'kineticShard') this.grant('dash');
      const p = POWER_SHARDS[e.e.kind];
      if (p) this.grant(p);
    }
    const roomReached = (ri: number) => this.nodesIn(ri).length > 0;
    for (const g of groups) {
      if (this.opened.has(g.id) || !roomReached(g.ri)) continue;
      const room = rooms[g.ri];
      const cellRect = (k: number) => ({ x: (k % this.w.W) * TILE, y: Math.floor(k / this.w.W) * TILE, w: TILE, h: TILE });
      let ok = false;
      if (g.kind === 'resin' || g.kind === 'barrel') {
        ok = this.hasFire(g.ri) && g.cells.some((k) => this.canShoot(g.ri, cellRect(k), new Set(g.cells)));
      } else if (g.kind === 'cracked') {
        ok = this.powers.has('dash') && this.canTouchSide(g.ri, g.cells, 3, 0);
      } else if (g.kind === 'iron') {
        ok = this.powers.has('titan') && this.canTouchSide(g.ri, g.cells, 1, 1);
      } else if (g.kind === 'door') {
        ok = this.roomSolved(g.ri);
      } else if (g.kind === 'gate') {
        const needs = room.def.boss ? BOSS_NEEDS[room.def.boss] : [];
        const shades = room.entities.some((e) => e.kind === 'shade');
        ok = needs.every((p) => this.powers.has(p)) && (!shades || this.powers.has('skylight'));
      }
      if (ok) this.open(g);
    }
    // finale
    rooms.forEach((r, ri) => {
      if (!r.def.finale || this.finished || !roomReached(ri)) return;
      const needs = r.def.boss ? BOSS_NEEDS[r.def.boss] : [];
      if (needs.every((p) => this.powers.has(p))) {
        this.finished = true;
        this.events.push(`finale ${r.def.id}`);
      }
    });
    return this.events.length !== before;
  }

  /** The room's door puzzle: braziers, the riddle, or the pressure plates. */
  roomSolved(ri: number): boolean {
    const room = this.world.rooms[ri];
    const id = room.def.id;
    if (this.done.has(id)) return true;
    const mine = this.world.ents.filter((e) => e.ri === ri);
    const braziers = mine.filter((e) => e.e.kind === 'brazier');
    const runes = mine.filter((e) => e.e.kind === 'rune');
    const plates = mine.filter((e) => e.e.kind === 'plate');
    let ok = false;
    if (braziers.length) {
      ok =
        this.hasFire(ri) &&
        braziers.every((b) => this.canShoot(ri, { x: b.cx * TILE + TILE / 2 - (TILE + 8) / 2, y: (b.cy + 1) * TILE - 20 - (TILE + 16) / 2, w: TILE + 8, h: TILE + 16 }));
    } else if (runes.length && room.def.quiz) {
      const r = runes[room.def.quiz.correct];
      ok = !!r && this.hasFire(ri) && this.canShoot(ri, { x: r.cx * TILE, y: (r.cy + 1) * TILE - 48, w: TILE, h: 48 });
    } else if (plates.length) {
      const stand = plates.every((p) => this.reach.has(this.node(p.cx, p.cy)));
      ok = stand && (plates.length === 1 || (plates.length === 2 && this.powers.has('shadow')));
    }
    if (ok) {
      this.done.add(id);
      this.events.push(`solve ${id}`);
    }
    return ok;
  }

  run(maxRounds = 80) {
    for (let i = 0; i < maxRounds; i++) {
      const touched = this.explore();
      if (!this.progress(touched)) {
        // pickups are granted in progress(); one more exploration with the final state
        break;
      }
    }
  }

  /** Rooms and pickups reachable right now (after run()). */
  snapshot() {
    const rooms = new Set<string>();
    for (const n of this.reach) rooms.add(this.world.rooms[this.w.roomOf[n]].def.id);
    const pickups = new Set<string>();
    for (const n of this.reach) {
      for (const k of this.edges(n).touched) {
        const e = this.world.ents[this.w.interest[k] - 1];
        if (e && e.e.kind !== 'portal') pickups.add(e.e.uid);
      }
    }
    return { rooms, pickups };
  }

  /** Close one opened lock again (everything else stays as solved) and report what becomes unreachable. */
  withLockClosed(groupId: string) {
    const g = this.world.groups.find((x) => x.id === groupId)!;
    const before = this.snapshot();
    const reach0 = this.reach;
    for (const k of g.cells) this.w.dyn[k] = 1;
    this.invalidateNear(g.cells);
    this.explore();
    const after = this.snapshot();
    for (const k of g.cells) this.w.dyn[k] = 0;
    this.invalidateNear(g.cells);
    this.reach = reach0;
    return {
      lostRooms: [...before.rooms].filter((r) => !after.rooms.has(r)),
      lostPickups: [...before.pickups].filter((p) => !after.pickups.has(p)),
    };
  }

  private invalidateNear(cells: number[]) {
    const W = this.w.W;
    for (const n of [...this.cache.keys()]) {
      const nx = n % W;
      const ny = Math.floor(n / W);
      if (cells.some((k) => Math.abs(nx - (k % W)) <= 16 && Math.abs(ny - Math.floor(k / W)) <= 14)) this.cache.delete(n);
    }
  }

  /** From every reachable spot (with everything unlocked) the finale is still reachable, or the spot is a hazard you can respawn from. */
  stuckNodes(): number[] {
    const reach = [...this.reach];
    const rev = new Map<number, number[]>();
    const good = new Set<number>();
    const finaleRooms = new Set(this.world.rooms.map((r, i) => (r.def.finale ? i : -1)).filter((i) => i >= 0));
    for (const n of reach) {
      const e = this.edges(n);
      if (e.dies || finaleRooms.has(this.w.roomOf[n])) good.add(n);
      for (const t of e.to) {
        if (!rev.has(t)) rev.set(t, []);
        rev.get(t)!.push(n);
      }
      for (const k of e.touched) {
        const ent = this.w.interest[k] - 1;
        if (this.world.ents[ent]?.e.kind === 'portal') {
          const t = this.portalTarget(ent);
          if (t !== null) {
            if (!rev.has(t)) rev.set(t, []);
            rev.get(t)!.push(n);
          }
        }
      }
    }
    const q = [...good];
    while (q.length) {
      const n = q.pop()!;
      for (const p of rev.get(n) ?? []) if (!good.has(p)) {
          good.add(p);
          q.push(p);
        }
    }
    return reach.filter((n) => !good.has(n));
  }

  report(): SolveReport {
    const reached = new Set<string>();
    for (const n of this.reach) reached.add(this.world.rooms[this.w.roomOf[n]].def.id);
    const stuck = this.stuckNodes().map((n) => {
      const ri = this.w.roomOf[n];
      const r = this.world.rooms[ri];
      return { room: r.def.id, tx: (n % this.w.W) + this.w.x0 - r.def.worldX, ty: Math.floor(n / this.w.W) + this.w.y0 - r.def.worldY };
    });
    const pickups = this.world.ents
      .filter((e) => e.e.kind === 'healthShard' || e.e.kind === 'kineticShard' || POWER_SHARDS[e.e.kind])
      .map((e) => ({ uid: e.e.uid, got: this.got.has(e.e.uid) }));
    return {
      finished: this.finished,
      roomsReached: reached,
      roomsNotReached: this.world.rooms.map((r) => r.def.id).filter((id) => !reached.has(id)),
      pickups,
      events: this.events,
      stuck,
      nodes: this.reach.size,
      firstReach: this.firstReach,
    };
  }
}
