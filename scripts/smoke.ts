/**
 * Browser smoke test for every room, power, quiz, boss and 3D tunnel.
 * Loads each room with every power owned, uses each astral power, answers each quiz, defeats each boss
 * through the real scene code, flies each tunnel with a bot that follows planRun(), and fails on any
 * page error or when a step does not have the expected result.
 *
 *   npm run build && npx vite preview --port 4173 &
 *   npx vite-node scripts/smoke.ts            (URL=... to point elsewhere, SHOTS=dir for screenshots)
 */
import { createRequire } from 'node:module';
import { ROOMS } from '../src/logic/world';
import { parseRoom, SOLID, ONEWAY, tileAt } from '../src/logic/roomParser';
import { TUNNELS } from '../src/logic/tunnels';
import { planRun } from '../src/logic/Runner3D';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:4173/';
const SHOTS = process.env.SHOTS;
const TILE = 32;

/** A standing spot near the left edge (or the room's spawn). */
function spawnOf(id: string) {
  const room = parseRoom(ROOMS.find((r) => r.id === id)!);
  const sp = room.entities.find((e) => e.kind === 'spawn');
  if (sp) return { x: sp.tx * TILE + 16, y: sp.ty * TILE + 12 };
  for (let tx = 2; tx < room.width - 2; tx++)
    for (let ty = 2; ty < room.height - 1; ty++) {
      const below = tileAt(room, tx, ty + 1);
      if (tileAt(room, tx, ty) === 0 && tileAt(room, tx, ty - 1) === 0 && (below === SOLID || below === ONEWAY))
        if (!room.entities.some((e) => Math.abs(e.tx - tx) < 3 && Math.abs(e.ty - ty) < 3)) return { x: tx * TILE + 16, y: ty * TILE + 12 };
    }
  throw new Error(`no spawn spot in ${id}`);
}

