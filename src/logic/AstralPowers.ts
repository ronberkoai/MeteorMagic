/**
 * Pure timer model for the four late-game Astral powers. No Phaser imports, so it is unit-tested.
 *
 * - Each power is found once (a shard) and then kept.
 * - One power is "selected" (R / I cycles); Q / U uses it.
 * - A power runs for `durationMs`, then cools down for `cooldownMs`. Several powers can run at once,
 *   so Moon Drift can be combined with Skylight or Titan Form.
 * - Pressing the key again while a power runs: Moon Drift and Titan Form end early,
 *   Shadow Twin toggles between following you and holding its ground, Skylight ignores it.
 */
import type { PowerKind } from './roomParser';

export const POWER_ORDER: PowerKind[] = ['moon', 'skylight', 'shadow', 'titan'];

export interface PowerTiming {
  durationMs: number;
  cooldownMs: number;
}

export type ActivateResult = { kind: PowerKind; action: 'start' | 'stop' | 'toggle' | 'none' } | null;

export class AstralPowers {
  readonly owned: PowerKind[] = [];
  selected: PowerKind | null = null;
  private activeMs = new Map<PowerKind, number>();
  private coolMs = new Map<PowerKind, number>();

  constructor(private timing: Record<PowerKind, PowerTiming>, owned: PowerKind[] = []) {
    owned.forEach((p) => this.grant(p));
  }

  has(p: PowerKind) {
    return this.owned.includes(p);
  }

  /** Learn a power; the newest power becomes the selected one. Returns false if already known. */
  grant(p: PowerKind): boolean {
    if (this.has(p)) return false;
    this.owned.push(p);
    this.owned.sort((a, b) => POWER_ORDER.indexOf(a) - POWER_ORDER.indexOf(b));
    this.selected = p;
    return true;
  }

  /** Select the next owned power. */
  cycle(): PowerKind | null {
    if (this.owned.length === 0) return null;
    const i = this.selected ? this.owned.indexOf(this.selected) : -1;
    this.selected = this.owned[(i + 1) % this.owned.length];
    return this.selected;
  }

  isActive(p: PowerKind) {
    return (this.activeMs.get(p) ?? 0) > 0;
  }

  msLeft(p: PowerKind) {
    return Math.max(0, this.activeMs.get(p) ?? 0);
  }

  cooldownLeft(p: PowerKind) {
    return Math.max(0, this.coolMs.get(p) ?? 0);
  }

  canStart(p: PowerKind) {
    return this.has(p) && !this.isActive(p) && this.cooldownLeft(p) <= 0;
  }

  /** Use the selected power. */
  activate(): ActivateResult {
    const p = this.selected;
    if (!p) return null;
    if (this.isActive(p)) {
      if (p === 'moon' || p === 'titan') {
        this.stop(p);
        return { kind: p, action: 'stop' };
      }
      if (p === 'shadow') return { kind: p, action: 'toggle' };
      return { kind: p, action: 'none' };
    }
    if (!this.canStart(p)) return { kind: p, action: 'none' };
    this.activeMs.set(p, this.timing[p].durationMs);
    return { kind: p, action: 'start' };
  }

  /** End a running power now (it still cools down). */
  stop(p: PowerKind) {
    if (!this.isActive(p)) return;
    this.activeMs.set(p, 0);
    this.coolMs.set(p, this.timing[p].cooldownMs);
  }

  /** Stop everything without cooldowns (death, room reset). */
  reset() {
    this.activeMs.clear();
    this.coolMs.clear();
  }

  /** Advance timers. Returns the powers that ran out during this step. */
  update(dtMs: number): PowerKind[] {
    const ended: PowerKind[] = [];
    for (const [p, ms] of this.activeMs) {
      if (ms <= 0) continue;
      const left = ms - dtMs;
      this.activeMs.set(p, left);
      if (left <= 0) {
        this.activeMs.set(p, 0);
        this.coolMs.set(p, this.timing[p].cooldownMs);
        ended.push(p);
      }
    }
    for (const [p, ms] of this.coolMs) if (ms > 0) this.coolMs.set(p, Math.max(0, ms - dtMs));
    return ended;
  }
}
