import '@fontsource-variable/onest';
import './style.css';
import type { RaceView } from './race/race';
import { Net, type Ev, type Game, type Pair, type State } from './net';
import { Stage } from './stage';
import { Voice } from './voice';
import { Hand } from './hand';
import { Chat } from './chat';
import { preload } from './character';
import { cardEl, cardName, colorChip, h, icon, isUno, rankOf, suitIcon, UNO_COLOR } from './dom';
import { muted, setMuted, sfx, unlock } from './sound';

const $ = (id: string) => document.getElementById(id)!;
const ui = $('ui'), plates = $('plates'), modal = $('modal'), toastEl = $('toast');
const AVATARS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'f1', 'f2', 'f3', 'f4'];
const PHRASES = ['Menda yo‘q', 'Tezroq bo‘l!', 'Zo‘r yurding', 'Voy-bo‘y!', 'Omad keldi', 'Uzr, do‘stim', '😂', '👏', '😡', '😎'];

const TEST = location.hash === '#sinov'; // xonaga kirilgach manzildan o'chib ketadi
const store = {
  get: (k: string) => { try { return localStorage.getItem('108.' + k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem('108.' + k, v); } catch { /* xususiy rejim */ } },
};
const me = { id: '', cid: '', name: store.get('name') ?? '', avatar: store.get('avatar') ?? AVATARS[Math.floor(Math.random() * AVATARS.length)] };
let st: State | null = null;
let linked = true;
const uno = () => st?.kind === 'uno', durak = () => st?.kind === 'durak';
const TITLE: Record<string, string> = { 108: '108', uno: 'UNO', durak: 'Durak', race: 'Neon poyga' };
let pick = Object.hasOwn(TITLE, store.get('game') ?? '') ? store.get('game')! : '108'; // yangi xona qaysi o‘yin bilan ochiladi
let roomCode = (location.pathname.match(/^\/([A-Za-z]{4})$/)?.[1] ?? '').toUpperCase();

unlock();
const stage = new Stage($('gl') as HTMLCanvasElement);
const hand = new Hand();
const net = new Net({
  welcome(m) {
    me.id = chat.me = m.you; me.cid = m.cid; roomCode = m.code;
    store.set('token.' + m.code, m.token);
    if (location.pathname !== '/' + m.code) history.replaceState(null, '', '/' + m.code);
    keepAwake();
  },
  state: onState,
  snap: (m) => view?.snap(m),
  error(e) { toast(e, true); sfx.bad(); },
  refused(e, gone) { st = null; if (voice.on) void voice.toggle(); if (gone) { roomCode = ''; history.replaceState(null, '', '/'); } showHome(); toast(e, true); },
  chat(m) {
    chat.add(m); if (m.id !== me.id) { sfx.msg(); if (document.body.classList.contains('driving')) toast(`${m.name}: ${m.text}`); }
    const c = stage.character(m.id), n = PHRASES.indexOf(m.text);
    if (c && [2, 4, 6, 7, 9].includes(n)) c.smile = 1;
    if (n === 3 || n === 5) c?.gesture('shrug');
  },
  chats: (list) => chat.reset(list),
  rtc: (from, data) => void voice.signal(from, data),
  audio: (b) => voice.packet(b),
  link(up) { linked = up; document.body.classList.toggle('offline', !up); if (!up) toast('Aloqa uzildi, qayta ulanmoqda…', true); },
  kicked(removed) {
    st = null; if (voice.on) void voice.toggle();
    if (removed) { store.set('token.' + roomCode, ''); roomCode = ''; history.replaceState(null, '', '/'); }
    showHome(); toast(removed ? 'Sizni xonadan chiqarishdi' : 'Siz bu xonaga boshqa qurilmadan kirdingiz', true);
  },
});
const chat = new Chat(PHRASES, (text) => net.send({ t: 'chat', text }));
const voice = new Voice((m) => net.send(m), (b) => net.bin(b));
voice.onChange = () => renderMic();
const known = new Map<string, string>(); // xonadan ketganlarning ismi natijalarda kerak bo'ladi
const name = (id?: string | null) => (id === me.id ? 'Siz' : known.get(id ?? '') ?? '…');

// ---------- umumiy ----------
let toastT = 0;
function toast(text: string, strong = false) {
  toastEl.textContent = text; toastEl.className = 'show' + (strong ? ' strong' : '');
  clearTimeout(toastT); toastT = window.setTimeout(() => (toastEl.className = ''), strong ? 4200 : 2600);
}
async function keepAwake() { try { await navigator.wakeLock?.request('screen'); } catch { /* shart emas */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && st) keepAwake(); });
// Oynani ochgan bosishning o'zi oyna ichidagi tugmaga ham tushib qolmasin (dama masti, UNO rangi):
// faqat oyna ochilgandan keyin boshlangan bosish hisobga olinadi. detail 0: klaviatura
let opened = 0, armed = false;
modal.addEventListener('pointerdown', () => { armed = performance.now() - opened > (modal.querySelector('.suits') ? 350 : 0); }, true);
modal.addEventListener('click', (e) => { if (!armed && e.detail) { e.stopPropagation(); e.preventDefault(); } }, true);
function openModal(cls: string, ...kids: (Node | null | false)[]) {
  if (cls !== 'result') chat.close();
  modal.replaceChildren(h('div.backdrop', { onclick: () => modal.dataset.lock !== '1' && closeModal() }), h('div.sheet', { class: cls, role: 'dialog', 'aria-modal': 'true' }, ...kids));
  modal.classList.add('open'); modal.dataset.lock = ''; opened = performance.now(); armed = false;
}
function closeModal() { modal.classList.remove('open'); modal.replaceChildren(); resultShown = ''; }
const head = (t: string) => h('div.mhead', {}, h('h2', {}, t), h('button.icon', { 'aria-label': 'Yopish', onclick: closeModal }, icon('close')));
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (chat.opened) chat.close(); else if (modal.dataset.lock !== '1') closeModal(); });

const measure = () => {
  const p = ui.querySelector<HTMLElement>('[data-cover]');
  if (p && view) view.cover(p.getBoundingClientRect());
  if (!p) return stage.setBottom(0);
  chat.above(innerHeight - (p.querySelector('.bar3') ?? p).getBoundingClientRect().top);
  const r = p.getBoundingClientRect(), wide = innerWidth > 820 && p.dataset.cover === 'sheet';
  stage.setBottom(wide ? 0 : Math.min(0.62, (innerHeight - r.top) / innerHeight));
};
new ResizeObserver(measure).observe(ui);
function mount(...n: Node[]) { ui.replaceChildren(...n); requestAnimationFrame(measure); }

async function share() {
  const url = `${location.origin}/${roomCode}`;
  try {
    if (navigator.share) { await navigator.share({ title: TITLE[st?.kind ?? '108'], text: racing() ? 'Mashinangni tanla, poyga qilamiz!' : `Stolga o‘tir, ${TITLE[st?.kind ?? '108']} o‘ynaymiz!`, url }); return; }
    await navigator.clipboard.writeText(url); toast('Havola nusxalandi');
  } catch (e) { if ((e as Error).name !== 'AbortError') toast(url, true); }
}

