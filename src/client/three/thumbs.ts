// Little pictures of the 3D vehicles for menus and the players strip, rendered once per
// vehicle and color with a small offscreen renderer (freed again when idle). Loaded on first
// use through core/thumbs.ts.
import * as THREE from 'three';
import type { ColorId, PieceId } from '../../engine/types';
import { PLAYER_COLORS } from '../core/colors';
import { thumbsVersion } from '../core/thumbs';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makePiece } from './pieces';

const SIZE = 320;
const cache = new Map<string, string>();
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let failed = false;
const queue: [PieceId, ColorId][] = [];
let scheduled = false;

function setup(): boolean {
  if (renderer) return true;
  if (failed) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    scene.environmentIntensity = 0.5;
    pm.dispose();
    scene.add(new THREE.HemisphereLight(0xfff2dd, 0x4a3020, 0.25));
    const sun = new THREE.DirectionalLight(0xffe8c4, 2.0);
    sun.position.set(2, 4, 3);
    scene.add(sun);
    camera = new THREE.PerspectiveCamera(25, 1, 0.1, 20);
    camera.position.set(1.0, 0.75, 1.25);
    camera.lookAt(0, 0.2, 0);
    return true;
  } catch {
    failed = true;
    return false;
  }
}

function renderOne(piece: PieceId, color: ColorId): string {
  const key = `${piece}:${color}`;
  if (!setup()) return '';
  const obj = makePiece(piece, PLAYER_COLORS[color]);
  obj.rotation.y = 0.35;
  scene!.add(obj);
  renderer!.render(scene!, camera!);
  const url = renderer!.domElement.toDataURL('image/webp', 0.9);
  scene!.remove(obj);
  cache.set(key, url);
  return url;
}

function drain(): void {
  scheduled = false;
  const start = performance.now();
  while (queue.length && performance.now() - start < 30) {
    const [p, c] = queue.shift()!;
    if (!cache.has(`${p}:${c}`)) renderOne(p, c);
  }
  thumbsVersion.set(thumbsVersion.value + 1);
  if (queue.length) schedule();
  else {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
      scene = null;
    }, 4000);
  }
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => setTimeout(drain, 0));
}

/** Image URL of a vehicle in a color; '' until it is ready (re-render on thumbsVersion). */
export function thumb(piece: PieceId, color: ColorId): string {
  const key = `${piece}:${color}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (failed) return '';
  if (!queue.some(([p, c]) => p === piece && c === color)) queue.push([piece, color]);
  schedule();
  return '';
}
