import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../server/games/108.js';

function setup(hands, top, opt = {}) {
  const g = G.createGame(hands.map((_, i) => 'p' + i), opt);
  G.startRound(g);
  g.players.forEach((p, i) => (p.hand = [...hands[i]]));
  g.discard = [top]; g.suit = top[0];
  const used = new Set([...hands.flat(), top]);
  g.deck = G.SUITS.flatMap((s) => G.RANKS.map((r) => s + r)).filter((c) => !used.has(c));
  g.turn = 0;
  return g;
}
const turn = (g) => G.current(g)?.id;
const play = (g, id, card, suit) => { const r = G.act(g, id, { t: 'play', card, suit }); assert.ok(!r.error, r.error); return r; };

test('6: keyingi odam 1 ta oladi va navbati o‘tadi', () => {
  const g = setup([['S6', 'H9'], ['H10'], ['D10']], 'S9');
  play(g, 'p0', 'S6');
  assert.equal(g.players[1].hand.length, 2);
  assert.equal(turn(g), 'p2');
});
test('6: sozlama o‘chiq bo‘lsa olgan odam o‘zi yuradi', () => {
  const g = setup([['S6', 'H9'], ['H10'], ['D10']], 'S9', { penaltySkips: false });
  play(g, 'p0', 'S6');
  assert.equal(turn(g), 'p1');
});
test('7: 2 ta oladi', () => {
  const g = setup([['S7', 'H9'], ['H10'], ['D10']], 'S9');
  play(g, 'p0', 'S7');
  assert.equal(g.players[1].hand.length, 3);
});
test('8: ustini yopish kerak, istamasa 1 ta olib o‘tkazadi', () => {
  const g = setup([['S8', 'S9'], ['H10'], ['D10']], 'S10');
  play(g, 'p0', 'S8');
  assert.equal(turn(g), 'p0');
  assert.equal(g.cover, '8');
  assert.ok(G.act(g, 'p0', { t: 'pass' }).error);
  G.act(g, 'p0', { t: 'draw' });
  assert.equal(g.players[0].hand.length, 2);
  assert.ok(!G.act(g, 'p0', { t: 'pass' }).error);
  assert.equal(turn(g), 'p1');
});
test('8 oxirgi karta bo‘lsa raund tugamaydi', () => {
  const g = setup([['S8'], ['H10'], ['D10']], 'S10');
  play(g, 'p0', 'S8');
  assert.equal(g.phase, 'play');
  assert.equal(turn(g), 'p0');
});
test('tuz: 3+ kishida keyingi odam o‘tkaziladi', () => {
  const g = setup([['SA', 'H9'], ['H10'], ['D10'], ['C10']], 'S9');
  play(g, 'p0', 'SA');
  assert.equal(turn(g), 'p2');
});
test('tuz: 2 kishida yopiladi, chiqib ketganlar hisobga olinmaydi', () => {
  const g = setup([['SA', 'H9'], [], ['D10']], 'S9');
  g.players[1].out = true;
  play(g, 'p0', 'SA');
  assert.equal(g.cover, 'A');
  assert.equal(turn(g), 'p0');
});
test('dama istalganining ustiga tushadi va mast buyuradi', () => {
  const g = setup([['HQ', 'H9'], ['D10', 'C10'], ['D9']], 'S10');
  assert.ok(G.act(g, 'p0', { t: 'play', card: 'HQ' }).error);
  play(g, 'p0', 'HQ', 'C');
  assert.ok(G.act(g, 'p1', { t: 'play', card: 'D10' }).error);
  play(g, 'p1', 'C10');
});
test('koloda tugasa oxirgi kartadan boshqasi aralashtiriladi', () => {
  const g = setup([['H9'], ['D10'], ['D9']], 'S10');
  g.discard = ['C6', 'C7', 'S10']; g.deck = [];
  const r = G.act(g, 'p0', { t: 'draw' });
  assert.ok(r.events.some((e) => e.t === 'reshuffle'));
  assert.deepEqual(g.discard, ['S10']);
  assert.equal(g.deck.length, 1);
});
test('ochko: 9 sanalmaydi, 108 bo‘lsa 0, oshsa chiqadi', () => {
  assert.equal(G.pointsOf(['S9', 'SA', 'SK', 'SQ', 'SJ', 'S10', 'S6', 'S7', 'S8']), 11 + 4 + 3 + 2 + 10 + 6 + 7 + 8);
  const g = setup([['S9'], ['HA'], ['H10']], 'S10');
  g.players[1].score = 97; g.players[2].score = 99;
  play(g, 'p0', 'S9');
  assert.equal(g.players[1].score, 0);
  assert.equal(g.players[2].out, true);
  assert.equal(g.phase, 'roundEnd');
});
test('2000 ta to‘liq o‘yin: karta yo‘qolmaydi, o‘yin tugaydi', () => {
  for (let k = 0; k < 2000; k++) {
    const g = G.createGame(Array.from({ length: 2 + (k % 5) }, (_, i) => 'p' + i), { penaltySkips: k % 2 === 0, kingOfSpades: k % 3 === 0 });
    let n = 0;
    while (g.phase !== 'gameEnd') {
      if (g.phase !== 'play') G.startRound(g);
      const id = turn(g);
      const r = G.act(g, id, G.autoMove(g, id));
      assert.ok(!r.error, r.error);
      const all = [...g.deck, ...g.discard, ...g.players.flatMap((p) => p.hand)];
      assert.equal(new Set(all).size, 36);
      assert.equal(all.length, 36);
      assert.ok(++n < 50000, 'cheksiz o‘yin');
    }
  }
});
