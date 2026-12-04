var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/room.ts
import { DurableObject } from "cloudflare:workers";

// ../src/engine/boards.ts
var RENT_STEPS = [1, 5, 15, 40, 52, 65];
function round5(n) {
  return n < 20 ? Math.round(n) : Math.round(n / 5) * 5;
}
__name(round5, "round5");
function rentTable(price, scale) {
  const base = Math.max(2, Math.round(price * 0.07 * scale));
  return RENT_STEPS.map((m, i) => i === 0 ? base : round5(base * m));
}
__name(rentTable, "rentTable");
var COLOR = {
  alley: "#8d6e63",
  docks: "#4fc3f7",
  market: "#ec407a",
  arts: "#ff9800",
  campus: "#e53935",
  riverside: "#fdd835",
  tech: "#43a047",
  skyline: "#3949ab"
};
var DISTRICT_FIELDS = {
  alley: ["rust-alley", "pipe-lane"],
  docks: ["crate-row", "gull-wharf", "ferry-steps"],
  market: ["spice-market", "noodle-street", "flea-square"],
  arts: ["mural-walk", "studio-yard", "jazz-corner"],
  campus: ["library-lane", "lab-avenue", "lecture-plaza"],
  riverside: ["willow-quay", "lantern-bridge", "boathouse-row"],
  tech: ["circuit-drive", "server-hill", "robot-square"],
  skyline: ["glass-tower-way", "sky-terrace"]
};
function build(spec) {
  const districtCursor = {};
  const deckCount = {};
  const districts = spec.districts.map((d2) => ({ id: d2.id, color: d2.color, fields: [] }));
  const fields = spec.layout.map((tok, index) => {
    const [kind, a, b] = tok.split(":");
    switch (kind) {
      case "start":
      case "impound":
      case "park":
      case "towaway":
        return { index, id: kind === "start" ? "city-hall" : kind === "impound" ? "impound-lot" : kind === "park" ? "city-park" : "tow-away-zone", kind };
      case "P": {
        const d2 = spec.districts.find((x) => x.id === a);
        const i = districtCursor[a] = (districtCursor[a] ?? -1) + 1;
        const price = d2.prices[i];
        districts.find((x) => x.id === a).fields.push(index);
        return { index, id: DISTRICT_FIELDS[a][i], kind: "property", district: a, price, rent: rentTable(price, spec.rentScale), buildCost: d2.build };
      }
      case "T":
        return { index, id: a, kind: "transit", price: spec.transitPrice };
      case "U":
        return { index, id: a, kind: "utility", price: spec.utilityPrice };
      case "C": {
        const n = deckCount[a] = (deckCount[a] ?? 0) + 1;
        return { index, id: `${a}-${n}`, kind: "card", deck: a };
      }
      case "X":
        return { index, id: a, kind: "tax", tax: Number(b) };
      default:
        throw new Error(`bad layout token ${tok}`);
    }
  });
  return {
    id: spec.id,
    size: fields.length,
    fields,
    districts,
    salary: spec.salary,
    transitRent: spec.transitRent,
    utilityFactor: spec.utilityFactor,
    impoundFine: spec.impoundFine,
    startMoney: spec.startMoney,
    impoundIndex: fields.findIndex((f) => f.kind === "impound"),
    parkIndex: fields.findIndex((f) => f.kind === "park"),
    maxRounds: spec.maxRounds
  };
}
__name(build, "build");
var d = /* @__PURE__ */ __name((id, prices, buildCost) => ({ id, color: COLOR[id], prices, build: buildCost }), "d");
var COMPACT = build({
  id: "compact",
  layout: [
    "start",
    "P:alley",
    "P:alley",
    "C:news",
    "P:market",
    "P:market",
    "P:market",
    "impound",
    "P:arts",
    "U:solar-farm",
    "P:arts",
    "P:arts",
    "T:metro-line",
    "P:riverside",
    "park",
    "P:riverside",
    "C:luck",
    "P:riverside",
    "P:tech",
    "P:tech",
    "P:tech",
    "towaway",
    "T:cable-car",
    "P:skyline",
    "U:data-center",
    "C:news",
    "X:city-fee:100",
    "P:skyline"
  ],
  districts: [
    d("alley", [60, 70], 50),
    d("market", [110, 110, 130], 60),
    d("arts", [160, 160, 180], 100),
    d("riverside", [210, 220, 230], 120),
    d("tech", [260, 260, 280], 150),
    d("skyline", [330, 380], 180)
  ],
  rentScale: 1.35,
  transitPrice: 200,
  transitRent: [40, 100],
  utilityPrice: 150,
  utilityFactor: [4, 10],
  salary: 150,
  impoundFine: 50,
  startMoney: { low: 1e3, normal: 1300, high: 1700 },
  maxRounds: 80
});
var BIG = build({
  id: "big",
  layout: [
    "start",
    "P:alley",
    "P:alley",
    "C:news",
    "X:road-toll:150",
    "T:metro-line",
    "P:docks",
    "P:docks",
    "C:luck",
    "P:docks",
    "impound",
    "P:market",
    "U:solar-farm",
    "P:market",
    "P:market",
    "T:harbor-ferry",
    "P:arts",
    "C:news",
    "P:arts",
    "P:arts",
    "park",
    "P:campus",
    "C:luck",
    "P:campus",
    "P:campus",
    "T:cable-car",
    "P:riverside",
    "P:riverside",
    "U:data-center",
    "P:riverside",
    "towaway",
    "P:tech",
    "C:news",
    "P:tech",
    "P:tech",
    "T:night-bus",
    "X:city-fee:100",
    "P:skyline",
    "C:luck",
    "P:skyline"
  ],
  districts: [
    d("alley", [50, 60], 50),
    d("docks", [90, 90, 110], 50),
    d("market", [130, 140, 150], 100),
    d("arts", [170, 180, 190], 100),
    d("campus", [210, 220, 230], 150),
    d("riverside", [250, 260, 270], 150),
    d("tech", [290, 300, 320], 200),
    d("skyline", [360, 400], 200)
  ],
  rentScale: 1,
  transitPrice: 200,
  transitRent: [25, 50, 100, 200],
  utilityPrice: 150,
  utilityFactor: [4, 10],
  salary: 200,
  impoundFine: 50,
  startMoney: { low: 1100, normal: 1500, high: 2e3 },
  maxRounds: 120
});
var BOARDS = { compact: COMPACT, big: BIG };
function getBoard(id) {
  return BOARDS[id];
}
__name(getBoard, "getBoard");

// ../src/engine/rules.ts
var AUCTION_MIN_BID = 10;
var AUCTION_MIN_RAISE = 10;
var AUCTION_STEPS = [10, 50, 100];
var MAX_PROPOSALS_PER_TURN = 3;
var MAX_DOUBLES = 3;
var MAX_IMPOUND_TRIES = 3;
var TOWER = 5;
function boardOf(g) {
  return getBoard(g.config.board);
}
__name(boardOf, "boardOf");
function fieldDef(g, index) {
  return boardOf(g).fields[index];
}
__name(fieldDef, "fieldDef");
function playerById(g, id) {
  return g.players.find((p) => p.id === id);
}
__name(playerById, "playerById");
function currentPlayer(g) {
  return g.players[g.turn.current];
}
__name(currentPlayer, "currentPlayer");
function alivePlayers(g) {
  return g.players.filter((p) => !p.bankrupt);
}
__name(alivePlayers, "alivePlayers");
function isOwnable(def) {
  return def.kind === "property" || def.kind === "transit" || def.kind === "utility";
}
__name(isOwnable, "isOwnable");
function districtFields(g, district) {
  return boardOf(g).districts.find((d2) => d2.id === district)?.fields ?? [];
}
__name(districtFields, "districtFields");
function ownsDistrict(g, district, owner) {
  return districtFields(g, district).every((i) => g.fields[i].owner === owner);
}
__name(ownsDistrict, "ownsDistrict");
function ownedFields(g, owner) {
  const out = [];
  g.fields.forEach((f, i) => f.owner === owner && out.push(i));
  return out;
}
__name(ownedFields, "ownedFields");
function countKind(g, owner, kind) {
  const b = boardOf(g);
  return b.fields.filter((f) => f.kind === kind && g.fields[f.index].owner === owner).length;
}
__name(countKind, "countKind");
function rentFor(g, index, diceSum) {
  const def = fieldDef(g, index);
  const fs = g.fields[index];
  if (!fs.owner || fs.mortgaged || !isOwnable(def)) return 0;
  const b = boardOf(g);
  if (def.kind === "property") {
    if (fs.buildings > 0) return def.rent[fs.buildings];
    const base = def.rent[0];
    return ownsDistrict(g, def.district, fs.owner) ? base * 2 : base;
  }
  if (def.kind === "transit") {
    const n2 = countKind(g, fs.owner, "transit");
    return b.transitRent[Math.min(n2, b.transitRent.length) - 1];
  }
  const n = countKind(g, fs.owner, "utility");
  return diceSum * b.utilityFactor[Math.min(n, b.utilityFactor.length) - 1];
}
__name(rentFor, "rentFor");
function mortgageValue(def) {
  return Math.floor((def.price ?? 0) / 2);
}
__name(mortgageValue, "mortgageValue");
function liftCost(def) {
  return Math.ceil(mortgageValue(def) * 1.1);
}
__name(liftCost, "liftCost");
function sellRefund(def) {
  return Math.floor((def.buildCost ?? 0) / 2);
}
__name(sellRefund, "sellRefund");
function canBuildOn(g, pid, index) {
  const def = fieldDef(g, index);
  const fs = g.fields[index];
  if (def.kind !== "property" || fs.owner !== pid || fs.buildings >= TOWER) return false;
  const fields = districtFields(g, def.district);
  if (!fields.every((i) => g.fields[i].owner === pid && !g.fields[i].mortgaged)) return false;
  const min = Math.min(...fields.map((i) => g.fields[i].buildings));
  return fs.buildings === min;
}
__name(canBuildOn, "canBuildOn");
function canSellOn(g, pid, index) {
  const def = fieldDef(g, index);
  const fs = g.fields[index];
  if (def.kind !== "property" || fs.owner !== pid || fs.buildings === 0) return false;
  const max = Math.max(...districtFields(g, def.district).map((i) => g.fields[i].buildings));
  return fs.buildings === max;
}
__name(canSellOn, "canSellOn");
function districtClear(g, index) {
  const def = fieldDef(g, index);
  if (def.kind !== "property") return true;
  return districtFields(g, def.district).every((i) => g.fields[i].buildings === 0);
}
__name(districtClear, "districtClear");
function canMortgage(g, pid, index) {
  const fs = g.fields[index];
  return isOwnable(fieldDef(g, index)) && fs.owner === pid && !fs.mortgaged && districtClear(g, index);
}
__name(canMortgage, "canMortgage");
function canLift(g, pid, index) {
  const fs = g.fields[index];
  return fs.owner === pid && fs.mortgaged;
}
__name(canLift, "canLift");
function netWorth(g, pid) {
  const p = playerById(g, pid);
  if (!p || p.bankrupt) return 0;
  let total = p.cash;
  for (const i of ownedFields(g, pid)) {
    const def = fieldDef(g, i);
    const fs = g.fields[i];
    total += fs.mortgaged ? mortgageValue(def) : def.price ?? 0;
    total += fs.buildings * (def.buildCost ?? 0);
  }
  return total;
}
__name(netWorth, "netWorth");
function liquidValue(g, pid) {
  const p = playerById(g, pid);
  if (!p) return 0;
  let total = p.cash;
  for (const i of ownedFields(g, pid)) {
    const def = fieldDef(g, i);
    const fs = g.fields[i];
    total += fs.buildings * sellRefund(def);
    if (!fs.mortgaged) total += mortgageValue(def);
  }
  return total;
}
__name(liquidValue, "liquidValue");
function standings(g) {
  const seat2 = /* @__PURE__ */ __name((id) => g.players.findIndex((p) => p.id === id), "seat");
  const alive = alivePlayers(g).map((p) => ({ p, w: netWorth(g, p.id) })).sort((a, b) => b.w - a.w || b.p.cash - a.p.cash || seat2(a.p.id) - seat2(b.p.id));
  const out = g.players.filter((p) => p.bankrupt).sort((a, b) => (b.bankruptAt ?? 0) - (a.bankruptAt ?? 0) || seat2(a.id) - seat2(b.id));
  const list = alive.map((x, i) => ({ playerId: x.p.id, rank: i + 1, netWorth: x.w, bankrupt: false }));
  out.forEach((p, i) => list.push({ playerId: p.id, rank: alive.length + i + 1, netWorth: 0, bankrupt: true }));
  for (let i = 1; i < alive.length; i++) {
    if (list[i].netWorth === list[i - 1].netWorth) list[i].rank = list[i - 1].rank;
  }
  return list;
}
__name(standings, "standings");
function pendingOf(g) {
  const ph = g.phase;
  const cur = currentPlayer(g).id;
  switch (ph.kind) {
    case "gameOver":
      return [];
    case "roll":
      return [{ playerId: cur, kind: "roll" }];
    case "buy":
      return [{ playerId: cur, kind: "buy" }];
    case "endTurn":
      return [{ playerId: cur, kind: "endTurn" }];
    case "auction":
      return ph.bidders.filter((b) => b !== ph.leader).map((b) => ({ playerId: b, kind: "bid" }));
    case "debt":
      return [{ playerId: ph.debtor, kind: "debt" }];
    case "trade":
      return [{ playerId: ph.offer.to, kind: "trade" }];
  }
}
__name(pendingOf, "pendingOf");
function sideValid(g, owner, side) {
  const p = playerById(g, owner);
  if (!Number.isInteger(side.cash) || side.cash < 0) return "bad cash";
  if (side.cash > p.cash) return "not enough cash";
  if (!Number.isInteger(side.passes) || side.passes < 0 || side.passes > p.passes.length) return "not enough passes";
  if (new Set(side.fields).size !== side.fields.length) return "duplicate field";
  for (const i of side.fields) {
    if (!Number.isInteger(i) || i < 0 || i >= g.fields.length) return "bad field";
    if (g.fields[i].owner !== owner) return "field not owned";
    if (!districtClear(g, i)) return "district has buildings";
  }
  return null;
}
__name(sideValid, "sideValid");
function validateTrade(g, offer) {
  if (!offer || !offer.give || !offer.take) return "bad offer";
  const from = playerById(g, offer.from);
  const to = playerById(g, offer.to);
  if (!from || !to || from.bankrupt || to.bankrupt || from.id === to.id) return "bad players";
  const empty = /* @__PURE__ */ __name((s) => s.fields.length === 0 && s.cash === 0 && s.passes === 0, "empty");
  if (empty(offer.give) && empty(offer.take)) return "empty offer";
  return sideValid(g, from.id, offer.give) ?? sideValid(g, to.id, offer.take);
}
__name(validateTrade, "validateTrade");

