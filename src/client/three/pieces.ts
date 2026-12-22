// The twelve playing pieces: small figures cast in metal and polished, with panels of enamel in the
// player's colour, each on a round stand with an enamel ring. They face +x, stand on y = 0 and are
// about 0.6 long. Rotors stay parts of their own so they can turn.
import * as THREE from 'three';
import type { PieceId } from '../../engine/types';
import { Kit, type V3 } from './kit';
import { of, stuff, type Stuff } from './stuff';

const SILVER = of('metal', 0xe9e6df, { r: 0.2 });
/** The flat top of a stand: brushed, so the lamp does not turn it into a mirror. */
const BRUSHED = of('metal', 0xd9d5cc, { r: 0.36 });
const BRIGHT = of('metal', 0xf7f5f0, { r: 0.1 });
const DULL = of('metal', 0x8f8c86, { r: 0.42 });
const DARK = of('metal', 0x3c3b3d, { r: 0.4 });
const GOLD = of('metal', 0xf0c052, { r: 0.18 });
const GLASS = of('glass', 0x10161d, { r: 0.05, m: 0.2 });
const LAMP = of('neon', 0xffe6b0, { g: 0.5 });
const REAR = of('neon', 0xff3826, { g: 0.35 });

const PI = Math.PI;
/** A cylinder's turn that lays it across the vehicle (its axis along z). */
const ACROSS: V3 = [PI / 2, 0, 0];
const ALONG: V3 = [0, 0, PI / 2];

interface Part {
  kit: Kit;
  /** Enamel in the player's colour, and a darker one for undersides. */
  P: Stuff;
}

/** A body drawn from its side view (x, y) and rounded over its width: cars, cabs, boats. */
function hull(k: Kit, s: Stuff, side: (x: number) => [number, number], halfW: (x: number) => number, x0: number, x1: number, o: { n?: number; round?: number; tuck?: number } = {}): void {
  const n = o.n ?? 18;
  const pow = o.round ?? 0.45;
  const M = 18;
  const rings: V3[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // more slices near the ends, where the shape turns
    const x = x0 + (x1 - x0) * (0.5 - 0.5 * Math.cos(PI * t));
    const [lo, hi] = side(x);
    const w = halfW(x);
    const cy = (lo + hi) / 2;
    const h = (hi - lo) / 2;
    const ring: V3[] = [];
    for (let j = 0; j < M; j++) {
      const a = (j / M) * PI * 2;
      const c = Math.cos(a);
      const q = Math.sin(a);
      const y = Math.sign(q) * Math.abs(q) ** pow;
      const z = Math.sign(c) * Math.abs(c) ** pow;
      const tuck = 1 - (o.tuck ?? 0.12) * Math.max(0, y);
      ring.push([x, cy + y * h, z * w * tuck]);
    }
    rings.push(ring);
  }
  k.loft(rings, s, { closed: true, caps: true, flip: true });
}

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Rounded ends: 1 in the middle, falling to `e` within `r` of either end. */
const ends = (x: number, x0: number, x1: number, r: number, e = 0) => {
  const d = Math.min(x - x0, x1 - x) / r;
  return d >= 1 ? 1 : e + (1 - e) * Math.sqrt(Math.max(0, 1 - (1 - d) ** 2));
};

/** A wheel: dark tyre, bright rim with spokes, hub. */
function wheel(k: Kit, x: number, y: number, z: number, r: number, w: number, spokes = 5): void {
  const s = Math.sign(z) || 1;
  k.in([x, y, z], [PI / 2, 0, 0], () => {
    k.lathe([[r * 0.5, -w / 2], [r * 0.86, -w / 2], [r, -w * 0.3], [r, w * 0.3], [r * 0.86, w / 2], [r * 0.5, w / 2]], [0, 0, 0], DARK, { seg: 22 });
    k.cyl(r * 0.72, r * 0.72, w * 0.7, [0, -w * 0.35, 0], DULL, { seg: 18 });
    k.ring(r * 0.72, r * 0.07, [0, s * w * 0.46, 0], BRIGHT, { seg: 22, tube: 6 });
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * PI * 2;
      k.box([r * 0.6, w * 0.16, r * 0.17], [Math.cos(a) * r * 0.36, s * w * 0.42, Math.sin(a) * r * 0.36], BRIGHT, { rot: [0, -a, 0], edge: 0.002 });
    }
    k.cyl(r * 0.2, r * 0.24, w * 0.2, [0, s > 0 ? w * 0.4 : -w * 0.6, 0], GOLD, { seg: 12 });
  });
}
function wheels(k: Kit, xs: number[], half: number, r: number, w: number, y = r): void {
  for (const x of xs) for (const z of [-half, half]) wheel(k, x, y, z, r, w);
}
/** Round lamps at the front (+) or rear (-). */
function lamps(k: Kit, x: number, y: number, half: number, r = 0.02, rear = false): void {
  for (const z of [-half, half]) {
    const f = rear ? -1 : 1;
    k.ring(r, r * 0.28, [x, y, z], BRIGHT, { rot: ALONG, seg: 14, tube: 6 });
    k.ball(r * 0.9, [x - f * r * 0.3, y, z], rear ? REAR : LAMP, { scale: [0.55, 1, 1], seg: 10 });
  }
}
/** Mudguards over the wheels. */
function guard(k: Kit, s: Stuff, x: number, y: number, z: number, r: number, w: number): void {
  k.in([x, y, z], [0, 0, 0], () => k.add(new THREE.CylinderGeometry(r, r, w, 14, 1, true, -PI * 0.5, PI).rotateX(PI / 2).rotateZ(PI / 2), [0, 0, 0], s));
}

