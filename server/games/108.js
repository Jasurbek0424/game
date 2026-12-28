// 108 o'yini: sof qoidalar. Tarmoq, vaqt va xona haqida hech narsa bilmaydi.
export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const LIMIT = 108;
const POINTS = { 6: 6, 7: 7, 8: 8, 9: 0, 10: 10, J: 2, Q: 3, K: 4, A: 11 };

export const suitOf = (c) => c[0];
export const rankOf = (c) => c.slice(1).replace('x', ''); // 'S7x': ikkinchi kolodadagi nusxa
export const pointsOf = (hand) => hand.reduce((n, c) => n + POINTS[rankOf(c)], 0);

export const meta = { id: '108', minPlayers: 2, maxPlayers: 10 };

export const defaultOptions = {
  handSize: 5, // boshida nechta karta tarqatiladi
  penaltySkips: true, // 6 va 7 dan karta olgan odam navbatini ham yo'qotadimi
  kingOfSpades: true, // qarg'a qiroli: keyingi odam 4 ta oladi
};

export function cleanOptions(o = {}, prev = defaultOptions) {
  return {
    handSize: [4, 5, 6].includes(o.handSize) ? o.handSize : prev.handSize,
    penaltySkips: typeof o.penaltySkips === 'boolean' ? o.penaltySkips : prev.penaltySkips,
    kingOfSpades: typeof o.kingOfSpades === 'boolean' ? o.kingOfSpades : prev.kingOfSpades,
  };
}

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** ids: o'yinchilar, stol atrofidagi tartibda */
export function createGame(ids, options, rnd = Math.random) {
  const g = {
    options: cleanOptions(options),
    rnd,
    players: ids.map((id) => ({ id, hand: [], score: 0, out: false, done: false })),
    deck: [], discard: [], suit: null,
    turn: 0, starter: -1, round: 0,
    drawn: false, // shu navbatda karta oldimi
    cover: null, // '8' yoki 'A': o'sha odam ustini yopishi kerak
    pending: 0, // 6, 7, qirol yig'indisi: navbatdagi odam shuncha oladi yoki ustiga tashlab o'tkazadi
    finished: [], // shu raundda kartasini tugatganlar, tartib bilan
    phase: 'idle', // idle | play | roundEnd | gameEnd
    results: null, winner: null,
  };
  return g;
}

const player = (g, id) => g.players.find((p) => p.id === id);
export const active = (g) => g.players.filter((p) => !p.out);
/** Shu raundda hali o'ynayotganlar */
export const playing = (g) => g.players.filter((p) => !p.out && !p.done);
export const current = (g) => (g.phase === 'play' ? g.players[g.turn] : null);

function step(g, from, n = 1) {
  let i = from;
  while (n > 0) {
    i = (i + 1) % g.players.length;
    if (!g.players[i].out && !g.players[i].done) n--;
  }
  return i;
}

function take(g, p, n, ev) {
  let got = 0;
  for (; got < n; got++) {
    if (!g.deck.length) {
      if (g.discard.length < 2) break; // hamma karta qo'llarda
      const top = g.discard.pop();
      g.deck = shuffle(g.discard, g.rnd);
      g.discard = [top];
      ev.push({ t: 'reshuffle' });
    }
    p.hand.push(g.deck.pop());
  }
  return got;
}

export function startRound(g) {
  const ev = [];
  g.round++;
  for (const p of g.players) p.done = false;
  g.finished = [];
  g.pending = 0;
  g.moves = 0;
  g.starter = step(g, g.starter < 0 ? g.players.length - 1 : g.starter);
  const cards = SUITS.flatMap((s) => RANKS.map((r) => s + r));
  // 36 karta hammaga yetmasa ikkita koloda aralashtiriladi
  if (active(g).length * g.options.handSize > 30) cards.push(...cards.map((c) => c + 'x'));
  g.deck = shuffle(cards, g.rnd);
  g.discard = [];
  g.results = null;
  for (const p of g.players) p.hand = [];
  for (let k = 0; k < g.options.handSize; k++) for (const p of active(g)) p.hand.push(g.deck.pop());
  g.discard.push(g.deck.pop());
  g.suit = suitOf(g.discard[0]);
  g.turn = g.starter;
  g.drawn = false;
  g.cover = null;
  g.phase = 'play';
  ev.push({ t: 'deal', round: g.round });
  return ev;
}

