// Browser checks for the Bankroll client: builds, serves dist/, plays real games through the
// UI at phone and desktop sizes and saves screenshots of every screen and state.
//
//   node scripts/e2e/run.mjs                 build + all checks, screenshots in e2e-shots/
//   node scripts/e2e/run.mjs --no-build      reuse dist/
//   node scripts/e2e/run.mjs --only=full     one scenario (menus | states | full | models | online | save)
//
// The dev hook window.__bankroll (enabled with ?e2e=1) is only used to READ state and to place
// the camera for close-ups; every game action is a click on the real UI.
import { execSync, spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith('--only='))?.slice(7);
const root = new URL('../../', import.meta.url).pathname;
// Two checks can run side by side when each gets its own folders and port:
//   E2E_DIST=dist-a E2E_SHOTS=e2e-shots-a E2E_ROOMS_PORT=8792 node scripts/e2e/run.mjs …
const DIST = process.env.E2E_DIST || 'dist';
const OUT = `${root}${process.env.E2E_SHOTS || 'e2e-shots'}`;
mkdirSync(OUT, { recursive: true });
// Online play goes through a local copy of the rooms server (wrangler dev), never the live one.
const ROOMS_PORT = Number(process.env.E2E_ROOMS_PORT || 8791);
const ROOMS_URL = `http://127.0.0.1:${ROOMS_PORT}`;
// E2E_URL=https://bankroll.playtoki.app checks the live game (and its live rooms server) instead:
// use it with --only=online.
const LIVE = process.env.E2E_URL?.replace(/\/$/, '') || null;
if (!LIVE && !args.includes('--no-build')) execSync(`npx vite build --outDir ${DIST}`, { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_ROOMS_URL: ROOMS_URL } });
let rooms = null;
async function startRooms() {
  if (rooms || LIVE) return;
  rooms = spawn('npx', ['wrangler', 'dev', '--local', '--port', String(ROOMS_PORT), '--ip', '127.0.0.1', '--persist-to', `${root}node_modules/.cache/e2e-rooms-${ROOMS_PORT}`], { cwd: `${root}worker`, stdio: 'ignore', detached: true });
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${ROOMS_URL}/new`, { headers: { origin: 'http://127.0.0.1:1' } })).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the local rooms server did not start');
}
const stopRooms = () => {
  if (rooms) try { process.kill(-rooms.pid); } catch {}
  rooms = null;
};

const SIZES = [
  { name: '390x780', w: 390, h: 780 },
  { name: '360x640', w: 360, h: 640 },
  { name: '780x390', w: 780, h: 390 },
  { name: '1280x800', w: 1280, h: 800 },
];
const { server, url } = LIVE ? { server: { close() {} }, url: LIVE } : await serve(`${root}${DIST}`);
const via = LIVE && (process.env.HTTPS_PROXY || process.env.https_proxy);
const proxy = via ? ((u) => ({ server: `${u.protocol}//${u.host}`, username: decodeURIComponent(u.username) || undefined, password: decodeURIComponent(u.password) || undefined }))(new URL(via)) : undefined;
const browser = await chromium.launch({ proxy, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const problems = [];
await startRooms();

async function newPage(size, lang = 'en', extra = {}) {
  const ctx = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, locale: lang === 'de' ? 'de-CH' : 'en-US', hasTouch: size.w < 900, ...extra });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`[${size.name}] pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`[${size.name}] console: ${m.text()}`);
  });
  return { ctx, page };
}

const shot = async (page, size, name) => {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${size.name}-${name}.png` });
};
const tid = (page, id) => page.locator(`[data-testid="${id}"]`);
const has = async (page, id) => (await tid(page, id).count()) > 0 && (await tid(page, id).first().isVisible());
const click = async (page, id) => {
  await tid(page, id).first().click();
  await page.waitForTimeout(120);
};
const state = (page) =>
  page.evaluate(() => {
    const b = window.__bankroll;
    const s = b.session();
    const v = b.view();
    if (!s || !v) return null;
    const me = s.seatId;
    return { ready: b.ready(), phase: v.phase, me, round: v.round, seq: v.seq, pending: v.pending, players: v.players.map((p) => ({ id: p.id, cash: p.cash, bankrupt: p.bankrupt, position: p.position, impounded: p.impounded })), fields: v.fields };
  });

