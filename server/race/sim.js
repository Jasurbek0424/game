// Poyga: sof hisob-kitob (yo'llar, mashina harakati, botlar). Server ham, brauzer ham shu faylni ishlatadi, turlari sim.d.ts da.
// O'lchovlar: metr, sekund, radian. heading = 0 bo'lsa mashina +x tomonga qaraydi.

export const CARS = [
  { id: 'chaqmoq', name: 'Chaqmoq', color: 0xe8203c, top: 61, acc: 17, turn: 1.62, grip: 5.2 },
  { id: 'burgut', name: 'Burgut', color: 0x1f8fff, top: 64, acc: 14.5, turn: 1.5, grip: 4.8 },
  { id: 'qoplon', name: 'Qoplon', color: 0xffb020, top: 58.5, acc: 20, turn: 1.66, grip: 5.4 },
  { id: 'ilon', name: 'Ilon', color: 0x27d17c, top: 59, acc: 17, turn: 1.85, grip: 6.4 },
  { id: 'boron', name: 'Bo‘ron', color: 0xb45cff, top: 62.5, acc: 16, turn: 1.55, grip: 4.4 },
  { id: 'lochin', name: 'Lochin', color: 0xeef2ff, top: 65.5, acc: 13.5, turn: 1.46, grip: 4.9 },
  { id: 'arslon', name: 'Arslon', color: 0xff6a1a, top: 60, acc: 19, turn: 1.56, grip: 4.7 },
  { id: 'bori', name: 'Bo‘ri', color: 0x5f7396, top: 57.5, acc: 21, turn: 1.72, grip: 6 },
  { id: 'ajdar', name: 'Ajdar', color: 0x10c4bd, top: 63, acc: 15.5, turn: 1.6, grip: 5 },
  { id: 'kiyik', name: 'Kiyik', color: 0xff5fa8, top: 58, acc: 18, turn: 1.95, grip: 6.6 },
];

export const HALF = 9; // yo'lning yarim eni
// rocket: oldindagini quvlaydi, front: oldinga, rear: orqaga, triple: uchta yoyilib, orb: birinchini quvlab yo'lidagilarni ham uradigan katta shar
export const ITEMS = ['', 'nitro', 'shield', 'shock', 'rocket', 'front', 'rear', 'triple', 'orb'];
export const SLOTS = 3; // qo'lda bir vaqtda shuncha kuch turadi
const RADIUS = 1.5; // mashinalar to'qnashadigan doira

// start doim 1-nuqtada (0, 0), birinchi to'g'ri yo'l +x tomonga
export const TRACKS = {
  shahar: { name: 'Tungi shahar', points: [[-150, 0], [0, 0], [150, 0], [240, 35], [262, 125], [200, 195], [110, 180], [45, 105], [-40, 110], [-75, 190], [-150, 235], [-240, 200], [-262, 100], [-225, 25]] },
  tog: { name: 'Tog‘ yo‘li', points: [[-150, 0], [0, 0], [130, 0], [215, 40], [205, 125], [120, 140], [75, 205], [140, 275], [90, 350], [-10, 330], [-35, 240], [-100, 190], [-185, 235], [-265, 190], [-225, 105], [-255, 30]] },
  sohil: { name: 'Sohil', points: [[-180, 0], [0, 0], [180, 0], [330, 30], [400, 130], [340, 230], [210, 235], [110, 180], [0, 200], [-90, 270], [-220, 280], [-320, 200], [-310, 80], [-250, 15]] },
  chol: { name: 'Cho‘l', points: [[-200, 0], [0, 0], [200, 0], [340, 50], [370, 170], [270, 250], [130, 215], [0, 140], [-130, 170], [-230, 265], [-360, 250], [-410, 130], [-340, 25]] },
  qish: { name: 'Qorli o‘rmon', points: [[-130, 0], [0, 0], [130, 0], [215, 45], [200, 125], [110, 155], [70, 220], [125, 290], [95, 370], [0, 385], [-65, 325], [-55, 235], [-110, 165], [-200, 170], [-270, 105], [-225, 25]] },
  vulqon: { name: 'Vulqon', points: [[-150, 0], [0, 0], [140, 0], [230, -50], [325, -10], [330, 95], [240, 145], [140, 120], [60, 165], [55, 255], [-35, 310], [-130, 260], [-135, 160], [-225, 110], [-240, 30]] },
  samarqand: { name: 'Samarqand', points: [[-160, 0], [0, 0], [160, 0], [225, 50], [230, 160], [165, 220], [65, 205], [0, 140], [-70, 115], [-125, 170], [-130, 255], [-195, 305], [-275, 260], [-290, 150], [-280, 60], [-230, 10]] },
};

