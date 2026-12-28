// Durak: sof qoidalar, 108.js bilan bir xil interfeys. 36 karta, qo'lda 6 tadan.
// Navbat bitta odamda turadi: yurgan, keyin yopayotgan, keyin birma-bir qo'shuvchilar.
// Qo'shish (podkidnoy) navbatsiz ham mumkin, stolda shu raqam bo'lsa bas.
export const SUITS = ['S', 'H', 'D', 'C'];
export const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const HAND = 6;

const suitOf = (c) => c[0];
const rankOf = (c) => c.slice(1);
const power = (c) => RANKS.indexOf(rankOf(c));

export const meta = { id: 'durak', minPlayers: 2, maxPlayers: 6 };

export const defaultOptions = {
  handSize: HAND,
  target: 3, // shuncha marta durak bo'lgan odam o'yinni yutqazadi
  transfer: false, // perevodnoy: xuddi shu raqam bilan keyingi odamga o'tkazish
};

export function cleanOptions(o = {}, prev = defaultOptions) {
  return {
    handSize: HAND,
    target: [1, 3, 5].includes(o.target) ? o.target : prev.target,
    transfer: typeof o.transfer === 'boolean' ? o.transfer : prev.transfer,
  };
}

function shuffle(a, rnd) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function createGame(ids, options, rnd = Math.random) {
  return {
    options: cleanOptions(options),
    rnd,
    players: ids.map((id) => ({ id, hand: [], score: 0 })), // score: necha marta durak bo'ldi
    deck: [], // deck[0]: ochiq turgan kozir, eng oxirida olinadi
    trump: null, discarded: 0, round: 0,
    table: [], // {a: hujum kartasi, d: yopgan karta yoki null}
    lead: null, attacker: null, defender: null, turn: null, // o'yinchi id lari
    taking: false, // himoyachi «olaman» dedi, boshqalar yana qo'shishi mumkin
    passed: [], limit: HAND, finished: [], lastLoser: null,
    phase: 'idle', // idle | play | roundEnd | gameEnd
    results: null, winner: null,
  };
}

const player = (g, id) => g.players.find((p) => p.id === id);
export const current = (g) => (g.phase === 'play' ? player(g, g.turn) : null);

/** id dan keyingi barcha o'yinchilar tartib bilan, oxirida o'zi */
function after(g, id) {
  const i = g.players.findIndex((p) => p.id === id);
  return [...g.players.slice(i + 1), ...g.players.slice(0, i + 1)];
}
const next = (g, id) => after(g, id).find((p) => p.hand.length);
const fromSelf = (g, id) => { const a = after(g, id); return [a.pop(), ...a]; };

export const beats = (g, c, a) => (suitOf(c) === suitOf(a) ? power(c) > power(a) : suitOf(c) === g.trump);

/** Himoyachi shu karta bilan nima qila oladi: qaysi kartani yopadi yoki 'transfer' */
function targets(g, card) {
  if (g.taking) return [];
  const out = g.table.filter((x) => !x.d && beats(g, card, x.a)).map((x) => x.a);
  if (g.options.transfer && g.table.length && g.table.every((x) => !x.d && rankOf(x.a) === rankOf(card))) {
    const to = next(g, g.defender);
    if (to.id !== g.defender && to.hand.length > g.table.length && g.table.length < HAND) out.push('transfer');
  }
  return out;
}

export function playable(g, id) {
  const p = player(g, id);
  if (g.phase !== 'play' || !p) return [];
  if (id === g.defender) return p.hand.filter((c) => targets(g, c).length);
  if (!g.table.length) return id === g.attacker ? [...p.hand] : [];
  if (g.table.length >= g.limit) return [];
  const ranks = new Set(g.table.flatMap((x) => (x.d ? [x.a, x.d] : [x.a])).map(rankOf));
  return p.hand.filter((c) => ranks.has(rankOf(c)));
}

function startBout(g, id) {
  const def = next(g, id);
  Object.assign(g, { lead: id, attacker: id, defender: def.id, turn: id, table: [], taking: false, passed: [], limit: Math.min(HAND, def.hand.length) });
}

