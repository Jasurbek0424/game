// UNO: sof qoidalar, 108.js bilan bir xil interfeys.
// Karta: rang + qiymat + nusxa raqami, masalan 'R71' va 'R72' ikkita qizil yettilik.
// Qiymat: 0-9, S (o'tkazib yuborish), R (yo'nalish), D (+2). Qora kartalar: 'WW' rang tanlash, 'WF' +4.
export const COLORS = ['R', 'Y', 'G', 'B'];
export const DECK = [
  ...COLORS.flatMap((c) => [c + '01', ...[...'123456789SRD'].flatMap((v) => [c + v + '1', c + v + '2'])]),
  ...[1, 2, 3, 4].flatMap((n) => ['WW' + n, 'WF' + n]),
];

export const colorOf = (c) => c[0];
export const valueOf = (c) => c[1];
const wild = (c) => c[0] === 'W';
const pointOf = (c) => (wild(c) ? 50 : /\d/.test(c[1]) ? Number(c[1]) : 20);
export const pointsOf = (hand) => hand.reduce((n, c) => n + pointOf(c), 0);

export const meta = { id: 'uno', minPlayers: 2, maxPlayers: 10 };

export const defaultOptions = {
  handSize: 7,
  target: 500, // shuncha ochko yig'gan yutadi, 0: bitta raund
  stacking: true, // +2 va +4 ni ustiga tashlab keyingi odamga o'tkazish
  strictFour: true, // +4 faqat qo'lda stoldagi rang bo'lmaganda tushadi
};

export function cleanOptions(o = {}, prev = defaultOptions) {
  return {
    handSize: [5, 7, 10].includes(o.handSize) ? o.handSize : prev.handSize,
    target: [0, 200, 500].includes(o.target) ? o.target : prev.target,
    stacking: typeof o.stacking === 'boolean' ? o.stacking : prev.stacking,
    strictFour: typeof o.strictFour === 'boolean' ? o.strictFour : prev.strictFour,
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
    players: ids.map((id) => ({ id, hand: [], score: 0, called: false })),
    deck: [], discard: [], suit: null, // suit: hozirgi rang
    turn: 0, dir: 1, starter: -1, round: 0,
    drawn: null, // shu navbatda olingan karta, faqat shuni tashlash mumkin
    chain: null, chainN: 0, // shu navbatda tashlangan karta turi va soni, shu turdagisini yana tashlash mumkin
    solo: false, // navbat taqiq yoki yo'nalishdan keyin o'ziga qaytdi (+2 va +4 dan keyin oddiy navbat): ustini faqat bitta karta bilan yopadi
    pending: 0,
    uno: null, // bitta kartasi qolib «UNO» demagan odam, keyingi yurishgacha tutsa bo'ladi
    phase: 'idle', // idle | play | roundEnd | gameEnd
    results: null, winner: null, roundWinner: null,
  };
}

const player = (g, id) => g.players.find((p) => p.id === id);
export const current = (g) => (g.phase === 'play' ? g.players[g.turn] : null);
const step = (g, n = 1) => (((g.turn + g.dir * n) % g.players.length) + g.players.length) % g.players.length;
const top = (g) => g.discard[g.discard.length - 1];

function take(g, p, n, ev) {
  let got = 0;
  for (; got < n; got++) {
    if (!g.deck.length) {
      if (g.discard.length < 2) break;
      const last = g.discard.pop();
      g.deck = shuffle(g.discard, g.rnd);
      g.discard = [last];
      ev.push({ t: 'reshuffle' });
    }
    p.hand.push(g.deck.pop());
  }
  if (got) p.called = false;
  return got;
}

export function startRound(g) {
  g.round++;
  g.starter = (g.starter + 1) % g.players.length;
  g.turn = g.starter;
  g.dir = 1;
  g.pending = 0;
  g.solo = false;
  g.drawn = g.chain = g.uno = g.results = g.roundWinner = null;
  // odam ko'p bo'lsa koloda kichik qoladi, unda raqamli karta bo'lishi shart
  do {
    g.deck = shuffle([...DECK], g.rnd);
    for (const p of g.players) { p.hand = g.deck.splice(-g.options.handSize); p.called = false; }
  } while (!g.deck.some((c) => /\d/.test(valueOf(c))));
  // birinchi ochilgan karta doim raqam bo'ladi
  let i = g.deck.length - 1;
  while (!/\d/.test(valueOf(g.deck[i]))) i--;
  g.discard = g.deck.splice(i, 1);
  g.suit = colorOf(g.discard[0]);
  g.phase = 'play';
  return [{ t: 'deal', round: g.round }];
}

/** Navbatdagi odam shu kartani tashlay oladimi */
export function canPlay(g, card) {
  const v = valueOf(card), t = top(g);
  if (g.chain) return v === g.chain;
  if (g.pending) return wild(card) ? v === 'F' : v === 'D' && valueOf(t) === 'D';
  if (g.drawn && card !== g.drawn) return false;
  if (wild(card)) return v === 'W' || !g.options.strictFour || !g.players[g.turn].hand.some((c) => colorOf(c) === g.suit);
  return colorOf(card) === g.suit || (!wild(t) && v === valueOf(t));
}

