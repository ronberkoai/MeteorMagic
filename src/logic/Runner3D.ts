/**
 * Pure model of the perspective ("3D") levels: the hero flies into the screen down a star tunnel with
 * three lanes. Courses are ASCII like rooms: one 3-character row per slice, nearest first.
 *
 *   .  empty           #  rock (hit)          v  low arch: jump over it (hit unless airborne)
 *   *  star orb        a b c  answer gates: the row's riddle answers 0, 1, 2. Fly through the right one;
 *                                a wrong gate is a hit.
 *
 * Three hits and the run starts over. No Phaser imports: the solver test drives this exact model.
 */
import type { Bi } from '../shared/i18n';
import type { QuizDef } from './roomParser';

export interface TunnelDef {
  id: string;
  name: Bi;
  /** Rows passed per second. */
  speed: number;
  rows: string[];
  /** One riddle per answer row (rows that contain a, b, c), in order. */
  quizzes: QuizDef[];
  /** Signs shown as captions at given rows. */
  captions?: { row: number; text: Bi }[];
  /** Where the hero lands when the run is complete. */
  exit: { room: string; tx: number; ty: number };
  palette: { sky: number; ring: number; glow: number };
}

export const LANES = 3;
export const RUNNER = {
  /** Lanes per second while switching. */
  laneSpeed: 9,
  airMs: 620,
  hp: 3,
  invulnMs: 900,
  /** Rows of empty run-up before the first course row. */
  leadIn: 6,
};

export interface RunnerInput {
  leftPressed: boolean;
  rightPressed: boolean;
  jumpPressed: boolean;
}

export type RunnerEvent =
  | { type: 'hit'; row: number; lane: number }
  | { type: 'orb'; row: number; lane: number }
  | { type: 'correct'; row: number; lane: number }
  | { type: 'wrong'; row: number; lane: number }
  | { type: 'finished' }
  | { type: 'failed' };

export function answerRows(def: TunnelDef): number[] {
  return def.rows.map((r, i) => (/[abc]/.test(r) ? i : -1)).filter((i) => i >= 0);
}

export class Runner {
  /** Distance travelled in rows; row i is reached when z passes leadIn + i. */
  z = 0;
  lane = 1;
  lanePos = 1;
  airMs = 0;
  hp = RUNNER.hp;
  invulnMs = 0;
  orbs = 0;
  finished = false;
  failed = false;
  private taken = new Set<number>();
  /** True once the orb at (row, lane) has been collected. */
  isTaken(row: number, lane: number): boolean {
    return this.taken.has(row * LANES + lane);
  }

  constructor(readonly def: TunnelDef) {}

  get airborne() {
    return this.airMs > 0;
  }

  /** Row index the hero is at (can be negative during the lead-in). */
  get row() {
    return this.z - RUNNER.leadIn;
  }

  step(dtMs: number, input: RunnerInput): RunnerEvent[] {
    const ev: RunnerEvent[] = [];
    if (this.finished || this.failed) return ev;
    if (input.leftPressed) this.lane = Math.max(0, this.lane - 1);
    if (input.rightPressed) this.lane = Math.min(LANES - 1, this.lane + 1);
    if (input.jumpPressed && this.airMs <= 0) this.airMs = RUNNER.airMs;
    const d = this.lane - this.lanePos;
    const maxMove = (RUNNER.laneSpeed * dtMs) / 1000;
    this.lanePos += Math.abs(d) <= maxMove ? d : Math.sign(d) * maxMove;
    if (this.airMs > 0) this.airMs = Math.max(0, this.airMs - dtMs);
    if (this.invulnMs > 0) this.invulnMs = Math.max(0, this.invulnMs - dtMs);

    const before = this.row;
    this.z += (this.def.speed * dtMs) / 1000;
    const after = this.row;
    let quizIndex = answerRows(this.def).filter((r) => r <= Math.floor(before)).length;
    for (let r = Math.floor(before) + 1; r <= Math.floor(after); r++) {
      if (r < 0 || r >= this.def.rows.length) continue;
      const lane = Math.round(this.lanePos);
      const cell = this.def.rows[r][lane];
      const key = r * LANES + lane;
      if (cell === '*' && !this.taken.has(key)) {
        this.taken.add(key);
        this.orbs++;
        ev.push({ type: 'orb', row: r, lane });
      } else if (cell === '#' || (cell === 'v' && !this.airborne)) {
        this.hurt(r, lane, ev);
      } else if ('abc'.includes(cell)) {
        const quiz = this.def.quizzes[quizIndex];
        if (quiz && 'abc'.indexOf(cell) === quiz.correct) ev.push({ type: 'correct', row: r, lane });
        else {
          ev.push({ type: 'wrong', row: r, lane });
          this.hurt(r, lane, ev, true);
        }
      }
      if (/[abc]/.test(this.def.rows[r])) quizIndex++;
      if (this.failed) return ev;
    }
    if (after >= this.def.rows.length + 2) {
      this.finished = true;
      ev.push({ type: 'finished' });
    }
    return ev;
  }

