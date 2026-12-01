import type { TunnelDef } from './Runner3D';

/**
 * Perspective levels (see Runner3D.ts for the legend). Each row is one slice of the tunnel, nearest first;
 * the three characters are the left, middle and right lanes.
 */
export const TUNNELS: TunnelDef[] = [
  {
    id: 'starfall',
    name: { en: 'The Starfall Tunnel', he: 'מנהרת נפילת הכוכבים' },
    speed: 5,
    palette: { sky: 0x0b0d2a, ring: 0x7c6cff, glow: 0xffd27a },
    exit: { room: 'crystal', tx: 6, ty: 15 },
    captions: [
      { row: -6, text: { en: 'Fly down the meteor’s path! ← → to change lanes, Space to jump.', he: 'עופו בנתיב המטאור! ← → להחלפת נתיב, רווח לקפיצה.' } },
      { row: 9, text: { en: 'Low arches: jump over them.', he: 'קשתות נמוכות: קפצו מעליהן.' } },
      { row: 30, text: { en: 'Which weighs more: a kilo of feathers or a kilo of stones? Fly through the true answer!', he: 'מה כבד יותר: קילו נוצות או קילו אבנים? עופו דרך התשובה הנכונה!' } },
    ],
    quizzes: [
      {
        question: { en: 'A kilo of feathers or a kilo of stones?', he: 'קילו נוצות או קילו אבנים?' },
        answers: [
          { en: 'Feathers', he: 'נוצות' },
          { en: 'Stones', he: 'אבנים' },
          { en: 'The same', he: 'אותו דבר' },
        ],
        correct: 2,
      },
    ],
    rows: [
      '...', '...', '.*.', '...', '#..', '...', '..#', '...', '.#.', '...',
      '...', '...', 'vvv', '...', '...', '#.#', '...', '*#*', '...', '...',
      '.v.', '...', '##.', '...', '...', '.##', '...', '*..', '...', '...',
      '...', '...', '...', '...', '...', '...', '...', '...', 'cab', '...',
      '...', '#*#', '...', '...', 'vvv', '...', '...', '..#', '...', '.#.',
      '...', '#..', '...', '...', '*.*', '...', '#v#', '...', '...', '.*.',
      '...', '...',
    ],
  },
  {
    id: 'core',
    name: { en: "The Machine's Throat", he: 'לוע המכונה' },
    speed: 6.5,
    palette: { sky: 0x1a0606, ring: 0xff6a2a, glow: 0xffb347 },
    exit: { room: 'gauntlet', tx: 5, ty: 12 },
    captions: [
      { row: -6, text: { en: 'Into the machine! It is faster here.', he: 'אל תוך המכונה! כאן זה מהיר יותר.' } },
      { row: 18, text: { en: 'What has a face and two hands, but no arms or legs?', he: 'למה יש פנים ושתי ידיים, אבל אין זרועות ורגליים?' } },
      { row: 56, text: { en: 'If you have it, you want to share it. If you share it, you no longer have it.', he: 'אם יש לכם אותו, אתם רוצים לחלוק אותו. אם חלקתם אותו, הוא כבר לא שלכם.' } },
    ],
    quizzes: [
      {
        question: { en: 'A face and two hands, no arms or legs?', he: 'פנים ושתי ידיים, בלי זרועות ורגליים?' },
        answers: [
          { en: 'A clock', he: 'שעון' },
          { en: 'A statue', he: 'פסל' },
          { en: 'A meteor', he: 'מטאור' },
        ],
        correct: 0,
      },
      {
        question: { en: 'Share it and it is gone?', he: 'חולקים אותו והוא נעלם?' },
        answers: [
          { en: 'A gift', he: 'מתנה' },
          { en: 'A secret', he: 'סוד' },
          { en: 'A meal', he: 'ארוחה' },
        ],
        correct: 1,
      },
    ],
    rows: [
      '...', '...', '#..', '...', '..#', '...', '#.#', '...', '...', 'vvv',
      '...', '...', '.##', '...', '##.', '...', '*.*', '...', '...', '...',
      '...', '...', '...', '...', '...', '...', '...', '...', 'bac', '...',
      '...', '.#.', '...', '#..', '...', '..#', '...', 'vvv', '...', '...',
      '...', '#v#', '...', '...', '.#.', '...', '##.', '...', '...', '.##',
      '...', '*.*', '...', '...', '...', '...', '...', '...', '...', '...',
      '...', '...', '...', '...', '...', '...', 'cba', '...', '...', '#.#',
      '...', 'vvv', '...', '...', '.*.', '...', '...',
    ],
  },
];
