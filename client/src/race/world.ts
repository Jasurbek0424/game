// Poyga sahnasi. Kuchsiz telefon uchun: soya, bloom va PBR yo'q, yorug'lik vertex ranglariga singdirilgan.
// Yo'l va atrof bo'laklarga bo'lingan, faqat ko'rinadiganlari chiziladi.
import * as THREE from 'three';
import { HALF, type Track } from '../../../server/race/sim.js';

type V = number[];
const hex = (n: number): V => { const c = new THREE.Color(n); return [c.r, c.g, c.b]; };
const dim = (c: V, k: number) => c.map((v) => v * k);

/** Rangli uchburchaklar yig'uvchi */
class Mesh3 {
  pos: V = []; col: V = [];
  tri(a: V, b: V, c: V, ca: V, cb = ca, cc = cb) { this.pos.push(...a, ...b, ...c); this.col.push(...ca, ...cb, ...cc); }
  quad(a: V, b: V, c: V, d: V, ca: V, cb = ca, cc = cb, cd = ca) { this.tri(a, b, c, ca, cb, cc); this.tri(a, c, d, ca, cc, cd); }
  /** Pastdan yuqoriga toraygan n qirrali shakl: daraxt, tog', ustun. Quyosh +x+z tomonda, qirralar shunga qarab yorishadi */
  cone(x: number, y: number, z: number, r: number, h: number, n: number, c: V, top = 0, turn = 0, cTop = c, rough = 0) {
    const pt = (i: number, rr: number, yy: number) => { const a = turn + ((i % n) / n) * Math.PI * 2, k = rough && rr > 0 ? 1 + Math.sin(i % n * 2.4 + turn * 9) * rough : 1; return [x + Math.cos(a) * rr * k, yy, z + Math.sin(a) * rr * k]; };
    for (let i = 0; i < n; i++) {
      const a = turn + ((i + 0.5) / n) * Math.PI * 2, l = 0.66 + 0.34 * Math.cos(a - 0.8), c0 = dim(c, l), c1 = dim(cTop, l);
      if (top) this.quad(pt(i, r, y), pt(i + 1, r, y), pt(i + 1, top, y + h), pt(i, top, y + h), c0, c0, c1, c1); else this.tri(pt(i, r, y), pt(i + 1, r, y), [x, y + h, z], c0, c0, c1);
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}
const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

type Look = {
  top: number; fog: number; ground: number; hemi: [number, number, number]; sun: [number, number];
  road: string; grain: string; line: string; edge: [V, V]; base: V; gate: [V, V]; neon: boolean; lamps: boolean;
  sky: [number, string][]; stars?: boolean;
};
const LOOK: Record<string, Look> = {
  shahar: { top: 0x070418, fog: 0x150b2e, ground: 0x0a0718, hemi: [0xb9c8ff, 0x35204a, 2.2], sun: [0xffd9f0, 2], road: '#1b1930', grain: '150,150,210', line: '#d9d6ff', edge: [[0.1, 0.85, 1], [1, 0.16, 0.62]], base: [0.03, 0.025, 0.07], gate: [[1, 0.16, 0.62], [0.1, 0.85, 1]], neon: true, lamps: true,
    sky: [[0, '#070418'], [0.55, '#24104a'], [0.85, '#7a2470'], [1, '#c23a78']], stars: true },
  tog: { top: 0x2f7fd0, fog: 0xbfdcec, ground: 0x557a45, hemi: [0xe8f4ff, 0x6d7f5a, 3], sun: [0xfff4dc, 2.6], road: '#4c5058', grain: '190,195,205', line: '#f3f3ee', edge: [hex(0xe9ecee), hex(0xd8453a)], base: hex(0x8d949b), gate: [hex(0xd8453a), hex(0xf2f2ee)], neon: false, lamps: false,
    sky: [[0, '#2f7fd0'], [0.6, '#7fbbe6'], [1, '#bfdcec']] },
  sohil: { top: 0x3d3a86, fog: 0xf2a27a, ground: 0xd9ab79, hemi: [0xffd9c2, 0x8a5a5a, 2.6], sun: [0xffc38a, 2.6], road: '#4a4350', grain: '225,190,180', line: '#fff0dc', edge: [hex(0xfff1df), hex(0x18b6c0)], base: hex(0xcfa98c), gate: [hex(0x18b6c0), hex(0xff7a59)], neon: false, lamps: true,
    sky: [[0, '#3d3a86'], [0.4, '#a4538f'], [0.75, '#f0795f'], [1, '#f6b27c']] },
};

// ---------- yo'l va atrof ----------
const CHUNKS = 14;
export type World = { scene: THREE.Scene; sky: THREE.Object3D; glows: THREE.Object3D[]; neon: boolean; view: (far: number) => void; dispose: () => void };

/** Yo'l va atrofi bo'laklarga bo'lingan: kamera ko'rmaydigan yoki tuman ortidagi bo'lak GPU ga umuman yuborilmaydi */
export function buildWorld(t: Track): World {
  const L = LOOK[t.id] ?? LOOK.shahar, scene = new THREE.Scene(), fog = new THREE.Fog(L.fog, 70, 340), city = t.id === 'shahar';
  const lamp = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const under = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.fog = fog;
  scene.background = new THREE.Color(L.top); // osmon silindrining tepasi bilan bir rang
  scene.add(new THREE.HemisphereLight(...L.hemi));
  const sun = new THREE.DirectionalLight(...L.sun); sun.position.set(-0.4, 1, 0.55); scene.add(sun);

  const asphalt = canvas(256, 256, (g) => {
    g.fillStyle = L.road; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : L.grain},${Math.random() * 0.1})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 4); }
    g.fillStyle = L.line; g.fillRect(83, 0, 4, 120); g.fillRect(169, 0, 4, 120);
    g.fillRect(10, 0, 4, 256); g.fillRect(242, 0, 4, 256);
  });
  asphalt.wrapT = THREE.RepeatWrapping; asphalt.anisotropy = 4;
  const roadMat = new THREE.MeshBasicMaterial({ map: asphalt, side: THREE.DoubleSide });
  let facade: THREE.MeshBasicMaterial | null = null;
  if (city) {
    const windows = canvas(128, 256, (g) => {
      g.fillStyle = '#0d0a20'; g.fillRect(0, 0, 128, 256);
      for (let y = 6; y < 250; y += 12) for (let x = 6; x < 122; x += 12) { const r = Math.random(); g.fillStyle = r < 0.55 ? '#15112e' : r < 0.8 ? '#ffd9a0' : r < 0.92 ? '#8fd8ff' : '#ff8fd0'; g.globalAlpha = r < 0.55 ? 1 : 0.45 + Math.random() * 0.55; g.fillRect(x, y, 7, 7); }
      g.globalAlpha = 1;
    });
    windows.wrapS = windows.wrapT = THREE.RepeatWrapping;
    facade = new THREE.MeshBasicMaterial({ map: windows, vertexColors: true });
  }

  type Textured = { m: Mesh3; uv: V };
  const chunk = Array.from({ length: CHUNKS }, () => ({ solid: new Mesh3(), glow: new Mesh3(), road: { m: new Mesh3(), uv: [] } as Textured, city: { m: new Mesh3(), uv: [] } as Textured }));
  const of = (i: number) => chunk[Math.min(CHUNKS - 1, Math.floor(((i % t.n) / t.n) * CHUNKS))];
  const tex = (o: Textured, a: V, b: V, c: V, d: V, u0: number, v0: number, u1: number, v1: number, col: V) => { o.m.quad(a, b, c, d, col); o.uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1); };

  // yo'l bo'yidagi nuqta: lat o'ngga musbat, d oldinga
  const p = (i: number, lat: number, y: number, d = 0) => { i %= t.n; return [t.x[i] - t.tz[i] * lat + t.tx[i] * d, y, t.z[i] + t.tx[i] * lat + t.tz[i] * d]; };
  const rep = Math.round(t.len / 12) / t.n, off = [0, 0, 0], white = [1, 1, 1], pole = L.neon ? [0.09, 0.08, 0.15] : [0.3, 0.3, 0.33];
  for (let i = 0; i < t.n; i++) {
    const k = of(i);
    tex(k.road, p(i, -HALF, 0.02), p(i, HALF, 0.02), p(i + 1, HALF, 0.02), p(i + 1, -HALF, 0.02), 0, i * rep, 1, (i + 1) * rep, white);
    // devorlar: shaharda ustida neon va yo'lga tushgan nuri, boshqa yo'llarda ikki rangli to'siq
    for (const s of [-1, 1]) {
      const c = L.neon ? L.edge[s < 0 ? 0 : 1] : L.edge[(i >> 2) % 2], a = HALF * s;
      k.solid.quad(p(i, a, 0), p(i + 1, a, 0), p(i + 1, a, 0.75), p(i, a, 0.75), L.base);
      k.solid.quad(p(i, a, 0.75), p(i + 1, a, 0.75), p(i + 1, a, 1), p(i, a, 1), c);
      if (L.neon) { const soft = dim(c, 0.34); k.glow.quad(p(i, a, 0.05), p(i + 1, a, 0.05), p(i + 1, a - s * 4, 0.05), p(i, a - s * 4, 0.05), soft, soft, off, off); }
    }
    if (L.lamps && i % (city ? 12 : 18) === 0) { // chiroq ustuni, navbatma-navbat ikki tomonda
      const s = (i / (city ? 12 : 18)) % 2 ? 1 : -1, l = (HALF + 1.2) * s;
      for (const [d0, d1, l0, l1] of [[-0.1, 0.1, 0, 0], [0, 0, -0.1, 0.1]]) k.solid.quad(p(i, l + l0, 0, d0), p(i, l + l1, 0, d1), p(i, l + l1, 6.4, d1), p(i, l + l0, 6.4, d0), pole);
      k.solid.quad(p(i, l, 6.4, -0.15), p(i, l, 6.4, 0.15), p(i, l - s * 2.6, 6.5, 0.15), p(i, l - s * 2.6, 6.5, -0.15), pole);
      k.solid.quad(p(i, l - s * 1.4, 6.38, -0.3), p(i, l - s * 1.4, 6.38, 0.3), p(i, l - s * 2.6, 6.42, 0.3), p(i, l - s * 2.6, 6.42, -0.3), [1, 0.86, 0.62]);
    }
  }
  // darvozalar: tezlikni his qildiradi
  const frame = (i: number, c: V, h: number) => {
    const m = of(i).solid;
    for (const d of [-0.25, 0.25]) {
      for (const s of [-1, 1]) m.quad(p(i, s * (HALF + 0.3), 0, d), p(i, s * (HALF + 0.9), 0, d), p(i, s * (HALF + 0.9), h, d), p(i, s * (HALF + 0.3), h, d), c);
      m.quad(p(i, -HALF - 0.9, h, d), p(i, HALF + 0.9, h, d), p(i, HALF + 0.9, h + 0.6, d), p(i, -HALF - 0.9, h + 0.6, d), c);
    }
  };
  for (let k = 1, n = city ? 9 : 5; k < n; k++) frame(Math.round((k * t.n) / n), L.gate[(k + 1) % 2], 6.4);
  // marra: katak chiziq va ustidagi oq darvoza
  frame(0, white, 7);
  for (let a = 0; a < 2; a++) for (let b = 0; b < 12; b++) {
    const w = (a + b) % 2 ? [0.95, 0.95, 1] : [0.02, 0.02, 0.03], l0 = -HALF + b * 1.5, d = a * 1.5;
    of(0).solid.quad(p(0, l0, 0.04, d), p(0, l0 + 1.5, 0.04, d), p(0, l0 + 1.5, 0.04, d + 1.5), p(0, l0, 0.04, d + 1.5), w);
  }

  // atrof: har narsa eng yaqin yo'l bo'lagiga tegishli, yo'lga juda yaqin yoki tuman ortidagisi qo'yilmaydi
  const X = [Math.min(...t.x), Math.max(...t.x)], Z = [Math.min(...t.z), Math.max(...t.z)];
  const scatter = (gap: number, jitter: number, near: number, far: number, put: (x: number, z: number, c: (typeof chunk)[number], d: number) => void) => {
    for (let gx = X[0] - far; gx <= X[1] + far; gx += gap) for (let gz = Z[0] - far; gz <= Z[1] + far; gz += gap) {
      const x = gx + (Math.random() - 0.5) * jitter, z = gz + (Math.random() - 0.5) * jitter;
      let best = 0, bd = Infinity;
      for (let i = 0; i < t.n; i += 2) { const d = (t.x[i] - x) ** 2 + (t.z[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
      if (bd > near * near && bd < far * far) put(x, z, of(best), Math.sqrt(bd));
    }
  };
  const R = Math.random;
  if (city) {
    const tint = new THREE.Color();
    scatter(34, 12, 30, 120, (x, z, k) => { // binolar: derazalari chizilgan qutilar
      const w = 6.5 + R() * 4, d = 6.5 + R() * 4, hh = 16 + R() ** 2 * 56, o = k.city, u0 = Math.floor(R() * 10) * 12 / 128, v = hh / 40;
      tint.setHSL(0.6 + R() * 0.3, 0.5, 0.72); const c = [tint.r, tint.g, tint.b], uw = (w * 2) / 18, ud = (d * 2) / 18;
      tex(o, [x - w, 0, z + d], [x + w, 0, z + d], [x + w, hh, z + d], [x - w, hh, z + d], u0, 0, u0 + uw, v, c); tex(o, [x + w, 0, z - d], [x - w, 0, z - d], [x - w, hh, z - d], [x + w, hh, z - d], u0, 0, u0 + uw, v, c);
      tex(o, [x + w, 0, z + d], [x + w, 0, z - d], [x + w, hh, z - d], [x + w, hh, z + d], u0, 0, u0 + ud, v, c); tex(o, [x - w, 0, z - d], [x - w, 0, z + d], [x - w, hh, z + d], [x - w, hh, z - d], u0, 0, u0 + ud, v, c);
    });
  } else if (t.id === 'tog') {
    const green = [0x2f6b3a, 0x3b7a3f, 0x27583a].map(hex), bark = hex(0x5b4332), stone = hex(0x7d8288), snow = hex(0xf6fafc);
    scatter(17, 13, 15, 62, (x, z, k) => { // archalar va toshlar
      if (R() < 0.1) return k.solid.cone(x, -0.2, z, 1.2 + R() * 1.6, 1 + R() * 1.6, 5, stone, 0.6, R() * 6, stone, 0.2);
      if (R() < 0.2) return;
      const hh = 7 + R() * 7, r = hh * 0.26, c = green[Math.floor(R() * 3)], a = R() * 6;
      k.solid.cone(x, 0, z, 0.3, hh * 0.2, 3, bark, 0.3, a);
      k.solid.cone(x, hh * 0.16, z, r, hh * 0.5, 6, dim(c, 0.75), 0, a, c); k.solid.cone(x, hh * 0.45, z, r * 0.72, hh * 0.55, 6, dim(c, 0.9), 0, a + 0.5, dim(c, 1.25));
    });
    scatter(46, 26, 66, 125, (x, z, k, d) => { // qorli cho'qqilar, etagi yo'lga yetmaydi
      const hh = 26 + R() * 38, r = Math.min(d - 24, 24 + hh * 0.55), a = R() * 6, cut = 0.62;
      k.solid.cone(x, -1, z, r, hh * cut, 7, hex(0x5c7550), r * (1 - cut), a, stone, 0.12); k.solid.cone(x, -1 + hh * cut, z, r * (1 - cut), hh * (1 - cut), 7, snow, 0, a, snow, 0.12);
    });
  } else {
    const trunk = hex(0x8a6243), leaf = [0x2f8a4d, 0x3d9c55].map(hex), walls = [0xfff3e2, 0xffc9a8, 0xbfe6e3, 0xffe08a].map(hex), roof = hex(0xd9694a), shore = Z[0] - 17;
    scatter(24, 17, 14, 75, (x, z, k, d) => {
      if (z < shore) return;
      if (d > 34 && R() < 0.4) { // sohil uychalari
        const w = 4 + R() * 3, hh = 4 + Math.floor(R() * 3) * 3, c = walls[Math.floor(R() * 4)];
        k.solid.cone(x, 0, z, w * 1.4, hh, 4, c, w * 1.4, Math.PI / 4); k.solid.cone(x, hh, z, w * 1.65, 2.4, 4, roof, 0, Math.PI / 4);
        for (let y = 1.2; y < hh - 1; y += 3) for (const s of [-1, 1]) { const q = w * 0.995; for (const o of [-0.45, 0.45]) { k.solid.quad([x + (o - 0.18) * w, y, z + s * q], [x + (o + 0.18) * w, y, z + s * q], [x + (o + 0.18) * w, y + 1.6, z + s * q], [x + (o - 0.18) * w, y + 1.6, z + s * q], hex(0xffd27a)); k.solid.quad([x + s * q, y, z + (o - 0.18) * w], [x + s * q, y, z + (o + 0.18) * w], [x + s * q, y + 1.6, z + (o + 0.18) * w], [x + s * q, y + 1.6, z + (o - 0.18) * w], hex(0x4f6f86)); } }
        return;
      }
      const hh = 6 + R() * 4, lx = (R() - 0.5) * 2.4, lz = (R() - 0.5) * 2.4, c = leaf[Math.floor(R() * 2)]; // palma
      for (const [ax, az] of [[0.22, 0], [0, 0.22]]) k.solid.quad([x - ax, 0, z - az], [x + ax, 0, z + az], [x + lx + ax * 0.6, hh, z + lz + az * 0.6], [x + lx - ax * 0.6, hh, z + lz - az * 0.6], trunk);
      for (let i = 0, a0 = R() * 6; i < 7; i++) {
        const a = a0 + (i / 7) * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), g = (r: number, y: number, w: number) => [x + lx + cs * r - sn * w, hh + y, z + lz + sn * r + cs * w], l = dim(c, 0.8 + 0.35 * Math.cos(a - 0.8));
        k.solid.quad(g(0, 0, -0.2), g(0, 0, 0.2), g(1.8, 0.55, 0.55), g(1.8, 0.55, -0.55), l); k.solid.tri(g(1.8, 0.55, -0.55), g(1.8, 0.55, 0.55), g(3.6, -0.9, 0), l, l, dim(l, 0.7));
      }
    });
  }

  const glows: THREE.Object3D[] = [];
  const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const x = new THREE.Mesh(g, m); x.matrixAutoUpdate = false; scene.add(x); return x; };
  const textured = (o: Textured) => { const g = o.m.build(); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); return g; };
  for (const c of chunk) { put(c.solid.build(), lamp); put(textured(c.road), roadMat); if (facade && c.city.uv.length) put(textured(c.city), facade); if (L.neon) glows.push(put(c.glow.build(), under)); }

  const flat = (w: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m); g.rotation.x = -Math.PI / 2; g.position.set(x, y, z); scene.add(g); };
  flat(1800, 1800, 0, -0.05, 0, new THREE.MeshBasicMaterial({ color: L.ground }));
  if (t.id === 'sohil') { // dengiz birinchi to'g'ri yo'l yonida
    const edge = Z[0] - 24;
    flat(1800, 800, 0, -0.03, edge - 402.5, new THREE.MeshBasicMaterial({ color: 0x2a86a6 })); flat(1800, 5, 0, -0.02, edge - 2, new THREE.MeshBasicMaterial({ color: 0xf7e7d2 })); flat(1800, 9, 0, -0.025, edge - 8, new THREE.MeshBasicMaterial({ color: 0x58b4bd }));
  }

  // osmon: ufq rangi tumanga qo'shiladi
  const skyTex = canvas(1024, 256, (g) => {
    const s = g.createLinearGradient(0, 0, 0, 256); for (const [at, c] of L.sky) s.addColorStop(at, c);
    g.fillStyle = s; g.fillRect(0, 0, 1024, 256);
    const css = '#' + new THREE.Color(L.fog).getHexString();
    if (L.stars) { g.fillStyle = '#fff'; for (let i = 0; i < 130; i++) { g.globalAlpha = R() * 0.8; g.fillRect(R() * 1024, 20 + R() * 110, 0.9, 2.6); } g.globalAlpha = 1; }
    if (city) { g.fillStyle = css; for (let x = 0; x < 1024;) { const w = 10 + R() * 26, hh = 12 + R() * 46; g.fillRect(x, 256 - hh, w, hh); x += w; } return; }
    if (t.id === 'sohil') { // botayotgan quyosh va nuri
      const q = g.createRadialGradient(300, 214, 4, 300, 214, 120); q.addColorStop(0, 'rgba(255,240,190,1)'); q.addColorStop(0.16, 'rgba(255,214,140,.9)'); q.addColorStop(1, 'rgba(255,170,110,0)'); g.fillStyle = q; g.fillRect(150, 90, 300, 166);
    }
    g.fillStyle = t.id === 'tog' ? 'rgba(255,255,255,.75)' : 'rgba(255,205,190,.35)'; // bulutlar
    for (let i = 0; i < 16; i++) { const x = 60 + R() * 900, y = 70 + R() * 90, w = 26 + R() * 50; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(x + (k - 2) * w * 0.3, y - (k % 2) * 3, w * 0.32, 3 + R() * 4, 0, 0, 7); g.fill(); } }
    for (const [c, base, amp] of t.id === 'tog' ? [['#93b8d2', 62, 40], ['#a9cbdd', 34, 26]] as const : [['#c9706c', 22, 14]] as const) { // uzoq tizma
      g.fillStyle = c; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 1024; x += 32) g.lineTo(x, 256 - base - amp * Math.sin((x / 1024) * Math.PI * 6 + amp) * 0.4 - (x === 0 || x === 1024 ? 0 : R() * amp * 0.8)); g.lineTo(1024, 256); g.fill();
    }
  });
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 82, 32, 1, true), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.position.y = 38; sky.renderOrder = -1; sky.frustumCulled = false;
  scene.add(sky);
  const dispose = () => scene.traverse((o) => { const m = o as THREE.Mesh, mat = m.material as THREE.MeshBasicMaterial | undefined; m.geometry?.dispose(); mat?.map?.dispose(); mat?.dispose(); });
  return { scene, sky, glows, neon: L.neon, view: (far) => { fog.far = far; fog.near = far * (L.neon ? 0.2 : 0.35); }, dispose };
}
