// The boards. Numbers are tuned with `npm run simulate`.
import type { BoardDef, BoardId, DistrictDef, DistrictTag, FieldDef, SpecialId } from './types';

/** Rent multipliers on the base rent: base, 1..4 shops, tower. */
const RENT_STEPS = [1, 5, 15, 40, 52, 65];

function round5(n: number): number {
  return n < 20 ? Math.round(n) : Math.round(n / 5) * 5;
}

export function rentTable(price: number, scale: number): number[] {
  const base = Math.max(2, Math.round(price * 0.07 * scale));
  return RENT_STEPS.map((m, i) => (i === 0 ? base : round5(base * m)));
}

interface DistrictSpec {
  id: string;
  color: string;
  prices: number[];
  build: number;
  tag?: DistrictTag;
}

const COLOR: Record<string, string> = {
  alley: '#8d6e63',
  docks: '#4fc3f7',
  market: '#ec407a',
  arts: '#ff9800',
  campus: '#e53935',
  riverside: '#fdd835',
  tech: '#43a047',
  skyline: '#3949ab',
  // seaside resort
  fishing: '#8d6e63',
  dunes: '#f6c445',
  spa: '#7e57c2',
  boardwalk: '#ff7043',
  casino: '#d81b60',
  hotels: '#26a69a',
  villas: '#1e5aa8',
  // mountain ski town
  farms: '#8d6e63',
  village: '#ef8f2f',
  slopes: '#4fc3f7',
  apres: '#e53935',
  chalets: '#7cb342',
  lodge: '#5e35b1',
  summit: '#37474f',
  // tech city
  garage: '#8d6e63',
  cowork: '#ffb300',
  apps: '#ec407a',
  chips: '#43a047',
  cloud: '#29b6f6',
  robots: '#f4511e',
  unicorn: '#7b1fa2',
};

/** Property ids per district, in board order. */
const DISTRICT_FIELDS: Record<string, string[]> = {
  alley: ['rust-alley', 'pipe-lane'],
  docks: ['crate-row', 'gull-wharf', 'ferry-steps'],
  market: ['spice-market', 'noodle-street', 'flea-square'],
  arts: ['mural-walk', 'studio-yard', 'jazz-corner'],
  campus: ['library-lane', 'lab-avenue', 'lecture-plaza'],
  riverside: ['willow-quay', 'lantern-bridge', 'boathouse-row'],
  tech: ['circuit-drive', 'server-hill', 'robot-square'],
  skyline: ['glass-tower-way', 'sky-terrace'],
  fishing: ['anchor-lane', 'net-alley'],
  dunes: ['dune-path', 'seagrass-way', 'shell-road'],
  spa: ['thermal-baths', 'salt-grotto', 'sauna-hill'],
  boardwalk: ['arcade-pier', 'carousel-row', 'surf-shack'],
  casino: ['roulette-row', 'jackpot-plaza', 'grand-casino'],
  hotels: ['palm-hotel', 'coral-resort', 'sunset-hotel'],
  villas: ['cliff-villas', 'lighthouse-point'],
  farms: ['cowbell-farm', 'hay-meadow'],
  village: ['church-square', 'bakery-lane', 'clock-tower'],
  slopes: ['bunny-slope', 'ski-school', 'sled-hill'],
  apres: ['fondue-hut', 'jukebox-barn', 'cocoa-corner'],
  chalets: ['pine-chalet', 'fir-chalet', 'cedar-chalet'],
  lodge: ['glacier-lodge', 'ice-palace', 'hot-springs'],
  summit: ['eagle-peak', 'summit-hotel'],
  garage: ['hack-garage', 'pizza-alley'],
  cowork: ['beanbag-lofts', 'whiteboard-way', 'coffee-hub'],
  apps: ['app-alley', 'pixel-plaza', 'emoji-avenue'],
  chips: ['silicon-street', 'chip-factory', 'wafer-way'],
  cloud: ['cloud-campus', 'fiber-lane', 'server-square'],
  robots: ['robot-labs', 'drone-dock', 'gear-garden'],
  unicorn: ['unicorn-tower', 'ipo-heights'],
};

interface BoardSpec {
  id: BoardId;
  /** Layout tokens: corner kinds, 'P:<district>', 'T:<id>', 'U:<id>', 'C:news|luck', 'X:<id>:<tax>', 'S:<id>:<special>'. */
  layout: string[];
  districts: DistrictSpec[];
  rentScale: number;
  transitPrice: number;
  transitRent: number[];
  utilityPrice: number;
  utilityFactor: number[];
  salary: number;
  impoundFine: number;
  startMoney: BoardDef['startMoney'];
  maxRounds: number;
  rule?: BoardDef['rule'];
}

