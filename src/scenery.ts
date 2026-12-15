// Decorado de la carretera: publico, caravana publicitaria, pueblos, carteles, pancartas de meta volante y senales
// de curva y de cuesta. Todo con bloques de colores reciclados a lo largo del camino (como los arboles).
// La publicidad es de broma: marcas inventadas de tabaco y bebidas, sin relacion con ninguna empresa real.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { elevation, lateral, gradeAt } from './course';

/** Exageracion visual (no toca la fisica): las cuestas y las curvas se notan mas en 320x240. */
export const VEX = 1.7, LEX = 2.0;
export const vy = (d: number) => elevation(d) * VEX;
export const vx = (d: number) => lateral(d) * LEX;

const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Pueblos: en cada bloque de 2,2 km hay (casi siempre) un tramo con casas a los lados. */
export function townAt(d: number): boolean {
  if (d < 300) return false;
  const k = Math.floor(d / 2200); if (hash(k, 3) > 0.8) return false;
  const start = k * 2200 + 500 + hash(k, 1) * 700, len = 300 + hash(k, 2) * 250;
  return d >= start && d <= start + len;
}

interface Ad { name: string; sub: string; bg: string; fg: string; }
export const ADS: Ad[] = [
  { name: 'CIGARROS PULMON', sub: 'SUBE PUERTOS DE 3 EN 3', bg: '#c8202a', fg: '#ffffff' },
  { name: 'CERVEZA LA TURBIA', sub: 'LA ISOTONICA OFICIAL', bg: '#f2b81b', fg: '#3a2200' },
  { name: 'TABACOS EL HUMERO', sub: 'FUMAR MATA... LA ETAPA', bg: '#1d3a6b', fg: '#f2d21b' },
  { name: 'RON BARBARROJA', sub: 'DOPING LIQUIDO', bg: '#262626', fg: '#e8c060' },
  { name: 'VINO TINTO ZAMPA', sub: 'RECUPERA CON UVA', bg: '#7a1f3a', fg: '#ffffff' },
  { name: 'LICOR DEL ABUELO', sub: 'ANTIDOTO DE LA PAJARA', bg: '#2f7a4a', fg: '#ffffff' },
];

const px = (t: THREE.Texture) => { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.SRGBColorSpace; return t; };
function fit(g: CanvasRenderingContext2D, text: string, maxW: number, size: number) {
  g.font = `${size}px "Press Start 2P", monospace`; while (g.measureText(text).width > maxW && size > 5) { size--; g.font = `${size}px "Press Start 2P", monospace`; }
}
function adTexture(ad: Ad, w = 192, h = 48): THREE.Texture {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  g.fillStyle = ad.bg; g.fillRect(0, 0, w, h); g.strokeStyle = ad.fg; g.lineWidth = 2; g.strokeRect(2, 2, w - 4, h - 4);
  g.fillStyle = ad.fg; g.textBaseline = 'middle'; g.textAlign = 'center';
  fit(g, ad.name, w - 14, 15); g.fillText(ad.name, w / 2, h * 0.36);
  fit(g, ad.sub, w - 18, 8); g.fillText(ad.sub, w / 2, h * 0.74);
  return px(new THREE.CanvasTexture(c));
}
function bannerTexture(label: string, ad: Ad, finish: boolean): THREE.Texture {
  const w = 320, h = 44, c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  g.fillStyle = ad.bg; g.fillRect(0, 0, w, h);
  if (finish) { for (let i = 0; i < 40; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#fff' : '#111'; g.fillRect(i * 8, j * 6, 8, 6); g.fillRect(i * 8, h - 12 + j * 6, 8, 6); } }
  g.fillStyle = ad.fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  fit(g, label, w - 20, 13); g.fillText(label, w / 2, 17); const sp = 'PATROCINA ' + ad.name; fit(g, sp, w - 20, 8); g.fillText(sp, w / 2, 33);
  return px(new THREE.CanvasTexture(c));
}
function signTexture(grade: number, up: boolean): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!;
  g.fillStyle = '#f2d21b'; g.fillRect(0, 0, 32, 32); g.strokeStyle = '#c8202a'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 29, 29);
  g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '9px "Press Start 2P", monospace'; g.fillText(`${grade}%`, 16, 20);
  g.beginPath(); if (up) { g.moveTo(6, 13); g.lineTo(26, 13); g.lineTo(26, 5); g.closePath(); } else { g.moveTo(6, 5); g.lineTo(6, 13); g.lineTo(26, 13); g.closePath(); } g.fill();
  return px(new THREE.CanvasTexture(c));
}
function chevronTexture(dir: 1 | -1): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d')!;
  g.fillStyle = '#f2d21b'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#111'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1);
  for (let i = 0; i < 5; i++) { const x = dir > 0 ? 4 + i : 11 - i; g.fillRect(x, 2 + i, 2, 1); g.fillRect(x, 13 - i, 2, 1); }
  for (let i = 0; i < 5; i++) { const x = dir > 0 ? 8 + i : 7 - i; g.fillRect(x, 2 + i, 2, 1); g.fillRect(x, 13 - i, 2, 1); }
  return px(new THREE.CanvasTexture(c));
}

