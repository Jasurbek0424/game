import crypto from 'node:crypto';
import * as game108 from './games/108.js';
import * as uno from './games/uno.js';
import * as durak from './games/durak.js';
import * as race from './games/race.js';

// Yangi o'yin shu ro'yxatga bir xil interfeys bilan qo'shiladi:
// meta, defaultOptions, cleanOptions, createGame, startRound, act, autoMove, view, addPlayer, removePlayer, current
// meta.realtime bo'lsa navbat yo'q, server soat bo'yicha yuradi: tick, message, snapshot, setPaused
const GAMES = { 108: game108, uno, durak, race };
const gameOf = (id) => (typeof id === 'string' && Object.hasOwn(GAMES, id) ? GAMES[id] : null);
// navbatsiz ham bo'ladigan hodisalar, o'ylash vaqtini yangilamaydi
const SIDE = ['joined', 'left', 'kicked', 'uno', 'caught', 'reshuffle'];

const BOT_NAMES = ['Botir', 'Gulnora', 'Sardor', 'Malika', 'Jahongir', 'Nodira', 'Rustam', 'Zilola', 'Akmal', 'Bekzod'];
export const AVATARS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'f1', 'f2', 'f3', 'f4'];
const CHAT_LEN = 120, CHAT_KEEP = 100;
const AWAY_MS = 12_000; // uzilgan o'yinchini shuncha kutamiz
const NEXT_ROUND_MS = 20_000;
const TICK_MS = 50;
// hamma uzilib qolsa (sahifa yangilash, telefon qulfi) qaytishini shuncha kutib, keyin xonani yopamiz
const CLOSE_GAME_MS = 60_000;
const CLOSE_LOBBY_MS = 15 * 60_000; // havola yuborish uchun boshqa ilovaga o'tgan egasi ulgursin

export class Room {
  constructor(code, onClose, game) {
    this.code = code;
    this.onClose = onClose;
    this.G = gameOf(game) ?? game108;
    this.options = { ...this.G.defaultOptions, turnTime: 45 };
    this.saved = {}; // boshqa o'yinga o'tilganda avvalgisining sozlamalari
    this.members = []; // {id, token, name, avatar, bot, ws, mic, num}
    this.host = null;
    this.game = null;
    this.deadline = null;
    this.timer = null;
    this.loop = null;
    this.seq = 0;
    this.closeTimer = null;
    this.createdAt = Date.now();
    this.nextNum = 1;
    this.chat = []; // shu raunddagi xabarlar: {id, name, avatar, text}
  }

  get online() { return this.members.filter((m) => m.ws); }

  join(ws, { token, name, avatar }) {
    let m = token && this.members.find((x) => !x.bot && x.token === token);
    if (m) {
      if (m.ws && m.ws !== ws) { m.ws.member = null; m.ws.close(4001, 'replaced'); }
    } else {
      if (this.game && this.game.phase !== 'gameEnd' && !this.online.length) return { error: 'Bu xonada hech kim qolmagan. Boshqa xona ochishingiz mumkin.' };
      if (this.members.length >= this.G.meta.maxPlayers) {
        const bot = this.members.find((x) => x.bot && !this.game);
        if (!bot) return { error: `Xona to‘la (${this.G.meta.maxPlayers} kishi)` };
        this.members.splice(this.members.indexOf(bot), 1);
      }
      m = { id: crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(16).toString('hex'), bot: false };
      this.members.push(m);
      if (this.game && this.game.phase !== 'gameEnd') m.pending = true; // keyingi raunddan kiradi
    }
    m.name = name || m.name || 'Mehmon';
    m.avatar = AVATARS.includes(avatar) ? avatar : m.avatar ?? 'm1';
    m.ws = ws;
    m.left = false;
    m.mic = false;
    m.num = this.nextNum = (this.nextNum % 250) + 1; // ovoz paketlaridagi yuboruvchi raqami
    m.cid = crypto.randomBytes(4).toString('hex'); // har ulanishga yangi, WebRTC shunga bog'lanadi
    ws.member = m;
    ws.room = this;
    if (!this.host || !this.members.find((x) => x.id === this.host)?.ws) this.host = m.id;
    clearTimeout(this.closeTimer);
    this.send(m, { t: 'welcome', you: m.id, token: m.token, code: this.code, cid: m.cid });
    this.send(m, { t: 'chats', list: this.chat });
    if (this.game?.paused) this.G.setPaused(this.game, false); // endi yolg'iz emas
    this.push([{ t: 'joined', id: m.id }]);
    this.schedule();
    return { member: m };
  }

