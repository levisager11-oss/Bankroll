// Renders the store cover (public/cover.png, copied to dist/ by the build) from the real game:
// a big board dressed with owners, shops, towers and pieces.  node scripts/e2e/cover.mjs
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
  const f = sc.geo.fields[35];
  sc.rig.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
  sc.rig.lookAt(f.x * 0.55, f.z * 0.55, 3.4, f.rot + 0.55, 0.72, true);
  sc.invalidate();
});
await page.waitForTimeout(800);
await page.screenshot({ path: `${root}public/cover.png` });
await browser.close();
server.close();
console.log('wrote public/cover.png');