async function waitReady(page, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const ok = await page.evaluate(() => window.__bankroll?.ready());
    if (ok) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

async function startLocal(page, { board = 'compact', bots = 1, ending = '12', speedFast = true } = {}) {
  await page.goto(`${url}/?e2e=1`);
  // the 3D table is built after the menus are on screen
  await page.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
  await page.waitForTimeout(400);
  await click(page, 'btn-play-computers');
  await click(page, `board-${board}`);
  // the classic game, so the ending can be chosen (new players start on the quick game)
  await page.locator('[data-testid="mode-seg"] button').nth(1).click();
  const cur = await page.locator('[data-testid^="bot-remove-"]').count();
  for (let i = cur; i < bots; i++) await click(page, 'bot-add');
  for (let i = cur; i > bots; i--) await click(page, `bot-remove-${i - 1}`);
  const idx = { last: 0, 12: 1, 20: 2, 30: 3 }[ending];
  await page.locator('[data-testid="ending-seg"] button').nth(idx).click();
  if (speedFast) {
    await click(page, 'rules-expander');
    const speedSeg = page.locator('.rules-body .field-row').nth(1).locator('button');
    await speedSeg.nth(2).click();
  }
  await click(page, 'btn-start');
  await waitReady(page);
}

/** Tap a field on the 3D board (through the canvas). */
async function tapField(page, field) {
  const where = () => page.evaluate((f) => window.__bankroll.scene().screenOf(f), field);
  const vp = page.viewportSize();
  let p = await where();
  // a field outside the picture (or under the panels): look at the whole board first
  if (!p || p.x < 20 || p.x > vp.width - 20 || p.y < 90 || p.y > vp.height * 0.6) {
    await click(page, 'btn-overview');
    await page.waitForTimeout(1200);
    p = await where();
  }
  if (!p) return;
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(250);
}

/** Play one decision through the UI. Returns a label of what was done. */
async function step(page, opts = {}) {
  const st = await state(page);
  if (!st) return 'none';
  if (!st.ready) {
    await page.waitForTimeout(150);
    return 'wait';
  }
  if (await has(page, 'game-over')) return 'over';
  if (await has(page, 'card-overlay')) {
    await page.waitForTimeout(200);
    return 'card';
  }
  if (await has(page, 'incoming-trade')) {
    await opts.onState?.('incoming');
    await click(page, opts.acceptTrades ? 'btn-accept-trade' : 'btn-decline-trade');
    return 'trade-answer';
  }
  if (await has(page, 'debt-panel')) {
    await opts.onState?.('debt');
    if (await tid(page, 'btn-pay-debt').isEnabled()) await click(page, 'btn-pay-debt');
    else {
      const raise = page.locator('[data-testid^="raise-"]');
      if (await raise.count()) await raise.first().click();
      else {
        await click(page, 'btn-bankrupt');
        await click(page, 'confirm-yes');
      }
    }
    await page.waitForTimeout(150);
    return 'debt';
  }
  if (await has(page, 'auction-panel')) {
    await opts.onState?.('auction');
    if (opts.bidOnce && (await has(page, 'bid-10'))) {
      opts.bidOnce = false;
      await click(page, 'bid-10');
      return 'bid';
    }
    if (await has(page, 'btn-pass-auction')) await click(page, 'btn-pass-auction');
    else await page.waitForTimeout(300);
    return 'auction';
  }
  if (await has(page, 'action-buy')) {
    await opts.onState?.('buy');
    if (opts.declineNext) {
      opts.declineNext = false;
      await click(page, 'btn-decline');
      return 'decline';
    }
    if (await tid(page, 'btn-buy').isEnabled()) await click(page, 'btn-buy');
    else await click(page, 'btn-decline');
    return 'buy';
  }
  if (await has(page, 'action-roll')) {
    await opts.onState?.('roll');
    if (await has(page, 'btn-pay-fine')) {
      await opts.onState?.('impound');
    }
    await click(page, 'btn-roll');
    return 'roll';
  }
  if (await has(page, 'action-end')) {
    await opts.onState?.('end');
    if (opts.beforeEnd) await opts.beforeEnd();
    await click(page, 'btn-end-turn');
    return 'end';
  }
  await page.waitForTimeout(200);
  return 'idle';
}

// ---------- scenarios ----------

async function menus(size, lang) {
  const { ctx, page } = await newPage(size, lang);
  const n = (x) => `${lang}-${x}`;
  await page.goto(`${url}/?e2e=1`);
  await page.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  await shot(page, size, n('title'));
  await click(page, 'btn-play-computers');
  await shot(page, size, n('setup'));
  await click(page, 'rules-expander');
  await page.locator('.panel-body').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await shot(page, size, n('setup-rules'));
  await click(page, 'btn-back');
  await click(page, 'btn-howto');
  await shot(page, size, n('howto'));
  await click(page, 'btn-back');
  await click(page, 'btn-settings');
  await shot(page, size, n('settings'));
  await click(page, 'btn-back');
  await click(page, 'btn-play-online');
  await shot(page, size, n('online'));
  await page.locator('[data-testid="code-input"]').fill('ZZZZZ');
  await click(page, 'btn-join');
  await page.waitForTimeout(700);
  await shot(page, size, n('online-notfound'));
  await click(page, 'btn-create-room');
  await page.waitForTimeout(600);
  await shot(page, size, n('lobby'));
  await click(page, 'btn-add-bot');
  await click(page, 'btn-add-bot');
  await page.waitForTimeout(300);
  await shot(page, size, n('lobby-bots'));
  await ctx.close();
}

/** Play until each decision type was seen once, taking screenshots. */
async function states(size, lang = 'en') {
  const { ctx, page } = await newPage(size, lang);
  const n = (x) => `${lang}-${x}`;
  await startLocal(page, { bots: 2, ending: '12' });
  const seen = new Set();
  const opts = {
    bidOnce: true,
    declineNext: true,
    onState: async (s) => {
      if (seen.has(s)) return;
      seen.add(s);
      await shot(page, size, n(`state-${s}`));
    },
  };
  let did = { deed: false, fields: false, trade: false, menu: false, log: false, card: false };
  for (let i = 0; i < 400; i++) {
    const st = await state(page);
    if (!did.card && (await has(page, 'card-overlay'))) {
      did.card = true;
      await shot(page, size, n('card'));
    }
    if (st?.ready && (await has(page, 'action-end')) && !did.deed) {
      did.deed = true;
      const mine = st.fields.map((f, i) => (f.owner === st.me ? i : -1)).filter((x) => x >= 0);
      await tapField(page, mine[0] ?? 1);
      await shot(page, size, n('deed'));
      if (await has(page, 'sheet-close')) await click(page, 'sheet-close');
      await tapField(page, 0);
      await shot(page, size, n('deed-corner'));
      if (await has(page, 'sheet-close')) await click(page, 'sheet-close');
      await click(page, 'btn-my-fields');
      await shot(page, size, n('my-fields'));
      await click(page, 'sheet-close');
      if (await has(page, 'btn-trade')) {
        await click(page, 'btn-trade');
        await page.waitForTimeout(200);
        const tf = page.locator('[data-testid="take-fields"] [data-testid^="tf-"]:not([disabled])');
        if (await tf.count()) await tf.first().click();
        await shot(page, size, n('trade-builder'));
        await click(page, 'sheet-close');
      }
      await click(page, 'btn-menu');
      await shot(page, size, n('menu'));
      await click(page, 'sheet-close');
      await click(page, 'btn-log');
      await shot(page, size, n('log'));
      await click(page, 'sheet-close');
    }
    const r = await step(page, opts);
    if (r === 'over') break;
    if (seen.has('buy') && seen.has('auction') && seen.has('end') && seen.has('roll') && did.deed && (did.card || i > 250)) break;
  }
  // a still frame while waiting for a computer
  await ctx.close();
  return seen;
}

/** A whole game to game over, with a trade, an auction and save/reload/continue. */
async function full(size) {
  const { ctx, page } = await newPage(size, 'en');
  await startLocal(page, { bots: 1, ending: '12' });
  const seen = new Set();
  let proposed = false;
  let reloaded = false;
  const opts = {
    bidOnce: true,
    declineNext: true,
    acceptTrades: false,
    onState: (s) => seen.add(s),
    beforeEnd: async () => {
      if (proposed) return;
      const st = await state(page);
      const others = st.fields.map((f, i) => (f.owner && f.owner !== st.me ? i : -1)).filter((x) => x >= 0);
      if (!others.length || !(await has(page, 'btn-trade'))) return;
      proposed = true;
      await click(page, 'btn-trade');
      const tf = page.locator('[data-testid="take-fields"] [data-testid^="tf-"]:not([disabled])');
      if (await tf.count()) await tf.first().click();
      await page.locator('[data-testid="give-cash"]').fill('400');
      await page.waitForTimeout(200);
      await shot(page, size, 'full-trade-offer');
      await click(page, 'btn-send-offer');
      await page.waitForTimeout(300);
      await shot(page, size, 'full-trade-wait');
      await waitReady(page);
      await page.waitForTimeout(1500);
      await shot(page, size, 'full-trade-answered');
    },
  };
  const t0 = Date.now();
  let last = '';
  for (let i = 0; i < 4000; i++) {
    const r = await step(page, opts);
    if (r !== 'wait' && r !== 'idle') last = r;
    if (r === 'over') break;
    const st = await state(page);
    if (!reloaded && st && st.round >= 4 && st.ready && (await has(page, 'action-roll'))) {
      reloaded = true;
      const before = JSON.stringify({ seq: st.seq, players: st.players, fields: st.fields });
      await page.reload();
      await page.waitForTimeout(800);
      await shot(page, size, 'full-continue-title');
      await click(page, 'btn-continue');
      await waitReady(page);
      const after = await state(page);
      const same = JSON.stringify({ seq: after.seq, players: after.players, fields: after.fields }) === before;
      if (!same) problems.push(`[${size.name}] continue did not restore the same state`);
      await shot(page, size, 'full-continued');
    }
    if (Date.now() - t0 > 12 * 60 * 1000) {
      problems.push(`[${size.name}] full game timed out (last: ${last})`);
      break;
    }
  }
  await page.waitForTimeout(800);
  await shot(page, size, 'full-game-over');
  const over = await has(page, 'game-over');
  if (!over) problems.push(`[${size.name}] no game over screen`);
  // the board stays in the picture above the result sheet
  if (over) {
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => {
      const sc = window.__bankroll.scene();
      const n = sc.geo.fields.length;
      const top = document.querySelector('[data-testid="game-over"]').getBoundingClientRect().top;
      const pts = [0, n / 4, n / 2, (3 * n) / 4].map((f) => sc.screenOf(f));
      return { top, pts, pose: sc.rig.goal };
    });
    const inside = seen.pts.filter((p) => p && p.x > 0 && p.x < size.w && p.y > 0 && p.y < seen.top).length;
    const portrait = size.h > size.w * 1.1;
    if (inside < (portrait && seen.top > size.h * 0.3 ? 4 : 2)) problems.push(`[${size.name}] the board is not in view at game over: ${JSON.stringify(seen)}`);
    // ...and it is really painted there (a style on the sheet once made the browser cut a hole into the 3D picture)
    const ok = seen.pts.filter(Boolean);
    const mid = { x: Math.round(ok.reduce((n, p) => n + p.x, 0) / ok.length), y: Math.round(ok.reduce((n, p) => n + p.y, 0) / ok.length) };
    if (ok.length === 4 && mid.y < seen.top - 4 && mid.y > 0) {
      const png = (await page.screenshot({ clip: { x: mid.x - 2, y: mid.y - 2, width: 4, height: 4 } })).toString('base64');
      const rgb = await page.evaluate(async (b64) => {
        const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d');
        c.drawImage(bmp, 0, 0);
        return [...c.getImageData(1, 1, 1, 1).data].slice(0, 3);
      }, png);
      const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor.match(/\d+/g).slice(0, 3).map(Number));
      if (rgb.every((v, i) => Math.abs(v - bg[i]) < 6)) problems.push(`[${size.name}] the board is not painted at game over (page colour at ${mid.x},${mid.y})`);
    }
  }
  console.log(`full game ${over ? 'finished' : 'NOT finished'} in ${Math.round((Date.now() - t0) / 1000)} s; states: ${[...seen].join(', ')}; trade proposed: ${proposed}; reload checked: ${reloaded}`);
  // rematch works
  if (over) {
    await click(page, 'btn-rematch');
    await waitReady(page);
    await shot(page, size, 'full-rematch');
  }
  await ctx.close();
}

