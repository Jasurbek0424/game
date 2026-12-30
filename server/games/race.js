// Neon poyga: real vaqtli o'yin. Har kim o'z mashinasini o'z telefonida hisoblaydi va joyini yuboradi,
// server esa botlar, kuch qutilari, zarbalar va natijani boshqaradi hamda holatni hammaga tarqatadi.
import { buildTrack, CARS, gapOf, HALF, ITEMS, makeRace, moveShot, pack, place, spotsOf, standings, step, TRACKS } from '../race/sim.js';

export const meta = { id: 'race', minPlayers: 1, maxPlayers: 6, realtime: true };
export const defaultOptions = { track: 'shahar', laps: 3, powers: true, fill: true };
export function cleanOptions(o, cur) {
  o = o ?? {};
  return {
    track: typeof o.track === 'string' && Object.hasOwn(TRACKS, o.track) ? o.track : cur.track,
    laps: [1, 2, 3, 5, 7].includes(o.laps) ? o.laps : cur.laps,
    powers: typeof o.powers === 'boolean' ? o.powers : cur.powers,
    fill: typeof o.fill === 'boolean' ? o.fill : cur.fill,
  };
}
export const validCar = (id) => CARS.some((c) => c.id === id);

const COUNT = 4; // start oldidan sanoq, s
const AWAY = 2.5; // shuncha vaqt joyi kelmasa, mashinani bot haydaydi
const LATE = 40; // birinchi odam marraga kelgach qolganlarni shuncha kutamiz
const RESPAWN = 1.5, NITRO = 2.2, SHIELD = 5, STUN = 1.2, IMMUNE = 3, REACH = 90;
// o'qlar: tezlik (m/s, front va triple otgan mashinaning tezligiga qo'shiladi), umri (s), tegish kengligi (m), karaxtlik (s)
const SHOTS = {
  rocket: { v: 105, life: 6, wide: 2, stun: STUN },
  front: { v: 55, life: 2.2, wide: 1.9, stun: STUN },
  rear: { v: -35, life: 3, wide: 1.9, stun: STUN },
  triple: { v: 50, life: 1.8, wide: 1.7, stun: STUN },
  orb: { v: 105, life: 20, wide: 4, stun: 1.7 },
};
const ORB_WIDE = 5; // orqaga otilgan o'q katta sharni shuncha yon masofada ham urib tushiradi
const LOCK = 160; // quvlovchi o'q shuncha masofadagini nishonga oladi
// qutidan nima chiqadi: takrorlangani ko'proq tushadi. Birinchiga oldinga otadigan narsa kerak emas, katta shar faqat orqadagilarga
const LEAD = ['nitro', 'shield', 'shield', 'rear', 'rear'];
const PACK = ['nitro', 'nitro', 'shield', 'shield', 'shock', 'rocket', 'rocket', 'front', 'front', 'rear', 'triple', 'triple'];
const LAST = [...PACK, 'orb', 'orb', 'rocket'];
const TOP = 95; // hech bir mashina bundan tez yurolmaydi, m/s
const BOTS = ['Botir', 'Gulnora', 'Sardor', 'Malika', 'Jahongir', 'Nodira'];
const SPARE = [0xb8f23c, 0x9a6a3a, 0x2c3457, 0xfff07a, 0xb9c0cc]; // bir xil mashina ikkinchi marta tanlansa
const tracks = new Map(), trackOf = (id) => tracks.get(id) ?? tracks.set(id, buildTrack(id)).get(id);
let races = 0, shotId = 0;

export function createGame(ids, options, rnd, members) {
  const men = members.filter((m) => !m.bot), bots = members.filter((m) => m.bot).map((m) => ({ id: m.id, name: m.name, bot: true }));
  if (options.fill) for (const name of BOTS) if (men.length + bots.length < meta.maxPlayers && !bots.some((b) => b.name === name)) bots.push({ id: 'b' + bots.length, name, bot: true });
  // odamlar tanlaganini oladi, botlarga qolgan mashinalar tegadi
  const used = new Set(men.map((m) => m.car)), rest = CARS.filter((c) => !used.has(c.id));
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  bots.forEach((b, i) => { b.car = (rest[i] ?? CARS[i % CARS.length]).id; });
  for (let i = men.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [men[i], men[j]] = [men[j], men[i]]; }
  const seen = new Set();
  let spare = 0;
  const entries = [...bots, ...men.map((m) => ({ id: m.id, name: m.name, bot: false, car: m.car ?? CARS[0].id }))]; // botlar oldinda turadi
  // avval odamlar o'z rangini oladi
  for (const e of [...entries].reverse()) { e.color = seen.has(e.car) ? SPARE[spare++ % SPARE.length] : CARS.find((c) => c.id === e.car).color; seen.add(e.car); }
  const track = trackOf(options.track), race = makeRace(track, options.laps, entries, rnd);
  for (const c of race.cars) Object.assign(c, { heard: 0, sent: c.dist, immune: 0, hold: 0, was: c.dist });
  return {
    phase: 'play', round: ++races, options, race, rnd, startIn: COUNT, paused: false, first: null, results: null, events: [], shots: [],
    players: entries.map((e) => ({ id: e.id })), spots: options.powers ? spotsOf(track) : [], back: options.powers ? spotsOf(track).map(() => 0) : [],
  };
}
export const startRound = () => [{ t: 'race' }];
export const act = () => ({ error: 'Bu o‘yinda bunday harakat yo‘q' });
export const autoMove = () => ({});
export const current = () => null;
export const addPlayer = () => {};
export function removePlayer(g, id) {
  const c = g.race.cars.find((x) => x.id === id);
  if (c) c.out = true; // o'rni qoladi, qolganlarning raqami siljimaydi
  return [];
}