const failures: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors: string[] = [];
  page.on('pageerror', (e: Error) => errors.push(e.message));
  page.on('console', (m: { type(): string; text(): string }) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(URL);
  await page.waitForTimeout(1500);
  await page.click('text=Start');
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__MM__.game.scene.isActive('Game'));

  const go = async (room: string, x: number, y: number) => {
    await page.evaluate(
      ([room, x, y]: [string, number, number]) => {
        const mm = (window as any).__MM__;
        const st = mm.session.state;
        Object.assign(st.powers, { siphon: true, dash: true, moon: true, skylight: true, shadow: true, titan: true });
        mm.session.syncAstral();
        st.health = st.maxHealth;
        if (!mm.game.scene.isActive('Game')) {
          mm.game.scene.stop('Tunnel');
          mm.game.scene.start('Game', { room, x, y, mode: 'start' });
        } else mm.game.scene.getScene('Game').scene.restart({ room, x, y, mode: 'start' });
      },
      [room, x, y],
    );
    await page.waitForFunction((id: string) => (window as any).__MM__.game.scene.getScene('Game')?.room?.def.id === id, room);
    await page.waitForTimeout(700);
  };

  for (const def of ROOMS) {
    const at = spawnOf(def.id);
    const before = errors.length;
    await go(def.id, at.x, at.y);
    // use every astral power for a moment
    for (const p of ['moon', 'skylight', 'shadow', 'titan']) {
      await page.evaluate((p: string) => {
        const mm = (window as any).__MM__;
        mm.session.astral.reset();
        mm.session.astral.selected = p;
      }, p);
      await page.keyboard.press('q');
      await page.waitForTimeout(350);
    }
    await page.waitForTimeout(400);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${def.id}.png` });
    const alive = await page.evaluate(() => {
      const s = (window as any).__MM__.game.scene.getScene('Game');
      return !!s.player && Number.isFinite(s.player.x) && Number.isFinite(s.player.y);
    });
    check(alive && errors.length === before, `room ${def.id} loads and every power runs`);

    if (def.quiz) {
      const solved = await page.evaluate(
        ([id, wrong, right]: [string, number, number]) =>
          new Promise<boolean>((res) => {
            const mm = (window as any).__MM__;
            const s = mm.game.scene.getScene('Game');
            const hp = mm.session.state.health;
            s.answerRune(wrong);
            setTimeout(() => {
              const hurt = mm.session.state.health < hp && !mm.session.state.has(`${id}:solved`);
              s.answerRune(right);
              setTimeout(() => res(hurt && mm.session.state.has(`${id}:solved`)), 900);
            }, 1000);
          }),
        [def.id, (def.quiz.correct + 1) % def.quiz.answers.length, def.quiz.correct],
      );
      check(solved && errors.length === before, `quiz ${def.id}: a wrong answer hurts, the right one opens the door`);
    }

    if (def.boss) {
      const beaten = await page.evaluate(
        ([id, finale]: [string, boolean]) =>
          new Promise<boolean>((res) => {
            const mm = (window as any).__MM__;
            const s = mm.game.scene.getScene('Game');
            let ended = false;
            const off = mm.bus.on('game:end', () => (ended = true));
            // let the fight run a few seconds, then deal the last blow through the scene
            setTimeout(() => {
              const boss = s.boss;
              if (!boss) return res(false);
              boss.brain.hp = 0;
              s.bossDamaged(1, boss.x, boss.y);
              setTimeout(() => {
                off();
                res(mm.session.state.has(`${id}:boss`) && (!finale || ended));
              }, finale ? 4800 : 1500);
            }, 3000);
          }),
        [def.id, !!def.finale],
      );
      check(beaten && errors.length === before, `boss ${def.boss} in ${def.id} fights and falls${def.finale ? ', ending the game' : ''}`);
      if (def.finale) {
        // the end screen is up; start again for the remaining checks
        await page.evaluate(() => (window as any).__MM__.bus.emit('cmd:start', { continueSave: true, intro: false }));
        await page.waitForFunction(() => (window as any).__MM__.game.scene.isActive('Game'));
      }
    }
  }

  for (const t of TUNNELS) {
    const plan = planRun(t)!;
    const before = errors.length;
    await page.evaluate((id: string) => {
      const mm = (window as any).__MM__;
      mm.session.state.health = mm.session.state.maxHealth;
      mm.game.scene.stop('Game');
      mm.game.scene.start('Tunnel', { tunnel: id });
    }, t.id);
    await page.waitForFunction(() => (window as any).__MM__.game.scene.isActive('Tunnel'));
    // the bot steers the runner along the planned route, the scene does the rest
    const r = await page.evaluate(
      ([plan, exit, id]: [{ lanes: number[]; jumps: number[] }, string, string]) =>
        new Promise<{ ok: boolean; hp: number }>((res) => {
          const mm = (window as any).__MM__;
          let hp = 3;
          const iv = setInterval(() => {
            const sc = mm.game.scene.getScene('Tunnel');
            if (mm.game.scene.isActive('Game')) {
              clearInterval(iv);
              const g = mm.game.scene.getScene('Game');
              setTimeout(() => res({ ok: g.room?.def.id === exit && mm.session.state.has(`tunnel:${id}:done`), hp }), 500);
              return;
            }
            const run = sc?.runner;
            if (!run) return;
            hp = run.hp;
            const next = Math.max(0, Math.floor(run.row) + 1);
            run.lane = plan.lanes[Math.min(next, plan.lanes.length - 1)] ?? 1;
            if (plan.jumps.includes(Math.floor(run.row)) && run.airMs <= 0) run.airMs = 620;
          }, 8);
          setTimeout(() => {
            clearInterval(iv);
            res({ ok: false, hp });
          }, 60000);
        }),
      [plan, t.exit.room, t.id],
    );
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tunnel-exit-${t.id}.png` });
    check(r.ok && r.hp === 3 && errors.length === before, `tunnel ${t.id}: flown without a hit, arrives in ${t.exit.room}`);
  }

  // tunnel screenshot mid-flight, and quitting from a paused tunnel
  await page.evaluate(() => {
    const mm = (window as any).__MM__;
    mm.game.scene.stop('Game');
    mm.game.scene.start('Tunnel', { tunnel: 'core' });
  });
  await page.waitForTimeout(4500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/tunnel-core.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const paused = await page.evaluate(() => (window as any).__MM__.game.scene.isPaused('Tunnel'));
  await page.evaluate(() => (window as any).__MM__.bus.emit('cmd:quitToTitle', {}));
  await page.waitForTimeout(500);
  const quit = await page.evaluate(() => !(window as any).__MM__.game.scene.isActive('Tunnel') && (window as any).__MM__.game.scene.isActive('Title'));
  check(paused && quit, 'tunnel pauses and quits to the title');

  for (const e of errors) console.log('page error:', e);
  check(errors.length === 0, 'no page errors');
  await browser.close();
  console.log(failures.length ? `\n${failures.length} FAILED` : '\nALL PASSED');
  process.exit(failures.length ? 1 : 0);
})();