function taxi({ kit: k, P }: Part): void {
  const x0 = -0.3;
  const x1 = 0.3;
  hull(k, P, (x) => [0.055, 0.055 + 0.105 * ends(x, x0, x1, 0.07, 0.45) + 0.012 * Math.cos((x / 0.3) * 1.5)], (x) => 0.128 * ends(x, x0, x1, 0.09, 0.62), x0, x1, { round: 0.4 });
  // the cab: a smooth dome of glass with a metal roof
  const roof = (x: number) => 0.165 + 0.1 * smooth(-0.2, -0.11, x) * (1 - smooth(0.04, 0.16, x));
  hull(k, GLASS, (x) => [0.13, roof(x)], (x) => 0.112 * ends(x, -0.21, 0.17, 0.05, 0.7), -0.21, 0.17, { round: 0.5, tuck: 0.22 });
  hull(k, P, (x) => [0.246, 0.256 + 0.02 * ends(x, -0.145, 0.075, 0.08, 0)], (x) => 0.097 * ends(x, -0.145, 0.075, 0.05, 0.5), -0.145, 0.075, { round: 0.6 });
  for (const z of [-1, 1]) {
    for (const [x, lean] of [[-0.135, 0.5], [-0.035, 0], [0.075, -0.55]]) k.rod([x - lean * 0.045, 0.16, z * 0.114], [x + lean * 0.045, 0.255, z * 0.091], 0.006, BRIGHT);
    // the chequered line along the doors
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) k.box([0.019, 0.012, 0.004], [-0.115 + i * 0.019, 0.098 + j * 0.012, z * 0.1285], (i + j) % 2 ? DARK : BRIGHT, { edge: 0 });
    k.box([0.03, 0.007, 0.01], [-0.075, 0.135, z * 0.128], BRIGHT);
    k.box([0.03, 0.007, 0.01], [0.03, 0.135, z * 0.128], BRIGHT);
    k.ball(0.014, [0.135, 0.17, z * 0.135], BRIGHT, { scale: [0.6, 0.8, 1], seg: 8 });
  }
  // bumpers, grille, roof sign
  for (const s of [-1, 1]) k.capsule(0.014, 0.19, [s * 0.305, 0.07, 0], BRIGHT, { rot: ACROSS, seg: 10 });
  for (let i = 0; i < 6; i++) k.box([0.008, 0.045, 0.007], [0.297, 0.112, -0.04 + i * 0.016], BRIGHT, { edge: 0.001 });
  lamps(k, 0.29, 0.122, 0.082, 0.021);
  lamps(k, -0.292, 0.12, 0.088, 0.014, true);
  k.box([0.05, 0.036, 0.095], [-0.035, 0.292, 0], of('neon', 0xffd45a, { g: 0.4 }), { edge: 0.008 });
  k.box([0.06, 0.01, 0.105], [-0.035, 0.273, 0], BRIGHT);
  wheels(k, [0.185, -0.185], 0.112, 0.058, 0.046);
  for (const x of [0.185, -0.185]) for (const z of [-1, 1]) guard(k, SILVER, x, 0.06, z * 0.122, 0.067, 0.03);
}

function foodtruck({ kit: k, P }: Part): void {
  hull(k, P, (x) => [0.07, 0.07 + 0.23 * ends(x, -0.3, 0.16, 0.05, 0.75)], (x) => 0.135 * ends(x, -0.3, 0.16, 0.05, 0.8), -0.3, 0.16, { round: 0.28, tuck: 0.02 });
  // the cab with a rounded nose
  hull(k, SILVER, (x) => [0.07, 0.07 + 0.16 * (1 - 0.45 * smooth(0.2, 0.31, x))], (x) => 0.122 * ends(x, 0.12, 0.31, 0.06, 0.7), 0.12, 0.31, { round: 0.42 });
  k.box([0.012, 0.075, 0.2], [0.223, 0.2, 0], GLASS, { rot: [0, 0, 0.62] });
  for (const z of [-1, 1]) k.box([0.06, 0.055, 0.01], [0.172, 0.185, z * 0.119], GLASS);
  // the counter, open to the right, with a striped awning, jars and a cook's lamp
  k.box([0.24, 0.09, 0.012], [-0.075, 0.205, 0.132], of('neon', 0xffcf86, { g: 0.14 }), { edge: 0 });
  k.box([0.27, 0.012, 0.055], [-0.075, 0.155, 0.155], BRIGHT);
  for (let i = 0; i < 7; i++) k.box([0.0385, 0.006, 0.095], [-0.19 + i * 0.0385, 0.257, 0.176], i % 2 ? BRIGHT : P, { rot: [0.42, 0, 0], edge: 0 });
  for (let i = 0; i < 7; i++) k.cyl(0.0192, 0.0192, 0.007, [-0.19 + i * 0.0385, 0.236, 0.217], i % 2 ? BRIGHT : P, { rot: ACROSS, seg: 10 });
  k.cyl(0.013, 0.013, 0.03, [-0.15, 0.161, 0.155], GOLD, { seg: 10 });
  k.cyl(0.013, 0.013, 0.03, [-0.115, 0.161, 0.158], BRIGHT, { seg: 10 });
  // a big cast ice-cream cone on the roof
  k.box([0.38, 0.012, 0.2], [-0.075, 0.304, 0], SILVER);
  k.cone(0.045, 0.1, [-0.18, 0.41, 0], GOLD, { rot: [PI, 0, 0], seg: 14 });
  k.ball(0.05, [-0.18, 0.42, 0], BRIGHT, { seg: 14 });
  k.ball(0.036, [-0.18, 0.465, 0], P, { seg: 14 });
  k.cyl(0.022, 0.026, 0.04, [0.04, 0.31, -0.04], DULL, { seg: 12 });
  lamps(k, 0.312, 0.115, 0.075, 0.02);
  lamps(k, -0.3, 0.12, 0.1, 0.014, true);
  k.capsule(0.013, 0.2, [0.318, 0.075, 0], BRIGHT, { rot: ACROSS, seg: 10 });
  for (let i = 0; i < 5; i++) k.box([0.008, 0.006, 0.09], [0.31, 0.095 + i * 0.012, 0], BRIGHT, { edge: 0.001 });
  wheels(k, [0.2, -0.18], 0.118, 0.062, 0.05);
}