const car = (g, id) => g.race.cars.find((c) => c.id === id && !c.bot && !c.out);
const cry = (g, kind, from, to) => g.events.push([kind, g.race.cars.indexOf(from), to ? g.race.cars.indexOf(to) : -1]);

/** O'yinchidan kelgan xabarlar */
export function message(g, id, msg) {
  const c = car(g, id);
  if (!c || g.phase !== 'play') return;
  if (msg.t === 'back') { if (c.done != null) return; c.mode = 'far'; c.heard = g.race.time; c.sent = c.dist; c.age = 0; return; }
  if (g.startIn > 0 || g.paused || c.mode !== 'far' || c.done != null) return;
  if (msg.t === 'use') return void use(g, c, msg.slot ?? c.items.findIndex((k) => k));
  if (msg.t === 'drop') { if ([...c.items.keys()].includes(msg.slot)) c.items[msg.slot] = 0; return; }
  if (msg.t !== 'pos' || !Array.isArray(msg.p) || msg.p.length !== 7 || !msg.p.every(Number.isFinite)) return;
  const [x, z, heading, vx, vz, steer, dist] = msg.p, t = g.race.track, wait = g.race.time - c.heard;
  if (dist - c.sent > TOP * wait + 15 || Math.hypot(vx, vz) > TOP || Math.abs(steer) > 1.5) return;
  const i = ((Math.round(dist / t.step) % t.n) + t.n) % t.n;
  if (Math.hypot(t.x[i] - x, t.z[i] - z) > HALF + 5) return; // masofa bilan joy mos kelmaydi
  Object.assign(c, { x, z, heading, vx, vz, steer, age: 0, heard: g.race.time });
  place(t, c, dist);
  c.sent = c.dist;
}

function use(g, c, slot) {
  const kind = ITEMS[[...c.items.keys()].includes(slot) ? c.items[slot] : 0];
  if (!kind || c.stun > 0) return;
  if (kind === 'nitro') c.boost = NITRO;
  else if (kind === 'shield') c.shield = SHIELD;
  else if (SHOTS[kind]) shoot(g, c, kind);
  else {
    const to = ahead(g, c);
    if (!to) return cry(g, 'none', c); // nishon yo'q, zarba qo'lida qoladi
    cry(g, strike(to, STUN) ? 'shock' : 'block', c, to);
  }
  c.items[slot] = 0;
  if (kind === 'nitro' || kind === 'shield') cry(g, kind, c);
}
/** Zarba yoki o'q tegdi. Qalqon bitta zarbani yutadi, yaqinda karaxt bo'lganga qayta ta'sir qilmaydi */
function strike(to, stun) {
  if (to.shield > 0) { to.shield = 0; return false; }
  if (to.immune > 0) return false;
  to.stun = stun; to.boost = 0; to.immune = IMMUNE;
  return true;
}

