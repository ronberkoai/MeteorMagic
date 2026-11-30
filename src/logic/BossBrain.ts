/**
 * Pure boss model: health, phases, the attack cycle and the rules for what can hurt the boss when.
 * The Phaser entity (src/game/entities/Bosses.ts) moves, draws and fires; this decides. Unit-tested,
 * including "the boss can be beaten with the powers the player has by then" and "it cannot be cheesed".
 */
import type { Bi } from '../shared/i18n';
import type { BossKind } from './roomParser';

/** What hit the boss. `beam` is a Skylight beam touching it, `titan` is a body hit in Titan Form. */
export type DamageSource = 'fire' | 'dash' | 'shadow' | 'titan' | 'beam';

export interface HitContext {
  /** The hit came from behind the boss (relative to where it faces). */
  fromBehind?: boolean;
  /** The boss stands inside a Skylight beam. */
  lit?: boolean;
}

export interface BossStep {
  state: string;
  ms: number;
}

export interface BossSpec {
  kind: BossKind;
  name: Bi;
  hp: number;
  /** Health at or below which phase 2, 3... start. */
  phases: number[];
  /** Attack loop for a phase (0-based). */
  cycle(phase: number): BossStep[];
  /** Damage dealt by a hit in this state; 0 means immune. */
  damage(source: DamageSource, ctx: HitContext, state: string, phase: number): number;
  /** States that can be ended early by the scene (a wall slam, Titan breaking armour). */
  interrupts?: Record<string, BossStep>;
}

export const BOSSES: Record<BossKind, BossSpec> = {
  warlord: {
    kind: 'warlord',
    name: { en: 'Ash Warlord', he: 'אדון האפר' },
    hp: 14,
    phases: [7],
    cycle: (phase) =>
      phase === 0
        ? [
            { state: 'stalk', ms: 1700 },
            { state: 'windup', ms: 650 },
            { state: 'charge', ms: 1600 },
            { state: 'recover', ms: 900 },
          ]
        : [
            { state: 'stalk', ms: 1100 },
            { state: 'windup', ms: 500 },
            { state: 'charge', ms: 1500 },
            { state: 'leap', ms: 1100 },
            { state: 'recover', ms: 800 },
          ],
    // Charging into a wall stuns him: the scene interrupts 'charge' with this step.
    interrupts: { stunned: { state: 'stunned', ms: 2300 } },
    damage(source, ctx, state) {
      const stunned = state === 'stunned';
      switch (source) {
        case 'fire':
          return stunned ? 2 : ctx.fromBehind ? 1 : 0; // his shield faces you
        case 'dash':
          return stunned ? 2 : 1;
        case 'shadow':
          return stunned || ctx.fromBehind ? 1 : 0;
        case 'titan':
          return 2;
        case 'beam':
          return 0;
      }
    },
  },
  wyrm: {
    kind: 'wyrm',
    name: { en: 'Ember Wyrm', he: 'נחש הרמץ' },
    hp: 12,
    phases: [6],
    cycle: (phase) =>
      phase === 0
        ? [
            { state: 'hover', ms: 1900 },
            { state: 'volley', ms: 800 },
          ]
        : [
            { state: 'hover', ms: 1300 },
            { state: 'volley', ms: 700 },
            { state: 'dive', ms: 1500 },
            { state: 'rest', ms: 1900 },
          ],
    damage(source, _ctx, state) {
      if (source === 'beam') return 0;
      if (source === 'dash') return state === 'rest' ? 2 : 1;
      if (source === 'titan') return 2;
      return 1; // fire (its own bolts sent back) and shadow bolts
    },
  },
  colossus: {
    kind: 'colossus',
    name: { en: 'Shade Colossus', he: 'ענק הצללים' },
    hp: 12,
    phases: [6],
    cycle: (phase) =>
      phase === 0
        ? [
            { state: 'walk', ms: 2200 },
            { state: 'swipe', ms: 900 },
          ]
        : [
            { state: 'walk', ms: 1600 },
            { state: 'swipe', ms: 800 },
            { state: 'summon', ms: 900 },
          ],
    damage(source, ctx) {
      if (!ctx.lit) return 0; // made of shadow: only light makes it solid
      if (source === 'fire' || source === 'titan') return 2;
      return 1;
    },
  },
  machine: {
    kind: 'machine',
    name: { en: 'The Meteor Machine', he: 'מכונת המטאור' },
    hp: 18,
    phases: [12, 6],
    cycle: (phase) =>
      phase === 0
        ? [
            { state: 'idle', ms: 1500 },
            { state: 'cannons', ms: 1000 },
          ]
        : phase === 1
          ? [
              { state: 'armored', ms: 1800 },
              { state: 'cannons', ms: 1000 },
            ]
          : [
              { state: 'dark', ms: 1400 },
              { state: 'cannons', ms: 900 },
            ],
    // Titan Form tears the armour plates off: the scene interrupts with this step.
    interrupts: { exposed: { state: 'exposed', ms: 4500 } },
    damage(source, ctx, state, phase) {
      if (source === 'beam') return 0;
      if (phase === 0) return source === 'titan' ? 2 : 1;
      if (phase === 1) {
        if (state === 'exposed') return source === 'fire' || source === 'titan' ? 2 : 1;
        return 0; // armour plates: only Titan Form can tear them off
      }
      // phase 2: the core hides in darkness
      if (!ctx.lit) return 0;
      return source === 'fire' || source === 'titan' ? 2 : 1;
    },
  },
};

export class BossBrain {
  readonly spec: BossSpec;
  hp: number;
  phase = 0;
  state: string;
  stateMs: number;
  private step = 0;

  constructor(kind: BossKind) {
    this.spec = BOSSES[kind];
    this.hp = this.spec.hp;
    const first = this.spec.cycle(0)[0];
    this.state = first.state;
    this.stateMs = first.ms;
  }

  get maxHp() {
    return this.spec.hp;
  }

  get dead() {
    return this.hp <= 0;
  }

  /** Advance the attack loop. Returns the new state when it changed this step. */
  update(dtMs: number): string | null {
    if (this.dead) return null;
    this.stateMs -= dtMs;
    if (this.stateMs > 0) return null;
    const cycle = this.spec.cycle(this.phase);
    this.step = (this.step + 1) % cycle.length;
    this.enter(cycle[this.step]);
    return this.state;
  }

  /** End the current state early with one of the spec's interrupt steps (e.g. 'stunned'). */
  interrupt(name: string): boolean {
    const s = this.spec.interrupts?.[name];
    if (!s || this.dead) return false;
    this.enter(s);
    return true;
  }

  /** Would this hit do damage right now? */
  damageFor(source: DamageSource, ctx: HitContext = {}): number {
    if (this.dead) return 0;
    return this.spec.damage(source, ctx, this.state, this.phase);
  }

  /** Apply a hit. Returns the damage dealt (0 = immune). Phase changes restart the attack loop. */
  hit(source: DamageSource, ctx: HitContext = {}): number {
    const dmg = this.damageFor(source, ctx);
    if (dmg <= 0) return 0;
    this.hp = Math.max(0, this.hp - dmg);
    const phase = this.spec.phases.filter((t) => this.hp <= t).length;
    if (phase !== this.phase && !this.dead) {
      this.phase = phase;
      this.step = 0;
      this.enter(this.spec.cycle(phase)[0]);
    }
    return dmg;
  }

  private enter(s: BossStep) {
    this.state = s.state;
    this.stateMs = s.ms;
  }
}
