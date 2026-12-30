// Kuchlarning ko'rinishi: yo'ldagi qutilar, nitro alangasi, qalqon va zarba. Har tur bitta chizishda.
import * as THREE from 'three';
import { ITEMS, moveShot, roadAt, type Car, type Shot, type Spot, type Track } from '../../../server/race/sim.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } as const;

const PAINT: Record<string, number> = { rocket: 0xff3b30, front: 0xffc21a, rear: 0xff6fd0, triple: 0x7dff5a, orb: 0x8f5bff };
/** Uchayotgan o'q. ds, dl: serverdagi joydan farqi, ko'rinishda asta yo'qoladi */
type Flying = Shot & { kind: string; to: number; ds: number; dl: number };

export class Powers {
  shots = new Map<number, Flying>();
  private bodies: THREE.InstancedMesh; private trails: THREE.InstancedMesh; private balls: THREE.InstancedMesh; private booms: THREE.InstancedMesh;
  private bursts: { x: number; z: number; t: number; big: number; c: THREE.Color }[] = [];
  root = new THREE.Group();
  private boxes: THREE.InstancedMesh; private flames: THREE.InstancedMesh; private shields: THREE.InstancedMesh; private bolt: THREE.Mesh;
  private boltUntil = 0; private boltFrom = -1; private boltTo = -1;
  constructor(private track: Track, private spots: Spot[], cars: number) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = '#ffb61e'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#fff3c4'; g.lineWidth = 7; g.strokeRect(3.5, 3.5, 57, 57);
    g.fillStyle = '#3a1d00'; g.beginPath(); g.moveTo(37, 11); g.lineTo(17, 36); g.lineTo(30, 36); g.lineTo(26, 54); g.lineTo(47, 28); g.lineTo(34, 28); g.closePath(); g.fill(); // chaqmoq belgisi
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(m); return m; };
    this.boxes = inst(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshBasicMaterial({ map }), spots.length);
    const cone = new THREE.ConeGeometry(0.17, 1, 6, 1, true); cone.translate(0, 0.5, 0); cone.rotateZ(Math.PI / 2); // uchi orqaga (-x)
    this.flames = inst(cone, new THREE.MeshBasicMaterial({ color: 0x59c8ff, side: THREE.DoubleSide, ...add }), cars * 2);
    this.shields = inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x2fb8ff, wireframe: false, opacity: 0.28, ...add }), cars);
    // o'q: uchi +x tomonga, hamma turi bitta shakl, rangi har xil
    const shell = new THREE.LatheGeometry([[0, -0.8], [0.34, -0.95], [0.2, -0.6], [0.25, 0.35], [0.15, 0.75], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y)), 8); shell.rotateZ(-Math.PI / 2);
    this.bodies = inst(shell, new THREE.MeshBasicMaterial({ fog: false }), 32);
    const tail = new THREE.ConeGeometry(0.3, 1, 6, 1, true); tail.translate(0, 0.5, 0); tail.rotateZ(Math.PI / 2);
    this.trails = inst(tail, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, opacity: 0.7, ...add }), 40);
    const ball = new THREE.IcosahedronGeometry(1, 2), tint: number[] = [], bp = ball.attributes.position; // yo'l-yo'l shar, aylangani bilinsin
    for (let i = 0; i < bp.count; i += 3) { const y = (bp.getY(i) + bp.getY(i + 1) + bp.getY(i + 2)) / 3, x = (bp.getX(i) + bp.getX(i + 1) + bp.getX(i + 2)) / 3, l = (Math.abs(Math.sin(Math.atan2(y, x) * 3)) > 0.55 ? 1 : 0.35); for (let k = 0; k < 3; k++) tint.push(l, l, l); }
    ball.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
    this.balls = inst(ball, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), 8);
    this.booms = inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ opacity: 0.38, ...add }), 12);
    const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    strip.setIndex(Array.from({ length: 7 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    this.bolt = new THREE.Mesh(strip, new THREE.MeshBasicMaterial({ color: 0xffe14d, side: THREE.DoubleSide, fog: false })); this.bolt.visible = false; this.bolt.frustumCulled = false; this.root.add(this.bolt);
  }
  shock(from: number, to: number, now: number) { this.boltFrom = from; this.boltTo = to; this.boltUntil = now + 420; }

  /** Serverdan kelgan o'qlar. lag: paket kechikkan vaqt, s */
  sync(list: number[][], lag: number) {
    const seen = new Set<number>(), { len } = this.track;
    for (const [id, kind, s, lat, v, w, to] of list) {
      const o: Flying = { kind: ITEMS[kind], s: s / 10, lat: lat / 100, v, w: w / 10, to, ds: 0, dl: 0 }, was = this.shots.get(id);
      moveShot(o, lag);
      if (was) { let d = (was.s + was.ds - o.s) % len; if (d > len / 2) d -= len; else if (d < -len / 2) d += len; if (Math.abs(d) < 25) { o.ds = d; o.dl = was.lat + was.dl - o.lat; } }
      this.shots.set(id, o); seen.add(id);
    }
    for (const id of this.shots.keys()) if (!seen.has(id)) this.shots.delete(id);
  }
  boom(at: { x: number; z: number }, now: number, big: number, color: number) { this.bursts.push({ x: at.x, z: at.z, t: now, big, c: new THREE.Color(color) }); if (this.bursts.length > 12) this.bursts.shift(); }
  private drawShots(now: number, dt: number) {
    let b = 0, r = 0, l = 0;
    const soft = Math.exp(-dt * 10), col = new THREE.Color();
    for (const o of this.shots.values()) {
      moveShot(o, dt); o.ds *= soft; o.dl *= soft;
      const p = roadAt(this.track, o.s + o.ds, o.lat + o.dl), big = o.kind === 'orb', a = p.heading + (o.v < 0 ? Math.PI : 0) + Math.atan2(o.w, Math.abs(o.v)) * Math.sign(o.v);
      col.setHex(PAINT[o.kind] ?? 0xffffff);
      if (big && r < 8) { this.balls.setMatrixAt(r, M.compose(P.set(p.x, 1.9, p.z), Q.setFromEuler(E.set(0, -a, -now / 90, 'YXZ')), S.setScalar(1.9))); this.balls.setColorAt(r++, col); }
      Q.setFromEuler(E.set(0, -a, 0, 'XYZ'));
      if (!big && b < 32) { this.bodies.setMatrixAt(b, M.compose(P.set(p.x, 0.85, p.z), Q, S.setScalar(1.25))); this.bodies.setColorAt(b++, col); }
      if (l < 40) { const n = big ? 5 : 1.4, k = big ? 1.2 : 0.8; this.trails.setMatrixAt(l, M.compose(P.set(p.x - Math.cos(a) * k, big ? 1.9 : 0.85, p.z - Math.sin(a) * k), Q, S.set((big ? 7 : 4) + Math.sin(now / 23 + l), n, n))); this.trails.setColorAt(l++, col); }
    }
    this.bursts = this.bursts.filter((x) => now - x.t < 420);
    this.bursts.forEach((x, i) => { const k = (now - x.t) / 420; this.booms.setMatrixAt(i, M.compose(P.set(x.x, 0.9, x.z), Q.identity(), S.setScalar(x.big * (0.4 + Math.sqrt(k))))); this.booms.setColorAt(i, col.copy(x.c).multiplyScalar(1 - k)); });
    for (const [m, n] of [[this.bodies, b], [this.balls, r], [this.trails, l], [this.booms, this.bursts.length]] as const) { m.count = n; if (n) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } }
  }

  /** at: mashinalarning ekrandagi joyi (silliqlangan) */
  draw(now: number, dt: number, taken: Set<number>, cars: Car[], at: THREE.Object3D[]) {
    this.drawShots(now, dt);
    let n = 0;
    E.set(0.5, now / 700, 0.4, 'XYZ'); Q.setFromEuler(E); S.setScalar(1);
    this.spots.forEach((b, i) => { if (!taken.has(i)) this.boxes.setMatrixAt(n++, M.compose(P.set(b.x, 1.55 + Math.sin(now / 300 + i) * 0.15, b.z), Q, S)); });
    this.boxes.count = n; this.boxes.instanceMatrix.needsUpdate = true;
    let f = 0, s = 0;
    cars.forEach((c, i) => {
      if (c.out) return;
      const o = at[i], cos = Math.cos(o.rotation.y), sin = Math.sin(o.rotation.y);
      if (c.boost > 0) for (const z of [-0.42, 0.42]) this.flames.setMatrixAt(f++, M.compose(P.set(o.position.x - 2.3 * cos + z * sin, 0.36, o.position.z + 2.3 * sin + z * cos), o.quaternion, S.set(1.7 + Math.sin(now / 17 + i + z) * 0.5, 1.5, 1.5)));
      if (c.shield > 0) this.shields.setMatrixAt(s++, M.compose(P.set(o.position.x, 0.6, o.position.z), o.quaternion, S.set(2.9, 1.35, 1.7).multiplyScalar(1 + Math.sin(now / 90) * 0.03)));
    });
    this.flames.count = f; this.flames.instanceMatrix.needsUpdate = f > 0; this.shields.count = s; this.shields.instanceMatrix.needsUpdate = s > 0;
    const a = at[this.boltFrom], b = at[this.boltTo];
    this.bolt.visible = now < this.boltUntil && !!a && !!b;
    if (!this.bolt.visible) return;
    const pos = this.bolt.geometry.attributes.position as THREE.BufferAttribute, dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, l = Math.hypot(dx, dz) || 1;
    for (let i = 0; i < 8; i++) { // siniq chiziq, har kadrda qayta sinadi
      const k = i / 7, j = i && i < 7 ? (Math.random() - 0.5) * 1.6 : 0, x = a.position.x + dx * k - (dz / l) * j, z = a.position.z + dz * k + (dx / l) * j;
      pos.setXYZ(i * 2, x - (dz / l) * 0.16, 1 + j * 0.3, z + (dx / l) * 0.16); pos.setXYZ(i * 2 + 1, x + (dz / l) * 0.16, 1.25 + j * 0.3, z - (dx / l) * 0.16);
    }
    pos.needsUpdate = true;
  }
  dispose() { this.root.removeFromParent(); for (const o of this.root.children as THREE.Mesh[]) { o.geometry.dispose(); const m = o.material as THREE.MeshBasicMaterial; m.map?.dispose(); m.dispose(); (o as THREE.InstancedMesh).dispose?.(); } }
}

/** Mashina ustidagi ism, faqat odamlarda */
export function nameTag(text: string) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 56; const g = c.getContext('2d')!;
  g.font = '700 32px "Onest Variable", system-ui, sans-serif'; const w = Math.min(236, g.measureText(text).width) + 20;
  g.fillStyle = 'rgba(12,7,32,.78)'; g.beginPath(); g.roundRect(128 - w / 2, 4, w, 46, 14); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 28, 236);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false })); s.scale.set(3.6, 0.79, 1);
  return s;
}
