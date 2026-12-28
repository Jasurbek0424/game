import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../server/games/durak.js';
import * as G108 from '../server/games/108.js';
import * as UNO from '../server/games/uno.js';
import { Room } from '../server/room.js';

const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const ids = (n) => Array.from({ length: n }, (_, i) => 'p' + i);
/** Qo'lda yig'ilgan holat: a yuradi, kozir ♥, koloda bo'sh */
function setup(hands, options = {}) {
  const g = D.createGame(ids(hands.length), options, rng(1));
  D.startRound(g);
  g.players.forEach((p, i) => (p.hand = hands[i]));
  Object.assign(g, { deck: [], trump: 'H', lead: 'p0', attacker: 'p0', defender: 'p1', turn: 'p0', limit: Math.min(6, hands[1].length) });
  return g;
}
const ok = (g, id, a) => { const r = D.act(g, id, a); assert.ok(!r.error, r.error); return r.events; };

test('durak: yopish, qo‘shish, bito', () => {
  const g = setup([['S6', 'D9', 'CK'], ['S9', 'H6', 'CA'], ['C9', 'DK', 'D7']]);
  assert.ok(D.act(g, 'p2', { t: 'play', card: 'C9' }).error); // birinchi bo'lib faqat hujumchi yuradi
  ok(g, 'p0', { t: 'play', card: 'S6' });
  assert.ok(D.act(g, 'p1', { t: 'play', card: 'CA' }).error);
  ok(g, 'p1', { t: 'play', card: 'S9' });
  assert.equal(g.turn, 'p0'); // D9 qo'shishi mumkin
  ok(g, 'p2', { t: 'play', card: 'C9' }); // navbatsiz qo'shdi
  assert.equal(g.turn, 'p1');
  ok(g, 'p1', { t: 'play', card: 'CA' });
  ok(g, 'p0', { t: 'play', card: 'D9' });
  assert.deepEqual(D.view(g, 'p1').targets, { H6: ['D9'] });
  const ev = ok(g, 'p1', { t: 'play', card: 'H6' });
  assert.deepEqual(ev.find((e) => e.t === 'bout').taken, false);
  assert.deepEqual(g.finished, ['p1']);
  assert.equal(g.turn, 'p2'); // himoyachi chiqib ketdi, keyingi odam yuradi
});

test('durak: olgan odam navbatini yo‘qotadi, olayotganga ham qo‘shiladi', () => {
  const g = setup([['S6', 'D6', 'CK'], ['D7', 'D8', 'D10'], ['C9', 'DK', 'D9']]);
  ok(g, 'p0', { t: 'play', card: 'S6' });
  ok(g, 'p1', { t: 'draw' });
  assert.equal(g.turn, 'p0');
  ok(g, 'p0', { t: 'play', card: 'D6' });
  assert.equal(g.players[1].hand.length, 5);
  assert.equal(g.turn, 'p2');
  assert.equal(g.defender, 'p0');
});

test('durak: o‘tkazish faqat yoqilganda', () => {
  const hands = () => [['S6', 'CK'], ['D6', 'DA'], ['C9', 'DK']];
  let g = setup(hands());
  ok(g, 'p0', { t: 'play', card: 'S6' });
  assert.ok(D.act(g, 'p1', { t: 'play', card: 'D6' }).error);
  g = setup(hands(), { transfer: true });
  ok(g, 'p0', { t: 'play', card: 'S6' });
  ok(g, 'p1', { t: 'play', card: 'D6' });
  assert.deepEqual([g.attacker, g.defender, g.turn, g.limit], ['p1', 'p2', 'p2', 2]);
});

test('durak: oxirgi kartalar birga tugasa durang', () => {
  const g = setup([['S6'], ['S7']]);
  ok(g, 'p0', { t: 'play', card: 'S6' });
  ok(g, 'p1', { t: 'play', card: 'S7' });
  assert.equal(g.phase, 'roundEnd');
  assert.ok(g.results.every((r) => !r.add));
});

const allCards = (g) => [...g.players.flatMap((p) => p.hand), ...g.deck, ...(g.table ?? []).flatMap((x) => [x.a, x.d]), ...(g.discard ?? [])].filter(Boolean);