// ../src/engine/legal.ts
function manageRight(g, pid) {
  const ph = g.phase;
  const cur = currentPlayer(g).id;
  if ((ph.kind === "roll" || ph.kind === "endTurn") && pid === cur) return "full";
  if (ph.kind === "buy" && pid === cur) return "raise";
  if (ph.kind === "debt" && pid === ph.debtor) return "raise";
  return null;
}
__name(manageRight, "manageRight");
function canProposeNow(g, pid) {
  const ph = g.phase;
  const p = playerById(g, pid);
  if (!p || p.bankrupt) return false;
  if ((g.turn.proposals[pid] ?? 0) >= MAX_PROPOSALS_PER_TURN) return false;
  if ((ph.kind === "roll" || ph.kind === "endTurn") && pid === currentPlayer(g).id) return true;
  return ph.kind === "debt" && ph.debtor === pid;
}
__name(canProposeNow, "canProposeNow");
function emptyLegal() {
  return {
    roll: false,
    payFine: null,
    usePass: false,
    buy: null,
    decline: false,
    bid: null,
    passAuction: false,
    build: [],
    sell: [],
    mortgage: [],
    lift: [],
    trade: null,
    answerTrade: false,
    payDebt: null,
    bankrupt: false,
    endTurn: false
  };
}
__name(emptyLegal, "emptyLegal");
function legalActions(g, pid) {
  const L = emptyLegal();
  const p = playerById(g, pid);
  if (!p || p.bankrupt || g.phase.kind === "gameOver") return L;
  const ph = g.phase;
  const isCur = currentPlayer(g).id === pid;
  const b = boardOf(g);
  if (ph.kind === "roll" && isCur) {
    L.roll = true;
    if (p.impounded) {
      L.payFine = p.cash >= b.impoundFine ? b.impoundFine : null;
      L.usePass = p.passes.length > 0;
    }
  }
  if (ph.kind === "buy" && isCur) {
    const price = fieldDef(g, ph.field).price;
    L.buy = { field: ph.field, price, affordable: p.cash >= price };
    L.decline = true;
  }
  if (ph.kind === "auction" && ph.bidders.includes(pid) && ph.leader !== pid) {
    const min = ph.leader ? ph.high + AUCTION_MIN_RAISE : AUCTION_MIN_BID;
    if (p.cash >= min) L.bid = { field: ph.field, min, max: p.cash, steps: AUCTION_STEPS };
    L.passAuction = true;
  }
  if (ph.kind === "endTurn" && isCur) L.endTurn = true;
  if (ph.kind === "debt" && ph.debtor === pid) {
    L.payDebt = { amount: ph.amount, canPay: p.cash >= ph.amount };
    L.bankrupt = true;
  }
  if (ph.kind === "trade" && ph.offer.to === pid) L.answerTrade = true;
  const right = manageRight(g, pid);
  if (right) {
    for (const i of ownedFields(g, pid)) {
      const def = fieldDef(g, i);
      if (canSellOn(g, pid, i)) L.sell.push({ field: i, refund: sellRefund(def) });
      if (canMortgage(g, pid, i)) L.mortgage.push({ field: i, amount: mortgageValue(def) });
      if (right === "full") {
        if (canBuildOn(g, pid, i) && p.cash >= def.buildCost) L.build.push({ field: i, cost: def.buildCost });
        if (canLift(g, pid, i) && p.cash >= liftCost(def)) L.lift.push({ field: i, cost: liftCost(def) });
      }
    }
  }
  if (canProposeNow(g, pid)) {
    const targets = alivePlayers(g).filter((x) => x.id !== pid).map((x) => x.id);
    if (targets.length) L.trade = { targets, left: MAX_PROPOSALS_PER_TURN - (g.turn.proposals[pid] ?? 0) };
  }
  return L;
}
__name(legalActions, "legalActions");

// ../src/engine/auto.ts
function raiseCashStep(g, pid) {
  const L = legalActions(g, pid);
  if (L.mortgage.length) {
    const score = /* @__PURE__ */ __name((i) => {
      const def = fieldDef(g, i);
      const full = def.district && ownsDistrict(g, def.district, pid) ? 1e4 : 0;
      return full + (def.price ?? 0);
    }, "score");
    const best = [...L.mortgage].sort((a, b) => score(a.field) - score(b.field))[0];
    return { type: "mortgage", playerId: pid, field: best.field };
  }
  if (L.sell.length) {
    const best = [...L.sell].sort((a, b) => a.refund - b.refund || a.field - b.field)[0];
    return { type: "sell", playerId: pid, field: best.field };
  }
  return null;
}
__name(raiseCashStep, "raiseCashStep");
function autoAction(g, pid) {
  if (!pendingOf(g).some((p) => p.playerId === pid)) return null;
  const ph = g.phase;
  const L = legalActions(g, pid);
  switch (ph.kind) {
    case "roll":
      return { type: "roll", playerId: pid };
    case "buy":
      return L.buy?.affordable ? { type: "buy", playerId: pid } : { type: "decline", playerId: pid };
    case "auction":
      return { type: "passAuction", playerId: pid };
    case "trade":
      return { type: "declineTrade", playerId: pid };
    case "endTurn":
      return { type: "endTurn", playerId: pid };
    case "debt": {
      if (L.payDebt?.canPay) return { type: "payDebt", playerId: pid };
      if (liquidValue(g, pid) < ph.amount) return { type: "bankrupt", playerId: pid };
      return raiseCashStep(g, pid) ?? { type: "bankrupt", playerId: pid };
    }
    default:
      return null;
  }
}
__name(autoAction, "autoAction");

// ../src/bots/value.ts
var PROFILES = {
  easy: { monoBonus: 0.5, envy: 0.15, margin: -40, buildCap: 2, bidFactor: 0.85, proposeChance: 0 },
  normal: { monoBonus: 1.1, envy: 0.7, margin: 15, buildCap: 5, bidFactor: 0.95, proposeChance: 0.5 },
  hard: { monoBonus: 1.6, envy: 0.8, margin: 20, buildCap: 5, bidFactor: 1.05, proposeChance: 0.9 }
};
function levelOf(g, pid) {
  return playerById(g, pid)?.bot ?? "normal";
}
__name(levelOf, "levelOf");
function positionScore(g, pid, prof) {
  const b = boardOf(g);
  const p = playerById(g, pid);
  if (!p) return 0;
  let s = p.cash + p.passes.length * 30;
  for (const d2 of b.districts) {
    const mine = d2.fields.filter((i) => g.fields[i].owner === pid);
    if (!mine.length) continue;
    let base = 0;
    let prices = 0;
    for (const i of mine) {
      const def = b.fields[i];
      const fs = g.fields[i];
      base += (fs.mortgaged ? mortgageValue(def) : def.price) + fs.buildings * def.buildCost;
      prices += def.price;
    }
    if (mine.length === d2.fields.length) s += base + prof.monoBonus * prices;
    else {
      const rest = d2.fields.filter((i) => g.fields[i].owner !== pid);
      const open = rest.every((i) => !g.fields[i].owner);
      s += base * (1 + (open ? 0.25 : 0.1) * (mine.length / d2.fields.length));
    }
  }
  for (const kind of ["transit", "utility"]) {
    const mine = b.fields.filter((f) => f.kind === kind && g.fields[f.index].owner === pid);
    const bonus = kind === "transit" ? 0.25 * (mine.length - 1) : mine.length > 1 ? 0.2 : 0;
    for (const f of mine) s += (g.fields[f.index].mortgaged ? mortgageValue(f) : f.price) * (1 + bonus);
  }
  return s;
}
__name(positionScore, "positionScore");
function afterTrade(g, o) {
  const fields = g.fields.map((f) => ({ ...f }));
  for (const i of o.give.fields) fields[i].owner = o.to;
  for (const i of o.take.fields) fields[i].owner = o.from;
  const players = g.players.map((p) => {
    if (p.id === o.from) return { ...p, cash: p.cash - o.give.cash + o.take.cash, passes: p.passes.slice(0, p.passes.length - o.give.passes).concat(Array(o.take.passes).fill("news")) };
    if (p.id === o.to) return { ...p, cash: p.cash + o.give.cash - o.take.cash, passes: p.passes.slice(0, p.passes.length - o.take.passes).concat(Array(o.give.passes).fill("news")) };
    return p;
  });
  return { ...g, fields, players };
}
__name(afterTrade, "afterTrade");
function withOwner(g, i, pid) {
  const fields = g.fields.map((f, k) => k === i ? { ...f, owner: pid } : f);
  return { ...g, fields };
}
__name(withOwner, "withOwner");
function fieldWorth(g, pid, i, prof) {
  return positionScore(withOwner(g, i, pid), pid, prof) - positionScore(g, pid, prof);
}
__name(fieldWorth, "fieldWorth");
function envyWeight(g, prof) {
  const opponents = Math.max(1, g.players.filter((p) => !p.bankrupt).length - 1);
  return prof.envy * 2 / (opponents + 1);
}
__name(envyWeight, "envyWeight");
function tradeValue(g, o, me, prof) {
  const other = me === o.from ? o.to : o.from;
  const h = afterTrade(g, o);
  const mine = positionScore(h, me, prof) - positionScore(g, me, prof);
  const theirs = positionScore(h, other, prof) - positionScore(g, other, prof);
  return mine - envyWeight(g, prof) * theirs;
}
__name(tradeValue, "tradeValue");
function threat(g, pid) {
  let max = 0;
  g.fields.forEach((f, i) => {
    if (f.owner && f.owner !== pid) max = Math.max(max, rentFor(g, i, 7));
  });
  return max;
}
__name(threat, "threat");
function reserveFor(g, pid, level) {
  const t = threat(g, pid);
  if (level === "easy") return 0;
  if (level === "normal") return Math.min(350, 80 + 0.35 * t);
  return Math.min(450, 50 + 0.45 * t);
}
__name(reserveFor, "reserveFor");
function freeShare(g) {
  const b = boardOf(g);
  const own = b.fields.filter((f) => f.price);
  return own.filter((f) => !g.fields[f.index].owner).length / own.length;
}
__name(freeShare, "freeShare");
function priceOf(g, i) {
  return fieldDef(g, i).price ?? 0;
}
__name(priceOf, "priceOf");

