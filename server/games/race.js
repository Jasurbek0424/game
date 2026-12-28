// Neon poyga: real vaqtli o'yin. Har kim o'z mashinasini o'z telefonida hisoblaydi va joyini yuboradi,
// server esa botlar, kuch qutilari, zarbalar va natijani boshqaradi hamda holatni hammaga tarqatadi.
import { buildTrack, CARS, HALF, ITEMS, makeRace, pack, place, spotsOf, standings, step, TRACKS } from '../race/sim.js';

export const meta = { id: 'race', minPlayers: 1, maxPlayers: 6, realtime: true };
export const defaultOptions = { track: 'shahar', laps: 3, powers: true, fill: true };
export function cleanOptions(o, cur) {
  o = o ?? {};
  return {
    track: typeof o.track === 'string' && Object.hasOwn(TRACKS, o.track) ? o.track : cur.track,
    laps: [2, 3, 5].includes(o.laps) ? o.laps : cur.laps,
    powers: typeof o.powers === 'boolean' ? o.powers : cur.powers,
    fill: typeof o.fill === 'boolean' ? o.fill : cur.fill,
  };
}
export const validCar = (id) => CARS.some((c) => c.id === id);

const COUNT = 4; // start oldidan sanoq, s
const AWAY = 2.5; // shuncha vaqt joyi kelmasa, mashinani bot haydaydi
const LATE = 40; // birinchi odam marraga kelgach qolganlarni shuncha kutamiz
const RESPAWN = 1.5, NITRO = 2.2, SHIELD = 5, STUN = 1.2, IMMUNE = 3, REACH = 90;
const TOP = 95; // hech bir mashina bundan tez yurolmaydi, m/s
const BOTS = ['Botir', 'Gulnora', 'Sardor', 'Malika', 'Jahongir', 'Nodira'];
const SPARE = [0xf2f4ff, 0xff7a1a, 0x18c9c0, 0xff62b8, 0x9aa4b5]; // bir xil mashina ikkinchi marta tanlansa
const tracks = new Map(), trackOf = (id) => tracks.get(id) ?? tracks.set(id, buildTrack(id)).get(id);
let races = 0;

export function createGame(ids, options, rnd, members) {
  const men = members.filter((m) => !m.bot), bots = members.filter((m) => m.bot).map((m) => ({ id: m.id, name: m.name, bot: true }));
  if (options.fill) for (const name of BOTS) if (men.length + bots.length < meta.maxPlayers && !bots.some((b) => b.name === name)) bots.push({ id: 'b' + bots.length, name, bot: true });
  // odamlar tanlaganini oladi, botlarga qolgan mashinalar tegadi
  const used = new Set(men.map((m) => m.car)), rest = CARS.filter((c) => !used.has(c.id));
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
    phase: 'play', round: ++races, options, race, rnd, startIn: COUNT, paused: false, first: null, results: null, events: [],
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
  if (msg.t === 'use') return void use(g, c);
  if (msg.t !== 'pos' || !Array.isArray(msg.p) || msg.p.length !== 7 || !msg.p.every(Number.isFinite)) return;
  const [x, z, heading, vx, vz, steer, dist] = msg.p, t = g.race.track, wait = g.race.time - c.heard;
  if (dist - c.sent > TOP * wait + 15 || Math.hypot(vx, vz) > TOP || Math.abs(steer) > 1.5) return;
  const i = ((Math.round(dist / t.step) % t.n) + t.n) % t.n;
  if (Math.hypot(t.x[i] - x, t.z[i] - z) > HALF + 5) return; // masofa bilan joy mos kelmaydi
  Object.assign(c, { x, z, heading, vx, vz, steer, age: 0, heard: g.race.time });
  place(t, c, dist);
  c.sent = c.dist;
}

function use(g, c) {
  const kind = ITEMS[c.item];
  if (!kind || c.stun > 0) return;
  if (kind === 'nitro') c.boost = NITRO;
  else if (kind === 'shield') c.shield = SHIELD;
  else {
    const to = ahead(g, c);
    if (!to) return cry(g, 'none', c); // nishon yo'q, zarba qo'lida qoladi
    if (to.shield > 0) { to.shield = 0; cry(g, 'block', c, to); } else if (to.immune > 0) cry(g, 'block', c, to);
    else { to.stun = STUN; to.boost = 0; to.immune = IMMUNE; cry(g, 'shock', c, to); }
  }
  c.item = 0;
  if (kind !== 'shock') cry(g, kind, c);
}
/** Yo'lda oldinda turgan eng yaqin mashina, aylana farqi hisobga olinmaydi */
function ahead(g, c) {
  const { cars, track: { len } } = g.race;
  let best = null, near = REACH;
  for (const o of cars) if (o !== c && !o.out && o.done == null) { const d = (((o.dist - c.dist) % len) + len) % len; if (d > 0 && d < near) { near = d; best = o; } }
  return best;
}

function boxes(g) {
  const { race: r } = g, lead = standings(r)[0];
  for (const c of r.cars) {
    const from = c.was; c.was = c.dist;
    if (c.out || c.item || c.done != null || c.dist <= from || c.dist - from > 60) continue;
    for (let i = 0; i < g.spots.length; i++) {
      const b = g.spots[i], near = b.s + Math.round((c.dist - b.s) / r.track.len) * r.track.len;
      if (g.back[i] > r.time || near <= from || near > c.dist || Math.abs(c.lat - b.lat) > 2.3) continue;
      g.back[i] = r.time + RESPAWN;
      c.item = c === lead ? 1 + Math.floor(g.rnd() * 2) : 1 + Math.floor(g.rnd() * 3); // birinchiga zarba kerak emas
      c.hold = 0.8 + g.rnd() * 3;
      cry(g, 'take', c);
      break;
    }
  }
}
function botPowers(g, c, dt) {
  if (!c.item || (c.hold -= dt) > 0) return;
  const t = g.race.track, kind = ITEMS[c.item];
  if (kind === 'nitro') for (let k = 2; k < 30; k += 4) if (Math.abs(t.bend[(c.at + k) % t.n]) > 0.009) return; // burilishda yoqmaydi
  if (kind === 'shock' && !ahead(g, c)) return;
  use(g, c);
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
  }
  if (g.options.powers) boxes(g);
  for (const c of r.cars) if (c.done == null && !c.out && c.dist >= r.laps * r.track.len) {
    const over = c.dist - r.laps * r.track.len;
    c.done = Math.max(0, r.time - over / Math.max(10, Math.hypot(c.vx, c.vz))); c.item = 0;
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
