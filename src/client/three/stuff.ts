// What things are made of. Every model on the table (the metal figures, houses, the little world in
// the middle, the things round the board, the room) is built from plain shapes with one colour each;
// this one material paints what they are made of (cast metal, enamel, wood, brick, water, snow,
// windows with light behind them) per pixel, from each shape's own measurements. So a whole model
// is one mesh and one draw call, and there are no picture files.
import * as THREE from 'three';

export const KIND = {
  plain: 0, wood: 1, metal: 2, enamel: 3, cloth: 4, leaf: 5, stone: 6, snow: 7, water: 8, windows: 9, pulse: 10, brick: 11,
  rock: 12, tiles: 13, grass: 14, glass: 15, sand: 16, planks: 17, asphalt: 18, screen: 19, fire: 20, knit: 21, paper: 22, neon: 23,
} as const;
export type Kind = keyof typeof KIND;

/** A colour and what it is made of. `r` roughness, `m` metalness, `g` how much it glows (0 to 1). */
export interface Stuff {
  c: number;
  k: Kind;
  r: number;
  m: number;
  g: number;
}

const ROUGH: Partial<Record<Kind, number>> = { wood: 0.55, metal: 0.24, enamel: 0.2, cloth: 0.95, leaf: 0.85, stone: 0.9, snow: 0.8, water: 0.12, windows: 0.5, brick: 0.85, rock: 0.9, tiles: 0.7, grass: 0.95, glass: 0.06, sand: 0.95, planks: 0.6, asphalt: 0.9, screen: 0.15, knit: 1, paper: 0.8 };
const METAL: Partial<Record<Kind, number>> = { metal: 1, enamel: 0.35 };

export function of(k: Kind, c: number, o: Partial<Stuff> = {}): Stuff {
  return { c, k, r: ROUGH[k] ?? 0.55, m: METAL[k] ?? 0, g: 0, ...o };
}

/** Values the material looks at everywhere (one object each: setting `.value` is enough). */
export const world = {
  uNoise: { value: null as THREE.Texture | null },
  /** Seconds of the living board (stands still when nothing on it moves). */
  uTime: { value: 0 },
  /** 0 = a sunny day, 1 = night: how many windows are lit and how much things glow. */
  uNight: { value: 0.5 },
  /** How much more metal mirrors the room than other things do. */
  uMirror: { value: 3 },
  /** Snow that has settled on whatever faces up in the little world (0 to 1). */
  uSnow: { value: 0 },
};

// ---------- the noise every surface is painted with ----------

function lattice(n: number, cells: number, seed: number, out: Float32Array, amp: number): void {
  const lat = new Float32Array(cells * cells);
  let s = (seed * 2654435761) >>> 0;
  for (let i = 0; i < lat.length; i++) {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) >>> 0;
    lat[i] = ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  }
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * cells;
    const y0 = Math.floor(fy);
    const v = (fy - y0) ** 2 * (3 - 2 * (fy - y0));
    const r0 = y0 * cells;
    const r1 = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * cells;
      const x0 = Math.floor(fx);
      const u = (fx - x0) ** 2 * (3 - 2 * (fx - x0));
      const x1 = (x0 + 1) % cells;
      const a = lat[r0 + x0] + (lat[r0 + x1] - lat[r0 + x0]) * u;
      const b = lat[r1 + x0] + (lat[r1 + x1] - lat[r1 + x0]) * u;
      out[y * n + x] += (a + (b - a) * v) * amp;
    }
  }
}

