/**
 * Walkthrough bot: crosses every room boundary in both directions with a held direction key,
 * and climbs the temple shaft into the forest, checking the hero arrives and keeps moving.
 * Obstacles (resin, cracked walls, temple puzzle) are pre-cleared and enemies removed, so this
 * checks level geometry and room transitions only.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   npm i --no-save playwright-core && CHROME=/path/to/chrome node scripts/walkthrough.cjs
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const URL = process.env.URL || 'http://localhost:4173/';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
// pre-clear every resin barrier and cracked wall, and solve the temple
const world = fs.readFileSync(path.join(__dirname, '../src/logic/world.ts'), 'utf8');
const flags = ['temple:solved'];
for (const m of world.matchAll(/id: "(\w+)"[\s\S]*?rows: \[([\s\S]*?)\]/g)) {
  [...m[2].matchAll(/'([^']*)'/g)].forEach((row, y) => [...row[1]].forEach((c, x) => {
    if (c === 'R') flags.push(`${m[1]}:resin:${x},${y}`);
    if (c === 'X') flags.push(`${m[1]}:cracked:${x},${y}`);
  }));
}
const LEGS = [
  'crater:900:440:R:village', 'village:1000:380:R:bridge', 'bridge:1500:380:R:forest', 'forest:1200:380:R:cliffs', 'cliffs:1600:560:R:camp',
  'village:300:380:L:crater', 'bridge:300:380:L:village', 'forest:300:380:L:bridge', 'cliffs:300:560:L:forest', 'camp:300:380:L:cliffs',
];
(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=swiftshader','--enable-webgl','--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', e => console.log('pageerror: ' + e.message));
  await page.goto(URL); await page.waitForTimeout(2000);
  await page.click('text=Start'); await page.waitForTimeout(800); await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__MM__.game.scene.isActive('Game'));
  const legs = (process.argv.length > 2 ? process.argv.slice(2) : LEGS).map(a => a.split(':')); // room:x:y:dir:target
  let ok = true;
  for (const [room, x, y, dir, target] of legs) {
    await page.evaluate(([room,x,y,flags]) => { const mm=window.__MM__; flags.forEach(f=>mm.session.state.set(f)); mm.session.state.powers.dash=true; mm.session.state.health=5; mm.game.scene.getScene('Game').scene.restart({ room, x:+x, y:+y, mode:'start' }); }, [room,x,y,flags]);
    await page.waitForTimeout(1500);
    const r = await page.evaluate(([dir, target]) => new Promise(res => {
      const mm = window.__MM__; const key = (t,[k,c,kc]) => window.dispatchEvent(new KeyboardEvent(t,{key:k,code:c,keyCode:kc,which:kc,bubbles:true}));
      const R = dir === 'R', mv = R ? ['d','KeyD',68] : ['a','KeyA',65], SP = [' ','Space',32];
      const start = mm.game.scene.getScene('Game').room.def.id;
      key('keydown', mv);
      let f = 0, jumpF = -99, arrivedF = -1, arriveX = 0, last = -1, dmg = 0, hp = mm.session.state.health, scene0 = null;
      const iv = setInterval(() => {
        const fr = mm.game.loop.frame; if (fr === last) return; last = fr; f++;
        const s = mm.game.scene.getScene('Game'); if (!s?.player || !s.room || s.transitioning) return;
        if (s !== scene0) { scene0 = s; s.enemies?.clear(true, true); s.player.dashEnabled = true; }
        const p = s.player, b = p.arcade, id = s.room.def.id;
        if (mm.session.state.health < hp) dmg++; hp = mm.session.state.health;
        if (f - jumpF === 22) key('keyup', SP);
        const sd = R ? 1 : -1;
        const blocked = R ? b.blocked.right : b.blocked.left;
        const ground = s.physics.overlapRect(p.x + sd*24 - 2, b.bottom + 4, 4, 40, true, true).length > 0;
        if (arrivedF < 0 && p.grounded && (blocked || !ground) && f - jumpF > 28) { key('keydown', SP); jumpF = f; }
        if (arrivedF < 0 && id === target) { arrivedF = f; arriveX = p.x; }
        const done = arrivedF >= 0 && f - arrivedF >= 12;
        if (done || f > 900) { clearInterval(iv); key('keyup', mv); key('keyup', SP);
          res({ leg: start + '→' + target, reached: id === target, keptMoving: arrivedF >= 0 ? Math.round(Math.abs(p.x - arriveX)) : null, dmg }); }
      }, 4);
    }), [dir, target]);
    const pass = r.reached && r.keptMoving > 20;
    ok = ok && pass;
    console.log((pass ? 'PASS ' : 'FAIL ') + JSON.stringify(r));
  }
  await page.evaluate(() => window.__MM__.game.scene.getScene('Game').scene.restart({ room:'temple', x: 640, y: 40, mode:'start' }));
  await page.waitForTimeout(1500);
  // script: frames are game frames; actions keyed by frame; runs across scene restarts
  const sh = await page.evaluate(() => new Promise(res => {
    const mm = window.__MM__; const key = (t,k,c,kc) => window.dispatchEvent(new KeyboardEvent(t,{key:k,code:c,keyCode:kc,which:kc,bubbles:true}));
    const log = []; let f = 0; let phase = 'shaft';
    const step = () => {
      const s = mm.game.scene.getScene('Game'); f++;
      if (!s || !s.player || !s.room) return;
      const p = s.player, room = s.room.def.id;
      if (f % 3 === 0) log.push(room[0] + Math.round(p.x) + ',' + Math.round(p.y) + (p.grounded ? 'g' : ''));
      if (f === 2) key('keydown',' ','Space',32);
      if (f === 6) key('keydown','d','KeyD',68);
      if (f === 9) key('keyup','d','KeyD',68);
      if (phase === 'shaft' && room === 'forest' && p.grounded) { phase = 'climb'; key('keyup',' ','Space',32); log.push('LANDED forest'); s.__f0 = f; }
      if (phase === 'climb') {
        const d = f - s.__f0;
        if (d === 4) { key('keydown',' ','Space',32); key('keydown','d','KeyD',68); }
        if (d === 30) { key('keyup',' ','Space',32); }
        if (d === 45) { key('keyup','d','KeyD',68); phase = 'done'; s.__f1 = f; }
      }
      const out = phase === 'climb' && room === 'forest' && p.grounded && p.y < 400;
      if (out || f > 160 || (phase === 'done' && f - s.__f1 > 10)) { clearInterval(iv); key('keyup',' ','Space',32); key('keyup','d','KeyD',68); res({ room, x: Math.round(p.x), y: Math.round(p.y), g: p.grounded, log: log.join(' ') }); }
    };
    // poll once per animation frame (scene restarts replace the scene object, so no event hook)
    let last = -1; const iv = setInterval(() => { const fr = mm.game.loop.frame; if (fr !== last) { last = fr; step(); } }, 4);
  }));
  const shPass = sh.room === 'forest' && sh.y < 400 && sh.g;
  ok = ok && shPass;
  console.log((shPass ? 'PASS ' : 'FAIL ') + JSON.stringify({ leg: 'temple shaft → forest floor', room: sh.room, x: sh.x, y: sh.y }));
  console.log(ok ? 'ALL PASS' : 'SOME FAILED');
  process.exitCode = ok ? 0 : 1;
  await browser.close();
})();
