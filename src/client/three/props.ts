// The things that lie round the board. Every room has its own: cocoa and cookies in the kitchen,
// espresso and popcorn in the loft, shells and lemonade on the terrace, a lantern and mittens in the
// hut, a controller and noodles in the workshop. All are built standing on y = 0 round the origin,
// at life size (1 unit is about 4 cm). `glass` collects what one can see through.
import * as THREE from 'three';
import type { BoardId } from '../../engine/types';
import { dice, Kit, type V3 } from './kit';
import { of, type Stuff } from './stuff';

type Prop = (k: Kit, glass: Kit) => void;
const PI = Math.PI;

const chrome = of('metal', 0xd9dde2, { r: 0.18 });
const steel = of('metal', 0xaab0b8, { r: 0.35 });
const brass = of('metal', 0xd8a648, { r: 0.3 });
const GLASS = of('glass', 0xdfeff2, { r: 0.05 });

/** A closed cup turned from its outside, with wall thickness; returns the radius inside at the rim. */
function cup(k: Kit, r: number, h: number, s: Stuff, o: { foot?: number; belly?: number; wall?: number } = {}): number {
  const f = o.foot ?? r * 0.78;
  const b = o.belly ?? 0;
  const w = o.wall ?? 0.09;
  k.lathe(
    [[0, 0.05], [f * 0.86, 0.05], [f * 0.92, 0], [f, 0.02], [f + (r - f) * 0.5 + b, h * 0.3], [r + b * 0.6, h * 0.66], [r, h - 0.05], [r - w * 0.3, h], [r - w * 0.8, h - 0.02], [r - w, h - 0.12], [r - w + b * 0.6, h * 0.6], [f, h * 0.2], [0, h * 0.14]],
    [0, 0, 0],
    s,
    { seg: 40 },
  );
  return r - w;
}
/** A handle on the +x side. */
const handle = (k: Kit, x: number, y: number, r: number, s: Stuff, t = 0.13) =>
  k.tube([[x - 0.12, y + r, 0], [x + r * 0.55, y + r * 0.95, 0], [x + r * 0.95, y + r * 0.1, 0], [x + r * 0.55, y - r * 0.75, 0], [x - 0.16, y - r * 0.95, 0]], t, s, { seg: 10, res: 22 });
/** The surface of a drink. */
const drink = (k: Kit, r: number, y: number, c: number, foam?: number) => {
  k.cyl(r, r, 0.02, [0, y, 0], of('water', c, { r: 0.1 }), { seg: 36, loc: () => [1, 0, 0] });
  if (foam !== undefined) {
    k.ring(r * 0.9, r * 0.1, [0, y + 0.01, 0], of('plain', foam, { r: 0.8 }), { seg: 36, scale: [1, 0.35, 1] });
  }
};
const saucer = (k: Kit, r: number, s: Stuff) => k.lathe([[0, 0.04], [r * 0.5, 0.04], [r * 0.55, 0], [r * 0.62, 0.02], [r * 0.95, 0.26], [r, 0.3], [r * 0.985, 0.34], [r * 0.6, 0.14], [r * 0.42, 0.1], [0, 0.1]], [0, 0, 0], s, { seg: 44 });

// ---------- the kitchen ----------

const cocoa =
  (c: number, top: 'marshmallows' | 'cream'): Prop =>
  (k) => {
    const E = of('enamel', c, { r: 0.24, m: 0.08 });
    const W = of('enamel', 0xfaf3e4, { r: 0.24, m: 0.05 });
    k.lathe([[0, 0], [1.42, 0], [1.46, 0.05], [1.42, 0.11], [0, 0.11]], [0, 0, 0], of('knit', 0xd8b98a), { seg: 40, loc: (p) => [p.x * 5, p.z * 5, 0] });
    k.in([0, 0.11, 0], [0, 2.4, 0], () => {
      const r = cup(k, 1.05, 2.2, E, { foot: 0.9, belly: 0.05 });
      k.ring(1.02, 0.045, [0, 2.2, 0], W, { seg: 40 });
      handle(k, 1.03, 1.15, 0.62, E);
      drink(k, r, 1.86, 0x5a3018, 0x9a6a42);
      if (top === 'marshmallows') for (const [x, z, a] of [[0.24, 0.2, 0.4], [-0.34, 0.12, 1.2], [0.02, -0.38, 2.1], [0.5, -0.24, 0.9]] as V3[]) k.cyl(0.19, 0.19, 0.24, [x, 1.86, z], of('plain', 0xfffaf0, { r: 0.75 }), { seg: 12, rot: [0.2 * a, a, 0.15] });
      else {
        for (let i = 0; i < 3; i++) k.ball(0.52 - i * 0.14, [0.03 * i, 1.94 + i * 0.22, 0], of('snow', 0xfff6e6), { scale: [1, 0.62, 1], seg: 18 });
        k.rod([0.32, 1.6, 0.1], [0.95, 3.2, 0.2], 0.09, of('wood', 0x8a5230), { seg: 8 });
      }
    });
  };

const daisies: Prop = (k, g) => {
  g.lathe([[0, 0.06], [0.8, 0.06], [0.95, 0], [1.02, 0.1], [1.05, 1.9], [0.95, 2.2], [0.78, 2.35], [0.8, 2.65], [0.86, 2.7]], [0, 0, 0], GLASS, { seg: 36 });
  g.cyl(0.98, 0.94, 1.4, [0, 0.12, 0], of('glass', 0xbfe0e4, { r: 0.05 }), { seg: 30 });
  k.ring(0.84, 0.05, [0, 2.36, 0], of('cloth', 0xc4473d), { seg: 30 });
  k.ring(0.86, 0.05, [0, 2.28, 0], of('cloth', 0xc4473d), { seg: 30 });
  const R = dice(5);
  const leaf = of('leaf', 0x4f8f3a);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39;
    const q = 0.25 + 1.3 * Math.sqrt(i / 11);
    const h = 4.6 - q * 0.75 + R() * 0.7;
    const x = Math.cos(a) * q;
    const z = Math.sin(a) * q;
    k.tube([[-x * 0.35, 0.3, -z * 0.35], [x * 0.2, 2.6, z * 0.2], [x, h, z]], 0.045, leaf, { seg: 6, res: 10 });
    k.in([x, h, z], [Math.sin(a) * 0.55 * q, 0, -Math.cos(a) * 0.55 * q], () => {
      const c = i % 4 === 1 ? 0xf2b63a : i % 4 === 3 ? 0xe4718f : 0xfdfaf2;
      for (let p = 0; p < 11; p++) {
        const b = (p / 11) * PI * 2;
        k.ball(0.2, [Math.cos(b) * 0.33, 0.02, Math.sin(b) * 0.33], of('plain', c, { r: 0.7 }), { scale: [1.25, 0.2, 0.52], rot: [0, -b, 0], seg: 8 });
      }
      k.ball(0.17, [0, 0.05, 0], of('plain', i % 4 === 1 ? 0x6a4020 : 0xe8a820, { r: 0.9 }), { scale: [1, 0.55, 1], seg: 10 });
    });
    if (i % 2) k.ball(0.3, [x * 0.5, 2.9 + R() * 0.7, z * 0.5], leaf, { scale: [0.45, 1.5, 0.14], rot: [0.4, a, 0.6], seg: 8 });
  }
};

const cookie = (k: Kit, pos: V3, rot: V3, seed: number) =>
  k.in(pos, rot, () => {
    const R = dice(seed);
    k.lathe([[0, 0], [0.62, 0.01], [0.74, 0.08], [0.72, 0.17], [0.45, 0.25], [0, 0.27]], [0, 0, 0], of('sand', 0xc98a48), { seg: 22 });
    for (let i = 0; i < 9; i++) {
      const a = R() * 6.28;
      const q = Math.sqrt(R()) * 0.58;
      k.ico(0.085, [Math.cos(a) * q, 0.24 - q * 0.12, Math.sin(a) * q], of('plain', 0x4a2412, { r: 0.4 }), { rot: [R() * 6, R() * 6, 0], detail: 0 });
    }
  });
