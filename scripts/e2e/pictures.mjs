// Takes the pictures from the real game (best picture level): the five boards for the menus
// (src/client/ui/boards/), the cover (4:3) and four screenshots for the game's page on Toki (public/).
//
//   npx vite build && node scripts/e2e/pictures.mjs [boards] [cover] [shots | 4-pieces …]     (all without a word)
//
// Build once more afterwards: public/ and the boards go into dist/. Needs python3 with Pillow to write the
// small files.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('../../', import.meta.url).pathname;
const only = process.argv.slice(2);
const want = (x) => !only.length || only.includes(x);
const { server, url } = await serve(`${root}${process.env.E2E_DIST || 'dist'}`);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tmp = `${root}node_modules/.cache/pictures.png`;
mkdirSync(`${root}node_modules/.cache`, { recursive: true });
mkdirSync(`${root}public/shots`, { recursive: true });

/** Shrinks the picture just taken and saves it as a small file. */
const save = (file, w, h, quality) =>
  execFileSync('python3', ['-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").resize((int(sys.argv[3]), int(sys.argv[4])), Image.LANCZOS).save(sys.argv[2], quality=int(sys.argv[5]), method=6, optimize=True, progressive=True)', tmp, `${root}${file}`, String(w), String(h), String(quality)]);

/** A game on a board, with owners, buildings and pieces everywhere. */
async function open(board, w, h, dpr = 1) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, locale: 'en-US' });
  const page = await ctx.newPage();
  // (the best picture is slow without a graphics card)
  page.setDefaultTimeout(240000);
  const press = (id) => page.evaluate((i) => document.querySelector(`[data-testid="${i}"]`).click(), id);
  await page.addInitScript(() => {
    const boards = ['compact', 'big', 'seaside', 'ski', 'tech'];
    const stats = { games: 26, wins: 13, scoredWins: 13, quickGames: 9, quickWins: 6, quickScored: 6, boardsPlayed: boards, boardsWon: boards };
    localStorage.setItem('bankroll.profile', JSON.stringify({ v: 1, name: 'Kim', piece: 'taxi', color: 'red', dice: 'ivory', table: 'oak', stats, showTips: false, tips: [], seen: [], setup: { board: 'compact', quick: true, levels: ['normal', 'normal', 'hard'] } }));
  });
  await page.goto(`${url}/?e2e=1&gfx=high`, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__bankroll?.stageReady?.(), null, { timeout: 240000 });
  // the name, for the cover (drawn on the title screen)
  await page.evaluate(() => { window.__logo = document.querySelector('.title-top canvas')?.toDataURL() ?? ''; });
  if (board) {
    for (const id of ['btn-play-computers', `board-${board}`, 'btn-start']) {
      await press(id);
      await page.waitForTimeout(400);
    }
    await page.waitForFunction(() => window.__bankroll?.ready(), null, { timeout: 240000 });
    await page.waitForTimeout(1200);
  }
  return { page, close: () => ctx.close() };
}
const dress = (page, o = {}) =>
  page.evaluate((o) => {
    const b = window.__bankroll;
    const sc = b.scene();
    const v = structuredClone(b.view());
    const ids = v.players.map((p) => p.id);
    const levels = [1, 2, 0, 3, 5, 4, 2, 0, 1, 3, 4, 5];
    b.board().fields.forEach((d, f) => {
      if (['property', 'transit', 'utility'].includes(d.kind)) v.fields[f] = { owner: ids[f % ids.length], buildings: d.kind === 'property' ? (o.levels?.[f] ?? levels[f % levels.length]) : 0, mortgaged: false };
    });
    v.players.forEach((p, i) => {
      p.position = (o.pos ?? [3, 10, 17, 24])[i];
      p.piece = (o.pieces ?? ['taxi', 'helicopter', 'tram', 'crane'])[i];
      if (o.colors) p.color = o.colors[i];
    });
    for (const f of o.snow ?? []) v.fields[f] = { ...v.fields[f], buildings: 0, snow: v.round + 1 };
    if (!o.hud) document.querySelector('#app').style.display = 'none';
    sc.sync(v);
  }, o);