export function startRound(g) {
  g.round++;
  g.deck = shuffle(SUITS.flatMap((s) => RANKS.map((r) => s + r)), g.rnd);
  g.trump = suitOf(g.deck[0]);
  g.discarded = 0;
  g.finished = [];
  g.results = null;
  for (const p of g.players) p.hand = g.deck.splice(-HAND);
  g.phase = 'play';
  // birinchi raundda eng kichik kozir egasi yuradi, keyin durakning oldidagi odam unga yuradi
  let first = g.players[0];
  if (g.lastLoser && player(g, g.lastLoser)) first = after(g, g.lastLoser).at(-2);
  else {
    let low = Infinity;
    for (const p of g.players) for (const c of p.hand) if (suitOf(c) === g.trump && power(c) < low) { low = power(c); first = p; }
  }
  startBout(g, first.id);
  return [{ t: 'deal', round: g.round }];
}

function endRound(g, loser, ev) {
  if (loser) loser.score++;
  g.lastLoser = loser?.id ?? null;
  g.phase = 'roundEnd';
  g.table = [];
  g.results = g.players.map((p) => ({ id: p.id, hand: [...p.hand], add: p === loser ? 1 : 0, total: p.score, reset: false, out: false }));
  ev.push({ t: 'roundEnd', loser: loser?.id });
  if (loser && loser.score >= g.options.target) endGame(g, ev);
}
function endGame(g, ev) {
  g.phase = 'gameEnd';
  ev.push({ t: 'gameEnd' });
}

/** Qo'llarni to'ldiradi (himoyachi oxirida), tugatganlarni chiqaradi va keyingi yurishni boshlaydi */
function deal(g, order, pickNext, ev) {
  for (const p of order) {
    let n = 0;
    while (p.hand.length < HAND && g.deck.length) { p.hand.push(g.deck.pop()); n++; }
    if (n) ev.push({ t: 'refill', id: p.id, n });
  }
  for (const p of order) if (!p.hand.length && !g.finished.includes(p.id)) {
    g.finished.push(p.id);
    ev.push({ t: 'finish', id: p.id, place: g.finished.length });
  }
  const left = g.players.filter((p) => p.hand.length);
  if (left.length < 2) endRound(g, left[0], ev);
  else startBout(g, pickNext());
}

function endBout(g, ev) {
  const def = player(g, g.defender);
  const cards = g.table.flatMap((x) => (x.d ? [x.a, x.d] : [x.a]));
  const taken = g.taking;
  ev.push({ t: 'bout', id: def.id, taken, n: cards.length, table: g.table });
  if (taken) def.hand.push(...cards); else g.discarded += cards.length;
  const order = [...fromSelf(g, g.lead).filter((p) => p !== def), def];
  deal(g, order, () => (!taken && def.hand.length ? def.id : next(g, def.id).id), ev);
}

/** Har harakatdan keyin navbat kimga o'tishini topadi, hech kim qo'shmasa yurishni yakunlaydi */
function settle(g, ev) {
  if (!g.table.length) { g.turn = g.attacker; return; }
  if (!g.taking && g.table.some((x) => !x.d)) { g.turn = g.defender; return; }
  const t = fromSelf(g, g.attacker).find((p) => p.id !== g.defender && !g.passed.includes(p.id) && playable(g, p.id).length);
  if (t) g.turn = t.id; else endBout(g, ev);
}

/** Harakat: {t:'play',card,on?} | {t:'draw'} himoyachi oladi | {t:'pass'} boshqa qo'shmayman */
export function act(g, id, a) {
  const ev = [];
  const p = player(g, id);
  if (g.phase !== 'play' || !p) return { error: 'Hozir sizning navbatingiz emas' };
  const mine = g.turn === id;

  if (a.t === 'draw') {
    if (!mine || id !== g.defender) return { error: 'Hozir karta ololmaysiz' };
    g.taking = true;
    g.passed = [];
    ev.push({ t: 'take', id });
  } else if (a.t === 'pass') {
    if (!mine || id === g.defender || !g.table.length) return { error: 'Hozir o‘tkazib bo‘lmaydi' };
    g.passed.push(id);
    ev.push({ t: 'pass', id });
  } else if (a.t === 'play') {
    const i = p.hand.indexOf(a.card);
    if (i < 0) return { error: 'Bu karta sizda yo‘q' };
    if (!playable(g, id).includes(a.card)) return { error: mine || g.table.length ? 'Bu karta mos kelmaydi' : 'Hozir sizning navbatingiz emas' };
    let as = 'attack';
    if (id === g.defender) {
      const can = targets(g, a.card), on = a.on ?? can[0];
      if (!can.includes(on)) return { error: 'Bu karta uni yopolmaydi' };
      p.hand.splice(i, 1);
      if (on === 'transfer') {
        as = 'transfer';
        g.table.push({ a: a.card, d: null });
        const to = next(g, id);
        g.attacker = id;
        g.defender = to.id;
        g.limit = Math.min(HAND, to.hand.length);
      } else {
        as = 'beat';
        g.table.find((x) => x.a === on).d = a.card;
      }
      g.passed = []; // stolda yangi raqam chiqdi, hamma yana qo'sha oladi
    } else {
      p.hand.splice(i, 1);
      g.table.push({ a: a.card, d: null });
    }
    ev.push({ t: 'play', id, card: a.card, as });
  } else return { error: 'Noma’lum harakat' };

  settle(g, ev);
  return { events: ev };
}

