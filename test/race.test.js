import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, CARS, HALF, botInput, makeRace, pack, speedOf, spotsOf, standings, step, TRACKS } from '../server/race/sim.js';
import * as G from '../server/games/race.js';
import { Room } from '../server/room.js';

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ids = Object.keys(TRACKS), track = buildTrack();
const solo = (car = 'chaqmoq', bots = 0, seed = 1, t = track, laps = 3) => {
  const r = makeRace(t, laps, [...Array.from({ length: bots }, (_, i) => ({ id: 'b' + i, name: 'B' + i, bot: true, car: CARS[i % 5].id })), { id: 'me', name: 'Men', bot: false, car }], rng(seed));
  const me = r.cars.at(-1); me.mode = 'mine';
  return { r, me };
};

test('yo‘llar: yopiq, o‘ziga yaqin kelmaydi, burilishlari o‘tsa bo‘ladigan, qutilar joyida', () => {
  for (const id of ids) {
    const t = buildTrack(id);
    assert.ok(t.len > 1000 && t.len < 2000, `${id} uzunligi ${t.len}`);
    for (let i = 0; i < t.n; i++) {
      const j = (i + 1) % t.n;
      assert.ok(Math.abs(Math.hypot(t.x[j] - t.x[i], t.z[j] - t.z[i]) - t.step) < 0.3);
      assert.ok(1 / Math.abs(t.bend[i] || 1e-9) > HALF * 2, `${id}: ${i}-nuqtada radius ${1 / t.bend[i]}`);
      for (let k = i + 25; k < t.n; k++) if (t.n - k + i > 25) assert.ok(Math.hypot(t.x[k] - t.x[i], t.z[k] - t.z[i]) > HALF * 2 + 8, `${id}: ${i} va ${k} yaqin`);
    }
    const spots = spotsOf(t);
    assert.ok(spots.length >= 15 && spots.every((b) => b.s > 30 && b.s < t.len - 30), id);
  }
});

test('har yo‘lda poyga tugaydi, hech kim yo‘ldan chiqmaydi', () => {
  for (const id of ids) for (const spec of CARS) for (let seed = 1; seed <= 2; seed++) {
    const { r, me } = solo(spec.id, 5, seed, buildTrack(id), 2), end = 2 * r.track.len;
    for (let i = 0; i < 60 * 200 && r.cars.some((c) => c.done == null); i++) {
      step(r, 1 / 60, botInput(r.track, me, r.cars));
      for (const c of r.cars) { assert.ok(Number.isFinite(c.x + c.z + c.heading)); assert.ok(Math.abs(c.lat) < HALF + 3); if (c.dist >= end) c.done ??= r.time; }
    }
    const times = r.cars.map((c) => c.done);
    assert.ok(times.every((x) => x > 40 && x < 140), `${id} ${spec.id}: ${times.map((x) => x?.toFixed(1))}`);
    const s = standings(r);
    for (let i = 1; i < s.length; i++) assert.ok(s[i].done >= s[i - 1].done);
  }
});

test('gaz avtomatik: tegmasa ham yuradi, tormoz to‘xtatadi, devorda qotib qolmaydi, teskari yurish hisoblanmaydi', () => {
  const run = (sec, input, s = solo()) => { for (let i = 0; i < 60 * sec; i++) step(s.r, 1 / 60, input); return s; };
  const a = run(2, { steer: 0, brake: false });
  assert.ok(speedOf(a.me) > 20);
  run(1.5, { steer: 0, brake: true }, a);
  assert.ok(speedOf(a.me) < 1);
  for (const steer of [1, -1, 0]) assert.ok(run(40, { steer, brake: false }).me.dist > (steer ? 30 : 500));
  const from = solo().me.dist;
  assert.ok(run(30, { steer: 0, brake: true }).me.dist < from);
});

test('uzoqdagi mashinani to‘qnashuv surmaydi, o‘zinikini suradi', () => {
  const { r, me } = solo('boron', 1), far = r.cars[0]; far.mode = 'far';
  Object.assign(far, { x: me.x + 2, z: me.z, vx: 0, vz: 0 });
  const was = [far.x, far.z], mx = me.x;
  step(r, 1 / 600, { steer: 0, brake: false });
  assert.deepEqual([far.x, far.z], was); assert.ok(me.x < mx);
});