// ../src/bots/bot.ts
function chooseBotAction(g, pid, level, rng) {
  if (!pendingOf(g).some((p) => p.playerId === pid)) return null;
  try {
    const a = decide(g, pid, level, rng);
    if (a && isPlausible(g, pid, a)) return a;
  } catch {
  }
  return autoAction(g, pid);
}
__name(chooseBotAction, "chooseBotAction");
function isPlausible(g, pid, a) {
  const L = legalActions(g, pid);
  switch (a.type) {
    case "roll":
      return L.roll;
    case "payFine":
      return L.payFine !== null;
    case "usePass":
      return L.usePass;
    case "buy":
      return !!L.buy?.affordable;
    case "decline":
      return L.decline;
    case "bid":
      return !!L.bid && a.amount >= L.bid.min && a.amount <= L.bid.max;
    case "passAuction":
      return L.passAuction;
    case "build":
      return L.build.some((x) => x.field === a.field);
    case "sell":
      return L.sell.some((x) => x.field === a.field);
    case "mortgage":
      return L.mortgage.some((x) => x.field === a.field);
    case "lift":
      return L.lift.some((x) => x.field === a.field);
    case "proposeTrade":
      return !!L.trade && L.trade.left > 0 && validateTrade(g, a.offer) === null;
    case "acceptTrade":
    case "declineTrade":
      return L.answerTrade;
    case "payDebt":
      return !!L.payDebt?.canPay;
    case "bankrupt":
      return L.bankrupt;
    case "endTurn":
      return L.endTurn;
    default:
      return false;
  }
}
__name(isPlausible, "isPlausible");
function decide(g, pid, level, rng) {
  const prof = PROFILES[level];
  const L = legalActions(g, pid);
  const p = playerById(g, pid);
  const ph = g.phase;
  const reserve = reserveFor(g, pid, level);
  switch (ph.kind) {
    case "buy": {
      const price = priceOf(g, ph.field);
      if (!L.buy?.affordable) return raiseForBuy(g, pid, level, ph.field) ?? { type: "decline", playerId: pid };
      const worth = fieldWorth(g, pid, ph.field, prof);
      const left = p.cash - price;
      if (level === "easy") return rng() < 0.7 ? { type: "buy", playerId: pid } : { type: "decline", playerId: pid };
      const key = worth > price * 1.6 || blocks(g, pid, ph.field);
      if (left >= reserve || key && left >= 0) return { type: "buy", playerId: pid };
      return { type: "decline", playerId: pid };
    }
    case "auction": {
      if (!L.bid) return { type: "passAuction", playerId: pid };
      const max = maxBid(g, pid, level, ph.field, rng);
      if (L.bid.min > max) return { type: "passAuction", playerId: pid };
      const headroom = max - L.bid.min;
      const amount = L.bid.min + (headroom > 150 ? 40 : 0);
      return { type: "bid", playerId: pid, amount: Math.min(amount, L.bid.max) };
    }
    case "trade": {
      const v = tradeValue(g, ph.offer, pid, prof);
      const noise = level === "easy" ? (rng() - 0.5) * 80 : 0;
      return v + noise > prof.margin ? { type: "acceptTrade", playerId: pid } : { type: "declineTrade", playerId: pid };
    }
    case "debt": {
      if (L.payDebt?.canPay) return { type: "payDebt", playerId: pid };
      if (liquidValue(g, pid) < ph.amount) return { type: "bankrupt", playerId: pid };
      return raiseCashStep(g, pid) ?? { type: "bankrupt", playerId: pid };
    }
    case "roll": {
      if (p.impounded) {
        const out = leaveImpound(g, pid, level, L, rng);
        if (out) return out;
      }
      return manage(g, pid, level, prof, L, rng) ?? { type: "roll", playerId: pid };
    }
    case "endTurn":
      return manage(g, pid, level, prof, L, rng) ?? { type: "endTurn", playerId: pid };
    default:
      return null;
  }
}
__name(decide, "decide");
function blocks(g, pid, i) {
  const def = fieldDef(g, i);
  if (def.kind !== "property") return false;
  const others = districtFields(g, def.district).filter((k) => k !== i);
  const owners = new Set(others.map((k) => g.fields[k].owner));
  return owners.size === 1 && !owners.has(null) && !owners.has(pid);
}
__name(blocks, "blocks");
function maxBid(g, pid, level, field, rng) {
  const prof = PROFILES[level];
  const p = playerById(g, pid);
  const price = priceOf(g, field);
  let worth = fieldWorth(g, pid, field, prof);
  if (level === "easy") worth = price * (0.5 + rng() * 0.9);
  if (level === "hard") {
    for (const o of g.players) {
      if (o.id === pid || o.bankrupt) continue;
      worth = Math.max(worth, 0.75 * fieldWorth(g, o.id, field, prof));
    }
  }
  const keep = level === "easy" ? 0 : reserveFor(g, pid, level) * 0.6;
  return Math.min(worth * prof.bidFactor, p.cash - keep);
}
__name(maxBid, "maxBid");
function leaveImpound(g, pid, level, L, rng) {
  const p = playerById(g, pid);
  const early = freeShare(g) > 0.3;
  if (level === "easy") {
    if (L.usePass) return { type: "usePass", playerId: pid };
    return L.payFine !== null && rng() < 0.5 ? { type: "payFine", playerId: pid } : null;
  }
  const wantOut = level === "hard" ? early : early || p.cash > 600;
  if (!wantOut) return null;
  if (L.usePass) return { type: "usePass", playerId: pid };
  if (L.payFine !== null && p.cash - L.payFine >= reserveFor(g, pid, level)) return { type: "payFine", playerId: pid };
  return null;
}
__name(leaveImpound, "leaveImpound");
function raiseForBuy(g, pid, level, field) {
  if (level !== "hard") return null;
  const prof = PROFILES[level];
  const worth = fieldWorth(g, pid, field, prof);
  const price = priceOf(g, field);
  if (worth < price * 1.6) return null;
  if (liquidValue(g, pid) < price + 50) return null;
  const L = legalActions(g, pid);
  const loose = L.mortgage.filter((m) => !inOwnDistrict(g, pid, m.field)).sort((a, b) => a.amount - b.amount);
  return loose[0] ? { type: "mortgage", playerId: pid, field: loose[0].field } : null;
}
__name(raiseForBuy, "raiseForBuy");
function inOwnDistrict(g, pid, i) {
  const def = fieldDef(g, i);
  return !!def.district && ownsDistrict(g, def.district, pid);
}
__name(inOwnDistrict, "inOwnDistrict");
function manage(g, pid, level, prof, L, rng) {
  const p = playerById(g, pid);
  const reserve = reserveFor(g, pid, level);
  const keyLift = L.lift.filter((x) => inOwnDistrict(g, pid, x.field)).sort((a, b) => a.cost - b.cost)[0];
  if (keyLift && p.cash - keyLift.cost >= reserve) return { type: "lift", playerId: pid, field: keyLift.field };
  const build2 = chooseBuild(g, pid, level, prof, L, reserve, rng);
  if (build2) return build2;
  if (level === "hard") {
    const fund = fundBuilding(g, pid, L);
    if (fund) return fund;
  }
  if (L.trade && L.trade.left > 0 && prof.proposeChance > 0 && (g.turn.proposals[pid] ?? 0) < 1) {
    const offer = findTrade(g, pid, level);
    if (offer && rng() < (playerById(g, offer.to).bot ? prof.proposeChance : prof.proposeChance * 0.5)) {
      return { type: "proposeTrade", playerId: pid, offer };
    }
  }
  const lift = [...L.lift].sort((a, b) => a.cost - b.cost)[0];
  if (lift && p.cash - lift.cost >= reserve * 2 + 100) return { type: "lift", playerId: pid, field: lift.field };
  return null;
}
__name(manage, "manage");
function buildReserve(g, level, field, reserve) {
  const early = g.fields[field].buildings < 3;
  if (level === "hard" && early) return Math.min(reserve, 80);
  if (level === "normal" && early) return Math.min(reserve, 150);
  if (level === "easy") return 200;
  return reserve;
}
__name(buildReserve, "buildReserve");
function chooseBuild(g, pid, level, prof, L, reserve, rng) {
  const p = playerById(g, pid);
  let options = L.build.filter((x) => g.fields[x.field].buildings < prof.buildCap && p.cash - x.cost >= buildReserve(g, level, x.field, reserve));
  if (level === "easy" && rng() < 0.6) return null;
  if (!options.length) return null;
  const gain = /* @__PURE__ */ __name((i) => {
    const def = fieldDef(g, i);
    const n = g.fields[i].buildings;
    return (def.rent[n + 1] - (n === 0 ? def.rent[0] * 2 : def.rent[n])) / def.buildCost;
  }, "gain");
  options = options.sort((a, b) => gain(b.field) - gain(a.field) || a.field - b.field);
  return { type: "build", playerId: pid, field: options[0].field };
}
__name(chooseBuild, "chooseBuild");
function fundBuilding(g, pid, L) {
  const p = playerById(g, pid);
  const b = boardOf(g);
  const target = b.districts.find(
    (d2) => ownsDistrict(g, d2.id, pid) && d2.fields.every((i) => !g.fields[i].mortgaged) && d2.fields.some((i) => g.fields[i].buildings < 3)
  );
  if (!target) return null;
  const cost = b.fields[target.fields[0]].buildCost;
  if (p.cash >= cost + 80) return null;
  const loose = L.mortgage.filter((m) => {
    const def = fieldDef(g, m.field);
    return !(def.district && ownsDistrict(g, def.district, pid));
  }).sort((a, b2) => a.amount - b2.amount);
  if (!loose.length) return null;
  const total = loose.reduce((s, m) => s + m.amount, 0);
  if (p.cash + total < cost + 80) return null;
  return { type: "mortgage", playerId: pid, field: loose[0].field };
}
__name(fundBuilding, "fundBuilding");
function findTrade(g, pid, level) {
  const prof = PROFILES[level];
  const me = playerById(g, pid);
  const b = boardOf(g);
  const reserve = reserveFor(g, pid, level);
  let best = null;
  for (const d2 of b.districts) {
    const mine = d2.fields.filter((i) => g.fields[i].owner === pid);
    if (!mine.length || mine.length === d2.fields.length) continue;
    const missing = d2.fields.filter((i) => g.fields[i].owner !== pid);
    const owners = new Set(missing.map((i) => g.fields[i].owner));
    if (owners.size !== 1 || owners.has(null)) continue;
    const other = [...owners][0];
    const them = playerById(g, other);
    if (them.bankrupt) continue;
    const themProf = PROFILES[levelOf(g, other)];
    const ours = g.fields.map((f, i) => i).filter((i) => g.fields[i].owner === pid && !d2.fields.includes(i));
    const candidates = [[]];
    for (const i of ours) {
      const def = fieldDef(g, i);
      if (def.kind === "property" && def.district) {
        const rest = districtFields(g, def.district).filter((k) => k !== i);
        if (rest.every((k) => g.fields[k].owner === other)) candidates.push([i]);
        else if (!rest.some((k) => g.fields[k].owner === pid)) candidates.push([i]);
      } else candidates.push([i]);
    }
    const missingPrice = missing.reduce((s, i) => s + priceOf(g, i), 0);
    const cashSteps = [0, 0.5, 1, 1.5, 2, 2.5, 3].map((m) => Math.round(missingPrice * m / 10) * 10);
    for (const give of candidates.slice(0, 8)) {
      for (const cash of cashSteps) {
        if (cash > Math.max(0, me.cash - reserve * 0.5)) break;
        const offer = { from: pid, to: other, give: { fields: give, cash, passes: 0 }, take: { fields: missing, cash: 0, passes: 0 } };
        if (validateTrade(g, offer)) break;
        const theirV = tradeValue(g, offer, other, themProf);
        if (theirV <= themProf.margin + 10) continue;
        const myV = tradeValue(g, offer, pid, prof);
        if (myV > prof.margin && (!best || myV > best.v)) best = { offer, v: myV };
        break;
      }
    }
  }
  return best?.offer ?? null;
}
__name(findTrade, "findTrade");

