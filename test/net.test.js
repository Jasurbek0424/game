import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
import { Room } from '../server/room.js';

const PORT = 3999;
function client(msg) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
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