function scooter({ kit: k, P }: Part): void {
  const B = BRIGHT;
  // rear body: a teardrop, the step, the leg shield that sweeps up to the handlebar
  hull(k, P, (x) => [0.09 - 0.01 * smooth(-0.25, -0.05, x), 0.1 + 0.115 * ends(x, -0.26, 0.0, 0.13, 0.2)], (x) => 0.062 * ends(x, -0.26, 0.0, 0.13, 0.25), -0.26, 0.0, { round: 0.7 });
  k.box([0.17, 0.022, 0.1], [0.05, 0.078, 0], SILVER, { edge: 0.006 });
  for (let i = 0; i < 4; i++) k.box([0.13, 0.006, 0.008], [0.05, 0.092, -0.03 + i * 0.02], DARK, { edge: 0 });
  const shield: V3[][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = 0.12 + 0.03 * t + 0.02 * Math.sin(t * PI);
    const y = 0.075 + 0.23 * t;
    const w = 0.075 * (1 - 0.35 * t) * (0.8 + 0.2 * Math.sin(t * PI));
    shield.push([-1, -0.6, 0, 0.6, 1].map((u) => [x + 0.022 * (1 - u * u), y, u * w] as V3));
  }
  k.loft(shield, P);
  k.loft(shield.map((r) => r.map(([x, y, z]) => [x - 0.008, y, z] as V3)), SILVER, { flip: true });
  k.rod([0.215, 0.07, 0], [0.142, 0.36, 0], 0.013, B);
  k.tube([[0.11, 0.375, -0.12], [0.14, 0.368, -0.06], [0.146, 0.36, 0], [0.14, 0.368, 0.06], [0.11, 0.375, 0.12]], 0.009, B);
  for (const z of [-1, 1]) {
    k.capsule(0.013, 0.035, [0.105, 0.376, z * 0.125], DARK, { rot: ACROSS });
    k.rod([0.13, 0.37, z * 0.08], [0.1, 0.42, z * 0.1], 0.0035, B);
    k.cyl(0.024, 0.024, 0.006, [0.1, 0.42, z * 0.1], B, { rot: ALONG, seg: 14 });
  }
  k.ball(0.036, [0.17, 0.33, 0], P, { scale: [1.1, 1, 1] });
  k.ring(0.028, 0.006, [0.2, 0.33, 0], B, { rot: ALONG, seg: 18 });
  k.ball(0.026, [0.192, 0.33, 0], LAMP, { scale: [0.6, 1, 1] });
  // front mudguard and fork
  k.add(new THREE.SphereGeometry(0.086, 14, 8, 0, PI * 2, 0, PI * 0.42), [0.215, 0.066, 0], P, { scale: [1, 1, 0.42], rot: [0, 0, -0.35] });
  // seat, luggage rack with a delivery box
  k.capsule(0.04, 0.1, [-0.085, 0.226, 0], of('cloth', 0x3a2a22), { rot: ALONG, scale: [0.55, 1, 1.05] });
  k.box([0.13, 0.1, 0.13], [-0.225, 0.275, 0], P, { edge: 0.014 });
  k.box([0.138, 0.014, 0.138], [-0.225, 0.328, 0], B);
  k.box([0.04, 0.012, 0.006], [-0.225, 0.3, 0.066], GOLD);
  for (const z of [-1, 1]) k.rod([-0.16, 0.21, z * 0.045], [-0.28, 0.222, z * 0.045], 0.006, B);
  k.tube([[-0.06, 0.06, 0.055], [-0.16, 0.05, 0.062], [-0.28, 0.075, 0.066]], 0.011, B);
  k.ball(0.013, [-0.262, 0.165, 0], REAR);
  wheel(k, 0.215, 0.066, 0.0001, 0.066, 0.042, 6);
  wheel(k, -0.17, 0.066, 0.0001, 0.066, 0.05, 6);
}

function tram({ kit: k, P }: Part): void {
  hull(k, P, () => [0.05, 0.05 + 0.125], (x) => 0.108 * ends(x, -0.335, 0.335, 0.09, 0.55), -0.335, 0.335, { round: 0.22, tuck: 0 });
  hull(k, GLASS, () => [0.165, 0.27], (x) => 0.103 * ends(x, -0.325, 0.325, 0.09, 0.55), -0.325, 0.325, { round: 0.25, tuck: 0.04 });
  hull(k, SILVER, (x) => [0.26, 0.262 + 0.05 * ends(x, -0.345, 0.345, 0.1, 0.3)], (x) => 0.112 * ends(x, -0.345, 0.345, 0.09, 0.5), -0.345, 0.345, { round: 0.6, tuck: 0.3 });
  for (const z of [-1, 1]) {
    for (let i = 0; i < 8; i++) k.box([0.014, 0.105, 0.01], [-0.245 + i * 0.07, 0.215, z * 0.105], BRIGHT, { edge: 0.002 });
    k.box([0.6, 0.012, 0.008], [0, 0.17, z * 0.109], GOLD);
    k.box([0.56, 0.007, 0.006], [0, 0.082, z * 0.109], BRIGHT);
    k.box([0.075, 0.16, 0.006], [0.0, 0.17, z * 0.1095], SILVER, { edge: 0.003 });
    k.box([0.05, 0.085, 0.008], [0.0, 0.205, z * 0.1095], GLASS);
  }
  lamps(k, 0.335, 0.115, 0.045, 0.017);
  lamps(k, -0.335, 0.115, 0.045, 0.014, true);
  k.box([0.02, 0.03, 0.09], [0.31, 0.283, 0], of('neon', 0xffdf8a, { g: 0.3 }), { rot: [0, 0, 0.1] });
  // the pantograph
  k.box([0.12, 0.014, 0.07], [-0.02, 0.32, 0], DULL);
  for (const z of [-1, 1]) {
    k.rod([-0.07, 0.325, z * 0.03], [0.02, 0.375, z * 0.03], 0.0045, BRIGHT);
    k.rod([0.02, 0.375, z * 0.03], [-0.045, 0.43, z * 0.03], 0.0045, BRIGHT);
  }
  k.rod([-0.045, 0.43, -0.075], [-0.045, 0.43, 0.075], 0.006, GOLD);
  for (const x of [-0.2, 0.2]) {
    k.box([0.17, 0.03, 0.12], [x, 0.045, 0], DARK);
    wheels(k, [x - 0.05, x + 0.05], 0.066, 0.034, 0.022);
  }
}