  disconnect(ws) {
    const m = ws.member;
    if (!m || m.ws !== ws) return;
    m.ws = null; m.mic = false; m.awaySince = Date.now();
    if (this.online.length && this.host === m.id) this.host = this.online[0].id;
    this.push([{ t: 'left', id: m.id }]);
    this.schedule();
    this.closeIfEmpty();
  }

  /** Real odam qolmasa xonani yopadi: hamma o'zi chiqqan bo'lsa darrov, aloqasi uzilgan bo'lsa kutib */
  closeIfEmpty() {
    clearTimeout(this.closeTimer);
    if (this.online.length) return;
    const grace = this.game ? CLOSE_GAME_MS : CLOSE_LOBBY_MS;
    const wait = Math.max(0, ...this.members.filter((m) => !m.bot && !m.left).map((m) => m.awaySince + grace - Date.now()));
    if (wait) this.closeTimer = setTimeout(() => this.closeIfEmpty(), wait);
    else this.close();
  }

  /** Xonani yopadi, ichida odam bo'lsa sababini aytib bosh sahifaga chiqaradi */
  close(reason) {
    for (const m of this.online) {
      const ws = m.ws;
      this.send(m, { t: 'refused', error: reason, gone: true });
      m.ws = ws.member = null;
      ws.close(4000);
    }
    this.dispose();
    this.onClose?.();
  }

  remove(id) {
    const m = this.members.find((x) => x.id === id);
    if (!m) return;
    this.members.splice(this.members.indexOf(m), 1);
    if (m.ws) { m.ws.member = null; m.ws.close(4002, 'removed'); }
    if (this.host === id) this.host = this.online[0]?.id ?? null;
    this.closeIfEmpty();
  }

  /** Odam yoki botni xonadan chiqaradi, o'yin ketayotgan bo'lsa qolganlar davom etadi */
  kick(id) {
    const g = this.game;
    if (!this.members.some((x) => x.id === id)) return;
    const events = [{ t: 'kicked', id }];
    if (g && g.phase !== 'gameEnd' && g.players.some((p) => p.id === id)) events.push(...this.G.removePlayer(g, id));
    this.remove(id);
    this.push(events);
    this.schedule();
  }