test('botlar: hamma o‘yin, hamma odam soni, o‘yinchi chiqarish bilan ham oxirigacha boradi', () => {
  for (const [G, sizes] of [[D, [2, 3, 6]], [G108, [2, 6, 7, 10]], [UNO, [2, 6, 10]]]) for (const n of sizes) for (let seed = 1; seed <= 24; seed++) {
    const rnd = rng(seed * 97 + n);
    const g = G.createGame(ids(n), { transfer: seed % 2 === 0, handSize: [4, 5, 6, 10][seed % 4], target: 200 }, rnd);
    G.startRound(g);
    let i = 0;
    for (; i < 40000 && g.phase !== 'gameEnd'; i++) {
      if (seed % 3 === 0 && g.players.length > 1 && rnd() < 0.01) G.removePlayer(g, g.players[Math.floor(rnd() * g.players.length)].id);
      else if (g.phase === 'roundEnd') G.startRound(g);
      else {
        const cur = G.current(g);
        assert.ok(cur, 'navbat hech kimda emas');
        const r = G.act(g, cur.id, G.autoMove(g, cur.id));
        assert.ok(!r.error, `${G.meta.id}: ${r.error}`);
      }
      const cards = allCards(g);
      assert.equal(new Set(cards).size, cards.length);
      if (G === D && g.phase === 'play') assert.equal(cards.length + g.discarded, 36);
    }
    assert.equal(g.phase, 'gameEnd', `${G.meta.id} ${n} kishi, seed ${seed}`);
  }
});

const room = (game, n) => {
  const r = new Room('TEST', () => {}, game);
  const enter = (name) => { const ws = { readyState: 1, bufferedAmount: 0, sent: [], send(m) { this.sent.push(JSON.parse(m)); }, close(c) { this.code = c; r.disconnect(ws); } }; return r.join(ws, { name }).member; };
  return [r, ...ids(n).map(enter)];
};

test('xona egasi o‘yin paytida odam va botni chiqaradi', () => {
  for (const game of ['108', 'uno', 'durak']) {
    const [r, a, b, c] = room(game, 3);
    try {
      r.handle(a, { t: 'bot' });
      r.handle(a, { t: 'start' });
      r.handle(b, { t: 'kick', id: c.id }); // egasi emas
      assert.equal(r.members.length, 4);
      const ws = b.ws;
      r.handle(a, { t: 'kick', id: b.id });
      assert.equal(ws.code, 4002);
      r.handle(c, { t: 'leave' }); // o'rniga bot o'ynaydi
      r.handle(a, { t: 'kick', id: c.id });
      assert.equal(r.game.players.length, 2);
      assert.equal(r.game.phase, 'play');
      r.handle(a, { t: 'kick', id: r.members.find((m) => m.bot).id });
      assert.equal(r.game.phase, 'gameEnd');
      assert.ok(a.ws.sent.at(-1).game.results.length);
      r.handle(a, { t: 'lobby' });
      assert.equal(r.game, null);
    } finally { r.dispose(); }
  }
});

test('vaqt tugasa onlayn odam uchun mast yoki rang tanlanmaydi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  for (const [game, hand, top, suit, deck] of [['108', ['SQ', 'HQ'], 'S6', 'S', ['D9', 'H9', 'C9']], ['uno', ['WW1', 'WW2'], 'R51', 'R', ['B71', 'B81', 'G91']]]) {
    const [r, a, b] = room(game, 2);
    r.handle(a, { t: 'start' });
    const g = r.game, p = g.players[g.turn], m = p.id === a.id ? a : b;
    p.hand = [...hand]; g.discard = [top]; g.suit = suit; g.deck = deck; // olingan karta mos kelmaydi, navbat cho'zilmaydi
    t.mock.timers.tick(48_000);
    assert.ok(hand.every((c) => p.hand.includes(c)));
    // bajarilayotgan navbat uchun klientga ham haqiqiy qolgan vaqt boradi
    const st = m.ws.sent.filter((x) => x.t === 'state' && x.events.some((e) => e.t === 'draw')).at(-1);
    if (st.game.turn === m.id) assert.ok(st.left <= 1400);
    t.mock.timers.tick(2_000);
    assert.ok(hand.every((c) => p.hand.includes(c)));
    assert.notEqual(g.players[g.turn], p);
    r.dispose();
  }
});

test('odam soni: 108 va UNO 10 kishi, Durak 6 kishi', () => {
  const [r, a] = room('108', 1);
  for (let i = 0; i < 12; i++) r.handle(a, { t: 'bot' });
  assert.equal(r.members.length, 10);
  assert.equal(new Set(r.members.map((m) => m.name)).size, 10);
  r.handle(a, { t: 'game', id: 'durak' });
  assert.equal(r.G.meta.id, '108');
  r.handle(a, { t: 'game', id: 'uno' });
  assert.equal(r.G.meta.id, 'uno');
  while (r.members.length > 6) r.handle(a, { t: 'kick', id: r.members.at(-1).id });
  r.handle(a, { t: 'game', id: 'durak' });
  assert.equal(r.G.meta.id, 'durak');
  r.dispose();
});