// ---------- poyga ----------
let view: RaceView | null = null, viewing: Promise<unknown> | null = null, stateAt = 0;
const racing = () => st?.kind === 'race';
/** Poyga xonasi: sahna alohida bo'lakda yuklanadi, xona paneli esa o'sha-o'sha */
function raceState(s: State) {
  voice.sync(s.members, me.id, me.cid);
  plates.replaceChildren(); plateMap.clear();
  if (s.events.some((e) => e.t === 'race') || (!s.game && !lobbyUi)) closeModal();
  if (view) view.state(s, stateAt);
  else viewing ??= import('./race/race').then(({ openRace }) => {
    if (!racing()) return;
    stage.sleep(true); document.body.classList.add('racing');
    view = openRace({ send: (m) => net.send(m), me: () => me.id, menu, mic: () => micBtn(), chat: () => chat.button() });
    if (TEST) Object.assign(window, { race: view });
    view.state(st!, stateAt);
    if (!st!.game) renderLobby(st!);
    renderMic();
  }).catch((e) => { console.error(e); closeRace(); toast('Poygani ochib bo‘lmadi. Internetni tekshirib, qayta urinib ko‘ring', true); }).finally(() => { viewing = null; });
  if (s.game) { lobbyUi = null; ui.replaceChildren(); chat.show(true); chat.above(0); } else renderLobby(s);
  renderMic();
  const gone = s.events.find((e) => e.t === 'kicked');
  if (gone && gone.id !== me.id) toast(`${name(gone.id)} xonadan chiqarildi`);
}
function closeRace() { view?.close(); view = null; if (document.body.classList.contains('racing')) { document.body.classList.remove('racing'); stage.sleep(false); } }

// ---------- bosh sahifa ----------
function showHome() {
  closeRace();
  plates.replaceChildren(); plateMap.clear(); closeModal(); chat.show(false); gameUi = null; lobbyUi = null;
  const preview = () => { stage.focus = null; stage.setTable(null, 0, 0); stage.setBout([], null, 0); stage.setSeats([{ id: 'preview', avatar: me.avatar }], 'x'); };
  preview();
  const inp = h('input.field', { value: me.name, maxLength: 16, placeholder: 'Ismingiz', autocomplete: 'nickname', 'aria-label': 'Ismingiz', enterkeyhint: 'go' }) as HTMLInputElement;
  const go = (code: string) => {
    me.name = inp.value.trim();
    if (!me.name) { inp.focus(); toast('Avval ismingizni yozing', true); return; }
    store.set('name', me.name); store.set('avatar', me.avatar);
    toast('Ulanmoqda…');
    net.connect({ name: me.name, avatar: me.avatar, game: pick, code: code || undefined, token: code ? store.get('token.' + code) : undefined });
  };
  const open = h('button.btn.main', { onclick: () => go('') });
  const games = h('div.games', { role: 'radiogroup', 'aria-label': 'O‘yin' }, [['108', '108', ['S8', 'HA']], ['uno', 'UNO', ['R71', 'WF1']], ['durak', 'Durak', ['S6', 'HK']], ['race', 'Poyga', []]].map(([id, t, cards]) =>
    h('button.game', { role: 'radio', 'data-id': id, onclick: () => choose(id as string) }, h('span.fan', { 'aria-hidden': 'true' }, id === 'race' ? h('img', { src: '/mashina.webp', alt: '', width: 264, height: 115 }) : (cards as string[]).map((c) => cardEl(c, 'i'))), h('b', {}, t as string))));
  const choose = (id: string) => {
    pick = id; store.set('game', id);
    games.querySelectorAll<HTMLElement>('.game').forEach((x) => x.setAttribute('aria-checked', String(x.dataset.id === id)));
    open.textContent = id === 'race' ? 'Poyga xonasini ochish' : `${TITLE[id]} xonasini ochish`;
  };
  choose(pick);
  const strip = h('div.avatars', { role: 'radiogroup', 'aria-label': 'Personaj' }, AVATARS.map((a) =>
    h('button.av', { role: 'radio', 'aria-checked': String(a === me.avatar), 'aria-label': `Personaj ${AVATARS.indexOf(a) + 1}`, onclick: (e: Event) => {
      me.avatar = a; strip.querySelectorAll('.av').forEach((x) => x.setAttribute('aria-checked', String(x === e.currentTarget))); preview();
    } }, h('img', { src: `/faces/${a}.webp`, alt: '', width: 64, height: 64 }))));
  const code = h('input.field.code', { maxLength: 4, placeholder: 'KOD', 'aria-label': 'Xona kodi', autocapitalize: 'characters', autocomplete: 'off', spellcheck: false }) as HTMLInputElement;
  code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); });
  const join = () => (code.value.length === 4 ? go(code.value) : (code.focus(), toast('Do‘stingiz bergan 4 harfli kodni yozing', true)));
  code.addEventListener('keydown', (e) => e.key === 'Enter' && join());
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && roomCode && go(roomCode));
  mount(h('div.panel.home', { 'data-cover': 'sheet' },
    h('div.brand', {}, h('h1', {}, '108, UNO', h('small', {}, ' va '), 'Durak'), h('p', {}, roomCode ? `${roomCode} xonasiga taklif qilindingiz` : 'Do‘stlar bilan bir stol atrofida')),
    !roomCode && games, inp, strip,
    roomCode
      ? h('div.row', {}, h('button.btn.main', { onclick: () => go(roomCode) }, 'Stolga o‘tirish'), h('button.btn', { onclick: () => { roomCode = ''; history.replaceState(null, '', '/'); showHome(); } }, 'Boshqa xona'))
      : [open, h('div.row', {}, code, h('button.btn', { onclick: join }, 'Kodga kirish'))],
  ));
  requestAnimationFrame(() => { const a = strip.querySelector<HTMLElement>('[aria-checked=true]'); if (a) strip.scrollLeft = a.offsetLeft - strip.clientWidth / 2 + 32; });
}