const cookies: Prop = (k) => {
  const P = of('enamel', 0xf6f1e6, { r: 0.18, m: 0.03 });
  saucer(k, 2.6, P);
  k.ring(2.44, 0.045, [0, 0.28, 0], of('enamel', 0x3f78b8, { r: 0.2, m: 0.05 }), { seg: 48, scale: [1, 0.6, 1] });
  const spots: [number, number, number, number, number][] = [[-0.8, 0.12, -0.75, 0.05, 0], [0.85, 0.12, -0.7, 0, 0.05], [0.9, 0.12, 0.85, 0.06, 0], [-0.8, 0.12, 0.9, 0, -0.05], [0, 0.4, 0.05, 0.05, 0.1], [0.75, 0.38, 0.05, 0.1, -0.22], [-0.25, 0.68, -0.2, -0.12, 0.1]];
  spots.forEach(([x, y, z, a, b], i) => cookie(k, [x, y, z], [a, i * 1.3, b], 11 + i));
};

const teapot: Prop = (k) => {
  const E = of('enamel', 0x3f8f86, { r: 0.18, m: 0.06 });
  const W = of('enamel', 0xfaf3e4, { r: 0.2, m: 0.04 });
  k.lathe([[0, 0.06], [1.1, 0.06], [1.18, 0], [1.3, 0.08], [1.95, 0.85], [2.05, 1.5], [1.75, 2.25], [1.1, 2.7], [1.02, 2.78]], [0, 0, 0], E, { seg: 44 });
  k.ring(2.03, 0.05, [0, 1.5, 0], W, { seg: 44 });
  k.lathe([[1.08, 2.74], [1.1, 2.82], [0.7, 3.02], [0.2, 3.1], [0.16, 3.2], [0.27, 3.34], [0.2, 3.5], [0, 3.54]], [0, 0, 0], E, { seg: 36 });
  k.ring(1.04, 0.05, [0, 2.8, 0], W, { seg: 36 });
  k.tube([[1.75, 1.05, 0], [2.5, 1.4, 0], [2.75, 2.1, 0], [3.2, 2.72, 0]], 0.25, E, { seg: 14, res: 20 });
  k.ring(0.25, 0.05, [3.2, 2.73, 0], W, { seg: 16, rot: [0, 0, -0.6] });
  k.tube([[-1.7, 2.2, 0], [-2.6, 2.45, 0], [-2.95, 1.7, 0], [-2.5, 0.95, 0], [-1.9, 0.9, 0]], 0.17, E, { seg: 10, res: 24 });
};

const yarn: Prop = (k) => {
  const ball = (x: number, z: number, r: number, c: number, seed: number) => {
    const R = dice(seed);
    const s = of('knit', c);
    k.ball(r * 0.96, [x, r, z], s, { seg: 22 });
    // threads wound round it in all directions
    for (let i = 0; i < 26; i++) k.ring(r * (0.97 + R() * 0.03), 0.06, [x, r, z], s, { rot: [R() * PI, R() * PI, R() * PI], seg: 26, tube: 5, loc: (p) => [Math.atan2(p.z, p.x) * r * 7, p.y * 6, 0] });
  };
  ball(-0.9, 0.2, 1.15, 0xd05a4a, 3);
  ball(1.35, 0.75, 0.92, 0xe8b04a, 4);
  const wood = of('wood', 0xd8a868, { r: 0.35 });
  for (const [a, b] of [[[-2.6, 0.35, -1.3], [2.6, 1.9, 0.9]], [[2.5, 0.12, -1.5], [-2.3, 1.75, 1.4]]] as [V3, V3][]) {
    k.rod(a, b, 0.075, wood, { seg: 10 });
    k.ball(0.17, a, wood, { seg: 12 });
  }
  k.tube([[1.9, 0.07, 1.4], [2.8, 0.06, 1.2], [2.9, 0.06, 0.2], [2.2, 0.06, -0.3], [2.6, 0.06, -1.1]], 0.05, of('knit', 0xe8b04a), { seg: 6, res: 40 });
};

const fruit: Prop = (k) => {
  const W = of('wood', 0xb07844, { r: 0.4 });
  k.lathe([[0, 0], [1.2, 0], [1.3, 0.1], [2.1, 0.7], [2.55, 1.5], [2.5, 1.58], [2.38, 1.5], [1.9, 0.8], [1.1, 0.35], [0, 0.3]], [0, 0, 0], W, { seg: 40, loc: (p) => [Math.atan2(p.z, p.x) * 1.4, p.y * 2, Math.hypot(p.x, p.z)] });
  const apple = (x: number, y: number, z: number, c: number, c2: number, a: number) =>
    k.in([x, y, z], [a * 0.4, a, a * 0.3], () => {
      const A = new THREE.Color(c2);
      k.lathe([[0, 0.14], [0.2, 0.05], [0.5, 0.02], [0.8, 0.3], [0.88, 0.75], [0.72, 1.2], [0.4, 1.36], [0.16, 1.28], [0, 1.16]], [0, -0.7, 0], of('enamel', c, { r: 0.28, m: 0 }), { seg: 24, paint: (p, _n, out) => out.lerp(A, Math.max(0, 0.55 + 0.6 * Math.sin(Math.atan2(p.z - z, p.x - x) * 2 + a)) * 0.7) });
      k.tube([[0, 0.44, 0], [0.03, 0.7, 0], [0.14, 0.9, 0.05]], 0.045, of('wood', 0x5a3a20), { seg: 6 });
      k.ball(0.26, [0.3, 0.76, 0.08], of('leaf', 0x5a9a3a), { scale: [1.1, 0.14, 0.5], rot: [0, 0.3, 0.3], seg: 10 });
    });
  apple(-0.9, 1.35, -0.5, 0xc8362c, 0xe8a03a, 0.3);
  apple(0.85, 1.35, -0.7, 0x9dbb3c, 0xd8c050, 1.4);
  apple(0.1, 1.35, 0.95, 0xd04a30, 0xf0b848, 2.6);
  apple(-0.05, 2.35, -0.15, 0xb82a2a, 0xe07038, 3.9);
};

const jam: Prop = (k, g) => {
  g.lathe([[0, 0.05], [0.85, 0.05], [0.92, 0], [1, 0.12], [1, 1.5], [0.85, 1.72], [0.85, 1.85]], [0, 0, 0], GLASS, { seg: 32 });
  k.cyl(0.93, 0.93, 1.4, [0, 0.08, 0], of('enamel', 0xa81e36, { r: 0.15, m: 0 }), { seg: 30 });
  // a gingham cap tied with string
  k.lathe([[1.3, 1.5], [1.28, 1.55], [1.1, 1.68], [0.93, 1.8], [0.92, 2.02], [0.86, 2.1], [0.6, 2.115], [0.3, 2.12], [0, 2.12]], [0, 0, 0], of('cloth', 0xf4efe4), {
    seg: 48,
    paint: (p, _n, c) => {
      const s = (v: number) => (Math.sin(v * 13) > 0 ? 1 : 0);
      const q = s(p.x) + s(p.z);
      c.lerp(new THREE.Color(0xc4342c), q * 0.46);
    },
  });
  k.ring(0.96, 0.05, [0, 1.84, 0], of('knit', 0xc9a066), { seg: 30 });
  k.box([1.0, 0.7, 0.02], [0, 0.85, 1.0], of('paper', 0xfaf0d8), { edge: 0 });
};

// ---------- the loft ----------

const espresso: Prop = (k) => {
  const P = of('enamel', 0x24262c, { r: 0.22, m: 0.05 });
  const W = of('enamel', 0xf4f1ea, { r: 0.18, m: 0.02 });
  saucer(k, 1.7, P);
  k.in([0, 0.12, 0], [0, 2.2, 0], () => {
    const r = cup(k, 0.86, 1.35, P, { foot: 0.5, belly: 0.1 });
    k.ring(0.83, 0.03, [0, 1.35, 0], W, { seg: 36 });
    handle(k, 0.86, 0.8, 0.36, P, 0.085);
    drink(k, r, 1.12, 0x3a1c0c, 0xb07840);
  });
  k.in([0.5, 0.34, 1.02], [0.06, 0.35, 0], () => {
    k.rod([-1.5, 0.05, 0], [0.5, 0, 0], 0.05, chrome, { seg: 8, r2: 0.035 });
    k.ball(0.24, [0.72, 0, 0], chrome, { scale: [1.35, 0.3, 0.85], seg: 14 });
  });
  k.box([0.42, 0.3, 0.42], [-0.95, 0.44, 0.75], of('snow', 0xfaf4ea), { rot: [0.1, 0.6, 0.25], edge: 0.05 });
  k.box([0.42, 0.3, 0.42], [-1.1, 0.42, 0.2], of('snow', 0xfaf4ea), { rot: [0, 0.2, 0.3], edge: 0.05 });
};

