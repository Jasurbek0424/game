// Poyga: sof hisob-kitob (yo'l, mashina harakati, botlar). Chizish, tovush va ekran haqida hech narsa bilmaydi.
// O'lchovlar: metr, sekund, radian. heading = 0 bo'lsa mashina +x tomonga qaraydi.

export type CarSpec = { id: string; name: string; color: number; top: number; acc: number; turn: number; grip: number };
export const CARS: CarSpec[] = [
  { id: 'chaqmoq', name: 'Chaqmoq', color: 0xe8203c, top: 61, acc: 17, turn: 1.62, grip: 5.2 },
  { id: 'burgut', name: 'Burgut', color: 0x1f8fff, top: 64, acc: 14.5, turn: 1.5, grip: 4.8 },
  { id: 'qoplon', name: 'Qoplon', color: 0xffb020, top: 58.5, acc: 20, turn: 1.66, grip: 5.4 },
  { id: 'ilon', name: 'Ilon', color: 0x27d17c, top: 59, acc: 17, turn: 1.85, grip: 6.4 },
  { id: 'boron', name: 'Bo‘ron', color: 0xb45cff, top: 62.5, acc: 16, turn: 1.55, grip: 4.4 },
];

export const LAPS = 3;
export const HALF = 9; // yo'lning yarim eni
const RADIUS = 1.5; // mashinalar to'qnashadigan doira

export type Track = { n: number; len: number; step: number; x: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; bend: Float32Array };

const CITY: [number, number][] = [[-150, 0], [0, 0], [150, 0], [240, 35], [262, 125], [200, 195], [110, 180], [45, 105], [-40, 110], [-75, 190], [-150, 235], [-240, 200], [-262, 100], [-225, 25]];

