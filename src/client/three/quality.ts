// Picks the graphics level from what the device shows it can do (GPU, texture limits, memory)
// rather than from "it has a touch screen". A current phone is not a weak device.
import type * as THREE from 'three';

export type Tier = 'high' | 'medium' | 'low';

export interface Gfx {
  tier: Tier;
  dpr: number;
  /** Pixel ratio to start with, and the lowest one the scene may ever step down to. */
  prStart: number;
  prFloor: number;
  /** Print density of the ring of fields and of the board centre (texture pixels per world unit). */
  ringPx: number;
  centerPx: number;
  shadow: number;
  /** Scale for the size of the props' textures. */
  propTex: number;
  maxTex: number;
  /** The finish of the picture (post.ts): 2 everything, 1 only glow and grading, 0 none. */
  finish: 0 | 1 | 2;
  gpu: string;
}

// GPUs that really are slow (old phone chips) and software renderers.
const WEAK = /Mali-(4|T[67])|Adreno \(TM\) (2|3|4|50)\d|PowerVR (SGX|Rogue G6)|SwiftShader|llvmpipe|softpipe|Software/i;

export function gpuName(r: THREE.WebGLRenderer): string {
  try {
    const gl = r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  } catch {
    return '';
  }
}

/** Low device memory (decided before the renderer exists: it sets antialiasing). */
export function lowMemory(): boolean {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return mem !== undefined && mem <= 2;
}

export function detectGfx(r: THREE.WebGLRenderer): Gfx {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const maxTex = r.capabilities.maxTextureSize;
  const gpu = gpuName(r);
  let tier: Tier;
  const forced = new URLSearchParams(location.search).get('gfx');
  if (forced === 'high' || forced === 'medium' || forced === 'low') tier = forced;
  else {
    let coarse = false;
    try {
      coarse = matchMedia('(pointer: coarse)').matches;
    } catch {}
    const nav = navigator as Navigator & { deviceMemory?: number };
    const cores = nav.hardwareConcurrency ?? 4;
    const mem = nav.deviceMemory;
    if (lowMemory() || maxTex < 4096 || WEAK.test(gpu)) tier = 'low';
    else if (!coarse) tier = maxTex >= 8192 ? 'high' : 'medium';
    // phones and tablets: a big texture limit plus enough cores (or an Apple GPU) is a current device
    else if (maxTex >= 8192 && (cores >= 6 || /Apple/i.test(gpu)) && (mem === undefined || mem >= 4)) tier = 'high';
    else tier = 'medium';
  }
  const floor = Math.min(dpr, 2);
  const touch = (() => {
    try {
      return matchMedia('(pointer: coarse)').matches;
    } catch {
      return false;
    }
  })();
  const base = {
    // 2 is enough: above that the board costs much more for a difference that is hard to see
    high: { prStart: floor, ringPx: touch ? 384 : 512, centerPx: touch ? 144 : 160, shadow: 2048, propTex: 1, finish: 2 as const },
    medium: { prStart: floor, ringPx: 320, centerPx: 128, shadow: 2048, propTex: 1, finish: touch ? (0 as const) : (1 as const) },
    low: { prStart: floor, ringPx: 224, centerPx: 96, shadow: 1024, propTex: 0.5, finish: 0 as const },
  }[tier];
  return { tier, dpr, prFloor: floor, maxTex, gpu, ...base };
}

/** What to give up, in this order, when frames stay slow: the finish of the picture and shadow detail first. */
export const STEPS = ['lens', 'finish', 'shadowRes', 'propShadows', 'shadows', 'resolution'] as const;

/** Highest pixel ratio of the battery saver. */
export const SAVER_PIXEL_RATIO = 1.5;

export interface QualityState {
  /** Size of the lamp's shadow map. */
  shadowMap: number;
  /** The props around the board cast shadows. */
  propShadows: boolean;
  /** Shadows at all. */
  shadows: boolean;
  pixelRatio: number;
  finish: 0 | 1 | 2;
}

/**
 * The drawing settings after `steps` automatic steps down (0 to STEPS.length). The battery saver
 * is always the lowest level, with a pixel ratio of at most 1.5; turned off again, the device is
 * back at the level the automatic steps had reached.
 */
export function qualityState(g: Pick<Gfx, 'shadow' | 'prStart' | 'prFloor' | 'finish'>, steps: number, saver: boolean): QualityState {
  const n = saver ? STEPS.length : Math.max(0, Math.min(STEPS.length, steps));
  return {
    shadowMap: n >= 3 ? Math.min(1024, g.shadow) : g.shadow,
    propShadows: n < 4,
    shadows: n < 5,
    pixelRatio: saver ? Math.min(g.prFloor, SAVER_PIXEL_RATIO) : n >= 6 ? g.prFloor : g.prStart,
    finish: n >= 2 ? 0 : (Math.min(g.finish, 2 - n) as 0 | 1 | 2),
  };
}

/**
 * Milliseconds from one drawn frame to the next (0 = every refresh of the screen). The menus
 * (only the slow turn of the table behind them) draw 30 frames a second, the battery saver 30 in
 * play and 20 on the menus, phones and tablets at most 60 in play; computers follow the screen.
 */
export function frameGap(o: { menu: boolean; saver: boolean; touch: boolean }): number {
  if (o.saver) return 1000 / (o.menu ? 20 : 30);
  if (o.menu) return 1000 / 30;
  if (o.touch) return 1000 / 60;
  return 0;
}

/**
 * Frame pacing: whether a screen refresh at `now` should be drawn, and when the next one may be.
 * `due` advances in steps of `gap`, so a 90 Hz screen capped at 60 still averages 60 frames.
 * `last` = 0 means nothing was drawn just before (the first frame is always drawn at once).
 */
export function pace(now: number, last: number, due: number, gap: number): { draw: boolean; due: number } {
  if (!last || gap <= 0) return { draw: true, due: now + gap };
  if (now < due - 2) return { draw: false, due };
  // more than a whole gap late (a slow frame): start again from now rather than catch up
  return { draw: true, due: now - due > gap ? now + gap : due + gap };
}