function crane({ kit: k, P }: Part): void {
  k.box([0.6, 0.04, 0.2], [0, 0.092, 0], DULL, { edge: 0.008 });
  // the driver's cab
  hull(k, P, (x) => [0.1, 0.1 + 0.12 * ends(x, 0.16, 0.315, 0.05, 0.7)], (x) => 0.1 * ends(x, 0.16, 0.315, 0.04, 0.8), 0.16, 0.315, { round: 0.32 });
  k.box([0.01, 0.06, 0.16], [0.312, 0.175, 0], GLASS);
  for (const z of [-1, 1]) k.box([0.07, 0.05, 0.008], [0.245, 0.18, z * 0.0975], GLASS);
  lamps(k, 0.318, 0.12, 0.07, 0.015);
  k.capsule(0.012, 0.17, [0.325, 0.085, 0], BRIGHT, { rot: ACROSS });
  // the turntable with its cabin, counterweight and lattice arm
  k.cyl(0.085, 0.095, 0.035, [-0.1, 0.112, 0], BRIGHT, { seg: 26 });
  k.box([0.19, 0.095, 0.15], [-0.13, 0.195, 0], P, { edge: 0.016 });
  k.box([0.075, 0.075, 0.008], [-0.075, 0.205, 0.0755], GLASS);
  k.box([0.07, 0.085, 0.165], [-0.255, 0.19, 0], DARK, { edge: 0.012 });
  for (let i = 0; i < 3; i++) k.box([0.004, 0.06, 0.12], [-0.291, 0.19, 0], GOLD, { edge: 0 });
  const a: V3 = [-0.1, 0.225, 0];
  const b: V3 = [0.32, 0.5, 0];
  const at = (t: number, y: number, z: number): V3 => {
    const s = 1 - 0.55 * t;
    return [a[0] + (b[0] - a[0]) * t - y * s * 0.55, a[1] + (b[1] - a[1]) * t + y * s * 0.83, z * s];
  };
  for (const y of [-0.024, 0.024]) for (const z of [-0.024, 0.024]) k.rod(at(0, y, z), at(1, y, z), 0.0055, GOLD);
  const N = 9;
  for (let i = 0; i < N; i++) {
    const t0 = i / N;
    const t1 = (i + 1) / N;
    const f = i % 2 ? 1 : -1;
    for (const z of [-0.024, 0.024]) k.rod(at(t0, -0.024 * f, z), at(t1, 0.024 * f, z), 0.0034, GOLD, { seg: 6 });
    for (const y of [-0.024, 0.024]) k.rod(at(t0, y, -0.024 * f), at(t1, y, 0.024 * f), 0.0034, GOLD, { seg: 6 });
  }
  k.cyl(0.02, 0.02, 0.03, [0.32, 0.5, -0.015], BRIGHT, { rot: ACROSS });
  k.rod([0.33, 0.5, 0], [0.33, 0.33, 0], 0.003, BRIGHT);
  k.ball(0.018, [0.33, 0.33, 0], P);
  k.add(new THREE.TorusGeometry(0.017, 0.006, 8, 14, PI * 1.45), [0.33, 0.3, 0], BRIGHT, { rot: [0, 0, -2.6] });
  k.rod([-0.21, 0.24, 0], [-0.17, 0.36, 0], 0.008, BRIGHT);
  k.rod([-0.17, 0.36, 0], at(0.95, 0.024, 0), 0.003, BRIGHT);
  wheels(k, [0.235, -0.05, -0.16, -0.27], 0.098, 0.05, 0.042);
}