/** A tall drink with ice, a straw and a slice of orange. */
const longDrink =
  (c: number, slice: number, straw: number): Prop =>
  (k, g) => {
    k.cyl(1.4, 1.4, 0.12, [0, 0, 0], of('wood', 0x9a6a3c), { seg: 36 });
    k.in([0, 0.12, 0], [0, 0, 0], () => k.cyl(0.9, 0.82, 2.25, [0, 0.14, 0], of('enamel', c, { r: 0.12, m: 0, g: 0.02 }), { seg: 32 }));
    g.lathe([[0, 0.02], [0.84, 0.02], [0.9, 0.08], [1.02, 3.15], [0.97, 3.18], [0.93, 3.1]], [0, 0.12, 0], GLASS, { seg: 36 });
    for (const [x, z, a] of [[0.36, 0.2, 0.5], [-0.32, 0.3, 1.3], [0.0, -0.4, 2.4]] as V3[]) g.box([0.55, 0.5, 0.55], [x, 2.55, z], of('glass', 0xffffff, { r: 0.04 }), { rot: [0.3 * a, a, 0.3], edge: 0.08 });
    const S = of('plain', 0xf6f0e4, { r: 0.5 });
    const T = new THREE.Color(straw);
    k.tube([[-0.35, 0.4, 0.05], [0.13, 2.45, 0.07], [0.62, 4.5, 0.1]], 0.08, S, { seg: 10, res: 64, paint: (p, _n, out) => { if (Math.sin(p.y * 9 + p.x * 4) > 0) out.copy(T); } });
    k.in([-0.88, 3.25, 0.1], [0, 0.4, 0.1], () => {
      k.cyl(0.62, 0.62, 0.12, [0, 0, 0.06], of('plain', slice, { r: 0.5 }), { seg: 28, rot: [-PI / 2, 0, 0] });
      k.cyl(0.55, 0.55, 0.14, [0, 0, 0.07], of('plain', 0xfff3d2, { r: 0.5 }), { seg: 28, rot: [-PI / 2, 0, 0] });
      for (let i = 0; i < 8; i++) k.in([0, 0, 0], [0, 0, (i / 8) * PI * 2], () => k.shape([[0.05, 0], [0.48, -0.15], [0.5, 0], [0.48, 0.15]], 0.16, [0, 0, 0], of('plain', slice, { r: 0.35 })));
    });
  };

const popcorn: Prop = (k) => {
  // a red and white striped bowl of card
  const red = new THREE.Color(0xc8322c);
  k.lathe([[0, 0], [1.35, 0], [1.4, 0.04], [2.45, 1.8], [2.52, 1.86], [2.44, 1.9], [2.3, 1.75], [1.3, 0.2], [0, 0.16]], [0, 0, 0], of('plain', 0xfaf4e8, { r: 0.55 }), { seg: 72, paint: (p, _n, c) => { if (Math.sin(Math.atan2(p.z, p.x) * 12) > 0) c.copy(red); } });
  const R = dice(31);
  for (let i = 0; i < 64; i++) {
    const q = 2.2 * Math.sqrt((i + 0.5) / 64);
    const a = i * 2.39996;
    const y = 1.62 + 0.72 * (1 - (q / 2.3) ** 2) + R() * 0.12;
    const c = [0xfff4d8, 0xfbe9b8, 0xf6d894, 0xfff9ea][i % 4];
    for (let j = 0; j < 3; j++) k.ico(0.2 + R() * 0.09, [Math.cos(a) * q + (R() - 0.5) * 0.3, y + (R() - 0.5) * 0.24, Math.sin(a) * q + (R() - 0.5) * 0.3], of('snow', c), { rot: [R() * 6, R() * 6, 0], detail: 1 });
  }
  for (const [x, z] of [[3.0, 0.7], [2.7, -1.4]]) for (let j = 0; j < 3; j++) k.ico(0.22, [x + (j - 1) * 0.15, 0.2, z + (j % 2) * 0.16], of('snow', 0xfff4d8), { rot: [j, j * 2, 0] });
};

const phone: Prop = (k) => {
  k.box([6.1, 0.32, 3.05], [0, 0.16, 0], of('enamel', 0x2a3a52, { r: 0.3, m: 0.3 }), { edge: 0.12 });
  k.box([6.14, 0.12, 3.09], [0, 0.17, 0], steel, { edge: 0.05 });
  k.box([1.7, 0.1, 1.6], [2.0, 0.35, -0.55], of('enamel', 0x1c2636, { r: 0.12, m: 0.2 }), { edge: 0.04 });
  for (const [x, z] of [[1.62, -0.92], [2.38, -0.92], [1.62, -0.18]]) {
    k.cyl(0.3, 0.3, 0.12, [x, 0.38, z], steel, { seg: 22 });
    k.cyl(0.21, 0.21, 0.02, [x, 0.495, z], of('glass', 0x101a30, { r: 0.05 }), { seg: 20 });
  }
  k.cyl(0.12, 0.12, 0.03, [2.38, 0.4, -0.18], of('neon', 0xfff0d0, { g: 0.3 }), { seg: 12 });
};

const headphones =
  (c: number, lights: number | null): Prop =>
  (k) => {
    const B = of('plain', c, { r: 0.42 });
    const pad = of('cloth', 0x22242c);
    for (const s of [-1, 1])
      k.in([s * 1.75, 0.72, 0.9], [PI / 2 - 0.12, s * 0.12, 0], () => {
        k.cyl(1.15, 1.05, 0.34, [0, 0.1, 0], B, { seg: 32 });
        k.ring(0.84, 0.3, [0, -0.02, 0], pad, { seg: 30, tube: 12, scale: [1, 0.9, 1] });
        k.cyl(0.8, 0.8, 0.05, [0, 0.44, 0], lights === null ? chrome : of('neon', lights, { g: 0.35 }), { seg: 30 });
        k.cyl(0.62, 0.62, 0.05, [0, 0.47, 0], of('plain', new THREE.Color(c).multiplyScalar(0.7).getHex(), { r: 0.35 }), { seg: 30 });
      });
    // the band lies back on the table
    const arc: V3[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * PI;
      arc.push([Math.cos(a) * 1.95, 0.72 - Math.sin(a) * 0.36, 0.9 - Math.sin(a) * 3.0]);
    }
    k.loft(arc.map(([x, y, z], i) => {
      const w = i < 2 || i > 12 ? 0.16 : 0.34;
      const n = Math.cos((i / 14) * PI);
      const m = -Math.sin((i / 14) * PI);
      return ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as [number, number][]).map(([u, v]) => [x + n * 0.09 * u, y + w * v, z + m * 0.09 * u] as V3);
    }), B, { closed: true, flip: true, flat: true });
    k.tube(arc.slice(3, 12).map(([x, y, z]) => [x * 0.93, y, 0.9 + (z - 0.9) * 0.94] as V3), 0.2, pad, { seg: 10, res: 30 });
  };

