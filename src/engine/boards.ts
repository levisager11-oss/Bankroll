// The two boards. Numbers are tuned with `npm run simulate`.
import type { BoardDef, BoardId, DistrictDef, FieldDef } from './types';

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
};

interface BoardSpec {
  id: BoardId;
  /** Layout tokens: corner kinds, 'P:<district>', 'T:<id>', 'U:<id>', 'C:news|luck', 'X:<id>:<tax>'. */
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
}

function build(spec: BoardSpec): BoardDef {
  const districtCursor: Record<string, number> = {};
  const deckCount: Record<string, number> = {};
  const districts: DistrictDef[] = spec.districts.map((d) => ({ id: d.id, color: d.color, fields: [] }));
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
  };
}

const d = (id: string, prices: number[], buildCost: number): DistrictSpec => ({ id, color: COLOR[id], prices, build: buildCost });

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

export const BOARDS: Record<BoardId, BoardDef> = { compact: COMPACT, big: BIG };

export function getBoard(id: BoardId): BoardDef {
  return BOARDS[id];
}