const look = (page, x, z, r, yaw, pitch, at = 1) =>
  page.evaluate(
    ([x, z, r, yaw, pitch, at]) => {
      const sc = window.__bankroll.scene();
      sc.rig.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
      // (x may be a field: then z is how far from the middle, and yaw is seen from there)
      const f = z === null ? sc.geo.fields[x] : null;
      sc.rig.lookAt(f ? f.x * at : x, f ? f.z * at : z, r, f ? f.rot + yaw : yaw, pitch, true);
      sc.invalidate();
    },
    [x, z, r, yaw, pitch, at],
  );
const shoot = async (page, wait = 1500) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: tmp, timeout: 240000 });
};

if (want('boards'))
  for (const [board, S] of [['compact', 9], ['seaside', 10], ['ski', 10], ['tech', 10], ['big', 12]]) {
    const { page, close } = await open(board, 960, 640);
    await dress(page);
    const size = await page.evaluate(() => window.__bankroll.scene().geo.S);
    await look(page, 0, 0, (size || S) * 0.262, 0.5, 0.5);
    await shoot(page);
    save(`src/client/ui/boards/${board}.webp`, 480, 320, 80);
    await close();
  }

if (want('cover')) {
  const { page, close } = await open('big', 1200, 900, 2);
  await dress(page, { pos: [9, 7, 5, 4], levels: { 6: 5, 8: 3, 9: 4, 11: 5, 13: 3, 14: 4 }, colors: ['red', 'blue', 'green', 'yellow'] });
  await look(page, 8, null, 3.45, -0.46, 0.365, 0.54);
  // the name as on the title screen
  await page.evaluate(() => {
    const app = document.querySelector('#app');
    app.insertAdjacentHTML('afterend', '<div id="cover" style="position:fixed;inset:0;z-index:9;pointer-events:none;background:linear-gradient(0deg,rgba(8,4,2,.55),rgba(8,4,2,0) 34%)"><img style="position:absolute;left:50%;bottom:44px;width:1010px;transform:translateX(-50%);filter:drop-shadow(0 22px 24px rgba(0,0,0,.65))"></div>');
    document.querySelector('#cover img').src = window.__logo;
  });
  await shoot(page, 2500);
  save('public/cover.jpg', 1200, 900, 88);
  await close();
}

const SHOTS = [
  ['1-small-town', 'compact', { hud: true, pos: [4, 10, 17, 24] }, [0, 0.3, 3.3, 0.5, 0.62]],
  ['2-snowpeak', 'ski', { pieces: ['snowmobile', 'helicopter', 'bus', 'van'], pos: [27, 30, 22, 19], snow: [17, 18, 20] }, [0, 0.2, 3.1, 0.42, 0.44]],
  ['3-byte-city', 'tech', { pieces: ['robot', 'scooter', 'limo', 'tram'], pos: [12, 13, 14, 19] }, [12, null, 3, 0.45, 0.48, 0.6]],
  ['4-pieces', 'seaside', { pieces: ['sailboat', 'taxi', 'foodtruck', 'scooter'], pos: [2, 3, 4, 5], colors: ['blue', 'yellow', 'red', 'green'] }, [4, null, 1.55, 0.34, 0.4, 0.74]],
];
for (const [name, board, view, cam] of SHOTS)
  if (want('shots') || only.includes(name)) {
    const { page, close } = await open(board, 1280, 720, 1.5);
    await dress(page, view);
    await look(page, ...cam);
    await shoot(page);
    save(`public/shots/${name}.jpg`, 1600, 900, 86);
    await close();
  }
rmSync(tmp, { force: true });
await browser.close();
server.close();
console.log('done');