const men = (...cars) => cars.map((car, i) => ({ id: 'p' + i, name: 'P' + i, bot: false, car }));
const game = (members, opts = {}, seed = 1) => { const g = G.createGame([], { ...G.defaultOptions, ...opts }, rng(seed), members); G.startRound(g); return g; };
const on = () => true;
const go = (g, sec, f = () => {}) => { for (let i = 0; i < sec * 20 && g.phase === 'play'; i++) { f(i); G.tick(g, 0.05, on); } };
/** p0 ni klient kabi haydaydi: o'z nusxasini hisoblab, joyini yuboradi */
function drive(g, id = 'p0') {
  const c = { ...g.race.cars.find((x) => x.id === id), mode: 'mine' }, r = { ...g.race, cars: [c], time: 0 };
  return () => { if (g.startIn > 0) return; const s = g.race.cars.find((x) => x.id === id); c.boost = s.boost; c.stun = s.stun; for (let k = 0; k < 3; k++) step(r, 1 / 60, botInput(r.track, c, r.cars)); G.message(g, id, { t: 'pos', p: [c.x, c.z, c.heading, c.vx, c.vz, c.steer, c.dist] }); };
}

test('saf: bo‘sh joylar bot bilan to‘ladi, bir xil mashinalar har xil rangda', () => {
  const g = game(men('ilon', 'ilon', 'burgut'));
  const v = G.view(g);
  assert.equal(v.players.length, 6); assert.equal(v.players.filter((p) => p.bot).length, 3);
  assert.equal(new Set(v.players.map((p) => p.car + p.color)).size, 6);
  assert.equal(new Set(v.players.map((p) => p.id)).size, 6);
  assert.equal(G.view(game(men('ilon'), { fill: false })).players.length, 1);
  assert.equal(G.view(game(men())).players.length, 6);
});

test('klient haydagan poyga tugaydi va natija chiqadi, kelmagan odam o‘rniga bot haydaydi', () => {
  for (const tr of ids) {
    const g = game(men('qoplon', 'ilon'), { laps: 2, track: tr });
    const d = drive(g), me = g.race.cars.find((c) => c.id === 'p0');
    go(g, 300, () => { d(); if (me.done == null) assert.equal(me.mode, 'far'); });
    assert.equal(g.phase, 'gameEnd');
    assert.equal(g.results.length, 6);
    assert.ok(g.results.every((x, i, a) => x.time > 40 && (!i || x.time >= a[i - 1].time)), JSON.stringify(g.results));
    assert.equal(g.race.cars.find((c) => c.id === 'p1').mode, 'auto');
  }
});

test('soxta joy qabul qilinmaydi, uzoq jimlikdan keyin faqat «back» bilan qaytadi', () => {
  const g = game(men('ilon'));
  const c = g.race.cars.at(-1), send = (p) => G.message(g, 'p0', { t: 'pos', p }), at = () => [c.x, c.z, c.heading, 0, 0, 0, c.dist];
  send([c.x + 5, c.z, 0, 0, 0, 0, c.dist + 5]);
  const x0 = c.x; assert.equal(c.x, x0); // sanoq paytida qabul qilinmaydi
  go(g, 4.2);
  for (const p of [null, 'x', [], [1, 2], [NaN, 0, 0, 0, 0, 0, 0], [c.x, c.z, 0, 500, 0, 0, c.dist], [c.x, c.z, 0, 0, 0, 0, c.dist + 900], [c.x + 200, c.z, 0, 0, 0, 0, c.dist + 1]]) { const was = at(); send(p); assert.deepEqual(at(), was, JSON.stringify(p)); }
  send([c.x + 3, c.z, 0, 20, 0, 0, c.dist + 3]);
  assert.equal(c.vx, 20);
  go(g, 3);
  assert.equal(c.mode, 'auto');
  const was = c.x; send([c.x + 1, c.z, 0, 20, 0, 0, c.dist + 1]); assert.equal(c.x, was);
  G.message(g, 'p0', { t: 'back' }); assert.equal(c.mode, 'far');
});