function shoot(g, c, kind) {
  const S = SHOTS[kind], own = Math.max(0, Math.hypot(c.vx, c.vz));
  // quvlaydiganlar nishonini otilganda tanlaydi. Nishon bo'lmasa to'g'riga uchadi
  let to = kind === 'rocket' ? ahead(g, c, LOCK) : kind === 'orb' ? standings(g.race).find((o) => o.done == null) : null;
  if (to === c) to = null;
  for (const w of kind === 'triple' ? [-7, 0, 7] : [0])
    g.shots.push({ id: ++shotId, kind, from: c, to, s: c.dist + (kind === 'rear' ? -3 : 3), lat: c.lat, v: kind === 'front' || kind === 'triple' ? own + S.v : S.v, w, left: S.life, gaps: new Map() });
  g.events.push(['fire', g.race.cars.indexOf(c), ITEMS.indexOf(kind)]);
}
/** Orqaga otilgan o'q katta sharga duch kelsa, ikkalasi ham yo'qoladi */
function clash(g) {
  const t = g.race.track, gone = new Set();
  for (const a of g.shots) if (a.kind === 'rear') for (const b of g.shots) {
    if (b.kind !== 'orb' || gone.has(b) || Math.abs(gapOf(t, a.s, b.s)) > 3.5 || Math.abs(a.lat - b.lat) > ORB_WIDE) continue;
    gone.add(a); gone.add(b);
    g.events.push(['pop', g.race.cars.indexOf(a.from), g.race.cars.indexOf(b.from), Math.round(b.s), Math.round(b.lat)]);
    break;
  }
  if (gone.size) g.shots = g.shots.filter((o) => !gone.has(o));
}
function moveShots(g, dt) {
  clash(g);
  const { cars, track: t } = g.race;
  g.shots = g.shots.filter((o) => {
    if ((o.left -= dt) <= 0) return false;
    const S = SHOTS[o.kind];
    if (o.to && (o.to.out || o.to.done != null)) o.to = null;
    let aim = o.to;
    if (o.kind === 'orb') { // birinchiga yetguncha yo'lidagi eng yaqin mashinaga ham burilib uradi
      let near = 70;
      for (const c of cars) { const d = gapOf(t, o.s, c.dist); if (c !== o.from && !c.out && c.done == null && !(c.immune > 0) && d > 0 && d < near) { near = d; aim = c; } }
    }
    if (aim) o.w = Math.max(-14, Math.min(14, (aim.lat - o.lat) * 5)); else if (o.kind === 'rocket' || o.kind === 'orb') o.w = 0;
    moveShot(o, dt);
    for (const c of cars) {
      if (c === o.from || c.out || c.done != null) continue;
      const gap = gapOf(t, o.s, c.dist), was = o.gaps.get(c) ?? gap; // tez o'q bir qadamda mashinadan sakrab o'tib ketmasin
      o.gaps.set(c, gap);
      if (!(Math.abs(gap) < 2.6 || (was * gap < 0 && Math.abs(was - gap) < 20)) || Math.abs(c.lat - o.lat) > S.wide) continue;
      if (o.kind === 'orb' && c !== o.to && c.immune > 0 && !c.shield) continue; // shar uni allaqachon urgan
      cry(g, strike(c, S.stun) ? 'hit' : 'stop', o.from, c);
      if (o.kind === 'orb' && o.to && c !== o.to) { c.immune = Math.max(c.immune, 1); continue; } // yo'lidagini urib, birinchini quvlashda davom etadi
      return false;
    }
    return true;
  });
}
/** Yo'lda oldinda turgan eng yaqin mashina, aylana farqi hisobga olinmaydi */
function ahead(g, c, near = REACH) {
  const { cars, track: { len } } = g.race;
  let best = null;
  for (const o of cars) if (o !== c && !o.out && o.done == null) { const d = (((o.dist - c.dist) % len) + len) % len; if (d > 0 && d < near) { near = d; best = o; } }
  return best;
}