/** Yopiq silliq chiziq, teng oraliqli nuqtalarga bo'lingan. 0-nuqta marra chizig'ida */
export function buildTrack(id = 'shahar') {
  const points = TRACKS[id].points, spacing = 3, raw = [], m = points.length;
  for (let i = 0; i < m; i++) {
    const [p0, p1, p2, p3] = [points[(i + m - 1) % m], points[i], points[(i + 1) % m], points[(i + 2) % m]];
    for (let k = 0; k < 60; k++) {
      const t = k / 60, f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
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
  return { id, n, len, step, x, z, tx, tz, bend };
}

/** Kuch qutilari: yo'l bo'ylab har ~220 metrda uchtadan */
export function spotsOf(t) {
  const rows = Math.round(t.len / 220), out = [];
  for (let k = 0; k < rows; k++) {
    const i = Math.round(((k + 0.6) / rows) * t.n) % t.n;
    for (const lat of [-5, 0, 5]) out.push({ s: i * t.step, lat, x: t.x[i] - t.tz[i] * lat, z: t.z[i] + t.tx[i] * lat });
  }
  return out;
}

export const speedOf = (c) => c.vx * Math.cos(c.heading) + c.vz * Math.sin(c.heading);
export const lapOf = (r, c) => Math.max(1, Math.min(r.laps, Math.floor(c.dist / r.track.len) + 1));

/**
 * mode: mine: shu yerda boshqariladi, auto: shu yerda bot haydaydi, far: holati tarmoqdan keladi.
 * dist: marra chizig'idan beri bosilgan yo'l (start orqada, shuning uchun manfiydan boshlanadi), lat: yo'l o'rtasidan siljish.
 * boost, shield, stun: qolgan sekundlar, items: joylardagi kuchlar (ITEMS dagi raqam, 0 bo'sh), lost: necha sekund qotib yoki teskari turibdi, hit: oxirgi zarba kuchi.
 */
export function makeCar(t, slot, e, rnd = Math.random) {
  const back = 10 + slot * 7, i = Math.round((t.len - back) / t.step) % t.n, lat = slot % 2 ? 3.6 : -3.6, spec = CARS.find((c) => c.id === e.car) ?? CARS[0];
  return {
    id: e.id, spec, name: e.name, bot: e.bot, color: e.color ?? spec.color, mode: e.bot ? 'auto' : 'far', out: false, skill: 0.88 + rnd() * 0.1, lane: (rnd() - 0.5) * 8,
    x: t.x[i] - t.tz[i] * lat, z: t.z[i] + t.tx[i] * lat, heading: Math.atan2(t.tz[i], t.tx[i]), vx: 0, vz: 0, steer: 0,
    at: i, lat, dist: i * t.step - t.len, done: null, lost: 0, hit: 0, age: 0, items: Array(SLOTS).fill(0), boost: 0, shield: 0, stun: 0,
  };
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Mashinaning yo'ldagi o'rnini yangilaydi: faqat yaqin atrofdagi nuqtalar qaraladi */
export function locate(t, c) {
  let best = c.at, bd = Infinity;
  for (let k = -6; k <= 8; k++) { const i = (c.at + k + t.n) % t.n, d = (t.x[i] - c.x) ** 2 + (t.z[i] - c.z) ** 2; if (d < bd) { bd = d; best = i; } }
  const dx = c.x - t.x[best], dz = c.z - t.z[best];
  c.lat = dz * t.tx[best] - dx * t.tz[best];
  const s = best * t.step + dx * t.tx[best] + dz * t.tz[best], was = ((c.dist % t.len) + t.len) % t.len;
  let d = s - was;
  if (d > t.len / 2) d -= t.len; else if (d < -t.len / 2) d += t.len;
  c.dist += d; c.at = best;
}

/** Tarmoqdan kelgan joyni qo'yadi: yo'ldagi nuqta bosilgan masofadan topiladi */
export function place(t, c, dist) {
  c.dist = dist; c.at = (((Math.round(dist / t.step) % t.n) + t.n) % t.n);
  locate(t, c);
}

/** Yo'l o'rtasiga, to'g'ri tomonga qaratib qo'yadi */
export function rescue(t, c) {
  const i = c.at;
  c.x = t.x[i]; c.z = t.z[i]; c.heading = Math.atan2(t.tz[i], t.tx[i]);
  c.vx = t.tx[i] * 12; c.vz = t.tz[i] * 12; c.steer = 0; c.lost = 0;
  locate(t, c);
}

const FREE = { steer: 0, brake: false };
function drive(t, c, inp, dt, power) {
  const nitro = c.boost > 0, boost = power * (nitro ? 1.3 : 1), acc = c.stun > 0 ? 0 : c.spec.acc * power * (nitro ? 2 : 1);
  if (c.stun > 0) inp = FREE;
  const s = c.spec, cos = Math.cos(c.heading), sin = Math.sin(c.heading);
  let v = c.vx * cos + c.vz * sin, side = c.vz * cos - c.vx * sin;
  c.steer += (inp.steer - c.steer) * (1 - Math.exp(-dt * (inp.steer ? 9 : 14)));
  if (inp.brake) v = Math.max(-9, v - (v > 0 ? 38 : 12) * dt);
  else v += acc * Math.max(-1, 1 - (v / (s.top * boost)) ** 2) * dt;
  if (c.stun > 0) v *= Math.exp(-dt * 1.1);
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
export function botInput(t, c, cars) {
  const v = Math.max(5, speedOf(c)), look = 9 + v * 0.42, i = Math.round(c.at + look / t.step) % t.n;
  let lane = c.lane;
  for (const o of cars) { const gap = o.dist - c.dist; if (o !== c && !o.out && gap > 0 && gap < 16 && Math.abs(o.lat - c.lat) < 2.6) lane = o.lat > 0 ? o.lat - 4.5 : o.lat + 4.5; }
  lane = Math.max(-6, Math.min(6, lane + t.bend[i] * 160)); // burilishning ichki tomoniga
  const a = wrap(Math.atan2(t.z[i] + t.tx[i] * lane - c.z, t.x[i] - t.tz[i] * lane - c.x) - c.heading);
  let max = Infinity;
  for (let k = 4; k < 26; k += 3) {
    const j = (c.at + k) % t.n, safe = Math.sqrt((26 * c.skill) / Math.max(0.004, Math.abs(t.bend[j])));
    max = Math.min(max, Math.sqrt(safe * safe + 2 * 24 * Math.max(0, k * t.step - 8)));
  }
  return { steer: Math.max(-1, Math.min(1, a * 3.2)), brake: v > max };
}

/** entries tartibi bo'yicha saf tortadi: birinchisi oldinda */
export const makeRace = (track, laps, entries, rnd = Math.random) => ({ track, laps, time: 0, cars: entries.map((e, i) => makeCar(track, i, e, rnd)) });

/** Bitta qadam, 1/60 dan oshmasin. Faqat shu yerda hisoblanadigan mashinalar o'zgaradi, uzoqdagilar taxminan suriladi */
export function step(r, dt, input = FREE) {
  r.time += dt;
  const live = r.cars.filter((c) => !c.out), men = live.filter((c) => !c.bot && c.done == null);
  // botlar odamlardan juda uzoqlashib ketmasin: oldindagisi sal bo'shashadi, orqadagisi yetib oladi
  const ref = men.length ? men.reduce((a, c) => a + c.dist, 0) / men.length : null;
  for (const c of live) {
    c.hit = 0;
    for (const k of ['boost', 'shield', 'stun']) if (c[k] > 0) c[k] = Math.max(0, c[k] - dt);
    if (c.mode === 'far') {
      c.age += dt;
      if (c.age > 0.25) drive(r.track, c, botInput(r.track, c, live), dt, c.done != null ? 0.6 : 0.92); // paket kechikdi: yo'ldan chiqib ketmasin
      else { c.x += c.vx * dt; c.z += c.vz * dt; locate(r.track, c); }
      continue;
    }
    const own = c.mode === 'mine' && c.done == null;
    let power = 1;
    if (!own) power = (0.93 + (c.skill - 0.88) * 0.6) * (c.bot && ref != null ? 1 - Math.max(-0.05, Math.min(0.14, (c.dist - ref) / 1500)) : 1);
    drive(r.track, c, own ? input : botInput(r.track, c, live), dt, c.done != null ? 0.6 : power);
  }
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j], A = a.mode !== 'far', B = b.mode !== 'far';
    if (!A && !B) continue;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d >= RADIUS * 2 || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d, push = (RADIUS * 2 - d) / 2, rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz, k = Math.max(0, rel) * 0.6;
    if (A) { a.x -= nx * push; a.z -= nz * push; a.vx -= nx * k; a.vz -= nz * k; a.hit = Math.max(a.hit, rel); }
    if (B) { b.x += nx * push; b.z += nz * push; b.vx += nx * k; b.vz += nz * k; b.hit = Math.max(b.hit, rel); }
  }
}

/** a dan b gacha yo'l bo'ylab eng qisqa masofa, aylana farqi hisobga olinmaydi: musbat bo'lsa b oldinda */
export const gapOf = (t, a, b) => { const d = (((b - a) % t.len) + t.len) % t.len; return d > t.len / 2 ? d - t.len : d; };
/** Yo'ldagi masofa va siljishdan sahnadagi joy */
export function roadAt(t, s, lat) {
  const f = (((s / t.step) % t.n) + t.n) % t.n, i = Math.floor(f) % t.n, j = (i + 1) % t.n, k = f - Math.floor(f), mix = (a) => a[i] + (a[j] - a[i]) * k, tx = mix(t.tx), tz = mix(t.tz);
  return { x: mix(t.x) - tz * lat, z: mix(t.z) + tx * lat, heading: Math.atan2(tz, tx) };
}
/** O'q yo'l bo'ylab uchadi: v oldinga (orqaga otilsa manfiy), w yonga tezlik. Devordan qaytadi */
export function moveShot(o, dt) {
  o.s += o.v * dt; o.lat += o.w * dt;
  const max = HALF - 0.8;
  if (Math.abs(o.lat) > max) { o.lat = max * Math.sign(o.lat); o.w = -o.w; }
}

/** Oldindan orqaga: avval marraga kelganlar vaqti bo'yicha, keyin yo'ldagilar */
export const standings = (r) => r.cars.filter((c) => !c.out).sort((a, b) => (a.done ?? Infinity) - (b.done ?? Infinity) || b.dist - a.dist);

// Tarmoq uchun ixcham holat: butun sonlar. Bayroqlar: 1 bot haydayapti, 2 nitro, 4 qalqon, 8 karaxt, 16 chiqarilgan
export const pack = (r) => r.cars.map((c) => [
  Math.round(c.x * 20), Math.round(c.z * 20), Math.round(c.heading * 500), Math.round(c.vx * 20), Math.round(c.vz * 20), Math.round(c.steer * 50), Math.round(c.dist * 10),
  (c.mode === 'auto' ? 1 : 0) | (c.boost > 0 ? 2 : 0) | (c.shield > 0 ? 4 : 0) | (c.stun > 0 ? 8 : 0) | (c.out ? 16 : 0), c.items.reduce((a, k, i) => a | (k << (i * 4)), 0), c.done == null ? 0 : Math.round(c.done * 1000)]);
/** Joylashuvdan tashqari hammasini yangilaydi (kuchlar, natija): o'z mashinasi uchun ham yaraydi */
export function unpack(c, a) {
  const f = a[7], on = (b) => (f & b ? 0.4 : 0); // keyingi paketgacha yetadi
  c.boost = on(2); c.shield = on(4); c.stun = on(8); c.out = !!(f & 16); c.items = c.items.map((_, i) => (a[8] >> (i * 4)) & 15); c.done = a[9] ? a[9] / 1000 : null;
}