  handle(m, msg) {
    const isHost = m.id === this.host;
    const err = (error) => this.send(m, { t: 'error', error });
    switch (msg.t) {
      case 'act': {
        if (!this.game) return;
        const r = this.G.act(this.game, m.id, msg.a ?? {});
        if (r.error) { err(r.error); this.send(m, this.state(m, [])); return; }
        this.after(r.events);
        return;
      }
      case 'start':
        if (!isHost) return err('O‘yinni xona egasi boshlaydi');
        return this.start(err);
      case 'next':
        if (this.game?.phase === 'roundEnd') this.nextRound();
        return;
      case 'lobby': // poygani egasi o'rtasida ham to'xtata oladi
        if (isHost && this.game && (this.game.phase === 'gameEnd' || this.G.meta.realtime)) { this.game = null; for (const x of this.members) x.pending = false; this.push([]); this.schedule(); }
        return;
      case 'pos': case 'use': case 'drop': case 'back':
        if (this.G.meta.realtime && this.game) this.G.message(this.game, m.id, msg);
        return;
      case 'pause': // faqat yolg'iz haydayotganda
        if (!this.G.meta.realtime || this.game?.phase !== 'play' || this.online.length > 1) return;
        this.G.setPaused(this.game, !!msg.on);
        return this.push([]);
      case 'car':
        if (!race.validCar(msg.id) || m.car === msg.id) return;
        m.car = msg.id;
        return this.push([]);
      case 'game': {
        if (!isHost || (this.game && this.game.phase !== 'gameEnd') || !gameOf(msg.id) || msg.id === this.G.meta.id) return;
        const { maxPlayers } = gameOf(msg.id).meta;
        if (this.members.length > maxPlayers) return err(`Bu o‘yinda ko‘pi bilan ${maxPlayers} kishi o‘ynaydi`);
        this.saved[this.G.meta.id] = this.options;
        this.game = null;
        this.G = GAMES[msg.id];
        this.options = { ...(this.saved[msg.id] ?? this.G.defaultOptions), turnTime: this.options.turnTime };
        this.push([]);
        return this.schedule();
      }
      case 'options':
        if (!isHost) return;
        this.options = {
          ...this.G.cleanOptions(msg.options, this.options),
          turnTime: [0, 30, 45, 90].includes(msg.options?.turnTime) ? msg.options.turnTime : this.options.turnTime,
        };
        return this.push([]);
      case 'bot': {
        if (!isHost || this.game || this.G.meta.realtime) return; // poygada bo'sh joylarni «fill» sozlamasi to'ldiradi
        if (this.members.length >= this.G.meta.maxPlayers) return err('Xona to‘la');
        const used = this.members.map((x) => x.name);
        const name = BOT_NAMES.find((n) => !used.includes(n)) ?? 'Bot';
        const free = AVATARS.filter((a) => !this.members.some((x) => x.avatar === a));
        const wanted = free.filter((a) => a[0] === (['Gulnora', 'Malika', 'Nodira', 'Zilola'].includes(name) ? 'f' : 'm'));
        const pool = wanted.length ? wanted : free;
        this.members.push({ id: crypto.randomBytes(4).toString('hex'), name, bot: true, avatar: pool[crypto.randomInt(pool.length)] });
        return this.push([]);
      }
      case 'kick':
        if (!isHost || msg.id === m.id) return;
        return this.kick(msg.id);
      case 'mic':
        m.mic = !!msg.on;
        return this.push([]);
      case 'chat': {
        if (typeof msg.text !== 'string') return;
        // boshqaruv va matn yo'nalishini buzadigan belgilarsiz
        const text = [...msg.text.slice(0, 1000).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim()].slice(0, CHAT_LEN).join('');
        if (!text) return;
        const now = Date.now();
        m.chatAt = (m.chatAt ?? []).filter((t) => now - t < 8000);
        if (m.chatAt.length >= 6) return err('Juda tez yozyapsiz, biroz kuting');
        m.chatAt.push(now);
        const c = { id: m.id, name: m.name, avatar: m.avatar, text };
        this.chat.push(c);
        if (this.chat.length > CHAT_KEEP) this.chat.shift();
        return this.all({ t: 'chat', ...c });
      }
      case 'rtc': {
        const to = this.members.find((x) => x.cid === msg.to && x.ws);
        if (to) this.send(to, { t: 'rtc', from: m.cid, data: msg.data });
        return;
      }
      case 'relay': // to'g'ridan-to'g'ri ulana olmagan do'stlarga ovoz server orqali boradi
        m.relay = Array.isArray(msg.to) ? msg.to.slice(0, 9) : [];
        return;
      case 'leave':
        // o'yinda qatnashayotganning o'rni qoladi (bot o'ynaydi), tomoshabin esa butunlay chiqadi
        if (this.game && this.game.phase !== 'gameEnd' && !m.pending) { m.left = true; m.ws.close(4000); return; }
        this.remove(m.id);
        this.push([]);
        return this.schedule();
    }
  }

  audio(m, buf) {
    if (!m.mic || !m.relay?.length) return;
    const out = Buffer.allocUnsafe(buf.length + 1);
    out[0] = m.num;
    buf.copy(out, 1);
    for (const x of this.members)
      if (x.ws && x !== m && m.relay.includes(x.cid) && x.ws.bufferedAmount < 32_000) x.ws.send(out, { binary: true });
  }

  start(err) {
    if (this.game && this.game.phase !== 'gameEnd') return;
    for (const m of [...this.members]) if (!m.bot && !m.ws) this.remove(m.id);
    if (this.members.length < this.G.meta.minPlayers) return err('Kamida 2 kishi kerak');
    for (const m of this.members) m.pending = false;
    this.chat = [];
    this.game = this.G.createGame(this.members.map((m) => m.id), this.options, () => crypto.randomInt(2 ** 32) / 2 ** 32, this.members);
    this.after(this.G.startRound(this.game));
  }

  nextRound() {
    this.chat = [];
    for (const m of this.members) if (m.pending && m.ws) { this.G.addPlayer(this.game, m.id); m.pending = false; }
    this.after(this.G.startRound(this.game));
  }

  after(events) {
    this.push(events);
    this.schedule(events);
  }

