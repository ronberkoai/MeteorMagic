import { beforeAll, describe, expect, it } from 'vitest';
import { Solver } from './solver/solver';
import { ROOMS } from '../src/logic/world';
import type { PowerKind } from '../src/logic/roomParser';

/**
 * Plays the whole game headlessly with a port of the hero's physics (tests/solver/sim.ts) and proves
 * that every room can be reached, every pickup collected, the final boss beaten, and that nothing
 * can trap the player. See tests/solver/solver.ts for how the search works.
 */
const SLOW = 600_000;

describe('world solvability', () => {
  const solver = new Solver();
  let report: ReturnType<Solver['report']>;
  beforeAll(() => {
    solver.run();
    report = solver.report();
  }, SLOW);

  it('the game can be finished (the final boss is reachable and beatable)', () => {
    expect(report.finished).toBe(true);
  });

  it('every room is reached', () => {
    expect(report.roomsNotReached).toEqual([]);
    expect(report.roomsReached.size).toBe(ROOMS.length);
  });

  it('chapter two adds at least 20 rooms to the 7 of chapter one', () => {
    expect(ROOMS.length).toBeGreaterThanOrEqual(27);
  });

  it('every pickup (hearts, shards, powers) can be collected', () => {
    expect(report.pickups.filter((p) => !p.got).map((p) => p.uid)).toEqual([]);
  });

  it('no spot the player can reach is a dead end', () => {
    expect(report.stuck).toEqual([]);
  });

  it('every lock (door, gate, iron, cracked wall, resin) guards something', () => {
    const useless: string[] = [];
    for (const id of solver.opened) {
      if (id.includes(':barrel:')) continue; // barrels are optional scenery
      const r = solver.withLockClosed(id);
      if (r.lostRooms.length === 0 && r.lostPickups.length === 0) useless.push(id);
    }
    expect(useless).toEqual([]);
  }, SLOW);
});

describe('every power is needed', () => {
  const required: [PowerKind | 'dash', string][] = [
    ['dash', 'cliffs'],
    ['moon', 'skysteps'],
    ['skylight', 'shade_hall'],
    ['shadow', 'twinplates'],
    ['titan', 'foundry'],
  ];
  for (const [power, firstLocked] of required) {
    it(`without ${power} the game cannot be finished (${firstLocked} is out of reach)`, () => {
      const s = new Solver(new Set([power]));
      s.run();
      const rep = s.report();
      expect(rep.finished).toBe(false);
      expect(rep.roomsNotReached).toContain(firstLocked);
    }, SLOW);
  }
});