/** Karta keyingi odamga nechta oldiradi */
const penaltyOf = (g, card) => (rankOf(card) === '6' ? 1 : rankOf(card) === '7' ? 2 : g.options.kingOfSpades && suitOf(card) + rankOf(card) === 'SK' ? 4 : 0);

export function canPlay(g, card) {
  if (g.pending && !penaltyOf(g, card)) return false;
  const top = g.discard[g.discard.length - 1];
  return rankOf(card) === 'Q' || rankOf(card) === rankOf(top) || suitOf(card) === g.suit;
}

function pass(g, n = 1) {
  g.turn = step(g, g.turn, n);
  g.drawn = false;
  g.cover = null;
}

/** Navbatdagi odam yig'ilgan kartalarni oladi */
function takePending(g, ev) {
  const v = g.players[g.turn];
  const n = take(g, v, g.pending, ev);
  g.pending = 0;
  ev.push({ t: 'penalty', id: v.id, n });
  if (g.options.penaltySkips) pass(g);
}

/** Bitta odam qolganda chaqiriladi: faqat uning qo'li ochko bo'ladi */
function endRound(g, ev) {
  const loser = playing(g)[0];
  g.phase = 'roundEnd';
  g.cover = null;
  g.results = active(g).map((p) => {
    const add = pointsOf(p.hand);
    let total = p.score + add;
    const reset = add > 0 && total === LIMIT;
    if (reset) total = 0;
    p.score = total;
    return { id: p.id, hand: [...p.hand], add, total, reset, out: total > LIMIT };
  });
  for (const r of g.results) if (r.out) player(g, r.id).out = true;
  ev.push({ t: 'roundEnd', winner: g.finished[0], loser: loser.id });
  const left = active(g);
  if (left.length === 1) {
    g.phase = 'gameEnd';
    g.winner = left[0].id;
    ev.push({ t: 'gameEnd', winner: g.winner });
  }
}

/** Harakat: {t:'play',card,suit?} | {t:'draw'} | {t:'pass'}. Xato bo'lsa {error} qaytaradi. */
export function act(g, id, a) {
  const ev = [];
  const p = player(g, id);
  if (g.phase !== 'play' || !p || current(g) !== p) return { error: 'Hozir sizning navbatingiz emas' };

  g.moves++;
  if (a.t === 'draw' && g.pending) {
    takePending(g, ev);
    return { events: ev };
  }

  if (a.t === 'draw') {
    if (g.drawn) return { error: 'Bu navbatda karta olib bo‘ldingiz' };
    const n = take(g, p, 1, ev);
    g.drawn = true;
    ev.push({ t: 'draw', id, n });
    return { events: ev };
  }

  if (a.t === 'pass') {
    if (!g.drawn) return { error: 'Avval bitta karta oling' };
    pass(g);
    ev.push({ t: 'pass', id });
    return { events: ev };
  }

  if (a.t !== 'play') return { error: 'Noma’lum harakat' };
  const i = p.hand.indexOf(a.card);
  if (i < 0) return { error: 'Bu karta sizda yo‘q' };
  if (!canPlay(g, a.card)) return { error: g.pending ? `Mos 6, 7${g.options.kingOfSpades ? ' yoki qarg‘a qiroli' : ''} tashlang yoki ${g.pending} ta karta oling` : 'Bu karta mos kelmaydi' };
  const rank = rankOf(a.card);
  if (rank === 'Q' && !SUITS.includes(a.suit)) return { error: 'Mastni tanlang' };

  p.hand.splice(i, 1);
  g.discard.push(a.card);
  g.suit = rank === 'Q' ? a.suit : suitOf(a.card);
  g.drawn = false;
  g.cover = null;
  ev.push({ t: 'play', id, card: a.card, suit: rank === 'Q' ? a.suit : undefined });

  const duel = playing(g).length === 2;
  // 8 ni (ikki kishi qolganda tuzni ham) yopmasdan yutib bo'lmaydi
  if (rank === '8' || (rank === 'A' && duel)) {
    g.cover = rank;
    ev.push({ t: 'cover', id, rank });
    return { events: ev };
  }

  if (!p.hand.length) {
    p.done = true;
    g.finished.push(id);
    ev.push({ t: 'finish', id, place: g.finished.length });
  }
  const over = playing(g).length === 1;
  if (rank === 'A' && !over) {
    ev.push({ t: 'skip', id: g.players[step(g, g.turn)].id });
    pass(g);
  }
  pass(g);
  g.pending += penaltyOf(g, a.card);
  // qaytaradigan kartasi yo'q odam kutib o'tirmaydi, darrov oladi
  if (g.pending && (over || !g.players[g.turn].hand.some((c) => canPlay(g, c)))) takePending(g, ev);
  if (over) endRound(g, ev);
  return { events: ev };
}