// ../src/engine/cards.ts
var CARDS = [
  // City News
  { id: "news-grant", deck: "news", effect: { k: "gain", amount: 150 } },
  { id: "news-refund", deck: "news", effect: { k: "gain", amount: 50 } },
  { id: "news-award", deck: "news", effect: { k: "gain", amount: 100 } },
  { id: "news-coupon", deck: "news", effect: { k: "gain", amount: 25 } },
  { id: "news-pothole", deck: "news", effect: { k: "pay", amount: 50 } },
  { id: "news-insurance", deck: "news", effect: { k: "pay", amount: 100 } },
  { id: "news-roadworks", deck: "news", effect: { k: "back", steps: 3 } },
  { id: "news-inspection", deck: "news", effect: { k: "repairs", perShop: 25, perTower: 100 } },
  { id: "news-parade", deck: "news", effect: { k: "collectEach", amount: 20 } },
  { id: "news-blockparty", deck: "news", effect: { k: "payEach", amount: 25 } },
  { id: "news-amnesty", deck: "news", effect: { k: "pass" } },
  { id: "news-towed", deck: "news", effect: { k: "impound" } },
  { id: "news-ceremony", deck: "news", effect: { k: "moveTo", target: "start" } },
  { id: "news-commute", deck: "news", effect: { k: "moveTo", target: "nearestTransit" } },
  { id: "news-fleamarket", deck: "news", effect: { k: "moveTo", target: "cheapest" } },
  { id: "news-detour", deck: "news", effect: { k: "forward", steps: 2 } },
  // Lucky Break
  { id: "luck-lottery", deck: "luck", effect: { k: "gain", amount: 200 } },
  { id: "luck-tip", deck: "luck", effect: { k: "gain", amount: 50 } },
  { id: "luck-heirloom", deck: "luck", effect: { k: "gain", amount: 100 } },
  { id: "luck-birthday", deck: "luck", effect: { k: "collectEach", amount: 25 } },
  { id: "luck-speedcam", deck: "luck", effect: { k: "pay", amount: 75 } },
  { id: "luck-dinner", deck: "luck", effect: { k: "payEach", amount: 20 } },
  { id: "luck-renovation", deck: "luck", effect: { k: "repairs", perShop: 40, perTower: 115 } },
  { id: "luck-rooftop", deck: "luck", effect: { k: "moveTo", target: "priciest" } },
  { id: "luck-picnic", deck: "luck", effect: { k: "moveTo", target: "park" } },
  { id: "luck-powercut", deck: "luck", effect: { k: "moveTo", target: "nearestUtility" } },
  { id: "luck-express", deck: "luck", effect: { k: "moveTo", target: "nearestTransit" } },
  { id: "luck-shortcut", deck: "luck", effect: { k: "forward", steps: 3 } },
  { id: "luck-wrongturn", deck: "luck", effect: { k: "back", steps: 2 } },
  { id: "luck-goodlawyer", deck: "luck", effect: { k: "pass" } },
  { id: "luck-towed", deck: "luck", effect: { k: "impound" } },
  { id: "luck-homecoming", deck: "luck", effect: { k: "moveTo", target: "start" } }
];
var BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c]));
function getCard(id) {
  return BY_ID[id];
}
__name(getCard, "getCard");
function deckCards(deck) {
  return CARDS.filter((c) => c.deck === deck).map((c) => c.id);
}
__name(deckCards, "deckCards");
function passCardOf(deck) {
  return CARDS.find((c) => c.deck === deck && c.effect.k === "pass").id;
}
__name(passCardOf, "passCardOf");

// ../src/engine/rng.ts
function rngStep(s) {
  const next = s + 1831565813 >>> 0;
  let t = next;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return [next, ((t ^ t >>> 14) >>> 0) / 4294967296];
}
__name(rngStep, "rngStep");
function mixSeed(...parts) {
  let h = 2166136261;
  for (const p of parts) {
    h ^= p >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 1540483477) >>> 0;
  }
  return h >>> 0;
}
__name(mixSeed, "mixSeed");
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    const [n, f] = rngStep(s);
    s = n;
    return f;
  };
}
__name(makeRng, "makeRng");

// ../src/engine/types.ts
var PIECES = ["taxi", "foodtruck", "scooter", "tram", "crane", "helicopter", "bus", "van"];
var COLORS = ["red", "blue", "green", "yellow", "purple", "orange", "teal", "pink"];

