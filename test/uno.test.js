import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../server/games/uno.js';
import { Room } from '../server/room.js';

function setup(hands, top, opt = {}) {
  const g = G.createGame(hands.map((_, i) => 'p' + i), opt);
  G.startRound(g);
  g.players.forEach((p, i) => (p.hand = [...hands[i]]));
  g.discard = [top]; g.suit = top[0];
  const used = new Set([...hands.flat(), top]);
  g.deck = G.DECK.filter((c) => !used.has(c));
  g.turn = 0;
  return g;
}
const turn = (g) => G.current(g)?.id;
const play = (g, id, card, suit, uno) => { const r = G.act(g, id, { t: 'play', card, suit, uno }); assert.ok(!r.error, r.error); return r; };
const fails = (g, id, a) => assert.ok(G.act(g, id, a).error);
const REST = ['B11', 'B21', 'B31'];

test('koloda: 108 ta har xil karta, birinchi ochilgani raqam', () => {
  assert.equal(new Set(G.DECK).size, 108);
  for (let i = 0; i < 300; i++) {
    const g = G.createGame(['a', 'b']); G.startRound(g);
    assert.match(g.discard[0], /^[RYGB]\d/);
    assert.equal(g.players[0].hand.length, 7);
    assert.equal(g.deck.length, 108 - 15);
  }
});
test('rang yoki qiymat mos kelishi kerak', () => {
  const g = setup([['R51', 'Y71', 'G31', 'WW1'], REST, REST], 'R71');
  assert.deepEqual(G.view(g, 'p0').playable, ['R51', 'Y71', 'WW1']);
  fails(g, 'p0', { t: 'play', card: 'G31' });
  fails(g, 'p1', { t: 'play', card: 'B11' });
  play(g, 'p0', 'Y71');
  assert.equal(g.suit, 'Y');
  assert.equal(turn(g), 'p1');
});
test('o‘tkazib yuborish va yo‘nalish', () => {
  let g = setup([['RS1', ...REST], REST, REST, REST], 'R71');
  play(g, 'p0', 'RS1'); assert.equal(turn(g), 'p2');
  g = setup([['RR1', ...REST], REST, REST, ['RR2', ...REST]], 'R71');
  play(g, 'p0', 'RR1'); assert.equal(turn(g), 'p3');
  play(g, 'p3', 'RR2'); assert.equal(turn(g), 'p0');
  g = setup([['RR1', ...REST], REST], 'R71');
  play(g, 'p0', 'RR1'); assert.equal(turn(g), 'p0');
});
test('+2: qaytarolmasa oladi va navbati o‘tadi', () => {
  const g = setup([['RD1', ...REST], ['G11'], REST], 'R71');
  play(g, 'p0', 'RD1');
  assert.equal(g.players[1].hand.length, 3);
  assert.equal(turn(g), 'p2');
});
test('+2 va +4 yig‘iladi, +4 ustiga +2 tushmaydi', () => {
  const g = setup([['RD1', ...REST], ['GD1', ...REST], ['WF1', ...REST], ['YD1', ...REST]], 'R71');
  play(g, 'p0', 'RD1'); assert.equal(turn(g), 'p1');
  play(g, 'p1', 'GD1'); assert.equal(g.pending, 4);
  play(g, 'p2', 'WF1', 'Y');
  assert.equal(g.pending, 0);
  assert.equal(g.players[3].hand.length, 4 + 8);
  assert.equal(turn(g), 'p0');
});
test('yig‘ish o‘chiq bo‘lsa darrov oladi', () => {
  const g = setup([['RD1', ...REST], ['GD1', 'WF1'], REST], 'R71', { stacking: false });
  play(g, 'p0', 'RD1');
  assert.equal(g.players[1].hand.length, 4);
  assert.equal(turn(g), 'p2');
});
test('+4 faqat rang yo‘q bo‘lsa, sozlama o‘chiq bo‘lsa doim', () => {
  const hands = [['WF1', 'R11', 'G11'], REST, REST];
  fails(setup(hands, 'R71'), 'p0', { t: 'play', card: 'WF1', suit: 'G' });
  play(setup(hands, 'B71'), 'p0', 'WF1', 'G');
  play(setup(hands, 'R71', { strictFour: false }), 'p0', 'WF1', 'G');
});
test('qora karta rang so‘raydi, keyingi odam shu rangni tashlaydi', () => {
  const g = setup([['WW1', ...REST], ['G51', 'R51', 'Y11']], 'R71');
  fails(g, 'p0', { t: 'play', card: 'WW1' });
  fails(g, 'p0', { t: 'play', card: 'WW1', suit: 'W' });
  play(g, 'p0', 'WW1', 'G');
  assert.deepEqual(G.view(g, 'p1').playable, ['G51']);
});
test('karta olish: mos kelsa faqat o‘shani tashlaydi, mos kelmasa navbat o‘tadi', () => {
  let g = setup([['R11', 'G11'], REST], 'R71');
  g.deck.push('R91');
  G.act(g, 'p0', { t: 'draw' });
  assert.equal(turn(g), 'p0');
  assert.deepEqual(G.view(g, 'p0').playable, ['R91']);
  fails(g, 'p0', { t: 'play', card: 'R11' });
  fails(g, 'p0', { t: 'draw' });
  G.act(g, 'p0', { t: 'pass' });
  assert.equal(turn(g), 'p1');
  g = setup([['G11'], REST], 'R71');
  g.deck.push('Y91');
  G.act(g, 'p0', { t: 'draw' });
  assert.equal(turn(g), 'p1');
});
const pass = (g, id) => { const r = G.act(g, id, { t: 'pass' }); assert.ok(!r.error, r.error); return r; };
test('ketma-ket: bir xil raqamlar bitta navbatda tushadi', () => {
  const g = setup([['B51', 'R51', 'G51', 'R91', 'WW1'], REST], 'B71');
  play(g, 'p0', 'B51');
  assert.equal(turn(g), 'p0');
  assert.deepEqual(G.view(g, 'p0').playable, ['R51', 'G51']);
  fails(g, 'p0', { t: 'play', card: 'R91' });
  fails(g, 'p0', { t: 'draw' });
  fails(g, 'p1', { t: 'play', card: 'B11' });
  play(g, 'p0', 'R51');
  assert.equal(g.suit, 'R');
  pass(g, 'p0'); // yashil 5 ni qoldirdi
  assert.equal(turn(g), 'p1');
  assert.equal(g.chain, null);
});
test('ketma-ket: +2, +4 yig‘iladi, taqiq va yo‘nalish qo‘shiladi', () => {
  let g = setup([['RD1', 'GD1', ...REST], REST, REST], 'R71');
  play(g, 'p0', 'RD1'); assert.equal(g.players[1].hand.length, 3);
  play(g, 'p0', 'GD1'); assert.equal(g.players[1].hand.length, 7); assert.equal(turn(g), 'p2');
  g = setup([['RD1', 'GD1', ...REST], ['YD1', 'BD1', 'R11'], REST], 'R71');
  play(g, 'p0', 'RD1'); pass(g, 'p0'); assert.equal(g.pending, 2);
  play(g, 'p1', 'YD1'); play(g, 'p1', 'BD1'); assert.equal(g.players[2].hand.length, 3 + 6);
  g = setup([['WF1', 'WF2', 'G11', 'G21'], REST, REST], 'R71');
  play(g, 'p0', 'WF1', 'G'); play(g, 'p0', 'WF2', 'Y'); // tanlangan rang qo'lda bo'lsa ham ikkinchisi tushadi
  assert.equal(g.players[1].hand.length, 3 + 8); assert.equal(g.suit, 'Y');
  for (const [n, to] of [[2, 'p0'], [3, 'p0'], [4, 'p3']]) {
    g = setup([['RS1', 'GS1', ...REST], ...Array(n - 1).fill(REST)], 'R71');
    play(g, 'p0', 'RS1'); play(g, 'p0', 'GS1'); assert.equal(turn(g), to);
  }
  g = setup([['RR1', 'GR1', ...REST], REST, REST], 'R71');
  play(g, 'p0', 'RR1'); play(g, 'p0', 'GR1'); assert.equal(g.dir, 1); assert.equal(turn(g), 'p1');
  g = setup([['RR1', 'GR1', ...REST], REST], 'R71');
  play(g, 'p0', 'RR1'); play(g, 'p0', 'GR1'); assert.equal(turn(g), 'p0');
});
test('taqiq yoki yo‘nalish ustini faqat bitta karta yopadi, +2 va +4 dan keyin ketma-ket tushadi', () => {
  for (const c of ['RS1', 'RR1']) {
    const g = setup([[c, 'R91', 'G91', 'B91', 'Y11'], ['Y91', 'G92', ...REST]], 'R71');
    play(g, 'p0', c); assert.equal(turn(g), 'p0');
    play(g, 'p0', 'R91'); assert.equal(turn(g), 'p1'); assert.equal(g.chain, null);
    fails(g, 'p0', { t: 'play', card: 'G91' });
    play(g, 'p1', 'Y91'); assert.equal(turn(g), 'p1'); // oddiy navbatda ketma-ket tashlash ishlayveradi
    play(g, 'p1', 'G92'); assert.equal(turn(g), 'p0');
    play(g, 'p0', 'G91'); assert.equal(turn(g), 'p0'); assert.equal(g.chain, '9');
  }
  const g = setup([['RS1', 'GS1', 'G91', 'B91', 'Y11'], REST], 'R71');
  play(g, 'p0', 'RS1'); play(g, 'p0', 'GS1'); play(g, 'p0', 'G91'); assert.equal(turn(g), 'p1');
  for (const c of ['RD1', 'WF1']) {
    const g = setup([[c, 'G91', 'B91', 'Y11'], REST], 'R71', { strictFour: false });
    play(g, 'p0', c, c === 'WF1' ? 'G' : undefined); assert.equal(turn(g), 'p0');
    g.suit = 'G'; play(g, 'p0', 'G91'); assert.equal(turn(g), 'p0');
    play(g, 'p0', 'B91'); assert.equal(turn(g), 'p1');
  }
  const d = setup([['RD1', 'G91', 'B91', 'Y11'], ['GD1', ...REST]], 'R71'); // raqib qaytarmay o'zi oldi
  play(d, 'p0', 'RD1'); G.act(d, 'p1', { t: 'draw' }); assert.equal(turn(d), 'p0');
  d.suit = 'G'; play(d, 'p0', 'G91'); assert.equal(turn(d), 'p0');
});
test('ketma-ket: oxirgi ikkitasi bilan yutadi, «UNO» navbat tugaganda tekshiriladi', () => {
  const hands = [['R51', 'G51'], REST, REST];
  let g = setup(hands, 'R71');
  play(g, 'p0', 'R51'); fails(g, 'p1', { t: 'catch' });
  play(g, 'p0', 'G51'); assert.equal(g.roundWinner, 'p0');
  g = setup(hands, 'R71');
  play(g, 'p0', 'R51'); pass(g, 'p0'); assert.equal(g.uno, 'p0');
  g = setup(hands, 'R71');
  play(g, 'p0', 'R51'); assert.ok(!G.act(g, 'p0', { t: 'uno' }).error); pass(g, 'p0'); assert.equal(g.uno, null);
  g = setup([['RD1', 'GD1', ...REST], REST, REST], 'R71'); // o'rtada chiqarilsa ham o'yin davom etadi
  play(g, 'p0', 'RD1'); G.removePlayer(g, 'p0');
  assert.equal(g.chain, null); assert.equal(g.pending, 0); assert.equal(g.players[0].hand.length, 5); assert.equal(turn(g), 'p2');
});
test('UNO demagan odam tutilsa 2 ta oladi', () => {
  const hands = [['R11', 'G91'], ['R21', ...REST], REST];
  let g = setup(hands, 'R71');
  play(g, 'p0', 'R11');
  assert.equal(g.uno, 'p0');
  fails(g, 'p0', { t: 'catch' });
  G.act(g, 'p2', { t: 'catch' }); // navbatsiz ham tutsa bo'ladi
  assert.equal(g.players[0].hand.length, 3);
  assert.equal(turn(g), 'p1');
  fails(g, 'p1', { t: 'catch' });

  g = setup(hands, 'R71'); // tashlagandan keyin aytdi
  play(g, 'p0', 'R11'); G.act(g, 'p0', { t: 'uno' });
  fails(g, 'p1', { t: 'catch' });
  g = setup(hands, 'R71'); // tashlashdan oldin aytdi
  G.act(g, 'p0', { t: 'uno' }); play(g, 'p0', 'R11');
  fails(g, 'p1', { t: 'catch' });
  g = setup(hands, 'R71'); // keyingi odam yurdi, endi kech
  play(g, 'p0', 'R11'); play(g, 'p1', 'R21');
  fails(g, 'p2', { t: 'catch' });
  fails(g, 'p2', { t: 'uno' });
});
test('raund: yutgan hammaning ochkosini oladi, chegaraga yetsa o‘yin tugaydi', () => {
  const hands = [['RD1'], ['G91', 'WW1'], ['YS1']];
  let g = setup(hands, 'R71');
  g.deck.push('Y01', 'G01');
  play(g, 'p0', 'RD1'); // oxirgi +2 ham ishlaydi
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.results[1].hand.length, 4);
  assert.deepEqual(g.players.map((p) => p.score), [79, 0, 0]);
  g = setup(hands, 'R71', { target: 0 });
  play(g, 'p0', 'RD1');
  assert.equal(g.phase, 'gameEnd');
  assert.equal(g.winner, 'p0');
});
test('ko‘rinishda boshqalarning kartasi yo‘q', () => {
  const g = setup([['R11', 'G11'], ['Y51', 'Y61'], REST], 'R71');
  assert.ok(!/Y51|Y61|B11/.test(JSON.stringify(G.view(g, 'p0'))));
});
test('1000 ta to‘liq o‘yin: karta yo‘qolmaydi, o‘yin tugaydi', () => {
  for (let k = 0; k < 1000; k++) {
    const g = G.createGame(Array.from({ length: 2 + (k % 5) }, (_, i) => 'p' + i), { stacking: k % 2 === 0, strictFour: k % 3 === 0, handSize: [5, 7, 10][k % 3], target: 200 });
    let n = 0;
    while (g.phase !== 'gameEnd') {
      if (g.phase !== 'play') G.startRound(g);
      const id = turn(g);
      const r = G.act(g, id, G.autoMove(g, id));
      assert.ok(!r.error, r.error);
      const all = [...g.deck, ...g.discard, ...g.players.flatMap((p) => p.hand)];
      assert.equal(all.length, 108);
      assert.equal(new Set(all).size, 108);
      assert.ok(++n < 20000, 'cheksiz o‘yin');
    }
  }
});
test('xona kirishda tanlangan o‘yin bilan ochiladi, noto‘g‘ri qiymat 108 bo‘ladi', () => {
  assert.equal(new Room('TEST', undefined, 'uno').G.meta.id, 'uno');
  for (const bad of [undefined, null, 5, 'constructor', { toString: 1, valueOf: 1 }]) assert.equal(new Room('TEST', undefined, bad).G.meta.id, '108');
});
test('xona: egasi o‘yinni almashtiradi, «UNO» navbat vaqtini cho‘zmaydi', () => {
  const sock = () => ({ readyState: 1, bufferedAmount: 0, sent: [], send(x) { this.sent.push(JSON.parse(x)); }, close() {} });
  const r = new Room('TEST');
  const wa = sock();
  const a = r.join(wa, { name: 'Ali', avatar: 'm1' }).member;
  const b = r.join(sock(), { name: 'Vali', avatar: 'm2' }).member;
  try {
    r.handle(b, { t: 'game', id: 'uno' });
    assert.equal(r.G.meta.id, '108');
    r.handle(a, { t: 'game', id: 'constructor' });
    r.handle(a, { t: 'game', id: { toString: 1, valueOf: 1 } });
    assert.equal(r.G.meta.id, '108');
    r.handle(a, { t: 'options', options: { handSize: 4, turnTime: 90 } });
    r.handle(a, { t: 'game', id: 'uno' });
    assert.deepEqual(wa.sent.at(-1).options, { ...G.defaultOptions, turnTime: 90 });
    assert.equal(wa.sent.at(-1).kind, 'uno');
    r.handle(a, { t: 'game', id: '108' });
    assert.equal(r.options.handSize, 4); // har o'yinning sozlamasi eslab qolinadi
    r.handle(a, { t: 'game', id: 'uno' });
    r.handle(a, { t: 'start' });
    assert.equal(wa.sent.at(-1).game.hand.length, 7);
    r.handle(a, { t: 'game', id: '108' });
    assert.equal(r.G.meta.id, 'uno'); // o'yin ketayotganda almashmaydi
    r.game.players[0].hand = ['R11', 'G91']; r.game.discard = ['R71']; r.game.suit = 'R'; r.game.turn = 0;
    r.handle(a, { t: 'act', a: { t: 'play', card: 'R11' } });
    r.deadline -= 5000;
    const before = r.deadline;
    r.handle(b, { t: 'act', a: { t: 'catch' } });
    assert.equal(r.game.players[0].hand.length, 3);
    assert.equal(r.deadline, before);
  } finally { r.dispose(); }
});
