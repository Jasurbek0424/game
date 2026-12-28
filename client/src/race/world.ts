// Poyga sahnasi. Kuchsiz telefon uchun: soya, bloom va PBR yo'q, neon nur vertex ranglari bilan bo'yalgan tasma.
// Yo'l va shahar bo'laklarga bo'lingan, faqat ko'rinadiganlari chiziladi.
import * as THREE from 'three';
import { HALF, type Track } from './sim';

const CYAN = [0.1, 0.85, 1], PINK = [1, 0.16, 0.62];

/** Rangli uchburchaklar yig'uvchi */
class Mesh3 {
  pos: number[] = []; col: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], ca: number[], cb = ca, cc = cb, cd = ca) {
    this.pos.push(...a, ...b, ...c, ...a, ...c, ...d); this.col.push(...ca, ...cb, ...cc, ...ca, ...cc, ...cd);
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, c: number[]) {
    const [x0, x1, y0, y1, z0, z1] = [x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d / 2, z + d / 2];
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c); this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], c);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c); this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], c);
  }
  build(normals = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (normals) g.computeVertexNormals();
    return g;
  }
}
const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

const lamp = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const under = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });

// ---------- yo'l va shahar ----------
const CHUNKS = 14;
export type World = { scene: THREE.Scene; sky: THREE.Object3D; glows: THREE.Object3D[]; view: (far: number) => void };

