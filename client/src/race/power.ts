// Kuchlarning ko'rinishi: yo'ldagi qutilar, nitro alangasi, qalqon va zarba. Har tur bitta chizishda.
import * as THREE from 'three';
import type { Car, Spot } from '../../../server/race/sim.js';

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false } as const;

export class Powers {
  root = new THREE.Group();
  private boxes: THREE.InstancedMesh; private flames: THREE.InstancedMesh; private shields: THREE.InstancedMesh; private bolt: THREE.Mesh;
  private boltUntil = 0; private boltFrom = -1; private boltTo = -1;
  constructor(private spots: Spot[], cars: number) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
    g.fillStyle = '#ffb61e'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#fff3c4'; g.lineWidth = 7; g.strokeRect(3.5, 3.5, 57, 57);
    g.fillStyle = '#3a1d00'; g.beginPath(); g.moveTo(37, 11); g.lineTo(17, 36); g.lineTo(30, 36); g.lineTo(26, 54); g.lineTo(47, 28); g.lineTo(34, 28); g.closePath(); g.fill(); // chaqmoq belgisi
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); m.count = 0; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.root.add(m); return m; };
    this.boxes = inst(new THREE.BoxGeometry(1.7, 1.7, 1.7), new THREE.MeshBasicMaterial({ map }), spots.length);
    const cone = new THREE.ConeGeometry(0.17, 1, 6, 1, true); cone.translate(0, 0.5, 0); cone.rotateZ(Math.PI / 2); // uchi orqaga (-x)
    this.flames = inst(cone, new THREE.MeshBasicMaterial({ color: 0x59c8ff, side: THREE.DoubleSide, ...add }), cars * 2);
    this.shields = inst(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x2fb8ff, wireframe: false, opacity: 0.28, ...add }), cars);
    const strip = new THREE.BufferGeometry(); strip.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    strip.setIndex(Array.from({ length: 7 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
    this.bolt = new THREE.Mesh(strip, new THREE.MeshBasicMaterial({ color: 0xffe14d, side: THREE.DoubleSide, fog: false })); this.bolt.visible = false; this.bolt.frustumCulled = false; this.root.add(this.bolt);
  }
  shock(from: number, to: number, now: number) { this.boltFrom = from; this.boltTo = to; this.boltUntil = now + 420; }

  /** at: mashinalarning ekrandagi joyi (silliqlangan) */
  draw(now: number, taken: Set<number>, cars: Car[], at: THREE.Object3D[]) {
    let n = 0;
    E.set(0.5, now / 700, 0.4); Q.setFromEuler(E); S.setScalar(1);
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
