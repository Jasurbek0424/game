// Mashina modeli kodda yasaladi, fayl yuklanmaydi. Kuzov ko'ndalang kesimlar orqali silliq tortiladi,
// yaltirash bitta kichik «shahar aksi» rasmidan olinadi. Bitta mashina 3 ta chizish, barcha g'ildiraklar birgalikda 1 ta.
import * as THREE from 'three';
import type { CarSpec } from '../../../server/race/sim.js';

type V = number[];
type Shape = {
  len: number; wide: number; belt: number; hood: number; // uzunlik, en, bel balandligi, kapot balandligi
  cab: [number, number]; roof: number; wing: number; round: number; stripe?: number; high?: boolean; // salon boshi va oxiri, tom, qanot, burun dumaloqligi, o'rtadagi yo'l-yo'l rang, baland tekis tom
};
const SHAPE: Record<string, Shape> = {
  chaqmoq: { len: 1, wide: 1, belt: 1, hood: 1, cab: [-1.6, 1.25], roof: 0.38, wing: 1, round: 0.6 },
  burgut: { len: 1.08, wide: 0.98, belt: 0.97, hood: 1.03, cab: [-1.95, 0.6], roof: 0.4, wing: 0, round: 0.75 },
  qoplon: { len: 1.03, wide: 1.03, belt: 1.05, hood: 1.16, cab: [-1.6, 0.65], roof: 0.43, wing: 0.45, round: 0.95 },
  ilon: { len: 0.94, wide: 0.97, belt: 0.97, hood: 0.98, cab: [-1.35, 0.95], roof: 0.4, wing: 0, round: 0.7 },
  boron: { len: 1.05, wide: 1.02, belt: 1, hood: 1.05, cab: [-1.85, 0.95], roof: 0.41, wing: 1.25, round: 0.65 },
  lochin: { len: 1.12, wide: 0.96, belt: 0.92, hood: 0.9, cab: [-1.25, 1.35], roof: 0.34, wing: 1.1, round: 0.5, stripe: 0xc8102e },
  arslon: { len: 1.02, wide: 1.05, belt: 1.08, hood: 1.2, cab: [-1.7, 0.45], roof: 0.4, wing: 0, round: 1, stripe: 0x141414 },
  bori: { len: 0.97, wide: 1.06, belt: 1.2, hood: 1.3, cab: [-2.05, 0.75], roof: 0.56, wing: 0, round: 1.05, high: true },
  ajdar: { len: 1.09, wide: 1.03, belt: 0.94, hood: 0.93, cab: [-1.7, 1.45], roof: 0.36, wing: 1.45, round: 0.55, stripe: 0x0b2f4a },
  kiyik: { len: 0.86, wide: 0.95, belt: 1.08, hood: 1.06, cab: [-1.75, 0.85], roof: 0.5, wing: 0, round: 0.9, high: true, stripe: 0xffffff },
};
const R = 0.345, AXLE = 1.37, ARCH = 0.395;

/** Yo'l va shahar chiroqlarining aksi: tepada osmon va lampalar, ufqda shafaq, pastda qorong'i yo'l */
function reflection() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d')!, s = g.createLinearGradient(0, 0, 0, 128);
  s.addColorStop(0, '#5a5490'); s.addColorStop(0.3, '#2b2258'); s.addColorStop(0.45, '#8a4a94'); s.addColorStop(0.5, '#ffb3d6'); s.addColorStop(0.53, '#1a1430'); s.addColorStop(1, '#07050f');
  g.fillStyle = s; g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#fff6e6'; for (let i = 0; i < 6; i++) g.fillRect(i * 43 + 8, 13, 22, 6); // tepadagi lampalar qatori
  for (let i = 0; i < 40; i++) { g.fillStyle = ['#ffd9a0', '#8fd8ff', '#ff8fd0'][i % 3]; g.globalAlpha = 0.6; g.fillRect((i * 37) % 256, 44 + ((i * 13) % 18), 3, 3); }
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const catmull = (keys: V[], x: number, k: number) => {
  let i = 0; while (i < keys.length - 2 && keys[i + 1][0] < x) i++;
  const p = (j: number) => keys[Math.max(0, Math.min(keys.length - 1, j))], a = p(i), b = p(i + 1), t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
  const m0 = ((b[k] - p(i - 1)[k]) / (b[0] - p(i - 1)[0])) * (b[0] - a[0]), m1 = ((p(i + 2)[k] - a[k]) / (p(i + 2)[0] - a[0])) * (b[0] - a[0]), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
};
const sub = (a: V, b: V) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

