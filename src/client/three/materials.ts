// Textures and shared materials. Everything is drawn in the browser: no image files, no
// requests. The wood pictures themselves are made in woodArt.ts.
import * as THREE from 'three';
import { wood, woodDone } from './woodArt';

const textures: THREE.Texture[] = [];

/** All textures made here (re-uploaded after a lost WebGL context). */
export function allTextures(): THREE.Texture[] {
  return textures;
}

/** Forget and free a texture made with canvasTexture (when it is replaced). */
export function releaseTexture(t: THREE.Texture | null | undefined): void {
  if (!t) return;
  const i = textures.indexOf(t);
  if (i >= 0) textures.splice(i, 1);
  t.dispose();
}

const painted = new Set<PaintedTexture>();

/**
 * A texture drawn into a canvas whose pixels are given back as soon as they are on the GPU
 * (a 4k canvas is 64 MB of memory on its own). It is drawn again when needed: a new language,
 * a rule that changes the print, or a lost WebGL context (see restoreTextures).
 */
export class PaintedTexture {
  readonly tex: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  constructor(
    readonly w: number,
    readonly h: number,
    private draw: (c: HTMLCanvasElement) => void,
    opts: { srgb?: boolean; anisotropy?: number; repeat?: boolean; keep?: boolean } = {},
  ) {
    this.canvas = document.createElement('canvas');
    this.tex = new THREE.CanvasTexture(this.canvas);
    if (opts.srgb !== false) this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.wrapS = this.tex.wrapT = opts.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    this.tex.anisotropy = opts.anisotropy ?? 4;
    if (!opts.keep) {
      this.tex.onUpdate = () => {
        this.canvas.width = this.canvas.height = 1;
      };
    }
    painted.add(this);
    this.redraw();
  }

  /** Draw again (optionally with a new drawing) and upload on the next frame. */
  redraw(draw?: (c: HTMLCanvasElement) => void): void {
    if (draw) this.draw = draw;
    this.canvas.width = this.w;
    this.canvas.height = this.h;
    this.draw(this.canvas);
    this.tex.needsUpdate = true;
  }

  /** Bytes on the GPU with mipmaps (RGBA). */
  get bytes(): number {
    return Math.round(this.w * this.h * 4 * (this.tex.generateMipmaps ? 4 / 3 : 1));
  }

  dispose(): void {
    painted.delete(this);
    this.tex.dispose();
    this.canvas.width = this.canvas.height = 1;
  }
}

/** After a lost WebGL context: draw the freed canvases again and re-upload everything. */
export function restoreTextures(): void {
  for (const p of painted) p.redraw();
  for (const t of textures) t.needsUpdate = true;
}

export function canvasTexture(c: HTMLCanvasElement, repeat = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  textures.push(t);
  return t;
}

let cache: Materials | null = null;

export interface Materials {
  woodLight: THREE.MeshStandardMaterial;
  woodMid: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  table: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  cream: THREE.MeshStandardMaterial;
  sign: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  lamp: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  towerPaint: THREE.MeshStandardMaterial;
  boardEdge: THREE.MeshStandardMaterial;
  pip: THREE.MeshStandardMaterial;
  paintGrain: THREE.Texture;
  paint(color: string): THREE.MeshStandardMaterial;
}

export function materials(): Materials {
  if (cache) return cache;
  const light = canvasTexture(wood('light'));
  const mid = canvasTexture(wood('mid'));
  const dark = canvasTexture(wood('dark'));
  const grain = canvasTexture(wood('grain'));
  const tableTex = canvasTexture(wood('table'), 1);
  woodDone();
  const paints = new Map<string, THREE.MeshStandardMaterial>();
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  cache = {
    woodLight: std({ map: light, roughness: 0.62 }),
    woodMid: std({ map: mid, roughness: 0.6 }),
    woodDark: std({ map: dark, roughness: 0.6 }),
    table: std({ map: tableTex, roughness: 0.58, color: 0xd8c2a8 }),
    glass: std({ color: 0x1f3346, roughness: 0.22, metalness: 0.15 }),
    tire: std({ color: 0x2c2724, roughness: 0.85 }),
    cream: std({ color: 0xf4ead6, map: grain, roughness: 0.5 }),
    sign: std({ color: 0xf6c94a, map: grain, roughness: 0.45, emissive: 0x2a1c00, emissiveIntensity: 0.2 }),
    metal: std({ color: 0xc8c3ba, roughness: 0.35, metalness: 0.55 }),
    lamp: std({ color: 0xfff4d6, roughness: 0.3, emissive: 0xffe9b0, emissiveIntensity: 0.35 }),
    roof: std({ color: 0x3f8f5a, map: grain, roughness: 0.5 }),
    towerPaint: std({ color: 0xb8423a, map: grain, roughness: 0.48 }),
    boardEdge: std({ color: 0x2f4c3c, roughness: 0.8 }),
    pip: std({ color: 0x2a1a10, roughness: 0.7 }),
    paintGrain: grain,
    paint(color: string) {
      let m = paints.get(color);
      if (!m) {
        m = std({ color: new THREE.Color(color), map: grain, roughness: 0.42, metalness: 0.02 });
        paints.set(color, m);
      }
      return m;
    },
  };
  return cache;
}