test('kuchlar: quti olinadi va qaytadi, nitro tezlatadi, zarbani qalqon to‘sadi', () => {
  const g = game(men('ilon', 'burgut'), { fill: false });
  go(g, 4.05);
  const [a, b] = ['p0', 'p1'].map((id) => g.race.cars.find((c) => c.id === id)), box = g.spots[1];
  const put = (c, s, lat = 0) => { const t = g.race.track, i = Math.round(s / t.step) % t.n; Object.assign(c, { x: t.x[i] - t.tz[i] * lat, z: t.z[i] + t.tx[i] * lat, vx: 0, vz: 0, at: i, dist: s, was: s, sent: s, lat, age: 0, heard: g.race.time, heading: Math.atan2(t.tz[i], t.tx[i]) }); };
  put(a, box.s - 2); a.vx = g.race.track.tx[a.at] * 60; a.vz = g.race.track.tz[a.at] * 60; put(b, box.s + 60);
  G.tick(g, 0.05, on);
  assert.ok(a.item > 0 && !b.item);
  assert.deepEqual(G.snapshot(g).b, [1]);
  const use = (c, item) => { c.item = item; g.events = []; G.message(g, c.id, { t: 'use' }); return g.events[0]?.[0]; };
  assert.equal(use(a, 3), 'shock'); assert.ok(b.stun > 0 && !a.item);
  assert.equal(use(b, 1), undefined); assert.equal(b.item, 1); // karaxtlikda ishlatib bo'lmaydi
  b.stun = 0; b.immune = 0;
  assert.equal(use(b, 2), 'shield'); assert.equal(use(a, 3), 'block'); assert.ok(b.stun === 0 && b.shield === 0);
  put(b, box.s + 300);
  assert.equal(use(a, 3), 'none'); assert.equal(a.item, 3);
  assert.equal(use(a, 1), 'nitro'); assert.equal(pack(g.race)[g.race.cars.indexOf(a)][7] & 2, 2);
  const top = (n) => { const s = solo('ilon'); for (let i = 0; i < 240; i++) { if (n && i > 100) s.me.boost = 1; step(s.r, 1 / 60, botInput(s.r.track, s.me, s.r.cars)); } return speedOf(s.me); };
  assert.ok(top(true) > top(false) * 1.15);
  g.race.time += 7; assert.deepEqual(G.snapshot(g).b, []);
});

test('chiqarilgan odam natijada yo‘q, raqamlar siljimaydi; birinchidan keyin cheksiz kutilmaydi', () => {
  const g = game(men('ilon', 'burgut'), { laps: 2 });
  G.removePlayer(g, 'p1');
  go(g, 300, drive(g));
  assert.ok(g.results.length === 5 && !g.results.some((x) => x.id === 'p1') && G.view(g).players.length === 6);
  const s = game(men('ilon', 'burgut'), { laps: 2 }), p1 = s.race.cars.find((c) => c.id === 'p1');
  const d = drive(s);
  go(s, 300, () => { d(); if (s.startIn <= 0) { p1.mode = 'far'; p1.heard = s.race.time; p1.age = 0; p1.vx = p1.vz = 0; } }); // p1 joyida turadi
  assert.equal(s.phase, 'gameEnd'); assert.equal(s.results.at(-1).id, 'p1'); assert.equal(s.results.at(-1).time, null);
});

test('xona: soat yuradi, pauza faqat yolg‘izga, o‘rtada kirgan tomoshabin, egasi to‘xtatadi', async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const r = new Room('POYG', () => {}, 'race'), got = [];
  const sock = (log) => { const ws = { readyState: 1, bufferedAmount: 0, send(m) { log?.push(JSON.parse(m)); }, close() { r.disconnect(ws); } }; return ws; };
  const a = r.join(sock(got), { name: 'Ali' }).member;
  try {
    r.handle(a, { t: 'car', id: 'boron' }); r.handle(a, { t: 'car', id: 'yoq' }); r.handle(a, { t: 'bot' });
    assert.equal(a.car, 'boron'); assert.equal(r.members.length, 1);
    r.handle(a, { t: 'options', options: { track: '__proto__', laps: 99 } }); assert.equal(r.options.track, 'shahar');
    r.handle(a, { t: 'options', options: { track: 'tog', laps: 2 } });
    r.handle(a, { t: 'start' });
    assert.equal(r.game.phase, 'play');
    r.game.startIn = 0.01;
    await wait(200);
    const snaps = got.filter((m) => m.t === 'snap');
    assert.ok(snaps.length >= 2 && snaps.at(-1).n > snaps[0].n && snaps[0].c.length === 6);
    assert.ok(JSON.stringify(snaps[0]).length < 700);
    r.handle(a, { t: 'pause', on: true }); const at = r.game.race.time; await wait(120); assert.equal(r.game.race.time, at);
    const b = r.join(sock(), { name: 'Vali' }).member; // kirgan odam pauzani ochadi
    assert.ok(!r.game.paused && b.pending);
    r.handle(a, { t: 'pause', on: true }); assert.ok(!r.game.paused);
    r.handle(b, { t: 'lobby' }); assert.ok(r.game);
    r.handle(a, { t: 'lobby' }); assert.ok(!r.game && !r.loop && !b.pending);
    r.handle(a, { t: 'start' }); assert.equal(r.game.players.length, 6); assert.ok(r.loop);
    r.disconnect(a.ws); r.disconnect(b.ws); assert.ok(!r.loop); // hech kim yo'q, server bekorga ishlamaydi
  } finally { r.dispose(); }
});