/** Bot yoki vaqti tugagan o'yinchi uchun bitta harakat */
export function autoMove(g, id) {
  const p = player(g, id);
  const cost = (c) => power(c) + (suitOf(c) === g.trump ? 20 : 0);
  const cheap = (list) => [...list].sort((a, b) => cost(a) - cost(b));
  if (id === g.defender) {
    const move = cheap(p.hand).find((c) => cost(c) < 20 && targets(g, c).includes('transfer'));
    if (move) return { t: 'play', card: move, on: 'transfer' };
    // hammasini yopa olsagina yopadi: eng kuchlisidan boshlab eng arzon karta
    const free = cheap(p.hand);
    let first = null;
    for (const on of cheap(g.table.filter((x) => !x.d).map((x) => x.a)).reverse()) {
      const i = free.findIndex((c) => beats(g, c, on));
      if (i < 0) return { t: 'draw' };
      const [card] = free.splice(i, 1);
      first ??= { t: 'play', card, on };
    }
    return first ?? { t: 'draw' };
  }
  const card = cheap(playable(g, id))[0];
  if (!g.table.length) return { t: 'play', card };
  // koloda bor paytda kuchli kartalarni saqlaydi, olayotgan odamga ham bermaydi
  const max = g.deck.length ? 5 : g.taking ? 8 : 19;
  return card && cost(card) <= max ? { t: 'play', card } : { t: 'pass' };
}

/** Bitta o'yinchi ko'rishi mumkin bo'lgan holat. Boshqalarning kartasi hech qachon yuborilmaydi. */
export function view(g, id) {
  const me = player(g, id);
  const can = playable(g, id);
  return {
    phase: g.phase, round: g.round,
    turn: current(g)?.id ?? null,
    top: null, discardCount: g.discarded,
    suit: g.trump, deck: g.deck.length,
    cover: null, drawn: false, pending: 0,
    table: g.table, trumpCard: g.deck[0] ?? null,
    attacker: g.attacker, defender: g.defender, taking: g.taking, target: g.options.target,
    hand: me ? me.hand : [],
    playable: can,
    targets: id === g.defender ? Object.fromEntries(can.map((c) => [c, targets(g, c)])) : {},
    players: g.players.map((p) => ({ id: p.id, count: p.hand.length, score: p.score, out: false, place: g.finished.indexOf(p.id) + 1 })),
    results: g.results, winner: g.winner,
  };
}

/** O'rtada qo'shilgan odam keyingi raunddan kiradi */
export function addPlayer(g, id) {
  g.players.push({ id, hand: [], score: Math.min(...g.players.map((p) => p.score)) });
}

/** Xonadan chiqarilgan odam. Kartalari bitoga ketadi, u yurayotgan yoki yopayotgan bo'lsa stol tozalanadi */
export function removePlayer(g, id) {
  const ev = [], was = g.turn, p = player(g, id);
  const attacker = id === g.attacker ? next(g, id).id : g.attacker;
  const key = [g.lead, g.attacker, g.defender].includes(id);
  g.players.splice(g.players.indexOf(p), 1);
  g.finished = g.finished.filter((x) => x !== id);
  if (g.results) g.results = g.results.filter((r) => r.id !== id);
  if (g.players.length < 2) {
    g.results ??= g.players.map((x) => ({ id: x.id, hand: [...x.hand], add: 0, total: x.score, reset: false, out: false }));
    g.table = [];
    endGame(g, ev);
    return ev;
  }
  if (g.phase !== 'play') return ev;
  g.discarded += p.hand.length;
  if (key) {
    g.discarded += g.table.reduce((n, x) => n + (x.d ? 2 : 1), 0);
    g.table = [];
    const from = player(g, attacker) ? attacker : g.players[0].id;
    deal(g, fromSelf(g, from), () => (player(g, from).hand.length ? from : next(g, from).id), ev);
  } else settle(g, ev);
  if (g.phase === 'play' && (key || g.turn !== was)) ev.push({ t: 'turn' });
  return ev;
}
