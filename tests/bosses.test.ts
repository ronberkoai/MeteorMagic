import { describe, expect, it } from 'vitest';
import { BOSSES, BossBrain, DamageSource, HitContext } from '../src/logic/BossBrain';
import { ROOMS } from '../src/logic/world';

/** Hit the boss until it dies (or gives up), letting time pass between hits. */
function fight(b: BossBrain, source: DamageSource, ctx: HitContext, prep?: (b: BossBrain) => void) {
  for (let i = 0; i < 400 && !b.dead; i++) {
    prep?.(b);
    b.hit(source, ctx);
    b.update(250);
  }
  return b.dead;
}

describe('bosses', () => {
  it('every boss in the world has a spec, and every boss is used', () => {
    const used = ROOMS.map((r) => r.boss).filter(Boolean);
    expect(new Set(used)).toEqual(new Set(Object.keys(BOSSES)));
    expect(ROOMS.filter((r) => r.finale).map((r) => r.boss)).toEqual(['machine']);
  });

  it('attack loops advance and wrap around', () => {
    for (const kind of Object.keys(BOSSES) as (keyof typeof BOSSES)[]) {
      const b = new BossBrain(kind);
      const states = new Set<string>();
      for (let t = 0; t < 20000; t += 100) {
        b.update(100);
        states.add(b.state);
      }
      expect(states.size, kind).toBe(BOSSES[kind].cycle(0).length);
    }
  });

  it('Warlord: his shield blocks fire from the front, but a stun opens him up', () => {
    const b = new BossBrain('warlord');
    expect(b.hit('fire', {})).toBe(0);
    expect(b.hit('fire', { fromBehind: true })).toBe(1);
    expect(b.interrupt('stunned')).toBe(true);
    expect(b.hit('fire', {})).toBe(2);
    expect(fight(new BossBrain('warlord'), 'fire', {}, (x) => x.interrupt('stunned'))).toBe(true);
  });

  it('phase changes restart the attack loop at its first step', () => {
    const b = new BossBrain('warlord');
    b.interrupt('stunned');
    while (b.phase === 0) b.hit('fire', { fromBehind: true });
    expect(b.phase).toBe(1);
    expect(b.state).toBe(BOSSES.warlord.cycle(1)[0].state);
  });

  it('Wyrm: beaten with fire alone, immune to light', () => {
    expect(new BossBrain('wyrm').hit('beam', {})).toBe(0);
    expect(fight(new BossBrain('wyrm'), 'fire', {})).toBe(true);
  });

  it('Colossus: immune in the dark, beaten in Skylight', () => {
    expect(fight(new BossBrain('colossus'), 'fire', {})).toBe(false);
    expect(fight(new BossBrain('colossus'), 'fire', { lit: true })).toBe(true);
  });

  it('Machine: needs Titan Form to break the armour and Skylight for the core', () => {
    const noTitan = new BossBrain('machine');
    expect(fight(noTitan, 'fire', { lit: true })).toBe(false);
    expect(noTitan.phase).toBe(1);

    const noLight = new BossBrain('machine');
    expect(fight(noLight, 'fire', {}, (x) => x.state === 'armored' && x.interrupt('exposed'))).toBe(false);
    expect(noLight.phase).toBe(2);

    const both = new BossBrain('machine');
    expect(fight(both, 'fire', { lit: true }, (x) => x.phase === 1 && x.state !== 'exposed' && x.interrupt('exposed'))).toBe(true);
  });
});