// ../src/engine/game.ts
var DEFAULT_CONFIG = {
  board: "big",
  endMode: "lastStanding",
  rounds: 20,
  startMoney: "normal",
  auctions: true,
  jackpot: false,
  turnTimer: 0,
  speed: "normal"
};
function normalizeConfig(c = {}) {
  const x = { ...DEFAULT_CONFIG, ...c };
  return {
    board: x.board === "compact" ? "compact" : "big",
    endMode: x.endMode === "rounds" ? "rounds" : "lastStanding",
    rounds: Math.max(1, Math.min(200, Math.floor(Number(x.rounds) || 20))),
    startMoney: x.startMoney === "low" || x.startMoney === "high" ? x.startMoney : "normal",
    auctions: !!x.auctions,
    jackpot: !!x.jackpot,
    turnTimer: Math.max(0, Math.min(600, Math.floor(Number(x.turnTimer) || 0))),
    speed: x.speed === "slow" || x.speed === "fast" ? x.speed : "normal"
  };
}
__name(normalizeConfig, "normalizeConfig");
function emptyStats() {
  return {
    rentCollected: 0,
    rentPaid: 0,
    biggestRent: 0,
    fieldsBought: 0,
    auctionsWon: 0,
    tradesMade: 0,
    buildingsBuilt: 0,
    timesImpounded: 0,
    doublesRolled: 0,
    jackpotsWon: 0,
    jackpotTotal: 0,
    laps: 0,
    salaryCollected: 0,
    cardsDrawn: 0,
    taxesPaid: 0
  };
}
__name(emptyStats, "emptyStats");
function rand(g) {
  const [s, f] = rngStep(g.rng);
  g.rng = s;
  return f;
}
__name(rand, "rand");
function shuffle(g, list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(g) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
__name(shuffle, "shuffle");
function seatBonus(startMoney, players, seat2) {
  if (players < 3) return 0;
  return seat2 * Math.round(startMoney * 0.03 / 10) * 10;
}
__name(seatBonus, "seatBonus");
function createGame(config, players, seed) {
  const cfg = normalizeConfig(config);
  if (players.length < 2 || players.length > 8) throw new Error("2 to 8 players");
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error("duplicate player id");
  const board = getBoard(cfg.board);
  const money = board.startMoney[cfg.startMoney];
  const g = {
    v: 1,
    config: cfg,
    players: players.map((s, i) => ({
      id: s.id,
      name: s.name,
      piece: PIECES.includes(s.piece) ? s.piece : PIECES[i % PIECES.length],
      color: COLORS.includes(s.color) ? s.color : COLORS[i % COLORS.length],
      bot: s.bot,
      cash: money + seatBonus(money, players.length, i),
      position: 0,
      impounded: false,
      impoundTries: 0,
      passes: [],
      bankrupt: false,
      bankruptAt: null,
      stats: emptyStats()
    })),
    fields: board.fields.map(() => ({ owner: null, buildings: 0, mortgaged: false })),
    phase: { kind: "roll" },
    queue: [],
    turn: { current: 0, doubles: 0, again: false, dice: null, proposals: {} },
    round: 1,
    turns: 1,
    seq: 0,
    jackpot: 0,
    bank: { paid: 0, received: 0 },
    winner: null,
    endReason: null,
    decks: { news: [], luck: [] },
    rng: seed >>> 0
  };
  g.decks.news = shuffle(g, deckCards("news"));
  g.decks.luck = shuffle(g, deckCards("luck"));
  return g;
}
__name(createGame, "createGame");
function openingEvents(g) {
  return [
    { t: "gameStarted", players: g.players.map((p) => p.id), board: g.config.board },
    { t: "roundStarted", round: g.round },
    { t: "turnStarted", playerId: currentPlayer(g).id, round: g.round }
  ];
}
__name(openingEvents, "openingEvents");
function bankPay(g, p, amount) {
  p.cash += amount;
  g.bank.paid += amount;
}
__name(bankPay, "bankPay");
function bankTake(g, p, amount, toPot) {
  p.cash -= amount;
  if (toPot) g.jackpot += amount;
  else g.bank.received += amount;
}
__name(bankTake, "bankTake");
function pay(g, ev, from, to, amount, reason, toPot, field) {
  const target = to ? playerById(g, to) : void 0;
  if (target && !target.bankrupt) {
    from.cash -= amount;
    target.cash += amount;
    if (reason === "rent" && field !== void 0) {
      from.stats.rentPaid += amount;
      target.stats.rentCollected += amount;
      target.stats.biggestRent = Math.max(target.stats.biggestRent, amount);
      ev.push({ t: "rentPaid", from: from.id, to: target.id, field, amount });
    } else {
      ev.push({ t: "paidPlayer", from: from.id, to: target.id, amount, reason });
    }
  } else {
    bankTake(g, from, amount, toPot);
    if (reason === "tax") from.stats.taxesPaid += amount;
    ev.push({ t: "feePaid", playerId: from.id, amount, toPot, reason, ...field !== void 0 ? { field } : {} });
  }
}
__name(pay, "pay");
function running(g) {
  g.phase = { kind: "endTurn" };
}
__name(running, "running");
function run(g, ev) {
  while (g.queue.length) {
    if (g.phase.kind === "gameOver") break;
    const step = g.queue.shift();
    if (execStep(g, step, ev)) return;
  }
  if (g.phase.kind === "gameOver") {
    g.queue = [];
    return;
  }
  const cur = currentPlayer(g);
  if (cur.bankrupt) nextTurn(g, ev);
  else g.phase = g.turn.again && !cur.impounded ? { kind: "roll" } : { kind: "endTurn" };
}
__name(run, "run");
function execStep(g, s, ev) {
  const b = boardOf(g);
  const cur = currentPlayer(g);
  switch (s.t) {
    case "move": {
      if (cur.bankrupt) return false;
      const from = cur.position;
      const path = [];
      let i = from;
      while (i !== s.to) {
        i = s.back ? (i - 1 + b.size) % b.size : (i + 1) % b.size;
        path.push(i);
      }
      const passedStart = !s.back && path.includes(0);
      cur.position = s.to;
      ev.push({ t: "moved", playerId: cur.id, from, to: s.to, path, passedStart, backwards: !!s.back });
      if (passedStart) {
        cur.stats.laps++;
        if (s.salary) {
          bankPay(g, cur, b.salary);
          cur.stats.salaryCollected += b.salary;
          ev.push({ t: "salary", playerId: cur.id, amount: b.salary });
        }
      }
      g.queue.unshift({ t: "land" });
      return false;
    }
    case "land":
      return cur.bankrupt ? false : land(g, cur, ev);
    case "charge": {
      const from = playerById(g, s.from);
      if (!from || from.bankrupt || s.amount <= 0) return false;
      let to = s.to;
      if (to && playerById(g, to)?.bankrupt) to = null;
      const toPot = s.toPot && !to;
      if (from.cash >= s.amount) {
        pay(g, ev, from, to, s.amount, s.reason, toPot, s.field);
        return false;
      }
      g.phase = { kind: "debt", debtor: from.id, creditor: to, amount: s.amount, reason: s.reason, toPot, field: s.field ?? null };
      ev.push({ t: "debt", playerId: from.id, creditor: to, amount: s.amount });
      return true;
    }
    case "auction": {
      if (g.fields[s.field].owner) return false;
      const bidders = alivePlayers(g).map((p) => p.id);
      if (bidders.length < 2) return false;
      g.phase = { kind: "auction", field: s.field, high: 0, leader: null, bidders };
      ev.push({ t: "auctionStarted", field: s.field, bidders });
      return true;
    }
  }
}
__name(execStep, "execStep");
function charge(from, to, amount, reason, toPot, field) {
  const s = { t: "charge", from, to, amount, reason, toPot };
  if (field !== void 0) s.field = field;
  return s;
}
__name(charge, "charge");
function land(g, p, ev) {
  const i = p.position;
  const def = fieldDef(g, i);
  const potRule = g.config.jackpot;
  ev.push({ t: "landed", playerId: p.id, field: i });
  if (isOwnable(def)) {
    const fs = g.fields[i];
    if (!fs.owner) {
      g.phase = { kind: "buy", field: i };
      return true;
    }
    if (fs.owner !== p.id) {
      const dice = g.turn.dice ? g.turn.dice[0] + g.turn.dice[1] : 7;
      const rent = rentFor(g, i, dice);
      if (rent > 0) g.queue.unshift(charge(p.id, fs.owner, rent, "rent", false, i));
    }
    return false;
  }
  switch (def.kind) {
    case "card":
      drawCard(g, p, def.deck, ev);
      return false;
    case "tax":
      g.queue.unshift(charge(p.id, null, def.tax, "tax", potRule, i));
      return false;
    case "towaway":
      impound(g, p, "towaway", ev);
      return false;
    case "park":
      if (potRule && g.jackpot > 0) {
        const amount = g.jackpot;
        p.cash += amount;
        g.jackpot = 0;
        p.stats.jackpotsWon++;
        p.stats.jackpotTotal += amount;
        ev.push({ t: "jackpotWon", playerId: p.id, amount });
      }
      return false;
    default:
      return false;
  }
}
__name(land, "land");
function impound(g, p, reason, ev) {
  p.position = boardOf(g).impoundIndex;
  p.impounded = true;
  p.impoundTries = 0;
  p.stats.timesImpounded++;
  g.turn.again = false;
  g.queue = g.queue.filter((s) => s.t !== "move" && s.t !== "land");
  ev.push({ t: "impounded", playerId: p.id, reason });
}
__name(impound, "impound");
function cardTarget(g, from, target) {
  const b = boardOf(g);
  const props = b.fields.filter((f) => f.kind === "property");
  const nextOf = /* @__PURE__ */ __name((kind) => {
    for (let k = 1; k <= b.size; k++) {
      const i = (from + k) % b.size;
      if (b.fields[i].kind === kind) return i;
    }
    return from;
  }, "nextOf");
  switch (target) {
    case "start":
      return 0;
    case "park":
      return b.parkIndex;
    case "priciest":
      return props.reduce((a, f) => f.price >= a.price ? f : a).index;
    case "cheapest":
      return props.reduce((a, f) => f.price < a.price ? f : a).index;
    case "nearestTransit":
      return nextOf("transit");
    case "nearestUtility":
      return nextOf("utility");
  }
}
__name(cardTarget, "cardTarget");
function drawCard(g, p, deck, ev) {
  const id = g.decks[deck].shift();
  if (!id) return;
  const card = getCard(id);
  if (card.effect.k !== "pass") g.decks[deck].push(id);
  p.stats.cardsDrawn++;
  ev.push({ t: "cardDrawn", playerId: p.id, deck, card: id });
  const e = card.effect;
  const b = boardOf(g);
  const pot = g.config.jackpot;
  const others = alivePlayers(g).filter((x) => x.id !== p.id);
  switch (e.k) {
    case "gain":
      bankPay(g, p, e.amount);
      ev.push({ t: "cardCash", playerId: p.id, amount: e.amount });
      break;
    case "pay":
      g.queue.unshift(charge(p.id, null, e.amount, "card", pot));
      break;
    case "moveTo":
      g.queue.unshift({ t: "move", to: cardTarget(g, p.position, e.target), salary: true });
      break;
    case "forward":
      g.queue.unshift({ t: "move", to: (p.position + e.steps) % b.size, salary: true });
      break;
    case "back":
      g.queue.unshift({ t: "move", to: (p.position - e.steps + b.size) % b.size, salary: false, back: true });
      break;
    case "repairs": {
      let amount = 0;
      for (const i of ownedFields(g, p.id)) {
        const n = g.fields[i].buildings;
        amount += n === 5 ? e.perTower : n * e.perShop;
      }
      if (amount > 0) g.queue.unshift(charge(p.id, null, amount, "repairs", pot));
      break;
    }
    case "collectEach":
      g.queue.unshift(...others.map((o) => charge(o.id, p.id, e.amount, "card", false)));
      break;
    case "payEach":
      g.queue.unshift(...others.map((o) => charge(p.id, o.id, e.amount, "card", false)));
      break;
    case "pass":
      p.passes.push(deck);
      ev.push({ t: "passGained", playerId: p.id, deck });
      break;
    case "impound":
      impound(g, p, "card", ev);
      break;
  }
}
__name(drawCard, "drawCard");
function endGame(g, reason, ev) {
  const st = standings(g);
  g.phase = { kind: "gameOver" };
  g.queue = [];
  g.endReason = reason;
  g.winner = st[0]?.playerId ?? null;
  ev.push({ t: "gameOver", reason, winner: g.winner, standings: st });
}
__name(endGame, "endGame");
function nextTurn(g, ev) {
  const n = g.players.length;
  const prev = g.turn.current;
  ev.push({ t: "turnEnded", playerId: g.players[prev].id });
  let next = prev;
  let wrapped = false;
  for (let k = 0; k < n; k++) {
    next = (next + 1) % n;
    if (next <= prev) wrapped = true;
    if (!g.players[next].bankrupt) break;
  }
  if (wrapped) {
    g.round++;
    const cap = g.config.endMode === "rounds" ? g.config.rounds : boardOf(g).maxRounds;
    if (g.round > cap) {
      g.round = cap;
      endGame(g, g.config.endMode === "rounds" ? "rounds" : "cap", ev);
      return;
    }
    ev.push({ t: "roundStarted", round: g.round });
  }
  g.turn = { current: next, doubles: 0, again: false, dice: null, proposals: {} };
  g.turns++;
  g.phase = { kind: "roll" };
  ev.push({ t: "turnStarted", playerId: g.players[next].id, round: g.round });
}
__name(nextTurn, "nextTurn");
function goBankrupt(g, p, creditorId, ev) {
  const creditor = creditorId ? playerById(g, creditorId) : void 0;
  const toPlayer = creditor && !creditor.bankrupt ? creditor : void 0;
  const fields = ownedFields(g, p.id);
  for (const i of fields) {
    const fs = g.fields[i];
    if (fs.buildings > 0) {
      bankPay(g, p, fs.buildings * sellRefund(fieldDef(g, i)));
      fs.buildings = 0;
    }
  }
  if (toPlayer) {
    toPlayer.cash += p.cash;
    for (const i of fields) g.fields[i].owner = toPlayer.id;
    toPlayer.passes.push(...p.passes);
  } else {
    g.bank.received += p.cash;
    for (const i of fields) {
      g.fields[i] = { owner: null, buildings: 0, mortgaged: false };
      ev.push({ t: "fieldFreed", field: i });
    }
    for (const d2 of p.passes) g.decks[d2].push(passCardOf(d2));
  }
  p.cash = 0;
  p.passes = [];
  p.bankrupt = true;
  p.bankruptAt = g.turns;
  p.impounded = false;
  ev.push({ t: "bankrupt", playerId: p.id, creditor: toPlayer ? toPlayer.id : null });
  if (alivePlayers(g).length <= 1) {
    endGame(g, "lastStanding", ev);
    return;
  }
  if (!toPlayer && g.config.auctions) {
    g.queue.unshift(...fields.map((field) => ({ t: "auction", field })));
  }
}
__name(goBankrupt, "goBankrupt");
function finishAuction(g, ev) {
  const ph = g.phase;
  if (ph.kind !== "auction") return;
  const winner = ph.leader ? playerById(g, ph.leader) : void 0;
  if (winner && winner.cash >= ph.high) {
    bankTake(g, winner, ph.high, false);
    g.fields[ph.field].owner = winner.id;
    winner.stats.auctionsWon++;
    winner.stats.fieldsBought++;
    ev.push({ t: "auctionWon", playerId: winner.id, field: ph.field, amount: ph.high });
  } else {
    ev.push({ t: "auctionUnsold", field: ph.field });
  }
  running(g);
  run(g, ev);
}
__name(finishAuction, "finishAuction");
function moveBy(g, p, steps) {
  g.queue.push({ t: "move", to: (p.position + steps) % boardOf(g).size, salary: true });
}
__name(moveBy, "moveBy");
function doRoll(g, p, ev) {
  const d1 = 1 + Math.floor(rand(g) * 6);
  const d2 = 1 + Math.floor(rand(g) * 6);
  const doubles = d1 === d2;
  g.turn.dice = [d1, d2];
  ev.push({ t: "diceRolled", playerId: p.id, dice: [d1, d2], doubles });
  if (doubles) p.stats.doublesRolled++;
  running(g);
  if (p.impounded) {
    g.turn.again = false;
    if (doubles) {
      p.impounded = false;
      p.impoundTries = 0;
      ev.push({ t: "released", playerId: p.id, how: "doubles" });
      moveBy(g, p, d1 + d2);
    } else {
      p.impoundTries++;
      if (p.impoundTries >= MAX_IMPOUND_TRIES) {
        p.impounded = false;
        p.impoundTries = 0;
        ev.push({ t: "released", playerId: p.id, how: "forced" });
        g.queue.push(charge(p.id, null, boardOf(g).impoundFine, "fine", g.config.jackpot));
        moveBy(g, p, d1 + d2);
      } else {
        ev.push({ t: "stayImpounded", playerId: p.id, tries: p.impoundTries });
      }
    }
  } else if (doubles && g.turn.doubles + 1 >= MAX_DOUBLES) {
    g.turn.doubles++;
    impound(g, p, "doubles", ev);
  } else {
    if (doubles) g.turn.doubles++;
    g.turn.again = doubles;
    moveBy(g, p, d1 + d2);
  }
  run(g, ev);
}
__name(doRoll, "doRoll");
function transferTrade(g, o) {
  const from = playerById(g, o.from);
  const to = playerById(g, o.to);
  from.cash += o.take.cash - o.give.cash;
  to.cash += o.give.cash - o.take.cash;
  for (const i of o.give.fields) g.fields[i].owner = to.id;
  for (const i of o.take.fields) g.fields[i].owner = from.id;
  to.passes.push(...from.passes.splice(from.passes.length - o.give.passes, o.give.passes));
  from.passes.push(...to.passes.splice(to.passes.length - o.take.passes, o.take.passes));
  from.stats.tradesMade++;
  to.stats.tradesMade++;
}
__name(transferTrade, "transferTrade");
function cleanSide(s) {
  const x = s ?? {};
  return {
    fields: Array.isArray(x.fields) ? x.fields.map(Number) : [],
    cash: Number(x.cash ?? 0),
    passes: Number(x.passes ?? 0)
  };
}
__name(cleanSide, "cleanSide");
function applyAction(state, action) {
  if (state.phase.kind === "gameOver") return { error: "game over" };
  if (!action || typeof action !== "object") return { error: "bad action" };
  const g = structuredClone(state);
  const ev = [];
  let err;
  try {
    err = dispatch(g, action, ev);
  } catch (e) {
    err = `rejected: ${e instanceof Error ? e.message : String(e)}`;
  }
  if (err) return { error: err };
  g.seq++;
  return { state: g, events: ev };
}
__name(applyAction, "applyAction");
function dispatch(g, a, ev) {
  const ph = g.phase;
  const b = boardOf(g);
  const cur = currentPlayer(g);
  if (a.type === "timeout") {
    if (ph.kind === "auction" && (a.kind === "auction" || a.kind === "turn")) {
      finishAuction(g, ev);
      return null;
    }
    if (ph.kind === "trade" && (a.kind === "trade" || a.kind === "turn")) {
      g.phase = ph.resume;
      ev.push({ t: "tradeDeclined", offer: ph.offer, timeout: true });
      return null;
    }
    if (a.kind === "turn") return autoPlay(g, ev);
    return "nothing to time out";
  }
  const p = playerById(g, a.playerId);
  if (!p || p.bankrupt) return "unknown player";
  const isCur = p.id === cur.id;
  if ("field" in a && !(Number.isInteger(a.field) && a.field >= 0 && a.field < b.size)) return "bad field";
  switch (a.type) {
    case "roll":
      if (ph.kind !== "roll" || !isCur) return "not your roll";
      doRoll(g, p, ev);
      return null;
    case "payFine":
      if (ph.kind !== "roll" || !isCur || !p.impounded) return "not impounded";
      if (p.cash < b.impoundFine) return "not enough cash";
      pay(g, ev, p, null, b.impoundFine, "fine", g.config.jackpot);
      p.impounded = false;
      p.impoundTries = 0;
      ev.push({ t: "released", playerId: p.id, how: "fine" });
      return null;
    case "usePass": {
      if (ph.kind !== "roll" || !isCur || !p.impounded || !p.passes.length) return "no pass";
      const deck = p.passes.pop();
      g.decks[deck].push(passCardOf(deck));
      p.impounded = false;
      p.impoundTries = 0;
      ev.push({ t: "released", playerId: p.id, how: "pass" });
      return null;
    }
    case "buy": {
      if (ph.kind !== "buy" || !isCur) return "nothing to buy";
      const price = fieldDef(g, ph.field).price;
      if (p.cash < price) return "not enough cash";
      bankTake(g, p, price, false);
      g.fields[ph.field].owner = p.id;
      p.stats.fieldsBought++;
      ev.push({ t: "bought", playerId: p.id, field: ph.field, price });
      running(g);
      run(g, ev);
      return null;
    }
    case "decline":
      if (ph.kind !== "buy" || !isCur) return "nothing to decline";
      ev.push({ t: "declined", playerId: p.id, field: ph.field });
      running(g);
      if (g.config.auctions) g.queue.unshift({ t: "auction", field: ph.field });
      run(g, ev);
      return null;
    case "bid": {
      if (ph.kind !== "auction" || !ph.bidders.includes(p.id) || ph.leader === p.id) return "cannot bid";
      const min = ph.leader ? ph.high + AUCTION_MIN_RAISE : AUCTION_MIN_BID;
      const amount = Number(a.amount);
      if (!Number.isInteger(amount) || amount < min) return "bid too low";
      if (amount > p.cash) return "not enough cash";
      ph.high = amount;
      ph.leader = p.id;
      ev.push({ t: "bid", playerId: p.id, field: ph.field, amount });
      if (ph.bidders.every((x) => x === p.id)) finishAuction(g, ev);
      return null;
    }
    case "passAuction":
      if (ph.kind !== "auction" || !ph.bidders.includes(p.id) || ph.leader === p.id) return "cannot pass";
      ph.bidders = ph.bidders.filter((x) => x !== p.id);
      ev.push({ t: "auctionPassed", playerId: p.id, field: ph.field });
      if (ph.bidders.every((x) => x === ph.leader)) finishAuction(g, ev);
      return null;
    case "build": {
      if (manageRight(g, p.id) !== "full") return "cannot build now";
      if (!canBuildOn(g, p.id, a.field)) return "cannot build here";
      const def = fieldDef(g, a.field);
      if (p.cash < def.buildCost) return "not enough cash";
      bankTake(g, p, def.buildCost, false);
      const fs = g.fields[a.field];
      fs.buildings++;
      p.stats.buildingsBuilt++;
      ev.push({ t: "built", playerId: p.id, field: a.field, buildings: fs.buildings, cost: def.buildCost });
      return null;
    }
    case "sell": {
      if (!manageRight(g, p.id)) return "cannot sell now";
      if (!canSellOn(g, p.id, a.field)) return "cannot sell here";
      const refund = sellRefund(fieldDef(g, a.field));
      bankPay(g, p, refund);
      const fs = g.fields[a.field];
      fs.buildings--;
      ev.push({ t: "sold", playerId: p.id, field: a.field, buildings: fs.buildings, refund });
      return null;
    }
    case "mortgage": {
      if (!manageRight(g, p.id)) return "cannot mortgage now";
      if (!canMortgage(g, p.id, a.field)) return "cannot mortgage";
      const amount = mortgageValue(fieldDef(g, a.field));
      bankPay(g, p, amount);
      g.fields[a.field].mortgaged = true;
      ev.push({ t: "mortgaged", playerId: p.id, field: a.field, amount });
      return null;
    }
    case "lift": {
      if (manageRight(g, p.id) !== "full") return "cannot lift now";
      if (!canLift(g, p.id, a.field)) return "not mortgaged";
      const cost = liftCost(fieldDef(g, a.field));
      if (p.cash < cost) return "not enough cash";
      bankTake(g, p, cost, false);
      g.fields[a.field].mortgaged = false;
      ev.push({ t: "lifted", playerId: p.id, field: a.field, cost });
      return null;
    }
    case "proposeTrade": {
      if (!canProposeNow(g, p.id)) return "cannot trade now";
      const raw = a.offer;
      if (!raw) return "bad offer";
      const offer = { from: p.id, to: String(raw.to), give: cleanSide(raw.give), take: cleanSide(raw.take) };
      const bad = validateTrade(g, offer);
      if (bad) return bad;
      g.turn.proposals[p.id] = (g.turn.proposals[p.id] ?? 0) + 1;
      g.phase = { kind: "trade", offer, resume: ph };
      ev.push({ t: "tradeProposed", offer });
      return null;
    }
    case "acceptTrade": {
      if (ph.kind !== "trade" || ph.offer.to !== p.id) return "no trade to answer";
      g.phase = ph.resume;
      if (validateTrade(g, ph.offer)) {
        ev.push({ t: "tradeDeclined", offer: ph.offer, timeout: false });
        return null;
      }
      transferTrade(g, ph.offer);
      ev.push({ t: "tradeAccepted", offer: ph.offer });
      return null;
    }
    case "declineTrade":
      if (ph.kind !== "trade" || ph.offer.to !== p.id) return "no trade to answer";
      g.phase = ph.resume;
      ev.push({ t: "tradeDeclined", offer: ph.offer, timeout: false });
      return null;
    case "payDebt": {
      if (ph.kind !== "debt" || ph.debtor !== p.id) return "no debt";
      if (p.cash < ph.amount) return "not enough cash";
      pay(g, ev, p, ph.creditor, ph.amount, ph.reason, ph.toPot, ph.field ?? void 0);
      ev.push({ t: "debtPaid", playerId: p.id, creditor: ph.creditor, amount: ph.amount });
      running(g);
      run(g, ev);
      return null;
    }
    case "bankrupt":
      if (ph.kind !== "debt" || ph.debtor !== p.id) return "no debt";
      running(g);
      goBankrupt(g, p, ph.creditor, ev);
      run(g, ev);
      return null;
    case "endTurn":
      if (ph.kind !== "endTurn" || !isCur) return "cannot end turn now";
      nextTurn(g, ev);
      return null;
    default:
      return "unknown action";
  }
}
__name(dispatch, "dispatch");
function autoPlay(g, ev) {
  const first = pendingOf(g)[0];
  if (!first) return "nobody to play for";
  ev.push({ t: "autoPlayed", playerId: first.playerId });
  for (let k = 0; k < 100; k++) {
    if (g.phase.kind === "gameOver") break;
    const a = autoAction(g, first.playerId);
    if (!a) break;
    const err = dispatch(g, a, ev);
    if (err) return err;
    if (!["sell", "mortgage"].includes(a.type)) break;
  }
  return null;
}
__name(autoPlay, "autoPlay");

// ../src/bots/autoplay.ts
var TURN_ACTION_GUARD = 150;

// ../src/engine/view.ts
function viewFor(state, playerId) {
  const { decks, rng: _rng, ...pub } = state;
  const copy = structuredClone(pub);
  return {
    ...copy,
    you: playerId,
    pending: pendingOf(state),
    deckSizes: { news: decks.news.length, luck: decks.luck.length }
  };
}
__name(viewFor, "viewFor");

// ../src/host/protocol.ts
var TIMINGS = {
  /** Bot thinking delay per action, by game speed. */
  bot: { slow: 1500, normal: 900, fast: 400 },
  /** An auction ends this long after the last bid. */
  auction: 8e3,
  /** Time to answer a trade offer. */
  trade: 3e4,
  /** Delay before the host plays for an away human. */
  away: 1500,
  /** Consecutive turn timeouts after which a human counts as away. */
  missedTurnsAway: 3
};

// ../src/host/roomCore.ts
var MAX_SEATS = 8;
function createRoom(seed, config = {}) {
  return {
    v: 1,
    seed: seed >>> 0,
    games: 0,
    phase: "lobby",
    config: normalizeConfig(config),
    seats: [],
    hostSeat: null,
    nextSeat: 1,
    game: null,
    clock: null,
    act: null,
    guard: { turn: -1, count: 0 },
    missed: {}
  };
}
__name(createRoom, "createRoom");
function roomStep(room, input, now) {
  const r = structuredClone(room);
  const out = [];
  const ctx = { r, out, now };
  let seatId;
  switch (input.type) {
    case "join":
      seatId = join(ctx, input);
      break;
    case "message":
      onMessage(ctx, input.seatId, input.msg);
      break;
    case "disconnect": {
      const s = seat(r, input.seatId);
      if (s && s.connected) {
        s.connected = false;
        if (r.phase === "game") s.away = true;
        fixHost(r);
        lobby(ctx);
      }
      break;
    }
    case "tick":
      tick(ctx);
      break;
  }
  schedule(ctx);
  return { room: r, out, wakeAt: roomWakeAt(r), ...seatId ? { seatId } : {} };
}
__name(roomStep, "roomStep");
function publicSeats(r) {
  return r.seats.map(({ token: _t, ...s }) => s);
}
__name(publicSeats, "publicSeats");
var seat = /* @__PURE__ */ __name((r, id) => r.seats.find((s) => s.id === id), "seat");
function send(ctx, to, msg) {
  ctx.out.push({ to, msg });
}
__name(send, "send");
function error(ctx, to, code, message = code) {
  send(ctx, to, { type: "error", code, message });
}
__name(error, "error");
function lobby(ctx) {
  const r = ctx.r;
  send(ctx, "*", { type: "lobby", phase: r.phase, seats: publicSeats(r), hostSeat: r.hostSeat, config: r.config });
}
__name(lobby, "lobby");
function update(ctx, events, to = "*") {
  const g = ctx.r.game;
  if (g) send(ctx, to, { type: "update", seq: g.seq, view: viewFor(g, null), events });
}
__name(update, "update");
function timerMsg(r, now) {
  const c = r.clock;
  return { type: "timer", kind: c?.kind ?? null, playerId: c?.playerId ?? null, endsAt: c?.at ?? null, now };
}
__name(timerMsg, "timerMsg");
function fixHost(r) {
  const cur = r.hostSeat ? seat(r, r.hostSeat) : void 0;
  if (cur && !cur.bot && cur.connected) return;
  const next = r.seats.find((s) => !s.bot && s.connected) ?? r.seats.find((s) => !s.bot);
  r.hostSeat = next ? next.id : null;
}
__name(fixHost, "fixHost");
function freePiece(r, want) {
  const used = new Set(r.seats.map((s) => s.piece));
  if (want && PIECES.includes(want) && !used.has(want)) return want;
  return PIECES.find((p) => !used.has(p)) ?? PIECES[0];
}
__name(freePiece, "freePiece");
function freeColor(r, want) {
  const used = new Set(r.seats.map((s) => s.color));
  if (want && COLORS.includes(want) && !used.has(want)) return want;
  return COLORS.find((c) => !used.has(c)) ?? COLORS[0];
}
__name(freeColor, "freeColor");
var MAX_TOKEN = 64;
var MAX_NAME = 20;
function cleanName(name, fallback) {
  const s = String(name ?? "").slice(0, 200).replace(/\s+/g, " ").replace(/[\p{Cc}\u200B-\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/gu, "").trim();
  return Array.from(s).slice(0, MAX_NAME).join("").trim() || fallback;
}
__name(cleanName, "cleanName");
function botName(r) {
  const used = new Set(r.seats.map((s) => s.name));
  for (let i = 1; ; i++) if (!used.has(`Computer ${i}`)) return `Computer ${i}`;
}
__name(botName, "botName");
function join(ctx, input) {
  const r = ctx.r;
  const token = typeof input.token === "string" ? input.token : "";
  const to = `token:${token}`;
  if (!token || token.length > MAX_TOKEN) {
    error(ctx, to, "bad-token");
    return void 0;
  }
  let s = r.seats.find((x) => x.token === token);
  if (!s) {
    if (r.banned?.includes(token)) {
      error(ctx, to, "kicked", "You were removed from this room.");
      return void 0;
    }
    if (r.phase === "game") {
      error(ctx, to, "game-running", "This game has already started.");
      return void 0;
    }
    if (r.seats.length >= MAX_SEATS) {
      error(ctx, to, "room-full", "All seats are taken.");
      return void 0;
    }
    s = {
      id: `s${r.nextSeat++}`,
      name: cleanName(input.name, "Player"),
      piece: freePiece(r, input.piece),
      color: freeColor(r, input.color),
      bot: null,
      connected: true,
      away: false,
      token
    };
    r.seats.push(s);
  } else {
    s.connected = true;
    s.away = false;
    r.missed[s.id] = 0;
  }
  fixHost(r);
  send(ctx, s.id, { type: "welcome", seatId: s.id });
  lobby(ctx);
  if (r.game) {
    update(ctx, [], s.id);
    send(ctx, s.id, timerMsg(r, ctx.now));
  }
  return s.id;
}
__name(join, "join");
function onMessage(ctx, seatId, msg) {
  const r = ctx.r;
  const s = seat(r, seatId);
  if (!s || !msg || typeof msg !== "object") return;
  const isHost = r.hostSeat === seatId;
  const inLobby = r.phase === "lobby";
  const deny = /* @__PURE__ */ __name((code) => error(ctx, seatId, code), "deny");
  switch (msg.type) {
    case "action": {
      if (!r.game || r.phase !== "game") return deny("no-game");
      const a = msg.action;
      if (!a || typeof a !== "object" || a.type === "timeout") return deny("bad-action");
      s.away = false;
      r.missed[seatId] = 0;
      play(ctx, { ...a, playerId: seatId }, seatId);
      return;
    }
    case "setConfig":
      if (!isHost || !inLobby) return deny("not-allowed");
      r.config = normalizeConfig({ ...r.config, ...msg.config });
      return lobby(ctx);
    case "setSeat":
      if (!inLobby) return deny("not-allowed");
      if (msg.name !== void 0) s.name = cleanName(msg.name, s.name);
      if (msg.piece && msg.piece !== s.piece) {
        if (r.seats.some((x) => x.piece === msg.piece) || !PIECES.includes(msg.piece)) return deny("piece-taken");
        s.piece = msg.piece;
      }
      if (msg.color && msg.color !== s.color) {
        if (r.seats.some((x) => x.color === msg.color) || !COLORS.includes(msg.color)) return deny("color-taken");
        s.color = msg.color;
      }
      return lobby(ctx);
    case "addBot": {
      if (!isHost || !inLobby) return deny("not-allowed");
      if (r.seats.length >= MAX_SEATS) return deny("no-free-seat");
      const level = msg.level === "easy" || msg.level === "hard" ? msg.level : "normal";
      r.seats.push({ id: `s${r.nextSeat++}`, name: botName(r), piece: freePiece(r), color: freeColor(r), bot: level, connected: true, away: false, token: null });
      return lobby(ctx);
    }
    case "removeBot": {
      if (!isHost || !inLobby) return deny("not-allowed");
      const t = seat(r, msg.seatId);
      if (!t?.bot) return deny("not-a-bot");
      r.seats = r.seats.filter((x) => x.id !== t.id);
      return lobby(ctx);
    }
    case "setBotLevel": {
      if (!isHost || !inLobby) return deny("not-allowed");
      const t = seat(r, msg.seatId);
      if (!t?.bot) return deny("not-a-bot");
      t.bot = msg.level === "easy" || msg.level === "hard" ? msg.level : "normal";
      return lobby(ctx);
    }
    case "kick": {
      if (!isHost || msg.seatId === seatId) return deny("not-allowed");
      const t = seat(r, msg.seatId);
      if (!t) return deny("no-seat");
      send(ctx, t.id, { type: "kicked" });
      if (t.token) r.banned = [...r.banned ?? [], t.token].slice(-32);
      if (inLobby) r.seats = r.seats.filter((x) => x.id !== t.id);
      else takeOver(r, t);
      return lobby(ctx);
    }
    case "leave":
      if (inLobby) {
        r.seats = r.seats.filter((x) => x.id !== seatId);
      } else {
        s.connected = false;
        s.away = true;
      }
      fixHost(r);
      return lobby(ctx);
    case "start":
      if (!isHost || !inLobby) return deny("not-allowed");
      if (r.seats.length < 2) return deny("need-two-players");
      return startGame(ctx);
    case "rematch":
      if (!isHost || r.game?.phase.kind !== "gameOver") return deny("not-allowed");
      return startGame(ctx);
    default:
      return deny("unknown-message");
  }
}
__name(onMessage, "onMessage");
function takeOver(r, s) {
  s.bot = "normal";
  s.token = null;
  s.away = false;
  s.connected = true;
  if (r.game) {
    const p = r.game.players.find((x) => x.id === s.id);
    if (p) p.bot = "normal";
  }
  fixHost(r);
}
__name(takeOver, "takeOver");
function startGame(ctx) {
  const r = ctx.r;
  const setups = r.seats.map((s) => ({ id: s.id, name: s.name, piece: s.piece, color: s.color, bot: s.bot }));
  r.games++;
  r.game = createGame(r.config, setups, mixSeed(r.seed, r.games));
  r.phase = "game";
  r.clock = null;
  r.act = null;
  r.missed = {};
  r.guard = { turn: -1, count: 0 };
  lobby(ctx);
  update(ctx, openingEvents(r.game));
}
__name(startGame, "startGame");
function play(ctx, a, errTo) {
  const r = ctx.r;
  if (!r.game) return false;
  const res = applyAction(r.game, a);
  if ("error" in res) {
    if (errTo) error(ctx, errTo, "illegal", res.error);
    return false;
  }
  r.game = res.state;
  if (r.guard.turn !== r.game.turns) r.guard = { turn: r.game.turns, count: 0 };
  r.guard.count++;
  update(ctx, res.events);
  return true;
}
__name(play, "play");
function tick(ctx) {
  const r = ctx.r;
  for (let k = 0; k < 20 && r.game && r.game.phase.kind !== "gameOver"; k++) {
    if (r.act && ctx.now >= r.act.at) {
      const pid = r.act.playerId;
      r.act = null;
      computerMove(ctx, pid);
    } else if (r.clock && ctx.now >= r.clock.at) {
      const c = r.clock;
      r.clock = null;
      if (c.kind === "turn" && c.playerId) {
        r.missed[c.playerId] = (r.missed[c.playerId] ?? 0) + 1;
        const s = seat(r, c.playerId);
        if (s && r.missed[c.playerId] >= TIMINGS.missedTurnsAway) s.away = true;
      }
      play(ctx, { type: "timeout", kind: c.kind }, null);
      if (c.kind === "turn") lobby(ctx);
    } else break;
    schedule(ctx);
  }
}
__name(tick, "tick");
function computerMove(ctx, pid) {
  const r = ctx.r;
  const g = r.game;
  const s = seat(r, pid);
  if (!s) return;
  let a;
  const runaway = r.guard.turn === g.turns && r.guard.count > TURN_ACTION_GUARD;
  if (s.bot && !runaway) {
    const idx = r.seats.indexOf(s);
    a = chooseBotAction(g, pid, s.bot, makeRng(mixSeed(r.seed, r.games, g.seq, idx)));
  } else {
    a = autoAction(g, pid);
  }
  if (a && !play(ctx, a, null)) {
    const fallback = autoAction(g, pid);
    if (fallback) play(ctx, fallback, null);
  }
}
__name(computerMove, "computerMove");
function schedule(ctx) {
  const r = ctx.r;
  const g = r.game;
  const before = JSON.stringify(r.clock);
  if (r.phase !== "game" || !g || g.phase.kind === "gameOver") {
    r.act = null;
    r.clock = null;
  } else {
    const pending = pendingOf(g);
    const computer = pending.filter((p) => {
      const s = seat(r, p.playerId);
      return s && (s.bot || s.away);
    });
    if (computer.length) {
      const pick = computer[g.seq % computer.length];
      const key = `${g.seq}:${pick.playerId}`;
      if (r.act?.key !== key) {
        const s = seat(r, pick.playerId);
        let delay = s.bot ? TIMINGS.bot[r.config.speed] : TIMINGS.away;
        if (g.phase.kind === "auction") delay = Math.round(delay * 0.6);
        r.act = { key, playerId: pick.playerId, at: ctx.now + delay };
      }
    } else r.act = null;
    const ph = g.phase;
    const humanPending = pending.filter((p) => {
      const s = seat(r, p.playerId);
      return s && !s.bot && !s.away;
    });
    if (ph.kind === "auction") {
      const key = `a:${g.turns}:${ph.field}:${ph.high}:${ph.leader}`;
      if (r.clock?.key !== key) r.clock = { key, kind: "auction", playerId: null, at: ctx.now + TIMINGS.auction };
    } else if (ph.kind === "trade" && humanPending.length) {
      const key = `t:${g.turns}:${JSON.stringify(ph.offer)}`;
      if (r.clock?.key !== key) r.clock = { key, kind: "trade", playerId: ph.offer.to, at: ctx.now + TIMINGS.trade };
    } else if (r.config.turnTimer > 0 && humanPending.length && ph.kind !== "trade") {
      const p = humanPending[0];
      const key = `u:${g.turns}:${g.turn.doubles}:${g.turn.dice?.join("") ?? ""}:${p.playerId}:${p.kind}`;
      if (r.clock?.key !== key) r.clock = { key, kind: "turn", playerId: p.playerId, at: ctx.now + r.config.turnTimer * 1e3 };
    } else r.clock = null;
  }
  if (JSON.stringify(r.clock) !== before) send(ctx, "*", timerMsg(r, ctx.now));
}
__name(schedule, "schedule");
function roomWakeAt(r) {
  if (!r.seats.some((s) => !s.bot && s.connected)) return null;
  const times = [r.act?.at, r.clock?.at].filter((x) => typeof x === "number");
  return times.length ? Math.min(...times) : null;
}
__name(roomWakeAt, "roomWakeAt");

// src/http.ts
var CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
var CODE_LENGTH = 5;
var CODE_RE = /^[A-Z0-9]{4,8}$/;
function normalizeCode(raw) {
  const c = decodeURIComponentSafe(raw).trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}
__name(normalizeCode, "normalizeCode");
function decodeURIComponentSafe(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
__name(decodeURIComponentSafe, "decodeURIComponentSafe");
function randomCode(random = cryptoBytes, length = CODE_LENGTH) {
  const n = CODE_ALPHABET.length;
  const limit = 256 - 256 % n;
  let out = "";
  while (out.length < length) {
    for (const b of random(length * 2)) {
      if (b < limit && out.length < length) out += CODE_ALPHABET[b % n];
    }
  }
  return out;
}
__name(randomCode, "randomCode");
function cryptoBytes(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}
__name(cryptoBytes, "cryptoBytes");
function route(pathname) {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "new") return { kind: "new" };
  if (parts[0] !== "room" || parts.length < 2 || parts.length > 3) return { kind: "notFound" };
  const code = normalizeCode(parts[1]);
  const tail = parts[2];
  if (tail !== void 0 && tail !== "ws" && tail !== "debug") return { kind: "notFound" };
  if (!code) return { kind: "badCode" };
  if (tail === "ws") return { kind: "ws", code };
  if (tail === "debug") return { kind: "debug", code };
  return { kind: "info", code };
}
__name(route, "route");
var DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
function originAllowed(origin, env) {
  if (!origin) return false;
  const list = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (list.includes(origin)) return true;
  return env.DEV === "1" && DEV_ORIGIN.test(origin);
}
__name(originAllowed, "originAllowed");
function corsHeaders(origin, env) {
  if (!origin || !originAllowed(origin, env)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}
__name(corsHeaders, "corsHeaders");
function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers }
  });
}
__name(json, "json");
var LIMITS = {
  /** Largest accepted message in bytes (UTF-16 length is checked first, then UTF-8 bytes). */
  maxMessage: 16 * 1024,
  /** Messages per socket per window before it is closed. */
  rateCount: 30,
  rateWindowMs: 1e4,
  /** Open sockets per room. */
  maxSockets: 12,
  /** At the idle sweep, sockets that sent nothing (not even a ping) for this long are closed. */
  deadSocketMs: 5 * 6e4
};
var CLOSE = {
  /** Another connection with the same token took the seat. Terminal. */
  replaced: 4e3,
  /** Removed by the host. Terminal. */
  kicked: 4001,
  /** Join refused (reason = error code: room-full, game-running, bad-token, kicked). Terminal. */
  refused: 4003,
  /** Too many messages. The client may reconnect after a pause. */
  rateLimit: 4008,
  /** The room was cleaned up (idle, or long after game over). Terminal. */
  roomClosed: 4010,
  /** Message too big. */
  tooBig: 1009,
  /** Connection looked dead at the sweep. */
  idle: 4011
};
var MESSAGE_TYPES = /* @__PURE__ */ new Set([
  "join",
  "action",
  "setConfig",
  "setSeat",
  "addBot",
  "removeBot",
  "setBotLevel",
  "kick",
  "start",
  "rematch",
  "leave"
]);
function parseMessage(data) {
  if (typeof data !== "string") return { ok: false, reason: "bad-json" };
  if (data.length > LIMITS.maxMessage || new TextEncoder().encode(data).length > LIMITS.maxMessage) return { ok: false, reason: "too-big" };
  let v;
  try {
    v = JSON.parse(data);
  } catch {
    return { ok: false, reason: "bad-json" };
  }
  if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, reason: "bad-json" };
  const type = v.type;
  if (typeof type !== "string" || !MESSAGE_TYPES.has(type)) return { ok: false, reason: "ignored" };
  return { ok: true, msg: v };
}
__name(parseMessage, "parseMessage");
var RateLimiter = class {
  constructor(max = LIMITS.rateCount, windowMs = LIMITS.rateWindowMs) {
    this.max = max;
    this.windowMs = windowMs;
  }
  max;
  windowMs;
  static {
    __name(this, "RateLimiter");
  }
  start = 0;
  count = 0;
  hit(now) {
    if (now - this.start >= this.windowMs) {
      this.start = now;
      this.count = 0;
    }
    this.count++;
    return this.count <= this.max;
  }
};
function msVar(v, fallbackSeconds) {
  const n = Number(v);
  return Math.round((Number.isFinite(n) && n > 0 ? n : fallbackSeconds) * 1e3);
}
__name(msVar, "msVar");