function pass(g, n = 1) {
  const next = step(g, n);
  g.solo = next === g.turn;
  g.turn = next;
  g.drawn = g.chain = null;
}

function takePending(g, ev) {
  const p = g.players[g.turn];
  const n = take(g, p, g.pending, ev);
  g.pending = 0;
  ev.push({ t: 'penalty', id: p.id, n });
  pass(g);
}

function endRound(g, w, ev) {
  const sum = g.players.reduce((n, p) => n + pointsOf(p.hand), 0);
  w.score += sum;
  g.roundWinner = w.id;
  g.uno = null;
  g.results = g.players.map((p) => ({ id: p.id, hand: [...p.hand], add: p === w ? sum : 0, total: p.score, reset: false, out: false }));
  ev.push({ t: 'roundEnd', winner: w.id });
  if (w.score >= g.options.target) {
    g.phase = 'gameEnd';
    g.winner = w.id;
    ev.push({ t: 'gameEnd', winner: w.id });
  } else g.phase = 'roundEnd';
}

/** Navbat tugadi: ketma-ket tashlangan kartalarning ta'siri birga ishlaydi */
function finishTurn(g, p, ev) {
  const over = !p.hand.length, v = g.chain, n = g.players.length;
  if (p.hand.length === 1 && !p.called) g.uno = p.id;
  p.called = false;
  // har taqiq bitta odamni o'tkazadi (o'zini emas), ikki kishida yo'nalish kartasi ham raqibni o'tkazib yuboradi
  const skip = over ? 0 : v === 'S' ? Math.min(g.chainN, n - 1) : v === 'R' && n === 2 ? 1 : 0;
  for (let k = 1; k <= skip; k++) ev.push({ t: 'skip', id: g.players[step(g, k)].id });
  pass(g, skip + 1);
  if (g.pending && (over || !g.options.stacking || !g.players[g.turn].hand.some((c) => canPlay(g, c)))) takePending(g, ev);
  if (over) endRound(g, p, ev);
}

/**
 * Navbatdagi odam: {t:'play',card,suit?,uno?} | {t:'draw'} | {t:'pass'}.
 * Navbatsiz ham mumkin: {t:'uno'} o'zi uchun, {t:'catch'} «UNO» demagan odamni tutish.
 */
