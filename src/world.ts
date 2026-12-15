import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { altitude, getCourse } from './course';
import { Scenery, townAt, vy, vx, type Mark, type ActorKind } from './scenery';
import { THEMES, themeFor, type Theme, type TreeKind } from './themes';
import { riderSprite, SPRITE_W, SPRITE_H } from './sprites';
import type { RiderDef } from './riders';

const SEG = 4; // metros por segmento
const AHEAD = 400; // metros visibles por delante
const BEHIND = 40;
const HALF = 3.5; // semiancho de la carretera
const TREES = 160, CLOUDS = 14, STUD = 4; // m entre tacos del suelo
const W = 320, H = 240; // resolucion interna (16 bits)
const ROCKS = 90, MOUNTS = 20;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Geometria (tronco, copa) de cada tipo de arbol, en bloques. */
function treeGeometry(kind: TreeKind): { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry } {
  const box = (w: number, h: number, d: number, y: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, y, 0); return g; };
  switch (kind) {
    case 'conifer': return { trunk: box(0.5, 1.6, 0.5, 0.8), crown: mergeGeometries([box(3.2, 1.3, 3.2, 2.2), box(2.5, 1.3, 2.5, 3.4), box(1.8, 1.3, 1.8, 4.6), box(1.0, 1.4, 1.0, 5.8)])! };
    case 'cypress': return { trunk: box(0.35, 1.0, 0.35, 0.5), crown: mergeGeometries([box(1.3, 6.5, 1.3, 4.0), box(0.8, 2.0, 0.8, 8.0)])! };
    case 'pine': return { trunk: box(0.45, 4.2, 0.45, 2.1), crown: mergeGeometries([box(4.6, 1.2, 4.6, 4.8), box(2.8, 1.0, 2.8, 5.8)])! };
    case 'poplar': return { trunk: box(0.4, 1.4, 0.4, 0.7), crown: mergeGeometries([box(1.7, 5.0, 1.7, 4.0), box(1.2, 2.5, 1.2, 7.4)])! };
    default: return { trunk: box(0.55, 1.8, 0.55, 0.9), crown: mergeGeometries([box(3.2, 1.5, 3.2, 2.4), box(2.3, 1.4, 2.3, 3.6), box(1.3, 1.2, 1.3, 4.7)])! };
  }
}