function helicopter({ kit: k, P }: Part): void {
  // an egg with a glass nose, running out into the tail
  hull(k, P, (x) => {
    const e = ends(x, -0.17, 0.28, 0.2, 0.1);
    return [0.185 - 0.086 * e, 0.185 + 0.1 * e];
  }, (x) => 0.1 * ends(x, -0.17, 0.28, 0.2, 0.12), -0.17, 0.085, { round: 0.95, tuck: 0 });
  k.ball(0.1, [0.083, 0.187, 0], GLASS, { scale: [1.3, 0.93, 0.965], seg: 26 });
  k.ring(0.094, 0.0055, [0.085, 0.188, 0], BRIGHT, { rot: ALONG, scale: [1.0, 1, 1.03], seg: 32 });
  for (const z of [-1, 1]) k.tube([[0.085, 0.278, z * 0.028], [0.15, 0.26, z * 0.032], [0.2, 0.215, z * 0.024], [0.214, 0.175, z * 0.01]], 0.0048, BRIGHT);
  const tail: V3[][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = 0.045 * (1 - t) ** 1.4 + 0.013;
    tail.push(Array.from({ length: 10 }, (_, j) => [-0.1 - t * 0.27, 0.205 + t * 0.03 + Math.sin((j / 10) * 6.283) * r, Math.cos((j / 10) * 6.283) * r] as V3));
  }
  k.loft(tail, SILVER, { closed: true, caps: true });
  k.shape([[-0.345, 0.225], [-0.4, 0.34], [-0.365, 0.345], [-0.31, 0.24]], 0.014, [0, 0, 0], P, { bevel: 0.004 });
  k.box([0.05, 0.008, 0.13], [-0.32, 0.232, 0], P);
  // skids
  for (const z of [-1, 1]) {
    k.tube([[-0.15, 0.058, z * 0.095], [0.08, 0.056, z * 0.095], [0.15, 0.06, z * 0.095], [0.19, 0.09, z * 0.095]], 0.009, BRIGHT);
    for (const x of [-0.07, 0.07]) k.rod([x, 0.058, z * 0.095], [x, 0.12, z * 0.055], 0.006, BRIGHT);
  }
  k.cyl(0.03, 0.045, 0.03, [0, 0.278, 0], DULL, { seg: 18 });
  k.cyl(0.009, 0.009, 0.045, [0, 0.3, 0], BRIGHT);
  k.ball(0.01, [0.205, 0.15, 0], LAMP);
}
/** The helicopter's rotors turn: parts of their own. */
function rotors(): { kit: Kit; at: V3; spin: 'y' | 'z' }[] {
  const main = new Kit();
  main.cyl(0.024, 0.024, 0.016, [0, -0.008, 0], GOLD, { seg: 16 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2;
    main.in([0, 0, 0], [0, a, 0], () => {
      main.box([0.3, 0.005, 0.034], [0.17, 0.002, 0], BRIGHT, { rot: [0.12, 0, 0], edge: 0.002 });
      main.box([0.03, 0.0055, 0.035], [0.31, 0.002, 0], GOLD, { rot: [0.12, 0, 0], edge: 0.002 });
    });
  }
  const back = new Kit();
  for (let i = 0; i < 2; i++) back.box([0.12, 0.014, 0.004], [0, 0, 0], BRIGHT, { rot: [0, 0, (i * PI) / 2], edge: 0.001 });
  back.cyl(0.01, 0.01, 0.012, [0, 0, -0.006], GOLD, { rot: ACROSS });
  return [
    { kit: main, at: [0, 0.348, 0], spin: 'y' },
    { kit: back, at: [-0.372, 0.262, 0.02], spin: 'z' },
  ];
}

function bus({ kit: k, P }: Part): void {
  const w = (x: number) => 0.112 * ends(x, -0.3, 0.3, 0.05, 0.75);
  hull(k, P, () => [0.055, 0.15], w, -0.3, 0.3, { round: 0.25, tuck: 0 });
  hull(k, GLASS, () => [0.14, 0.2], (x) => w(x) - 0.004, -0.297, 0.297, { round: 0.2, tuck: 0 });
  hull(k, P, () => [0.193, 0.26], w, -0.3, 0.3, { round: 0.25, tuck: 0 });
  hull(k, GLASS, () => [0.25, 0.312], (x) => w(x) - 0.004, -0.297, 0.297, { round: 0.2, tuck: 0 });
  hull(k, P, (x) => [0.305, 0.312 + 0.032 * ends(x, -0.3, 0.3, 0.08, 0.2)], w, -0.3, 0.3, { round: 0.5, tuck: 0.25 });
  for (const z of [-1, 1]) {
    for (const [y, h] of [[0.17, 0.062], [0.281, 0.062]]) for (let i = 0; i < 7; i++) k.box([0.013, h, 0.008], [-0.225 + i * 0.075, y, z * 0.1105], BRIGHT, { edge: 0.002 });
    for (const y of [0.202, 0.25]) k.box([0.57, 0.007, 0.006], [0, y, z * 0.113], GOLD);
    k.box([0.24, 0.036, 0.005], [0.02, 0.226, z * 0.1135], BRIGHT, { edge: 0.002 });
    k.box([0.18, 0.011, 0.007], [0.02, 0.226, z * 0.1138], P, { edge: 0 });
    k.rod([0.295, 0.215, z * 0.1], [0.318, 0.225, z * 0.135], 0.004, BRIGHT);
    k.box([0.008, 0.034, 0.022], [0.318, 0.212, z * 0.14], BRIGHT);
  }
  k.box([0.008, 0.03, 0.14], [0.3, 0.228, 0], of('neon', 0xffdf8a, { g: 0.3 }), { edge: 0.002 });
  k.box([0.01, 0.055, 0.1], [0.3, 0.1, 0], DULL, { edge: 0.004 });
  for (let i = 0; i < 5; i++) k.box([0.012, 0.005, 0.09], [0.302, 0.082 + i * 0.01, 0], BRIGHT, { edge: 0 });
  lamps(k, 0.302, 0.1, 0.082, 0.018);
  lamps(k, -0.3, 0.1, 0.085, 0.014, true);
  // the open platform at the back
  k.box([0.012, 0.1, 0.07], [-0.302, 0.125, 0.045], DARK);
  k.rod([-0.303, 0.075, 0.075], [-0.303, 0.19, 0.075], 0.005, GOLD);
  for (const s of [-1, 1]) k.capsule(0.011, 0.18, [s * 0.305, 0.066, 0], BRIGHT, { rot: ACROSS });
  wheels(k, [0.19, -0.18], 0.1, 0.055, 0.044);
}

function van({ kit: k, P }: Part): void {
  // a round-nosed camper: enamel below, bright metal above, a line between
  const w = (x: number) => 0.118 * ends(x, -0.28, 0.285, 0.09, 0.62);
  hull(k, P, (x) => [0.055, 0.165 - 0.035 * smooth(0.2, 0.285, x)], w, -0.28, 0.285, { round: 0.32, tuck: 0 });
  hull(k, SILVER, (x) => [0.15, 0.165 + 0.13 * ends(x, -0.275, 0.262, 0.1, 0.35)], (x) => 0.114 * ends(x, -0.275, 0.262, 0.09, 0.6), -0.275, 0.262, { round: 0.42, tuck: 0.14 });
  for (const z of [-1, 1]) {
    for (let i = 0; i < 4; i++) k.box([0.09, 0.064, 0.012], [-0.18 + i * 0.102, 0.224, z * 0.1115], GLASS, { rot: [z * -0.09, 0, 0], edge: 0.004 });
    k.box([0.5, 0.009, 0.006], [-0.005, 0.163, z * 0.119], BRIGHT);
    k.box([0.035, 0.007, 0.01], [0.09, 0.142, z * 0.12], BRIGHT);
  }
  for (const z of [-1, 1]) k.box([0.014, 0.066, 0.074], [0.254, 0.222, z * 0.041], GLASS, { rot: [0, z * -0.16, 0.12], edge: 0.004 });
  k.ring(0.024, 0.0045, [0.29, 0.155, 0], GOLD, { rot: ALONG, seg: 20 });
  k.box([0.004, 0.034, 0.005], [0.292, 0.155, 0], GOLD, { edge: 0 });
  lamps(k, 0.27, 0.115, 0.073, 0.022);
  lamps(k, -0.278, 0.12, 0.085, 0.013, true);
  for (const s of [-1, 1]) k.capsule(0.013, 0.18, [s * 0.288, 0.066, 0], BRIGHT, { rot: ACROSS });
  // roof rack with a surfboard and cases
  for (const z of [-1, 1]) k.rod([-0.2, 0.312, z * 0.075], [0.13, 0.312, z * 0.075], 0.0045, BRIGHT);
  for (const x of [-0.18, -0.035, 0.11]) k.rod([x, 0.308, -0.08], [x, 0.308, 0.08], 0.0045, BRIGHT);
  k.capsule(0.034, 0.3, [-0.03, 0.326, -0.045], P, { rot: ALONG, scale: [0.3, 1, 1] });
  k.box([0.1, 0.045, 0.062], [-0.11, 0.337, 0.038], of('wood', 0x7a4b28), { edge: 0.006 });
  k.box([0.075, 0.036, 0.055], [0.0, 0.332, 0.04], GOLD, { edge: 0.006 });
  wheels(k, [0.175, -0.175], 0.103, 0.056, 0.046);
}

function sailboat({ kit: k, P }: Part): void {
  const x0 = -0.27;
  const x1 = 0.31;
  const beam = (x: number) => {
    const t = (x - x0) / (x1 - x0);
    return 0.1 * Math.sin(PI * Math.min(1, 0.32 + t * 0.7)) ** 0.8 * (1 - 0.15 * (1 - t)) + 0.002;
  };
  const keel = (x: number) => 0.055 + 0.075 * smooth(0.1, 0.31, x) + 0.03 * smooth(-0.15, -0.27, x);
  const deck = (x: number) => 0.142 + 0.035 * ((x - 0.02) / 0.3) ** 2;
  hull(k, P, (x) => [keel(x), deck(x)], beam, x0, x1, { round: 0.75, tuck: -0.25, n: 22 });
  const rail: V3[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = x0 + 0.01 + (x1 - x0 - 0.02) * (i / 12);
    rail.push([x, deck(x) + 0.003, beam(x) * 1.13]);
  }
  k.tube(rail, 0.0065, BRIGHT);
  k.tube(rail.map(([x, y, z]) => [x, y, -z] as V3), 0.0065, BRIGHT);
  k.box([0.42, 0.008, 0.115], [0.0, 0.148, 0], of('wood', 0xb07a45), { edge: 0.002 });
  hull(k, SILVER, (x) => [0.14, 0.15 + 0.045 * ends(x, -0.07, 0.12, 0.05, 0.3)], (x) => 0.052 * ends(x, -0.07, 0.12, 0.04, 0.6), -0.07, 0.12, { round: 0.4 });
  for (const z of [-1, 1]) for (const x of [-0.02, 0.03, 0.08]) k.cyl(0.011, 0.011, 0.004, [x, 0.173, z * 0.05 - 0.002], GLASS, { rot: ACROSS, seg: 12 });
  k.rod([0.05, 0.14, 0], [0.05, 0.62, 0], 0.0085, BRIGHT, { r2: 0.005 });
  k.rod([0.05, 0.215, 0], [-0.24, 0.225, 0.015], 0.0065, BRIGHT);
  // sails filled by the wind
  const sail = (pts: [number, number][][], s: Stuff) => {
    const front: V3[][] = pts.map((r, i) => r.map(([x, y], j) => [x, y, 0.045 * Math.sin((PI * j) / (r.length - 1)) * Math.sin((PI * (i + 0.6)) / pts.length)] as V3));
    k.loft(front, s);
    k.loft(front.map((r) => r.map(([x, y, z]) => [x, y, z - 0.004] as V3)), s, { flip: true });
  };
  const rowsM: [number, number][][] = [];
  const rowsF: [number, number][][] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const y = 0.235 + t * 0.365;
    const len = 0.275 * (1 - t) ** 0.85;
    rowsM.push(Array.from({ length: 7 }, (_, j) => [0.038 - (len * j) / 6, y] as [number, number]));
    const xF = 0.285 - t * 0.225;
    const y2 = 0.2 + t * 0.36;
    rowsF.push(Array.from({ length: 7 }, (_, j) => [xF - ((xF - 0.065) * j) / 6, y2 - 0.02 * (1 - t) * (j / 6)] as [number, number]));
  }
  sail(rowsM, BRIGHT);
  sail(rowsF, P);
  k.shape([[0.05, 0.6], [-0.045, 0.585], [0.05, 0.568]], 0.004, [0, 0.018, 0], P);
  k.rod([0.3, 0.175, 0], [0.055, 0.59, 0], 0.0022, BRIGHT, { seg: 5 });
  k.rod([-0.265, 0.17, 0], [0.05, 0.6, 0], 0.0022, BRIGHT, { seg: 5 });
  k.ring(0.028, 0.006, [-0.235, 0.21, 0], GOLD, { rot: ALONG, seg: 18 });
  k.rod([-0.235, 0.15, 0], [-0.235, 0.21, 0], 0.005, GOLD);
  // the wave it rides on
  for (const z of [-1, 1]) k.tube([[0.3, 0.05, z * 0.02], [0.18, 0.07, z * 0.1], [0.02, 0.055, z * 0.125], [-0.16, 0.066, z * 0.12], [-0.26, 0.05, z * 0.08]], 0.012, SILVER);
}

