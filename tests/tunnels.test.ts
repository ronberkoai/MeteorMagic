import { describe, expect, it } from 'vitest';
import { answerRows, LANES, planRun, Runner, RUNNER } from '../src/logic/Runner3D';
import { TUNNELS } from '../src/logic/tunnels';
import { ROOMS } from '../src/logic/world';
import { parseRoom } from '../src/logic/roomParser';

describe('3D tunnels', () => {
  it('rows are three lanes of known symbols, and every quiz has one answer row', () => {
    for (const t of TUNNELS) {
      for (const r of t.rows) expect(r, t.id).toMatch(/^[.#v*abc]{3}$/);
      const rows = answerRows(t);
      expect(rows.length, t.id).toBe(t.quizzes.length);
      for (const r of rows) expect([...t.rows[r]].sort().join(''), t.id).toBe('abc');
      for (const q of t.quizzes) {
        expect(q.answers).toHaveLength(LANES);
        expect(q.correct).toBeGreaterThanOrEqual(0);
        expect(q.correct).toBeLessThan(LANES);
      }
    }
  });

  it('every tunnel exit and every portal points at a real place', () => {
    const rooms = new Map(ROOMS.map((r) => [r.id, parseRoom(r)]));
    for (const t of TUNNELS) {
      const exit = rooms.get(t.exit.room);
      expect(exit, t.id).toBeDefined();
      expect(t.exit.tx).toBeLessThan(exit!.width);
      expect(t.exit.ty).toBeLessThan(exit!.height);
    }
    const ids = new Set(TUNNELS.map((t) => t.id));
    for (const r of ROOMS) {
      if (!r.portal) continue;
      if ('tunnel' in r.portal) expect(ids.has(r.portal.tunnel), r.id).toBe(true);
      else expect(rooms.has(r.portal.room), r.id).toBe(true);
    }
    // every tunnel is entered from somewhere
    for (const t of TUNNELS) expect(ROOMS.some((r) => r.portal && 'tunnel' in r.portal && r.portal.tunnel === t.id), t.id).toBe(true);
  });

  for (const t of TUNNELS) {
    it(`${t.id}: a clean run exists, and a bot following it finishes without a hit`, () => {
      const plan = planRun(t);
      expect(plan).not.toBeNull();
      const run = new Runner(t);
      const hits: number[] = [];
      const dt = 1000 / 60;
      for (let f = 0; f < 60 * 120 && !run.finished && !run.failed; f++) {
        // look at the next row we are about to enter
        const next = Math.max(0, Math.floor(run.row) + 1);
        const want = plan!.lanes[Math.min(next, plan!.lanes.length - 1)] ?? 1;
        const jumpRow = Math.floor(run.row);
        const ev = run.step(dt, {
          leftPressed: want < run.lane,
          rightPressed: want > run.lane,
          jumpPressed: plan!.jumps.includes(jumpRow) && !run.airborne,
        });
        for (const e of ev) if (e.type === 'hit') hits.push(e.row);
      }
      expect(hits).toEqual([]);
      expect(run.finished).toBe(true);
      expect(run.hp).toBe(RUNNER.hp);
    });

    it(`${t.id}: a wrong answer costs a heart even right after another hit`, () => {
      const r = answerRows(t)[0];
      const wrong = [0, 1, 2].find((l) => 'abc'.indexOf(t.rows[r][l]) !== t.quizzes[0].correct)!;
      const run = new Runner({ ...t, rows: t.rows.map((row, i) => (i === r - 1 ? '###' : i === r ? row : '...')) });
      run.lane = run.lanePos = wrong;
      const events: string[] = [];
      while (!run.finished && !run.failed) events.push(...run.step(1000 / 60, { leftPressed: false, rightPressed: false, jumpPressed: false }).map((e) => e.type));
      expect(events.filter((e) => e === 'hit')).toHaveLength(2);
      expect(events).toContain('wrong');
    });
  }
});
