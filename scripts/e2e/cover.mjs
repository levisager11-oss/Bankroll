// Renders the pictures for the game's page on Toki from the real game (public/, copied to dist/ by
// the build): the cover (Sunny Bay dressed with owners, shops, towers and pieces, plus the logo)
// and four screenshots of what 2.0 brought.  npx vite build && node scripts/e2e/cover.mjs
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('../../', import.meta.url).pathname;
const { server, url } = await serve(`${root}dist`);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'en-US' });
// a player with a few games behind them (some looks unlocked), about to start a quick game on Sunny Bay
await page.addInitScript(() => {
  if (sessionStorage.getItem('cover')) return;
  sessionStorage.setItem('cover', '1');
  localStorage.clear();
  const stats = { games: 6, wins: 3, scoredWins: 3, quickGames: 4, quickWins: 2, quickScored: 2, boardsPlayed: ['compact', 'seaside', 'ski'], boardsWon: ['compact', 'seaside'] };
  localStorage.setItem('bankroll.profile', JSON.stringify({ v: 1, name: 'Kim', piece: 'sailboat', color: 'blue', dice: 'ocean', table: 'walnut', stats, seen: [], setup: { board: 'seaside', quick: true, levels: ['normal', 'normal', 'hard'] } }));
});
await page.goto(`${url}/?e2e=1`);
// the 3D table is built after the menus are on screen
await page.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
await page.waitForTimeout(800);
const jpg = (name) => page.screenshot({ path: `${root}public/${name}`, type: 'jpeg', quality: 86 });
mkdirSync(`${root}public/shots`, { recursive: true });
const look = (x, z, dist, yaw, pitch) =>
  page.evaluate(
    ([x, z, dist, yaw, pitch]) => {
      const sc = window.__bankroll.scene();
      sc.rig.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
      sc.rig.lookAt(x, z, dist, yaw, pitch, true);
      sc.invalidate();
    },
    [x, z, dist, yaw, pitch],
  );
/** Owners and buildings everywhere, pieces spread out; `extra` changes the view further. */
const dress = (extra) =>
  page.evaluate((extra) => {
    const b = window.__bankroll;
    const sc = b.scene();
    const v = structuredClone(b.view());
    const ids = v.players.map((p) => p.id);
    const levels = [1, 2, 0, 3, 5, 4, 2, 0, 1, 3, 4, 5];
    b.board().fields.forEach((def, f) => {
      if (def.kind === 'property' || def.kind === 'transit' || def.kind === 'utility')
        v.fields[f] = { owner: ids[f % ids.length], buildings: def.kind === 'property' ? levels[f % levels.length] : 0, mortgaged: false };
    });
    v.players.forEach((p, i) => (p.position = [27, 30, 22, 19][i] ?? 0));
    if (extra === 'snow') for (const i of b.board().districts.find((d) => d.id === 'chalets').fields) v.fields[i] = { ...v.fields[i], buildings: 0, snow: v.round + 1 };
    sc.sync(v);
    document.querySelector('.hud')?.setAttribute('style', 'display:none');
    document.querySelectorAll('[data-testid=card-overlay]').forEach((e) => e.remove());
  }, extra);
const leave = async () => {
  await page.click('[data-testid=btn-menu]');
  await page.click('[data-testid=menu-leave]');
  if (await page.locator('[data-testid=confirm-yes]').count()) await page.click('[data-testid=confirm-yes]');
  await page.waitForTimeout(500);
};

// 1: one tap on "Quick game": Sunny Bay, summer, and the first tip
await page.click('[data-testid=btn-quick]');
await page.waitForFunction(() => window.__bankroll?.ready() && document.querySelector('[data-testid=coach-tip]'), null, { timeout: 30000 });
await page.waitForTimeout(900);
await jpg('shots/1-quick-game.jpg');
// the cover: Sunny Bay dressed up, with the logo
await dress();
const geo = await page.evaluate(() => window.__bankroll.scene().geo.fields.map((f) => ({ x: f.x, z: f.z, rot: f.rot })));
await look(geo[26].x * 0.55, geo[26].z * 0.55, 3.4, geo[26].rot + 0.55, 0.72);
await page.evaluate(() => {
  const d = document.createElement('div');
  d.id = 'cover-logo';
  d.setAttribute('style', 'position:fixed;left:0;right:0;margin:0 auto;width:max-content;white-space:nowrap;bottom:54px;z-index:99;filter:drop-shadow(0 22px 26px rgba(0,0,0,.45))');
  const letters = 'BANKROLL'.split('').map((ch, i) => `<span class="logo-l logo-l${i}">${ch}</span>`).join('');
  d.innerHTML = `<h1 class="logo" style="font-size:128px;margin:0"><span class="logo-sign">${letters}</span><span class="logo-seal">$</span></h1>`;
  document.body.appendChild(d);
});
await page.waitForTimeout(900);
await jpg('cover.jpg');
await page.evaluate(() => {
  document.getElementById('cover-logo')?.remove();
  document.querySelector('.hud')?.removeAttribute('style');
});
await leave();

// 2: Snowpeak from above, a district snowed in
await page.click('[data-testid=btn-play-computers]');
await page.click('[data-testid=board-ski]');
await page.click('[data-testid=btn-start]');
await page.waitForFunction(() => window.__bankroll?.ready(), null, { timeout: 30000 });
await page.waitForTimeout(600);
await dress('snow');
await look(0, 0, 6.6, 0.55, 1.0);
await page.waitForTimeout(900);
await jpg('shots/2-snowpeak.jpg');
await page.evaluate(() => document.querySelector('.hud')?.removeAttribute('style'));
await leave();

// 3: Byte City up close, start-ups and data centers
await page.click('[data-testid=btn-play-computers]');
await page.click('[data-testid=board-tech]');
await page.click('[data-testid=btn-start]');
await page.waitForFunction(() => window.__bankroll?.ready(), null, { timeout: 30000 });
await page.waitForTimeout(600);
await dress();
const geo2 = await page.evaluate(() => window.__bankroll.scene().geo.fields.map((f) => ({ x: f.x, z: f.z, rot: f.rot })));
await look(geo2[12].x * 0.75, geo2[12].z * 0.75, 2.6, geo2[12].rot + 0.4, 0.66);
await page.waitForTimeout(900);
await jpg('shots/3-byte-city.jpg');
await page.evaluate(() => document.querySelector('.hud')?.removeAttribute('style'));
await leave();

// 4: pieces & looks
await page.click('[data-testid=btn-collection]');
await page.waitForTimeout(900);
await jpg('shots/4-pieces-and-looks.jpg');
await browser.close();
server.close();
console.log('wrote public/cover.jpg and public/shots/');
