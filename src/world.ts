import * as THREE from 'three';
import { elevation, lateral } from './course';

const SEG = 4; // metros por segmento
const AHEAD = 400; // metros visibles por delante
const BEHIND = 40;
const HALF = 3.5; // semiancho de la carretera

export class World {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(65, 1, 0.1, 1500);
  renderer: THREE.WebGLRenderer;
  private road: THREE.Mesh;
  private ground: THREE.Mesh;
  private dashes: THREE.Mesh;
  private rider = new THREE.Group();
  private crank = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private n = Math.ceil((AHEAD + BEHIND) / SEG) + 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.scene.background = new THREE.Color(0x8ec5ff);
    this.scene.fog = new THREE.Fog(0x8ec5ff, 150, 900);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x446644, 1.1));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(80, 120, 40);
    this.scene.add(sun);

    this.road = this.strip(0x3a3a40, 0.02);
    this.ground = this.strip(0x4f8f3f, -0.05, 60);
    this.dashes = this.strip(0xf2f2f2, 0.04, 0.12);
    this.scene.add(this.ground, this.road, this.dashes);
    this.buildRider();
    this.scene.add(this.rider);
    this.addScenery();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  private strip(color: number, _lift: number, _halfWidth = HALF): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 2 * 3), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    m.userData = { lift: _lift, half: _halfWidth };
    return m;
  }

  private fillStrip(m: THREE.Mesh, d0: number, dashed = false) {
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    const { lift, half } = m.userData as { lift: number; half: number };
    for (let i = 0; i < this.n; i++) {
      const d = d0 + i * SEG;
      const x = lateral(d), y = elevation(d), z = -d;
      const h = dashed && Math.floor(d / SEG) % 2 ? 0 : half; // rayas discontinuas
      pos.setXYZ(i * 2, x - h, y + lift, z);
      pos.setXYZ(i * 2 + 1, x + h, y + lift, z);
    }
    pos.needsUpdate = true;
  }

  private buildRider() {
    const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c });
    const wheelGeo = new THREE.TorusGeometry(0.34, 0.02, 8, 24);
    for (const z of [-0.55, 0.55]) {
      const w = new THREE.Mesh(wheelGeo, mat(0x111111));
      w.rotation.y = Math.PI / 2; w.position.set(0, 0.36, z);
      this.wheels.push(w); this.rider.add(w);
    }
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1.1), mat(0xd23a2a));
    frame.position.set(0, 0.62, 0); this.rider.add(frame);
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 0.2), mat(0x2060d0));
    torso.position.set(0, 1.05, 0.05); torso.rotation.x = 0.9; this.rider.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 12), mat(0xf0c8a0));
    head.position.set(0, 1.28, -0.2); this.rider.add(head);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 12, 0, Math.PI * 2, 0, Math.PI / 1.8), mat(0xffd000));
    helmet.position.set(0, 1.3, -0.2); this.rider.add(helmet);
    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.08), mat(0x222222));
      leg.userData.side = s; leg.position.set(s * 0.12, 0.7, 0.1); this.crank.add(leg);
    }
    this.rider.add(this.crank);
  }

  private addScenery() {
    const trunk = new THREE.CylinderGeometry(0.2, 0.3, 2, 6), crown = new THREE.ConeGeometry(1.6, 4, 7);
    const mt = new THREE.MeshLambertMaterial({ color: 0x6b4a2b }), mc = new THREE.MeshLambertMaterial({ color: 0x2d6a2d });
    this.trees = new THREE.Group();
    for (let i = 0; i < 160; i++) {
      const t = new THREE.Group();
      const a = new THREE.Mesh(trunk, mt); a.position.y = 1;
      const b = new THREE.Mesh(crown, mc); b.position.y = 4;
      t.add(a, b); t.userData.slot = i; this.trees.add(t);
    }
    this.scene.add(this.trees);
  }
  private trees!: THREE.Group;

  update(distance: number, crankAngle: number, cameraDist = 4) {
    const d0 = Math.floor((distance - BEHIND) / SEG) * SEG;
    this.fillStrip(this.road, d0); this.fillStrip(this.ground, d0);
    this.fillStrip(this.dashes, d0, true);
    const dashPos = this.dashes.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.n; i++) { // linea central fina
      const d = d0 + i * SEG, x = lateral(d);
      dashPos.setX(i * 2, x - 0.06); dashPos.setX(i * 2 + 1, x + 0.06);
    }
    dashPos.needsUpdate = true;

    // arboles pegados a la carretera, reciclados cada 5 m
    const base = Math.floor((distance - BEHIND) / 5) * 5;
    this.trees.children.forEach((t, i) => {
      const d = base + i * 5 + (i % 7) * 0.3;
      const side = i % 2 ? 1 : -1, off = 6 + ((i * 37) % 17);
      t.position.set(lateral(d) + side * off, elevation(d), -d);
    });

    const ahead = distance + 1.2;
    const x = lateral(distance), y = elevation(distance), x2 = lateral(ahead), y2 = elevation(ahead);
    this.rider.position.set(x, y, -distance);
    this.rider.rotation.set(0, Math.atan2(-(x2 - x), 1.2), 0, 'YXZ');
    this.rider.rotateX(Math.atan2(y2 - y, 1.2));
    this.crank.children.forEach((l) => {
      const s = (l.userData.side as number);
      l.position.z = 0.1 + Math.sin(crankAngle + (s > 0 ? Math.PI : 0)) * 0.12;
      l.position.y = 0.7 + Math.cos(crankAngle + (s > 0 ? Math.PI : 0)) * 0.12;
    });
    this.wheels.forEach((w) => w.rotation.x = crankAngle * 2.5);

    const back = distance - cameraDist, cx = lateral(back);
    this.camera.position.set(cx + 0.6, elevation(back) + 1.7, -back);
    this.camera.lookAt(x, y + 1, -(distance + 8));
    this.renderer.render(this.scene, this.camera);
  }

  private resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
}
