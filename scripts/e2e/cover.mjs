// Renders the pictures for the game's page on Toki from the real game (public/, copied to dist/ by
// the build): the cover (a big board dressed with owners, shops, towers and pieces, plus the logo)
// and four screenshots.  npx vite build && node scripts/e2e/cover.mjs
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('../../', import.meta.url).pathname;
const { server, url } = await serve(`${root}dist`);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto(`${url}/?e2e=1`);
await page.waitForTimeout(500);
await page.click('[data-testid=btn-play-computers]');
await page.locator('[data-testid="board-seg"] button').nth(0).click();
await page.click('[data-testid=btn-start]');
await page.waitForFunction(() => window.__bankroll?.ready(), null, { timeout: 30000 });
const jpg = (name) => page.screenshot({ path: `${root}public/${name}`, type: 'jpeg', quality: 86 });
mkdirSync(`${root}public/shots`, { recursive: true });
// 1 and 2: the game as it starts, and the first field to buy
await page.waitForTimeout(600);
await jpg('shots/1-your-turn.jpg');
await page.click('[data-testid=btn-roll]');
await page.waitForFunction(() => window.__bankroll.ready() && document.querySelector('[data-testid=action-buy],[data-testid=action-end],[data-testid=card-overlay]'), null, { timeout: 30000 });
await page.waitForTimeout(900);
await jpg('shots/2-first-roll.jpg');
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
await page.evaluate(() => {
  const b = window.__bankroll;
  const sc = b.scene();
  const v = structuredClone(b.view());
  const ids = v.players.map((p) => p.id);
  const levels = [1, 2, 0, 3, 5, 4, 2, 0, 1, 3, 4, 5];
  b.board().fields.forEach((def, f) => {
    if (def.kind === 'property' || def.kind === 'transit' || def.kind === 'utility')
      v.fields[f] = { owner: ids[f % ids.length], buildings: def.kind === 'property' ? levels[f % levels.length] : 0, mortgaged: false };
  });
  v.players.forEach((p, i) => (p.position = [33, 36, 38, 28][i] ?? 0));
  sc.sync(v);
  document.querySelector('.hud')?.setAttribute('style', 'display:none');
  document.querySelectorAll('.card-overlay, [data-testid=card-overlay]').forEach((e) => e.remove());
});
const geo = await page.evaluate(() => window.__bankroll.scene().geo.fields.map((f) => ({ x: f.x, z: f.z, rot: f.rot })));
// 3 and 4: the whole table, and a street corner up close
await look(0, 0, 7.4, 0.5, 1.02);
await page.waitForTimeout(700);
await jpg('shots/3-the-board.jpg');
await look(geo[36].x * 0.8, geo[36].z * 0.8, 2.3, geo[36].rot + 0.35, 0.62);
await page.waitForTimeout(700);
await jpg('shots/4-up-close.jpg');
// the cover: the same table with the logo on a card
await look(geo[35].x * 0.55, geo[35].z * 0.55, 3.4, geo[35].rot + 0.55, 0.72);
await page.evaluate(() => {
  const d = document.createElement('div');
  d.setAttribute('style', 'position:fixed;left:0;right:0;margin:0 auto;width:max-content;white-space:nowrap;bottom:40px;transform:rotate(-2deg);background:#fbf5e4;border-radius:22px;padding:14px 34px 18px;box-shadow:0 10px 0 rgba(60,40,20,.28),0 24px 50px rgba(0,0,0,.35);z-index:99');
  d.innerHTML = '<h1 class="logo" style="font-size:92px;margin:0;line-height:1.1"><span class="logo-b" style="border-radius:20px;padding:0 18px;margin-right:8px;box-shadow:0 7px 0 #17452a">B</span>ANKROLL</h1>';
  document.body.appendChild(d);
});
await page.waitForTimeout(800);
await jpg('cover.jpg');
await browser.close();
server.close();
console.log('wrote public/cover.jpg and public/shots/');
