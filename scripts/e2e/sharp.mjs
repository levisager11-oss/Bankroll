// Phone sharpness check for the 3D board: a 390x780 touch phone at device scale 3, the normal
// play view and the closest zoom, on both boards. Saves full shots plus 1:1 crops around the
// field in focus, and prints the renderer's numbers (pixel ratio, draw calls, textures).
//
//   npx vite build --outDir dist-3d && node scripts/e2e/sharp.mjs <label> [dist-3d] [out-dir] [query]
// (query e.g. '&gfx=high' to see the level a current phone gets; this machine's GPU is software)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = new URL('../../', import.meta.url).pathname;
const label = process.argv[2] || 'shot';
const dist = process.argv[3] || 'dist-3d';
const OUT = `${root}${process.argv[4] || 'e2e-shots-3d/sharp'}`;
const query = process.argv[5] || '';
mkdirSync(OUT, { recursive: true });
const { server, url } = await serve(`${root}${dist}`);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = {};

async function one(board) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'en-US' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(`${url}/?e2e=1${query}`);
  await page.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  await page.click('[data-testid=btn-play-computers]');
  await page.locator('[data-testid="board-seg"] button').nth(board === 'big' ? 0 : 1).click();
  await page.click('[data-testid=btn-start]');
  await page.waitForFunction(() => window.__bankroll?.ready(), null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.click('[data-testid=btn-roll]');
  await page.waitForFunction(() => window.__bankroll.ready() && document.querySelector('[data-testid=action-buy],[data-testid=action-end]'), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const info = async () =>
    page.evaluate(() => {
      const sc = window.__bankroll.scene();
      const r = sc.renderer;
      r.info.autoReset = true;
      r.render(sc.scene, sc.rig.camera);
      const me = window.__bankroll.session().seatId;
      const field = window.__bankroll.view().players.find((p) => p.id === me).position;
      return {
        quality: sc.quality,
        pixelRatio: r.getPixelRatio(),
        calls: r.info.render.calls,
        triangles: r.info.render.triangles,
        textures: r.info.memory.textures,
        geometries: r.info.memory.geometries,
        print: sc.printInfo ? sc.printInfo() : { canvas: [sc.boardCanvas?.width, sc.boardCanvas?.height] },
        field,
        at: sc.screenOf(field),
        dist: sc.rig.distance,
      };
    });
  const crop = async (name, at) => {
    const s = 130;
    const x = Math.max(0, Math.min(390 - s, at.x - s / 2));
    const y = Math.max(0, Math.min(780 - s, at.y - s / 2 - 20));
    await page.screenshot({ path: `${OUT}/${label}-${board}-${name}-crop.png`, clip: { x, y, width: s, height: s } });
  };
  const play = await info();
  await page.screenshot({ path: `${OUT}/${label}-${board}-play.png` });
  await crop('play', play.at);
  await page.evaluate(() => {
    const sc = window.__bankroll.scene();
    sc.rig.zoom(0.001);
    sc.invalidate();
  });
  await page.waitForTimeout(2500);
  const zoom = await info();
  await page.screenshot({ path: `${OUT}/${label}-${board}-zoom.png` });
  // the closest zoom keeps the camera's target in the middle of the free part of the screen
  await crop('zoom', { x: 195, y: 330 });
  report[board] = { play, zoom };
  await ctx.close();
}

await one('big');
await one('compact');
writeFileSync(`${OUT}/${label}.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
await browser.close();
server.close();
