# Bankroll

A property-trading board game set in a modern city, for the browser (Toki) and online play
through a Cloudflare Durable Object.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server for the client |
| `npm run build` | Client build to `dist/` |
| `npm test` | Vitest: rules, bots, hosts, fuzz |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run simulate` | Bot-only games in bulk for balancing (`-- --games 300 --board compact --players 4`) |

## Layout

- `src/engine/` – the rules. Pure TypeScript: no DOM, no Node APIs, no clock, no `Math.random`.
  The state is plain JSON (stored in Durable Object storage, sent over WebSockets).
  - `types.ts` – the contract: config, state, phases, actions, events, views.
  - `game.ts` – `createGame`, `applyAction` (pure, deterministic, seeded RNG in the state).
  - `legal.ts` – `legalActions` for buttons and bots. `auto.ts` – `autoAction` for timeouts.
  - `rules.ts` – shared helpers (`rentFor`, `netWorth`, `standings`, `pendingOf`, …).
  - `view.ts` – `viewFor` hides the RNG and the deck order. `boards.ts`, `cards.ts`, `texts/` (EN/DE).
- `src/bots/` – computer players (`chooseBotAction`, easy / normal / hard) and `playBotGame`.
- `src/host/` – `protocol.ts` (client ⇄ host messages, `GameHost`), `roomCore.ts` (lobby + game +
  clocks as a pure reducer, reused by the Worker), `localHost.ts` (offline host on top of `roomCore`).
- `src/client/` – the 3D client: `three/` (see *The look*), `ui/` (Preact screens), `game/`
  (session, animator), `core/` (profile, saves, rewards, looks, Toki).

## Boards and modes (2.0)

- **Quick game** (`config.quick`): `QUICK_ROUNDS` = 12 rounds, high start money, the richest wins. It sets
  `endMode`, `rounds` and `startMoney` itself; the client also sends those three, so a room server from before
  2.0 (which drops `quick`) still plays the same game. New players get it as the default and the title screen
  starts one in one tap (`startQuick` in `Screens.tsx`).
- **Five boards** (`BOARD_IDS`): the small town (28 fields), the big city (40) and three theme boards of 32
  fields, each with its own rule (`BoardDef.rule`), special square (`kind: 'special'`) and a few cards of its own
  (`CardDef.boards`):
  - `seaside` Sunny Bay, rule `seasons`: summer and winter change every `SEASON_ROUNDS` rounds (summer first,
    worked out from the round, nothing stored). Districts tagged `summer` / `winter` earn ×1.5 in their season
    and half out of it. The Lucky Wheel pays or costs one of `WHEEL`.
  - `ski` Snowpeak, rule `snow`: the Weather Station (a district with owned streets) and the Snowstorm card (the
    next district ahead) set `FieldState.snow` = last snowed-in round: no rent, no building. The Snow plow card
    clears all snow.
  - `tech` Byte City, rule `market`: the Stock Exchange and two cards set `GameState.market` (boom ×2 / bust ×0.5
    for districts tagged `startup`) until the end of the next round.
  - `rentFactor` / `rentFor` in `rules.ts` apply all of this, so bots, deeds and achievements see the same rent.
    `snow` and `market` are optional: older saves and rooms play on unchanged.
- **Pieces and looks** (`src/client/core/looks.ts`): 4 more vehicles (`PIECES` 9–12), 5 dice and 5 table looks,
  unlocked from the lifetime stats (nothing extra stored). `SeatInfo.dice` / `.table` carry them in rooms
  (`join` / `setSeat`); every player sees each player's dice and the host's table.
- **Tips** of the guided first games (`Session.checkTips`, `offerTip`): shown once each, the first time the
  situation comes up; `profile.tips` remembers them, Settings can turn them off (and on again from the start).

## The look (3.0)

Every model is built in code; there are no model or picture files except the five board pictures of the menus.

- **Each board has its own room** (`ROOM_LOOKS`, `STYLE`): the small town a kitchen by day, Sunny Bay a terrace by the
  sea, Snowpeak a cabin, Byte City and the big city a night in town. `rooms.ts` holds the walls, windows and light,
  `gameNight.ts` the table (mat, bank tray, box, props), `props.ts` what lies on it, `propArt.ts` everything
  printed, `logoArt.ts` the name. In development a warning says when a prop touches the board or hangs over the edge.
- `kit.ts` is the toolbox all models are made with: bevelled boxes, turned and swept shapes, merged into a few
  meshes. `stuff.ts` is the one material they share: a vertex carries its colour and what it is made of (metal,
  enamel, cloth, wood, glass, snow, a lit window …), so a whole board is a handful of draw calls.
- `boardModel.ts` is the board (frame, linen paper with foil), `boardPrint.ts` its print. `worlds.ts` is the little
  world in the middle, `buildings.ts` the shops and towers (a style per board), `pieces.ts` the metal vehicles.
  The world is alive (train, boats, lift, drones, clouds …) for `ALIVE` seconds after something happened, then it
  rests until the next move, so a waiting game costs nothing. Never with the battery saver, on weak devices or
  with reduced motion.
- `post.ts` finishes the picture: soft shade in corners, glow, a gentle lens blur (never while the player turns
  the camera), colours per room. `Gfx.finish` (`quality.ts`) is 2 (all), 1 (glow and colours) or 0 (straight to the
  screen: phones on the middle level and everything on the low one). `STEPS` takes the lens away first when a
  device is too slow. Without a finish the shading is *lean* (`setLean` in `stuff.ts`): the room's soft light
  becomes part of the sky light (`lift` in `ROOM_LOOKS`) and only metal and gloss look up what they mirror, which
  halves the time of a frame. New rooms need their `lift` measured, new materials a call of `setLean`. `?gfx=high|medium|low` picks a level.
- `fx.ts` is the big moments: coins from player to player, dust, light over a complete district, sparks, snow,
  confetti. They cast no shadows and never touch the lamp's shadow map; `BoardScene` has a method per moment
  (`coins`, `glowFields`, `burstJackpot`, `topple`, `celebrate` …) that `game/animator.ts` calls. Everything
  follows the game speed (`ms()`), and reduced motion leaves them out. `navigator.vibrate` gives a short tick for
  what happens to the player at this device (not with the battery saver).
- **Menus**: the table of the chosen board stands behind every menu. `frameMenu` in `ui/App.tsx` places it in the
  part of the screen that the menu leaves free: elements say what they cover with `data-cover` (`menu`, `top`,
  `bottom`). On wide screens menus stand on the left.
- `node scripts/e2e/pictures.mjs` makes the pictures from the real game: the boards for the menus
  (`src/client/ui/boards/`), the cover (4:3) and the screenshots (`public/`). Run `npx vite build` first.

## Start, speed and battery (2.0.2)

- **The menus come first.** `main.tsx` renders the UI, then builds the 3D table with `BoardScene.create`
  in small steps with pauses in between (about 40 ms of work at a time), so taps work while it is made.
  three.js and the scene are their own file (`import('./three/scene')`; the vehicle pictures load it through
  `core/thumbs.ts`). The wood pictures (`three/woodArt.ts`, no three.js) are made while that file downloads.
  Textures are uploaded one at a time and shaders compile in the background (`compileAsync`) before the first
  frame; the canvas fades in with it (`.stage-canvas.shown`).
- The table can arrive after a game started: `stageReady` / `whenStage()` in `app.ts`. Screens that place the
  camera list `stageReady` in their effects, and the event queue waits for it (`Animator.whenReady`), so no
  move is missed. `stage.scene` can be null at any time before that.
- **Frames.** The table draws only while something moves (as before). The lamp's shadow map is drawn again only
  when something on the table changed: `invalidate()` (default) marks it, `invalidate(false)` is for camera-only
  changes, and every tween step counts (`Tweens.version`). Anything that moves or removes a shadow-casting object
  outside a tween must call `invalidate()`. `frameGap` / `pace` (`three/quality.ts`): the menus draw 30 frames a
  second, phones and tablets (`pointer: coarse`) at most 60 in play, computers follow the screen.
- **Battery saver** (`profile.batterySaver`, off by default; Settings and the in-game menu): 30 frames a second
  (20 on the menus), pixel ratio at most 1.5 and the lowest quality level (`qualityState`). Drawing only.
  The automatic steps down (`STEPS`) never go up again; with the saver off, the level they had reached is back.
  Bankroll has no quality setting of its own, so there is nothing to lock while it is on.
- The audio context is suspended while muted or in a hidden tab (`sfx.ts`).
- **Toki's small box** (390x291 and 320x291 on a phone): the rules at the end of `styles.css`. Check it with
  real taps (`page.touchscreen.tap` at a control's centre), English and German: title, settings, setup, a room,
  the first minutes of a game with a tip and an auction.

## Toki

Achievements and lists are in `toki.json` and `src/client/core/rewards.ts` (a test keeps them equal).
Stats moments (`tokiEvent` in `src/client/core/toki.ts`, each sent once per page load; Toki counts once per
player and day):

| Name | When |
| --- | --- |
| `game-started` | a game starts (vs computers or online) |
| `quick-started` / `custom-started` | it is a quick game / any other game |
| `board-seaside`, `board-ski`, `board-tech` | it is on that theme board |
| `first-roll` | the player rolls the dice |
| `first-buy` | the player buys a street (or wins one at auction) |
| `first-rent` | the player collects rent |
| `district-owned` | the player owns a whole district |
| `first-build` | the player builds a shop |
| `first-trade` | the player makes a trade |
| `round-6` | the game reaches round 6 (half of a quick game) |
| `game-finished` / `game-won` | the game ends / the player wins it |
| `look-unlocked` | a game unlocked a new vehicle, dice or table |
| `collection-opened` | the player opens "Pieces & looks" |
| `room-opened` / `room-joined` | the player opens an online room / joins one |

## Rules in short

Roll two dice, move, buy or auction free fields, collect rent. Complete a district to double its rent
and build up to 4 shops, then a tower (evenly). Mortgage for half the price, lift for +10 %. Doubles roll
again; the third double, the Tow-away zone or a card sends you to the Impound lot (leave by fine, pass or
doubles; after three failed tries you pay and move). Trades on your own turn (3 offers per turn).
Ends when one player is left, or after 12 / 20 / 30 rounds (net worth decides); a round cap ends every game.
A quick game always ends after 12 rounds with high start money.
Later seats start with 3 % of the start money more per seat (3+ players) to balance the turn order.

## Online rooms (`worker/`, `src/net/`)

A Cloudflare Worker `bankroll-rooms` with one SQLite-backed Durable Object per room code. The object runs
`roomStep` from `src/host/roomCore.ts` (the same reducer as the offline host), saves the room once per step
that changed it, and uses one alarm for bot moves, clocks and cleanup. Sockets use the hibernation API;
pings (`"ping"` → `"pong"`) are answered by the runtime without waking the object.

- `GET /new` → `{ code }`, `GET /room/:code` → `{ exists, phase, seats, full }`, `GET /room/:code/ws` → WebSocket.
  Only `ALLOWED_ORIGINS` may connect (plus `http://localhost:*` / `http://127.0.0.1:*` under `wrangler dev`,
  which reads `worker/.dev.vars`: `DEV=1`).
- Limits: messages ≤ 16 kB JSON, 30 messages / 10 s per socket, 12 sockets per room, 8 seats.
- Cleanup: storage is deleted 30 min after the last human left, or 15 min after game over without a rematch
  (`IDLE_TIMEOUT_S`, `GAMEOVER_TIMEOUT_S`).
- Client: `import { net } from './net'` → `net.openRoom(code)` is a `GameHost` that reconnects by itself
  (0.5 s → 8 s), joins again with the same token, and ends with `status: 'closed'` + `endReason` for
  terminal cases (see `src/net/types.ts`). The server address comes from `VITE_ROOMS_URL`.

| Command | What it does |
| --- | --- |
| `npm run rooms:dev` | Local server on http://127.0.0.1:8787 (`wrangler dev`, local storage); start the client with `VITE_ROOMS_URL=http://127.0.0.1:8787 npm run dev` |
| `npm run test:rooms` | Integration test: starts `wrangler dev --local` on a free port and plays real games over WebSockets (~3–4 min) |
| `cd worker && npx wrangler deploy` | Deploy (needs `npx wrangler login` or `CLOUDFLARE_API_TOKEN`) |
