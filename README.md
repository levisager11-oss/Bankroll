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
- `src/client/` – the 3D client (placeholder for now).

## Rules in short

Roll two dice, move, buy or auction free fields, collect rent. Complete a district to double its rent
and build up to 4 shops, then a tower (evenly). Mortgage for half the price, lift for +10 %. Doubles roll
again; the third double, the Tow-away zone or a card sends you to the Impound lot (leave by fine, pass or
doubles; after three failed tries you pay and move). Trades on your own turn (3 offers per turn).
Ends when one player is left, or after 12 / 20 / 30 rounds (net worth decides); a round cap ends every game.
Later seats start with 3 % of the start money more per seat (3+ players) to balance the turn order.
