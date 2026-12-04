// The 3D table: renderer, light, the printed board, pieces, buildings, dice and decks.
// Renders only when something changes or moves; pauses when hidden; survives a lost context.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getBoard } from '../../engine/boards';
import type { BoardId, ColorId, DeckId, GameView, PieceId } from '../../engine/types';
import { TEXTS } from '../../engine/texts/index';
import { PLAYER_COLORS } from '../core/colors';
import type { Lang } from '../core/profile';
import { t } from '../i18n/index';
import { CameraRig } from './cameraRig';
import { deckSpots, drawBoard, FONT, type DeckSpot } from './boardPrint';
import { boardGeo, fieldAt, fieldPoint, travelYaw, type BoardGeo } from './layout';
import { allTextures, canvasTexture, materials } from './materials';
import { DIE_SIZE, deckFaceTexture, dieQuaternion, makeCard, makeDeck, makeDie, makeOwnerTile, makePiece, makeShop, makeTower } from './models';
import { ease, Tweens } from './tween';

const BOARD_H = 0.08;

export type Tier = 'high' | 'medium' | 'low';

function detectTier(): Tier {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const coarse = matchMedia('(pointer: coarse)').matches;
    const cores = nav.hardwareConcurrency ?? 4;
    const mem = nav.deviceMemory ?? 4;
    if (mem <= 2 || (coarse && cores <= 4)) return 'low';
    if (coarse || cores <= 4) return 'medium';
    return 'high';
  } catch {
    return 'medium';
  }
}

interface PieceObj {
  id: string;
  group: THREE.Group;
  piece: PieceId;
  color: ColorId;
  /** Field shown (may lag behind the view during a hop). */
  field: number;
  busy: boolean;
}