const camera: Prop = (k) => {
  const L = of('cloth', 0x5a3420);
  k.box([3.6, 1.7, 1.2], [0, 0.95, 0], L, { edge: 0.12 });
  k.box([3.62, 0.42, 1.22], [0, 1.95, 0], chrome, { edge: 0.12 });
  k.box([3.62, 0.24, 1.22], [0, 0.14, 0], chrome, { edge: 0.08 });
  k.in([0.2, 1.0, 0.6], [PI / 2, 0, 0], () => {
    k.cyl(0.86, 0.92, 0.35, [0, 0, 0], chrome, { seg: 34 });
    k.cyl(0.78, 0.8, 0.4, [0, 0.35, 0], of('plain', 0x1c1c20, { r: 0.4 }), { seg: 34 });
    k.ring(0.68, 0.09, [0, 0.76, 0], chrome, { seg: 34 });
    k.ball(0.62, [0, 0.62, 0], of('glass', 0x1a2440, { r: 0.04 }), { scale: [1, 0.3, 1], seg: 24 });
  });
  k.box([1.0, 0.3, 0.7], [0.2, 2.28, 0], chrome, { edge: 0.08 });
  k.cyl(0.3, 0.32, 0.2, [-1.25, 2.14, 0], chrome, { seg: 20 });
  k.cyl(0.24, 0.24, 0.24, [1.3, 2.14, 0], steel, { seg: 20 });
  k.box([0.7, 0.36, 0.05], [1.2, 1.9, 0.62], of('glass', 0x2a3450, { r: 0.05 }), { edge: 0 });
  k.tube([[-1.8, 1.7, 0], [-2.6, 0.9, -0.4], [-2.4, 0.1, -1.4], [-0.6, 0.08, -2.0], [1.6, 0.08, -1.9], [2.6, 0.2, -1.0], [2.2, 1.0, -0.2], [1.8, 1.7, 0]], 0.09, L, { seg: 8, res: 60, scale: [1, 1, 1] });
};

const succulent: Prop = (k) => {
  k.lathe([[0, 0], [1.15, 0], [1.25, 0.08], [1.5, 1.6], [1.55, 1.72], [1.42, 1.72], [1.34, 1.45], [0, 1.42]], [0, 0, 0], of('stone', 0xb9b4ac), { seg: 32 });
  const R = dice(9);
  for (let ring = 0; ring < 5; ring++) {
    const n = 11 - ring * 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + ring * 0.5;
      const lean = 1.15 - ring * 0.24;
      const len = 1.15 - ring * 0.13;
      k.in([Math.cos(a) * 0.2, 1.5 + ring * 0.16, Math.sin(a) * 0.2], [0, -a, 0], () =>
        k.ball(0.5, [Math.sin(lean) * len * 0.7, Math.cos(lean) * len * 0.75, 0], of('enamel', [0x5a9a86, 0x68a890, 0x78b498, 0x8cc0a0, 0xa8cfac][ring], { r: 0.45, m: 0 }), { scale: [0.3, len, 0.52], rot: [0, 0, -lean], seg: 10, paint: (p, _n, c) => { if (Math.hypot(p.x, p.z) > 1.05 + R() * 0.04) c.lerp(new THREE.Color(0xd8788a), 0.45); } }),
      );
    }
  }
};

// ---------- the terrace ----------

const shell = (k: Kit, pos: V3, yaw: number, s: number, c: number, c2: number) =>
  k.in(pos, [-0.16, yaw, 0], () => {
    const n = 11;
    const rows: V3[][] = [];
    for (let i = 0; i <= 7; i++) {
      const q = i / 7;
      const row: V3[] = [];
      for (let j = 0; j <= n * 4; j++) {
        const a = (j / (n * 4) - 0.5) * 2.5;
        const rib = 0.05 * Math.cos((j / 4) * PI * 2) * q;
        const len = q * (1 + rib + 0.03 * Math.cos((j / 4) * PI * 2));
        row.push([Math.sin(a) * len, 0.42 * Math.sin(Math.min(1, q * 1.02) * PI * 0.62) * Math.cos(a * 0.6) + rib, -Math.cos(a) * len + 0.4]);
      }
      rows.push(row);
    }
    const A = new THREE.Color(c2);
    k.loft(rows, of('enamel', c, { r: 0.42, m: 0 }), { paint: (p, _n, out) => out.lerp(A, 0.5 + 0.5 * Math.sin(Math.hypot(p.x - pos[0], p.z - pos[2]) * 9)) });
    k.box([0.6, 0.12, 0.2], [0, 0.06, 0.46], of('enamel', c, { r: 0.42, m: 0 }), { edge: 0.05 });
  }, s);
const shells: Prop = (k) => {
  shell(k, [-0.7, 0.05, -0.4], 0.5, 1.15, 0xf4b8a0, 0xfdeee0);
  shell(k, [0.95, 0.05, 0.35], -0.7, 0.85, 0xf6e2b4, 0xd89a6a);
  // a starfish
  k.in([-0.5, 0, 1.15], [0, 0.4, 0], () => {
    const S = of('sand', 0xe07a4a);
    for (let i = 0; i < 5; i++)
      k.in([0, 0, 0], [0, (i / 5) * PI * 2, 0], () => {
        k.rod([0, 0.14, 0], [0.98, 0.06, 0], 0.24, S, { r2: 0.07, seg: 10, scale: [1, 1, 1] });
        for (let j = 1; j < 6; j++) k.ball(0.045, [j * 0.16, 0.36 - j * 0.045, 0], of('plain', 0xffd8b0, { r: 0.7 }), { seg: 6 });
      });
  });
  // a turned snail shell
  k.in([0.7, 0.36, -1.15], [0, 0.6, 0], () => {
    for (let i = 0; i < 34; i++) {
      const a = i * 0.5;
      const q = 0.42 * Math.exp(-i * 0.062);
      k.ball(q * 0.72, [Math.cos(a) * q * 0.75, i * 0.034 - 0.02, Math.sin(a) * q * 0.75], of('enamel', i % 5 === 0 ? 0xb8744a : 0xf2dcc0, { r: 0.35, m: 0 }), { seg: 10 });
    }
  });
};

const strawHat: Prop = (k) => {
  const S = of('knit', 0xe6c884);
  const loc = (p: THREE.Vector3): V3 => [Math.atan2(p.z, p.x) * 16, Math.hypot(p.x, p.z) * 5 + p.y * 5, 0];
  const pts: [number, number][] = [[0, 2.02], [0.7, 2.06], [1.25, 1.95], [1.5, 1.6], [1.6, 0.6], [1.68, 0.3], [2.2, 0.2], [2.7, 0.14], [2.95, 0.22], [2.96, 0.17], [2.7, 0.07], [1.7, 0.1]];
  k.lathe(pts.reverse(), [0, 0, 0], S, { seg: 60, loc });
  k.lathe([[1.62, 0.36], [1.655, 0.36], [1.64, 0.86], [1.6, 0.86]], [0, 0, 0], of('cloth', 0x1f7f95), { seg: 48 });
  k.in([1.62, 0.6, 0.35], [0, -0.2, 0], () => {
    for (const s of [-1, 1]) k.ball(0.32, [0.06, 0, s * 0.3], of('cloth', 0x1f7f95), { scale: [0.3, 0.7, 1.1], seg: 12 });
    k.ball(0.14, [0.1, 0, 0], of('cloth', 0x1f7f95), { seg: 10 });
  });
};