class Skin {
  pos: V = []; col: V = []; nor: V = [];
  private tri(p: V[], n: V[], c: V[]) {
    // uchburchak doim normal tomonga qaraydi, orqa tomonlar chizilmaydi
    const f = dot(cross(sub(p[1], p[0]), sub(p[2], p[0])), n[0]) + dot(cross(sub(p[1], p[0]), sub(p[2], p[0])), n[1]);
    for (const i of f < 0 ? [0, 2, 1] : [0, 1, 2]) { this.pos.push(...p[i]); this.nor.push(...n[i]); this.col.push(...c[i]); }
  }
  quad(p: V[], n: V[], c: V[]) { this.tri([p[0], p[1], p[2]], [n[0], n[1], n[2]], [c[0], c[1], c[2]]); this.tri([p[0], p[2], p[3]], [n[0], n[2], n[3]], [c[0], c[2], c[3]]); }
  /** Tekis to'rtburchak, out: tashqari tomon */
  flat(p: V[], out: V, c: V) { const n = unit(out); this.quad(p, [n, n, n, n], [c, c, c, c]); }
  box(x: number, y: number, z: number, l: number, h: number, w: number, c: V, skew = 0) {
    const q = (a: number, b: number, d: number) => [x + (a * l) / 2 + b * skew, y + (b * h) / 2, z + (d * w) / 2];
    for (const s of [-1, 1]) { this.flat([q(s, -1, -1), q(s, 1, -1), q(s, 1, 1), q(s, -1, 1)], [s, 0, 0], c); this.flat([q(-1, s, -1), q(1, s, -1), q(1, s, 1), q(-1, s, 1)], [0, s, 0], c); this.flat([q(-1, -1, s), q(1, -1, s), q(1, 1, s), q(-1, 1, s)], [0, 0, s], c); }
  }
  /** To'r bo'ylab silliq sirt. color null qaytarsa o'sha katak chizilmaydi */
  loft(grid: V[][], axis: number, color: (i: number, k: number) => V | null) {
    const I = grid.length, K = grid[0].length;
    const nor = grid.map((row, i) => row.map((p, k) => {
      const n = unit(cross(sub(grid[Math.min(I - 1, i + 1)][k], grid[Math.max(0, i - 1)][k]), sub(row[Math.min(K - 1, k + 1)], row[Math.max(0, k - 1)])));
      return dot(n, [0, p[1] - axis, p[2]]) < 0 ? n.map((v) => -v) : n;
    }));
    for (let i = 0; i + 1 < I; i++) for (let k = 0; k + 1 < K; k++) { const c = color(i, k); if (c) this.quad([grid[i][k], grid[i + 1][k], grid[i + 1][k + 1], grid[i][k + 1]], [nor[i][k], nor[i + 1][k], nor[i + 1][k + 1], nor[i][k + 1]], [c, c, c, c]); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    for (const [n, a] of [['position', this.pos], ['normal', this.nor], ['color', this.col]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(a, 3));
    return g;
  }
}
const mirror = (half: V[]) => [...half, ...half.slice(0, -1).reverse().map(([x, y, z]) => [x, y, -z])];

const BLACK = [0.008, 0.008, 0.012], GLASS = [0.012, 0.016, 0.03], TRIM = [0.03, 0.03, 0.04];

export class Garage {
  private env = reflection();
  private paint = new THREE.MeshLambertMaterial({ vertexColors: true, envMap: this.env, combine: THREE.AddOperation, reflectivity: 0.34 });
  private plain = new THREE.MeshBasicMaterial({ vertexColors: true });
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  /** Barcha mashinalarning g'ildiraklari bitta chizishda, aylanadi va buriladi */
  wheels: THREE.InstancedMesh;
  constructor(cars: number) {
    this.wheels = new THREE.InstancedMesh(wheelGeometry(), this.plain, cars * 4);
    this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.wheels.frustumCulled = false; this.wheels.count = 0;
  }

  /** +x tomonga qaragan mashina: kuzov, mayda qismlar va chiroqlar, tagidagi nur */
  car(spec: CarSpec, color = spec.color) {
    const s = SHAPE[spec.id], tone = new THREE.Color(color), body = [tone.r, tone.g, tone.b], L = s.len, two = new THREE.Color(s.stripe ?? color), band = [two.r, two.g, two.b];
    const m = new Skin(), e = new Skin();
    // x, yarim en, bel balandligi, o'rtadagi qavariqlik, pastki chet
    const keys = [
      [-2.24, 0.8, 0.8 * s.belt, 0.0, 0.4], [-2.12, 0.92, 0.88 * s.belt, 0.02, 0.3], [-1.75, 0.985, 0.91 * s.belt, 0.03, 0.24], [-AXLE, 1.01, 0.9 * s.belt, 0.03, 0.2],
      [-0.65, 0.955, 0.84 * s.belt, 0.02, 0.17], [0.3, 0.935, 0.8 * s.belt, 0.02, 0.17], [0.95, 0.97, 0.79 * s.hood, 0.03, 0.17], [AXLE, 0.995, 0.775 * s.hood, 0.035, 0.18],
      [1.8, 0.93, 0.68 * s.hood, 0.04, 0.17], [2.12, 0.78, 0.56 * s.hood, 0.03, 0.17], [2.3, 0.78 * s.round, 0.44 * s.hood, 0.02, 0.2]];
    const at = (x: number) => [1, 2, 3, 4].map((k) => catmull(keys, x, k));
    const xs: number[] = []; for (let i = 0; i <= 46; i++) xs.push(-2.24 + (4.54 * i) / 46);
    const half = (x: number) => {
      const [w0, b, crown, sill] = at(x), w = w0 * s.wide, d = Math.min(Math.abs(x - AXLE), Math.abs(x + AXLE)), lo = d < ARCH ? Math.max(sill, R + Math.sqrt(ARCH * ARCH - d * d)) : sill, y = (k: number) => lo + (b - lo) * k, X = x * L;
      return [[X, lo, w * 0.965], [X, y(0.3), w], [X, y(0.62), w * 0.985], [X, y(0.86), w * 0.95], [X, b - 0.01, w * 0.88], [X, b + crown * 0.4, w * 0.7], [X, b + crown * 0.8, w * 0.4], [X, b + crown, 0]];
    };
    const grid = xs.map((x) => mirror(half(x)));
    m.loft(grid, 0.45, (_, k) => (k === 6 || k === 7 ? band : body)); // kapot o'rtasidagi chiziq
    // old va orqa devor
    for (const [row, dir] of [[grid[0], -1], [grid[grid.length - 1], 1]] as const) for (let k = 0; k < 7; k++) { const a = row[k], b = row[k + 1], c = row[row.length - 2 - k], d = row[row.length - 1 - k]; m.flat([a, b, c, d], [dir, 0, 0], k < 1 ? TRIM : body); }
    // arkalar ichi va tagi qora bo'lib ko'rinsin
    e.box(-0.25 * L, 0.4, 0, 3.7 * L, 0.4, 1.36, BLACK); for (const x of [-AXLE, AXLE]) e.box(x * L, 0.45, 0, 0.72 * L, 0.42, 1.7, BLACK);

    // salon: yon oynalar, tom, old va orqa oyna
    const [c0, c1] = s.cab, H = s.roof, arc = s.high ? [[0, 0], [0.05, 0.62], [0.12, 0.95], [0.3, 1], [0.52, 1], [0.66, 0.92], [0.82, 0.52], [1, 0]] : [[0, 0], [0.13, 0.42], [0.27, 0.8], [0.4, 0.98], [0.52, 1], [0.64, 0.86], [0.8, 0.5], [1, 0]], top = Array.from({ length: 23 }, (_, i) => i / 22);
    const cab = top.map((t) => {
      const x = c0 + (c1 - c0) * t, [w0, b] = at(x), w = w0 * s.wide * 0.86, hh = Math.max(0, catmull(arc, t, 1)) * H, X = x * L, base = b - 0.03, taper = 1 - 0.12 * Math.abs(t - 0.45);
      return mirror([[1, 0], [0.955, 0.4], [0.9, 0.78], [0.8, 0.95], [0.6, 1.02], [0.32, 1.05], [0, 1.06]].map(([z, y]) => [X, base + hh * y, w * z * taper]));
    });
    m.loft(cab, 0.6, (i, k) => {
      const t = (i + 0.5) / 22, side = k < 2 || k > 9, pillar = k === 2 || k === 9;
      if (pillar) return body;
      if (side) return t > 0.36 && t < 0.4 ? TRIM : t < 0.12 ? body : GLASS;
      return t > (s.high ? 0.11 : 0.33) && t < 0.6 ? (k === 5 || k === 6 ? band : body) : GLASS;
    });

    // mayda qismlar
    const side = (x: number) => at(x)[0] * s.wide;
    for (const z of [-1, 1]) {
      m.box(0.62 * L, 0.87 * s.belt + 0.03, z * (side(0.62) + 0.03), 0.16, 0.1, 0.17, body, 0.02); // ko'zgu
      e.box(-0.05 * L, 0.185, z * side(0) * 0.985, 1.75 * L, 0.05, 0.05, TRIM); // ostona
      e.box(-0.62 * L, 0.6, z * (side(-0.62) - 0.005), 0.36, 0.17, 0.03, BLACK, 0.05); // havo tirqishi
      for (const x of [0.62, -0.4]) e.box(x * L, 0.53, z * (side(x) - 0.004), 0.012, 0.44, 0.012, BLACK, 0.03); // eshik chizig'i
      e.box(-0.22 * L, 0.68, z * (side(-0.22) - 0.002), 0.17, 0.022, 0.012, TRIM); // tutqich
      // faralar: qora korpus ichida ikki chiroq
            // kapot qiyaligi bo'ylab yotadi
      const lampAt = (x: number, k: number, up: number) => [x * L, at(x)[1] + up + (1 - k) * 0.02, z * side(x) * k], out = [0.4, 1, z * 0.3];
      e.flat([lampAt(1.72, 0.9, 0.012), lampAt(2.1, 0.86, 0.012), lampAt(2.14, 0.5, 0.02), lampAt(1.98, 0.56, 0.02)], out, BLACK);
      e.flat([lampAt(1.86, 0.86, 0.02), lampAt(2.07, 0.83, 0.02), lampAt(2.11, 0.55, 0.028), lampAt(2.03, 0.57, 0.028)], out, [0.9, 0.97, 1]);
      // orqa chiroqlar
      e.box(-2.235 * L, 0.7 * s.belt, z * 0.53, 0.05, 0.1, 0.46, [0.5, 0.01, 0.03]); e.box(-2.255 * L, 0.7 * s.belt, z * 0.53, 0.05, 0.045, 0.44, [1, 0.12, 0.14]);
      e.box(-2.27 * L, 0.33, z * 0.42, 0.1, 0.075, 0.15, [0.35, 0.36, 0.4]); e.box(-2.325 * L, 0.33, z * 0.42, 0.01, 0.05, 0.12, BLACK); // glushitel
    }
    e.box(-2.25 * L, 0.7 * s.belt, 0, 0.04, 0.022, 0.62, [1, 0.1, 0.12]); // o'rtadagi ingichka chiroq
    e.box(-2.24 * L, 0.52, 0, 0.04, 0.13, 0.46, [0.72, 0.74, 0.78]); // raqam
    e.box(-2.2 * L, 0.32, 0, 0.12, 0.15, 1.16, TRIM); for (const z of [-0.22, 0, 0.22]) e.box(-2.26 * L, 0.29, z, 0.08, 0.13, 0.02, BLACK);
    e.box(2.29 * L, 0.32 * s.hood, 0, 0.05, 0.1, s.round * 1.15, BLACK); // old panjara
    e.box(2.24 * L, 0.18, 0, 0.26, 0.03, 1.2 * s.round + 0.3, TRIM);
    for (const z of [-0.3, 0.3]) e.box(1.35 * L, at(1.35)[1] + 0.036, z, 0.34, 0.01, 0.13, BLACK, 0.02);
    if (s.wing > 0.6) { const y = 0.95 * s.belt + 0.2 * s.wing; m.box(-2.08 * L, y, 0, 0.36, 0.035, 1.76, body, 0.015); for (const z of [-0.89, 0.89]) m.box(-2.06 * L, y - 0.01, z, 0.42, 0.14, 0.025, body); for (const z of [-0.5, 0.5]) e.box(-2.02 * L, y - 0.1 * s.wing, z, 0.1, 0.22 * s.wing, 0.03, TRIM, 0.02); }
    else m.box(-2.16 * L, 0.89 * s.belt + 0.03, 0, 0.2, 0.05, 1.5, body, -0.03);

    // yo'lga tushgan nur
    const u = new Skin(), up = [0, 1, 0], N = [up, up, up, up], rings = [[0, 0.42], [0.6, 0.27], [0.82, 0.06], [1, 0]];
    for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) {
      const p = (a: number, r: number) => [Math.cos((a / 8) * Math.PI) * 3.6 * r, 0.05, Math.sin((a / 8) * Math.PI) * 2.1 * r], [[r0, l0], [r1, l1]] = [rings[k], rings[k + 1]], a = body.map((v) => v * l0), b = body.map((v) => v * l1);
      u.quad([p(i, r0), p(i, r1), p(i + 1, r1), p(i + 1, r0)], N, [a, b, b, a]);
    }
    const g = new THREE.Group();
    g.add(new THREE.Mesh(m.build(), this.paint), new THREE.Mesh(e.build(), this.plain), new THREE.Mesh(u.build(), this.glow));
    g.userData = { axle: AXLE * L, track: 0.835 * s.wide };
    return g;
  }

  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  /** g: car() qaytargan guruh, spin: g'ildirak aylangan burchak, steer: rul burchagi */
  roll(slot: number, g: THREE.Group, spin: number, steer: number) {
    const { axle, track } = g.userData as { axle: number; track: number }, c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
    for (let i = 0; i < 4; i++) {
      const x = i < 2 ? axle : -axle, side = i % 2 ? 1 : -1, z = side * track;
      this.v.set(g.position.x + x * c + z * s, R, g.position.z - x * s + z * c);
      // disk tashqariga qaraydi: chap tomondagisi 180 gradus burilgan
      this.e.set(0, g.rotation.y + (i < 2 ? -steer * 0.42 : 0) + (side < 0 ? Math.PI : 0), side < 0 ? spin : -spin);
      this.wheels.setMatrixAt(slot * 4 + i, this.m.compose(this.v, this.q.setFromEuler(this.e), this.one));
    }
    this.wheels.count = Math.max(this.wheels.count, slot * 4 + 4); this.wheels.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.env.dispose(); this.paint.dispose(); this.plain.dispose(); this.glow.dispose(); this.wheels.geometry.dispose(); this.wheels.dispose(); }
}

/** Tashqi tomoni +z: shina, disk, 5 juft kegay va tormoz supporti. Soyasi rangga singdirilgan */
function wheelGeometry() {
  const w = new Skin(), N = 20, W = 0.125, at = (a: number, r: number, z: number) => [Math.cos(a) * r, Math.sin(a) * r, z];
  const ring = (r0: number, z0: number, r1: number, z1: number, c: V, d = c) => { for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2, n = [0, 0, 1], o = r0 === r1 ? at((a + b) / 2, 1, 0) : n; w.quad([at(a, r0, z0), at(a, r1, z1), at(b, r1, z1), at(b, r0, z0)], [o, o, o, o], [c, d, d, c]); } };
  ring(R, -W, R, W * 0.75, [0.014, 0.014, 0.018]); ring(R, W * 0.75, R * 0.93, W, [0.03, 0.03, 0.036], [0.022, 0.022, 0.027]); ring(R * 0.93, W, R * 0.76, W * 0.94, [0.022, 0.022, 0.027], [0.012, 0.012, 0.015]);
  ring(R * 0.76, W * 0.96, R * 0.7, W * 0.8, [0.62, 0.65, 0.72], [0.25, 0.26, 0.3]); ring(R * 0.7, W * 0.8, R * 0.56, W * 0.3, [0.1, 0.1, 0.12], [0.015, 0.015, 0.02]); ring(R * 0.56, W * 0.3, 0, W * 0.3, [0.03, 0.03, 0.036], [0.06, 0.06, 0.07]);
  for (let i = 0; i < 5; i++) for (const o of [-0.16, 0.16]) { // kegaylar: chetida och, markazda to'qroq
    const a = (i / 5) * Math.PI * 2, c = [0.42, 0.44, 0.5], d = [0.2, 0.21, 0.25], n = [0, 0, 1], b = a + o;
    w.quad([at(a - 0.5 + o, R * 0.12, W * 0.62), at(b - 0.055, R * 0.72, W * 0.88), at(b + 0.055, R * 0.72, W * 0.88), at(a + 0.5 + o, R * 0.12, W * 0.62)], [n, n, n, n], [d, c, c, d]);
  }
  ring(R * 0.15, W * 0.64, 0, W * 0.68, [0.3, 0.32, 0.36], [0.1, 0.1, 0.12]);
  return w.build();
}
