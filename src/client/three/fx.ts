// The big moments: coins that fly from player to player, dust under a new building, light over a
// complete district, snow, sparks and confetti. Nothing here takes part in the game, casts a shadow
// or moves the lamp's shadow map; everything disappears by itself.
import * as THREE from 'three';
import { ease } from './tween';
import { Kit, type V3 } from './kit';
import { stuff } from './stuff';
import { coin } from './worlds';

const MAX = 700;
const COINS = 60;
const SCRAPS = 240;

interface Run {
  start: number;
  ms: number;
  step: (t: number) => void;
  end: () => void;
}
interface Flight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  ms: number;
  high: number;
  spin: number;
  axis: THREE.Vector3;
}
interface Scrap {
  p: THREE.Vector3;
  v: THREE.Vector3;
  start: number;
  life: number;
  a: number;
  b: number;
}

const between = (a: number, b: number) => a + Math.random() * (b - a);
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();

/** Light that rises from a field: walls and floor of a box, brightest at the foot. */
const CURTAIN = {
  vertexShader: 'varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec3 vP; varying vec3 vN; uniform vec3 uColor; uniform float uT;
    void main() {
      float on = smoothstep(0.0, 0.14, uT) * smoothstep(1.0, 0.45, uT), a;
      if (vN.y > 0.5) { vec2 e = 0.5 - abs(vP.xz); a = 0.22 + 0.9 * exp(-min(e.x, e.y) * 14.0); }
      else a = pow(1.0 - vP.y, 2.4) * 0.75;
      float line = smoothstep(0.08, 0.0, abs(vP.y - uT * 1.25)) * (vN.y > 0.5 ? 0.0 : 0.6);
      gl_FragColor = vec4(uColor * (a + line) * on, 0.0);
    }`,
};
/** A ring that runs outwards over the board. */
const RING = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uT;
    void main() {
      float r = length(vUv), at = 0.1 + 0.74 * (1.0 - pow(1.0 - uT, 2.5));
      float a = smoothstep(0.15, 0.0, abs(r - at)) * (1.0 - uT) + smoothstep(at, 0.0, r) * 0.35 * pow(1.0 - uT, 2.0);
      gl_FragColor = vec4(uColor * a, 0.0);
    }`,
};

function curtainGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const quad = (p: V3[], n: V3) => {
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(...p[i]);
      nor.push(...n);
    }
  };
  for (const s of [-0.5, 0.5]) {
    quad([[-0.5, 0, s], [0.5, 0, s], [0.5, 1, s], [-0.5, 1, s]], [0, 0, 1]);
    quad([[s, 0, -0.5], [s, 0, 0.5], [s, 1, 0.5], [s, 1, -0.5]], [1, 0, 0]);
  }
  quad([[-0.5, 0.01, -0.5], [-0.5, 0.01, 0.5], [0.5, 0.01, 0.5], [0.5, 0.01, -0.5]], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export type Spot = { x: number; z: number; w: number; d: number; rot: number };

export class Fx {
  readonly group = new THREE.Group();
  private runs: Run[] = [];
  private flights: (Flight | null)[] = new Array(COINS).fill(null);
  private scraps: (Scrap | null)[] = new Array(SCRAPS).fill(null);
  private coins: THREE.InstancedMesh | null = null;
  private paper: THREE.InstancedMesh | null = null;
  private dots: THREE.Points;
  private dotMat: THREE.ShaderMaterial;
  private at = 0;
  private now = 0;
  private dotsUntil = 0;
  private curtain: THREE.BufferGeometry | null = null;
  private plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  /** Fewer of everything on weak devices. */
  share = 1;
  /** Called when something starts (to draw frames until it is over). */
  wake: () => void = () => {};

  constructor(private floor: number) {
    const g = new THREE.BufferGeometry();
    for (const [name, n] of [['position', 3], ['aVel', 3], ['aCol', 4], ['aLife', 4], ['aKind', 1]] as const) {
      const a = new THREE.Float32BufferAttribute(new Float32Array(MAX * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    this.dotMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uT: { value: 0 }, uPx: { value: 800 }, uFloor: { value: floor } },
      vertexShader: `
        attribute vec3 aVel; attribute vec4 aCol, aLife; attribute float aKind;
        uniform float uT, uPx, uFloor; varying vec4 vCol; varying float vKind, vT;
        void main() {
          // aLife: when it began, how long it lasts, its size, how it falls
          float s = uT - aLife.x, t = s / max(aLife.y, 0.001);
          vCol = aCol; vKind = aKind; vT = t;
          if (s < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; return; }
          float drag = aKind > 1.5 ? 0.4 : 3.0;
          vec3 p = position + aVel * (1.0 - exp(-drag * s)) / drag + vec3(0.0, -0.5 * aLife.w * s * s, 0.0);
          if (aKind > 1.5) { p.xz += 0.12 * vec2(sin(uT * 1.3 + position.x * 9.0), cos(uT * 1.1 + position.z * 9.0)); p.y = max(p.y, uFloor + 0.015); }
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float grow = aKind < 0.5 ? 0.35 + 1.3 * sqrt(t) : aKind < 1.5 ? 1.0 - t * 0.6 : 1.0;
          gl_PointSize = aLife.z * grow * uPx / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec4 vCol; varying float vKind, vT;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q), a;
          if (vKind < 0.5) a = pow(max(0.0, 1.0 - r * r), 1.5) * (1.0 - vT) * smoothstep(0.0, 0.08, vT);
          else if (vKind < 1.5) a = (max(0.0, 1.0 - r) * max(0.0, 1.0 - r) + 0.7 * max(0.0, 1.0 - 9.0 * min(abs(q.x), abs(q.y))) * max(0.0, 1.0 - r)) * (1.0 - vT * vT);
          else a = smoothstep(1.0, 0.45, r) * smoothstep(1.0, 0.8, vT);
          a = min(a, 1.0) * vCol.a;
          float add = vKind > 0.5 && vKind < 1.5 ? 1.0 : 0.0;
          gl_FragColor = vec4(vCol.rgb * a, a * (1.0 - add));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dots = new THREE.Points(g, this.dotMat);
    this.dots.frustumCulled = false;
    this.dots.visible = false;
    this.dots.renderOrder = 6;
    this.group.add(this.dots);
  }

  get active(): boolean {
    return this.runs.length > 0 || this.now < this.dotsUntil || this.flights.some(Boolean) || this.scraps.some(Boolean);
  }

  /** Height of the drawn picture in pixels times the lens (so dots keep their size on the table). */
  resize(px: number): void {
    this.dotMat.uniforms.uPx.value = px;
  }

  // ---------- building blocks ----------

  private run(ms: number, delay: number, step: (t: number) => void, end: () => void): void {
    this.runs.push({ start: performance.now() + delay, ms, step, end });
    this.wake();
  }

  private dot(p: THREE.Vector3 | V3, v: V3, color: THREE.Color, alpha: number, life: number, size: number, fall: number, kind: 0 | 1 | 2, delay = 0): void {
    const g = this.dots.geometry;
    const i = this.at;
    this.at = (i + 1) % MAX;
    const t = performance.now() / 1000 + delay;
    const [x, y, z] = Array.isArray(p) ? p : [p.x, p.y, p.z];
    const set = (name: string, ...o: number[]) => {
      const a = g.getAttribute(name) as THREE.BufferAttribute;
      a.array.set(o, i * a.itemSize);
      a.needsUpdate = true;
    };
    set('position', x, y, z);
    set('aVel', ...v);
    set('aCol', color.r, color.g, color.b, alpha);
    set('aLife', t - this.zero, life, size, fall);
    set('aKind', kind);
    this.dots.visible = true;
    this.dotsUntil = Math.max(this.dotsUntil, (t + life) * 1000);
    this.wake();
  }
  /** Seconds are counted from here: shaders lose the fine steps of big numbers. */
  private zero = performance.now() / 1000;

  // ---------- moments ----------

  /** A puff of dust where something heavy lands. */
  dust(x: number, z: number, size = 1, color = 0xe9dcc4): void {
    const c = new THREE.Color(color);
    const n = Math.round(16 * this.share);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      const s = between(0.7, 1.5) * size;
      this.dot([x + Math.cos(a) * 0.1 * size, this.floor + 0.04, z + Math.sin(a) * 0.1 * size], [Math.cos(a) * s, between(0.15, 0.6) * size, Math.sin(a) * s], c, between(0.25, 0.5), between(0.5, 0.95), between(0.16, 0.3) * size, 0, 0);
    }
  }

  /** Sparks that shoot up and fall. */
  sparks(x: number, y: number, z: number, n: number, color: THREE.ColorRepresentation, power = 1): void {
    const c = new THREE.Color(color).multiplyScalar(2.4);
    for (let i = 0; i < n * this.share; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.sqrt(Math.random()) * 1.7 * power;
      this.dot([x, y, z], [Math.cos(a) * s, between(1.6, 4.2) * power, Math.sin(a) * s], c, 1, between(0.5, 1.2), between(0.05, 0.12), 3.4, 1);
    }
  }

  /** Coins fly in an arc from one place to another. */
  pay(from: V3, to: V3, count: number, ms: number): void {
    if (ms <= 0) return;
    if (!this.coins) {
      const k = new Kit();
      coin(k, [0, 0, 0], [0, 0, 0], 0.15);
      this.coins = new THREE.InstancedMesh(k.build(), stuff(), COINS);
      this.coins.frustumCulled = false;
      this.coins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < COINS; i++) this.coins.setMatrixAt(i, _m.makeScale(0, 0, 0));
      this.group.add(this.coins);
    }
    const far = Math.hypot(to[0] - from[0], to[2] - from[2]);
    const n = Math.max(3, Math.round(count * this.share));
    const now = performance.now();
    for (let i = 0; i < n; i++) {
      const slot = this.flights.findIndex((f) => !f);
      if (slot < 0) break;
      const j = (r: number) => between(-r, r);
      this.flights[slot] = {
        from: new THREE.Vector3(from[0] + j(0.08), from[1] + 0.15, from[2] + j(0.08)),
        to: new THREE.Vector3(to[0] + j(0.2), to[1] + 0.02, to[2] + j(0.2)),
        start: now + (i / n) * ms * 0.45,
        ms: ms * between(0.5, 0.62),
        high: 0.7 + far * 0.13 + j(0.25),
        spin: between(9, 16) * (Math.random() > 0.5 ? 1 : -1),
        axis: new THREE.Vector3(j(1), j(0.2), j(1)).normalize(),
      };
    }
    this.wake();
  }

  /** Light rises from these fields, one after the other. */
  glow(spots: Spot[], color: THREE.ColorRepresentation, ms: number, power = 1): void {
    this.curtain ??= curtainGeometry();
    spots.forEach((s, i) => {
      const m = new THREE.ShaderMaterial({ ...CURTAIN, uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(1.5 * power) }, uT: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
      const o = new THREE.Mesh(this.curtain!, m);
      o.position.set(s.x, this.floor, s.z);
      o.rotation.y = s.rot;
      o.scale.set(s.w * 0.98, 0.9, s.d * 0.98);
      o.visible = false;
      o.renderOrder = 5;
      this.group.add(o);
      this.run(ms, i * ms * 0.13, (t) => {
        o.visible = true;
        m.uniforms.uT.value = t;
      }, () => {
        this.group.remove(o);
        m.dispose();
      });
      const c = new THREE.Color(color).multiplyScalar(2);
      for (let k = 0; k < 9 * this.share; k++) {
        const u = between(-0.5, 0.5) * s.w;
        const v = between(-0.5, 0.5) * s.d;
        const cs = Math.cos(s.rot);
        const sn = Math.sin(s.rot);
        this.dot([s.x + u * cs + v * sn, this.floor + 0.02, s.z - u * sn + v * cs], [0, between(0.7, 2.2), 0], c, 0.9, between(0.7, 1.4), between(0.03, 0.08), 0, 1, (i * ms * 0.13) / 1000 + Math.random() * 0.4);
      }
    });
  }

  /** A ring of light runs over the board. */
  ring(x: number, z: number, r: number, color: THREE.ColorRepresentation, ms: number): void {
    const m = new THREE.ShaderMaterial({ ...RING, uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(1.6) }, uT: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    const o = new THREE.Mesh(this.plane, m);
    o.position.set(x, this.floor + 0.012, z);
    o.scale.setScalar(r * 2);
    o.renderOrder = 4;
    this.group.add(o);
    this.run(ms, 0, (t) => (m.uniforms.uT.value = t), () => {
      this.group.remove(o);
      m.dispose();
    });
  }

  /** Snow falls on these places. */
  snow(spots: Spot[], seconds: number): void {
    const c = new THREE.Color(0xdfeaf8);
    const n = Math.round(Math.min(MAX * 0.8, spots.length * 70) * this.share);
    for (let i = 0; i < n; i++) {
      const s = spots[i % spots.length];
      const q = Math.max(s.w, s.d) * 0.75;
      this.dot([s.x + between(-q, q), this.floor + between(1.6, 2.6), s.z + between(-q, q)], [between(-0.1, 0.1), between(-1.3, -0.8), between(-0.1, 0.1)], c, 0.95, between(2, 3), between(0.035, 0.07), 0, 2, Math.random() * seconds);
    }
  }

  /** Confetti from two sides over the board. */
  confetti(S: number, colors: string[]): void {
    if (!this.paper) {
      const g = new THREE.PlaneGeometry(0.27, 0.16);
      this.paper = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.45 }), SCRAPS);
      this.paper.frustumCulled = false;
      this.paper.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(this.paper);
    }
    const now = performance.now();
    const c = new THREE.Color();
    for (let i = 0; i < SCRAPS; i++) {
      const on = i < SCRAPS * this.share;
      this.paper.setMatrixAt(i, _m.makeScale(0, 0, 0));
      if (!on) continue;
      const side = i % 2 ? 1 : -1;
      const wave = Math.floor(i / (SCRAPS / 3));
      this.scraps[i] = {
        p: new THREE.Vector3(side * S * 0.56, this.floor + 0.3, between(-0.25, 0.25) * S),
        v: new THREE.Vector3(-side * between(3, 11), between(8, 17), between(-3.5, 3.5)),
        start: now + wave * 420 + Math.random() * 180,
        life: between(3.6, 5.4),
        a: between(4, 9),
        b: Math.random() * 6.28,
      };
      this.paper.setColorAt(i, c.set(colors[i % colors.length]));
    }
    if (this.paper.instanceColor) this.paper.instanceColor.needsUpdate = true;
    for (const s of [-1, 1]) this.sparks(s * S * 0.56, this.floor + 0.2, 0, 26, 0xffd36a, 1.4);
    this.wake();
  }

  // ---------- each frame ----------

  update(now: number): void {
    this.now = now;
    this.dotMat.uniforms.uT.value = now / 1000 - this.zero;
    this.dots.visible = now < this.dotsUntil;
    for (const r of [...this.runs]) {
      if (now < r.start) continue;
      const t = Math.min(1, (now - r.start) / r.ms);
      r.step(t);
      if (t >= 1) {
        r.end();
        this.runs.splice(this.runs.indexOf(r), 1);
      }
    }
    if (this.coins && this.flights.some(Boolean)) {
      this.flights.forEach((f, i) => {
        if (!f) return;
        const s = now - f.start;
        const t = s / f.ms;
        if (t < 0) return;
        if (t >= 1.7) {
          this.coins!.setMatrixAt(i, _m.makeScale(0, 0, 0));
          this.flights[i] = null;
          return;
        }
        const k = Math.min(1, t);
        _p.lerpVectors(f.from, f.to, ease.inOut(k));
        // up in an arc, down with a small bounce
        _p.y += Math.sin(Math.PI * k) * f.high + (t > 1 ? Math.abs(Math.sin((t - 1) * Math.PI * 2.4)) * 0.09 * Math.max(0, 1 - (t - 1) * 2.4) : 0);
        _q.setFromAxisAngle(f.axis, t < 1 ? (1 - k) * f.spin : 0);
        const q = Math.min(1, t * 6) * (t > 1.35 ? Math.max(0, 1 - (t - 1.35) / 0.35) : 1);
        this.coins!.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(q)));
        if (t < 1 && Math.random() < 0.12 * this.share) this.dot(_p, [0, 0, 0], new THREE.Color(2.2, 1.5, 0.5), 0.8, 0.35, 0.09, 0, 1);
      });
      this.coins.instanceMatrix.needsUpdate = true;
      this.coins.visible = this.flights.some(Boolean);
    }
    if (this.paper && this.scraps.some(Boolean)) {
      this.scraps.forEach((c, i) => {
        if (!c) return;
        const s = (now - c.start) / 1000;
        if (s < 0) return;
        if (s >= c.life) {
          this.paper!.setMatrixAt(i, _m.makeScale(0, 0, 0));
          this.scraps[i] = null;
          return;
        }
        const d = (1 - Math.exp(-2.1 * s)) / 2.1;
        _p.set(c.p.x + c.v.x * d + Math.sin(s * 2.2 + c.b) * 0.25, c.p.y + c.v.y * d - 1.75 * s, c.p.z + c.v.z * d + Math.cos(s * 1.9 + c.b) * 0.25);
        const lies = _p.y < this.floor + 0.03;
        if (lies) _p.y = this.floor + 0.02 + i * 0.0002;
        _q.setFromEuler(lies ? _e.set(-Math.PI / 2, 0, c.b, 'YXZ') : _e.set(s * c.a, c.b + s * 1.3, s * c.a * 0.4, 'YXZ'));
        this.paper!.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(Math.min(1, (c.life - s) * 2.5))));
      });
      this.paper.instanceMatrix.needsUpdate = true;
      this.paper.visible = this.scraps.some(Boolean);
    }
  }

  /** Everything stops at once (a cancelled game, a hidden page). */
  clear(): void {
    for (const r of this.runs) r.end();
    this.runs = [];
    this.dotsUntil = 0;
    this.dots.visible = false;
    this.flights.fill(null);
    this.scraps.fill(null);
    if (this.coins) this.coins.visible = false;
    if (this.paper) this.paper.visible = false;
  }
}