type Part = [number, number, number, number, number, number, number]; // w, h, d, x, y, z, color
function boxes(parts: Part[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([w, h, d, x, y, z, col]) => {
    const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z);
    const n = g.getAttribute('position').count, a = new Float32Array(n * 3), c = new THREE.Color(col);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
  }))!;
}
const vmat = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

const CROWD_CELLS = 20, CROWD_PER = 7, CELL = 24;
const HOUSE_CELLS = 28, HCELL = 12, LAMPS = 30;
const SHIRTS = [0xe03030, 0xf2d21b, 0x3fa0e8, 0xffffff, 0xf08020, 0x3fb84a, 0xd03fa0, 0x8a4ad8];
const SKINS = [0xf0c8a0, 0xd9a47a, 0xa8714a, 0xf5d6b8];
const CHEV = 16, SIGNS = 3;

// ---- trafico y fauna de la carretera (solo en entrenos): perros que cruzan, descapotables, motos y ciclistas ----
export type ActorKind = 'dog' | 'convertible' | 'moto' | 'cyclists';
interface Actor { kind: ActorKind; mesh: THREE.Mesh; d: number; v: number; lane: number; t: number; said: boolean; }
const wheelsAt = (zf: number, zb: number, x: number, r: number): Part[] => [[0.25, r * 2, r * 2, -x, r, zf, 0x111111], [0.25, r * 2, r * 2, x, r, zf, 0x111111], [0.25, r * 2, r * 2, -x, r, zb, 0x111111], [0.25, r * 2, r * 2, x, r, zb, 0x111111]];
function actorGeo(k: ActorKind): THREE.BufferGeometry {
  switch (k) {
    case 'dog': return boxes([[0.35, 0.4, 0.9, 0, 0.6, 0, 0x8a5a2b], [0.3, 0.3, 0.3, 0, 0.85, -0.55, 0x8a5a2b], [0.12, 0.12, 0.2, 0, 0.78, -0.78, 0x1a1a1a], [0.1, 0.1, 0.35, 0, 0.8, 0.6, 0x5a3a1b],
      [0.1, 0.4, 0.1, -0.12, 0.2, -0.3, 0x6b4520], [0.1, 0.4, 0.1, 0.12, 0.2, -0.3, 0x6b4520], [0.1, 0.4, 0.1, -0.12, 0.2, 0.3, 0x6b4520], [0.1, 0.4, 0.1, 0.12, 0.2, 0.3, 0x6b4520]]);
    case 'convertible': return boxes([[1.9, 0.6, 4.4, 0, 0.8, 0, 0xd8262c], [1.7, 0.25, 1.6, 0, 1.2, -1.4, 0xd8262c], [1.7, 0.1, 1.9, 0, 1.15, 0.9, 0x3a1a1a], [1.5, 0.5, 0.1, 0, 1.45, -0.55, 0x9fd8ff],
      [0.5, 0.45, 0.3, -0.45, 1.45, 0.4, 0xf4f0ff], [0.5, 0.45, 0.3, 0.45, 1.45, 0.4, 0xff80c8], [0.4, 0.4, 0.4, -0.45, 1.9, 0.4, 0xf0c8a0], [0.4, 0.4, 0.4, 0.45, 1.9, 0.4, 0xf0c8a0],
      [0.46, 0.5, 0.46, -0.45, 1.98, 0.5, 0xffd84a], [0.46, 0.5, 0.46, 0.45, 1.98, 0.5, 0xffd84a], [0.12, 0.4, 0.14, -0.7, 1.55, 0.6, 0xffd84a], [0.12, 0.4, 0.14, 0.7, 1.55, 0.6, 0xffd84a], ...wheelsAt(1.4, -1.4, 0.95, 0.4)]);
    case 'moto': return boxes([[0.3, 0.5, 1.5, 0, 0.7, 0, 0x222a36], [0.25, 0.9, 0.5, 0, 1.2, 0.2, 0xe08020], [0.35, 0.35, 0.35, 0, 1.8, 0.2, 0xe8e8f0], [0.12, 0.7, 0.12, -0.15, 1.5, -0.35, 0x222a36], [0.1, 0.1, 1.0, 0, 1.05, -0.4, 0x666666], [0.2, 0.8, 0.8, 0, 0.4, -0.75, 0x111111], [0.2, 0.8, 0.8, 0, 0.4, 0.75, 0x111111]]);
    case 'cyclists': { // pelotón de tres
      const one = (x: number, z: number, col: number): Part[] => [[0.1, 0.5, 1.5, x, 0.55, z, 0x222222], [0.3, 0.6, 0.35, x, 1.3, z, col], [0.28, 0.28, 0.28, x, 1.8, z - 0.1, 0xf0c8a0], [0.32, 0.12, 0.32, x, 2.0, z - 0.1, 0xffffff], [0.1, 0.75, 0.75, x, 0.4, z - 0.6, 0x111111], [0.1, 0.75, 0.75, x, 0.4, z + 0.6, 0x111111]];
      return boxes([...one(-0.8, 0, 0x3fa0e8), ...one(0.2, -1.6, 0xf2d21b), ...one(-0.5, 1.8, 0x3fb84a)]);
    }
  }
}