/** R soft clouds, G finer ones, B broad ones, A plain noise; it repeats without a seam. */
export function noiseTexture(): THREE.DataTexture {
  const n = 256;
  const fbm = (cells: number, seed: number, oct: number) => {
    const out = new Float32Array(n * n);
    let norm = 0;
    for (let o = 0; o < oct; o++) {
      const amp = 0.5 ** o;
      lattice(n, cells << o, seed + o * 31, out, amp);
      norm += amp;
    }
    // stretched to the whole range
    let lo = 9;
    let hi = -9;
    for (const v of out) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (let i = 0; i < out.length; i++) out[i] = (out[i] - lo) / (hi - lo);
    void norm;
    return out;
  };
  const r = fbm(4, 1, 5);
  const g = fbm(16, 2, 4);
  const b = fbm(3, 3, 3);
  const data = new Uint8Array(n * n * 4);
  let s = 77;
  for (let i = 0; i < n * n; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data.set([r[i] * 255, g[i] * 255, b[i] * 255, s >>> 24], i * 4);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ---------- the shader ----------

const VERT_PARS = /* glsl */ `
attribute vec4 aMat;
attribute vec3 aLoc;
varying vec4 vMat;
varying vec3 vLoc;
varying vec3 vWPos;`;

const VERT_POS = /* glsl */ `
vMat = aMat; vLoc = aLoc;
#ifdef USE_COLOR
  vColor.rgb *= vColor.rgb;
#endif
{
  vec4 wp4 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4;
  #endif
  vWPos = (modelMatrix * wp4).xyz;
}`;

const FRAG_PARS = /* glsl */ `
varying vec4 vMat;
varying vec3 vLoc;
varying vec3 vWPos;
uniform sampler2D uNoise;
uniform float uTime, uNight, uMirror, uSnow;
vec3 bumpBy(vec3 n, float h) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`;

/** Works out the colour of the pixel, and leaves sRough, sMetal, sBump, sGlow, sCoat for the lines below. */
const FRAG_COLOR = /* glsl */ `
int kind = int(vMat.w * 255.0 + 0.5);
float sRough = vMat.x, sMetal = vMat.y, sBump = 0.0, sCoat = 0.0, sFuzz = 0.0, sSoak = 0.0;
vec3 sGlow = diffuseColor.rgb * vMat.z * 7.0;
{
  vec3 q = vLoc, c = diffuseColor.rgb;
  float far = length(vViewPosition), px = max(length(fwidth(q)), 1e-5);
  // pattern units per unit of the world: relief is given in pattern units
  float qs = max(px / max(length(fwidth(vWPos)), 1e-6), 0.02), id = floor(q.z * 100.0 + 0.5) * 0.01;
  // how much of a pattern with n lines per unit is still worth drawing at this distance
  #define SEEN(n) clamp(1.6 - px * (n) * 1.6, 0.0, 1.0)
  if (kind == 1 || kind == 17) {
    vec2 g = vec2(q.x * 0.9, (q.y + q.z * 1.3) * 5.0);
    float s = 1.0;
    if (kind == 17) { float b = floor(q.y * 5.0); g.x += h21(vec2(b, 3.0)) * 7.0; g.y += b * 3.7; c *= 0.82 + 0.34 * h21(vec2(b, 9.0)); float e = abs(fract(q.y * 5.0) - 0.5); s = mix(1.0, smoothstep(0.5, 0.44, e), SEEN(10.0)); }
    float a = texture2D(uNoise, g * vec2(0.4, 0.6)).r, b = texture2D(uNoise, g * vec2(0.5, 2.2) + 0.3).g;
    float n = SEEN(12.0);
    c *= (0.72 + 0.5 * mix(0.5, a, 0.4 + 0.6 * n) + 0.16 * (b - 0.5) * n) * (0.45 + 0.55 * s);
    sRough += 0.18 * (b - 0.5) * n + (1.0 - s) * 0.3; sBump = (b * 0.004 + s * 0.01) * n / qs; sCoat = 0.35;
  } else if (kind == 2) {
    // cast and polished: faint scratches and dull spots
    float a = texture2D(uNoise, q.xy * 1.7 + q.z * 1.1).r, b = texture2D(uNoise, vec2(q.x * 1.3, (q.y + q.z) * 9.0)).g;
    c *= 0.9 + 0.14 * a; sRough += (a - 0.45) * 0.16 + (b - 0.5) * 0.08 * SEEN(30.0);
  } else if (kind == 3) {
    float a = texture2D(uNoise, q.xy * 2.3 + q.z * 1.9).r;
    c *= 0.94 + 0.1 * a; sCoat = 1.0;
  } else if (kind == 4) {
    float a = texture2D(uNoise, q.xy * 0.9 + q.z * 0.6).r, n = SEEN(90.0);
    float w = sin((q.x + q.z) * 260.0) * sin((q.y - q.z) * 260.0);
    c *= 0.84 + 0.26 * a + 0.12 * w * n; sBump = a * 0.012 + w * 0.0006 * n; sFuzz = 0.5;
  } else if (kind == 5) {
    float a = texture2D(uNoise, q.xz * 2.6 + q.y * 1.7).r, b = texture2D(uNoise, q.xy * 5.0 + q.z * 6.0).g;
    c *= 0.55 + 0.5 * a + 0.5 * b * b; sBump = (a * 0.5 + b * 0.5) * 0.05 * SEEN(14.0); sFuzz = 0.5; sSoak = 0.35;
  } else if (kind == 6) {
    float a = texture2D(uNoise, q.xy * 0.8 + q.zx * 0.6).r, b = texture2D(uNoise, q.xz * 3.1 + q.y * 2.7).g;
    c *= 0.74 + 0.3 * a + 0.2 * b; sBump = (a * 0.5 + b * 0.5) * 0.02 * SEEN(16.0);
  } else if (kind == 7) {
    float a = texture2D(uNoise, vWPos.xz * 0.35 + vWPos.y * 0.2).r, b = texture2D(uNoise, vWPos.xz * 2.1 + vWPos.y).g, s = texture2D(uNoise, vWPos.xz * 7.3 + vWPos.y * 3.0).a;
    c *= (0.74 + 0.12 * a) * vec3(0.97, 1.0, 1.04); sBump = (a * 0.07 + b * 0.016) * SEEN(14.0); sSoak = 1.0; sGlow += vec3(0.8, 0.9, 1.0) * step(0.985, s) * 0.25 * SEEN(40.0);
  } else if (kind == 8) {
    // water: q.x is the distance from the shore (0 to 1), q.yz a place on it
    float t = uTime * 0.03;
    float a = texture2D(uNoise, vWPos.xz * 0.42 + vec2(t, t * 0.6)).r, b = texture2D(uNoise, vWPos.xz * 0.95 - vec2(t * 1.3, -t * 0.7)).g;
    float w = a * 0.6 + b * 0.4;
    float wave = q.x * 9.0 + (w - 0.5) * 2.4 + uTime * 0.35;
    float foam = smoothstep(0.86, 0.97, fract(wave)) * smoothstep(0.42, 0.0, q.x) + smoothstep(0.05, 0.0, q.x + (w - 0.5) * 0.06);
    c = mix(c, c * 1.7 + vec3(0.0, 0.05, 0.05), smoothstep(0.35, 0.0, q.x) * 0.55) * (0.8 + 0.42 * w);
    c = mix(c, vec3(0.93, 0.97, 0.98), clamp(foam, 0.0, 1.0) * 0.85);
    sRough += foam * 0.6; sBump = w * 0.09; sCoat = 1.0 - clamp(foam, 0.0, 1.0);
  } else if (kind == 9) {
    // a house front: q.xy counts its windows (one per unit), q.z tells fronts apart
    vec2 cell = floor(q.xy), f = fract(q.xy) - 0.5;
    float hx = h21(cell + id * 17.0), n = clamp(1.7 - max(fwidth(q.x), fwidth(q.y)) * 1.7, 0.0, 1.0);
    vec2 aa = fwidth(q.xy) * 0.7 + 0.01;
    float win = smoothstep(0.31 + aa.x, 0.31 - aa.x, abs(f.x)) * smoothstep(0.34 + aa.y, 0.34 - aa.y, abs(f.y + 0.02));
    float bar = max(smoothstep(0.03 + aa.x, 0.0, abs(f.x)), smoothstep(0.03 + aa.y, 0.0, abs(f.y - 0.08))) * 0.8;
    float share = (0.06 + 0.42 * uNight) * (0.45 + 0.9 * h21(vec2(id, 7.0)));
    float lit = mix(share * 0.75, step(1.0 - share, hx) * (0.45 + 0.55 * h21(cell + 5.0)) * (0.9 + 0.1 * sin(uTime * 0.7 + hx * 90.0)), n);
    float sill = smoothstep(0.06, 0.0, abs(f.y + 0.4)) * step(abs(f.x), 0.38);
    float wm = mix(0.42, win * (1.0 - bar), n);
    c *= 0.92 + 0.14 * texture2D(uNoise, q.xy * 0.11 + q.z).r + 0.25 * sill * n;
    c = mix(c, vec3(0.05, 0.075, 0.11), wm);
    vec3 lamp = mix(vec3(1.0, 0.46, 0.13), vec3(1.0, 0.74, 0.4), h21(cell + 2.0));
    sGlow += lamp * lit * wm * (0.35 + 1.0 * uNight);
    sRough = mix(sRough, 0.08, wm); sCoat = wm * 0.8; sBump = -wm * 0.1 * n / qs;
  } else if (kind == 10) {
    // light running along a wire: q.x is the way along it
    float p = fract(q.x * 0.35 - uTime * 0.22 + id);
    float hot = smoothstep(0.0, 0.04, p) * smoothstep(0.3, 0.04, p);
    sGlow = c * (0.5 + 5.5 * hot) * (0.35 + 0.65 * uNight); c *= 0.4;
  } else if (kind == 11) {
    vec2 b = q.xy; b.x += step(1.0, mod(b.y, 2.0)) * 0.5;
    vec2 f = abs(fract(b) - 0.5), id = floor(b), aa = fwidth(b) + 0.01;
    float n = SEEN(1.6), m = smoothstep(0.45 - aa.x, 0.47, f.x) + smoothstep(0.40 - aa.y, 0.44, f.y); m = clamp(m, 0.0, 1.0);
    float r = h21(id);
    c = mix(c * 0.92, mix(c * (0.72 + 0.5 * r), vec3(dot(c, vec3(0.33))) * 1.25 + 0.08, m * 0.75), n);
    c *= 0.88 + 0.2 * texture2D(uNoise, q.xy * 0.13).r; sBump = -m * 0.12 * n / qs;
  } else if (kind == 12) {
    // rock with snow on what is not too steep
    float a = texture2D(uNoise, q.xy * 0.6 + q.zx * 0.5).r, b = texture2D(uNoise, vec2(q.x + q.z, q.y * 2.6) * 1.6).g;
    float snowy = smoothstep(0.5, 0.78, dot(c, vec3(0.333)));
    c *= mix(vec3(0.62 + 0.42 * a + 0.34 * b), (0.74 + 0.14 * a) * vec3(0.96, 1.0, 1.05), snowy); sBump = a * 0.07 * SEEN(2.0) * (1.0 - snowy * 0.86); sSoak = snowy;
  } else if (kind == 13) {
    // roof tiles: q.x along the roof, q.y up it (one row per unit)
    float row = floor(q.y), n = SEEN(1.4); vec2 f = vec2(fract(q.x + row * 0.5), fract(q.y));
    float r = h21(vec2(floor(q.x + row * 0.5), row));
    float s = smoothstep(0.0, 0.3, f.y) * smoothstep(0.0, 0.12, min(f.x, 1.0 - f.x));
    c *= mix(0.86, (0.72 + 0.36 * r) * (0.55 + 0.5 * s), n); sBump = s * 0.22 * n / qs;
  } else if (kind == 14) {
    float a = texture2D(uNoise, vWPos.xz * 0.7).r, b = texture2D(uNoise, vWPos.xz * 3.3).g;
    c *= 0.7 + 0.34 * a + 0.3 * b; c = mix(c, c * vec3(1.35, 1.12, 0.6), smoothstep(0.5, 0.85, a) * 0.5); sBump = (a * 0.5 + b * 0.5) * 0.03 * SEEN(14.0); sFuzz = 0.35;
  } else if (kind == 15) {
    sCoat = 1.0;
  } else if (kind == 16) {
    float a = texture2D(uNoise, vWPos.xz * 0.6).r, b = texture2D(uNoise, vWPos.xz * vec2(1.6, 4.0)).g, s = texture2D(uNoise, vWPos.xz * 5.0).a;
    c *= 0.86 + 0.16 * a + 0.1 * b + 0.08 * (s - 0.5) * SEEN(40.0); sBump = (a * 0.4 + b * 0.4) * 0.03 * SEEN(14.0);
  } else if (kind == 18) {
    float a = texture2D(uNoise, vWPos.xz * 0.9).r, s = texture2D(uNoise, vWPos.xz * 6.0).a;
    c *= 0.84 + 0.22 * a + 0.12 * (s - 0.5) * SEEN(50.0);
  } else if (kind == 19) {
    // a little screen: q.xy counts its characters; q.z tells screens apart
    vec2 cell = floor(q.xy); float line = h21(vec2(cell.y - floor(uTime * 1.5 + id * 9.0), id)), len = 2.0 + line * 12.0;
    float on = step(cell.x, len) * step(0.25, h21(cell + id)) * step(abs(fract(q.y) - 0.5), 0.28);
    sGlow = c * (0.1 + 1.15 * on) * (0.4 + 0.6 * uNight); c *= 0.1; sRough = 0.12; sCoat = 1.0;
  } else if (kind == 20) {
    // flames: q.y from 0 at the foot to 1 at the tip
    float a = texture2D(uNoise, vec2(q.x * 0.6 + q.z, q.y * 0.35 - uTime * 0.6)).r;
    sGlow = mix(vec3(1.0, 0.72, 0.25), vec3(1.0, 0.22, 0.04), clamp(q.y * 0.9 + a * 0.5, 0.0, 1.0)) * (3.5 + 3.0 * a) * vMat.z; c = vec3(0.0);
  } else if (kind == 21) {
    vec2 k = q.xy; float st = abs(fract(k.x) - 0.5) * 2.0, row = fract(k.y + st * 0.5), n = SEEN(1.4);
    float v = smoothstep(0.0, 0.35, row) * smoothstep(1.0, 0.65, row) * smoothstep(0.0, 0.3, st);
    c *= mix(0.86, 0.6 + 0.5 * v, n) * (0.88 + 0.24 * texture2D(uNoise, k * 0.03).r); sBump = v * 0.3 * n / qs; sFuzz = 0.6;
  } else if (kind == 22) {
    // the edges of many sheets on top of each other
    float a = texture2D(uNoise, vec2(q.x * 0.3 + q.z * 0.3, q.y * 9.0)).a; c *= 0.9 + 0.14 * a * SEEN(60.0) + 0.03;
  } else if (kind == 23) {
    sGlow = c * (1.2 + 3.4 * uNight) * vMat.z * (0.96 + 0.04 * sin(uTime * 9.0 + id * 40.0)); c = c * 0.45 + 0.06;
  }
  diffuseColor.rgb = c;
}`;

const FRAG_NORMAL = /* glsl */ `
#ifndef PLAIN
if (sBump != 0.0) normal = bumpBy(normal, sBump);
#endif
#ifdef SETTLES
if (uSnow > 0.0 && kind != 12) {
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float dn = texture2D(uNoise, vWPos.xz * 0.9 + vWPos.y * 0.3).r * 0.6 + texture2D(uNoise, vWPos.zx * 3.7).g * 0.4;
  float lie = smoothstep(0.55, 0.8, wn.y + (dn - 0.5) * 0.7 - (1.0 - uSnow) * 0.9);
  if (kind != 8) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.73, 0.8), lie); roughnessFactor = mix(roughnessFactor, 0.85, lie); metalnessFactor *= 1.0 - lie; sCoat *= 1.0 - lie; sGlow *= 1.0 - lie; sSoak = max(sSoak, lie); }
}
#endif`;

// metal mirrors the room more than the rest does; enamel, glass and water get a clear coat on top
const FRAG_ENV = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
{
  radiance *= mix(1.0, uMirror, metalnessFactor);
  #ifdef LEAN
  if (sCoat > 0.9) {
  #else
  if (sCoat > 0.0) {
  #endif
    vec3 nn = normalize(mix(nonPerturbedNormal, normal, kind == 8 ? 0.35 : 1.0));
    float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(nn, geometryViewDir), 0.0, 1.0), 5.0);
    // what faces down mirrors the table it stands on, not the bright floor far away
    float up = smoothstep(-0.45, 0.12, inverseTransformDirection(reflect(-geometryViewDir, nn), viewMatrix).y);
    totalEmissiveRadiance += getIBLRadiance(geometryViewDir, nn, 0.08) * fr * sCoat * uMirror * (0.12 + 0.88 * up);
  }
}
#endif`;

const FRAG_LIGHT = /* glsl */ `
{
  // the lamp mirrored in polished metal stays a glint, it never whites out a whole flat stand
  reflectedLight.directSpecular /= 1.0 + max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b)) * 0.55;
  #if NUM_SPOT_LIGHTS > 0
  if (sSoak > 0.0) {
    // light that soaks through leaves and snow
    vec3 kd = normalize(spotLights[0].position - geometryPosition);
    float nl = dot(normal, kd);
    reflectedLight.directDiffuse += diffuseColor.rgb * spotLights[0].color * sSoak * 0.12 * max(0.0, (nl + 0.5) / 1.5 - max(nl, 0.0)) * vec3(0.8, 0.9, 1.05);
  }
  #endif
  if (sFuzz > 0.0) {
    float rim = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 3.0);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * (ambientLightColor + 0.25) * rim * sFuzz * 0.5;
  }
}`;

/**
 * Lean shading for phones that draw without a finish (Gfx.finish 0): the soft light of the room is part of the sky
 * light (BoardScene.setRoom) and only metal and gloss look up what they mirror. Looking it up for every pixel of
 * paper and cloth took half the time of a frame.
 */
THREE.ShaderChunk.lights_fragment_maps = `
#if defined( LEAN ) && defined( STANDARD )
  #if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
    if (metalnessFactor > 0.04 || roughnessFactor < 0.3) radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness);
  #endif
#else
${THREE.ShaderChunk.lights_fragment_maps}
#endif`;

// Lean shadows: two smooth lookups across the edge instead of five on a turned disc.
const DISC = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample[\s\S]*?\* 0\.2;/;
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  DISC,
  (five) => `
#ifdef LEAN
  shadow = (texture(shadowMap, vec3(shadowCoord.xy + texelSize * vec2(0.6, 0.35), shadowCoord.z)) + texture(shadowMap, vec3(shadowCoord.xy - texelSize * vec2(0.6, 0.35), shadowCoord.z))) * 0.5;
#else
  ${five}
#endif`,
);