function build(spec: BoardSpec): BoardDef {
  const districtCursor: Record<string, number> = {};
  const deckCount: Record<string, number> = {};
  const districts: DistrictDef[] = spec.districts.map((d) => ({ id: d.id, color: d.color, fields: [], ...(d.tag ? { tag: d.tag } : {}) }));
  const fields: FieldDef[] = spec.layout.map((tok, index) => {
    const [kind, a, b] = tok.split(':');
    switch (kind) {
      case 'start':
      case 'impound':
      case 'park':
      case 'towaway':
        return { index, id: kind === 'start' ? 'city-hall' : kind === 'impound' ? 'impound-lot' : kind === 'park' ? 'city-park' : 'tow-away-zone', kind };
      case 'P': {
        const d = spec.districts.find((x) => x.id === a)!;
        const i = (districtCursor[a] = (districtCursor[a] ?? -1) + 1);
        const price = d.prices[i];
        districts.find((x) => x.id === a)!.fields.push(index);
        return { index, id: DISTRICT_FIELDS[a][i], kind: 'property', district: a, price, rent: rentTable(price, spec.rentScale), buildCost: d.build };
      }
      case 'T':
        return { index, id: a, kind: 'transit', price: spec.transitPrice };
      case 'U':
        return { index, id: a, kind: 'utility', price: spec.utilityPrice };
      case 'C': {
        const n = (deckCount[a] = (deckCount[a] ?? 0) + 1);
        return { index, id: `${a}-${n}`, kind: 'card', deck: a as 'news' | 'luck' };
      }
      case 'X':
        return { index, id: a, kind: 'tax', tax: Number(b) };
      case 'S':
        return { index, id: a, kind: 'special', special: b as SpecialId };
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
    impoundIndex: fields.findIndex((f) => f.kind === 'impound'),
    parkIndex: fields.findIndex((f) => f.kind === 'park'),
    maxRounds: spec.maxRounds,
    rule: spec.rule ?? null,
  };
}

const d = (id: string, prices: number[], buildCost: number, tag?: DistrictTag): DistrictSpec => ({ id, color: COLOR[id], prices, build: buildCost, ...(tag ? { tag } : {}) });

const COMPACT = build({
  id: 'compact',
  layout: [
    'start', 'P:alley', 'P:alley', 'C:news', 'P:market', 'P:market', 'P:market',
    'impound', 'P:arts', 'U:solar-farm', 'P:arts', 'P:arts', 'T:metro-line', 'P:riverside',
    'park', 'P:riverside', 'C:luck', 'P:riverside', 'P:tech', 'P:tech', 'P:tech',
    'towaway', 'T:cable-car', 'P:skyline', 'U:data-center', 'C:news', 'X:city-fee:100', 'P:skyline',
  ],
  districts: [
    d('alley', [60, 70], 50),
    d('market', [110, 110, 130], 60),
    d('arts', [160, 160, 180], 100),
    d('riverside', [210, 220, 230], 120),
    d('tech', [260, 260, 280], 150),
    d('skyline', [330, 380], 180),
  ],
  rentScale: 1.35,
  transitPrice: 200,
  transitRent: [40, 100],
  utilityPrice: 150,
  utilityFactor: [4, 10],
  salary: 150,
  impoundFine: 50,
  startMoney: { low: 1000, normal: 1300, high: 1700 },
  maxRounds: 80,
});

const BIG = build({
  id: 'big',
  layout: [
    'start', 'P:alley', 'P:alley', 'C:news', 'X:road-toll:150', 'T:metro-line', 'P:docks', 'P:docks', 'C:luck', 'P:docks',
    'impound', 'P:market', 'U:solar-farm', 'P:market', 'P:market', 'T:harbor-ferry', 'P:arts', 'C:news', 'P:arts', 'P:arts',
    'park', 'P:campus', 'C:luck', 'P:campus', 'P:campus', 'T:cable-car', 'P:riverside', 'P:riverside', 'U:data-center', 'P:riverside',
    'towaway', 'P:tech', 'C:news', 'P:tech', 'P:tech', 'T:night-bus', 'X:city-fee:100', 'P:skyline', 'C:luck', 'P:skyline',
  ],
  districts: [
    d('alley', [50, 60], 50),
    d('docks', [90, 90, 110], 50),
    d('market', [130, 140, 150], 100),
    d('arts', [170, 180, 190], 100),
    d('campus', [210, 220, 230], 150),
    d('riverside', [250, 260, 270], 150),
    d('tech', [290, 300, 320], 200),
    d('skyline', [360, 400], 200),
  ],
  rentScale: 1,
  transitPrice: 200,
  transitRent: [25, 50, 100, 200],
  utilityPrice: 150,
  utilityFactor: [4, 10],
  salary: 200,
  impoundFine: 50,
  startMoney: { low: 1100, normal: 1500, high: 2000 },
  maxRounds: 120,
});

// The three theme boards have 32 fields: between the small town and the big city.
const MID = {
  rentScale: 1.2,
  transitPrice: 200,
  utilityPrice: 150,
  utilityFactor: [4, 10],
  salary: 175,
  impoundFine: 50,
  startMoney: { low: 1050, normal: 1400, high: 1850 },
  maxRounds: 100,
};

/** Sunny Bay: summer streets earn more in summer, winter streets in winter (SEASON_ROUNDS each). */
const SEASIDE = build({
  id: 'seaside',
  layout: [
    'start', 'P:fishing', 'C:news', 'P:fishing', 'X:tourist-tax:75', 'T:island-ferry', 'P:dunes', 'P:dunes',
    'impound', 'P:dunes', 'P:spa', 'U:wave-power', 'P:spa', 'P:spa', 'C:luck', 'S:lucky-wheel:wheel',
    'park', 'P:boardwalk', 'C:news', 'P:boardwalk', 'P:boardwalk', 'T:beach-tram', 'P:casino', 'P:casino',
    'towaway', 'P:casino', 'P:hotels', 'U:ice-works', 'P:hotels', 'P:hotels', 'P:villas', 'P:villas',
  ],
  districts: [
    d('fishing', [60, 70], 50),
    d('dunes', [100, 100, 120], 60, 'summer'),
    d('spa', [140, 140, 160], 100, 'winter'),
    d('boardwalk', [180, 180, 200], 100, 'summer'),
    d('casino', [220, 230, 240], 150, 'winter'),
    d('hotels', [260, 270, 290], 150, 'summer'),
    d('villas', [330, 370], 180),
  ],
  transitRent: [40, 100],
  ...MID,
  rule: 'seasons',
});

/** Snowpeak: the Weather Station and some cards snow districts in (no rent, no building). */
const SKI = build({
  id: 'ski',
  layout: [
    'start', 'P:farms', 'C:news', 'P:farms', 'T:gondola', 'P:village', 'X:lift-pass:100', 'P:village',
    'impound', 'P:village', 'U:snow-cannons', 'P:slopes', 'P:slopes', 'T:chairlift', 'P:slopes', 'S:weather-station:storm',
    'park', 'P:apres', 'C:luck', 'P:apres', 'P:apres', 'T:mountain-train', 'P:chalets', 'P:chalets',
    'towaway', 'P:chalets', 'U:hydro-dam', 'P:lodge', 'P:lodge', 'P:lodge', 'P:summit', 'P:summit',
  ],
  districts: [
    d('farms', [60, 70], 50),
    d('village', [100, 100, 120], 60),
    d('slopes', [140, 140, 160], 100),
    d('apres', [180, 180, 200], 100),
    d('chalets', [220, 230, 240], 150),
    d('lodge', [260, 270, 290], 150),
    d('summit', [330, 370], 180),
  ],
  transitRent: [30, 70, 150],
  ...MID,
  rule: 'snow',
});

/** Byte City: the Stock Exchange and some cards make start-up rents boom (x2) or bust (x0.5). */
const TECH = build({
  id: 'tech',
  layout: [
    'start', 'P:garage', 'C:news', 'P:garage', 'X:cloud-bill:100', 'T:hyperloop', 'P:cowork', 'P:cowork',
    'impound', 'P:cowork', 'U:server-farm', 'P:apps', 'P:apps', 'C:luck', 'P:apps', 'S:stock-exchange:exchange',
    'park', 'P:chips', 'C:news', 'P:chips', 'P:chips', 'T:drone-taxi', 'P:cloud', 'P:cloud',
    'towaway', 'P:cloud', 'U:data-center', 'P:robots', 'P:robots', 'P:robots', 'P:unicorn', 'P:unicorn',
  ],
  districts: [
    d('garage', [60, 70], 50, 'startup'),
    d('cowork', [100, 100, 120], 60, 'startup'),
    d('apps', [140, 140, 160], 100, 'startup'),
    d('chips', [180, 180, 200], 100),
    d('cloud', [220, 230, 240], 150),
    d('robots', [260, 270, 290], 150, 'startup'),
    d('unicorn', [330, 370], 180),
  ],
  transitRent: [40, 100],
  ...MID,
  rule: 'market',
});

export const BOARDS: Record<BoardId, BoardDef> = { compact: COMPACT, big: BIG, seaside: SEASIDE, ski: SKI, tech: TECH };

export function getBoard(id: BoardId): BoardDef {
  return BOARDS[id];
}