// src/room.ts
var KEY = "room";
var Room = class extends DurableObject {
  static {
    __name(this, "Room");
  }
  rec = null;
  /** JSON of what is in storage (without stats), to skip writes for no-op steps. */
  savedKey = "";
  /** Alarm time as stored (undefined = unknown). */
  alarmAt = void 0;
  reconciled = false;
  limiters = /* @__PURE__ */ new WeakMap();
  idleMs;
  overMs;
  constructor(ctx, env) {
    super(ctx, env);
    this.idleMs = msVar(env.IDLE_TIMEOUT_S, 1800);
    this.overMs = msVar(env.GAMEOVER_TIMEOUT_S, 900);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    const raw = ctx.storage.kv.get(KEY);
    if (typeof raw === "string") {
      try {
        this.rec = JSON.parse(raw);
        this.savedKey = keyOf(this.rec);
      } catch (e) {
        console.error("room: bad stored state, starting fresh", e);
      }
    }
    if (env.DEV === "1") console.log(`room ${this.rec?.code ?? "(new)"}: object started, ${ctx.getWebSockets().length} sockets`);
    void ctx.blockConcurrencyWhile(async () => {
      this.alarmAt = await ctx.storage.getAlarm();
    });
  }
  // ---------- HTTP (from the Worker) ----------
  async fetch(request) {
    const url = new URL(request.url);
    const code = request.headers.get("X-Room-Code") ?? "";
    if (url.pathname === "/info") {
      const r = this.rec?.room;
      const seats = r?.seats.length ?? 0;
      return json({ exists: seats > 0, phase: r?.phase ?? null, seats, full: seats >= MAX_SEATS });
    }
    if (url.pathname === "/debug") {
      return json({
        exists: !!this.rec,
        stats: this.rec?.stats ?? null,
        sockets: this.ctx.getWebSockets().length,
        alarmAt: this.alarmAt ?? await this.ctx.storage.getAlarm(),
        idleSince: this.rec?.idleSince ?? null,
        overAt: this.rec?.overAt ?? null,
        seats: this.rec?.room.seats.map(({ token: _t, ...s }) => s) ?? []
      });
    }
    if (url.pathname === "/ws") return this.accept(code);
    return new Response("not found", { status: 404 });
  }
  accept(code) {
    this.ready();
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    const open = this.ctx.getWebSockets().filter((ws) => !att(ws).closed);
    if (open.length >= LIMITS.maxSockets) {
      server.accept();
      this.sendTo(server, { type: "error", code: "room-full", message: "Too many connections to this room." });
      server.close(CLOSE.refused, "room-full");
      return new Response(null, { status: 101, webSocket: client });
    }
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ at: Date.now() });
    if (!this.rec) this.pendingCode = code;
    return new Response(null, { status: 101, webSocket: client });
  }
  pendingCode = "";
  // ---------- WebSocket events (hibernation API) ----------
  async webSocketMessage(ws, data) {
    this.ready();
    const a = att(ws);
    if (a.closed) return;
    let limiter = this.limiters.get(ws);
    if (!limiter) this.limiters.set(ws, limiter = new RateLimiter());
    if (!limiter.hit(Date.now())) {
      this.sendTo(ws, { type: "error", code: "rate-limit", message: "Too many messages." });
      this.closeSocket(ws, CLOSE.rateLimit, "rate-limit");
      return this.afterStep();
    }
    const p = parseMessage(data);
    if (!p.ok) {
      if (p.reason === "too-big") {
        this.closeSocket(ws, CLOSE.tooBig, "too-big");
        return this.afterStep();
      }
      if (p.reason === "bad-json") this.sendTo(ws, { type: "error", code: "bad-json", message: "Messages must be JSON objects." });
      return;
    }
    const msg = p.msg;
    if (msg.type === "join") {
      const token = typeof msg.token === "string" ? msg.token : "";
      if (a.seatId && a.token !== token) {
        this.sendTo(ws, { type: "error", code: "already-joined", message: "This connection already has a seat." });
        return;
      }
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const o = att(other);
        if (!o.closed && o.token === token && token) {
          this.sendTo(other, { type: "error", code: "replaced", message: "This seat was opened somewhere else." });
          this.closeSocket(other, CLOSE.replaced, "replaced", false);
        }
      }
      a.token = token;
      ws.serializeAttachment(a);
      const res = this.step({ type: "join", token, name: msg.name, piece: msg.piece, color: msg.color }, ws);
      if (res && !res.seatId) {
        const err = res.out.find((o) => o.msg.type === "error");
        const reason = err && err.msg.type === "error" ? err.msg.code : "refused";
        this.closeSocket(ws, CLOSE.refused, reason, false);
      }
      return this.afterStep();
    }
    if (!a.seatId) {
      this.sendTo(ws, { type: "error", code: "not-joined", message: "Send join first." });
      return;
    }
    this.step({ type: "message", seatId: a.seatId, msg }, ws);
    if (msg.type === "leave") {
      const now = att(ws);
      if (!now.closed) {
        delete now.seatId;
        ws.serializeAttachment(now);
      }
    }
    return this.afterStep();
  }
  async webSocketClose(ws, code, _reason, _clean) {
    this.ready();
    this.detach(ws);
    try {
      ws.close(code === 1005 || code === 1006 || code < 1e3 ? 1e3 : code, "bye");
    } catch {
    }
    return this.afterStep();
  }
  async webSocketError(ws, _error) {
    this.ready();
    this.detach(ws);
    return this.afterStep();
  }
  // ---------- alarm ----------
  async alarm() {
    this.alarmAt = null;
    this.ready();
    const rec = this.rec;
    if (!rec) return;
    rec.stats.alarmsFired++;
    const now = Date.now();
    const cleanupAt = this.cleanupAt(rec);
    if (cleanupAt !== null && now >= cleanupAt) return this.cleanup();
    this.sweepDeadSockets(now);
    const wake = roomWakeAt(rec.room);
    if (wake !== null && now >= wake) this.step({ type: "tick" });
    else this.persist();
    return this.afterStep();
  }
  // ---------- internals ----------
  /** After an eviction: humans marked connected without an open socket are disconnected. */
  ready() {
    if (this.reconciled) return;
    this.reconciled = true;
    const rec = this.rec;
    if (!rec) return;
    const live = new Set(
      this.ctx.getWebSockets().map(att).filter((a) => !a.closed && a.seatId).map((a) => a.seatId)
    );
    for (const s of rec.room.seats) {
      if (!s.bot && s.connected && !live.has(s.id)) this.step({ type: "disconnect", seatId: s.id });
    }
  }
  /** One reducer step: state, delivery, storage. The alarm is set by afterStep(). */
  step(input, sender) {
    const now = Date.now();
    let rec = this.rec;
    const fresh = !rec;
    if (!rec) {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      rec = {
        code: this.pendingCode,
        room: createRoom(seed),
        idleSince: null,
        overAt: null,
        stats: { created: now, steps: 0, writes: 0, alarmSets: 0, alarmsFired: 0, errors: 0 }
      };
    }
    let res;
    try {
      res = roomStep(rec.room, input, now);
    } catch (e) {
      console.error("roomStep failed", input.type, e);
      rec.stats.errors++;
      if (sender) this.sendTo(sender, { type: "error", code: "server-error", message: "The room could not handle that." });
      return null;
    }
    if (fresh && res.room.seats.length === 0) {
      this.deliver(res.out);
      return res;
    }
    rec.room = res.room;
    rec.stats.steps++;
    const humans = rec.room.seats.some((s) => !s.bot && s.connected);
    rec.idleSince = humans ? null : rec.idleSince ?? now;
    rec.overAt = rec.room.game?.phase.kind === "gameOver" && rec.room.phase === "game" ? rec.overAt ?? now : null;
    this.rec = rec;
    if (input.type === "join" && res.seatId && sender) {
      const a = att(sender);
      a.seatId = res.seatId;
      sender.serializeAttachment(a);
    }
    this.deliver(res.out);
    this.persist();
    return res;
  }
  persist() {
    const rec = this.rec;
    if (!rec) return;
    const key = keyOf(rec);
    if (key === this.savedKey) return;
    rec.stats.writes++;
    this.ctx.storage.kv.put(KEY, JSON.stringify(rec));
    this.savedKey = key;
  }
  deliver(out) {
    if (!out.length) return;
    const socks = this.ctx.getWebSockets().map((ws) => ({ ws, a: att(ws) })).filter((x) => !x.a.closed);
    const kicked = [];
    for (const o of out) {
      const data = JSON.stringify(o.msg);
      const token = o.to.startsWith("token:") ? o.to.slice(6) : null;
      for (const { ws, a } of socks) {
        const hit = o.to === "*" ? !!a.seatId : token !== null ? a.token === token && !a.seatId : a.seatId === o.to;
        if (hit) safeSend(ws, data);
      }
      if (o.msg.type === "kicked") kicked.push(o.to);
    }
    for (const seatId of kicked) {
      for (const { ws, a } of socks) if (a.seatId === seatId) this.closeSocket(ws, CLOSE.kicked, "kicked", false);
    }
  }
  sendTo(ws, msg) {
    safeSend(ws, JSON.stringify(msg));
  }
  /** Server-side close. With `disconnect` the seat is marked gone at once (no close event needed). */
  closeSocket(ws, code, reason, disconnect = true) {
    if (disconnect) this.detach(ws);
    const a = att(ws);
    a.closed = true;
    try {
      ws.serializeAttachment(a);
    } catch {
    }
    try {
      ws.close(code, reason);
    } catch {
    }
  }
  /** A socket is gone: its seat is disconnected unless another open socket holds it. */
  detach(ws) {
    const a = att(ws);
    if (a.closed) return;
    a.closed = true;
    try {
      ws.serializeAttachment(a);
    } catch {
    }
    const rec = this.rec;
    if (!a.seatId || !rec) return;
    const others = this.ctx.getWebSockets().some((o) => o !== ws && !att(o).closed && att(o).seatId === a.seatId);
    if (others) return;
    const seat2 = rec.room.seats.find((s) => s.id === a.seatId);
    if (!seat2 || seat2.bot || seat2.token !== a.token || !seat2.connected) return;
    this.step({ type: "disconnect", seatId: a.seatId });
  }
  /** Sockets that have not pinged for a long time are closed (dead connections). */
  sweepDeadSockets(now) {
    for (const ws of this.ctx.getWebSockets()) {
      const a = att(ws);
      if (a.closed) continue;
      const ping = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
      if (now - Math.max(ping, a.at) > LIMITS.deadSocketMs) this.closeSocket(ws, CLOSE.idle, "idle");
    }
  }
  cleanupAt(rec) {
    const t = [rec.idleSince !== null ? rec.idleSince + this.idleMs : null, rec.overAt !== null ? rec.overAt + this.overMs : null].filter(
      (x) => x !== null
    );
    return t.length ? Math.min(...t) : null;
  }
  /** Delete everything: storage, alarm, sockets. A later join with the code starts a new room. */
  async cleanup() {
    if (this.env.DEV === "1") console.log(`room ${this.rec?.code}: cleanup (idleSince ${this.rec?.idleSince}, overAt ${this.rec?.overAt})`);
    for (const ws of this.ctx.getWebSockets()) {
      if (att(ws).closed) continue;
      this.sendTo(ws, { type: "error", code: "room-closed", message: "This room was closed." });
      const a = att(ws);
      a.closed = true;
      try {
        ws.serializeAttachment(a);
        ws.close(CLOSE.roomClosed, "room-closed");
      } catch {
      }
    }
    this.rec = null;
    this.savedKey = "";
    this.alarmAt = null;
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
  /** Set the single alarm to the next due time; never leaves a stored room without one. */
  async afterStep() {
    const rec = this.rec;
    const now = Date.now();
    let want = null;
    if (rec) {
      const times = [roomWakeAt(rec.room), this.cleanupAt(rec)].filter((x) => x !== null);
      if (times.length) want = Math.min(...times);
      else want = this.alarmAt && this.alarmAt > now ? this.alarmAt : now + this.idleMs;
    }
    if (want === this.alarmAt) return;
    this.alarmAt = want;
    try {
      if (want === null) await this.ctx.storage.deleteAlarm();
      else {
        if (rec) rec.stats.alarmSets++;
        await this.ctx.storage.setAlarm(want);
      }
    } catch (e) {
      this.alarmAt = void 0;
      console.error("setAlarm failed", e);
    }
  }
};
function att(ws) {
  try {
    return ws.deserializeAttachment() ?? { at: 0 };
  } catch {
    return { at: 0, closed: true };
  }
}
__name(att, "att");
function safeSend(ws, data) {
  try {
    ws.send(data);
  } catch {
  }
}
__name(safeSend, "safeSend");
function keyOf(rec) {
  return JSON.stringify([rec.code, rec.room, rec.idleSince, rec.overAt]);
}
__name(keyOf, "keyOf");

