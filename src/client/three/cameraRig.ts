// The camera: follows the action by itself; drag turns, two fingers pan, pinch/wheel zoom.
// Everything is clamped to the board so the view can never get lost.
import * as THREE from 'three';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  dist: number;
}

const TAU = Math.PI * 2;
const wrapAngle = (a: number) => ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  private cur: Pose = { x: 0, z: 0, yaw: 0, pitch: 1.0, dist: 14 };
  private goal: Pose = { ...this.cur };
  private w = 1;
  private h = 1;
  insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Board edge length (for clamps). */
  boardSize = 12;
  /** 'follow' = the game moves the camera; 'free' = the player does. */
  mode: 'follow' | 'free' = 'follow';
  /** The last follow goal, restored by follow(). */
  private followGoal: Pose = { ...this.cur };
  /** Radius that the follow goal has to show (0 = none yet). */
  private followR = 0;
  onModeChange: (mode: 'follow' | 'free') => void = () => {};
  /** Slow turn on the title screen. */
  idleSpin = false;
  /** A jolt of the camera (units); it dies away by itself. */
  private jolt = 0;
  private joltAt = 0;
  /** Lowest pitch the player can turn to (keeps props from hiding the board, and the room in view). */
  minPitch = 0.42;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  }

  resize(w: number, h: number): void {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.camera.aspect = this.w / this.h;
    this.applyOffset();
  }

  setInsets(i: Insets): void {
    this.insets = i;
    this.applyOffset();
    // what the camera was asked to show has to fit the new free area too
    // (e.g. the tall result sheet at game over)
    if (this.followR > 0) {
      this.followGoal.dist = Math.min(this.fitDistance(this.followR), this.maxDist());
      if (this.mode === 'follow') this.goal.dist = this.followGoal.dist;
    }
  }

  private applyOffset(): void {
    const { top, right, bottom, left } = this.insets;
    const freeW = Math.max(50, this.w - left - right);
    const freeH = Math.max(50, this.h - top - bottom);
    const dx = left + freeW / 2 - this.w / 2;
    const dy = top + freeH / 2 - this.h / 2;
    this.camera.setViewOffset(this.w, this.h, -dx, -dy, this.w, this.h);
    this.camera.updateProjectionMatrix();
  }

  /** Camera distance that shows a circle of radius r in the free part of the screen. */
  fitDistance(r: number): number {
    const { top, right, bottom, left } = this.insets;
    const freeW = Math.max(80, this.w - left - right);
    const freeH = Math.max(80, this.h - top - bottom);
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const hv = Math.atan((tanV * freeH) / this.h);
    const hh = Math.atan((tanV * freeW) / this.h);
    return r / Math.sin(Math.min(hv, hh));
  }

  get portrait(): boolean {
    return this.h > this.w * 1.1;
  }

  private maxDist(): number {
    return this.fitDistance(this.boardSize * 0.62) * 1.25;
  }

  /** Look at a point from a side (yaw) so that a circle of radius r fits. */
  lookAt(x: number, z: number, r: number, yaw: number, pitch = 0.98, instant = false): void {
    const goal: Pose = { x, z, yaw, pitch, dist: Math.min(this.fitDistance(r), this.maxDist()) };
    this.followGoal = goal;
    this.followR = r;
    if (this.mode !== 'follow') return;
    this.goal = { ...goal };
    if (instant) this.cur = { ...goal };
  }

  follow(): void {
    this.mode = 'follow';
    this.goal = { ...this.followGoal };
    this.onModeChange('follow');
  }

  private toFree(): void {
    if (this.mode !== 'free') {
      this.mode = 'free';
      this.onModeChange('free');
    }
  }

  rotate(dx: number, dy: number): void {
    this.toFree();
    this.goal.yaw -= dx * 0.008;
    this.goal.pitch = THREE.MathUtils.clamp(this.goal.pitch + dy * 0.006, this.minPitch, 1.45);
  }

  pan(dx: number, dy: number): void {
    this.toFree();
    const k = (this.goal.dist / this.h) * 0.9;
    const c = Math.cos(this.goal.yaw);
    const s = Math.sin(this.goal.yaw);
    // screen right = (cos yaw, -sin yaw); screen up (on the table) = (-sin yaw, -cos yaw)
    this.goal.x += (-dx * c + dy * -s) * k;
    this.goal.z += (dx * s + dy * -c) * k;
    this.clampGoal();
  }

  /**
   * Closest zoom: about two fields across the shorter side of the screen. Closer than that a
   * phone would show part of one field (and magnify the print far past its resolution).
   */
  minDist(): number {
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    return Math.max(2.2, 1 / (tanV * Math.min(1, this.w / this.h)));
  }

  zoom(factor: number): void {
    this.toFree();
    this.goal.dist = THREE.MathUtils.clamp(this.goal.dist * factor, this.minDist(), this.maxDist());
  }

  private clampGoal(): void {
    const lim = this.boardSize * 0.5;
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, -lim, lim);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, -lim, lim);
  }

  shake(amount: number): void {
    this.jolt = Math.max(this.jolt, amount);
  }

  /** Advance towards the goal. Returns true while still moving. */
  update(dt: number): boolean {
    this.jolt = this.jolt > 0.002 ? this.jolt * Math.exp(-dt * 7) : 0;
    this.joltAt += dt;
    if (this.idleSpin) this.goal.yaw += dt * 0.08;
    const k = 1 - Math.exp(-dt * 5.5);
    const c = this.cur;
    const g = this.goal;
    const dyaw = wrapAngle(g.yaw - c.yaw);
    c.x += (g.x - c.x) * k;
    c.z += (g.z - c.z) * k;
    c.yaw += dyaw * k;
    c.pitch += (g.pitch - c.pitch) * k;
    c.dist += (g.dist - c.dist) * k;
    this.place();
    const moving =
      Math.abs(g.x - c.x) > 0.002 || Math.abs(g.z - c.z) > 0.002 || Math.abs(dyaw) > 0.0005 || Math.abs(g.pitch - c.pitch) > 0.0005 || Math.abs(g.dist - c.dist) > 0.003;
    return moving || this.idleSpin || this.jolt > 0;
  }

  private place(): void {
    const c = this.cur;
    const cp = Math.cos(c.pitch);
    this.camera.position.set(c.x + Math.sin(c.yaw) * cp * c.dist, Math.sin(c.pitch) * c.dist, c.z + Math.cos(c.yaw) * cp * c.dist);
    this.camera.lookAt(c.x, 0.1, c.z);
    if (this.jolt > 0) {
      const t = this.joltAt * 38;
      this.camera.translateX(Math.sin(t) * this.jolt);
      this.camera.translateY(Math.sin(t * 1.31 + 1) * this.jolt);
    }
  }

  get distance(): number {
    return this.cur.dist;
  }

  /** Attach pointer, touch and wheel controls to the canvas. */
  attach(el: HTMLElement, onTap: (x: number, y: number) => void, invalidate: () => void): () => void {
    const pts = new Map<number, { x: number; y: number }>();
    let start = { x: 0, y: 0, t: 0 };
    let moved = 0;
    let pinch = 0;
    let mid = { x: 0, y: 0 };
    let button = 0;
    // A tap is handled on finger-up and can open a field's card at once. The browser's own click for
    // that tap comes after it, on whatever is under the finger by then (the card's backdrop, which shut
    // the card again, or one of its buttons). Cancelling the touch end of a handled tap stops that click.
    let tapped = false;
    const down = (e: PointerEvent) => {
      tapped = false;
      el.setPointerCapture?.(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        start = { x: e.clientX, y: e.clientY, t: performance.now() };
        moved = 0;
        button = e.button === 2 || e.ctrlKey || e.shiftKey ? 2 : 0;
      }
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
        mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        moved = 99;
      }
    };
    const move = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (pts.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved < 6) return;
        if (button === 2) this.pan(dx, dy);
        else this.rotate(dx, dy);
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (pinch > 0 && d > 0) this.zoom(pinch / d);
        this.pan(m.x - mid.x, m.y - mid.y);
        pinch = d;
        mid = m;
      }
      invalidate();
    };
    const up = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size === 0 && moved < 8 && performance.now() - start.t < 600) {
        tapped = e.pointerType !== 'mouse';
        const r = el.getBoundingClientRect();
        onTap(e.clientX - r.left, e.clientY - r.top);
      }
      if (pts.size === 1) {
        const [a] = [...pts.values()];
        start = { x: a.x, y: a.y, t: 0 };
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      this.zoom(Math.exp(e.deltaY * 0.0012));
      invalidate();
    };
    const ctx = (e: Event) => e.preventDefault();
    const touchEnd = (e: Event) => {
      if (tapped && e.cancelable) e.preventDefault();
      tapped = false;
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('touchend', touchEnd, { passive: false });
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', ctx);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('touchend', touchEnd);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('contextmenu', ctx);
    };
  }
}