const lambert = (color: number) => new THREE.MeshLambertMaterial({ color, flatShading: true });
export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1500);
  renderer: THREE.WebGLRenderer;
  private road: THREE.Mesh;
  private curbL: THREE.Mesh;
  private curbR: THREE.Mesh;
  private ground: THREE.Mesh;
  private dashes: THREE.Mesh;
  private rider = new THREE.Group();
  private n = Math.ceil((AHEAD + BEHIND) / SEG) + 1;
  private sprite!: THREE.Sprite;
  private frames: THREE.CanvasTexture[][] = []; // [inclinacion][fase de pedaleo]
  private lean = 0;
  private botNodes: { group: THREE.Group; sprite: THREE.Sprite; frames: THREE.CanvasTexture[] }[] = [];
  private fovTarget = 65; private dodge = 0;
  private itemMeshes: THREE.Mesh[] = [];
  private itemMat: THREE.MeshBasicMaterial | null = null;
  private rain = false;
  private trunks!: THREE.InstancedMesh;
  private crowns!: THREE.InstancedMesh;
  private clouds!: THREE.InstancedMesh;
  private rocks!: THREE.InstancedMesh;
  private mtBody!: THREE.InstancedMesh;
  private mtCap!: THREE.InstancedMesh;
  private hemi = new THREE.HemisphereLight(0xffffff, 0x446644, 1.1);
  private sun = new THREE.DirectionalLight(0xffffff, 1.4);
  private theme: Theme = THEMES.default;
  private themedCourse: object | null = null;
  private col = new THREE.Color();
  private col2 = new THREE.Color();
  private pos = new THREE.Vector3();
  private scl = new THREE.Vector3();
  private noRot = new THREE.Quaternion();
  private m4 = new THREE.Matrix4();
  private scenery: Scenery;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.setPixelRatio(1); // resolucion fija 320x240: el CSS la escala con pixeles nitidos
    this.scene.background = new THREE.Color(0x8ec5ff);
    this.scene.fog = new THREE.Fog(0x8ec5ff, 150, 900);
    this.sun.position.set(80, 120, 40);
    this.scene.add(this.hemi, this.sun);

    this.road = this.strip(lambert(0x3a3a40), 0.02);
    this.curbL = this.strip(new THREE.MeshLambertMaterial({ map: curbTexture() }), 0.03, 0.4, false, -(HALF + 0.4), true);
    this.curbR = this.strip(new THREE.MeshLambertMaterial({ map: curbTexture() }), 0.03, 0.4, false, HALF + 0.4, true);
    this.ground = this.strip(new THREE.MeshLambertMaterial({ map: studTexture(), flatShading: true, vertexColors: true }), -0.05, 700, true);
    this.dashes = this.strip(lambert(0xf2f2f2), 0.04, 0.12);
    this.scene.add(this.ground, this.road, this.dashes, this.curbL, this.curbR);
    this.buildRiderSprite();
    this.scene.add(this.rider);
    this.addScenery(); this.scenery = new Scenery(this.scene);
    this.setTheme(THEMES.default);
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H; this.camera.updateProjectionMatrix();
  }

  /** Cambia de corredor: regenera sus sprites (3 inclinaciones x 4 fases de pedaleo). */
  setRider(r: RiderDef) {
    this.frames.flat().forEach((t) => t.dispose());
    this.frames = [-1, 0, 1].map((lean) => [0, 1, 2, 3].map((f) => {
      const t = new THREE.CanvasTexture(riderSprite(r, f, lean));
      t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
    }));
    this.showFrame(0, 0);
  }
  /** Rivales de carrera: un sprite por corredor (4 fases de pedaleo). */
  setBots(defs: RiderDef[], ghostIdx = -1) {
    for (const n of this.botNodes) { this.scene.remove(n.group); n.frames.forEach((t) => t.dispose()); (n.sprite.material as THREE.Material).dispose(); }
    this.botNodes = defs.map((def, bi) => {
      const frames = [0, 1, 2, 3].map((f) => {
        const t = new THREE.CanvasTexture(riderSprite(def, f, 0));
        t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t;
      });
      const isGhost = bi === ghostIdx;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5, map: frames[0], transparent: isGhost, opacity: isGhost ? 0.45 : 1 }));
      sprite.center.set(0.5, 0); sprite.scale.set((SPRITE_W / SPRITE_H) * 1.9, 1.9, 1);
      const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 14), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false }));
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.06; shadow.scale.set(1, 1.5, 1);
      const group = new THREE.Group(); group.add(shadow, sprite); group.visible = false; this.scene.add(group);
      return { group, sprite, frames };
    });
  }
  /** Cajas sorpresa de la carretera. */
  setItems(items: { d: number; lane: number; taken: boolean }[]) {
    for (const m of this.itemMeshes) { this.scene.remove(m); m.geometry.dispose(); }
    if (!this.itemMat) {
      const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d')!;
      g.fillStyle = '#f2b81b'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#fff3a8'; g.fillRect(1, 1, 14, 2); g.fillRect(1, 1, 2, 14);
      g.fillStyle = '#b8780a'; g.fillRect(13, 1, 2, 14); g.fillRect(1, 13, 14, 2);
      g.fillStyle = '#7a1f9e'; g.fillRect(6, 3, 5, 2); g.fillRect(9, 5, 2, 3); g.fillRect(7, 8, 3, 2); g.fillRect(7, 11, 2, 2);
      const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
      this.itemMat = new THREE.MeshBasicMaterial({ map: t });
    }
    this.itemMeshes = items.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), this.itemMat!); m.visible = false; this.scene.add(m); return m; });
  }
  /** Trafico y fauna de la carretera (perros, descapotables, motos, ciclistas). */
  setTraffic(on: boolean, cb?: (k: ActorKind) => void) { this.scenery.setTraffic(on); this.scenery.onActor = cb ?? null; }
  setBoardCb(cb: ((adIndex: number) => void) | null) { this.scenery.onBoard = cb; }
  /** Cuanto hay de fotografiable ahora mismo en pantalla (0 = nada). */
  interest(distance: number) { return this.scenery.interest(distance); }
  /** Pancarta de cambio de intervalo (null = ninguna): alpha 0..1 la difumina. */
  setGate(d: number | null, alpha?: number, label?: string, color?: string, finish?: boolean) { this.scenery.setGate(d, alpha, label, color, finish); }
  /** Pancartas de metas volantes y de meta. */
  setMarks(marks: Mark[]) { this.scenery.setMarks(marks); }
  /** Lluvia: cielo y niebla grises y menos luz. */
  setRain(on: boolean) { this.rain = on; this.setTheme(this.theme); }
  /** Turbo: el campo de vision se abre para dar sensacion de velocidad. */
  setBoost(on: boolean) { this.fovTarget = on ? 82 : 65; }
  private showFrame(lean: number, phase: number) {
    const m = this.sprite.material as THREE.SpriteMaterial, t = this.frames[lean + 1]?.[phase];
    if (t && m.map !== t) { m.map = t; m.needsUpdate = true; }
  }

  private strip(material: THREE.Material, lift: number, half = HALF, uv = false, offset = 0, curb = false): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 2 * 3), 3));
    if (curb) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.n * 2 * 2), 2));
    if (uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.n * 2 * 2), 2));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.n * 2 * 3).fill(1), 3));
    }
    const idx: number[] = [];
    for (let i = 0; i < this.n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    material.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false;
    m.userData = { lift, half, uv, offset, curb };
    return m;
  }

  private fillStrip(m: THREE.Mesh, d0: number, dashed = false) {
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const uv = m.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const colA = m.geometry.getAttribute('color') as THREE.BufferAttribute | undefined;
    const { lift, half, offset, curb } = m.userData as { lift: number; half: number; offset: number; curb: boolean };
    for (let i = 0; i < this.n; i++) {
      const d = d0 + i * SEG;
      const x = vx(d), y = vy(d), z = -d;
      const h = dashed && Math.floor(d / SEG) % 2 ? 0 : half; // rayas discontinuas
      pos.setXYZ(i * 2, x + offset - h, y + lift, z);
      pos.setXYZ(i * 2 + 1, x + offset + h, y + lift, z);
      if (colA && !curb) { this.groundColor(altitude(d), this.col); colA.setXYZ(i * 2, this.col.r, this.col.g, this.col.b); colA.setXYZ(i * 2 + 1, this.col.r, this.col.g, this.col.b); }
      if (curb) { uv?.setXY(i * 2, 0.5, d / (2 * SEG)); uv?.setXY(i * 2 + 1, 0.5, d / (2 * SEG)); } // rayas rojas y blancas cada 4 m
      else { uv?.setXY(i * 2, (x - h) / STUD, d / STUD); uv?.setXY(i * 2 + 1, (x + h) / STUD, d / STUD); } // absolutas: los tacos no "nadan"
    }
    pos.needsUpdate = true; if (uv) uv.needsUpdate = true; if (colA) colA.needsUpdate = true;
  }

  private buildRiderSprite() {
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ alphaTest: 0.5 }));
    this.sprite.center.set(0.5, 0);
    this.sprite.scale.set((SPRITE_W / SPRITE_H) * 1.9, 1.9, 1);
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.4, 14), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.06; shadow.scale.set(1, 1.5, 1);
    this.rider.add(shadow, this.sprite);
  }

  private addScenery() {
    // arboles, rocas y montañas instanciados: la geometria concreta la fija setTheme()
    const g = treeGeometry('broadleaf');
    this.trunks = new THREE.InstancedMesh(g.trunk, lambert(0x6b4a2b), TREES);
    this.crowns = new THREE.InstancedMesh(g.crown, lambert(0xffffff), TREES);
    this.trunks.frustumCulled = this.crowns.frustumCulled = false;
    const rb = (w: number, h: number, d: number, x: number, y: number) => { const q = new THREE.BoxGeometry(w, h, d); q.translate(x, y, 0); return q; };
    this.rocks = new THREE.InstancedMesh(mergeGeometries([rb(1.6, 1, 1.3, 0, 0.5), rb(1, 0.8, 1.5, 0.8, 0.4)])!, lambert(0x8d8f96), ROCKS);
    this.rocks.frustumCulled = false;
    // montañas: pirámides escalonadas (cuerpo + cumbre)
    this.mtBody = new THREE.InstancedMesh(mergeGeometries([rb(300, 70, 300, 0, 35), rb(220, 70, 220, 0, 105), rb(150, 70, 150, 0, 175)])!, lambert(0x7b8494), MOUNTS);
    this.mtCap = new THREE.InstancedMesh(mergeGeometries([rb(95, 60, 95, 0, 240), rb(50, 50, 50, 0, 295)])!, lambert(0xffffff), MOUNTS);
    this.mtBody.frustumCulled = this.mtCap.frustumCulled = false;
    // nubes de cubos
    const cg = mergeGeometries([[26, 8, 14, 0, 0], [16, 8, 12, 14, 3], [14, 7, 10, -14, 2]].map(([w, h, d, x, y]) => { const q = new THREE.BoxGeometry(w, h, d); q.translate(x, y, 0); return q; }))!;
    this.clouds = new THREE.InstancedMesh(cg, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), CLOUDS);
    this.clouds.frustumCulled = false;
    this.scene.add(this.trunks, this.crowns, this.rocks, this.mtBody, this.mtCap, this.clouds);
  }

  /** Color del suelo segun la altitud: pradera -> roca -> nieve. */
  private groundColor(alt: number, out: THREE.Color) {
    const t = this.theme;
    out.set(t.ground);
    if (alt > t.rockLine) out.lerp(this.col2.set(t.rock), clamp01((alt - t.rockLine) / 250));
    if (alt > t.snowLine) out.lerp(this.col2.set(t.snow), clamp01((alt - t.snowLine) / 200));
  }

  setTheme(t: Theme) {
    this.theme = t;
    (this.scene.background as THREE.Color).set(t.sky);
    const fog = this.scene.fog as THREE.Fog; fog.color.set(t.sky); fog.near = t.fogNear; fog.far = t.fogFar;
    this.hemi.color.set(t.hemiSky); this.hemi.groundColor.set(t.hemiGround); this.sun.color.set(t.sun);
    this.hemi.intensity = 1.1; this.sun.intensity = 1.4;
    if (this.rain) { // lluvia: cielo gris, niebla cercana y menos luz
      const grey = 0x7d8794; (this.scene.background as THREE.Color).set(grey); fog.color.set(grey); fog.near = 50; fog.far = 380; this.hemi.intensity = 0.8; this.sun.intensity = 0.6;
    }
    (this.road.material as THREE.MeshLambertMaterial).color.set(t.road);
    const g = treeGeometry(t.trees.kind);
    this.trunks.geometry.dispose(); this.crowns.geometry.dispose();
    this.trunks.geometry = g.trunk; this.crowns.geometry = g.crown;
    (this.trunks.material as THREE.MeshLambertMaterial).color.set(t.trees.trunk);
    for (let i = 0; i < TREES; i++) this.crowns.setColorAt(i, this.col.set(t.trees.colors[i % t.trees.colors.length]));
    if (this.crowns.instanceColor) this.crowns.instanceColor.needsUpdate = true;
    (this.rocks.material as THREE.MeshLambertMaterial).color.set(t.rock);
    this.mtBody.visible = this.mtCap.visible = !!t.mountains;
    if (t.mountains) {
      (this.mtBody.material as THREE.MeshLambertMaterial).color.set(t.mountains.color);
      (this.mtCap.material as THREE.MeshLambertMaterial).color.set(t.mountains.cap ?? t.mountains.color);
    }
  }

  update(distance: number, crankAngle: number, cameraDist = 6.5, bots: { d: number; lane: number; crank: number }[] = [], items: { d: number; lane: number; taken: boolean }[] = [], time = 0) {
    const course = getCourse();
    if (course !== this.themedCourse) { this.themedCourse = course; this.setTheme(themeFor(course)); }
    const d0 = Math.floor((distance - BEHIND) / SEG) * SEG;
    this.fillStrip(this.road, d0); this.fillStrip(this.ground, d0);
    this.fillStrip(this.dashes, d0, true); this.fillStrip(this.curbL, d0); this.fillStrip(this.curbR, d0);
    const dashPos = this.dashes.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.n; i++) { // linea central fina
      const d = d0 + i * SEG, x = vx(d);
      dashPos.setX(i * 2, x - 0.06); dashPos.setX(i * 2 + 1, x + 0.06);
    }
    dashPos.needsUpdate = true;

    // arboles pegados a la carretera, reciclados cada 5 m; desaparecen por encima del limite del arbolado
    const th = this.theme, tr = th.trees, base = Math.floor((distance - BEHIND) / 5) * 5;
    for (let i = 0; i < TREES; i++) {
      const d = base + i * 5 + (i % 7) * 0.3, side = i % 2 ? 1 : -1, off = 6 + ((i * 37) % 17);
      const hide = townAt(d) || altitude(d) > tr.treeLine || ((i * 7919) % 100) / 100 >= tr.density;
      this.pos.set(vx(d) + side * off, vy(d), -d); this.scl.setScalar(hide ? 0 : tr.size * (0.85 + ((i * 13) % 5) * 0.08));
      this.m4.compose(this.pos, this.noRot, this.scl);
      this.trunks.setMatrixAt(i, this.m4); this.crowns.setMatrixAt(i, this.m4);
    }
    this.trunks.instanceMatrix.needsUpdate = this.crowns.instanceMatrix.needsUpdate = true;
    // rocas: base del bioma + mas frecuentes cuando el suelo se vuelve roca
    const rbase = Math.floor((distance - BEHIND) / 11) * 11;
    for (let i = 0; i < ROCKS; i++) {
      const d = rbase + i * 11 + (i % 5), side = (i * 31) % 2 ? 1 : -1, off = 4 + ((i * 53) % 28);
      const density = Math.max(th.rocks, clamp01((altitude(d) - th.rockLine) / 300));
      const hide = townAt(d) || ((i * 104729) % 100) / 100 >= density;
      this.pos.set(vx(d) + side * off, vy(d), -d); this.scl.setScalar(hide ? 0 : 0.6 + ((i * 17) % 9) * 0.2);
      this.m4.compose(this.pos, this.noRot, this.scl); this.rocks.setMatrixAt(i, this.m4);
    }
    this.rocks.instanceMatrix.needsUpdate = true;
    if (th.mountains) { // montañas lejanas, recicladas por delante
      const mbase = Math.floor((distance + 200) / 40) * 40;
      for (let i = 0; i < MOUNTS; i++) {
        const d = mbase + i * 40, side = (i * 7) % 2 ? 1 : -1, s = th.mountains.scale * (0.7 + ((i * 17) % 10) / 12);
        this.pos.set(vx(d) + side * (200 + 160 * s + ((i * 131) % 500)), vy(d) - 10, -d - 350); this.scl.setScalar(s);
        this.m4.compose(this.pos, this.noRot, this.scl); this.mtBody.setMatrixAt(i, this.m4); this.mtCap.setMatrixAt(i, this.m4);
      }
      this.mtBody.instanceMatrix.needsUpdate = this.mtCap.instanceMatrix.needsUpdate = true;
    }
    const cbase = Math.floor((distance - 200) / 150) * 150; // nubes cada 150 m, a ambos lados y altas
    for (let i = 0; i < CLOUDS; i++) {
      const d = cbase + i * 150 + (i * 53) % 90;
      this.m4.makeTranslation(vx(d) + ((i * 97) % 260) - 130, vy(d) + 90 + (i % 3) * 25, -d);
      this.clouds.setMatrixAt(i, this.m4);
    }
    this.clouds.instanceMatrix.needsUpdate = true;

    this.scenery.update(distance, time);
    const ahead = distance + 1.2;
    const x = vx(distance), y = vy(distance), x2 = vx(ahead), y2 = vy(ahead);
    this.dodge += (this.scenery.dodgeTarget - this.dodge) * 0.12; // esquiva de perros
    this.rider.position.set(x + this.dodge, y, -distance);
    this.rider.rotation.set(0, Math.atan2(-(x2 - x), 1.2), 0, 'YXZ');
    this.rider.rotateX(Math.atan2(y2 - y, 1.2));
    // sprite: fase de pedaleo e inclinacion segun la curvatura de la carretera
    const curv = vx(distance + 8) - 2 * vx(distance) + vx(distance - 8);
    this.lean += ((Math.abs(this.dodge) > 0.35 ? Math.sign(this.dodge) : Math.abs(curv) < 0.45 ? 0 : Math.sign(curv)) - this.lean) * 0.15;
    this.showFrame(Math.round(this.lean), Math.floor((((crankAngle / (Math.PI * 2)) % 1) + 1) % 1 * 4) % 4);
    this.botNodes.forEach((n, i) => {
      const b = bots[i]; const vis = !!b && b.d > distance - cameraDist - 2 && b.d < distance + AHEAD - 20; n.group.visible = vis; if (!vis) return;
      const bx = vx(b.d) + b.lane, by = vy(b.d); n.group.position.set(bx, by, -b.d);
      const t = n.frames[Math.floor((((b.crank / (Math.PI * 2)) % 1) + 1) % 1 * 4) % 4]; const m = n.sprite.material as THREE.SpriteMaterial;
      if (m.map !== t) { m.map = t; m.needsUpdate = true; }
    });
    this.itemMeshes.forEach((m, i) => {
      const it = items[i]; const vis = !!it && !it.taken && it.d > distance - 4 && it.d < distance + AHEAD - 40; m.visible = vis; if (!vis) return;
      m.position.set(vx(it.d) + it.lane, vy(it.d) + 1.1 + Math.sin(time * 3 + i) * 0.12, -it.d); m.rotation.y = time * 1.6;
    });
    if (Math.abs(this.camera.fov - this.fovTarget) > 0.1) { this.camera.fov += (this.fovTarget - this.camera.fov) * 0.12; this.camera.updateProjectionMatrix(); }
    const back = distance - cameraDist, cx = vx(back);
    this.camera.position.set(cx + 0.4, vy(back) + 2.5, -back);
    this.camera.lookAt(x, y + 1.15, -(distance + 10));
    this.renderer.render(this.scene, this.camera);
  }
}

/** Base de construccion lego: verde con tacos. */
function studTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#b4b4b4'; g.beginPath(); g.arc(34, 35, 17, 0, Math.PI * 2); g.fill(); // sombra
  g.fillStyle = '#f4f4f4'; g.beginPath(); g.arc(32, 32, 17, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.arc(30, 30, 11, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Bordillo a rayas: textura de 1x2 pixeles (rojo, blanco) con filtro "nearest". */
function curbTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 1; c.height = 2;
  const g = c.getContext('2d')!; g.fillStyle = '#d8262b'; g.fillRect(0, 0, 1, 1); g.fillStyle = '#f2f2f2'; g.fillRect(0, 1, 1, 1);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