export interface Mark { d: number; label: string; finish?: boolean; }

export class Scenery {
  private marks: Mark[] = []; private gantries: THREE.Group[] = []; private gantryTex: THREE.Texture[] = [];
  private bodies: THREE.InstancedMesh; private skins: THREE.InstancedMesh;
  private cars: THREE.InstancedMesh[]; private houses: THREE.InstancedMesh; private lamps: THREE.InstancedMesh;
  private boards: THREE.Group[] = []; private chevL: THREE.InstancedMesh; private chevR: THREE.InstancedMesh; private chevPost: THREE.InstancedMesh;
  private signs: { g: THREE.Group; mat: THREE.MeshBasicMaterial }[] = []; private signTex = new Map<string, THREE.Texture>();
  private o = new THREE.Object3D(); private m = new THREE.Matrix4();
  private hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  private tint = new THREE.Color();

  private scene: THREE.Scene;
  // pancarta de cambio de intervalo: aparece difuminada unos segundos antes del cambio y se aclara al acercarte
  private gate: { g: THREE.Group; mats: THREE.Material[]; front: THREE.MeshBasicMaterial } | null = null; private gateTex = new Map<string, THREE.Texture>();
  private gateAt: { d: number; alpha: number } | null = null;
  setGate(d: number | null, alpha = 1, label = '', color = '#c8202a', finish = false) {
    if (d === null) { this.gateAt = null; if (this.gate) this.gate.g.visible = false; return; }
    if (!this.gate) {
      const dark = new THREE.MeshLambertMaterial({ color: 0x555a66, transparent: true }), front = new THREE.MeshBasicMaterial({ transparent: true });
      const g = new THREE.Group(), banner = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.5, 0.2), [dark, dark, dark, dark, front, dark]); banner.position.y = 6.2;
      const post = new THREE.BoxGeometry(0.3, 6.6, 0.3), a = new THREE.Mesh(post, dark), b = new THREE.Mesh(post, dark); a.position.set(-4.7, 3.3, 0); b.position.set(4.7, 3.3, 0);
      g.add(banner, a, b); g.visible = false; this.scene.add(g); this.gate = { g, mats: [dark, front], front };
    }
    const key = `${label}|${color}|${finish}`; let tex = this.gateTex.get(key);
    if (!tex) { const ad = ADS[Math.abs([...label].reduce((x, ch) => x + ch.charCodeAt(0), 0)) % ADS.length]; tex = bannerTexture(label, { ...ad, bg: color, fg: '#ffffff' }, finish); this.gateTex.set(key, tex); }
    if (this.gate.front.map !== tex) { this.gate.front.map = tex; this.gate.front.needsUpdate = true; }
    this.gateAt = { d, alpha: Math.max(0, Math.min(1, alpha)) }; for (const m of this.gate.mats) m.opacity = this.gateAt.alpha;
  }
  private actors: Actor[] = []; private actorGeos = new Map<ActorKind, THREE.BufferGeometry>(); private actorMat = vmat();
  private trafficOn = false; private nextSpawn = 20; private lastT = -1; private lastD = 0; private spd = 0;
  /** Aviso cuando algo pasa cerca (para el mensaje en pantalla). */
  onActor: ((k: ActorKind) => void) | null = null;
  /** Desvio lateral (m) que debe hacer el ciclista para esquivar a un perro que cruza (0 = ninguno). */
  dodgeTarget = 0;
  /** Aviso al acercarte a una valla publicitaria (indice del anuncio). */
  onBoard: ((adIndex: number) => void) | null = null; private boardSaid = -999;
  setTraffic(on: boolean) { this.trafficOn = on; if (!on) this.clearActors(); this.nextSpawn = 20; this.lastT = -1; }
  /** Lo interesante que se ve ahora delante de la camara (para elegir las fotos): publico, carteles, trafico, pueblos y pancartas. */
  interest(distance: number): number {
    let v = 0;
    for (const g of this.boards) if (g.visible) { const gap = -g.position.z - distance; if (gap > 12 && gap < 45) { v += 2; break; } }
    for (const a of this.actors) { const gap = a.d - distance; if (a.kind === 'dog' ? gap > 0 && gap < 35 && a.said : gap > -14 && gap < 18) { v += 3; break; } }
    const dc = distance + 25, c = Math.floor(dc / CELL) * CELL + CELL / 2; let lvl = 0.1 + hash(Math.floor(dc / CELL), 5) * 0.22; if (gradeAt(c) > 0.05) lvl += 0.4; if (townAt(c)) lvl += 0.3;
    for (const mk of this.marks) if (Math.abs(mk.d - c) < 130) lvl += mk.finish ? 0.9 : 0.6;
    if (lvl > 0.6) v += 1.5; if (townAt(distance + 20)) v += 1;
    for (const mk of this.marks) { const gap = mk.d - distance; if (gap > 10 && gap < 50) v += 2.5; }
    return v;
  }
  private clearActors() { for (const a of this.actors) this.scene.remove(a.mesh); this.actors.length = 0; }
  private spawn(distance: number) {
    const r = Math.random(), kind: ActorKind = r < 0.4 ? 'dog' : r < 0.62 ? 'convertible' : r < 0.82 ? 'moto' : 'cyclists';
    let geo = this.actorGeos.get(kind); if (!geo) { geo = actorGeo(kind); this.actorGeos.set(kind, geo); }
    const mesh = new THREE.Mesh(geo, this.actorMat); mesh.frustumCulled = false; this.scene.add(mesh);
    const v = Math.max(this.spd, 3), side = Math.random() < 0.5 ? -1 : 1;
    const a: Actor = kind === 'dog' ? { kind, mesh, d: distance + 160, v: 0, lane: side * 6.5, t: 0, said: false }
      : kind === 'convertible' ? { kind, mesh, d: distance - 80, v: v + 11, lane: 1.9, t: 0, said: false }
      : kind === 'moto' ? { kind, mesh, d: distance - 80, v: v + 14, lane: -1.8, t: 0, said: false }
      : { kind, mesh, d: distance + 120, v: Math.max(2.5, v - 3), lane: side * 1.8, t: 0, said: false }; // pelotón más lento: lo adelantas
    this.actors.push(a);
  }
  private updateTraffic(distance: number, time: number) {
    const dt = this.lastT < 0 ? 0 : Math.min(0.2, time - this.lastT); this.lastT = time;
    if (dt > 0) this.spd += (Math.max(0, (distance - this.lastD) / dt) - this.spd) * 0.1; this.lastD = distance;
    this.dodgeTarget = 0;
    if (!this.trafficOn) return;
    this.nextSpawn -= dt;
    if (this.nextSpawn <= 0 && this.actors.length < 3 && this.spd > 2) { this.spawn(distance); this.nextSpawn = 30 + Math.random() * 40; }
    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i]; a.t += dt; a.d += a.v * dt;
      let lane = a.lane, yawExtra = 0;
      if (a.kind === 'dog' && a.d - distance < 45) { // el perro cruza la carretera justo cuando llegas
        const gap = a.d - distance, k = Math.min(1, (45 - gap) / 37); lane = -a.lane + a.lane * 2 * (1 - k); yawExtra = k < 1 ? (a.lane > 0 ? Math.PI / 2 : -Math.PI / 2) : 0;
        if (gap > 6 && gap < 30) this.dodgeTarget = Math.sign(a.lane) * 1.6; // el ciclista se echa hacia el lado de donde venia el perro
      }
      if (a.kind === 'dog' && !a.said && a.d - distance < 55) { a.said = true; this.onActor?.('dog'); }
      if (a.kind !== 'dog' && !a.said && Math.abs(a.d - distance) < 8) { a.said = true; this.onActor?.(a.kind); }
      const gone = (a.d < distance - 100 && a.t > 3) || a.d > distance + (a.v > this.spd + 5 ? 350 : 450);
      if (gone) { this.scene.remove(a.mesh); this.actors.splice(i, 1); continue; }
      a.mesh.position.set(vx(a.d) + lane, vy(a.d), -a.d); a.mesh.rotation.set(0, this.yaw(a.d) + yawExtra, 0); a.mesh.scale.setScalar(a.kind === 'dog' ? 1.7 : 1); if (a.kind === 'dog') a.mesh.position.y += Math.abs(Math.sin(a.t * 14)) * 0.15;
    }
  }

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const add = <T extends THREE.Object3D>(o: T) => { scene.add(o); return o; };
    // publico: cuerpo (camiseta de color) + cabeza y brazos (tono de piel)
    this.bodies = new THREE.InstancedMesh(boxes([[0.5, 0.8, 0.32, 0, 0.7, 0, 0xffffff], [0.4, 0.4, 0.28, 0, 0.2, 0, 0x2a2f45]]), vmat(), CROWD_CELLS * CROWD_PER);
    this.skins = new THREE.InstancedMesh(boxes([[0.34, 0.34, 0.34, 0, 1.3, 0, 0xffffff], [0.1, 0.55, 0.1, -0.32, 1.25, 0, 0xffffff], [0.1, 0.55, 0.1, 0.32, 1.25, 0, 0xffffff]]), vmat(), CROWD_CELLS * CROWD_PER);
    for (const mesh of [this.bodies, this.skins]) { mesh.frustumCulled = false; add(mesh); }
    for (let i = 0; i < CROWD_CELLS * CROWD_PER; i++) {
      this.bodies.setColorAt(i, this.tint.set(SHIRTS[(i * 5 + (i >> 3)) % SHIRTS.length])); this.skins.setColorAt(i, this.tint.set(SKINS[(i * 3) % SKINS.length]));
    }
    // caravana publicitaria: tres tipos de vehiculo con un objeto gigante encima
    const wheels = (z: number): Part[] => [[0.3, 0.6, 0.7, -0.95, 0.3, z, 0x111111], [0.3, 0.6, 0.7, 0.95, 0.3, z, 0x111111]];
    const carBase = (len: number, hgt: number): Part[] => [[1.9, hgt, len, 0, 0.6 + hgt / 2, 0, 0xffffff], [1.7, 0.7, len * 0.45, 0, 0.6 + hgt + 0.35, len * 0.1, 0xbfe6ff], ...wheels(len * 0.32), ...wheels(-len * 0.32)];
    this.cars = [
      boxes([...carBase(4, 0.8), [0.55, 1.4, 0.55, 0, 2.5, 0, 0x2f7a2a], [0.24, 0.6, 0.24, 0, 3.5, 0, 0x2f7a2a], [0.32, 0.16, 0.32, 0, 3.85, 0, 0xf2b81b]]),
      boxes([...carBase(5, 1.4), [1.7, 1.0, 0.8, 0, 3.3, 0, 0xffffff], [1.72, 0.35, 0.82, 0, 3.3, 0, 0xc8202a]]),
      boxes([...carBase(4, 0.8), [0.8, 1.4, 0.8, 0, 2.5, 0, 0xf2b81b], [0.7, 0.1, 0.7, 0, 3.25, 0, 0xcccccc], [0.82, 0.3, 0.82, 0, 2.4, 0, 0x3a2200]]),
    ].map((g) => { const mesh = new THREE.InstancedMesh(g, vmat(), 3); mesh.frustumCulled = false; for (let i = 0; i < 3; i++) mesh.setColorAt(i, this.tint.set([0xe03030, 0x3fa0e8, 0xffffff][i])); return add(mesh); });
    // casas y farolas de los pueblos
    this.houses = new THREE.InstancedMesh(boxes([
      [6, 4, 6, 0, 2, 0, 0xffffff], [6.8, 0.8, 6.8, 0, 4.4, 0, 0xa8503c], [4.6, 0.8, 4.6, 0, 5.2, 0, 0xa8503c], [2.4, 0.8, 2.4, 0, 5.9, 0, 0xa8503c],
      [0.9, 1.1, 0.12, -1.7, 2.7, 3.02, 0x3a4a6a], [0.9, 1.1, 0.12, 1.7, 2.7, 3.02, 0x3a4a6a], [1.0, 1.9, 0.12, 0, 0.95, 3.02, 0x6b3a1a],
    ]), vmat(), HOUSE_CELLS * 2);
    this.houses.frustumCulled = false; add(this.houses);
    for (let i = 0; i < HOUSE_CELLS * 2; i++) this.houses.setColorAt(i, this.tint.set([0xf2e6c4, 0xf0c8a0, 0xe8e8e0, 0xf2d8d0, 0xd8e6f0][i % 5]));
    this.lamps = new THREE.InstancedMesh(boxes([[0.16, 4.4, 0.16, 0, 2.2, 0, 0x4a4a52], [0.9, 0.14, 0.14, 0.4, 4.4, 0, 0x4a4a52], [0.32, 0.22, 0.32, 0.8, 4.25, 0, 0xffe680]]), vmat(), LAMPS);
    this.lamps.frustumCulled = false; add(this.lamps);
    // carteles publicitarios (uno por anuncio, reciclados)
    ADS.forEach((ad) => {
      const front = new THREE.MeshBasicMaterial({ map: adTexture(ad) }), side = new THREE.MeshLambertMaterial({ color: 0x444444 });
      const board = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.9, 0.15), [side, side, side, side, front, side]); board.position.y = 1.3; // valla baja: queda por debajo del horizonte y no la tapan los paneles del HUD
      const post = new THREE.BoxGeometry(0.25, 1.2, 0.25), pm = new THREE.Mesh(post, side), pm2 = new THREE.Mesh(post, side); pm.position.set(-3.4, 0.6, 0); pm2.position.set(3.4, 0.6, 0);
      const g = new THREE.Group(); g.add(board, pm, pm2); g.visible = false; add(g); this.boards.push(g);
    });
    // chevrones de curva (giro a izquierda / derecha) y su poste
    const plane = new THREE.PlaneGeometry(1.5, 1.5); plane.translate(0, 1.7, 0);
    this.chevR = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: chevronTexture(1) }), CHEV);
    this.chevL = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ map: chevronTexture(-1) }), CHEV);
    this.chevPost = new THREE.InstancedMesh(boxes([[0.12, 1.9, 0.12, 0, 0.95, -0.05, 0x666666]]), vmat(), CHEV);
    for (const mesh of [this.chevR, this.chevL, this.chevPost]) { mesh.frustumCulled = false; add(mesh); }
    // senales de cuesta
    for (let i = 0; i < SIGNS; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: signTexture(8, true) }), g = new THREE.Group();
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), mat); pl.position.y = 2.3;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.4, 0.12), new THREE.MeshLambertMaterial({ color: 0x666666 })); post.position.set(0, 1.2, -0.05);
      g.add(pl, post); g.visible = false; add(g); this.signs.push({ g, mat });
    }
  }

  /** Pancartas sobre la carretera: metas volantes y la meta final (con publicidad). */
  setMarks(marks: Mark[]) {
    for (const g of this.gantries) { this.scene.remove(g); g.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); } }); }
    this.gantryTex.forEach((t) => t.dispose()); this.gantryTex = []; this.gantries = []; this.marks = marks;
    marks.forEach((mk, i) => {
      const tex = bannerTexture(mk.label, ADS[(i * 2 + (mk.finish ? 1 : 0)) % ADS.length], !!mk.finish); this.gantryTex.push(tex);
      const dark = new THREE.MeshLambertMaterial({ color: 0x555a66 }), front = new THREE.MeshBasicMaterial({ map: tex });
      const g = new THREE.Group(), banner = new THREE.Mesh(new THREE.BoxGeometry(9.6, 1.5, 0.2), [dark, dark, dark, dark, front, dark]); banner.position.y = 6.2;
      const post = new THREE.BoxGeometry(0.3, 6.6, 0.3), a = new THREE.Mesh(post, dark), b = new THREE.Mesh(post, dark); a.position.set(-4.7, 3.3, 0); b.position.set(4.7, 3.3, 0);
      g.add(banner, a, b); g.visible = false; this.scene.add(g); this.gantries.push(g);
    });
  }

  private yaw(d: number) { return Math.atan2(-(vx(d + 2) - vx(d - 2)), 4); }
  private put(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, sx = 1, sy = 1, sz = 1) {
    this.o.position.set(x, y, z); this.o.rotation.set(0, yaw, 0); this.o.scale.set(sx, sy, sz); this.o.updateMatrix(); mesh.setMatrixAt(i, this.o.matrix);
  }

  update(distance: number, time: number) {
    this.updateTraffic(distance, time);
    const base = distance - 30;
    // ---- publico ----
    const c0 = Math.floor(base / CELL);
    for (let k = 0; k < CROWD_CELLS; k++) {
      const c = c0 + k, slot = ((c % CROWD_CELLS) + CROWD_CELLS) % CROWD_CELLS, dc = c * CELL + CELL / 2;
      let lvl = 0.1 + hash(c, 5) * 0.22; if (gradeAt(dc) > 0.05) lvl += 0.4; if (townAt(dc)) lvl += 0.3;
      for (const mk of this.marks) { const dm = Math.abs(mk.d - dc); if (dm < 130) lvl += mk.finish ? 0.9 : 0.6; }
      const n = hash(c, 6) > 0.3 ? Math.round(Math.min(1, lvl) * CROWD_PER) : Math.round(Math.min(1, lvl) * 2);
      for (let j = 0; j < CROWD_PER; j++) {
        const i = slot * CROWD_PER + j;
        if (j >= n) { this.bodies.setMatrixAt(i, this.hidden); this.skins.setMatrixAt(i, this.hidden); continue; }
        const d = c * CELL + j * 3.3 + hash(c, 10 + j) * 2, side = (j + c) % 2 ? 1 : -1, off = 4.7 + hash(c, 20 + j) * 1.6;
        const jump = Math.max(0, Math.sin(time * 7 + i * 1.9)) * 0.45 * (lvl > 0.5 ? 1 : 0.35);
        this.put(this.bodies, i, vx(d) + side * off, vy(d) + jump, -d, side > 0 ? -Math.PI / 2 : Math.PI / 2);
        this.skins.setMatrixAt(i, this.getM(this.bodies, i));
      }
    }
    this.bodies.instanceMatrix.needsUpdate = this.skins.instanceMatrix.needsUpdate = true;
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true; if (this.skins.instanceColor) this.skins.instanceColor.needsUpdate = true;

    // ---- caravana ----
    const vc0 = Math.floor((distance - 40) / 280);
    this.cars.forEach((mesh) => { for (let s = 0; s < 3; s++) mesh.setMatrixAt(s, this.hidden); });
    for (let k = 0; k < 3; k++) {
      const c = vc0 + k; if (hash(c, 11) > 0.6) continue;
      const t = Math.floor(hash(c, 12) * 3), d = c * 280 + 60 + hash(c, 13) * 160, side = hash(c, 14) < 0.5 ? -1 : 1, slot = ((c % 3) + 3) % 3;
      this.put(this.cars[t], slot, vx(d) + side * 6.4, vy(d), -d, this.yaw(d));
    }
    this.cars.forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });

    // ---- pueblos: casas y farolas ----
    const h0 = Math.floor(base / HCELL);
    for (let k = 0; k < HOUSE_CELLS; k++) {
      const c = h0 + k, d = c * HCELL + 6, slot = ((c % HOUSE_CELLS) + HOUSE_CELLS) % HOUSE_CELLS, inT = townAt(d);
      for (let sd = 0; sd < 2; sd++) {
        const i = slot * 2 + sd;
        if (!inT || hash(c, 30 + sd) < 0.12) { this.houses.setMatrixAt(i, this.hidden); continue; }
        const side = sd ? 1 : -1, sy = 0.8 + hash(c, 33 + sd) * 0.9, off = 10.5 + hash(c, 36 + sd) * 2.5;
        this.put(this.houses, i, vx(d) + side * off, vy(d), -d, this.yaw(d) + (side < 0 ? Math.PI / 2 : -Math.PI / 2), 1, sy, 1);
      }
    }
    this.houses.instanceMatrix.needsUpdate = true; if (this.houses.instanceColor) this.houses.instanceColor.needsUpdate = true;
    const l0 = Math.floor(base / 24);
    for (let k = 0; k < LAMPS / 2; k++) {
      const c = l0 + k, d = c * 24 + 4, slot = ((c % (LAMPS / 2)) + LAMPS / 2) % (LAMPS / 2), inT = townAt(d);
      for (let sd = 0; sd < 2; sd++) {
        const i = slot * 2 + sd; if (!inT) { this.lamps.setMatrixAt(i, this.hidden); continue; }
        const side = sd ? 1 : -1; this.put(this.lamps, i, vx(d) + side * 4.6, vy(d), -d, this.yaw(d) + (side < 0 ? 0 : Math.PI));
      }
    }
    this.lamps.instanceMatrix.needsUpdate = true;

    // ---- carteles ----
    const b0 = Math.floor((distance - 40) / 450);
    this.boards.forEach((g) => (g.visible = false));
    for (let k = 0; k < 2; k++) for (let kk = b0 + k; kk <= b0 + k; kk++) {
      const g = this.boards[((kk % ADS.length) + ADS.length) % ADS.length], d = kk * 450 + 110 + hash(kk, 40) * 120; if (d < distance - 20 || d > distance + 420) continue;
      if (townAt(d) || townAt(d - 30) || townAt(d + 30)) continue; // en los pueblos chocarian con las casas
      // siempre a la derecha: los paneles del HUD tapan el lado izquierdo; algo girados hacia la carretera para leerlos de lejos
      g.visible = true; g.position.set(vx(d) + 10.5, vy(d), -d);
      if (this.boardSaid !== kk && d - distance < 48 && d - distance > 8) { this.boardSaid = kk; this.onBoard?.(((kk % ADS.length) + ADS.length) % ADS.length); } g.rotation.set(0, this.yaw(d) - 0.3, 0);
    }
    if (this.gate && this.gateAt) { const d = this.gateAt.d; this.gate.g.visible = d > distance - 8; this.gate.g.position.set(vx(d), vy(d), -d); this.gate.g.rotation.set(0, this.yaw(d), 0); }
    // ---- pancartas ----
    this.gantries.forEach((g, i) => {
      const d = this.marks[i].d, vis = d > distance - 15 && d < distance + 420; g.visible = vis; if (!vis) return;
      g.position.set(vx(d), vy(d), -d); g.rotation.set(0, this.yaw(d), 0);
    });

    // ---- chevrones de curva ----
    let n = 0; const s0 = Math.floor(distance / 14) * 14;
    for (let d = s0 + 14; d < s0 + 14 * 17 && n < CHEV; d += 14) {
      const curv = vx(d + 8) - 2 * vx(d) + vx(d - 8); if (Math.abs(curv) < 0.9) continue;
      const side = curv > 0 ? -1 : 1, mesh = curv > 0 ? this.chevR : this.chevL; // se colocan en el exterior de la curva
      this.put(mesh, n, vx(d) + side * 5.2, vy(d), -d, this.yaw(d) + side * 0.35); this.put(this.chevPost, n, vx(d) + side * 5.2, vy(d), -d, this.yaw(d) + side * 0.35);
      (curv > 0 ? this.chevL : this.chevR).setMatrixAt(n, this.hidden); n++;
    }
    for (let i = n; i < CHEV; i++) { this.chevL.setMatrixAt(i, this.hidden); this.chevR.setMatrixAt(i, this.hidden); this.chevPost.setMatrixAt(i, this.hidden); }
    for (const mesh of [this.chevL, this.chevR, this.chevPost]) mesh.instanceMatrix.needsUpdate = true;

    // ---- senales de cuesta: al empezar una subida o bajada fuertes ----
    let si = 0;
    for (let d = Math.floor(distance / 50) * 50 + 50; d < distance + 380 && si < SIGNS; d += 50) {
      const gr = gradeAt(d + 20), prev = gradeAt(d - 60);
      const up = gr >= 0.04 && prev < 0.04, down = gr <= -0.045 && prev > -0.045; if (!up && !down) continue;
      let mx = 0; for (let e = d; e < d + 150; e += 30) mx = Math.max(mx, Math.abs(gradeAt(e)));
      const val = Math.min(15, Math.max(5, Math.round(mx * 100))), key = `${val}${up ? 'u' : 'd'}`;
      let tex = this.signTex.get(key); if (!tex) { tex = signTexture(val, up); this.signTex.set(key, tex); }
      const sg = this.signs[si++]; if (sg.mat.map !== tex) { sg.mat.map = tex; sg.mat.needsUpdate = true; }
      sg.g.visible = true; sg.g.position.set(vx(d) + 5.6, vy(d), -d); sg.g.rotation.set(0, this.yaw(d) - 0.3, 0);
    }
    for (; si < SIGNS; si++) this.signs[si].g.visible = false;
  }
  private getM(mesh: THREE.InstancedMesh, i: number) { mesh.getMatrixAt(i, this.m); return this.m; }
}