// ---------- ism yorliqlari ----------
type Plate = { el: HTMLElement; count: HTMLElement; bar: HTMLElement; bub: HTMLElement; w: number };
const plateMap = new Map<string, Plate>();
stage.onPlates = (list) => {
  const W = innerWidth, top = innerHeight < 460 ? 58 : list.length > 3 ? 126 : 104, done: { x: number; y: number; w: number }[] = [];
  // o'rtadagilar avval joylashadi, ustma-ust tushgani bir qator tepaga chiqadi
  for (const o of [...list].sort((a, b) => Math.abs(a.x - W / 2) - Math.abs(b.x - W / 2))) {
    const p = plateMap.get(o.id); if (!p) continue;
    const w = p.w || 90, x = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, o.x));
    let y = Math.max(top, o.y);
    for (const d of done) if (Math.abs(d.x - x) < (d.w + w) / 2 + 4 && Math.abs(d.y - y) < 34) y = d.y - 36 < top - 36 ? d.y + 36 : d.y - 36;
    done.push({ x, y, w });
    p.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-100%)`;
    p.el.style.opacity = o.visible ? '1' : '0';
  }
};
function renderPlates(s: State) {
  const ids = s.members.filter((m) => m.id !== me.id);
  for (const [id, p] of plateMap) if (!ids.some((m) => m.id === id)) { p.el.remove(); plateMap.delete(id); }
  for (const m of ids) {
    let p = plateMap.get(m.id);
    if (!p) {
      const count = h('span.cnt'), bar = h('i.bar'), bub = h('div.bubble');
      p = { el: h('div.plate', {}, bub, h('div.pin', {}, h('span.nm'), count, bar)), count, bar, bub, w: 90 };
      plateMap.set(m.id, p); plates.append(p.el);
    }
    const gp = s.game?.players.find((x) => x.id === m.id), playing = !!gp && s.game?.phase === 'play';
    const nm = p.el.querySelector('.nm')!;
    nm.replaceChildren(m.name, ...(m.mic ? [icon('mic')] : []));
    p.count.textContent = gp && !gp.out && playing ? (gp.place ? '✓' : String(gp.count)) : '';
    p.count.classList.toggle('last', gp?.count === 1);
    p.el.classList.toggle('turn', s.game?.turn === m.id);
    p.el.classList.toggle('gone', !m.online || !!gp?.out || (playing && !!gp?.place));
    p.el.title = !m.online ? 'Aloqada emas' : '';
    p.w = p.el.offsetWidth;
  }
}
function bubble(id: string, text: string) {
  const b = id === me.id ? gameUi?.bub ?? lobbyUi?.bub : plateMap.get(id)?.bub;
  if (!b) return;
  b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}
let barAnim: Animation[] = [];
function runTimer(s: State) {
  barAnim.forEach((a) => a.cancel()); barAnim = [];
  const total = s.options.turnTime * 1000;
  if (s.game?.phase !== 'play' || s.left == null || !total) return;
  const el = s.game.turn === me.id ? gameUi?.bar : plateMap.get(s.game.turn!)?.bar;
  if (!el || s.members.find((m) => m.id === s.game!.turn)?.bot) return;
  barAnim.push(el.animate([{ transform: `scaleX(${Math.min(1, s.left / total)})` }, { transform: 'scaleX(0)' }], { duration: s.left, fill: 'both' }));
}

// ---------- xona (o'yindan oldin) ----------
let lobbyUi: { root: HTMLElement; bub: HTMLElement } | null = null;
function renderLobby(s: State) {
  gameUi = null; chat.show(true);
  const host = s.host === me.id, o = s.options;
  const set = (x: object) => net.send({ t: 'options', options: x });
  const seg = <T,>(label: string, val: T, opts: [T, string][], key: string) => h('div.opt', {}, h('span', {}, label), h('div.seg', { role: 'group', 'aria-label': label }, opts.map(([v, t]) => h('button', { disabled: !host, 'aria-pressed': String(v === val), onclick: () => (key === 'kind' ? net.send({ t: 'game', id: v }) : set({ [key]: v })) }, t))));
  const bub = h('div.bubble.mine');
  const openOpts = lobbyUi?.root.querySelector('details')?.open;
  const scroll = lobbyUi?.root.scrollTop ?? 0, side = lobbyUi?.root.querySelector('.roads')?.scrollLeft;
  const root = h('div.panel.lobby', { 'data-cover': 'sheet' }, bub,
    h('div.coderow', {}, h('div', {}, h('small', {}, 'Xona kodi'), h('strong', {}, s.code)), h('button.btn', { onclick: share }, icon('share'), 'Do‘stlarni chaqirish')),
    seg('O‘yin', s.kind, [['108', '108'], ['uno', 'UNO'], ['durak', 'Durak'], ['race', 'Poyga']], 'kind'),
    racing() && view?.picker(),
    racing() && seg(host ? 'Necha aylana' : 'Necha aylana (xona egasi tanlaydi)', o.laps, [[1, '1'], [2, '2'], [3, '3'], [5, '5'], [7, '7']], 'laps'),
    racing() && view?.roads(o.track ?? 'shahar', host ? (track) => set({ track }) : null),
    h('ul.people', {}, s.members.map((m) => h('li', { class: m.online ? '' : 'gone' },
      h('img', { src: `/faces/${m.avatar}.webp`, alt: '', width: 40, height: 40 }),
      h('span', {}, m.name, m.id === me.id && h('em', {}, 'siz'), m.id === s.host && h('em', {}, 'xona egasi'), m.bot && h('em', {}, 'bot'), !m.online && h('em', {}, 'aloqada emas')),
      m.mic && icon('mic'),
      host && m.id !== me.id && h('button.icon', { 'aria-label': `${m.name}ni chiqarish`, onclick: () => net.send({ t: 'kick', id: m.id }) }, icon('close')))),
      host && !racing() && s.members.length < s.max && h('li', {}, h('button.addbot', { onclick: () => net.send({ t: 'bot' }) }, 'Bot qo‘shish'))),
    h('details', { open: !!openOpts, ontoggle: measure }, h('summary', {}, 'O‘yin sozlamalari'),
      ...(racing() ? [
        seg('Kuchlar va o‘qlar', o.powers, [[false, 'yo‘q'], [true, 'ha']], 'powers'),
        seg('Bo‘sh joylarga botlar', o.fill, [[false, 'yo‘q'], [true, 'ha']], 'fill')] : s.kind === 'durak' ? [
        seg('Necha marta durak bo‘lguncha', o.target, [[1, '1'], [3, '3'], [5, '5']], 'target'),
        seg('Hujumni keyingiga o‘tkazish', o.transfer, [[false, 'yo‘q'], [true, 'ha']], 'transfer')] : s.kind === 'uno' ? [
        seg('Boshida beriladigan karta', o.handSize, [[5, '5'], [7, '7'], [10, '10']], 'handSize'),
        seg('Necha ochkogacha', o.target, [[0, '1 raund'], [200, '200'], [500, '500']], 'target'),
        seg('+2 va +4 ni o‘tkazish', o.stacking, [[false, 'yo‘q'], [true, 'ha']], 'stacking'),
        seg('+4 qachon tushadi', o.strictFour, [[true, 'rang yo‘qda'], [false, 'doim']], 'strictFour')] : [
      seg('Boshida beriladigan karta', o.handSize, [[4, '4'], [5, '5'], [6, '6']], 'handSize'),
      seg('6 va 7 dan olgan odam navbati', o.penaltySkips, [[true, 'o‘tadi'], [false, 'qoladi']], 'penaltySkips'),
      seg('Qarg‘a qiroli 4 ta oldiradi', o.kingOfSpades, [[false, 'yo‘q'], [true, 'ha']], 'kingOfSpades')]),
      !racing() && seg('O‘ylash vaqti', o.turnTime, [[30, '30 s'], [45, '45 s'], [90, '90 s'], [0, 'cheksiz']], 'turnTime')),
    h('div.row', {}, micBtn(true), chat.button(),
      host ? h('button.btn.main', { disabled: !racing() && s.members.length < 2, onclick: () => net.send({ t: 'start' }) }, racing() ? 'Poygani boshlash' : s.members.length < 2 ? 'Yana odam kerak' : 'O‘yinni boshlash')
        : h('p.wait', {}, `${name(s.host)} ${racing() ? 'poygani' : 'o‘yinni'} boshlashini kutyapmiz`)));
  lobbyUi = { root, bub };
  mount(topbar(), root);
  root.scrollTop = scroll;
  const roads = root.querySelector<HTMLElement>('.roads'), chosen = roads?.querySelector<HTMLElement>('[aria-checked=true]');
  if (roads && chosen) roads.scrollLeft = side ?? chosen.offsetLeft - roads.clientWidth / 2 + chosen.offsetWidth / 2;
}

const topbar = () => h('div.topbar', {}, h('button.icon', { 'aria-label': 'Menyu', onclick: menu }, icon('menu')), h('span.code', {}, roomCode, h('span.dir')),
  h('button.icon', { 'aria-label': 'Ochkolar', class: st?.game ? '' : 'hide', onclick: scores }, icon('list')));

function micBtn(label = false) {
  return h('button.mic', { 'data-label': label ? '1' : '', onclick: async () => { try { await voice.toggle(); } catch (e) { toast((e as Error).message, true); } } });
}
function renderMic() {
  for (const b of document.querySelectorAll<HTMLElement>('button.mic')) {
    b.classList.toggle('on', voice.on);
    b.setAttribute('aria-pressed', String(voice.on)); b.setAttribute('aria-label', voice.on ? 'Mikrofonni o‘chirish' : 'Mikrofonni yoqish');
    b.replaceChildren(icon(voice.on ? 'mic' : 'micoff'), ...(b.dataset.label ? [voice.on ? 'Yoniq' : 'Mikrofon'] : []));
  }
}

/** Xona egasi uchun: odam yoki botni o'yin paytida ham chiqarish. Birinchi bosish so'raydi, ikkinchisi chiqaradi */
let sure = '';
function people() {
  const s = st; if (!s) return;
  if (s.host !== me.id) return closeModal();
  const others = s.members.filter((m) => m.id !== me.id);
  openModal('kick', head('O‘yinchilar'), others.length ? h('ul.people.list', {}, others.map((m) => h('li', {},
    h('img', { src: `/faces/${m.avatar}.webp`, alt: '', width: 40, height: 40 }),
    h('span', {}, m.name, h('em', {}, m.bot ? 'bot' : m.online ? 'onlayn' : 'aloqada emas, o‘rniga bot o‘ynaydi')),
    h('button.btn.out', { class: sure === m.id ? 'main' : 'danger', 'aria-label': `${m.name}ni chiqarish`, onclick: () => {
      if (sure === m.id) { sure = ''; net.send({ t: 'kick', id: m.id }); } else { sure = m.id; people(); }
    } }, sure === m.id ? 'Rostdanmi?' : 'Chiqarish')))) : h('p.note', {}, 'Xonada sizdan boshqa hech kim yo‘q'));
}

function menu() {
  const snd = h('button.btn.wide', { onclick: () => { setMuted(!muted); label(); } });
  const label = () => snd.replaceChildren(icon(muted ? 'mute' : 'sound'), muted ? 'Tovush o‘chiq' : 'Tovush yoniq');
  label();
  openModal('', head('Menyu'), h('div.stack', {},
    h('button.btn.wide', { onclick: () => { closeModal(); void share(); } }, icon('share'), `Do‘st chaqirish (${roomCode})`), snd,
    st?.host === me.id && h('button.btn.wide', { onclick: () => { sure = ''; people(); } }, icon('people'), 'O‘yinchilarni chiqarish'),
    st?.host === me.id && racing() && st.game && h('button.btn.wide', { onclick: () => { closeModal(); net.send({ t: 'lobby' }); } }, icon('left'), 'Poygani to‘xtatish'),
    h('button.btn.wide', { onclick: rules }, icon('list'), 'Qoidalar'),
    h('button.btn.wide.danger', { onclick: () => { net.leave(); if (voice.on) void voice.toggle(); st = null; roomCode = ''; history.replaceState(null, '', '/'); showHome(); } }, icon('close'), 'Xonadan chiqish')));
}
function rules() {
  const o = st?.options;
  const r = (t: string, d: string) => h('div.rule', {}, h('b', {}, t), h('span', {}, d));
  if (racing()) return openModal('', head('Poyga qoidalari'), h('div.rules', {},
    h('p', {}, 'Gaz o‘zi bosiladi, siz faqat burasiz va kerak joyda tormoz berasiz. Belgilangan aylanani birinchi tugatgan yutadi.'),
    r('Boshqaruv', 'Telefonda ekrandagi tugmalar. Kompyuterda strelkalar yoki A/D, tormoz: pastga yoki probel, kuchlar: 1, 2, 3 (Shift birinchisini ishlatadi), tashlab yuborish: Z, X, C'),
    o?.powers === false ? null : r('Uchta joy', 'Bir vaqtda 3 ta kuch olib yurasiz, xohlaganingizni bosib ishlatasiz. Kerakmasini yonidagi × bilan tashlab, joy bo‘shatasiz'),
    o?.powers === false ? null : r('Qutilar', 'Yo‘ldagi sariq qutiga kirsangiz bitta kuch yoki o‘q olasiz. Yangisini olish uchun avval qo‘lingizdagisini ishlating'),
    o?.powers === false ? null : r('Nitro', '2 soniya tezlashasiz'), o?.powers === false ? null : r('Qalqon', '5 soniya turadi, bitta zarba yoki o‘qni to‘sadi'),
    o?.powers === false ? null : r('Zarba', 'Oldingizdagi eng yaqin mashinani (90 metrgacha) aylantirib sekinlatadi'),
    ...(o?.powers === false ? [] : [r('Raketa', 'Oldingizdagi eng yaqin raqibni (160 metrgacha) orqasidan quvib uradi'), r('Oldinga', 'To‘g‘riga uchadi, raqib bilan bir chiziqda turib oting'),
      r('Orqaga', 'Orqangizdan kelayotganni uradi'), r('Uch o‘q', 'Uchtasi yoyilib oldinga uchadi, devordan qaytadi'), r('Shar', 'Birinchi o‘rindagini quvadi, yo‘lidagi hammani urib ketadi. Faqat orqada qolganlarga tushadi'),
      h('p', {}, 'O‘q tekkan mashina aylanib sekinlaydi, keyin 3 soniya unga boshqasi ta’sir qilmaydi. «Orqangizda o‘q» yozuvi chiqsa va qalqoningiz bo‘lsa, shu payt yoqing. Katta sharni esa orqaga otiladigan o‘q bilan urib tushirsa bo‘ladi.')]),
    h('p', {}, 'Aloqangiz uzilsa mashinangizni bot haydab turadi, qaytsangiz rul yana sizda. Birinchi odam marraga kelgach, qolganlar 40 soniya kutiladi.')));
  if (uno()) return openModal('', head('UNO qoidalari'), h('div.rules', {},
    h('p', {}, 'Stoldagi kartaning rangiga yoki raqamiga (belgisiga) mos karta tashlang. Mosi bo‘lmasa kolodadan bitta oling: u tushsa tashlashingiz mumkin, tushmasa navbat o‘tadi.'),
    r('Ketma-ket', 'Raqami yoki belgisi bir xil kartalaringizni bitta navbatda ustma-ust tashlaysiz, masalan ko‘k 5 va qizil 5. Istamasangiz «Bo‘ldi» ni bosing. Ta’siri qo‘shiladi: ikkita +2 keyingi odamga +4, ikkita +4 esa +8 bo‘ladi, ikkita taqiq ikki kishini o‘tkazadi, ikkita yo‘nalish ikki marta buriladi. Taqiq yoki yo‘nalishdan keyin navbat o‘zingizga qaytsa, ustini faqat bitta karta bilan yopasiz'),
    r('Taqiq', 'Keyingi odam navbatini yo‘qotadi'), r('Yo‘nalish', 'O‘yin teskari tomonga aylanadi. Ikki kishida raqib navbatini yo‘qotadi'),
    r('+2', 'Keyingi odam 2 ta oladi va navbati o‘tadi'), r('Rang', 'Istalgan kartaga tushadi, rangni siz tanlaysiz'),
    r('+4', `Rangni siz tanlaysiz, keyingi odam 4 ta oladi va navbati o‘tadi. ${o?.strictFour === false ? 'Istalgan payt tushadi' : 'Faqat qo‘lingizda stoldagi rang bo‘lmasa tushadi'}`),
    o?.stacking === false ? null : r('O‘tkazish', '+2 ga +2 yoki +4, +4 ga faqat +4 tashlab keyingi odamga o‘tkazasiz. Sonlar qo‘shiladi, qaytarolmagan odam hammasini oladi'),
    r('UNO!', 'Bitta kartangiz qolayotganda «UNO!» tugmasini bosing. Keyingi odam yurguncha aytmasangiz, boshqalar sizni tutadi va 2 ta olasiz'),
    h('p', {}, 'Kartasini birinchi tugatgan odam raundni yutadi va boshqalarning qo‘lidagi kartalar ochkosini oladi: raqamlar o‘zicha, taqiq, yo‘nalish va +2 20 tadan, qora kartalar 50 tadan.'),
    h('p', {}, o?.target ? `Birinchi bo‘lib ${o.target} ochko yig‘gan o‘yinni yutadi.` : 'O‘yin bitta raunddan iborat.')));
  if (durak()) return openModal('', head('Durak qoidalari'), h('div.rules', {},
    h('p', {}, '36 karta, har kimga 6 tadan. Koloda tagidagi ochiq karta masti kozir bo‘ladi, u boshqa hamma mastni yopadi. Birinchi bo‘lib eng kichik kozir egasi yuradi.'),
    r('Yopish', 'O‘sha mastdagi kattaroq karta yoki kozir bilan yopasiz. Kozirni faqat kattaroq kozir yopadi'),
    r('Qo‘shish', 'Stolda bor raqamdagi kartani istalgan paytda qo‘shasiz, navbat kutish shart emas. Bir yurishda ko‘pi bilan 6 ta karta'),
    r('Bo‘ldi', 'Boshqa qo‘shmaysiz. Hamma to‘xtasa va kartalar yopilgan bo‘lsa, ular bitoga ketadi, yopgan odam keyin o‘zi yuradi'),
    r('Olaman', 'Yopolmasangiz stoldagi hamma kartani olasiz va yurish navbatingiz o‘tadi'),
    o?.transfer ? r('O‘tkazish', 'Hali hech narsa yopmagan bo‘lsangiz, xuddi shu raqamdagi karta bilan hujumni keyingi odamga o‘tkazasiz') : null,
    h('p', {}, 'Yurishdan keyin hamma kolodadan 6 tagacha to‘ldiradi. Koloda tugagach kartasini tugatgan chiqadi, oxirida karta bilan qolgan odam durak.'),
    h('p', {}, o?.target === 1 ? 'O‘yin bitta raunddan iborat.' : `${o?.target} marta durak bo‘lgan odam o‘yinni yutqazadi.`)));
  openModal('', head('Qoidalar'), h('div.rules', {},
    h('p', {}, 'Stoldagi kartaning mastiga yoki raqamiga mos karta tashlang. Mos karta bo‘lmasa kolodadan bitta oling, u ham mos kelmasa «Menda yo‘q» deb o‘tkazing.'),
    r('6', 'Keyingi odam 1 ta oladi'), r('7', 'Keyingi odam 2 ta oladi'),
    o?.kingOfSpades === false ? null : r('♠ Qirol', 'Keyingi odam 4 ta oladi'),
    r('O‘tkazish', `Sizga 6, 7${o?.kingOfSpades === false ? '' : ' yoki ♠ qirol'} tushsa, masti yoki raqami mos shunday kartangizni ustiga tashlab, keyingi odamga o‘tkazasiz. Sonlar qo‘shilib boradi, qaytarolmagan odam hammasini oladi${o?.penaltySkips === false ? '' : ' va navbati o‘tadi'}`),
    r('8', 'O‘zingiz ustini yopasiz. Yopolmasangiz yoki istamasangiz 1 ta olib o‘tkazasiz'),
    r('Dama', 'Istalgan kartaga tushadi, mastni siz buyurasiz'), r('Tuz', 'Keyingi odam o‘tkaziladi. Ikki kishi qolganda ustini yopasiz'),
    h('p', {}, 'Odam ko‘p bo‘lsa (7 kishidan) ikkita koloda aralashtiriladi, shunda bir xil kartalar ikkitadan bo‘ladi.'),
    h('p', {}, 'Karta tugasa, stoldagi oxirgisidan boshqa hammasi aralashtirilib yana kolodaga qo‘yiladi.'),
    h('p', {}, 'Kartasini tugatgan odam chiqadi, qolganlar davom etadi. Raund bitta odam qolganda tugaydi va faqat uning qo‘lidagi kartalar ochko bo‘ladi.'),
    h('p', {}, 'Ochko: tuz 11, o‘nlik 10, qirol 4, dama 3, valet 2, 6–8 o‘z raqamicha, 9 sanalmaydi. 108 dan oshgan chiqadi, roppa-rosa 108 bo‘lsa 0 ga tushadi.')));
}
function scores() {
  const g = st?.game; if (!g) return;
  if (uno()) {
    const max = g.target || Math.max(1, ...g.players.map((p) => p.score));
    return openModal('', head('Ochkolar'), h('ul.scores', {}, [...g.players].sort((a, b) => b.score - a.score).map((p) =>
      h('li', {}, h('span', {}, name(p.id)), h('i.meter', {}, h('i', { style: `width:${Math.min(100, (p.score / max) * 100)}%` })), h('b', {}, p.score)))), h('p.note', {}, `${g.round}-raund. ${g.target ? `Birinchi bo‘lib ${g.target} ochko yig‘gan yutadi.` : 'Bitta raundlik o‘yin.'}`));
  }
  if (durak()) return openModal('', head('Necha marta durak bo‘ldi'), h('ul.scores', {}, [...g.players].sort((a, b) => a.score - b.score).map((p) =>
    h('li', {}, h('span', {}, name(p.id)), h('i.meter', {}, h('i', { style: `width:${(p.score / (g.target || 1)) * 100}%` })), h('b', {}, p.score)))), h('p.note', {}, `${g.round}-raund. ${g.target} marta durak bo‘lgan yutqazadi.`));
  openModal('', head('Ochkolar'), h('ul.scores', {}, [...g.players].sort((a, b) => a.score - b.score).map((p) =>
    h('li', { class: p.out ? 'gone' : '' }, h('span', {}, name(p.id)), h('i.meter', {}, h('i', { style: `width:${Math.min(100, (p.score / 108) * 100)}%` })), h('b', {}, p.out ? 'chiqdi' : p.score)))), h('p.note', {}, `${g.round}-raund. 108 dan oshgan odam o‘yindan chiqadi.`));
}

// ---------- o'yin ----------
type GameUi = { root: HTMLElement; status: HTMLElement; sub: HTMLElement; act: HTMLButtonElement; bar: HTMLElement; bub: HTMLElement; suit: HTMLElement; plus: HTMLElement; pill: HTMLElement; call: HTMLElement; bout: HTMLElement };
let gameUi: GameUi | null = null;
let dealing = 0;
let unoWho: string | null = null, unoAt = 0; // kim «UNO» demadi va qachondan beri
function buildGame() {
  lobbyUi = null; chat.show(true);
  const status = h('b'), sub = h('small'), bar = h('i.bar'), bub = h('div.bubble.mine'), suit = h('div.order'), plus = h('div.plus', { role: 'status' });
  const act = h('button.btn.main.act', { onclick: () => action() }) as HTMLButtonElement;
  const pill = h('div.pill', {}, h('div.txt', {}, status, sub), act, bar);
  const call = h('button.btn.call', { hidden: true, onclick: () => { net.send({ t: 'act', a: { t: call.classList.contains('catch') ? 'catch' : 'uno' } }); call.hidden = true; } });
  const bout = h('div.bout', { role: 'group', 'aria-label': 'Stoldagi kartalar' });
  const root = h('div.table', { 'data-cover': 'game' }, bout, suit, plus, call, bub, h('div.bar3', {}, micBtn(), pill, chat.button()), hand.el);
  gameUi = { root, status, sub, act, bar, bub, suit, plus, pill, call, bout };
  mount(topbar(), root); renderMic();
}
function action() {
  const g = st?.game; if (!g || g.turn !== me.id) return;
  net.send({ t: 'act', a: { t: durak() ? (g.defender === me.id ? 'draw' : 'pass') : g.drawn || g.chain ? 'pass' : 'draw' } });
}
stage.onDeckTap = () => { const g = st?.game; if (g?.turn === me.id && !g.drawn && !g.chain && !durak()) action(); };
hand.onPlay = (card) => {
  if (durak()) {
    const on = st?.game?.targets?.[card] ?? [], go = (x?: string) => net.send({ t: 'act', a: { t: 'play', card, on: x } });
    if (on.length < 2) return go(on[0]);
    return openModal('suits', h('h2', {}, 'Qaysi kartani yopasiz?'), h('div.pick.beat', {}, on.map((x) => h('button', { 'aria-label': x === 'transfer' ? 'Keyingiga o‘tkazish' : cardName(x), onclick: () => { closeModal(); go(x); } }, x === 'transfer' ? 'O‘tkazish' : cardEl(x)))));
  }
  if (isUno(card)) {
    if (card[0] !== 'W') { net.send({ t: 'act', a: { t: 'play', card } }); return; }
    openModal('suits', h('h2', {}, 'Qaysi rang?'), h('div.pick.colors', {}, Object.entries(UNO_COLOR).map(([c, t]) => h(`button.${c}`, { onclick: () => { closeModal(); net.send({ t: 'act', a: { t: 'play', card, suit: c } }); } }, t))));
    return;
  }
  if (rankOf(card) !== 'Q') { net.send({ t: 'act', a: { t: 'play', card } }); return; }
  openModal('suits', h('h2', {}, 'Qaysi mast?'), h('div.pick', {}, ['S', 'H', 'D', 'C'].map((s) => h('button', { 'aria-label': s, onclick: () => { closeModal(); net.send({ t: 'act', a: { t: 'play', card, suit: s } }); } }, suitIcon(s)))));
};
hand.onBad = (card) => {
  const g = st?.game; if (!g || g.phase !== 'play') return;
  toast(g.turn !== me.id ? 'Navbatingizni kuting' : g.chain ? 'Endi faqat xuddi shunday kartani tashlay olasiz' : isUno(card) && g.drawn ? 'Faqat hozir olgan kartangizni tashlay olasiz' : isUno(card) && card[1] === 'F' && !g.pending ? 'Qo‘lingizda stoldagi rang bor, +4 tushmaydi' : `${cardName(card)} mos kelmaydi`); sfx.bad();
};

/** Durak: stoldagi juftliklar. 3D da telefonda o'qib bo'lmaydi, shuning uchun stol ustida HTML kartalar */
let boutUntil = 0; // yurish tugagach oxirgi holat shu vaqtgacha turadi
function renderBout(list: Pair[]) {
  const key = list.map((p) => p.a + (p.d ?? '-')).join(), el = gameUi!.bout;
  if (el.dataset.key === key) return;
  const had = el.dataset.key ?? '', put = (c: string) => { const x = cardEl(c); if (!had.includes(c)) x.classList.add('land'); return x; };
  el.dataset.key = key;
  el.replaceChildren(...list.map((p) => h('div.pair', { class: p.d ? '' : 'open' }, put(p.a), p.d && put(p.d))));
}
function renderGame(s: State, g: Game) {
  if (!gameUi) buildGame();
  document.body.classList.toggle('durak', s.kind === 'durak');
  if (performance.now() >= boutUntil) renderBout(g.table ?? []);
  const u = gameUi!, mine = g.turn === me.id, my = g.players.find((p) => p.id === me.id);
  const locked = performance.now() < dealing;
  hand.set(locked ? [] : g.hand, g.playable, mine || (durak() && g.playable.length > 0)); // Durakda navbatsiz ham qo'shsa bo'ladi
  if (locked) setTimeout(() => st && st.game && gameUi && renderGame(st, st.game), dealing - performance.now() + 20);
  hand.el.classList.toggle('mine', mine);
  u.pill.classList.toggle('mine', mine);
  u.act.hidden = !mine || locked;
  u.act.textContent = g.chain && mine ? 'Bo‘ldi' : g.pending ? `${g.pending} ta olish` : g.drawn ? (uno() ? 'Qoldirish' : 'Menda yo‘q') : 'Karta olish';
  u.act.classList.toggle('soft', g.playable.length > 0);
  u.status.textContent = !my ? 'Tomosha qilyapsiz' : my.out ? 'Siz o‘yindan chiqdingiz' : my.place && g.phase === 'play' ? `Siz ${my.place}-bo‘lib chiqdingiz` : mine ? (g.chain ? 'Yana tashlaysizmi?' : g.pending ? `Sizga +${g.pending} keldi` : g.cover ? (g.cover === '8' ? '8 ni yoping' : 'Tuzni yoping') : 'Navbat sizda') : g.phase === 'play' ? `${name(g.turn)} o‘ynayapti` : 'Raund tugadi';
  u.sub.textContent = !my ? 'Keyingi raunddan qo‘shilasiz' : my.place && g.phase === 'play' ? `${name(g.turn)} o‘ynayapti` : mine && g.chain ? 'Xuddi shunday kartangiz bor' : mine && g.pending ? 'Tashlang yoki oling' : mine && !g.playable.length ? 'Mos karta yo‘q' : `Ochkongiz: ${my.score}`;
  if (durak() && my && !my.place && g.phase === 'play') {
    const def = g.defender === me.id, first = !g.table?.length;
    u.act.hidden = !mine || locked || first;
    u.act.textContent = def ? 'Olaman' : 'Bo‘ldi';
    u.status.textContent = mine ? (def ? 'Yoping yoki oling' : first ? 'Siz yurasiz' : 'Qo‘shasizmi?') : def ? (g.taking ? 'Siz olyapsiz' : 'Siz yopasiz') : `${name(g.turn)} o‘ynayapti`;
    u.sub.textContent = def ? (mine && !g.playable.length ? 'Yopadigan karta yo‘q' : g.taking ? 'Yana qo‘shishlari mumkin' : `${name(g.attacker)} yurdi`) : g.taking ? `${name(g.defender)} olyapti` : !mine && g.playable.length ? 'Karta qo‘shishingiz mumkin' : `${name(g.defender)} yopadi`;
  }
  if (g.pending && u.plus.textContent !== `+${g.pending}`) { u.plus.classList.remove('show'); void u.plus.offsetWidth; }
  if (g.pending) u.plus.textContent = `+${g.pending}`; else u.plus.textContent = '';
  u.plus.classList.toggle('show', g.pending > 0);
  if (uno()) {
    document.querySelector('.topbar .dir')!.textContent = g.players.length > 2 ? (g.dir === 1 ? '↻' : '↺') : '';
    if (g.uno !== unoWho) { unoWho = g.uno ?? null; unoAt = performance.now(); if (unoWho && unoWho !== me.id) setTimeout(() => st?.game && gameUi && renderGame(st, st.game), 1220); }
    // aytishga ulgursin deb, tutish tugmasi biroz kechroq chiqadi
    const own = g.uno === me.id || (mine && !locked && !g.called && (g.hand.length === 2 && g.playable.length > 0 || !!g.chain && g.hand.length === 1));
    const caught = !!my && !own && !!g.uno && g.uno !== me.id && performance.now() - unoAt > 1200;
    u.call.hidden = g.phase !== 'play' || !(own || caught);
    u.call.classList.toggle('catch', caught);
    u.call.textContent = caught ? `${name(g.uno)} «UNO» demadi!` : 'UNO!';
    const chosen = g.top?.[0] === 'W' && g.phase === 'play' && !g.pending;
    u.suit.classList.toggle('show', chosen);
    if (chosen) u.suit.replaceChildren(h('span', {}, 'Tanlangan '), 'rang', colorChip(g.suit));
    return;
  }
  if (durak()) {
    u.suit.classList.toggle('show', g.phase === 'play');
    u.suit.replaceChildren('kozir', suitIcon(g.suit));
    return;
  }
  const ordered = !!g.top && rankOf(g.top) === 'Q' && g.phase === 'play';
  u.suit.classList.toggle('show', ordered);
  if (ordered) u.suit.replaceChildren(h('span', {}, 'Buyurilgan '), 'mast', suitIcon(g.suit));
}

let resultShown = '';
function showResult(s: State, g: Game) {
  const key = g.phase + g.round;
  if (resultShown === key || !g.results) return;
  const end = g.phase === 'gameEnd', last = g.results.find((r) => !g.players.find((p) => p.id === r.id)?.place);
  const place = (id: string) => g.players.find((p) => p.id === id)?.place ?? 0;
  const bar = h('i.bar');
  const again = end
    ? s.host === me.id ? h('div.row', {}, h('button.btn', { onclick: () => net.send({ t: 'lobby' }) }, 'Xonaga qaytish'), h('button.btn.main', { onclick: () => net.send({ t: 'start' }) }, 'Yana o‘ynash')) : h('p.note', {}, `${name(s.host)} yangi o‘yin boshlashini kutyapmiz`)
    : h('button.btn.main.wide.timed', { onclick: () => net.send({ t: 'next' }) }, 'Keyingi raund', bar);
  const fool = g.results.find((r) => r.add);
  openModal('result', h('div.mhead', {}, h('h2', {}, s.kind === 'durak' ? (fool ? (fool.id === me.id ? 'Siz durak bo‘ldingiz' : `${name(fool.id)} durak bo‘ldi`) : end ? 'O‘yin tugadi' : 'Durang, hech kim durak emas') : end ? (g.winner === me.id ? 'Siz yutdingiz!' : `${name(g.winner)} yutdi!`) : s.kind === 'uno' ? (place(me.id) ? 'Raundni siz yutdingiz' : `Raundni ${name(g.players.find((p) => p.place)?.id)} yutdi`) : last ? (last.id === me.id ? 'Siz oxirida qoldingiz' : `${name(last.id)} oxirida qoldi`) : 'Raund tugadi'), chat.button()),
    h('ul.res', {}, [...g.results].sort((a, b) => (s.kind === 'uno' ? b.total - a.total : a.total - b.total)).map((r) => h('li', { class: r.out ? 'gone' : r.id === me.id ? 'me' : '' },
      h('div.who', {}, h('b', {}, name(r.id)), h('small', {}, s.kind === 'durak' && r.add ? 'durak' : r.out ? 'o‘yindan chiqdi' : r.reset ? 'roppa-rosa 108, hisob 0 ga tushdi' : r.add ? `+${r.add}` : place(r.id) ? `${place(r.id)}-bo‘lib chiqdi` : s.kind === 'uno' ? `${r.hand.length} ta karta qoldi` : 'ochko yo‘q')),
      h('div.mini', {}, r.hand.map((c) => cardEl(c))), h('strong', {}, r.total)))), again);
  modal.dataset.lock = '1'; resultShown = key;
  if (!end && s.left) bar.animate([{ transform: `scaleX(${s.left / 20000})` }, { transform: 'scaleX(0)' }], { duration: s.left, fill: 'both' });
}

let lastSeq = -1;
function onState(s: State) {
  const prev = st; st = s; stateAt = performance.now();
  for (const m of s.members) known.set(m.id, m.name);
  if (s.seq < lastSeq && prev?.code === s.code) lastSeq = -1;
  lastSeq = s.seq;
  if (s.kind === 'race') { if (prev?.kind !== 'race') { stage.setTable(null, 0, 0); stage.setBout([], null, 0); gameUi = null; } raceState(s); refreshPeople(s, prev); return; }
  closeRace();
  const g = s.game;
  stage.setKind(s.kind);
  voice.sync(s.members, me.id, me.cid);
  s.members.forEach((m) => void preload(m.avatar).catch(() => {}));
  stage.setSeats(s.members.map(({ id, avatar }) => ({ id, avatar })), me.id);
  if (g) animate(s.events, g, s);
  renderPlates(s);
  stage.focus = g?.phase === 'play' ? g.turn : null;
  if (g) {
    stage.setCounts(g.phase === 'play' || g.phase === 'roundEnd' ? g.players : g.players.map((p) => ({ ...p, count: 0 })));
    stage.setTable(g.top, g.discardCount, g.deck);
    stage.setBout(g.table ?? [], g.trumpCard ?? null, g.deck);
    renderGame(s, g);
    if (g.phase === 'play') { if (resultShown) closeModal(); }
    else { const wait = s.events.some((e) => e.t === 'roundEnd') ? (s.kind === 'durak' ? 2400 : 1500) : 0; setTimeout(() => st?.game === g && showResult(st, g), wait); }
    const mine = g.turn === me.id, was = prev?.game?.turn === me.id && prev.game.phase === 'play';
    if (mine && (!was || s.events.some((e) => e.t === 'cover'))) setTimeout(() => { sfx.turn(); navigator.vibrate?.(60); }, s.events.some((e) => e.t === 'deal') ? 2200 : 500);
    if (!mine && modal.querySelector('.suits')) closeModal();
  } else {
    if (prev?.game) closeModal();
    stage.setTable(null, 0, 0); stage.setBout([], null, 0); stage.setCounts(s.members.map((m) => ({ id: m.id, count: 0 })));
    renderLobby(s); renderMic();
  }
  refreshPeople(s, prev);
  runTimer(s);
}
function refreshPeople(s: State, prev: State | null) {
  if (modal.querySelector('.kick') && (s.host !== me.id || prev?.members.map((m) => m.id + m.online).join() !== s.members.map((m) => m.id + m.online).join())) people();
}

function animate(events: Ev[], g: Game, s: State) {
  const say: string[] = [], bout = events.find((e) => e.t === 'bout');
  for (const e of events) {
    const who = name(e.id), mine = e.id === me.id;
    if (e.t === 'deal') {
      boutUntil = 0; chat.reset(); closeModal(); dealing = performance.now() + 1500; sfx.shuffle();
      stage.deal(g.players.filter((p) => !p.out).map((p) => p.id), s.options.handSize, sfx.slide);
      say.push(`${g.round}-raund`);
    } else if (e.t === 'play' && s.kind === 'durak') {
      stage.playTo(e.id!, e.card!, bout?.table ?? g.table ?? [], sfx.slap);
      if (e.as === 'transfer') { bubble(e.id!, 'O‘tkazdim'); say.push(`Endi ${g.defender === me.id ? 'siz yopasiz' : `${name(g.defender)} yopadi`}`); }
    } else if (e.t === 'take') bubble(e.id!, 'Olaman');
    else if (e.t === 'bout') {
      if (!gameUi) buildGame();
      renderBout(e.table!); boutUntil = performance.now() + 1300;
      setTimeout(() => st?.game && gameUi && renderGame(st, st.game), 1320);
      stage.endBout(e.table!, e.taken ? e.id! : null, sfx.slide);
      say.push(!e.taken ? 'Bito' : mine ? `Siz ${e.n} ta karta oldingiz` : `${who} ${e.n} ta karta oldi`);
      if (e.taken && !mine) setTimeout(() => stage.character(e.id!)?.gesture('shrug'), 1700);
    } else if (e.t === 'refill') stage.draw(e.id!, e.n!, 1.7);
    else if (e.t === 'kicked') { if (!mine) say.push(`${who} xonadan chiqarildi`); }
    else if (e.t === 'play') {
      stage.play(e.id!, e.card!, sfx.slap);
      if (e.suit) say.push(isUno(e.card!) ? `${mine ? 'Siz' : who} ${UNO_COLOR[e.suit]} rangni ${mine ? 'tanladingiz' : 'tanladi'}` : mine ? 'Siz mast buyurdingiz' : `${who} mast buyurdi`);
    } else if (e.t === 'draw') { stage.draw(e.id!, 1); setTimeout(sfx.slide, 200); }
    else if (e.t === 'penalty') {
      stage.draw(e.id!, e.n!, 0.55, sfx.slide);
      bubble(e.id!, `+${e.n}`);
      say.push(mine ? `Siz ${e.n} ta karta oldingiz` : `${who} ${e.n} ta karta oldi`);
      if (mine) navigator.vibrate?.([40, 60, 40]); else if (e.n! > 1) setTimeout(() => stage.character(e.id!)?.gesture('shrug'), 1500);
    } else if (e.t === 'pass') bubble(e.id!, s.kind === 'durak' ? 'Bo‘ldi' : 'Menda yo‘q');
    else if (e.t === 'skip') say.push(mine ? 'Sizning navbatingiz o‘tib ketdi' : `${who} navbati o‘tdi`);
    else if (e.t === 'reverse') say.push('Yo‘nalish o‘zgardi');
    else if (e.t === 'uno') { bubble(e.id!, 'UNO!'); sfx.uno(); }
    else if (e.t === 'caught') {
      stage.draw(e.id!, e.n!, 0, sfx.slide); bubble(e.id!, `+${e.n}`); if (mine) navigator.vibrate?.([40, 60, 40]);
      say.push(mine ? `${name(e.by)} sizni tutdi: «UNO» demadingiz, +${e.n}` : `${who} «UNO» demadi, ${e.n} ta karta oldi`);
    }
    else if (e.t === 'finish') { say.push(mine ? `Siz ${e.place}-bo‘lib chiqdingiz` : `${who} ${e.place}-bo‘lib chiqdi`); const c = stage.character(e.id!); if (c) c.smile = 1; if (mine) setTimeout(sfx.win, 600); }
    else if (e.t === 'reshuffle') { sfx.shuffle(); say.push('Koloda qayta aralashtirildi'); }
    else if (e.t === 'roundEnd') { if (e.loser === me.id) setTimeout(sfx.lose, 900); if (uno()) { const c = stage.character(e.winner!); if (c) c.smile = 1; if (e.winner === me.id) setTimeout(sfx.win, 600); } }
    else if (e.t === 'gameEnd') { const c = stage.character(e.winner!); if (c) c.smile = 1; }
  }
  const lead = events.find((e) => e.t === 'play');
  if (lead && (isUno(lead.card!) ? 'SDF'.includes(lead.card![1]) : ['7', '8', 'A'].includes(rankOf(lead.card!)))) { const c = stage.character(lead.id!); if (c) c.smile = 0.8; }
  if (say.length) toast(say.join('. '));
}

// kim gapirayotgani: lab harakati, yorliq va boshqalar unga qaraydi
setInterval(() => {
  if (!st) return;
  let top: string | null = null, best = 0.12;
  for (const [id, v] of voice.measure()) {
    const c = stage.character(id); if (c) c.speaking = v;
    plateMap.get(id)?.el.classList.toggle('talk', v > 0.08);
    if (v > best) { best = v; top = id; }
  }
  for (const b of document.querySelectorAll<HTMLElement>('button.mic')) b.style.setProperty('--lvl', String(voice.levels.get(me.id) ?? 0));
  stage.speaker = top;
}, 60);

showHome();
if (import.meta.env.DEV || TEST) Object.assign(window, { stage, net, voice });
const tk = roomCode && store.get('token.' + roomCode);
if (tk && me.name) net.connect({ name: me.name, avatar: me.avatar, code: roomCode, token: tk }); // sahifa yangilansa, o'z joyiga qaytadi
export { linked };