// src/index.ts
function stub(env, code) {
  return env.ROOM.get(env.ROOM.idFromName(code.toUpperCase()));
}
__name(stub, "stub");
async function info(env, code) {
  const res = await stub(env, code).fetch("https://room/info", { headers: { "X-Room-Code": code } });
  return await res.json();
}
__name(info, "info");
var src_default = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(origin, env);
    if (request.method === "OPTIONS") return new Response(null, { status: origin && originAllowed(origin, env) ? 204 : 403, headers: cors });
    if (request.method !== "GET") return json({ error: "method" }, 405, cors);
    const r = route(url.pathname);
    switch (r.kind) {
      case "new": {
        for (let i = 0; i < 8; i++) {
          const code = randomCode();
          if (!(await info(env, code)).exists) return json({ code }, 200, cors);
        }
        return json({ error: "busy" }, 503, cors);
      }
      case "info":
        return json(await info(env, r.code), 200, cors);
      case "ws": {
        if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return json({ error: "expected websocket" }, 426, cors);
        if (!originAllowed(origin, env)) return new Response("origin not allowed", { status: 403 });
        const headers = new Headers(request.headers);
        headers.set("X-Room-Code", r.code);
        return stub(env, r.code).fetch(new Request("https://room/ws", { headers }));
      }
      case "debug":
        if (env.DEV !== "1") return json({ error: "not found" }, 404, cors);
        return stub(env, r.code).fetch("https://room/debug");
      case "badCode":
        return json({ error: "bad-code" }, 400, cors);
      default:
        return json({ error: "not found" }, 404, cors);
    }
  }
};

// ../node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error2 = reduceError(e);
    const body = JSON.stringify(error2);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-cVYhF1/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch2, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch: dispatch2,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch2, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch2, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch2, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-cVYhF1/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Room,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
