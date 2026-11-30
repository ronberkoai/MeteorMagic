import { describe, expect, it } from 'vitest';
import { ROOMS } from '../src/logic/world';
import { parseRoom } from '../src/logic/roomParser';

describe('quiz rooms', () => {
  const quizRooms = ROOMS.filter((r) => r.quiz);

  it('there are several thinking puzzles (quizzes and ordered braziers)', () => {
    expect(quizRooms.length).toBeGreaterThanOrEqual(5);
    expect(ROOMS.some((r) => r.brazierOrder)).toBe(true);
  });

  for (const r of quizRooms) {
    it(`${r.id}: one rune per answer, a valid correct answer, a door to open, bilingual text`, () => {
      const q = r.quiz!;
      const room = parseRoom(r);
      const runes = room.entities.filter((e) => e.kind === 'rune');
      expect(runes).toHaveLength(q.answers.length);
      expect(q.correct).toBeGreaterThanOrEqual(0);
      expect(q.correct).toBeLessThan(q.answers.length);
      expect(new Set(q.answers.map((a) => a.en)).size).toBe(q.answers.length);
      expect(room.entities.some((e) => e.kind === 'door')).toBe(true);
      for (const t of [q.question, ...q.answers]) {
        expect(t.en.length).toBeGreaterThan(0);
        expect(t.he.length).toBeGreaterThan(0);
      }
    });
  }
});