function snowmobile({ kit: k, P }: Part): void {
  hull(k, P, (x) => [0.085, 0.1 + 0.115 * smooth(0.31, 0.02, x) * smooth(-0.08, 0.02, x) + 0.03 * ends(x, -0.08, 0.31, 0.08)], (x) => 0.088 * ends(x, -0.08, 0.31, 0.16, 0.35), -0.08, 0.31, { round: 0.6 });
  // windshield
  k.loft([0, 1, 2, 3, 4].map((i) => [-1, -0.5, 0, 0.5, 1].map((u) => [0.09 - i * 0.022 - u * u * 0.03, 0.2 + i * 0.026, u * (0.075 - i * 0.006)] as V3)), GLASS);
  k.loft([0, 1, 2, 3, 4].map((i) => [-1, -0.5, 0, 0.5, 1].map((u) => [0.086 - i * 0.022 - u * u * 0.03, 0.2 + i * 0.026, u * (0.075 - i * 0.006)] as V3)), GLASS, { flip: true });
  k.tube([[0.0, 0.29, -0.095], [0.035, 0.265, -0.045], [0.035, 0.265, 0.045], [0.0, 0.29, 0.095]], 0.007, BRIGHT);
  for (const z of [-1, 1]) k.capsule(0.011, 0.025, [0.0, 0.29, z * 0.1], DARK, { rot: ACROSS });
  // the long seat, a pack at the back
  hull(k, of('cloth', 0x33261f), (x) => [0.13, 0.175 + 0.03 * smooth(-0.1, -0.2, x)], (x) => 0.05 * ends(x, -0.28, -0.02, 0.06, 0.5), -0.28, -0.02, { round: 0.6 });
  k.box([0.09, 0.06, 0.09], [-0.255, 0.235, 0], P, { edge: 0.014 });
  for (const z of [-1, 1]) k.box([0.092, 0.062, 0.01], [-0.255, 0.235, z * 0.024], GOLD, { edge: 0.002 });
  // the track: a belt with cleats round rollers
  const belt: V3[] = [[-0.27, 0.1, 0], [-0.3, 0.06, 0], [-0.26, 0.022, 0], [0.0, 0.022, 0], [0.06, 0.06, 0], [0.03, 0.105, 0]];
  const c = new THREE.CatmullRomCurve3(belt.map((p) => new THREE.Vector3(...p)), true, 'catmullrom', 0.4);
  const n = 34;
  for (let i = 0; i < n; i++) {
    const p = c.getPointAt(i / n);
    const t = c.getTangentAt(i / n);
    k.box([0.021, 0.013, 0.085], [p.x, p.y, 0], i % 2 ? DARK : DULL, { rot: [0, 0, Math.atan2(t.y, t.x)], edge: 0.002 });
  }
  for (const x of [-0.25, -0.17, -0.09, -0.01]) k.cyl(0.026, 0.026, 0.09, [x, 0.058, -0.045], BRIGHT, { rot: ACROSS, seg: 16 });
  // skis on springs
  for (const z of [-1, 1]) {
    k.tube([[0.1, 0.014, z * 0.108], [0.24, 0.013, z * 0.108], [0.31, 0.026, z * 0.108], [0.35, 0.062, z * 0.108]], 0.012, BRIGHT, { matrix: new THREE.Matrix4().makeScale(1, 1, 1) });
    k.rod([0.215, 0.022, z * 0.108], [0.19, 0.135, z * 0.07], 0.007, BRIGHT);
    for (let i = 0; i < 5; i++) k.ring(0.0125, 0.0032, [0.21 - i * 0.004, 0.05 + i * 0.014, z * (0.1 - i * 0.005)], GOLD, { seg: 12, tube: 5 });
  }
  lamps(k, 0.27, 0.152, 0.03, 0.014);
  k.ball(0.012, [-0.302, 0.215, 0], REAR);
}

