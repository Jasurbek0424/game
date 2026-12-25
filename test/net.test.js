import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { Room } from '../server/room.js';

const PORT = 3999;
function client(msg, port = PORT) {
  const ws = new WebSocket(`ws://localhost:${port}/ws`);
  const c = { ws, state: null, bin: [], send: (m) => ws.send(JSON.stringify(m)) };
  ws.on('open', () => c.send({ t: 'join', ...msg }));
  ws.on('message', (d, b) => {
    if (b) { c.bin.push(d); return; }
    const m = JSON.parse(d);
    if (m.t === 'state') c.state = m; else c[m.t] = m;
  });
  return c;
}
const until = async (f, ms = 5000) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) throw new Error('kutish tugadi: ' + f); await new Promise((r) => setTimeout(r, 15)); } };

test('ikki o‘yinchi: sinxron, yashirin kartalar, qayta ulanish, ovoz', async () => {
  const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT } });
  try {
    await new Promise((r) => srv.stdout.once('data', r));
    const a = client({ name: 'Ali', avatar: 'm1' });
    await until(() => a.state);
    const code = a.welcome.code;
    let b = client({ name: 'Vali', avatar: 'f1', code: code.toLowerCase() });
    await until(() => a.state.members.length === 2 && b.state);
    b.send({ t: 'start' });
    await until(() => b.error);
    a.send({ t: 'start' });
    await until(() => a.state.game && b.state.game);
    assert.equal(a.state.game.hand.length, 5);
    assert.ok(!JSON.stringify(a.state).includes(JSON.stringify(b.state.game.hand)));
    assert.equal(a.state.game.top, b.state.game.top);

    // 40 ta harakat, ikki tomon doim bir xil ko'radi
    for (let i = 0; i < 40 && a.state.game.phase === 'play'; i++) {
      const me = a.state.game.turn === a.welcome.you ? a : b;
      const g = me.state.game, seq = me.state.seq;
      const card = g.playable[0];
      me.send({ t: 'act', a: card ? { t: 'play', card, suit: 'S' } : g.drawn ? { t: 'pass' } : { t: 'draw' } });
      await until(() => a.state.seq > seq && a.state.seq === b.state.seq);
      const strip = ({ hand, playable, ...x }) => x;
      assert.deepEqual(strip(a.state.game), strip(b.state.game));
    }
    // qayta ulanish: o'sha o'rin, o'sha kartalar
    const { token } = b.welcome, id = b.welcome.you, hand = b.state.game.hand;
    b.ws.close();
    await until(() => !a.state.members[1].online);
    b = client({ name: 'Vali', avatar: 'f1', code, token });
    await until(() => b.state?.game);
    assert.equal(b.welcome.you, id);
    assert.deepEqual(b.state.game.hand, hand);
    // zaxira ovoz yo'li
    a.send({ t: 'mic', on: true });
    a.send({ t: 'relay', to: [b.welcome.cid] });
    await until(() => b.state.members[0].mic);
    a.ws.send(Buffer.from([1, 2, 3]));
    await until(() => b.bin.length);
    assert.deepEqual([...b.bin[0].subarray(1)], [1, 2, 3]);
    // yozma chat: hammaga boradi, qayta ulanganda tiklanadi, tozalanadi va tez yozish cheklanadi
    a.send({ t: 'chat', text: '  Salom\n<b>do‘stlar</b>  ' });
    await until(() => a.chat && b.chat);
    assert.deepEqual([b.chat.id, b.chat.name, b.chat.text], [a.welcome.you, 'Ali', 'Salom <b>do‘stlar</b>']);
    for (const text of ['   ', 5, null]) a.send({ t: 'chat', text });
    b.ws.close();
    b = client({ name: 'Vali', avatar: 'f1', code, token });
    await until(() => b.chats && b.state);
    assert.equal(b.chats.list.length, 1);
    a.error = null;
    b.chat = null;
    a.send({ t: 'chat', text: 'x'.repeat(500) });
    await until(() => b.chat);
    assert.equal(b.chat.text.length, 120);
    for (let i = 0; i < 6; i++) a.send({ t: 'chat', text: 'tez' });
    await until(() => a.error);
    a.ws.close(); b.ws.close();
  } finally { srv.kill(); }
});

test('chat har raund boshida tozalanadi', () => {
  const sock = () => ({ readyState: 1, bufferedAmount: 0, send() {}, close() {} });
  const r = new Room('TEST');
  const a = r.join(sock(), { name: 'Ali', avatar: 'm1' }).member;
  r.join(sock(), { name: 'Vali', avatar: 'm2' });
  try {
    r.handle(a, { t: 'chat', text: 'xonada' });
    assert.equal(r.chat.length, 1);
    r.handle(a, { t: 'start' });
    assert.equal(r.chat.length, 0);
    r.handle(a, { t: 'chat', text: 'raundda' });
    r.game.phase = 'roundEnd';
    r.handle(a, { t: 'next' });
    assert.equal(r.game.round, 2);
    assert.equal(r.chat.length, 0);
  } finally { r.dispose(); }
});

test('hamma chiqib ketsa xona yopiladi va havola ishlamaydi', async () => {
  const port = PORT + 1;
  const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT: port } });
  try {
    await new Promise((r) => srv.stdout.once('data', r));
    const a = client({ name: 'Ali', avatar: 'm1' }, port);
    await until(() => a.state);
    const { code, token } = a.welcome;
    a.send({ t: 'bot' });
    a.send({ t: 'start' });
    await until(() => a.state.game);
    a.send({ t: 'leave' });
    await until(() => a.ws.readyState === 3);
    for (const join of [{ code }, { code, token }]) {
      const b = client({ name: 'Vali', ...join }, port);
      await until(() => b.refused);
      assert.equal(b.refused.gone, true);
      assert.match(b.refused.error, /yopilgan/);
      b.ws.close();
    }
  } finally { srv.kill(); }
});

