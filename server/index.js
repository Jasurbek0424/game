import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from './room.js';

const PORT = Number(process.env.PORT ?? 3000);
const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml' };

const ice = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
if (process.env.TURN_URL) ice.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER, credential: process.env.TURN_PASS });

const rooms = new Map();
const sha = (s) => crypto.createHash('sha256').update(s).digest();
const ADMIN = process.env.ADMIN_KEY ? sha('Bearer ' + encodeURIComponent(process.env.ADMIN_KEY)) : null; // kalit berilmasa admin sahifasi o'chiq
const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/healthz') { res.end('ok'); return; }
  if (p === '/ice') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(ice)); return; }
  if (p === '/admin/rooms' || p.startsWith('/admin/rooms/')) {
    if (!ADMIN) { res.writeHead(404).end(); return; }
    if (!crypto.timingSafeEqual(sha(req.headers.authorization ?? ''), ADMIN)) { res.writeHead(401).end(); return; }
    const [code, id] = p.slice('/admin/rooms/'.length).split('/');
    if (code) { // DELETE /admin/rooms/ABCD xonani yopadi, /admin/rooms/ABCD/id bitta odamni chiqaradi
      if (req.method !== 'DELETE') { res.writeHead(405).end(); return; }
      if (id) rooms.get(code)?.kick(id);
      else rooms.get(code)?.close('Xonani administrator yopdi. Boshqa xona ochishingiz mumkin.');
      res.writeHead(204).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify([...rooms.values()].map((r) => r.summary())));
    return;
  }
  if (p === '/admin') p = '/admin.html';
  let file = path.join(DIST, p);
  if (file !== DIST && !file.startsWith(DIST + path.sep)) { res.writeHead(403).end(); return; }
  if (!path.extname(file)) file = path.join(DIST, 'index.html'); // /ABCD xona havolasi
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404).end('Topilmadi'); return; }
    const ext = path.extname(file);
    const head = {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'cache-control': p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : ext === '.html' ? 'no-cache' : 'public, max-age=86400',
      'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin',
    };
    const zip = /\.(js|css|html|svg|webmanifest)$/.test(file) && /gzip/.test(req.headers['accept-encoding'] ?? '');
    if (zip) head['content-encoding'] = 'gzip'; else head['content-length'] = st.size;
    res.writeHead(200, head);
    if (req.method === 'HEAD') { res.end(); return; }
    const s = fs.createReadStream(file).on('error', () => res.destroy());
    (zip ? s.pipe(zlib.createGzip()) : s).pipe(res);
  });
});

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVXYZ';
function newRoom(game) {
  let code;
  do code = Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (rooms.has(code));
  const r = new Room(code, () => rooms.delete(code), game);
  rooms.set(code, r);
  return r;
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', (ws) => {
  ws.alive = true;
  let tokens = 80, last = Date.now(); // oddiy cheklov: sekundiga ~40 xabar
  ws.on('pong', () => (ws.alive = true));
  ws.on('error', () => {});
  ws.on('close', () => ws.room?.disconnect(ws));
  ws.on('message', (data, binary) => {
    if (binary) { if (ws.member && data.length <= 2048) ws.room.audio(ws.member, data); return; }
    const now = Date.now();
    tokens = Math.min(80, tokens + (now - last) * 0.04); last = now;
    if (tokens-- < 1) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (msg.t === 'ping') { ws.send('{"t":"pong"}'); return; }
    if (msg.t === 'join') {
      if (ws.member) return;
      const fail = (error, gone) => ws.send(JSON.stringify({ t: 'refused', error, gone }));
      let room;
      if (msg.code) {
        room = rooms.get(String(msg.code).toUpperCase());
        if (!room) return fail('Bu xona yopilgan yoki kod xato. Boshqa xona ochishingiz mumkin.', true);
      } else {
        if (rooms.size >= 500) return fail('Server band, birozdan keyin urinib ko‘ring');
        room = newRoom(msg.game);
      }
      const name = String(msg.name ?? '').replace(/[\p{C}]/gu, '').trim().slice(0, 16);
      const r = room.join(ws, { token: typeof msg.token === 'string' ? msg.token : null, name, avatar: msg.avatar });
      if (r.error) fail(r.error);
      return;
    }
    if (ws.member) ws.room.handle(ws.member, msg);
  });
});

setInterval(() => {
  for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
}, 15_000);

server.listen(PORT, () => console.log(`108 tayyor: http://localhost:${PORT}`));
