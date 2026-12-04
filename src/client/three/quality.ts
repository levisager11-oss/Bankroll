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
    high: { prStart: Math.min(dpr, 2.5), ringPx: touch ? 384 : 512, centerPx: touch ? 144 : 160, shadow: 2048, propTex: 1 },
    medium: { prStart: floor, ringPx: 320, centerPx: 128, shadow: 2048, propTex: 1 },
    low: { prStart: floor, ringPx: 224, centerPx: 96, shadow: 1024, propTex: 0.5 },
  }[tier];
  return { tier, dpr, prFloor: floor, maxTex, gpu, ...base };
}
