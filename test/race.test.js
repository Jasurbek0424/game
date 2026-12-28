// client/src/race/sim.ts ni to'g'ridan-to'g'ri o'qiydi: Node 22.18 yoki yangiroq kerak
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, CARS, HALF, LAPS, botInput, makeRace, speedOf, standings, step } from '../client/src/race/sim.ts';

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const t = buildTrack();
const BOTS = ['A', 'B', 'C', 'D', 'E'];

test('yo‘l: yopiq, o‘ziga yaqin kelmaydi, burilishlari o‘tsa bo‘ladigan', () => {
  assert.ok(t.len > 1000 && t.len < 1800, `uzunligi ${t.len}`);
  for (let i = 0; i < t.n; i++) {
    const j = (i + 1) % t.n;
    assert.ok(Math.abs(Math.hypot(t.x[j] - t.x[i], t.z[j] - t.z[i]) - t.step) < 0.3);
    assert.ok(1 / Math.abs(t.bend[i] || 1e-9) > HALF * 2, `${i}-nuqtada radius ${1 / t.bend[i]}`);
    for (let k = i + 25; k < t.n; k++) if (t.n - k + i > 25) assert.ok(Math.hypot(t.x[k] - t.x[i], t.z[k] - t.z[i]) > HALF * 2 + 8, `${i} va ${k} yaqin`);
  }
});

test('har mashina bilan poyga tugaydi, hech kim yo‘ldan chiqmaydi', () => {
  for (const spec of CARS) for (let seed = 1; seed <= 3; seed++) {
    const r = makeRace(t, spec, 'Men', BOTS, rng(seed));
    for (let i = 0; i < 60 * 300 && r.cars.some((c) => c.done == null); i++) {
      step(r, botInput(t, r.me, r.cars), 1 / 60);
      for (const c of r.cars) { assert.ok(Number.isFinite(c.x + c.z + c.heading)); assert.ok(Math.abs(c.lat) < HALF + 3); }
    }
    const times = r.cars.map((c) => c.done);
    assert.ok(times.every((x) => x > 60 && x < 200), `${spec.id}: ${times.map((x) => x?.toFixed(1))}`);
    const place = standings(r);
    for (let i = 1; i < place.length; i++) assert.ok(place[i].done >= place[i - 1].done);
  }
});

test('gaz avtomatik: tegmasa ham yuradi, tormoz to‘xtatadi, devorda qotib qolmaydi', () => {
  const r = makeRace(t, CARS[0], 'Men', [], rng(1));
  for (let i = 0; i < 120; i++) step(r, { steer: 0, brake: false }, 1 / 60);
  assert.ok(speedOf(r.me) > 20);
  for (let i = 0; i < 90; i++) step(r, { steer: 0, brake: true }, 1 / 60);
  assert.ok(speedOf(r.me) < 1);
  for (const steer of [1, -1, 0]) {
    const x = makeRace(t, CARS[0], 'Men', [], rng(1));
    for (let i = 0; i < 60 * 40; i++) step(x, { steer, brake: false }, 1 / 60);
    if (!steer) assert.ok(x.me.dist > 500, `rulsiz ${x.me.dist}`);
    assert.ok(x.me.dist > 30, `rul ${steer}: ${x.me.dist}`);
  }
});

test('teskari yurib aylana hisoblanmaydi', () => {
  const r = makeRace(t, CARS[0], 'Men', [], rng(1));
  const from = r.me.dist;
  for (let i = 0; i < 60 * 30; i++) step(r, { steer: 0, brake: true }, 1 / 60);
  assert.ok(r.me.dist < from && r.me.done == null && LAPS === 3);
});