/** Close-ups of the 3D models (camera placed through the dev hook). */
async function models(size) {
  const { ctx, page } = await newPage(size, 'en');
  await startLocal(page, { board: 'big', bots: 7, ending: '12' });
  await page.waitForTimeout(500);
  // dress the board: owners, shops, a tower, a mortgage; spread the pieces
  await page.evaluate(() => {
    const b = window.__bankroll;
    const sc = b.scene();
    const v = structuredClone(b.view());
    const ids = v.players.map((p) => p.id);
    const props = b.board().fields.map((d, i) => (d.kind === 'property' ? i : -1)).filter((i) => i >= 0);
    props.forEach((f, i) => {
      v.fields[f] = { owner: ids[i % ids.length], buildings: [0, 1, 2, 3, 4, 5][i % 6], mortgaged: i % 7 === 6 };
    });
    v.fields[39].buildings = 5;
    v.fields[37].buildings = 4;
    v.fields[24].mortgaged = true;
    v.fields[24].buildings = 0;
    v.players.forEach((p, i) => (p.position = [2, 5, 12, 15, 25, 28, 33, 35][i]));
    v.players[0].position = 10;
    v.players[0].impounded = true;
    sc.sync(v);
    window.__fake = v;
  });
  const look = async (x, z, r, yaw, pitch, name) => {
    await page.evaluate(([x, z, r, yaw, pitch]) => {
      const sc = window.__bankroll.scene();
      sc.rig.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
      sc.rig.lookAt(x, z, r, yaw, pitch, true);
      sc.invalidate();
    }, [x, z, r, yaw, pitch]);
    await page.evaluate(() => document.querySelector('.hud')?.setAttribute('style', 'display:none'));
    await page.waitForTimeout(400);
    await shot(page, size, `model-${name}`);
  };
  const pieces = await page.evaluate(() => {
    const sc = window.__bankroll.scene();
    return window.__fake.players.map((p) => ({ piece: p.piece, f: sc.geo.fields[p.position] }));
  });
  for (const p of pieces) await look(p.f.x, p.f.z, 0.55, p.f.rot + 0.6, 0.5, `piece-${p.piece}`);
  const geo = await page.evaluate(() => window.__bankroll.scene().geo.fields.map((f) => ({ x: f.x, z: f.z, rot: f.rot })));
  await look(geo[39].x, geo[39].z, 0.9, geo[39].rot + 0.5, 0.55, 'tower');
  await look(geo[37].x, geo[37].z, 0.9, geo[37].rot - 0.4, 0.6, 'shops');
  await look(geo[24].x, geo[24].z, 1.2, geo[24].rot, 0.9, 'mortgage');
  await look(0, 0.9, 0.8, 0.3, 0.7, 'dice');
  await look(-2.4, -2.4, 1.4, 0.2, 0.9, 'deck');
  await look(geo[5].x, geo[5].z, 1.6, geo[5].rot, 1.25, 'print-bottom');
  await look(geo[0].x, geo[0].z, 1.4, geo[0].rot, 1.2, 'print-corner');
  await look(0, 0, 7, 0, 1.0, 'overview');
  await ctx.close();
}