  private hurt(row: number, lane: number, ev: RunnerEvent[], force = false) {
    if (this.invulnMs > 0 && !force) return;
    this.hp--;
    this.invulnMs = RUNNER.invulnMs;
    ev.push({ type: 'hit', row, lane });
    if (this.hp <= 0) {
      this.failed = true;
      ev.push({ type: 'failed' });
    }
  }
}

/**
 * Plan a clean run (no hits): which lane to be in at each row and where to jump.
 * Returns null when the course cannot be completed without being hit.
 * Lane changes: at most `laneSpeed / speed` lanes between two rows (rounded down, at least 1 only if
 * there is time to finish the move). Jumps: airborne for airMs, so a jump started right after row r
 * clears the rows passed within that time.
 */
export function planRun(def: TunnelDef): { lanes: number[]; jumps: number[] } | null {
  const rowMs = 1000 / def.speed;
  const laneMs = 1000 / RUNNER.laneSpeed;
  // Lanes reachable between rows: a switch starts a frame after a row is passed and must be within half a
  // lane of the target when the next row is reached (40 ms of slack for input timing).
  const maxShift = Math.max(0, Math.floor((rowMs - 40 + laneMs * 0.5) / laneMs));
  // Rows passed while airborne, for a jump started just after passing a row.
  const airRows = Math.floor((RUNNER.airMs - 1) / rowMs);
  const quizRows = answerRows(def);
  const okCell = (r: number, lane: number, air: boolean) => {
    const c = def.rows[r][lane];
    if (c === '#') return false;
    if (c === 'v') return air;
    if ('abc'.includes(c)) return 'abc'.indexOf(c) === def.quizzes[quizRows.indexOf(r)]?.correct;
    return true;
  };
  // air: airborne rows still ahead; cool: just landed (cannot jump again before the next row)
  type S = { lane: number; air: number; cool: boolean; prev: S | null; row: number; jumped: boolean };
  let frontier: S[] = [{ lane: 1, air: 0, cool: false, prev: null, row: -1, jumped: false }];
  for (let r = 0; r < def.rows.length; r++) {
    const next = new Map<string, S>();
    for (const s of frontier) {
      for (let dl = -maxShift; dl <= maxShift; dl++) {
        const lane = s.lane + dl;
        if (lane < 0 || lane >= LANES) continue;
        for (const jump of [false, true]) {
          if (jump && (s.air > 0 || s.cool || airRows < 1)) continue;
          const air = jump ? true : s.air >= 1;
          const airLeft = jump ? airRows - 1 : Math.max(0, s.air - 1);
          const cool = !jump && s.air === 1;
          if (!okCell(r, lane, air)) continue;
          const key = `${lane}:${airLeft}:${cool}`;
          if (!next.has(key)) next.set(key, { lane, air: airLeft, cool, prev: s, row: r, jumped: jump });
        }
      }
    }
    frontier = [...next.values()];
    if (frontier.length === 0) return null;
  }
  const lanes: number[] = [];
  const jumps: number[] = [];
  for (let s: S | null = frontier[0]; s && s.row >= 0; s = s.prev) {
    lanes[s.row] = s.lane;
    if (s.jumped) jumps.push(s.row - 1);
  }
  return { lanes, jumps: jumps.reverse() };
}