export function act(g, id, a) {
  const ev = [];
  const p = player(g, id);
  if (g.phase !== 'play' || !p) return { error: 'Hozir sizning navbatingiz emas' };
  const mine = current(g) === p;

  if (a.t === 'uno') {
    if (g.uno === id) g.uno = null;
    else if (mine && !p.called && (p.hand.length === 2 || (g.chain && p.hand.length === 1))) p.called = true; // tashlashdan oldin aytib qo'yish
    else return { error: 'Hozir «UNO» deyish shart emas' };
    return { events: [{ t: 'uno', id }] };
  }
  if (a.t === 'catch') {
    if (!g.uno || g.uno === id) return { error: 'Ulgurmadingiz' };
    const v = player(g, g.uno);
    g.uno = null;
    const n = take(g, v, 2, ev);
    ev.push({ t: 'caught', id: v.id, by: id, n });
    return { events: ev };
  }

  if (!mine) return { error: 'Hozir sizning navbatingiz emas' };

  if (a.t === 'draw') {
    if (g.chain) return { error: 'Yana tashlang yoki navbatni o‘tkazing' };
    if (g.drawn) return { error: 'Bu navbatda karta olib bo‘ldingiz' };
    g.uno = null;
    if (g.pending) { takePending(g, ev); return { events: ev }; }
    const n = take(g, p, 1, ev);
    ev.push({ t: 'draw', id, n });
    const card = n ? p.hand[p.hand.length - 1] : null;
    if (card && canPlay(g, card)) g.drawn = card;
    else { pass(g); ev.push({ t: 'pass', id }); } // tashlab bo'lmasa navbat o'zi o'tadi
    return { events: ev };
  }

  if (a.t === 'pass' && g.chain) {
    ev.push({ t: 'turn' });
    finishTurn(g, p, ev);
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
  if (!canPlay(g, a.card)) {
    if (g.chain) return { error: 'Endi faqat xuddi shunday kartani tashlay olasiz' };
    if (g.pending) return { error: `${valueOf(top(g)) === 'D' ? '+2 yoki +4' : '+4'} tashlang yoki ${g.pending} ta karta oling` };
    if (!g.drawn && valueOf(a.card) === 'F') return { error: 'Qo‘lingizda stoldagi rang bor, +4 tushmaydi' };
    return { error: g.drawn ? 'Faqat hozir olgan kartangizni tashlay olasiz' : 'Bu karta mos kelmaydi' };
  }
  if (wild(a.card) && !COLORS.includes(a.suit)) return { error: 'Rangni tanlang' };

  p.hand.splice(i, 1);
  g.discard.push(a.card);
  g.suit = wild(a.card) ? a.suit : colorOf(a.card);
  g.drawn = null;
  g.uno = null;
  ev.push({ t: 'play', id, card: a.card, suit: wild(a.card) ? a.suit : undefined });

  const v = valueOf(a.card);
  g.chainN = g.chain ? g.chainN + 1 : 1;
  g.chain = v;
  g.pending += v === 'D' ? 2 : v === 'F' ? 4 : 0;
  if (p.hand.length === 1 && a.uno === true && !p.called) { ev.push({ t: 'uno', id }); p.called = true; }
  if (v === 'R' && p.hand.length) {
    g.dir = -g.dir;
    ev.push({ t: 'reverse', id });
  }
  // shu turdagi karta yana bor: navbat o'zida qoladi, tashlaydi yoki «Bo'ldi» deydi (ustini yopayotganda bitta karta tushadi)
  if (g.solo || !p.hand.some((c) => valueOf(c) === v)) finishTurn(g, p, ev);
  return { events: ev };
}

/** Bot yoki vaqti tugagan o'yinchi uchun bitta harakat */
export function autoMove(g, id) {
  const p = player(g, id);
  if (g.uno && g.uno !== id && g.rnd() < 0.6) return { t: 'catch' };
  const ok = p.hand.filter((c) => canPlay(g, c));
  if (!ok.length) return g.drawn ? { t: 'pass' } : { t: 'draw' };
  const count = (s) => p.hand.filter((c) => colorOf(c) === s).length;
  const danger = g.players[step(g)].hand.length <= 2;
  const value = (c) => {
    if (wild(c)) return (valueOf(c) === 'F' ? -20 : -15) + (danger ? 30 : 0); // qora kartalar keyinga saqlanadi
    return pointOf(c) / 4 + count(colorOf(c)) * 2 + (danger && 'SRD'.includes(valueOf(c)) ? 20 : 0);
  };
  if (g.chain && wild(ok[0]) && p.hand.length > 3) return { t: 'pass' }; // ikkinchi qora karta keyinga saqlanadi
  // ketma-ket tashlaganda qo'lda eng ko'p rang oxirida, stol ustida qoladi
  const card = ok.sort((a, b) => (g.chain ? count(colorOf(a)) - count(colorOf(b)) : value(b) - value(a)))[0];
  const move = { t: 'play', card, uno: g.rnd() < 0.85 }; // ba'zan «UNO» deyishni unutadi
  if (wild(card)) move.suit = [...COLORS].sort((a, b) => count(b) - count(a))[0];
  return move;
}

/** Bitta o'yinchi ko'rishi mumkin bo'lgan holat. Boshqalarning kartasi hech qachon yuborilmaydi. */
export function view(g, id) {
  const me = player(g, id);
  const mine = current(g)?.id === id;
  return {
    phase: g.phase, round: g.round,
    turn: current(g)?.id ?? null, dir: g.dir,
    top: top(g) ?? null,
    discardCount: g.discard.length,
    suit: g.suit, deck: g.deck.length,
    cover: null, drawn: !!g.drawn, chain: g.chain, pending: g.pending,
    uno: g.uno, called: !!me?.called, target: g.options.target,
    hand: me ? me.hand : [],
    playable: mine ? me.hand.filter((c) => canPlay(g, c)) : [],
    players: g.players.map((p) => ({ id: p.id, count: p.hand.length, score: p.score, out: false, place: p.id === g.roundWinner ? 1 : 0 })),
    results: g.results, winner: g.winner,
  };
}

/** Xonadan chiqarilgan odam: kartalari koloda tagiga qaytadi, navbati bo'lsa keyingisiga o'tadi */
export function removePlayer(g, id) {
  const ev = [], i = g.players.findIndex((p) => p.id === id), [p] = g.players.splice(i, 1), n = g.players.length;
  if (g.results) g.results = g.results.filter((r) => r.id !== id);
  if (g.uno === id) g.uno = null;
  if (i <= g.starter) g.starter--;
  if (n < 2) {
    g.phase = 'gameEnd';
    g.winner = g.players[0]?.id ?? null;
    g.results ??= g.players.map((x) => ({ id: x.id, hand: [...x.hand], add: 0, total: x.score, reset: false, out: false }));
    ev.push({ t: 'gameEnd', winner: g.winner });
    return ev;
  }
  if (g.phase !== 'play') return ev;
  g.deck.unshift(...p.hand);
  if (i < g.turn) g.turn--;
  else if (i === g.turn) {
    g.turn = (g.dir === 1 ? i : i - 1 + n) % n;
    g.drawn = g.chain = null;
    ev.push({ t: 'turn' });
    if (g.pending && !g.players[g.turn].hand.some((c) => canPlay(g, c))) takePending(g, ev);
    g.solo = false;
  }
  return ev;
}

/** O'rtada qo'shilgan odam keyingi raunddan, eng past ochko bilan kiradi */
export function addPlayer(g, id) {
  g.players.push({ id, hand: [], score: Math.min(...g.players.map((p) => p.score)), called: false });
}