function robot({ kit: k, P }: Part): void {
  hull(k, P, (x) => [0.09, 0.09 + 0.16 * ends(x, -0.21, 0.21, 0.09, 0.55)], (x) => 0.125 * ends(x, -0.21, 0.21, 0.09, 0.6), -0.21, 0.21, { round: 0.42 });
  // the lid, with a seam and a catch
  hull(k, SILVER, (x) => [0.235, 0.245 + 0.05 * ends(x, -0.2, 0.17, 0.12, 0.1)], (x) => 0.112 * ends(x, -0.2, 0.17, 0.09, 0.4), -0.2, 0.17, { round: 0.6, tuck: 0.2 });
  k.box([0.03, 0.012, 0.05], [-0.202, 0.24, 0], GOLD);
  // its face
  k.ball(0.11, [0.148, 0.176, 0], GLASS, { scale: [0.74, 0.62, 0.99], seg: 22 });
  for (const z of [-1, 1]) {
    k.ball(0.022, [0.222, 0.19, z * 0.042], of('neon', 0x7df3ff, { g: 0.75 }), { scale: [0.5, 1.1, 0.8] });
    k.box([0.3, 0.012, 0.008], [-0.02, 0.215, z * 0.126], BRIGHT);
  }
  k.tube([[0.224, 0.152, -0.022], [0.226, 0.144, 0], [0.224, 0.152, 0.022]], 0.0038, of('neon', 0x7df3ff, { g: 0.6 }));
  // antenna with a flag
  k.rod([-0.12, 0.28, 0.06], [-0.13, 0.5, 0.06], 0.0045, BRIGHT);
  k.ball(0.014, [-0.13, 0.505, 0.06], GOLD);
  k.shape([[0, 0], [-0.105, -0.03], [0, -0.062]], 0.005, [-0.131, 0.49, 0.06], P);
  // little arms holding a parcel on its back
  k.box([0.12, 0.075, 0.12], [-0.045, 0.325, -0.015], of('paper', 0xc79a63), { edge: 0.004, rot: [0, 0.15, 0] });
  k.box([0.123, 0.077, 0.02], [-0.045, 0.325, -0.015], GOLD, { edge: 0.001, rot: [0, 0.15, 0] });
  k.box([0.38, 0.03, 0.17], [0, 0.082, 0], DARK, { edge: 0.008 });
  wheels(k, [0.145, 0, -0.145], 0.118, 0.055, 0.042);
}