/** Yo'l va shahar bo'laklarga bo'lingan: kamera ko'rmaydigan yoki tuman ortidagi bo'lak GPU ga umuman yuborilmaydi */
export function buildWorld(t: Track): World {
  const scene = new THREE.Scene(), night = 0x150b2e, fog = new THREE.Fog(night, 70, 340);
  scene.fog = fog;
  scene.background = new THREE.Color(0x070418); // osmon silindrining tepasi bilan bir rang
  scene.add(new THREE.HemisphereLight(0xb9c8ff, 0x35204a, 2.2));
  const sun = new THREE.DirectionalLight(0xffd9f0, 2); sun.position.set(-0.4, 1, 0.55); scene.add(sun);

  const asphalt = canvas(256, 256, (g) => {
    g.fillStyle = '#1b1930'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '150,150,210'},${Math.random() * 0.1})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 4); }
    g.fillStyle = '#d9d6ff'; g.fillRect(83, 0, 4, 120); g.fillRect(169, 0, 4, 120);
    g.fillStyle = '#f4f2ff'; g.fillRect(10, 0, 4, 256); g.fillRect(242, 0, 4, 256);
  });
  asphalt.wrapT = THREE.RepeatWrapping; asphalt.anisotropy = 4;
  const roadMat = new THREE.MeshBasicMaterial({ map: asphalt, side: THREE.DoubleSide });
  const windows = canvas(128, 256, (g) => {
    g.fillStyle = '#0d0a20'; g.fillRect(0, 0, 128, 256);
    for (let y = 6; y < 250; y += 12) for (let x = 6; x < 122; x += 12) { const r = Math.random(); g.fillStyle = r < 0.55 ? '#15112e' : r < 0.8 ? '#ffd9a0' : r < 0.92 ? '#8fd8ff' : '#ff8fd0'; g.globalAlpha = r < 0.55 ? 1 : 0.45 + Math.random() * 0.55; g.fillRect(x, y, 7, 7); }
    g.globalAlpha = 1;
  });
  windows.wrapS = windows.wrapT = THREE.RepeatWrapping;
  const facade = new THREE.MeshBasicMaterial({ map: windows, vertexColors: true });

  type Textured = { m: Mesh3; uv: number[] };
  const chunk = Array.from({ length: CHUNKS }, () => ({ solid: new Mesh3(), glow: new Mesh3(), road: { m: new Mesh3(), uv: [] } as Textured, city: { m: new Mesh3(), uv: [] } as Textured }));
  const of = (i: number) => chunk[Math.min(CHUNKS - 1, Math.floor(((i % t.n) / t.n) * CHUNKS))];
  const tex = (o: Textured, a: number[], b: number[], c: number[], d: number[], u0: number, v0: number, u1: number, v1: number, col: number[]) => { o.m.quad(a, b, c, d, col); o.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1); };

  // yo'l bo'yidagi nuqta: lat o'ngga musbat
  const p = (i: number, lat: number, y: number) => { i %= t.n; return [t.x[i] - t.tz[i] * lat, y, t.z[i] + t.tx[i] * lat]; };
  const rep = Math.round(t.len / 12) / t.n, dark = [0.03, 0.025, 0.07], off = [0, 0, 0], white = [1, 1, 1];
  for (let i = 0; i < t.n; i++) {
    const k = of(i);
    tex(k.road, p(i, -HALF, 0.02), p(i, HALF, 0.02), p(i + 1, HALF, 0.02), p(i + 1, -HALF, 0.02), 0, i * rep, 1, (i + 1) * rep, white);
    // devorlar, ustidagi neon va uning yo'lga tushgan nuri
    for (const s of [-1, 1]) {
      const c = s < 0 ? CYAN : PINK, a = HALF * s, soft = c.map((v) => v * 0.34);
      k.solid.quad(p(i, a, 0), p(i + 1, a, 0), p(i + 1, a, 0.75), p(i, a, 0.75), dark);
      k.solid.quad(p(i, a, 0.75), p(i + 1, a, 0.75), p(i + 1, a, 1), p(i, a, 1), c);
      k.glow.quad(p(i, a, 0.05), p(i + 1, a, 0.05), p(i + 1, a - s * 4, 0.05), p(i, a - s * 4, 0.05), soft, soft, off, off);
    }
    if (i % 12 === 0) { // chiroq ustuni, navbatma-navbat ikki tomonda
      const s = (i / 12) % 2 ? 1 : -1, l = (HALF + 1.2) * s, at = (d: number, lat: number, y: number) => { const q = p(i, lat, y); return [q[0] + t.tx[i] * d, y, q[2] + t.tz[i] * d]; };
      for (const [d0, d1, l0, l1] of [[-0.1, 0.1, 0, 0], [0, 0, -0.1, 0.1]]) k.solid.quad(at(d0, l + l0, 0), at(d1, l + l1, 0), at(d1, l + l1, 6.4), at(d0, l + l0, 6.4), [0.09, 0.08, 0.15]);
      k.solid.quad(at(-0.15, l, 6.4), at(0.15, l, 6.4), at(0.15, l - s * 2.6, 6.5), at(-0.15, l - s * 2.6, 6.5), [0.09, 0.08, 0.15]);
      k.solid.quad(at(-0.3, l - s * 1.4, 6.38), at(0.3, l - s * 1.4, 6.38), at(0.3, l - s * 2.6, 6.42), at(-0.3, l - s * 2.6, 6.42), [1, 0.86, 0.62]);
    }
  }
  // darvozalar: tezlikni his qildiradi
  const frame = (i: number, c: number[], h: number) => {
    const m = of(i).solid, at = (d: number, lat: number, y: number) => { const q = p(i, lat, y); return [q[0] + t.tx[i % t.n] * d, y, q[2] + t.tz[i % t.n] * d]; };
    for (const d of [-0.25, 0.25]) {
      for (const s of [-1, 1]) m.quad(at(d, s * (HALF + 0.3), 0), at(d, s * (HALF + 0.9), 0), at(d, s * (HALF + 0.9), h), at(d, s * (HALF + 0.3), h), c);
      m.quad(at(d, -HALF - 0.9, h), at(d, HALF + 0.9, h), at(d, HALF + 0.9, h + 0.6), at(d, -HALF - 0.9, h + 0.6), c);
    }
  };
  for (let k = 1; k < 9; k++) frame(Math.round((k * t.n) / 9), k % 2 ? PINK : CYAN, 6.4);
  // marra: katak chiziq va ustidagi oq darvoza
  frame(0, white, 7);
  for (let a = 0; a < 2; a++) for (let b = 0; b < 12; b++) {
    const w = (a + b) % 2 ? [0.95, 0.95, 1] : [0.02, 0.02, 0.03], l0 = -HALF + b * 1.5, d = a * 1.5, q = (dd: number, l: number) => { const o = p(0, l, 0.04); return [o[0] + t.tx[0] * dd, 0.04, o[2] + t.tz[0] * dd]; };
    of(0).solid.quad(q(d, l0), q(d, l0 + 1.5), q(d + 1.5, l0 + 1.5), q(d + 1.5, l0), w);
  }

  // binolar: derazalari chizilgan qutilar, har biri eng yaqin yo'l bo'lagiga tegishli
  const tint = new THREE.Color();
  for (let gx = -360; gx <= 380; gx += 34) for (let gz = -120; gz <= 350; gz += 34) {
    const x = gx + (Math.random() - 0.5) * 12, z = gz + (Math.random() - 0.5) * 12;
    let best = 0, bd = Infinity;
    for (let i = 0; i < t.n; i++) { const d = (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (bd < 900 || bd > 14400) continue; // yo'lga juda yaqin yoki tuman ortida
    const w = 6.5 + Math.random() * 4, d = 6.5 + Math.random() * 4, hh = 16 + Math.random() ** 2 * 56, o = of(best).city, u0 = Math.floor(Math.random() * 10) * 12 / 128, v = hh / 40;
    tint.setHSL(0.6 + Math.random() * 0.3, 0.5, 0.72); const c = [tint.r, tint.g, tint.b], uw = (w * 2) / 18, ud = (d * 2) / 18;
    tex(o, [x - w, 0, z + d], [x + w, 0, z + d], [x + w, hh, z + d], [x - w, hh, z + d], u0, 0, u0 + uw, v, c); tex(o, [x + w, 0, z - d], [x - w, 0, z - d], [x - w, hh, z - d], [x + w, hh, z - d], u0, 0, u0 + uw, v, c);
    tex(o, [x + w, 0, z + d], [x + w, 0, z - d], [x + w, hh, z - d], [x + w, hh, z + d], u0, 0, u0 + ud, v, c); tex(o, [x - w, 0, z - d], [x - w, 0, z + d], [x - w, hh, z + d], [x - w, hh, z - d], u0, 0, u0 + ud, v, c);
  }

  const glows: THREE.Object3D[] = [];
  const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.matrixAutoUpdate = false; scene.add(x); return x; };
  const textured = (o: Textured) => { const g = o.m.build(); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); return g; };
  for (const c of chunk) { put(c.solid.build(), lamp); put(textured(c.road), roadMat); if (c.city.uv.length) put(textured(c.city), facade); glows.push(put(c.glow.build(), under)); }

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.MeshBasicMaterial({ color: 0x0a0718 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; scene.add(ground);

  // osmon: ufqdagi shafaq va uzoq shahar silueti
  const skyTex = canvas(1024, 256, (g) => {
    const s = g.createLinearGradient(0, 0, 0, 256); s.addColorStop(0, '#070418'); s.addColorStop(0.55, '#24104a'); s.addColorStop(0.85, '#7a2470'); s.addColorStop(1, '#c23a78');
    g.fillStyle = s; g.fillRect(0, 0, 1024, 256);
    g.fillStyle = '#fff'; for (let i = 0; i < 130; i++) { g.globalAlpha = Math.random() * 0.8; g.fillRect(Math.random() * 1024, 20 + Math.random() * 110, 0.9, 2.6); }
    g.globalAlpha = 1; g.fillStyle = '#150b2e';
    for (let x = 0; x < 1024;) { const w = 10 + Math.random() * 26, hh = 12 + Math.random() * 46; g.fillRect(x, 256 - hh, w, hh); x += w; }
  });
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 82, 32, 1, true), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.position.y = 38; sky.renderOrder = -1; sky.frustumCulled = false;
  scene.add(sky);
  return { scene, sky, glows, view: (far) => { fog.far = far; fog.near = far * 0.2; } };
}