/** Yopiq silliq chiziq, teng oraliqli nuqtalarga bo'lingan. 0-nuqta marra chizig'ida */
export function buildTrack(points = CITY, spacing = 3): Track {
  const raw: [number, number][] = [], m = points.length;
  for (let i = 0; i < m; i++) {
    const [p0, p1, p2, p3] = [points[(i + m - 1) % m], points[i], points[(i + 1) % m], points[(i + 2) % m]];
    for (let k = 0; k < 60; k++) {
      const t = k / 60, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      raw.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  const at = [0];
  for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; at.push(at[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = at[raw.length], n = Math.round(len / spacing), step = len / n;
  const [x, z, tx, tz, bend] = Array.from({ length: 5 }, () => new Float32Array(n));
  const start = at[60]; // ikkinchi nuqta: to'g'ri yo'lning o'rtasi
  for (let i = 0, j = 0; i < n; i++) {
    const d = (start + i * step) % len;
    if (d < at[j]) j = 0;
    while (at[j + 1] < d) j++;
    const a = raw[j], b = raw[(j + 1) % raw.length], k = (d - at[j]) / (at[j + 1] - at[j]);
    x[i] = a[0] + (b[0] - a[0]) * k; z[i] = a[1] + (b[1] - a[1]) * k;
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n, dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz);
    tx[i] = dx / l; tz[i] = dz / l;
  }
  for (let i = 0; i < n; i++) { const b = (i + 4) % n, a = (i + n - 4) % n; bend[i] = Math.atan2(tx[a] * tz[b] - tz[a] * tx[b], tx[a] * tx[b] + tz[a] * tz[b]) / (8 * step); }
  return { n, len, step, x, z, tx, tz, bend };
}

export type Car = {
  spec: CarSpec; name: string; bot: boolean; skill: number; lane: number;
  x: number; z: number; heading: number; vx: number; vz: number; steer: number;
  at: number; // eng yaqin yo'l nuqtasi
  lat: number; // yo'l o'rtasidan siljish, chapga manfiy
  dist: number; // startdan beri bosib o'tilgan yo'l (marra chizig'idan boshlab, start orqada: manfiy)
  time: number; done: number | null; // marraga kelgan vaqti
  lost: number; hit: number; // necha sekund qotib yoki teskari turibdi; oxirgi zarba kuchi
};
export type Input = { steer: number; brake: boolean };
export const speedOf = (c: Car) => c.vx * Math.cos(c.heading) + c.vz * Math.sin(c.heading);
export const lapOf = (t: Track, c: Car) => Math.max(1, Math.min(LAPS, Math.floor(c.dist / t.len) + 1));

export function makeCar(t: Track, slot: number, spec: CarSpec, name: string, bot: boolean, rnd = Math.random): Car {
  const back = 10 + slot * 7, i = Math.round((t.len - back) / t.step) % t.n, lat = slot % 2 ? 3.6 : -3.6;
  return {
    spec, name, bot, skill: 0.88 + rnd() * 0.1, lane: (rnd() - 0.5) * 8,
    x: t.x[i] - t.tz[i] * lat, z: t.z[i] + t.tx[i] * lat, heading: Math.atan2(t.tz[i], t.tx[i]), vx: 0, vz: 0, steer: 0,
    at: i, lat, dist: i * t.step - t.len, time: 0, done: null, lost: 0, hit: 0,
  };
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Mashinaning yo'ldagi o'rnini yangilaydi: faqat yaqin atrofdagi nuqtalar qaraladi */
function locate(t: Track, c: Car) {
  let best = c.at, bd = Infinity;
  for (let k = -6; k <= 8; k++) { const i = (c.at + k + t.n) % t.n, d = (t.x[i] - c.x) ** 2 + (t.z[i] - c.z) ** 2; if (d < bd) { bd = d; best = i; } }
  const dx = c.x - t.x[best], dz = c.z - t.z[best];
  c.lat = dz * t.tx[best] - dx * t.tz[best];
  const s = best * t.step + dx * t.tx[best] + dz * t.tz[best], was = ((c.dist % t.len) + t.len) % t.len;
  let d = s - was;
  if (d > t.len / 2) d -= t.len; else if (d < -t.len / 2) d += t.len;
  c.dist += d; c.at = best;
}

/** Yo'l o'rtasiga, to'g'ri tomonga qaratib qo'yadi */
export function rescue(t: Track, c: Car) {
  const i = c.at;
  c.x = t.x[i]; c.z = t.z[i]; c.heading = Math.atan2(t.tz[i], t.tx[i]);
  c.vx = t.tx[i] * 12; c.vz = t.tz[i] * 12; c.steer = 0; c.lost = 0;
  locate(t, c);
}

function drive(t: Track, c: Car, inp: Input, dt: number, boost: number) {
  const s = c.spec, cos = Math.cos(c.heading), sin = Math.sin(c.heading);
  let v = c.vx * cos + c.vz * sin, side = c.vz * cos - c.vx * sin;
  c.steer += (inp.steer - c.steer) * (1 - Math.exp(-dt * (inp.steer ? 9 : 14)));
  if (inp.brake) v = Math.max(-9, v - (v > 0 ? 38 : 12) * dt);
  else v += s.acc * boost * Math.max(-1, 1 - (v / (s.top * boost)) ** 2) * dt;
  v -= Math.abs(c.steer) * v * 0.1 * dt; // burilish tezlikni ozgina yeydi
  side *= Math.exp(-dt * (inp.brake ? s.grip * 0.45 : s.grip)); // tormozda sirpanadi
  const rate = c.steer * s.turn * Math.min(1, Math.abs(v) / 12) * (1 - 0.38 * Math.min(1, Math.abs(v) / s.top)) * Math.sign(v || 1) * (inp.brake && v > 15 ? 1.25 : 1);
  c.vx = v * cos - side * sin; c.vz = v * sin + side * cos;
  c.heading = wrap(c.heading + rate * dt);
  c.x += c.vx * dt; c.z += c.vz * dt;
  locate(t, c);

  // devor: tashqariga ketgan tezlik so'nadi, mashina yo'l bo'ylab sirg'alib ketadi
  const max = HALF - 1.2, i = c.at;
  if (Math.abs(c.lat) > max) {
    const sg = Math.sign(c.lat), nx = -t.tz[i] * sg, nz = t.tx[i] * sg, over = Math.abs(c.lat) - max, out = c.vx * nx + c.vz * nz;
    c.x -= nx * over; c.z -= nz * over; c.lat = max * sg;
    if (out > 0) {
      c.hit = Math.max(c.hit, out);
      c.vx -= nx * out * 1.15; c.vz -= nz * out * 1.15;
      const k = Math.exp(-dt * 0.9) * (1 - Math.min(0.25, out * 0.006)); c.vx *= k; c.vz *= k;
    }
    const d = wrap(Math.atan2(t.tz[i], t.tx[i]) - c.heading);
    if (Math.abs(d) < 1.6 && Math.sign(d) === -sg) c.heading += d * (1 - Math.exp(-dt * 4)); // burnini yo'lga qaytaradi
  }
  const along = c.vx * t.tx[i] + c.vz * t.tz[i];
  c.lost = along < 2 && !inp.brake ? c.lost + dt : 0;
  if (c.lost > 2.2) rescue(t, c);
}

/** Bot: oldindagi nuqtaga qaraydi, burilish oldidan sekinlaydi */
export function botInput(t: Track, c: Car, cars: Car[]): Input {
  const v = Math.max(5, speedOf(c)), look = 9 + v * 0.42, i = Math.round(c.at + look / t.step) % t.n;
  let lane = c.lane;
  for (const o of cars) { const gap = o.dist - c.dist; if (o !== c && gap > 0 && gap < 16 && Math.abs(o.lat - c.lat) < 2.6) lane = o.lat > 0 ? o.lat - 4.5 : o.lat + 4.5; }
  lane = Math.max(-6, Math.min(6, lane + t.bend[i] * 160)); // burilishning ichki tomoniga
  const a = wrap(Math.atan2(t.z[i] + t.tx[i] * lane - c.z, t.x[i] - t.tz[i] * lane - c.x) - c.heading);
  let max = Infinity;
  for (let k = 4; k < 26; k += 3) {
    const j = (c.at + k) % t.n, safe = Math.sqrt((26 * c.skill) / Math.max(0.004, Math.abs(t.bend[j])));
    max = Math.min(max, Math.sqrt(safe * safe + 2 * 24 * Math.max(0, k * t.step - 8)));
  }
  return { steer: Math.max(-1, Math.min(1, a * 3.2)), brake: v > max };
}

export type Race = { track: Track; cars: Car[]; me: Car; time: number };
export function makeRace(track: Track, spec: CarSpec, name: string, bots: string[], rnd = Math.random): Race {
  const rest = CARS.filter((c) => c !== spec);
  const cars = bots.map((b, i) => makeCar(track, i, rest[i % rest.length], b, true, rnd));
  const me = makeCar(track, bots.length, spec, name, false, rnd);
  return { track, cars: [...cars, me], me, time: 0 };
}

/** Bitta qadam. Qadam kattaligi 1/60 dan oshmasin */
export function step(r: Race, input: Input, dt: number) {
  r.time += dt;
  for (const c of r.cars) {
    c.hit = 0;
    let boost = 1;
    if (c.bot) { // juda uzoqlashib ketmasin: oldindagisi sal bo'shashadi, orqadagisi yetib oladi
      const gap = c.dist - r.me.dist;
      boost = (0.93 + (c.skill - 0.88) * 0.6) * (1 - Math.max(-0.05, Math.min(0.14, gap / 1500)));
    }
    drive(r.track, c, c.bot || c.done != null ? botInput(r.track, c, r.cars) : input, dt, c.done != null ? 0.6 : boost);
    if (c.done == null) { c.time = r.time; if (c.dist >= LAPS * r.track.len) c.done = r.time; }
  }
  for (let i = 0; i < r.cars.length; i++) for (let j = i + 1; j < r.cars.length; j++) {
    const a = r.cars[i], b = r.cars[j], dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d >= RADIUS * 2 || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, push = (RADIUS * 2 - d) / 2, rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
    if (rel > 0) { const k = rel * 0.6; a.vx -= nx * k; a.vz -= nz * k; b.vx += nx * k; b.vz += nz * k; a.hit = Math.max(a.hit, rel); b.hit = Math.max(b.hit, rel); }
  }
}

/** Oldindan orqaga: avval marraga kelganlar vaqti bo'yicha, keyin yo'ldagilar */
export const standings = (r: Race) => [...r.cars].sort((a, b) => (a.done ?? Infinity) - (b.done ?? Infinity) || b.dist - a.dist);