/** Bot yoki vaqti tugagan o'yinchi uchun bitta harakat */
export function autoMove(g, id) {
  const p = player(g, id);
  const ok = p.hand.filter((c) => canPlay(g, c));
  if (ok.length) {
    const count = (s, skip) => p.hand.filter((c) => c !== skip && suitOf(c) === s).length;
    const value = (c) => {
      const r = rankOf(c);
      let v = POINTS[r] + count(suitOf(c), c);
      if (r === 'Q') v -= 8; // damani keyinga saqlash
      if (r === '8' || (r === 'A' && playing(g).length === 2)) {
        // yopadigan karta bo'lsagina foydali
        const covers = p.hand.some((x) => x !== c && (suitOf(x) === suitOf(c) || rankOf(x) === r || rankOf(x) === 'Q'));
        v += covers ? 6 : -12;
      }
      return v;
    };
    // raund cho'zilib ketsa botlar bir xil yurishni aylantirib qolmasin
    const stuck = g.moves > 150 && g.rnd() < 0.3;
    const card = stuck ? ok[Math.floor(g.rnd() * ok.length)] : ok.sort((a, b) => value(b) - value(a))[0];
    if (rankOf(card) !== 'Q') return { t: 'play', card };
    const suit = stuck ? SUITS[Math.floor(g.rnd() * 4)] : [...SUITS].sort((a, b) => count(b, card) - count(a, card))[0];
    return { t: 'play', card, suit };
  }
  return g.drawn ? { t: 'pass' } : { t: 'draw' };
}

/** Bitta o'yinchi ko'rishi mumkin bo'lgan holat. Boshqalarning kartasi hech qachon yuborilmaydi. */
export function view(g, id) {
  const me = player(g, id);
  const mine = current(g)?.id === id;
  return {
    phase: g.phase, round: g.round,
    turn: current(g)?.id ?? null,
    top: g.discard[g.discard.length - 1] ?? null,
    discardCount: g.discard.length,
    suit: g.suit, deck: g.deck.length,
    cover: g.cover, drawn: g.drawn, pending: g.pending,
    hand: me ? me.hand : [],
    playable: mine ? me.hand.filter((c) => canPlay(g, c)) : [],
    players: g.players.map((p) => ({ id: p.id, count: p.hand.length, score: p.score, out: p.out, place: g.finished.indexOf(p.id) + 1 })),
    results: g.results, winner: g.winner,
  };
}

/** Xonadan chiqarilgan odam: kartalari koloda tagiga qaytadi, navbati bo'lsa keyingisiga o'tadi */
export function removePlayer(g, id) {
  const ev = [], i = g.players.findIndex((p) => p.id === id), [p] = g.players.splice(i, 1);
  g.finished = g.finished.filter((x) => x !== id);
  if (g.results) g.results = g.results.filter((r) => r.id !== id);
  if (i <= g.starter) g.starter--;
  const left = active(g);
  if (left.length < 2) {
    g.phase = 'gameEnd';
    g.winner = left[0]?.id ?? null;
    g.results ??= g.players.map((x) => ({ id: x.id, hand: [...x.hand], add: 0, total: x.score, reset: false, out: x.out }));
    ev.push({ t: 'gameEnd', winner: g.winner });
    return ev;
  }
  if (g.phase !== 'play') return ev;
  g.deck.unshift(...p.hand);
  const mine = i === g.turn;
  if (i < g.turn) g.turn--;
  if (playing(g).length < 2) { g.pending = 0; endRound(g, ev); return ev; }
  if (mine) {
    g.turn = step(g, i - 1);
    g.drawn = false;
    g.cover = null;
    ev.push({ t: 'turn' });
    if (g.pending && !g.players[g.turn].hand.some((c) => canPlay(g, c))) takePending(g, ev);
  }
  return ev;
}

/** O'rtada qo'shilgan odam keyingi raunddan, eng yuqori ochko bilan kiradi */
export function addPlayer(g, id) {
  g.players.push({ id, hand: [], score: Math.max(0, ...active(g).map((p) => p.score)), out: false, done: false });
}