const fakeRoom = (names) => {
  const r = new Room('TEST', () => { r.closed = true; });
  const sock = () => { const ws = { readyState: 1, bufferedAmount: 0, send() {}, close() { r.disconnect(ws); } }; return ws; };
  r.enter = (name, token) => r.join(sock(), { name, token });
  return [r, ...names.map((n) => r.enter(n).member)];
};

test('aloqa uzilsa xona kutadi: egasi qaytadi, begona kirolmaydi, keyin yopiladi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  const [r, a, b] = fakeRoom(['Ali', 'Vali']);
  r.handle(a, { t: 'start' });
  r.handle(b, { t: 'leave' });
  assert.ok(!r.closed);
  r.disconnect(a.ws);
  const moves = r.game.moves;
  t.mock.timers.tick(50_000);
  assert.equal(r.game.moves, moves); // hech kim yo'q, botlar o'ynamaydi
  assert.ok(r.enter('Begona').error);
  assert.equal(r.enter('Ali', a.token).member, a);
  t.mock.timers.tick(50_000);
  assert.ok(!r.closed);
  r.disconnect(a.ws);
  t.mock.timers.tick(59_000);
  assert.ok(!r.closed);
  t.mock.timers.tick(2_000);
  assert.ok(r.closed);
});

test('lobbida: uzilgan ega uchun kutadi, o‘zi chiqsa darrov yopiladi', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1e12 });
  const [r, a] = fakeRoom(['Ali']);
  r.handle(a, { t: 'bot' });
  r.disconnect(a.ws);
  t.mock.timers.tick(10 * 60_000);
  assert.ok(!r.closed);
  r.enter('Ali', a.token);
  r.handle(a, { t: 'leave' });
  assert.ok(r.closed);
});

test('o‘yin boshlangach kirgan odam tomoshabin, keyingi raunddan o‘ynaydi', () => {
  const [r, a] = fakeRoom(['Ali', 'Vali']);
  try {
    r.handle(a, { t: 'start' });
    const c = r.enter('Sami').member, d = r.enter('Olim').member, e = r.enter('Nodir').member;
    assert.ok(c.pending && !r.game.players.some((p) => p.id === c.id));
    r.handle(d, { t: 'leave' }); // chiqib ketgan tomoshabin o'yinga qo'shilmaydi
    r.disconnect(e.ws); // uzilgani ham
    r.game.phase = 'roundEnd';
    r.handle(a, { t: 'next' });
    const ids = r.game.players.map((p) => p.id);
    assert.ok(ids.includes(c.id) && !ids.includes(d.id) && !ids.includes(e.id));
    assert.ok(!c.pending && !r.members.includes(d));
  } finally { r.dispose(); }
});

test('admin: xonalar ro‘yxati faqat kalit bilan, kartalar va tokenlarsiz', async () => {
  const run = async (port, env, f) => {
    const srv = spawn('node', ['server/index.js'], { env: { ...process.env, ADMIN_KEY: '', ...env, PORT: port } });
    try { await new Promise((r) => srv.stdout.once('data', r)); await f((key, path = '', method = 'GET') => fetch(`http://localhost:${port}/admin/rooms${path}`, { method, headers: key ? { authorization: 'Bearer ' + key } : {} })); } finally { srv.kill(); }
  };
  await Promise.all([
    run(PORT + 2, {}, async (get) => { for (const k of [null, '', 'undefined']) assert.equal((await get(k)).status, 404); }),
    run(PORT + 3, { ADMIN_KEY: 'maxfiy' }, async (get) => {
      for (const k of [null, 'xato']) assert.equal((await get(k)).status, 401);
      assert.deepEqual(await (await get('maxfiy')).json(), []);
      const a = client({ name: 'Ali', avatar: 'm1', game: 'uno' }, PORT + 3);
      await until(() => a.state);
      a.send({ t: 'bot' });
      a.send({ t: 'start' });
      await until(() => a.state.game);
      const text = await (await get('maxfiy')).text(), [room] = JSON.parse(text);
      assert.deepEqual([room.code, room.game, room.phase, room.round], [a.welcome.code, 'uno', 'play', 1]);
      assert.deepEqual(room.members.map((m) => [m.bot, m.online, m.host]), [[false, true, true], [true, false, false]]);
      assert.equal(room.members[0].name, 'Ali');
      assert.ok(!text.includes(a.welcome.token) && !text.includes('hand'));
      // yopish: kalitsiz bo'lmaydi, kalit bilan hamma chiqariladi va kod ishlamaydi
      const { code, token } = a.welcome;
      assert.equal((await get('xato', '/' + code, 'DELETE')).status, 401);
      assert.equal((await get('maxfiy', '/' + code)).status, 405);
      assert.equal((await (await get('maxfiy')).json()).length, 1);
      assert.equal((await get('maxfiy', '/' + code, 'DELETE')).status, 204);
      await until(() => a.refused && a.ws.readyState === 3);
      assert.match(a.refused.error, /administrator/);
      assert.deepEqual(await (await get('maxfiy')).json(), []);
      const b = client({ name: 'Ali', code, token }, PORT + 3);
      await until(() => b.refused);
      b.ws.close();
      assert.equal((await get('maxfiy', '/' + code, 'DELETE')).status, 204);
    }),
  ]);
});