export class BoardScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly tweens = new Tweens();
  private raf = 0;
  private last = 0;
  private lost = false;
  private disposed = false;
  private tier: Tier;
  private sun!: THREE.DirectionalLight;
  private boardGroup = new THREE.Group();
  private boardMat: THREE.MeshStandardMaterial | null = null;
  private boardCanvas: HTMLCanvasElement | null = null;
  private boardTex: THREE.CanvasTexture | null = null;
  geo: BoardGeo = boardGeo(40);
  boardId: BoardId = 'big';
  private lang: Lang = 'en';
  private jackpot = false;
  private pieces = new Map<string, PieceObj>();
  private ownerTiles = new Map<number, THREE.Mesh>();
  private buildings = new Map<number, { n: number; group: THREE.Group }>();
  private stamps = new Map<number, THREE.Mesh>();
  private stampTex: THREE.Texture | null = null;
  private highlight: THREE.Mesh;
  private dice: THREE.Mesh[] = [];
  private decks = new Map<DeckId, { group: THREE.Group; spot: DeckSpot }>();
  private frameTimes: number[] = [];
  private spinUntil = 0;
  onFieldTap: (field: number | null) => void = () => {};
  /** The player whose piece the camera follows. */
  focusPlayer: string | null = null;
  reducedMotion = false;

  constructor(private host: HTMLElement) {
    this.tier = detectTier();
    this.renderer = new THREE.WebGLRenderer({ antialias: this.tier !== 'low', powerPreference: 'high-performance', alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.tier === 'high' ? 2 : this.tier === 'medium' ? 1.75 : 1.25));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.className = 'stage-canvas';
    host.appendChild(canvas);
    this.setupWorld();
    this.highlight = this.makeHighlight();
    this.scene.add(this.boardGroup);
    this.rig.onModeChange = () => this.invalidate();
    this.rig.attach(canvas, (x, y) => this.tap(x, y), () => this.invalidate());
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.tweens.finishAll();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      for (const tex of allTextures()) tex.needsUpdate = true;
      this.renderer.shadowMap.needsUpdate = true;
      this.invalidate();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.tweens.finishAll();
      else this.invalidate();
    });
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(host);
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    this.resize();
  }

  get quality(): Tier {
    return this.tier;
  }

  private setupWorld(): void {
    const M = materials();
    const s = this.scene;
    s.background = new THREE.Color(0x24170f);
    s.fog = new THREE.Fog(0x24170f, 20, 60);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    s.environmentIntensity = 0.32;
    pmrem.dispose();
    s.add(new THREE.HemisphereLight(0xfff2dd, 0x4a3020, 0.9));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.3);
    sun.position.set(-6, 14, 8);
    sun.castShadow = true;
    const sm = this.tier === 'high' ? 2048 : this.tier === 'medium' ? 2048 : 1024;
    sun.shadow.mapSize.set(sm, sm);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    const sc = sun.shadow.camera;
    sc.left = -9;
    sc.right = 9;
    sc.top = 9;
    sc.bottom = -9;
    sc.near = 1;
    sc.far = 40;
    s.add(sun);
    s.add(sun.target);
    this.sun = sun;
    const fill = new THREE.DirectionalLight(0xc9dcff, 0.35);
    fill.position.set(8, 6, -6);
    s.add(fill);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), M.table);
    table.rotation.x = -Math.PI / 2;
    table.receiveShadow = true;
    s.add(table);
  }

  private makeHighlight(): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.strokeStyle = '#ffd34d';
    ctx.lineWidth = 20;
    ctx.shadowColor = '#ffb300';
    ctx.shadowBlur = 18;
    ctx.strokeRect(14, 14, 228, 228);
    const tex = canvasTexture(c, 1);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    m.renderOrder = 2;
    this.scene.add(m);
    return m;
  }

  // ---------- board ----------

  setBoard(id: BoardId, lang: Lang, jackpot: boolean): void {
    const changed = id !== this.boardId || !this.boardMat;
    this.boardId = id;
    this.lang = lang;
    this.jackpot = jackpot;
    this.geo = boardGeo(getBoard(id).size);
    this.rig.boardSize = this.geo.S;
    const sun = this.sun.shadow.camera;
    const half = this.geo.S / 2 + 1.5;
    sun.left = -half;
    sun.right = half;
    sun.top = half;
    sun.bottom = -half;
    sun.updateProjectionMatrix();
    if (changed) this.buildBoardMesh();
    this.redrawPrint();
    this.invalidate();
  }

  setLang(lang: Lang): void {
    if (lang === this.lang) return;
    this.lang = lang;
    this.redrawPrint();
    this.stampTex = null;
    for (const [f, m] of this.stamps) {
      this.boardGroup.remove(m);
      this.stamps.delete(f);
    }
    this.invalidate();
  }

  private printSize(): number {
    const max = this.renderer.capabilities.maxTextureSize;
    const want = this.tier === 'high' ? 4096 : this.tier === 'medium' ? 3072 : 2048;
    return Math.min(want, max);
  }

  private buildBoardMesh(): void {
    for (const c of [...this.boardGroup.children]) this.boardGroup.remove(c);
    this.ownerTiles.clear();
    this.buildings.clear();
    this.stamps.clear();
    for (const p of this.pieces.values()) this.scene.remove(p.group);
    this.pieces.clear();
    const S = this.geo.S;
    if (!this.boardCanvas) {
      this.boardCanvas = document.createElement('canvas');
      this.boardCanvas.width = this.boardCanvas.height = this.printSize();
      this.boardTex = canvasTexture(this.boardCanvas, 1);
      this.boardTex.wrapS = this.boardTex.wrapT = THREE.ClampToEdgeWrapping;
      this.boardTex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      this.boardMat = new THREE.MeshStandardMaterial({ map: this.boardTex, roughness: 0.78 });
    }
    const edge = materials().boardEdge;
    const bottom = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(S, BOARD_H, S), [edge, edge, this.boardMat!, bottom, edge, edge]);
    box.position.y = BOARD_H / 2;
    box.receiveShadow = true;
    box.castShadow = true;
    this.boardGroup.add(box);
    // decks
    this.decks.clear();
    for (const spot of deckSpots(S, this.geo.C)) {
      const g = makeDeck(spot.w, spot.h, deckFaceTexture(TEXTS[this.lang].decks[spot.deck], spot.deck));
      g.position.set(spot.x, BOARD_H, spot.z);
      g.rotation.y = spot.rot;
      this.boardGroup.add(g);
      this.decks.set(spot.deck, { group: g, spot });
    }
    // dice rest near the center
    this.dice = [makeDie(), makeDie()];
    this.dice.forEach((d, i) => {
      d.position.set(-0.3 + i * 0.6, BOARD_H + DIE_SIZE / 2, 0.9);
      d.quaternion.copy(dieQuaternion(i ? 3 : 5, 0.3 - i * 0.5));
      this.boardGroup.add(d);
    });
  }

  private redrawPrint(): void {
    if (!this.boardCanvas || !this.boardTex) return;
    drawBoard(this.boardCanvas, this.boardId, this.lang, this.jackpot);
    this.boardTex.needsUpdate = true;
    for (const [deck, d] of this.decks) {
      const top = d.group.userData.top as THREE.MeshStandardMaterial;
      top.map = deckFaceTexture(TEXTS[this.lang].decks[deck], deck);
      top.needsUpdate = true;
    }
  }

  // ---------- state ----------

  private pos(field: number, slot = 0, count = 1, impounded = false): { x: number; z: number; scale: number } {
    const f = this.geo.fields[field];
    let u = 0;
    let v = 0.12;
    let scale = 1;
    if (f.corner) {
      const grid = [
        [-0.42, 0.3],
        [0.42, 0.3],
        [0, 0.3],
        [-0.42, -0.3],
        [0.42, -0.3],
        [0, -0.3],
        [-0.42, 0],
        [0.42, 0],
      ];
      // impounded: behind the bars printed in the middle of the corner
      if (impounded) [u, v] = [[0, 0], [0.2, 0.2], [-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0, 0.28], [0, -0.28], [0.28, 0]][slot % 8];
      else if (field === getBoard(this.boardId).impoundIndex) [u, v] = [[-0.45, 0.5], [0.45, 0.5], [0, 0.55], [-0.6, 0.25], [0.6, 0.25], [-0.6, 0], [0.6, 0], [0, 0.3]][slot % 8];
      else if (count > 1) [u, v] = grid[slot % 8];
      scale = count > 3 ? 0.8 : 1;
    } else if (count > 1) {
      const col = slot % 2;
      const row = Math.floor(slot / 2);
      u = col ? 0.22 : -0.22;
      v = -0.28 + row * 0.27;
      scale = count > 2 ? 0.72 : 0.8;
    }
    const p = fieldPoint(f, u, v);
    return { ...p, scale };
  }

  /** Show exactly this state (no animation). */
  sync(view: GameView): void {
    if (view.config.board !== this.boardId || !this.boardMat) this.setBoard(view.config.board, this.lang, view.config.jackpot);
    else if (view.config.jackpot !== this.jackpot) {
      this.jackpot = view.config.jackpot;
      this.redrawPrint();
    }
    // pieces
    const seen = new Set<string>();
    const byField = new Map<string, string[]>();
    for (const p of view.players) {
      if (p.bankrupt) continue;
      const key = `${p.position}:${p.impounded ? 1 : 0}`;
      const list = byField.get(key) ?? [];
      list.push(p.id);
      byField.set(key, list);
    }
    for (const p of view.players) {
      let obj = this.pieces.get(p.id);
      if (obj && (obj.piece !== p.piece || obj.color !== p.color)) {
        this.scene.remove(obj.group);
        obj = undefined;
      }
      if (!obj) {
        obj = { id: p.id, group: makePiece(p.piece, PLAYER_COLORS[p.color]), piece: p.piece, color: p.color, field: p.position, busy: false };
        this.pieces.set(p.id, obj);
        this.scene.add(obj.group);
      }
      seen.add(p.id);
      obj.group.visible = !p.bankrupt;
      if (p.bankrupt || obj.busy) continue;
      const key = `${p.position}:${p.impounded ? 1 : 0}`;
      const list = byField.get(key)!;
      const all = view.players.filter((x) => !x.bankrupt && x.position === p.position).length;
      const pp = this.pos(p.position, list.indexOf(p.id), Math.max(list.length, all), p.impounded);
      obj.group.position.set(pp.x, BOARD_H, pp.z);
      obj.group.scale.setScalar(pp.scale);
      obj.group.rotation.set(0, travelYaw(this.geo, p.position), 0);
      obj.field = p.position;
    }
    for (const [id, o] of this.pieces) {
      if (!seen.has(id)) {
        this.scene.remove(o.group);
        this.pieces.delete(id);
      }
    }
    // owners, buildings, mortgages
    view.fields.forEach((fs, i) => {
      const owner = fs.owner ? view.players.find((p) => p.id === fs.owner) : undefined;
      this.setOwner(i, owner ? PLAYER_COLORS[owner.color] : null, fs.mortgaged);
      this.setBuildings(i, fs.buildings);
      this.setStamp(i, !!fs.owner && fs.mortgaged);
    });
    this.invalidate();
  }

  private setOwner(field: number, color: string | null, mortgaged: boolean): void {
    let tile = this.ownerTiles.get(field);
    if (!color) {
      if (tile) {
        this.boardGroup.remove(tile);
        this.ownerTiles.delete(field);
      }
      return;
    }
    const mat = mortgaged ? materials().paint('#7d746a') : materials().paint(color);
    if (!tile) {
      tile = makeOwnerTile(color);
      const f = this.geo.fields[field];
      const p = fieldPoint(f, 0, f.d / 2 - 0.075);
      tile.position.set(p.x, BOARD_H + 0.0175, p.z);
      tile.rotation.y = f.rot;
      this.boardGroup.add(tile);
      this.ownerTiles.set(field, tile);
    }
    tile.material = mat;
  }

  private setBuildings(field: number, n: number): void {
    const cur = this.buildings.get(field);
    if ((cur?.n ?? 0) === n) return;
    if (cur) this.boardGroup.remove(cur.group);
    this.buildings.delete(field);
    if (n <= 0) return;
    const f = this.geo.fields[field];
    const g = new THREE.Group();
    if (n >= 5) {
      const tw = makeTower();
      const p = fieldPoint(f, 0, -f.d / 2 + 0.2);
      tw.position.set(p.x, BOARD_H, p.z);
      tw.rotation.y = f.rot;
      g.add(tw);
    } else {
      for (let k = 0; k < n; k++) {
        const s = makeShop();
        const u = (k - (n - 1) / 2) * 0.22;
        const p = fieldPoint(f, u, -f.d / 2 + 0.2);
        s.position.set(p.x, BOARD_H, p.z);
        s.rotation.y = f.rot;
        g.add(s);
      }
    }
    this.boardGroup.add(g);
    this.buildings.set(field, { n, group: g });
  }

  private setStamp(field: number, on: boolean): void {
    const cur = this.stamps.get(field);
    if (!on) {
      if (cur) {
        this.boardGroup.remove(cur);
        this.stamps.delete(field);
      }
      return;
    }
    if (cur) return;
    if (!this.stampTex) {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 96;
      const ctx = c.getContext('2d')!;
      ctx.strokeStyle = 'rgba(190,40,34,0.88)';
      ctx.lineWidth = 7;
      ctx.strokeRect(6, 6, 244, 84);
      ctx.fillStyle = 'rgba(190,40,34,0.88)';
      let size = 44;
      const text = t('mortgagedStamp', undefined, this.lang);
      ctx.font = `900 ${size}px ${FONT}`;
      while (ctx.measureText(text).width > 220 && size > 16) ctx.font = `900 ${(size -= 2)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 128, 50);
      this.stampTex = canvasTexture(c, 1);
      this.stampTex.wrapS = this.stampTex.wrapT = THREE.ClampToEdgeWrapping;
    }
    const f = this.geo.fields[field];
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.3), new THREE.MeshBasicMaterial({ map: this.stampTex, transparent: true, opacity: 0.85, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, f.rot + 0.2, 0, 'YXZ');
    // between the name and the price, so the name stays readable
    const p = fieldPoint(f, 0, f.corner ? 0 : 0.3);
    m.position.set(p.x, BOARD_H + 0.003, p.z);
    m.renderOrder = 1;
    this.boardGroup.add(m);
    this.stamps.set(field, m);
  }

  /** Outline a field (deed card open, buy decision); null hides it. */
  setHighlight(field: number | null): void {
    if (field === null || !this.geo.fields[field]) {
      this.highlight.visible = false;
    } else {
      const f = this.geo.fields[field];
      this.highlight.visible = true;
      this.highlight.position.set(f.x, BOARD_H + 0.004, f.z);
      this.highlight.scale.set(f.w + 0.08, f.d + 0.08, 1);
      this.highlight.rotation.set(-Math.PI / 2, f.corner ? f.rot - Math.PI / 4 : f.rot, 0, 'YXZ');
    }
    this.invalidate();
  }

  // ---------- camera focus ----------

  /** Frame a field (and optionally a second point) from that field's side of the board. */
  focusField(field: number, extra: number | null = null, instant = false): void {
    const f = this.geo.fields[field];
    if (!f) return;
    let x = f.x;
    let z = f.z;
    let r = this.rig.portrait ? 2.0 : 2.6;
    if (extra !== null && this.geo.fields[extra]) {
      const e = this.geo.fields[extra];
      x = (f.x + e.x) / 2;
      z = (f.z + e.z) / 2;
      r = Math.max(r, Math.hypot(f.x - e.x, f.z - e.z) / 2 + 1.3);
    }
    // look a little towards the board center so dice and buildings stay in view
    const len = Math.hypot(x, z) || 1;
    const inward = Math.min(len * 0.5, this.rig.portrait ? 0.9 : 0.7);
    this.rig.lookAt(x - (x / len) * inward, z - (z / len) * inward, r, f.rot, 0.98, instant);
    this.invalidate();
  }

  focusOverview(yawField: number | null = null, instant = false): void {
    const f = yawField !== null ? this.geo.fields[yawField] : null;
    this.rig.lookAt(0, 0, this.geo.S * 0.56, f ? f.rot : 0, 1.05, instant);
    this.invalidate();
  }

  // ---------- animations ----------

  private dur(ms: number): number {
    return document.hidden || this.lost ? 0 : ms;
  }

  tween(ms: number, fn: (t: number) => void, e = ease.inOut): Promise<void> {
    const p = this.tweens.run(this.dur(ms), fn, e);
    this.invalidate();
    return p;
  }

  wait(ms: number): Promise<void> {
    return this.tweens.wait(this.dur(ms));
  }

  /** Drive a piece field by field along `path`. msPerField 0 = jump. */
  async movePiece(pid: string, from: number, path: number[], msPerField: number, backwards = false): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj || !path.length) return;
    obj.busy = true;
    obj.group.scale.setScalar(1);
    try {
      let cur = from;
      const spinners = obj.group.userData.spinners as THREE.Object3D[];
      this.spinUntil = performance.now() + path.length * msPerField + 400;
      for (const next of path) {
        const a = { x: obj.group.position.x, z: obj.group.position.z };
        const b = this.pos(next);
        const yaw0 = obj.group.rotation.y;
        let yaw1 = backwards ? travelYaw(this.geo, next) + Math.PI : travelYaw(this.geo, cur === next ? next : cur);
        if (!backwards && this.geo.fields[next].corner) yaw1 = travelYaw(this.geo, cur);
        let dy = yaw1 - yaw0;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        const hop = this.reducedMotion ? 0 : obj.piece === 'helicopter' ? 0.42 : 0.26;
        await this.tween(
          msPerField,
          (t) => {
            obj.group.position.x = a.x + (b.x - a.x) * t;
            obj.group.position.z = a.z + (b.z - a.z) * t;
            obj.group.position.y = BOARD_H + Math.sin(Math.PI * t) * hop;
            obj.group.rotation.y = yaw0 + dy * Math.min(1, t * 2.2);
            for (const s of spinners) {
              if (s.userData.spin === 'y') s.rotation.y += 0.5;
              else s.rotation.z += 0.6;
            }
          },
          ease.inOut,
        );
        obj.field = next;
        cur = next;
        if (this.rig.mode === 'follow' && path.length > 3) this.focusField(next);
      }
      if (!backwards) {
        const yaw0 = obj.group.rotation.y;
        let dy = travelYaw(this.geo, cur) - yaw0;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        await this.tween(Math.min(160, msPerField), (t) => (obj.group.rotation.y = yaw0 + dy * t));
      }
    } finally {
      obj.busy = false;
    }
  }

  /** The tow truck: lift the piece and fly it to the impound lot. */
  async towPiece(pid: string, to: number, ms: number): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj) return;
    obj.busy = true;
    try {
      const a = obj.group.position.clone();
      const b = this.pos(to, 0, 1, true);
      await this.tween(ms, (t) => {
        obj.group.position.x = a.x + (b.x - a.x) * t;
        obj.group.position.z = a.z + (b.z - a.z) * t;
        obj.group.position.y = BOARD_H + Math.sin(Math.PI * t) * 1.2;
        obj.group.rotation.z = Math.sin(Math.PI * t) * 0.25;
      });
      obj.group.rotation.z = 0;
      obj.field = to;
    } finally {
      obj.busy = false;
    }
  }

  /** Throw both dice near a field; they tumble and land on the rolled numbers. */
  async rollDice(values: [number, number], nearField: number, ms: number): Promise<void> {
    if (this.dice.length < 2) return;
    const f = this.geo.fields[nearField];
    // landing spot: inside the board, in front of the field
    const inwardX = -Math.sign(f.x) * (Math.abs(f.x) > this.geo.S / 2 - this.geo.C ? 1 : 0);
    const inwardZ = -Math.sign(f.z) * (Math.abs(f.z) > this.geo.S / 2 - this.geo.C ? 1 : 0);
    const cx = f.x + inwardX * (this.geo.C * 0.5 + 0.9);
    const cz = f.z + inwardZ * (this.geo.C * 0.5 + 0.9);
    const side = new THREE.Vector2(-inwardZ || 1, inwardX).normalize();
    const anims = this.dice.map((d, i) => {
      const yaw = Math.random() * Math.PI * 2;
      const qEnd = dieQuaternion(values[i], yaw);
      const end = new THREE.Vector3(cx + side.x * (i ? 0.26 : -0.26), BOARD_H + DIE_SIZE / 2, cz + side.y * (i ? 0.26 : -0.26));
      const start = end.clone().add(new THREE.Vector3(inwardX * -0.6 + (Math.random() - 0.5) * 0.4, 1.1 + i * 0.15, inwardZ * -0.6 + (Math.random() - 0.5) * 0.4));
      const axis = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.3, Math.random() - 0.5).normalize();
      const turns = 3 + Math.random() * 2;
      const tmp = new THREE.Quaternion();
      if (this.reducedMotion || ms <= 0) {
        d.position.copy(end);
        d.quaternion.copy(qEnd);
        return Promise.resolve();
      }
      return this.tween(
        ms * (0.9 + i * 0.1),
        (t) => {
          // two bounces that get smaller, spin slowing down onto the final face
          const p = start.clone().lerp(end, ease.out(t));
          const b = t < 0.55 ? Math.sin((t / 0.55) * Math.PI) * 0.7 * (1 - t) : t < 0.85 ? Math.sin(((t - 0.55) / 0.3) * Math.PI) * 0.18 : Math.sin(((t - 0.85) / 0.15) * Math.PI) * 0.04;
          p.y = end.y + Math.max(0, (1 - t) * (start.y - end.y) * (1 - ease.out(t))) + Math.abs(b);
          d.position.copy(p);
          const ang = (1 - ease.out(t)) * turns * Math.PI * 2;
          tmp.setFromAxisAngle(axis, ang);
          d.quaternion.copy(tmp.multiply(qEnd));
        },
        ease.linear,
      );
    });
    await Promise.all(anims);
  }

  /** Lift the top card of a deck and turn it over. */
  async drawCard(deck: DeckId, ms: number): Promise<void> {
    const d = this.decks.get(deck);
    if (!d || ms <= 0 || this.reducedMotion) return;
    const top = d.group.userData.top as THREE.MeshStandardMaterial;
    const card = makeCard(d.spot.w, d.spot.h, top.map!);
    card.position.set(d.spot.x, BOARD_H + 0.15, d.spot.z);
    card.rotation.y = d.spot.rot;
    this.boardGroup.add(card);
    await this.tween(ms, (t) => {
      card.position.y = BOARD_H + 0.15 + Math.sin(Math.PI * Math.min(1, t * 1.2)) * 0.8 + t * 0.2;
      card.rotation.x = Math.PI * ease.inOut(Math.min(1, t * 1.3));
    });
    await this.tween(ms * 0.4, (t) => {
      (card.material as THREE.Material[]).forEach((m) => {
        m.transparent = true;
        m.opacity = 1 - t;
      });
    });
    this.boardGroup.remove(card);
  }

  /** A little pop when a building appears. */
  async popBuilding(field: number, ms: number): Promise<void> {
    const b = this.buildings.get(field);
    if (!b || ms <= 0) return;
    await this.tween(ms, (t) => b.group.scale.setScalar(0.3 + 0.7 * t), ease.backOut);
  }

  /** Make a piece jump on the spot (bankrupt, jackpot…). */
  async bouncePiece(pid: string, ms: number): Promise<void> {
    const obj = this.pieces.get(pid);
    if (!obj || ms <= 0 || this.reducedMotion) return;
    const y0 = BOARD_H;
    await this.tween(ms, (t) => {
      obj.group.position.y = y0 + Math.abs(Math.sin(t * Math.PI * 2)) * 0.25 * (1 - t);
    });
    obj.group.position.y = y0;
  }

  piecePositionField(pid: string): number | null {
    return this.pieces.get(pid)?.field ?? null;
  }

  // ---------- picking ----------

  private tap(x: number, y: number): void {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.rig.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_H);
    const hit = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, hit)) return this.onFieldTap(null);
    this.onFieldTap(fieldAt(this.geo, hit.x, hit.z));
  }

  /** Screen position (CSS px) of a field center, for floating labels. */
  screenOf(field: number): { x: number; y: number } | null {
    const f = this.geo.fields[field];
    if (!f) return null;
    const v = new THREE.Vector3(f.x, BOARD_H, f.z).project(this.rig.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height };
  }

  // ---------- loop ----------

  resize(): void {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    this.invalidate();
  }

  invalidate(): void {
    if (this.raf || this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (now: number): void => {
    this.raf = 0;
    if (this.lost || document.hidden) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0.016;
    const prev = this.last;
    this.last = now;
    this.tweens.tick(now);
    const moving = this.rig.update(dt);
    if (now < this.spinUntil) {
      for (const p of this.pieces.values()) {
        if (p.piece !== 'helicopter') continue;
        for (const s of p.group.userData.spinners as THREE.Object3D[]) {
          if (s.userData.spin === 'y') s.rotation.y += dt * 25;
          else s.rotation.z += dt * 30;
        }
      }
    }
    const fogBase = this.rig.distance;
    (this.scene.fog as THREE.Fog).near = fogBase * 1.6;
    (this.scene.fog as THREE.Fog).far = fogBase * 4.2;
    this.renderer.render(this.scene, this.rig.camera);
    const busy = this.tweens.active || moving || now < this.spinUntil;
    if (busy && prev && now - prev < 200) this.watchFrame(now - prev);
    if (busy) this.raf = requestAnimationFrame(this.loop);
    else this.last = 0;
  };

  /** Step quality down if frames are slow. */
  private watchFrame(ms: number): void {
    this.frameTimes.push(ms);
    if (this.frameTimes.length < 45) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
    this.frameTimes = [];
    if (avg < 34) return;
    if (this.renderer.getPixelRatio() > 1) {
      this.renderer.setPixelRatio(1);
      this.resize();
    } else if (this.sun.shadow.mapSize.x > 1024) {
      this.sun.shadow.mapSize.set(1024, 1024);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
    } else {
      this.tier = 'low';
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
