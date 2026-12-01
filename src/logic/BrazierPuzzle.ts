export type LightResult = 'lit' | 'solved' | 'wrong' | 'ignored';

/**
 * A group of braziers that solves when all are lit at the same time.
 * With `burnMs`, a lit brazier goes out again after that time unless the group is solved,
 * which turns "light both" into a timed route puzzle.
 * With `order`, the braziers must be lit in that sequence: lighting the wrong one puts every
 * brazier out again, which turns the group into a riddle (the room's signs hold the clue).
 */
export class BrazierPuzzle {
  private litAt: (number | null)[];
  private solvedFlag = false;

  constructor(
    readonly count: number,
    private readonly burnMs: number | null,
    alreadySolved = false,
    private readonly order: number[] | null = null,
  ) {
    if (order && (order.length !== count || new Set(order).size !== count || order.some((i) => i < 0 || i >= count))) {
      throw new Error(`Brazier order ${order.join(',')} is not a permutation of 0..${count - 1}`);
    }
    this.litAt = new Array(count).fill(alreadySolved ? 0 : null);
    this.solvedFlag = alreadySolved && count > 0;
  }

  get solved() {
    return this.solvedFlag;
  }

  isLit(i: number) {
    return this.litAt[i] !== null;
  }

  /** Light brazier `i` at time `now`. Returns true if this lighting solved the puzzle. */
  light(i: number, now: number): boolean {
    return this.lightResult(i, now) === 'solved';
  }

  /** How many braziers are lit right now. */
  get litCount() {
    return this.litAt.filter((t) => t !== null).length;
  }

  /** Light brazier `i`; reports whether it lit, solved the group, broke the required order, or did nothing. */
  lightResult(i: number, now: number): LightResult {
    if (this.solvedFlag || i < 0 || i >= this.count) return 'ignored';
    if (this.litAt[i] !== null) return 'ignored';
    if (this.order && this.order[this.litCount] !== i) {
      this.litAt.fill(null);
      return 'wrong';
    }
    this.litAt[i] = now;
    if (this.litAt.every((t) => t !== null)) {
      this.solvedFlag = true;
      return 'solved';
    }
    return 'lit';
  }

  /** Remaining burn time for a lit brazier (Infinity when solved or no timer). */
  msLeft(i: number, now: number): number {
    const t = this.litAt[i];
    if (t === null) return 0;
    if (this.solvedFlag || this.burnMs === null) return Infinity;
    return Math.max(0, this.burnMs - (now - t));
  }

  /** Extinguish expired braziers. Returns their indices. */
  update(now: number): number[] {
    if (this.solvedFlag || this.burnMs === null) return [];
    const out: number[] = [];
    this.litAt.forEach((t, i) => {
      if (t !== null && now - t >= this.burnMs!) {
        this.litAt[i] = null;
        out.push(i);
      }
    });
    return out;
  }
}