/** Lean shading on or off for everything under `root`. */
export function setLean(root: THREE.Object3D, on: boolean): void {
  const set = (m: THREE.Material) => {
    if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial || (m.defines?.LEAN !== undefined) === on) return;
    if (on) m.defines = { ...m.defines, LEAN: '' };
    else delete m.defines!.LEAN;
    m.needsUpdate = true;
  };
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    for (const x of Array.isArray(m) ? m : m ? [m] : []) set(x);
  });
}

let rich = true;
const all = new Set<THREE.Material>();

/** The material of every built thing. `settles`: snow can lie on it (the little world in the middle). */
export function stuffMaterial(o: THREE.MeshStandardMaterialParameters = {}, settles = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, ...o });
  m.defines = { ...(m.defines ?? {}) };
  if (settles) m.defines.SETTLES = 1;
  if (!rich) m.defines.PLAIN = 1;
  all.add(m);
  m.addEventListener('dispose', () => all.delete(m));
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, world);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_POS}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `${FRAG_PARS}\nvoid main() {`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = clamp(sRough, 0.03, 1.0); metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FRAG_NORMAL}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sGlow;')
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${FRAG_ENV}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${FRAG_LIGHT}`)
      // a mirror of the sun is brighter than half floats can hold
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = min(max(gl_FragColor.rgb, vec3(0.0)), vec3(24.0));');
  };
  m.customProgramCacheKey = () => 'stuff';
  return m;
}

/** The lightest quality leaves out the relief of the surfaces. */
export function setRich(on: boolean): void {
  if (on === rich) return;
  rich = on;
  for (const m of all) {
    if (on) delete m.defines!.PLAIN;
    else m.defines!.PLAIN = 1;
    m.needsUpdate = true;
  }
}

let shared: THREE.MeshStandardMaterial | null = null;
let settling: THREE.MeshStandardMaterial | null = null;
/** The one material of everything on the table; with `snow`, the one snow can lie on. */
export function stuff(snow = false): THREE.MeshStandardMaterial {
  if (!world.uNoise.value) world.uNoise.value = noiseTexture();
  if (snow) return (settling ??= stuffMaterial({}, true));
  return (shared ??= stuffMaterial());
}

/** After a lost WebGL context. */
export function restoreStuff(): void {
  if (world.uNoise.value) world.uNoise.value.needsUpdate = true;
}