const lemon = (k: Kit, pos: V3, rot: V3) => {
  k.ball(0.62, pos, of('enamel', 0xf6d02e, { r: 0.45, m: 0 }), { scale: [1.28, 1, 1], rot, seg: 20 });
  k.ball(0.16, [pos[0] + Math.cos(rot[1]) * 0.78, pos[1], pos[2] - Math.sin(rot[1]) * 0.78], of('enamel', 0xf0c828, { r: 0.45, m: 0 }), { seg: 10 });
};
const lemonadeJug: Prop = (k, g) => {
  g.lathe([[0, 0.05], [1.2, 0.05], [1.3, 0], [1.42, 0.15], [1.5, 1.6], [1.25, 3.0], [1.12, 3.7], [1.3, 4.3], [1.36, 4.34]], [0, 0, 0], GLASS, { seg: 40 });
  g.tube([[-1.15, 3.8, 0], [-2.1, 3.7, 0], [-2.35, 2.6, 0], [-1.9, 1.5, 0], [-1.45, 1.3, 0]], 0.13, GLASS, { seg: 10, res: 24 });
  k.lathe([[0, 0.12], [1.3, 0.12], [1.4, 1.6], [1.2, 2.8], [0, 2.8]], [0, 0, 0], of('enamel', 0xf8e79a, { r: 0.12, m: 0, g: 0.02 }), { seg: 36 });
  for (const [x, z, a] of [[0.35, 0.3, 0.2], [-0.45, 0.1, 1.4], [0.1, -0.5, 2.5]] as V3[]) {
    k.cyl(0.55, 0.55, 0.1, [x, 2.78, z], of('plain', 0xf6d02e, { r: 0.4 }), { seg: 24, rot: [0.16, a, 0.1] });
    k.cyl(0.47, 0.47, 0.03, [x, 2.87, z], of('plain', 0xfff6cc, { r: 0.4 }), { seg: 24, rot: [0.16, a, 0.1] });
  }
  k.ball(0.35, [0.5, 2.95, -0.25], of('leaf', 0x4fa04a), { scale: [1.4, 0.2, 0.7], rot: [0, 0.5, 0.2] });
  k.ball(0.35, [0.65, 3.05, 0.2], of('leaf', 0x5fb050), { scale: [1.4, 0.2, 0.7], rot: [0, -0.6, 0.35] });
  lemon(k, [2.4, 0.62, 0.9], [0, 0.5, 0]);
  lemon(k, [1.85, 0.62, 2.0], [0, 1.9, 0]);
};

const sunglasses: Prop = (k) => {
  const F = of('enamel', 0xe8543f, { r: 0.16, m: 0.02 });
  k.in([0, 0.1, 0], [-0.1, 0, 0], () => {
    for (const s of [-1, 1]) {
      k.in([s * 1.08, 0.72, 0.9], [0, s * -0.1, 0], () => {
        k.ring(0.82, 0.13, [0, 0, 0], F, { rot: [PI / 2, 0, 0], seg: 34, tube: 10, scale: [1.08, 1, 0.9] });
        k.ball(0.8, [0, 0, -0.02], of('glass', 0x1f2c3a, { r: 0.04 }), { scale: [1.08, 0.9, 0.12], seg: 26 });
      });
      k.tube([[s * 1.95, 0.95, 0.82], [s * 2.05, 0.9, 0.2], [s * 1.95, 0.7, -2.0], [s * 1.8, 0.15, -2.9]], 0.1, F, { seg: 8, res: 24 });
    }
    k.tube([[-0.32, 0.9, 0.95], [0, 1.02, 1.02], [0.32, 0.9, 0.95]], 0.1, F, { seg: 8 });
  });
};

const coconut: Prop = (k) => {
  const H = of('leaf', 0x5a3a22);
  k.lathe([[0, 0], [0.6, 0], [1.2, 0.35], [1.55, 1.1], [1.48, 1.8], [1.38, 1.98], [1.26, 1.9], [1.3, 1.6], [0, 1.6]], [0, 0, 0], H, { seg: 30, loc: (p) => [p.x, p.y * 3, p.z] });
  k.ring(1.33, 0.1, [0, 1.95, 0], of('plain', 0xfffaf0, { r: 0.6 }), { seg: 34 });
  k.cyl(1.27, 1.27, 0.03, [0, 1.78, 0], of('enamel', 0xfff6ea, { r: 0.2, m: 0 }), { seg: 34 });
  // the little umbrella
  k.in([0.45, 1.7, -0.2], [0.1, 0, -0.35], () => {
    k.rod([0, 0, 0], [0, 2.5, 0], 0.04, of('wood', 0xe8c890), { seg: 6 });
    const cols = [new THREE.Color(0xf05a7a), new THREE.Color(0xffd84a)];
    for (let i = 0; i < 12; i++) for (const s of [1, -1]) k.add(new THREE.ConeGeometry(1.25, 0.62, 2, 1, true, (i / 12) * PI * 2, PI / 6).scale(1, s, 1), [0, 2.3, 0], of('plain', cols[i % 2].getHex(), { r: 0.7 }), s < 0 ? { rot: [0, 0, 0], scale: [0.99, -0.99, 0.99] } : {});
  });
  k.rod([-0.6, 1.3, 0.3], [-1.15, 4.0, 0.55], 0.09, of('plain', 0x35b8a8, { r: 0.4 }), { seg: 10 });
  // a hibiscus on the rim
  k.in([-0.1, 1.95, 1.3], [0.7, 0, 0], () => {
    for (let i = 0; i < 5; i++) k.ball(0.4, [Math.cos((i / 5) * PI * 2) * 0.36, 0.08, Math.sin((i / 5) * PI * 2) * 0.36], of('plain', 0xe8386a, { r: 0.6 }), { scale: [1.1, 0.2, 0.8], rot: [0, (-i / 5) * PI * 2, 0.2], seg: 12 });
    k.rod([0, 0.08, 0], [0.1, 0.6, 0.1], 0.05, of('plain', 0xffd84a, { r: 0.6 }));
  });
};

const sunscreen: Prop = (k) => {
  const B = of('enamel', 0xf39a2a, { r: 0.25, m: 0 });
  const r = (w: number, d: number, y: number): V3[] => Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * PI * 2) * w, y, Math.sin((i / 28) * PI * 2) * d] as V3);
  k.loft([r(0.92, 0.6, 0.02), r(1.0, 0.66, 0.12), r(1.02, 0.66, 2.3), r(0.92, 0.6, 2.75), r(0.5, 0.4, 3.0)], B, { closed: true, flip: true, caps: true });
  k.cyl(0.42, 0.46, 0.75, [0, 3.0, 0], of('plain', 0xfaf4e8, { r: 0.4 }), { seg: 24 });
  k.in([0, 1.4, 0.665], [0, 0, 0], () => {
    k.cyl(0.36, 0.36, 0.02, [0, 0, 0], of('plain', 0xfff2c0, { r: 0.5 }), { rot: [PI / 2, 0, 0], seg: 24 });
    for (let i = 0; i < 10; i++) k.box([0.07, 0.2, 0.02], [Math.sin((i / 10) * PI * 2) * 0.52, Math.cos((i / 10) * PI * 2) * 0.52, 0.0], of('plain', 0xfff2c0, { r: 0.5 }), { rot: [0, 0, (-i / 10) * PI * 2], edge: 0 });
  });
};

// ---------- the hut ----------