/** Two browsers: the host creates a room, a friend joins by ?room=CODE. */
async function online(size) {
  await startRooms();
  const opts = { viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1, hasTouch: true };
  const ctx = await browser.newContext(opts);
  const ctxB = await browser.newContext(opts);
  const a = await ctx.newPage();
  const b = await ctxB.newPage();
  for (const p of [a, b]) p.on('pageerror', (e) => problems.push(`[online] pageerror: ${e.message}`));
  await a.goto(`${url}/?e2e=1`);
  await a.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
  await a.waitForTimeout(400);
  await click(a, 'btn-play-online');
  await click(a, 'btn-create-room');
  await a.waitForTimeout(500);
  const code = (await tid(a, 'room-code').textContent()).trim();
  await b.goto(`${url}/?e2e=1&room=${code}`);
  await b.waitForFunction(() => window.__bankroll?.stageReady?.() ?? true, null, { timeout: 60000 });
  await b.waitForTimeout(1200);
  await shot(b, size, 'online-guest-lobby');
  await shot(a, size, 'online-host-lobby');
  await click(a, 'btn-start-online');
  await a.waitForTimeout(800);
  await shot(a, size, 'online-host-game');
  await shot(b, size, 'online-guest-game');
  // both really play through the server: a few rounds, each at their own screen
  const playTo = async (round) => {
    const t0 = Date.now();
    for (;;) {
      for (const p of [a, b]) await step(p, { bidOnce: true, acceptTrades: false });
      const st = await state(a);
      if (st && (st.round >= round || st.phase === 'gameOver')) return;
      if (Date.now() - t0 > 4 * 60 * 1000) {
        problems.push(`[online] the game did not reach round ${round} (round ${st?.round})`);
        return;
      }
    }
  };
  const agree = async (when) => {
    await waitReady(a);
    await waitReady(b);
    await a.waitForTimeout(1500);
    const [sa, sb] = [await state(a), await state(b)];
    const pick = (x) => JSON.stringify({ seq: x?.seq, players: x?.players, fields: x?.fields });
    if (pick(sa) !== pick(sb)) problems.push(`[online] the two players see different games ${when}`);
  };
  await playTo(3);
  await agree('after 2 rounds');
  await shot(a, size, 'online-host-round3');
  await shot(b, size, 'online-guest-round3');
  // the guest leaves and comes back into the same seat
  const seatBefore = await b.evaluate(() => window.__bankroll.session()?.seatId);
  await b.reload(); // the link still has ?room=CODE: rejoins with the saved seat token
  await b.waitForTimeout(1200);
  await shot(b, size, 'online-guest-rejoined');
  const after = await b.evaluate(() => ({ view: !!window.__bankroll.view(), seat: window.__bankroll.session()?.seatId }));
  if (!after.view || after.seat !== seatBefore) problems.push(`[online] guest could not rejoin (${seatBefore} -> ${after.seat})`);
  await playTo(5);
  await agree('after the guest came back');
  await shot(b, size, 'online-guest-round5');
  await ctx.close();
  await ctxB.close();
}

const run = async (name, fn) => {
  if (only && only !== name) return;
  const t = Date.now();
  try {
    await fn();
  } catch (e) {
    problems.push(`${name}: ${e.stack ?? e}`);
  }
  console.log(`${name}: ${Math.round((Date.now() - t) / 1000)} s`);
};

await run('menus', async () => {
  for (const s of SIZES) await menus(s, 'en');
  await menus(SIZES[0], 'de');
  await menus(SIZES[3], 'de');
});
const sizeArg = args.find((a) => a.startsWith('--size='))?.slice(7);
const pick = sizeArg ? SIZES.filter((s) => s.name === sizeArg) : SIZES;
await run('states', async () => {
  for (const s of pick) await states(s, 'en');
  if (sizeArg) return;
  await states(SIZES[0], 'de');
});
await run('models', async () => {
  await models(SIZES[3]);
  await models(SIZES[0]);
});
await run('online', async () => {
  await online(SIZES[0]);
});
await run('full', async () => {
  await full(SIZES[0]);
});

await browser.close();
server.close();
stopRooms();
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(' -', p);
  process.exitCode = 1;
} else console.log('\nall browser checks passed');
