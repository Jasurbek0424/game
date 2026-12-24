// 108 o'yini: sof qoidalar. Tarmoq, vaqt va xona haqida hech narsa bilmaydi.
export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const LIMIT = 108;
const POINTS = { 6: 6, 7: 7, 8: 8, 9: 0, 10: 10, J: 2, Q: 3, K: 4, A: 11 };

export const suitOf = (c) => c[0];
export const rankOf = (c) => c.slice(1);
export const pointsOf = (hand) => hand.reduce((n, c) => n + POINTS[rankOf(c)], 0);

export const meta = { id: '108', minPlayers: 2, maxPlayers: 6 };

export const defaultOptions = {
  handSize: 5, // boshida nechta karta tarqatiladi
  penaltySkips: true, // 6 va 7 dan karta olgan odam navbatini ham yo'qotadimi
  kingOfSpades: false, // qarg'a qiroli: keyingi odam 4 ta oladi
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
    players: ids.map((id) => ({ id, hand: [], score: 0, out: false })),
    deck: [], discard: [], suit: null,
    turn: 0, starter: -1, round: 0,
    drawn: false, // shu navbatda karta oldimi
    cover: null, // '8' yoki 'A': o'sha odam ustini yopishi kerak
    phase: 'idle', // idle | play | roundEnd | gameEnd
    results: null, winner: null,
  };
  return g;
}

const player = (g, id) => g.players.find((p) => p.id === id);
export const active = (g) => g.players.filter((p) => !p.out);
export const current = (g) => (g.phase === 'play' ? g.players[g.turn] : null);

function step(g, from, n = 1) {
  let i = from;
  while (n > 0) {
    i = (i + 1) % g.players.length;
    if (!g.players[i].out) n--;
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
  g.starter = step(g, g.starter < 0 ? g.players.length - 1 : g.starter);
  g.deck = shuffle(SUITS.flatMap((s) => RANKS.map((r) => s + r)), g.rnd);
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

export function canPlay(g, card) {
  const top = g.discard[g.discard.length - 1];
  return rankOf(card) === 'Q' || rankOf(card) === rankOf(top) || suitOf(card) === g.suit;
}

function pass(g, n = 1) {
  g.turn = step(g, g.turn, n);
  g.drawn = false;
  g.cover = null;
}

function endRound(g, winner, ev) {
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
  ev.push({ t: 'roundEnd', winner: winner.id });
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
  if (!canPlay(g, a.card)) return { error: 'Bu karta mos kelmaydi' };
  const rank = rankOf(a.card);
  if (rank === 'Q' && !SUITS.includes(a.suit)) return { error: 'Mastni tanlang' };

  p.hand.splice(i, 1);
  g.discard.push(a.card);
  g.suit = rank === 'Q' ? a.suit : suitOf(a.card);
  g.drawn = false;
  g.cover = null;
  ev.push({ t: 'play', id, card: a.card, suit: rank === 'Q' ? a.suit : undefined });

  const duel = active(g).length === 2;
  // 8 ni (ikki kishi qolganda tuzni ham) yopmasdan yutib bo'lmaydi
  if (rank === '8' || (rank === 'A' && duel)) {
    g.cover = rank;
    ev.push({ t: 'cover', id, rank });
    return { events: ev };
  }

  const penalty = rank === '6' ? 1 : rank === '7' ? 2 : g.options.kingOfSpades && a.card === 'SK' ? 4 : 0;
  let advance = 1;
  if (penalty) {
    const v = g.players[step(g, g.turn)];
    const n = take(g, v, penalty, ev);
    ev.push({ t: 'penalty', id: v.id, n });
    if (g.options.penaltySkips) advance = 2;
  } else if (rank === 'A') {
    ev.push({ t: 'skip', id: g.players[step(g, g.turn)].id });
    advance = 2;
  }
  if (!p.hand.length) endRound(g, p, ev);
  else pass(g, advance);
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
      if (r === '8' || (r === 'A' && active(g).length === 2)) {
        // yopadigan karta bo'lsagina foydali
        const covers = p.hand.some((x) => x !== c && (suitOf(x) === suitOf(c) || rankOf(x) === r || rankOf(x) === 'Q'));
        v += covers ? 6 : -12;
      }
      return v;
    };
    const card = ok.sort((a, b) => value(b) - value(a))[0];
    if (rankOf(card) !== 'Q') return { t: 'play', card };
    const suit = [...SUITS].sort((a, b) => count(b, card) - count(a, card))[0];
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
    cover: g.cover, drawn: g.drawn,
    hand: me ? me.hand : [],
    playable: mine ? me.hand.filter((c) => canPlay(g, c)) : [],
    players: g.players.map((p) => ({ id: p.id, count: p.hand.length, score: p.score, out: p.out })),
    results: g.results, winner: g.winner,
  };
}

/** O'rtada qo'shilgan odam keyingi raunddan, eng yuqori ochko bilan kiradi */
export function addPlayer(g, id) {
  g.players.push({ id, hand: [], score: Math.max(0, ...active(g).map((p) => p.score)), out: false });
}