  /** Navbatdagi avtomatik ishni rejalashtiradi: bot, vaqt tugashi, keyingi raund */
  schedule(events) {
    clearTimeout(this.timer);
    if (this.G.meta.realtime) return this.run();
    clearInterval(this.loop); this.loop = null;
    const g = this.game;
    const fresh = events !== undefined;
    if (!g || !this.online.length) return;
    if (g.phase === 'roundEnd') {
      if (fresh || !this.deadline) this.deadline = Date.now() + NEXT_ROUND_MS;
      this.timer = setTimeout(() => this.nextRound(), Math.max(0, this.deadline - Date.now()));
      return;
    }
    const cur = this.G.current(g);
    if (!cur) return;
    const m = this.members.find((x) => x.id === cur.id);
    const dealt = events?.some((e) => e.t === 'deal') ? 2600 : 0;
    let wait;
    if (!m || m.bot) wait = dealt + 1500 + crypto.randomInt(1300);
    else if (!m.ws) wait = Math.max(1500, (m.awaySince ?? 0) + AWAY_MS - Date.now());
    else if (this.options.turnTime) wait = Math.max(500, (this.deadline ?? 0) - Date.now());
    else return;
    this.timer = setTimeout(() => {
      let a = this.G.autoMove(g, cur.id);
      // onlayn odam o'rniga mast yoki rang tanlanmaydi: dama va qora karta qo'lida qoladi
      if (m?.ws && (a.suit || g.chain)) a = { t: g.drawn || g.chain ? 'pass' : 'draw' };
      const r = this.G.act(g, cur.id, a);
      if (r.error) return;
      // vaqti tugagan odamning shu navbati tezda yakunlanadi, yangi navbatiga esa to'liq vaqt beriladi
      const same = this.G.current(g)?.id === cur.id && (g.drawn || g.chain || g.cover || g.table?.some((x) => !x.d));
      this.push(r.events, same ? 1400 : undefined);
      this.schedule(r.events);
    }, wait);
  }

  /** Real vaqtli o'yin soati: hech kim ulanmagan yoki o'yin tugagan bo'lsa to'xtaydi */
  run() {
    if (this.game?.phase !== 'play' || !this.online.length) { clearInterval(this.loop); this.loop = null; return; }
    if (this.loop) return;
    let last = performance.now();
    this.loop = setInterval(() => {
      const g = this.game, now = performance.now(), dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      if (g.paused) return;
      const over = this.G.tick(g, dt, (id) => this.members.some((x) => x.id === id && x.ws));
      if (g.startIn <= 0) {
        const s = JSON.stringify(this.G.snapshot(g));
        for (const m of this.online) if (m.ws.readyState === 1 && m.ws.bufferedAmount < 16_000) m.ws.send(s); // aloqasi sekin bo'lsa eski holatlar navbatda yig'ilmasin
      }
      if (over) { this.push([{ t: 'gameEnd' }]); this.run(); }
    }, TICK_MS);
  }

  /** ms: navbatga beriladigan vaqt, aytilmasa sozlamadagisi */
  push(events, ms = this.options.turnTime * 1000) {
    const g = this.game;
    if (this.G.meta.realtime) this.deadline = null;
    else if (events.length && g?.phase === 'play') {
      if (!events.every((e) => SIDE.includes(e.t)))
        this.deadline = this.options.turnTime ? Date.now() + ms + (events.some((e) => e.t === 'deal') ? 2600 : 0) : null;
    } else if (events.some((e) => e.t === 'roundEnd')) this.deadline = Date.now() + NEXT_ROUND_MS;
    this.seq++;
    for (const m of this.online) this.send(m, this.state(m, events));
  }

  state(m, events) {
    return {
      t: 'state', kind: this.G.meta.id, seq: this.seq, code: this.code, host: this.host, options: this.options, max: this.G.meta.maxPlayers,
      left: this.deadline ? Math.max(0, this.deadline - Date.now()) : null,
      members: this.members.map((x) => ({
        id: x.id, name: x.name, avatar: x.avatar, bot: !!x.bot, online: x.bot || !!x.ws,
        mic: !!x.mic, cid: x.ws ? x.cid : null, num: x.num ?? 0, pending: !!x.pending, car: x.car,
      })),
      game: this.game ? this.G.view(this.game, m.id) : null,
      events,
    };
  }

  /** Admin sahifasi uchun: kartalar va tokenlarsiz */
  summary() {
    return {
      code: this.code, game: this.G.meta.id, phase: this.game?.phase ?? null, round: this.game?.round ?? 0, age: Date.now() - this.createdAt,
      members: this.members.map((m) => ({ id: m.id, name: m.name, avatar: m.avatar, bot: !!m.bot, online: !!m.ws, left: !!m.left, pending: !!m.pending, host: m.id === this.host })),
    };
  }

  all(msg) { for (const m of this.online) this.send(m, msg); }
  send(m, msg) { if (m.ws?.readyState === 1) m.ws.send(JSON.stringify(msg)); }
  dispose() { clearInterval(this.loop); clearTimeout(this.timer); clearTimeout(this.closeTimer); }
}
