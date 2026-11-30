import { describe, expect, it } from 'vitest';
import { AstralPowers, POWER_ORDER } from '../src/logic/AstralPowers';
import { TUNING } from '../src/shared/tuning';

const T = TUNING.powers;

describe('AstralPowers', () => {
  it('does nothing until a power is granted; the newest power is selected', () => {
    const a = new AstralPowers(T);
    expect(a.activate()).toBeNull();
    expect(a.grant('moon')).toBe(true);
    expect(a.grant('moon')).toBe(false);
    a.grant('skylight');
    expect(a.selected).toBe('skylight');
  });

  it('cycles through owned powers in order', () => {
    const a = new AstralPowers(T, ['moon', 'shadow', 'titan']);
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) seen.add(a.cycle()!);
    expect([...seen].sort()).toEqual(['moon', 'shadow', 'titan']);
    expect(POWER_ORDER).toHaveLength(4);
  });

  it('runs for its duration, then cools down', () => {
    const a = new AstralPowers(T, ['moon']);
    expect(a.activate()).toEqual({ kind: 'moon', action: 'start' });
    expect(a.isActive('moon')).toBe(true);
    expect(a.update(T.moon.durationMs - 1)).toEqual([]);
    expect(a.update(1)).toEqual(['moon']);
    expect(a.isActive('moon')).toBe(false);
    expect(a.canStart('moon')).toBe(false);
    expect(a.activate()).toEqual({ kind: 'moon', action: 'none' });
    a.update(T.moon.cooldownMs);
    expect(a.canStart('moon')).toBe(true);
  });

  it('Moon and Titan stop when pressed again; Shadow toggles; Skylight cannot be cut short', () => {
    const a = new AstralPowers(T, ['moon']);
    a.activate();
    expect(a.activate()).toEqual({ kind: 'moon', action: 'stop' });
    expect(a.cooldownLeft('moon')).toBe(T.moon.cooldownMs);

    const s = new AstralPowers(T, ['shadow']);
    s.activate();
    expect(s.activate()).toEqual({ kind: 'shadow', action: 'toggle' });
    expect(s.isActive('shadow')).toBe(true);

    const l = new AstralPowers(T, ['skylight']);
    l.activate();
    expect(l.activate()).toEqual({ kind: 'skylight', action: 'none' });
  });

  it('reset clears running powers and cooldowns (on death)', () => {
    const a = new AstralPowers(T, ['titan']);
    a.activate();
    a.reset();
    expect(a.isActive('titan')).toBe(false);
    expect(a.canStart('titan')).toBe(true);
  });
});