function limo({ kit: k, P }: Part): void {
  const x0 = -0.35;
  const x1 = 0.36;
  hull(k, P, (x) => [0.05, 0.05 + 0.095 * ends(x, x0, x1, 0.07, 0.5) + 0.006 * Math.cos(x * 4)], (x) => 0.11 * ends(x, x0, x1, 0.09, 0.65), x0, x1, { round: 0.38, n: 22 });
  const roof = (x: number) => 0.14 + 0.085 * smooth(-0.29, -0.2, x) * (1 - smooth(0.07, 0.17, x));
  hull(k, GLASS, (x) => [0.12, roof(x)], (x) => 0.098 * ends(x, -0.3, 0.18, 0.05, 0.7), -0.3, 0.18, { round: 0.5, tuck: 0.2 });
  hull(k, P, (x) => [0.211, 0.218 + 0.016 * ends(x, -0.235, 0.09, 0.07, 0)], (x) => 0.085 * ends(x, -0.235, 0.09, 0.05, 0.5), -0.235, 0.09, { round: 0.6 });
  for (const z of [-1, 1]) {
    for (const x of [-0.21, -0.11, -0.01, 0.075]) k.rod([x, 0.14, z * 0.1], [x + (x > 0.05 ? -0.012 : 0), 0.218, z * 0.08], 0.0055, BRIGHT);
    k.box([0.62, 0.009, 0.006], [0, 0.1, z * 0.1105], BRIGHT);
    for (const x of [-0.15, 0.03]) k.box([0.028, 0.006, 0.009], [x, 0.126, z * 0.11], GOLD);
    // little flags on the front wings
    k.rod([0.27, 0.13, z * 0.095], [0.27, 0.2, z * 0.095], 0.0025, BRIGHT, { seg: 6 });
    k.shape([[0, 0], [-0.035, -0.002], [-0.035, -0.024], [0, -0.022]], 0.003, [0.27, 0.2, z * 0.095], GOLD);
  }
  // the grille with its figure on top
  k.box([0.02, 0.07, 0.075], [0.355, 0.105, 0], BRIGHT, { edge: 0.006 });
  for (let i = 0; i < 6; i++) k.box([0.008, 0.055, 0.005], [0.366, 0.104, -0.025 + i * 0.01], DARK, { edge: 0 });
  k.cone(0.008, 0.032, [0.35, 0.142, 0], GOLD, { seg: 8 });
  k.ball(0.007, [0.35, 0.176, 0], GOLD);
  lamps(k, 0.345, 0.108, 0.07, 0.019);
  lamps(k, -0.345, 0.11, 0.08, 0.013, true);
  for (const s of [-1, 1]) k.capsule(0.012, 0.17, [s * 0.358, 0.062, 0], BRIGHT, { rot: ACROSS });
  wheels(k, [0.235, -0.225], 0.098, 0.053, 0.042);
  // spare wheel on the back
  k.in([-0.352, 0.115, 0], [0, 0, PI / 2 - 0.12], () => {
    k.ring(0.04, 0.013, [0, 0, 0], DARK, { seg: 20 });
    k.cyl(0.032, 0.032, 0.016, [0, -0.004, 0], BRIGHT, { seg: 18 });
  });
}

const BUILDERS: Record<PieceId, (p: Part) => void> = { taxi, foodtruck, scooter, tram, crane, helicopter, bus, van, sailboat, snowmobile, robot, limo };
/** How far the longest ones are drawn in to stay on their stand. */
const FIT: Partial<Record<PieceId, number>> = { limo: 0.86, tram: 0.9, helicopter: 0.94, crane: 0.92, snowmobile: 0.94 };

/** Height of the stand the figure is on. */
const STAND = 0.05;

function stand(k: Kit, P: Stuff): void {
  // turned metal: a foot, a hollow, a rim; an enamel ring inside it
  k.lathe([[0, 0], [0.262, 0], [0.272, 0.006], [0.272, 0.016], [0.26, 0.022], [0.262, 0.034], [0.258, 0.044], [0.246, 0.05], [0.236, 0.046], [0.234, 0.04]], [0, 0, 0], SILVER, { seg: 48, scale: [1.02, 1, 0.84] });
  k.lathe([[0.236, 0.04], [0.21, 0.043], [0.186, 0.04]], [0, 0, 0], P, { seg: 48, scale: [1.02, 1, 0.84] });
  k.lathe([[0.188, 0.038], [0.184, 0.046], [0.176, STAND], [0, STAND]], [0, 0, 0], BRUSHED, { seg: 48, scale: [1.02, 1, 0.84] });
}

interface Model {
  body: THREE.BufferGeometry;
  parts: { geo: THREE.BufferGeometry; at: V3; spin: 'y' | 'z' }[];
  scale: number;
}
const cache = new Map<string, Model>();

function model(piece: PieceId, color: string): Model {
  const key = `${piece}${color}`;
  let m = cache.get(key);
  if (!m) {
    const P = of('enamel', new THREE.Color(color).getHex(), { r: 0.22, m: 0.4 });
    const scale = 0.84 * (FIT[piece] ?? 1);
    const kit = new Kit();
    stand(kit, P);
    kit.in([0, STAND - 0.004, 0], [0, 0, 0], () => BUILDERS[piece]({ kit, P }), scale);
    m = { body: kit.build(), parts: piece === 'helicopter' ? rotors().map((r) => ({ geo: r.kit.build(), at: r.at, spin: r.spin })) : [], scale };
    cache.set(key, m);
  }
  return m;
}

/** A figure in `color`, wrapped so the outer group can be moved and turned freely. */
export function makePiece(piece: PieceId, color: string): THREE.Group {
  const m = model(piece, color);
  const outer = new THREE.Group();
  const inner = new THREE.Group();
  const put = (g: THREE.BufferGeometry) => {
    const o = new THREE.Mesh(g, stuff());
    o.castShadow = o.receiveShadow = true;
    return o;
  };
  inner.add(put(m.body));
  const spinners: THREE.Object3D[] = [];
  for (const p of m.parts) {
    const o = put(p.geo);
    o.position.set(p.at[0] * m.scale, STAND - 0.004 + p.at[1] * m.scale, p.at[2] * m.scale);
    o.scale.setScalar(m.scale);
    o.userData.spin = p.spin;
    spinners.push(o);
    inner.add(o);
  }
  outer.add(inner);
  outer.userData.piece = piece;
  outer.userData.inner = inner;
  outer.userData.spinners = spinners;
  return outer;
}
