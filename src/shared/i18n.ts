/** Bilingual text: every player-facing string is shown in English and Hebrew together. */
export interface Bi {
  en: string;
  he: string;
}

export const bi = (en: string, he: string): Bi => ({ en, he });

export const T = {
  loading: bi('Gathering meteor dust…', 'אוספים אבק מטאורים…'),
  tagline: bi('The bandits burned your village. The meteor chose you.', 'השודדים שרפו את הכפר שלכם. המטאור בחר בכם.'),
  start: bi('Start', 'התחלה'),
  continue: bi('Continue', 'המשך'),
  newGame: bi('New game', 'משחק חדש'),
  resume: bi('Resume', 'חזרה למשחק'),
  quit: bi('Quit to title', 'יציאה למסך הפתיחה'),
  paused: bi('Paused', 'השהיה'),
  backToTitle: bi('Back to title', 'חזרה למסך הפתיחה'),
  skip: bi('Skip', 'דילוג'),
  replayIntro: bi('Watch the opening', 'צפייה בפתיחה'),
  titleNote: bi(
    'Test build · needs a keyboard or gamepad · about 45–75 minutes · progress saves at campfires',
    'גרסת בדיקה · נדרשים מקלדת או בקר · כ־45–75 דקות · ההתקדמות נשמרת ליד מדורות',
  ),
  titleNoteTouch: bi(
    'Test build · touch controls · best in landscape · about 45–75 minutes · progress saves at campfires',
    'גרסת בדיקה · שליטה במגע · עדיף לרוחב · כ־45–75 דקות · ההתקדמות נשמרת ליד מדורות',
  ),
  emberSiphon: bi('Ember Siphon', 'ספיגת רשף'),
  kineticSurge: bi('Kinetic Surge', 'הדף קינטי'),
  powerNames: {
    moon: bi('Moon Drift', 'ריחוף ירח'),
    skylight: bi('Skylight', 'אור שמיים'),
    shadow: bi('Shadow Twin', 'הצל התאום'),
    titan: bi('Titan Form', 'צורת הענק'),
  },
  muted: bi('muted', 'מושתק'),
  endTitle: bi('The Meteor Machine is silent', 'מכונת המטאור שותקת'),
  endText: bi(
    'The bandits scatter into the hills. The stolen meteor stones dim, then glow softly, free again. Somewhere behind you, the village begins to rebuild.',
    'השודדים מתפזרים אל הגבעות. אבני המטאור הגנובות מתעמעמות, ואז זוהרות ברכות, חופשיות שוב. אי שם מאחוריכם, הכפר מתחיל להיבנות מחדש.',
  ),
  time: bi('time', 'זמן'),
  falls: bi('falls', 'נפילות'),
  heartShards: bi('heart shards', 'רסיסי לב'),
  thanks: bi('Thanks for playing! Tell us where you got stuck and what felt great.', 'תודה ששיחקתם! ספרו לנו איפה נתקעתם ומה הרגיש מעולה.'),
  touch: {
    jump: bi('Jump', 'קפיצה'),
    siphon: bi('Siphon', 'ספיגה'),
    release: bi('Fire', 'אש'),
    dash: bi('Dash', 'זינוק'),
    power: bi('Power', 'כוח'),
  },
  touchHint: bi(
    'Left thumb: drag anywhere to move (up/down to aim, down + Jump to drop). Right thumb: Jump, Siphon, Fire, Dash, Power (⟳ switches power).',
    'אגודל שמאל: גררו בכל מקום כדי לזוז (למעלה/למטה לכיוון, למטה + קפיצה לירידה). אגודל ימין: קפיצה, ספיגה, אש, זינוק, כוח (⟳ מחליף כוח).',
  ),
  rotate: bi('Turn your phone sideways to play', 'סובבו את הטלפון לרוחב כדי לשחק'),
  toast: {
    beacons: [bi('The beacons answer', 'המשואות עונות'), bi('Somewhere a stone door grinds open.', 'איפשהו נפתחת דלת אבן בחריקה.')],
    kinetic: [
      bi('Kinetic Surge awakened', 'ההדף הקינטי התעורר'),
      bi(
        'Press Shift or K to dash, even in mid-air. Dash into cracked walls and shielded bandits.',
        'לחצו Shift או K כדי לזנק, גם באוויר. זנקו אל קירות סדוקים ואל שודדים עם מגן.',
      ),
    ],
    heart: [bi('Heart shard', 'רסיס לב'), bi('Your maximum health grows by one.', 'החיים המרביים שלכם גדלים באחד.')],
    campfire: [
      bi('Rested at the campfire', 'מנוחה ליד המדורה'),
      bi('Progress saved. You will return here if you fall.', 'ההתקדמות נשמרה. תחזרו לכאן אם תיפלו.'),
    ],
    gate: [
      bi('The gate breaks open', 'השער נפרץ'),
      bi('The way ahead is open.', 'הדרך קדימה פתוחה.'),
    ],
    powers: {
      moon: [bi('Moon Drift learned', 'למדתם ריחוף ירח'), bi('Press Q to grow light as the moon and leap twice as high. R switches powers.', 'לחצו Q כדי להיות קלים כמו הירח ולקפוץ גבוה פי שניים. R מחליף כוחות.')],
      skylight: [bi('Skylight learned', 'למדתם אור שמיים'), bi('Press Q to call beams of starlight: they light the dark, raise star-glass bridges and burn shades.', 'לחצו Q כדי לזמן אלומות אור כוכבים: הן מאירות את החושך, מקימות גשרי זכוכית־כוכבים ושורפות צללים.')],
      shadow: [bi('Shadow Twin learned', 'למדתם את הצל התאום'), bi('Press Q to call your shadow; it fights beside you. Press Q again to leave it standing, and again to call it back.', 'לחצו Q כדי לזמן את הצל שלכם; הוא נלחם לצדכם. לחצו Q שוב כדי להשאיר אותו עומד, ושוב כדי לקרוא לו בחזרה.')],
      titan: [bi('Titan Form learned', 'למדתם צורת ענק'), bi('Press Q to grow huge: break iron, shrug off bandits. Press Q again to shrink.', 'לחצו Q כדי לגדול לממדי ענק: שברו ברזל, הדפו שודדים. לחצו Q שוב כדי לקטון.')],
    },
    noRoom: [bi('No room to grow', 'אין מקום לגדול'), bi('Titan Form needs open space above you.', 'צורת הענק צריכה מקום פנוי מעליכם.')],
    quizRight: [bi('The riddle is answered', 'החידה נפתרה'), bi('A door grinds open.', 'דלת נפתחת בחריקה.')],
    quizWrong: [bi('A false answer', 'תשובה שגויה'), bi('The rune bites back. Think again.', 'הרונה נושכת בחזרה. חשבו שוב.')],
    orderWrong: [bi('The flames die out', 'הלהבות כבות'), bi('That was not the order the crystals remember.', 'זה לא הסדר שהבדולחים זוכרים.')],
    plates: [bi('The stones answer together', 'האבנים עונות יחד'), bi('A door grinds open.', 'דלת נפתחת בחריקה.')],
    boss: [bi('falls!', 'נפל!'), bi('The way ahead is open.', 'הדרך קדימה פתוחה.')],
    tunnelDone: [bi('Through the star-gate', 'דרך שער הכוכבים'), bi('Progress saved. The gate behind you now leads straight back.', 'ההתקדמות נשמרה. השער מאחוריכם מוביל עכשיו ישר בחזרה.')],
    tunnelFail: [bi('Knocked out of the tunnel', 'הועפתם מהמנהרה'), bi('Try the run again.', 'נסו שוב.')],
  },
  controls: [
    [bi('Move', 'תנועה'), 'A / D  ·  ← / →', null],
    [bi('Jump', 'קפיצה'), 'Space · Z', bi('hold for higher', 'החזיקו לקפיצה גבוהה')],
    [bi('Siphon fire', 'ספיגת אש'), 'E · J', bi('tap near fire or an incoming fire arrow', 'הקישו ליד אש או מול חץ בוער')],
    [bi('Release fireball', 'שחרור כדור אש'), 'F · L', bi('hold W/S or ↑/↓ to aim', 'כוונו עם W/S או ↑/↓')],
    [bi('Kinetic Surge dash', 'זינוק הדף קינטי'), 'Shift · K', bi('once you find it', 'אחרי שתמצאו אותו')],
    [bi('Use astral power', 'שימוש בכוח אסטרלי'), 'Q · U', bi('Moon Drift, Skylight, Shadow Twin, Titan Form', 'ריחוף ירח, אור שמיים, הצל התאום, צורת הענק')],
    [bi('Switch power', 'החלפת כוח'), 'R · I', null],
    [bi('Drop through planks', 'ירידה דרך קורות'), 'S / ↓ + Jump', null],
    [bi('Pause', 'השהיה'), 'Esc · P', null],
    [bi('Mute', 'השתקה'), 'M', null],
    [bi('Gamepad', 'בקר'), 'A · X · Y/RB · B/LB · LT · Back', bi('jump · siphon · release · dash · power · switch', 'קפיצה · ספיגה · שחרור · זינוק · כוח · החלפה')],
  ] as [Bi, string, Bi | null][],
  intro: [
    bi('At the edge of the Glowing Forest lay a quiet village.', 'בקצה היער הזוהר שכן כפר שקט.'),
    bi('Then the bandits came, hunting meteor stones to fuel their war machines.', 'ואז הגיעו השודדים, בחיפוש אחר אבני מטאור שיניעו את מכונות המלחמה שלהם.'),
    bi('They found nothing. So they burned everything.', 'הם לא מצאו דבר. אז הם שרפו הכול.'),
    bi('That night, a star fell.', 'באותו לילה, נפל כוכב.'),
    bi("It did not fall into the bandits' hands. It fell into yours.", 'הוא לא נפל לידי השודדים. הוא נפל לידיים שלכם.'),
    bi('Absorb the world’s energy. Release it. Take back what was burned.', 'ספגו את אנרגיית העולם. שחררו אותה. השיבו את מה שנשרף.'),
  ],
};
