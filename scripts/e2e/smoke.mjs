// Quick look: open a URL at a size and save a screenshot. node scripts/e2e/smoke.mjs <out.png> <w> <h> [path] [waitMs]
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [out, w = '390', h = '780', path = '/?e2e=1', wait = '1500'] = process.argv.slice(2);
const { server, url } = await serve(new URL('../../dist', import.meta.url).pathname);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && console.log('console:', m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.goto(url + path);
await page.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
await page.waitForTimeout(Number(wait));
await page.screenshot({ path: out });
await browser.close();
server.close();