const lantern: Prop = (k, g) => {
  const M = of('metal', 0x5a5550, { r: 0.42 });
  k.box([2.3, 0.22, 2.3], [0, 0.11, 0], M, { edge: 0.05 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box([0.13, 3.0, 0.13], [x * 0.98, 1.7, z * 0.98], M);
  k.box([2.3, 0.16, 2.3], [0, 3.24, 0], M, { edge: 0.05 });
  const roof = new THREE.ConeGeometry(1.62, 0.95, 4).toNonIndexed().rotateY(PI / 4).translate(0, 0.47, 0);
  roof.computeVertexNormals();
  k.add(roof, [0, 3.3, 0], M);
  k.cyl(0.22, 0.3, 0.3, [0, 4.05, 0], M, { seg: 12 });
  k.ring(0.42, 0.06, [0, 4.5, 0], M, { rot: [PI / 2, 0.4, 0], seg: 24 });
  g.box([1.86, 2.8, 1.86], [0, 1.75, 0], GLASS, { edge: 0 });
  k.cyl(0.62, 0.64, 1.25, [0, 0.22, 0], of('plain', 0xf8ecd0, { r: 0.6, g: 0.03 }), { seg: 26 });
  k.lathe([[0, 0], [0.1, 0.02], [0.17, 0.2], [0.1, 0.45], [0, 0.6]], [0, 1.52, 0], of('neon', 0xffb040, { g: 1 }), { seg: 12, scale: [1, 1.15, 1] });
};

const gingerbread: Prop = (k) => {
  const W = of('wood', 0x9a6a40, { r: 0.45 });
  k.cyl(2.5, 2.5, 0.2, [0, 0, 0], W, { seg: 44, loc: (p) => [p.x * 0.6, p.z * 0.6, 0.3] });
  k.ring(2.5, 0.1, [0, 0.1, 0], of('wood', 0x5a3820), { seg: 44 });
  const G = of('sand', 0xa8622c);
  const ice = of('snow', 0xfffaf2);
  const heart = (x: number, z: number, a: number, s: number) =>
    k.in([x, 0.28, z], [-PI / 2, 0, a], () => {
      const h: [number, number][] = [];
      for (let i = 0; i < 26; i++) {
        const u = (i / 26) * PI * 2;
        h.push([Math.sin(u) ** 3 * 0.92, (13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u)) / 16]);
      }
      k.shape(h, 0.18, [0, 0, 0], G, { bevel: 0.05 });
      for (let i = 0; i < 26; i++) k.ball(0.06, [h[i][0] * 0.8, h[i][1] * 0.8, 0.1], ice, { seg: 6 });
    }, s);
  heart(-0.9, -0.7, 0.3, 1);
  heart(1.0, -0.9, -0.5, 0.85);
  const man = (x: number, z: number, a: number) =>
    k.in([x, 0.28, z], [-PI / 2, 0, a], () => {
      k.cyl(0.42, 0.42, 0.18, [0, 0.85, -0.09], G, { rot: [PI / 2, 0, 0], seg: 22 });
      k.capsule(0.36, 0.6, [0, 0.1, 0], G, { scale: [1, 1, 0.28] });
      for (const s of [-1, 1]) {
        k.capsule(0.2, 0.5, [s * 0.5, 0.36, 0], G, { scale: [1, 1, 0.48], rot: [0, 0, s * 1.15] });
        k.capsule(0.22, 0.5, [s * 0.26, -0.6, 0], G, { scale: [1, 1, 0.44], rot: [0, 0, s * 0.3] });
        k.ball(0.055, [s * 0.14, 0.95, 0.1], ice, { seg: 6 });
      }
      for (const y of [0.35, 0.08, -0.18]) k.ball(0.075, [0, y, 0.12], of('enamel', 0xc8322c, { r: 0.3 }), { seg: 8 });
      k.tube([[-0.16, 0.78, 0.09], [0, 0.7, 0.1], [0.16, 0.78, 0.09]], 0.03, ice, { seg: 5 });
    });
  man(0.35, 0.95, 0.35);
  // a star with sugar
  k.in([-1.25, 0.26, 0.95], [-PI / 2, 0, 0.2], () => {
    const s: [number, number][] = Array.from({ length: 12 }, (_, i) => [Math.sin((i / 12) * PI * 2) * (i % 2 ? 0.42 : 0.78), Math.cos((i / 12) * PI * 2) * (i % 2 ? 0.42 : 0.78)]);
    k.shape(s, 0.16, [0, 0, 0], G, { bevel: 0.05 });
    k.shape(s.map(([x, y]) => [x * 0.7, y * 0.7]), 0.05, [0, 0, 0.1], ice, { bevel: 0.02 });
  });
};

const mittens: Prop = (k) => {
  const mitt = (x: number, z: number, a: number, side: number, y: number) =>
    k.in([x, y, z], [0, a, 0], () => {
      const red = of('knit', 0xb82f36);
      const loc = (p: THREE.Vector3): V3 => [p.x * 6, p.z * 5, 0];
      const white = new THREE.Color(0xf6f0e6);
      const nordic = (p: THREE.Vector3, _n: THREE.Vector3, c: THREE.Color) => {
        // worked out in the mitten's own frame
        const dx = (p.x - x) * Math.cos(a) - (p.z - z) * Math.sin(a);
        const dz = (p.x - x) * Math.sin(a) + (p.z - z) * Math.cos(a);
        const st = (v: number) => Math.floor(v / 0.15);
        const d = Math.abs(st(dx)) + Math.abs(st(dz + 0.35));
        if ((d % 4 === 0 && d < 9) || (dz > 1.02 && dz < 1.2)) c.copy(white);
      };
      k.ball(1, [0, 0.34, -0.1], red, { scale: [1.0, 0.36, 1.55], seg: 40, loc, paint: nordic });
      k.capsule(0.3, 0.6, [side * 0.98, 0.28, 0.15], red, { rot: [PI / 2, side * -0.5, 0], scale: [1, 1, 0.85], loc });
      k.box([1.5, 0.6, 0.85], [0, 0.32, 1.65], of('knit', 0xf6f0e6), { edge: 0.2, loc: (p) => [p.x * 7, p.z * 7, 0] });
    });
  mitt(-1.1, 0.1, 0.35, 1, 0);
  mitt(1.05, 0.0, -0.5, -1, 0.08);
};

const cones: Prop = (k) => {
  const pine = (x: number, z: number, a: number, s: number) =>
    k.in([x, 0.62 * s, z], [PI / 2 - 0.12, 0, a], () => {
      const W = of('wood', 0x7a5030);
      k.ball(0.45, [0, 0, 0], W, { scale: [1, 1.7, 1], seg: 12 });
      for (let i = 0; i < 74; i++) {
        const q = i / 74;
        const b = i * 2.39996;
        const y = -0.85 + q * 1.75;
        const r = 0.62 * Math.sin(Math.min(1, 0.22 + q * 0.95) * PI * 0.86 + 0.1) ** 0.8;
        k.ball(0.2, [Math.cos(b) * r * 0.86, y, Math.sin(b) * r * 0.86], W, { scale: [1.15, 0.24, 0.85], rot: [0, -b, 0.5], seg: 7, paint: (_p, _n, c) => c.multiplyScalar(0.85 + 0.4 * ((i * 7) % 5) * 0.2) });
      }
    }, s);
  pine(-1.0, 0.7, 0.5, 1.1);
  pine(1.1, 1.0, -0.8, 0.9);
  const N = of('leaf', 0x2f6a48);
  const twig = (a: V3, b: V3) => {
    k.rod(a, b, 0.08, of('wood', 0x5a3c24), { r2: 0.05 });
    for (let i = 0; i < 40; i++) {
      const q = i / 40;
      const p: V3 = [a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q];
      const dir = Math.atan2(b[2] - a[2], b[0] - a[0]);
      for (const s of [-1, 1]) {
        const t = dir + s * (0.75 + 0.1 * Math.sin(i));
        k.rod(p, [p[0] + Math.cos(t) * 0.62, p[1] + 0.12 + 0.12 * Math.sin(i * 1.7), p[2] + Math.sin(t) * 0.62], 0.032, N, { seg: 4, r2: 0.012 });
      }
    }
  };
  twig([-2.6, 0.12, -0.2], [1.9, 0.3, -1.5]);
  twig([-0.8, 0.14, -0.7], [2.5, 0.22, -0.2]);
  for (const [x, z] of [[-0.4, -0.55], [-0.05, -0.8], [0.2, -0.45]]) k.ball(0.17, [x, 0.42, z], of('enamel', 0xd0252c, { r: 0.2, m: 0 }), { seg: 12 });
};

const fondue: Prop = (k) => {
  const E = of('enamel', 0xc23a2e, { r: 0.2, m: 0.06 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2 + 0.4;
    k.tube([[Math.cos(a) * 1.7, 0.05, Math.sin(a) * 1.7], [Math.cos(a) * 1.5, 0.9, Math.sin(a) * 1.5], [Math.cos(a) * 1.55, 1.65, Math.sin(a) * 1.55]], 0.08, brass, { seg: 8 });
  }
  k.ring(1.6, 0.08, [0, 1.6, 0], brass, { seg: 40 });
  k.ring(1.5, 0.05, [0, 0.5, 0], brass, { seg: 40 });
  k.cyl(0.55, 0.6, 0.5, [0, 0.02, 0], brass, { seg: 24 });
  k.cone(0.2, 0.55, [0, 0.55, 0], of('neon', 0xffa040, { g: 0.8 }), { seg: 10 });
  k.lathe([[0, 1.55], [1.2, 1.55], [1.75, 1.95], [2.0, 2.7], [2.02, 3.05], [2.1, 3.12], [1.98, 3.15], [1.88, 3.0], [1.85, 2.6], [0, 2.5]], [0, 0, 0], E, { seg: 44 });
  k.cyl(1.86, 1.84, 0.06, [0, 2.78, 0], of('enamel', 0xf6d06a, { r: 0.3, m: 0 }), { seg: 40 });
  k.rod([1.9, 2.8, 0.4], [3.7, 3.25, 0.8], 0.17, of('wood', 0x5a3820), { seg: 12, r2: 0.13 });
  // two long forks with bread
  for (const [a, x] of [[2.4, 0.5], [3.3, -0.3]]) {
    const d: V3 = [Math.cos(a), 0, Math.sin(a)];
    k.rod([d[0] * 0.4, 2.6, d[2] * 0.4], [d[0] * 3.1, 3.95, d[2] * 3.1], 0.045, chrome);
    k.rod([d[0] * 2.5, 3.65, d[2] * 2.5], [d[0] * 3.5, 4.15, d[2] * 3.5], 0.1, of('wood', 0x3a2418), { seg: 10 });
    k.box([0.5, 0.42, 0.5], [d[0] * 0.75, 2.92, d[2] * 0.75 + x * 0.1], of('sand', 0xd8a050), { rot: [0.3, a, 0.2], edge: 0.08 });
  }
};

const snowGlobe: Prop = (k, g) => {
  k.lathe([[0, 0], [1.5, 0], [1.56, 0.1], [1.5, 0.35], [1.28, 0.8], [1.24, 1.0], [0, 1.0]], [0, 0, 0], of('wood', 0x6a3a22, { r: 0.35 }), { seg: 36 });
  k.ring(1.27, 0.06, [0, 0.98, 0], brass, { seg: 36 });
  g.ball(1.55, [0, 2.25, 0], GLASS, { seg: 32 });
  k.lathe([[1.2, 0], [1.15, 0.06], [0.6, 0.28], [0, 0.34]], [0, 1.02, 0], of('snow', 0xf6fafe), { seg: 30 });
  k.box([0.62, 0.5, 0.5], [0.2, 1.55, 0.1], of('planks', 0x9a5a34), { rot: [0, 0.4, 0], grain: 4 });
  k.in([0.2, 1.8, 0.1], [0, 0.4, 0], () => k.shape([[-0.45, 0], [0.45, 0], [0, 0.4]], 0.66, [0, 0, 0], of('snow', 0xf6fafe), { bevel: 0.03 }));
  k.box([0.14, 0.16, 0.02], [0.3, 1.55, 0.36], of('neon', 0xffc060, { g: 0.7 }), { rot: [0, 0.4, 0], edge: 0 });
  for (const [x, z, s] of [[-0.55, 0.15, 1], [-0.3, -0.5, 0.8], [0.7, -0.4, 0.7]]) for (let i = 0; i < 3; i++) k.cone((0.36 - i * 0.08) * s, 0.45 * s, [x, 1.22 + i * 0.26 * s, z], of('leaf', 0x2f6a48), { seg: 10, paint: (_p, n, c) => { if (n.y > 0.45) c.lerp(new THREE.Color(0xf6fafe), 0.35); } });
  const R = dice(4);
  for (let i = 0; i < 26; i++) {
    const a = R() * 6.28;
    const q = R() * 1.2;
    k.ico(0.035, [Math.cos(a) * q, 1.7 + R() * 1.7 * (1 - q / 2), Math.sin(a) * q], of('snow', 0xffffff), { detail: 0 });
  }
};

// ---------- the workshop ----------

const soda: Prop = (k) => {
  const A = new THREE.Color(0x36e0d0);
  k.lathe([[0, 0.1], [0.62, 0.02], [0.7, 0.04], [0.86, 0.3], ...Array.from({ length: 23 }, (_, i) => [0.86, 0.4 + i * 0.1] as [number, number]), [0.86, 2.7], [0.72, 2.95], [0.7, 3.02], [0.66, 2.98], [0.64, 2.9], [0, 2.9]], [0, 0, 0], of('metal', 0x5a2ad0, { r: 0.25, m: 0.8 }), {
    seg: 40,
    paint: (p, _n, c) => {
      if (p.y > 2.74 || p.y < 0.25) c.setHex(0xd8dde4);
      else if (Math.abs(p.y - 1.5 - 0.35 * Math.sin(Math.atan2(p.z, p.x) * 2)) < 0.3) c.copy(A);
    },
  });
  k.ball(0.2, [0.1, 2.95, 0], chrome, { scale: [1.5, 0.15, 0.8], seg: 12 });
  k.ball(0.22, [-0.32, 2.9, 0], of('plain', 0x14141a), { scale: [1, 0.12, 0.7], seg: 12 });
};

const robot: Prop = (k) => {
  const W = of('enamel', 0xf0f3f8, { r: 0.2, m: 0.05 });
  const D = of('plain', 0x2a2d3a, { r: 0.4 });
  const G = (c: number, g = 0.4) => of('neon', c, { g });
  for (const s of [-1, 1]) {
    k.box([0.5, 0.36, 0.85], [s * 0.42, 0.18, 0.08], D, { edge: 0.1 });
    k.cyl(0.17, 0.17, 0.4, [s * 0.42, 0.3, 0], steel, { seg: 14 });
    k.ball(0.24, [s * 1.02, 1.55, 0], D, { seg: 14 });
    k.capsule(0.16, 0.55, [s * 1.16, 1.12, 0.12], W, { rot: [-0.3, 0, s * 0.15] });
    k.ball(0.2, [s * 1.2, 0.72, 0.25], D, { seg: 12 });
  }
  k.box([1.6, 1.25, 1.1], [0, 1.25, 0], W, { edge: 0.22 });
  k.cyl(0.26, 0.26, 0.04, [0, 1.25, 0.55], G(0x36e0d0), { rot: [PI / 2, 0, 0], seg: 20 });
  k.cyl(0.3, 0.34, 0.22, [0, 1.86, 0], D, { seg: 18 });
  k.box([1.75, 1.15, 1.25], [0, 2.6, 0.03], W, { edge: 0.3 });
  k.box([1.4, 0.72, 0.1], [0, 2.62, 0.64], of('glass', 0x10121c, { r: 0.05 }), { edge: 0.04 });
  for (const s of [-1, 1]) {
    k.capsule(0.09, 0.16, [s * 0.32, 2.65, 0.7], G(0x4ff0e0, 0.6), { seg: 10 });
    k.cyl(0.24, 0.24, 0.16, [s * 0.86, 2.6, 0.03], G(0xff4fc0, 0.35), { rot: [0, 0, (-s * PI) / 2], seg: 18 });
  }
  k.rod([0, 3.15, 0], [0, 3.6, 0], 0.04, steel);
  k.ball(0.12, [0, 3.68, 0], G(0xff4fc0), { seg: 12 });
};

const noodles: Prop = (k) => {
  const red = new THREE.Color(0xe04a34);
  k.lathe([[0, 0], [1.25, 0], [1.3, 0.05], [1.42, 0.5], [1.43, 0.55], [1.79, 1.85], [1.8, 1.9], [1.95, 2.4], [2.05, 2.46], [2.02, 2.56], [1.9, 2.5], [1.82, 2.2], [0, 2.0]], [0, 0, 0], of('plain', 0xfaf6ee, { r: 0.5 }), { seg: 60, paint: (p, _n, c) => { if (p.y > 0.52 && p.y < 1.87 && Math.hypot(p.x, p.z) > 1.38) c.copy(red); } });
  k.cyl(1.82, 1.8, 0.05, [0, 2.1, 0], of('water', 0xb8682a, { r: 0.12 }), { seg: 40, loc: () => [1, 0, 0] });
  const R = dice(8);
  const N = of('plain', 0xf4d27a, { r: 0.45 });
  for (let i = 0; i < 26; i++) {
    const a = R() * 6.28;
    const b = a + 1.4 + R() * 2;
    const q = 0.7 + R() * 0.9;
    k.tube([[Math.cos(a) * q, 2.1, Math.sin(a) * q], [Math.cos((a + b) / 2) * q * 0.7, 2.28 + R() * 0.22, Math.sin((a + b) / 2) * q * 0.7], [Math.cos(b) * q, 2.12, Math.sin(b) * q]], 0.075, N, { seg: 6, res: 12 });
  }
  // half an egg, spring onions, a slice of naruto
  k.ball(0.55, [0.75, 2.2, 0.35], of('plain', 0xfffaf0, { r: 0.35 }), { scale: [1.2, 0.5, 0.9], rot: [0, 0.6, 0.15], seg: 20 });
  k.ball(0.28, [0.76, 2.42, 0.36], of('plain', 0xf39a1c, { r: 0.35 }), { scale: [1.05, 0.4, 1], seg: 14 });
  k.cyl(0.45, 0.45, 0.1, [-0.75, 2.26, 0.55], of('plain', 0xfff4f4, { r: 0.5 }), { seg: 20, rot: [0.2, 0, 0.1] });
  k.ring(0.2, 0.05, [-0.75, 2.37, 0.56], of('plain', 0xf06a9a, { r: 0.5 }), { seg: 18, rot: [0.2, 0, 0.1], arc: 5 });
  for (let i = 0; i < 9; i++) k.ring(0.1, 0.035, [(R() - 0.5) * 2, 2.38, -0.3 - R() * 0.9], of('plain', 0x5fae3a, { r: 0.5 }), { seg: 10, rot: [R(), R(), 0] });
  for (const d of [0, 0.22]) k.rod([-1.9 - d * 0.4, 2.62, -1.2 + d], [2.5, 2.95 + d * 0.3, -0.1 + d * 2], 0.085, of('wood', 0x8a2a24, { r: 0.35 }), { seg: 8, r2: 0.06 });
};

const pad: Prop = (k) => {
  const W = of('plain', 0x4a3f78, { r: 0.42 });
  k.in([0, 0.55, 0], [-0.12, 0, 0], () => {
    k.box([3.4, 0.7, 1.9], [0, 0, -0.15], W, { edge: 0.3 });
    for (const s of [-1, 1]) {
      k.capsule(0.62, 1.1, [s * 1.75, -0.06, 0.55], W, { rot: [PI / 2 - 0.2, 0, 0], scale: [1, 1, 0.72], seg: 20 });
      k.cyl(0.42, 0.46, 0.2, [s * 0.72, 0.34, 0.45], of('plain', 0x14141c), { seg: 24 });
      k.cyl(0.33, 0.24, 0.3, [s * 0.72, 0.5, 0.45], of('plain', 0x1c1c26, { r: 0.6 }), { seg: 24 });
      k.ring(0.44, 0.04, [s * 0.72, 0.4, 0.45], of('neon', s < 0 ? 0x36e0d0 : 0xff4fc0, { g: 0.4 }), { seg: 26 });
      k.box([1.0, 0.26, 0.3], [s * 1.35, 0.22, -1.08], of('plain', 0x14141c, { r: 0.4 }), { edge: 0.1 });
    }
    k.box([0.78, 0.12, 0.24], [-1.6, 0.4, -0.3], of('plain', 0x14141c), { edge: 0.04 });
    k.box([0.24, 0.12, 0.78], [-1.6, 0.4, -0.3], of('plain', 0x14141c), { edge: 0.04 });
    for (const [x, z, c] of [[1.6, -0.62, 0xf2c23a], [1.6, 0.02, 0x4fd07a], [1.28, -0.3, 0x4a9af0], [1.92, -0.3, 0xf05050]]) k.cyl(0.15, 0.16, 0.12, [x, 0.34, z], of('neon', c, { g: 0.12 }), { seg: 16 });
    k.cyl(0.2, 0.2, 0.06, [0, 0.36, -0.55], of('neon', 0xffffff, { g: 0.5 }), { seg: 20 });
  });
};

const plasma: Prop = (k, g) => {
  k.lathe([[0, 0], [1.35, 0], [1.42, 0.1], [1.2, 0.75], [0.85, 0.95], [0, 0.95]], [0, 0, 0], of('plain', 0x20222c, { r: 0.35 }), { seg: 34 });
  k.ring(1.3, 0.05, [0, 0.35, 0], of('neon', 0x9a5cff, { g: 0.35 }), { seg: 36 });
  g.ball(1.75, [0, 2.5, 0], of('glass', 0x8a78c8, { r: 0.04 }), { seg: 34 });
  k.ball(0.34, [0, 2.5, 0], of('neon', 0xd890ff, { g: 0.7 }), { seg: 16 });
  k.rod([0, 0.9, 0], [0, 2.4, 0], 0.08, steel);
  const R = dice(12);
  for (let i = 0; i < 9; i++) {
    const a = R() * 6.28;
    const e = (R() - 0.42) * 2.4;
    const d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    const pts: V3[] = [0.18, 0.42, 0.68, 0.98].map((q, j) => [d[0] * q * 1.72 + (j % 3 ? (R() - 0.5) * 0.5 : 0), 2.5 + d[1] * q * 1.72 + (j % 3 ? (R() - 0.5) * 0.5 : 0), d[2] * q * 1.72 + (j % 3 ? (R() - 0.5) * 0.5 : 0)] as V3);
    k.tube(pts, 0.035, of('neon', i % 2 ? 0xff50d8 : 0x8a50ff, { g: 0.5 }), { seg: 5, res: 16 });
  }
};

const keyboard: Prop = (k) => {
  k.box([6.6, 0.4, 2.6], [0, 0.24, 0], of('metal', 0x3a3d4c, { r: 0.4, m: 0.7 }), { edge: 0.1 });
  k.box([6.3, 0.05, 2.34], [0, 0.45, 0], of('neon', 0xc040ff, { g: 0.22 }), { edge: 0, paint: (p, _n, c) => c.setHSL((0.48 + ((p.x + 3.2) / 6.4) * 0.45) % 1, 0.9, 0.5) });
  const cap = of('plain', 0x23253a, { r: 0.45 });
  const hot = of('plain', 0xff4fa8, { r: 0.45 });
  const cyan = of('plain', 0x36d0d0, { r: 0.45 });
  for (let r = 0; r < 5; r++) {
    let x = -3.05;
    const row = [Array(14).fill(1), [1.5, ...Array(11).fill(1), 1.5], [1.75, ...Array(11).fill(1), 1.25], [2.25, ...Array(10).fill(1), 1.75], [1.25, 1.25, 1.25, 6.25, 1.25, 1.25, 1.5]][r] as number[];
    const u = 6.1 / row.reduce((a, b) => a + b, 0);
    row.forEach((w, i) => {
      k.box([w * u - 0.06, 0.26, 0.38], [x + (w * u) / 2, 0.62, -0.92 + r * 0.46], (r === 0 && i === 0) || (r === 2 && i === row.length - 1) ? hot : r === 1 && i > 0 && i < 5 ? cyan : cap, { edge: 0.05 });
      x += w * u;
    });
  }
};

/** What lies where, for each room: beside the board on the left from the back to the front (the big plate, the glass, the cup), and in the corners. */
export interface PropSet {
  cup: Prop;
  glass: Prop;
  plate: Prop;
  /** Flat, behind the board on the left. */
  corner: Prop;
  /** Near left corner. */
  front: Prop;
  /** Far left corner: something tall. */
  tall: Prop;
  /** Near right corner. */
  right: Prop;
}
export const PROPS: Record<BoardId, PropSet> = {
  compact: { cup: cocoa(0x3f78b8, 'cream'), glass: jam, plate: cookies, corner: yarn, front: teapot, tall: daisies, right: fruit },
  big: { cup: espresso, glass: longDrink(0xf08a24, 0xf08a24, 0xd0453b), plate: popcorn, corner: phone, front: headphones(0x6a4a3a, null), tall: succulent, right: camera },
  seaside: { cup: shells, glass: longDrink(0xf2607a, 0xf6d02e, 0x1f9aa8), plate: strawHat, corner: sunglasses, front: coconut, tall: lemonadeJug, right: sunscreen },
  ski: { cup: cocoa(0xb83a34, 'marshmallows'), glass: snowGlobe, plate: gingerbread, corner: mittens, front: cones, tall: lantern, right: fondue },
  tech: { cup: soda, glass: robot, plate: noodles, corner: pad, front: headphones(0x4a3f78, 0x36e0d0), tall: plasma, right: keyboard },
};