function boxes(g) {
  const { race: r } = g, order = standings(r).filter((c) => c.done == null), lead = order[0];
  for (const c of r.cars) {
    const from = c.was, slot = c.items.indexOf(0); c.was = c.dist;
    if (c.out || slot < 0 || c.done != null || c.dist <= from || c.dist - from > 60) continue;
    for (let i = 0; i < g.spots.length; i++) {
      const b = g.spots[i], near = b.s + Math.round((c.dist - b.s) / r.track.len) * r.track.len;
      if (g.back[i] > r.time || near <= from || near > c.dist || Math.abs(c.lat - b.lat) > 2.3) continue;
      g.back[i] = r.time + RESPAWN;
      const bag = c === lead ? LEAD : order.indexOf(c) >= order.length / 2 ? LAST : PACK;
      c.items[slot] = ITEMS.indexOf(bag[Math.floor(g.rnd() * bag.length)]);
      c.hold = 0.8 + g.rnd() * 3;
      g.events.push(['take', g.race.cars.indexOf(c), c.items[slot]]);
      break;
    }
  }
}
function botPowers(g, c, dt) {
  if (!c.items.some((k) => k) || (c.hold -= dt) > 0) return;
  const slot = c.items.findIndex((k) => k && ready(g, c, ITEMS[k])); // biri hozir kerak bo'lmasa, keyingisini ko'radi
  if (slot < 0) return;
  use(g, c, slot); c.hold = 0.8 + g.rnd() * 3;
}
function ready(g, c, kind) {
  const t = g.race.track;
  if (kind === 'nitro') for (let k = 2; k < 30; k += 4) if (Math.abs(t.bend[(c.at + k) % t.n]) > 0.009) return false; // burilishda yoqmaydi
  if (kind === 'shock' && !ahead(g, c)) return false;
  // o'qni nishon to'g'ri kelganda otadi, uzoq kutib qolsa shunchaki otib yuboradi
  if (kind === 'rocket' && c.hold > -8 && !ahead(g, c, LOCK)) return false;
  const line = (from, to, wide) => g.race.cars.some((o) => { const d = gapOf(t, c.dist, o.dist); return o !== c && !o.out && o.done == null && d > from && d < to && Math.abs(o.lat - c.lat) < wide; });
  if (kind === 'front' && c.hold > -8 && !line(4, 60, 1.6)) return false;
  if (kind === 'triple' && c.hold > -8 && !line(4, 50, 4)) return false;
  const orb = () => g.shots.some((o) => { const d = gapOf(t, o.s, c.dist); return o.kind === 'orb' && o.from !== c && d > 0 && d < 90 && Math.abs(o.lat - c.lat) < ORB_WIDE; });
  if (kind === 'rear' && c.hold > -8 && !orb() && !line(-45, -4, 1.6)) return false;
  return true;
}

/** dt sekund o'tdi. online(id): shu odam hozir ulanganmi. Poyga tugasa true */
export function tick(g, dt, online) {
  if (g.phase !== 'play' || g.paused) return false;
  if (g.startIn > 0) { g.startIn -= dt; if (g.startIn > 0) return false; dt = -g.startIn; g.startIn = 0; }
  const r = g.race;
  for (const c of r.cars) if (!c.bot && c.mode === 'far' && (!online(c.id) || r.time - c.heard > AWAY)) c.mode = 'auto';
  for (const n = Math.max(1, Math.ceil(dt * 60 - 0.01)), h = dt / n; dt > 1e-9; dt -= h) {
    step(r, h);
    for (const c of r.cars) {
      if (c.immune > 0) c.immune -= h;
      if (c.mode === 'auto' && c.done == null && !c.out) botPowers(g, c, h);
    }
    if (g.shots.length) moveShots(g, h);
  }
  if (g.options.powers) boxes(g);
  for (const c of r.cars) if (c.done == null && !c.out && c.dist >= r.laps * r.track.len) {
    const over = c.dist - r.laps * r.track.len;
    c.done = Math.max(0, r.time - over / Math.max(10, Math.hypot(c.vx, c.vz))); c.items.fill(0);
    if (!c.bot) g.first ??= r.time;
    cry(g, 'done', c);
  }
  const live = r.cars.filter((c) => !c.out), men = live.filter((c) => !c.bot), wait = men.length ? men : live;
  if (wait.some((c) => c.done == null) && !(g.first != null && r.time - g.first > LATE)) return false;
  g.phase = 'gameEnd';
  // yo'lda qolgan botlarga taxminiy vaqt, odamga esa «yetib kelmadi»
  const left = (c) => (c.bot ? r.time + (r.laps * r.track.len - c.dist) / 48 : null);
  g.results = standings(r).map((c) => ({ id: c.id, time: c.done ?? left(c) })).sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity));
  return true;
}

export function snapshot(g) {
  const e = g.events, out = { t: 'snap', r: g.round, n: Math.round(g.race.time * 1000), c: pack(g.race), b: [] };
  g.back.forEach((t, i) => { if (t > g.race.time) out.b.push(i); });
  // o'q: raqami, turi, joyi, siljishi, tezliklari va nishoni
  if (g.shots.length) out.s = g.shots.map((o) => [o.id, ITEMS.indexOf(o.kind), Math.round(((o.s % g.race.track.len) + g.race.track.len) * 10), Math.round(o.lat * 100), Math.round(o.v), Math.round(o.w * 10), o.to ? g.race.cars.indexOf(o.to) : -1]);
  if (e.length) { out.e = e; g.events = []; }
  return out;
}
export function setPaused(g, on) { g.paused = on; if (!on) for (const c of g.race.cars) c.heard = g.race.time; }

export function view(g) {
  return {
    phase: g.phase, round: g.round, track: g.options.track, laps: g.options.laps, powers: g.options.powers, startIn: g.startIn, paused: g.paused, results: g.results,
    players: g.race.cars.map((c) => ({ id: c.id, name: c.name, car: c.spec.id, color: c.color, bot: c.bot, out: c.out })),
  };
}
