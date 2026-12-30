// Poyga ekrani: xonadagi garaj, sanoq, poyga, natija. Faqat poyga xonasida yuklanadi (main.ts dagi import()).
// O'z mashinasi shu yerda hisoblanadi (rul kechikmaydi), qolganlari serverdan keladi va oralig'i silliqlanadi.
import * as THREE from 'three';
import './race.css';
import { h, icon } from '../dom';
import { audio, muted, sfx } from '../sound';
import type { State } from '../net';
import { buildTrack, CARS, gapOf, ITEMS, lapOf, makeRace, place, roadAt, SLOTS, speedOf, spotsOf, standings, step, TRACKS, unpack, type Car, type Input, type Race, type Track } from '../../../server/race/sim.js';
import { Garage } from './car';
import { nameTag, Powers } from './power';
import { buildWorld, type World } from './world';

export type RaceGame = {
  phase: 'play' | 'gameEnd'; round: number; track: string; laps: number; powers: boolean; startIn: number; paused: boolean;
  players: { id: string; name: string; car: string; color: number; bot: boolean; out: boolean }[]; results: { id: string; time: number | null }[] | null;
};
export type Snap = { t: 'snap'; r: number; n: number; c: number[][]; b: number[]; s?: number[][]; e?: [string, number, number, number?, number?][] };
type Host = { send: (m: object) => void; me: () => string; menu: () => void; mic: () => HTMLElement; chat: () => HTMLElement };

// Tiniqlik pog'onalari. Kadr kechiksa keyingisiga tushadi, ko'rish masofasi ham qisqaradi
const DPR = [1.75, 1.35, 1.1, 0.9, 0.72, 0.58];
const store = {
  get: (k: string) => { try { return localStorage.getItem('108.race.' + k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem('108.race.' + k, v); } catch { /* xususiy rejim */ } },
};
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const LABEL: Record<string, string> = { nitro: 'Nitro', shield: 'Qalqon', shock: 'Zarba', rocket: 'Raketa', front: 'Oldinga', rear: 'Orqaga', triple: 'Uch o‘q', orb: 'Shar' };
const GOT: Record<string, string> = { rocket: 'Quvlovchi raketa', front: 'Oldinga o‘q', rear: 'Orqaga o‘q', orb: 'Katta shar' };

export function openRace(host: Host) {
  const canvas = h('canvas.rgl') as HTMLCanvasElement, ui = h('div.rui'), root = h('div.race', {}, canvas, ui);
  document.body.prepend(root);
  const touch = matchMedia('(pointer: coarse)').matches;
  let gl: THREE.WebGLRenderer;
  try { gl = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance', stencil: false }); } catch (e) { root.remove(); throw e; }
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 350), kit = new Garage(6);
  let track!: Track, world!: World;
  let last: State | null = null, race: Race | null = null, round = 0, mine = -1, own: Car | null = null;
  let meshes: THREE.Group[] = [], tags: (THREE.Sprite | null)[] = [], powers: Powers | null = null, taken = new Set<number>();
  let err: { x: number; z: number; a: number }[] = [], spin: number[] = [], whirl: number[] = [];
  let phase: 'garage' | 'count' | 'run' | 'done' = 'garage', paused = false, count = 0, closed = false, over = false;
  const input: Input = { steer: 0, brake: false };

  // ---------- tiniqlikni moslash ----------
  const base = touch ? 1 : 0; // o'tgan safargidan bir pog'ona tiniqroq boshlaydi: vaqtinchalik sekinlik butunlay qolib ketmasin
  let level = Math.max(base, Math.min(DPR.length, Number(store.get('level')) || 0) - 1), tuned = false;
  let frames = 0, sum = 0, before = 0, useless = 0;
  function quality() {
    gl.setPixelRatio(Math.min(devicePixelRatio, DPR[level]));
    // ko'rish masofasi qisqarsa, uzoqdagi bo'laklar chizilmaydi (camera.far bo'yicha saralanadi)
    const far = [340, 340, 300, 250, 210, 170][level]; world.view(far); camera.far = far + 10;
    for (const m of world.glows) m.visible = level < 4;
    resize();
  }
  function watch(ms: number) {
    if (tuned || ms > 250 || ++frames < 15) return; // o'zgarishdan keyingi birinchi kadrlar hisobga olinmaydi
    sum += ms;
    if (frames < 55) return;
    const avg = sum / 41; frames = 0; sum = 0;
    if (before && avg > before * 0.93) useless++; else useless = 0;
    // pasaytirish yordam bermasa, sabab chizish emas (masalan telefon tejash rejimida 30 kadr): tiniqlikni qaytaramiz
    if (useless >= 2) { level = Math.max(0, level - 2); tuned = true; quality(); return; }
    if (avg > 21 && level < DPR.length - 1) { before = avg; level++; quality(); } else { before = 0; store.set('level', String(level)); }
  }
  let free = { x: 0.5, y: 0.5, w: 1, h: 1 }; // garajda panel yopmagan joy, ulushda
  function resize() {
    const w = root.clientWidth, hh = root.clientHeight; if (!w || !hh) return;
    gl.setSize(w, hh, false); camera.aspect = w / hh;
    if (phase === 'garage') camera.setViewOffset(w, hh, w * (0.5 - free.x), hh * (0.5 - free.y), w, hh); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(root);
  /** Xona paneli joylashuvi: mashina undan bo'sh joyda ko'rinadi */
  function cover(r: DOMRect) {
    const W = innerWidth, H = innerHeight;
    free = r.left > 200 ? { x: r.left / W / 2, y: 0.5, w: r.left / W, h: 1 } : { x: 0.5, y: (r.top / H + 0.06) / 2, w: 1, h: Math.max(0.15, r.top / H - 0.06) };
    resize();
  }

  // ---------- motor tovushi ----------
  let engine: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  function hum(v: number) {
    const on = !muted && !paused && (phase === 'run' || phase === 'count');
    if (!engine) {
      if (!on) return;
      const c = audio(), a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; g.gain.value = 0; a.connect(f); b.connect(f); f.connect(g).connect(c.destination); a.start(); b.start();
      engine = { a, b, f, g };
    }
    const t = engine.g.context.currentTime, gear = v < 0.02 ? 0 : (v * 4.2) % 1, rpm = 48 + v * 55 + gear * 42;
    engine.a.frequency.setTargetAtTime(rpm, t, 0.05); engine.b.frequency.setTargetAtTime(rpm / 2, t, 0.05); engine.f.frequency.setTargetAtTime(260 + v * 900, t, 0.08);
    engine.g.gain.setTargetAtTime(on ? 0.035 + v * 0.03 : 0, t, 0.08);
  }

  // ---------- boshqaruv ----------
  const held = { left: false, right: false, brake: false };
  const apply = () => { input.steer = (held.right ? 1 : 0) - (held.left ? 1 : 0); input.brake = held.brake; };
  const driving = () => (phase === 'run' || phase === 'count') && !paused;
  const press = (b: HTMLElement, down: (v: boolean) => void) => {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); down(true); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => down(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  };
  const pad = (k: keyof typeof held, label: string) => { const b = h(`button.pad.${k}`, { 'aria-label': label }, icon(k)); return press(b, (v) => { held[k] = v; b.classList.toggle('on', v); apply(); }); };
  const usedAt: number[] = [];
  /** Joydagi kuchni ishlatadi (use) yoki tashlab yuboradi (drop) */
  const spend = (t: 'use' | 'drop', slot: number) => { const now = performance.now(); if (phase === 'run' && !paused && own?.items[slot] && own.done == null && now - (usedAt[slot] ?? 0) > 250) { usedAt[slot] = now; host.send({ t, slot }); } };
  const KEYS: Record<string, keyof typeof held> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' };
  const key = (e: KeyboardEvent) => {
    const k = KEYS[e.code], down = e.type === 'keydown';
    if (!driving()) return;
    if (['ShiftLeft', 'ShiftRight', 'ArrowUp', 'KeyW', 'KeyE'].includes(e.code)) { if (down && !e.repeat) spend('use', own?.items.findIndex((i) => i) ?? -1); e.preventDefault(); return; }
    const d = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code), x = ['KeyZ', 'KeyX', 'KeyC'].indexOf(e.code);
    if (d >= 0 || x >= 0) { if (down && !e.repeat) spend(d >= 0 ? 'use' : 'drop', Math.max(d, x)); e.preventDefault(); return; }
    if (k) { e.preventDefault(); held[k] = down; apply(); }
  };
  addEventListener('keydown', key); addEventListener('keyup', key);
  const drop = () => { held.left = held.right = held.brake = false; apply(); };
  const alone = () => (last?.members.filter((m) => !m.bot && m.online).length ?? 0) < 2;
  const hide = () => { if (!document.hidden) return; drop(); if (driving() && alone()) host.send({ t: 'pause', on: true }); engine?.g.gain.setTargetAtTime(0, engine.g.context.currentTime, 0.01); };
  document.addEventListener('visibilitychange', hide);

  // ---------- garaj ----------
  let carId = Math.max(0, CARS.findIndex((c) => c.id === store.get('car'))), show: THREE.Group | null = null;
  const away = (g: THREE.Object3D) => { g.removeFromParent(); g.children.forEach((m) => (m as THREE.Mesh).geometry?.dispose()); };
  function clear() {
    meshes.forEach(away); meshes = []; if (show) away(show); show = null;
    for (const s of tags) if (s) { s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); }
    tags = []; powers?.dispose(); powers = null; race = null; own = null; mine = -1; kit.wheels.count = 0;
  }
  function setWorld(id: string) {
    if (track?.id === id) return;
    if (world) { kit.wheels.removeFromParent(); world.dispose(); }
    track = buildTrack(id); world = buildWorld(track); world.scene.add(kit.wheels); quality(); gl.compile(world.scene, camera);
  }
  const model = (spec: (typeof CARS)[number], color?: number) => { const m = kit.car(spec, color); m.children[2].visible = world.neon; world.scene.add(m); return m; };
  function present() { if (show) away(show); kit.wheels.count = 0; show = model(CARS[carId]); show.position.set(track.x[0], 0, track.z[0]); }
  let pickEl: HTMLElement | null = null;
  /** Xona panelidagi mashina tanlash qismi. Panel qayta chizilsa ham shu element ishlatiladi */
  function picker() {
    if (pickEl) return pickEl;
    const nm = h('h2'), bars = (['top', 'acc', 'turn'] as const).map((k) => ({ k, b: h('b') }));
    const draw = () => {
      const c = CARS[carId]; nm.textContent = c.name;
      for (const { k, b } of bars) { const all = CARS.map((x) => x[k]), lo = Math.min(...all), hi = Math.max(...all); b.style.transform = `scaleX(${0.45 + (0.55 * (c[k] - lo)) / (hi - lo)})`; }
    };
    const go = (d: number) => () => { carId = (carId + d + CARS.length) % CARS.length; store.set('car', CARS[carId].id); host.send({ t: 'car', id: CARS[carId].id }); draw(); if (phase === 'garage') present(); };
    draw();
    return (pickEl = h('div.garage', {},
      h('div.pickcar', {}, h('button.rbtn', { 'aria-label': 'Oldingi mashina', onclick: go(-1) }, icon('left')), nm, h('button.rbtn', { 'aria-label': 'Keyingi mashina', onclick: go(1) }, icon('right'))),
      h('div.stats', {}, ['Tezlik', 'Tezlanish', 'Burilish'].map((t, i) => h('div.stat', {}, h('span', {}, t), h('i', {}, bars[i].b))))));
  }
  let roadsEl: HTMLElement | null = null;
  /** Yo'l tanlash: har birining xaritadagi shakli bilan. pick bo'lmasa (xona egasi emas) faqat ko'rsatadi */
  function roads(id: string, pick: ((id: string) => void) | null) {
    roadsEl ??= h('div.roads', { role: 'radiogroup', 'aria-label': 'Yo‘l' }, Object.entries(TRACKS).map(([k, t]) => {
      const r = buildTrack(k), x0 = Math.min(...r.x), x1 = Math.max(...r.x), z0 = Math.min(...r.z), z1 = Math.max(...r.z), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
      let d = ''; for (let i = 0; i < r.n; i += 4) d += `${d ? 'L' : 'M'}${Math.round(r.x[i])} ${Math.round(r.z[i])}`;
      p.setAttribute('d', d + 'Z'); svg.append(p); svg.setAttribute('viewBox', `${x0 - 30} ${z0 - 30} ${x1 - x0 + 60} ${z1 - z0 + 60}`); svg.setAttribute('aria-hidden', 'true');
      return h('button.road', { role: 'radio', 'data-id': k }, svg, h('span', {}, t.name));
    }));
    for (const b of roadsEl.children as unknown as Iterable<HTMLButtonElement>) { b.setAttribute('aria-checked', String(b.dataset.id === id)); b.disabled = !pick; b.onclick = () => pick?.(b.dataset.id!); }
    return roadsEl;
  }
  function garage(id: string) {
    const fresh = phase !== 'garage' || !show || track?.id !== id;
    if (!fresh) return;
    phase = 'garage'; paused = over = false; round = 0; clear(); ui.replaceChildren(); document.body.classList.remove('driving'); hum(0);
    setWorld(id); present(); resize();
  }

  // ---------- poyga ----------
  type Hud = { place: HTMLElement; lap: HTMLElement; speed: HTMLElement; time: HTMLElement; big: HTMLElement; note: HTMLElement; warn: HTMLElement; slots: { use: HTMLButtonElement; drop: HTMLButtonElement }[]; map: CanvasRenderingContext2D; base: HTMLCanvasElement; at: (x: number, z: number) => [number, number] };
  let hud: Hud | null = null, hudAt = 0, noteAt = 0, sentAt = 0, backAt = 0, clockAt = 0;
  function begin(g: RaceGame, at: number) {
    clear(); round = g.round; setWorld(g.track); document.body.classList.add('driving');
    race = makeRace(track, g.laps, g.players);
    mine = g.players.findIndex((p) => p.id === host.me()); own = race.cars[mine] ?? null;
    for (const c of race.cars) c.mode = 'far';
    meshes = race.cars.map((c) => model(c.spec, c.color));
    tags = race.cars.map((c, i) => { if (c.bot || i === mine) return null; const s = nameTag(c.name); world.scene.add(s); return s; });
    spin = race.cars.map(() => 0); whirl = race.cars.map(() => 0); err = race.cars.map(() => ({ x: 0, z: 0, a: 0 })); taken = new Set(); clockAt = Infinity;
    const spots = g.powers ? spotsOf(track) : [];
    powers = new Powers(track, spots, race.cars.length); world.scene.add(powers.root);
    count = g.startIn - (performance.now() - at) / 1000; // yuklanguncha o'tgan vaqt ham hisobda
    phase = count > 0 ? 'count' : 'run'; if (own && count > 0) own.mode = 'mine';
    over = false; drop(); camYaw = (own ?? race.cars[0]).heading; tuned = false; frames = sum = before = useless = 0; focus = own ?? race.cars[0];

    const S = 104, map = h('canvas.map', { width: S * 2, height: S * 2, 'aria-hidden': 'true' }) as HTMLCanvasElement, base = document.createElement('canvas'); base.width = base.height = S * 2;
    const x0 = Math.min(...track.x), x1 = Math.max(...track.x), z0 = Math.min(...track.z), z1 = Math.max(...track.z), k = (S * 2 - 24) / Math.max(x1 - x0, z1 - z0);
    const pt = (x: number, z: number): [number, number] => [S + (x - (x0 + x1) / 2) * k, S + (z - (z0 + z1) / 2) * k];
    const b = base.getContext('2d')!; b.lineJoin = 'round'; b.beginPath(); for (let i = 0; i < track.n; i += 2) b.lineTo(...pt(track.x[i], track.z[i])); b.closePath();
    b.strokeStyle = 'rgba(8,5,22,.75)'; b.lineWidth = 15; b.stroke(); b.strokeStyle = '#cfc8ff'; b.lineWidth = 7; b.stroke();
    const slots = Array.from({ length: SLOTS }, (_, i) => {
      const use = h('button.usebtn', { 'aria-label': 'Kuch yo‘q', disabled: true }) as HTMLButtonElement, drop = h('button.dropbtn', { 'aria-label': 'Tashlab yuborish', hidden: true }, icon('close')) as HTMLButtonElement;
      press(use, (v) => { if (v) spend('use', i); }); press(drop, (v) => { if (v) spend('drop', i); });
      return { use, drop };
    }), power = h('div.slots', {}, slots.map((s, i) => h('div.slot', { 'data-key': i + 1 }, s.drop, s.use)));
    hud = { place: h('b.place'), lap: h('span'), speed: h('b'), time: h('span'), big: h('div.big', { role: 'status' }), note: h('div.note', { role: 'status' }), warn: h('div.warn', { hidden: true }), slots, map: map.getContext('2d')!, base, at: pt };
    ui.replaceChildren(
      h('div.rtop.hud', {}, h('div.pos', {}, hud.place, h('div', {}, hud.lap, hud.time)), h('div.rbtns', {}, micEl(), menuBtn())),
      map, hud.big, hud.note, hud.warn, ...(own ? [h('div.speed', {}, hud.speed, 'km/soat'), g.powers && power, h('div.pads', {}, pad('left', 'Chapga'), pad('brake', 'Tormoz'), pad('right', 'O‘ngga'))].filter((x) => x !== false) : [h('p.watch', {}, 'Tomosha qilyapsiz. Keyingi poygada qatnashasiz')]) as Node[]);
    if (phase === 'count') text(hud.big, String(Math.min(3, Math.ceil(count))));
    drawHud();
  }
  const micEl = () => { const b = host.mic(); b.classList.add('rbtn'); return b; };
  const chatEl = () => { const b = host.chat(); b.classList.add('rbtn'); return b; };
  const menuBtn = () => h('button.rbtn', { 'aria-label': 'Menyu', onclick: () => { if (alone() && driving()) host.send({ t: 'pause', on: true }); else host.menu(); } }, icon(alone() ? 'pause' : 'menu'));
  const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
  const note = (s: string) => { if (hud) { text(hud.note, s); noteAt = performance.now(); } };
  let alarmAt = 0;
  function drawHud() {
    if (!race || !hud) return;
    const me = focus!, u = hud, live = standings(race);
    text(u.place, `${live.indexOf(me) + 1}/${live.length}`); text(u.lap, `Aylana ${lapOf(race, me)}/${race.laps}`);
    text(u.time, clock(own?.done ?? race.time)); text(u.speed, String(Math.round(Math.max(0, speedOf(me)) * 3.6)));
    if (phase === 'run' && race.time > 1.2) text(u.big, own && own.mode === 'mine' && own.lost > 0.7 ? 'Teskari!' : '');
    if (u.note.textContent && performance.now() - noteAt > 1800) text(u.note, '');
    u.slots.forEach(({ use, drop }, i) => {
      const n = ITEMS[own?.items[i] ?? 0]; if (use.dataset.i === (n || 'yoq')) return;
      use.dataset.i = n || 'yoq'; use.disabled = drop.hidden = !n; use.setAttribute('aria-label', n ? LABEL[n] : 'Kuch yo‘q'); drop.setAttribute('aria-label', n ? `${LABEL[n]}: tashlab yuborish` : 'Tashlab yuborish');
      use.replaceChildren(...(n ? [icon(n), h('span', {}, LABEL[n])] : []));
    });
    const g = u.map; g.clearRect(0, 0, 208, 208); g.drawImage(u.base, 0, 0);
    for (const c of live) { const [x, y] = u.at(c.x, c.z), m = c === own; g.beginPath(); g.arc(x, y, m ? 10 : c.bot ? 6 : 8, 0, 7); g.fillStyle = m ? '#fff' : '#' + c.color.toString(16).padStart(6, '0'); g.fill(); if (m || !c.bot) { g.strokeStyle = m ? '#e8203c' : '#fff'; g.lineWidth = m ? 5 : 2.5; g.stroke(); } }
    // o'qlar xaritada qizil nuqta. Orqadan menga yetib kelayotgani haqida ogohlantiradi
    let near = Infinity, orb = false;
    for (const o of powers?.shots.values() ?? []) {
      const p = roadAt(track, o.s, o.lat), [x, y] = u.at(p.x, p.z); g.beginPath(); g.arc(x, y, o.kind === 'orb' ? 7 : 4, 0, 7); g.fillStyle = '#ff4d4d'; g.fill();
      if (own && own.done == null && (o.to === mine || o.kind === 'orb')) { const d = gapOf(track, o.s, own.dist); if (d > 0 && d < 220 && d < near) { near = d; orb = o.kind === 'orb'; } }
    }
    const danger = near < Infinity; u.warn.hidden = !danger;
    if (danger) { text(u.warn, `Orqangizda ${orb ? 'shar' : 'o‘q'}: ${Math.round(near / 5) * 5} m`); const now = performance.now(); if (now - alarmAt > (near < 70 ? 320 : 750)) { alarmAt = now; sfx.alarm(); } }
  }
  let menu: HTMLElement | null = null;
  function pause(on: boolean) {
    if (on === paused) return;
    paused = on; menu?.remove(); menu = null; drop(); hum(0);
    if (on) ui.append((menu = h('div.rmenu', { role: 'dialog', 'aria-label': 'Pauza' }, h('h2', {}, 'Pauza'), h('button.btn.main', { onclick: () => host.send({ t: 'pause', on: false }) }, 'Davom etish'), h('button.btn', { onclick: () => host.send({ t: 'lobby' }) }, 'Poygani to‘xtatish'), h('button.btn', { onclick: host.menu }, 'Menyu'))));
  }

  /** Marradan keyingi ro'yxat: avval yo'ldagilar bilan, hamma kelgach natija va tugmalar bilan */
  function result(g?: RaceGame) {
    if (!race) return;
    const first = phase !== 'done'; phase = 'done'; drop(); document.body.classList.remove('driving'); // marradan keyin yozishsa bo'ladi
    const rows = g?.results?.map((r) => ({ c: race!.cars.find((c) => c.id === r.id)!, t: r.time })) ?? standings(race).map((c) => ({ c, t: c.done }));
    const pos = rows.findIndex((r) => r.c === own) + 1, t = rows[pos - 1]?.t ?? null, bestKey = `best.${track.id}.${race.laps}`;
    if (first && own) {
      const best = Number(store.get(bestKey)); (pos && pos <= 3 ? sfx.win : sfx.lose)();
      record = t == null ? '' : !best || t < best ? 'Yangi rekord! ' : `Rekord ${clock(best)}. `;
      if (t != null && (!best || t < best)) store.set(bestKey, String(t));
    }
    const s = last!, lead = s.host === host.me(), wait = s.members.find((m) => m.id === s.host)?.name ?? '';
    const foot = !g ? [h('p', {}, 'Qolganlar yetib kelishini kutyapmiz')] : lead ? [h('button.btn.main', { onclick: () => host.send({ t: 'start' }) }, 'Yana poyga'), h('button.btn', { onclick: () => host.send({ t: 'lobby' }) }, 'Mashina va yo‘l tanlash')] : [h('p', {}, `${wait} yangi poyga boshlashini kutyapmiz`)];
    ui.replaceChildren(h('div.rtop.hud', {}, h('span'), h('div.rbtns', {}, micEl(), chatEl(), h('button.rbtn', { 'aria-label': 'Menyu', onclick: host.menu }, icon('menu')))),
      h('div.rmenu.end', { role: 'dialog', 'aria-label': 'Natija' }, h('h2', {}, !own ? 'Poyga tugadi' : t == null ? 'Marraga yetib kelmadingiz' : pos === 1 ? 'Siz yutdingiz!' : `Siz ${pos}-o‘rinda`), own && t != null && h('p', {}, `${record}Vaqtingiz ${clock(t)}`),
        h('ol.rlist', {}, rows.map(({ c, t: x }, i) => h('li', { class: c === own ? 'me' : '' }, h('b', {}, i + 1), h('span', {}, c === own ? 'Siz' : c.name, c.bot && h('em', {}, 'bot')), h('small', {}, c.spec.name), h('i', {}, x != null ? clock(x) : g ? 'kelmadi' : 'yo‘lda')))), ...foot));
  }
  let record = '';

  // ---------- serverdan kelgan holat ----------
  function state(s: State, at: number) {
    if (closed) return;
    const lead = last?.host !== s.host; last = s;
    const g = s.game as unknown as RaceGame | null, saved = CARS[carId].id;
    if (s.members.find((m) => m.id === host.me())?.car !== saved) host.send({ t: 'car', id: saved });
    if (!g) return garage(s.options.track ?? 'shahar');
    if (g.round !== round) begin(g, at);
    g.players.forEach((p, i) => { if (race) race.cars[i].out = p.out; });
    if (g.phase === 'gameEnd') { if (!over || lead) { over = true; result(g); for (const c of race!.cars) { c.mode = 'auto'; c.done ??= race!.time; } } return; }
    pause(g.paused);
    if (phase !== 'done') ui.querySelector('.rbtns')?.lastElementChild?.replaceWith(menuBtn());
  }
  function adopt(i: number, a: number[], lag: number) {
    const c = race!.cars[i], e = err[i], ox = c.x + e.x, oz = c.z + e.z, oa = c.heading + e.a;
    c.x = a[0] / 20; c.z = a[1] / 20; c.heading = a[2] / 500; c.vx = a[3] / 20; c.vz = a[4] / 20; c.steer = a[5] / 50; c.age = 0;
    place(track, c, a[6] / 10); c.x += c.vx * lag; c.z += c.vz * lag;
    e.x = ox - c.x; e.z = oz - c.z; e.a = wrap(oa - c.heading);
    if (Math.hypot(e.x, e.z) > 14) e.x = e.z = e.a = 0;
  }
  function snap(m: Snap) {
    if (!race || m.r !== round || over) return;
    const now = performance.now();
    // paketlar notekis keladi: eng tez kelganiga nisbatan kechikkan vaqti oldinga suriladi
    clockAt = Math.min(clockAt + 0.4, now - m.n); const lag = Math.min(0.2, (now - m.n - clockAt) / 1000);
    if (phase === 'count') go();
    race.time = m.n / 1000 + lag; taken = new Set(m.b);
    m.c.forEach((a, i) => {
      const c = race!.cars[i], was = c.done; if (!c) return;
      unpack(c, a);
      if (c !== own) return adopt(i, a, lag);
      if (was != null) { c.done = was; return; }
      const auto = !!(a[7] & 1);
      if (c.done == null && auto) { // aloqa uzilib turganda server haydagan: o'sha joydan davom etamiz
        c.mode = 'far'; adopt(i, a, lag);
        if (!document.hidden && now - backAt > 400) { backAt = now; host.send({ t: 'back' }); }
      } else if (c.mode === 'far') { adopt(i, a, lag); c.mode = 'mine'; }
    });
    powers?.sync(m.s ?? [], lag);
    for (const [k, a, b, s, lat] of m.e ?? []) { if (k === 'pop') pop(a, b, roadAt(track, s!, lat!), now); else happen(k, a, b, now); }
    if (own?.done != null && phase === 'run') result(); else if (phase === 'done' && !over && m.e?.some(([k]) => k === 'done')) result();
  }
  /** Orqaga otilgan o'q (a) katta sharni (b otgan) urib tushirdi */
  function pop(a: number, b: number, at: { x: number; z: number }, now: number) {
    powers?.boom(at, now, 4.5, 0x8f5bff);
    if (a === mine || b === mine || Math.hypot(at.x - camera.position.x, at.z - camera.position.z) < 90) sfx.boom();
    if (a === mine) note('Katta sharni urib tushirdingiz!'); else if (b === mine) note(`${race!.cars[a].name} sharingizni urib tushirdi`);
  }
  function happen(k: string, a: number, b: number, now: number) {
    const to = race!.cars[b], from = race!.cars[a];
    if (k === 'take') { if (a === mine) { sfx.msg(); const n = ITEMS[b]; note(GOT[n] ?? LABEL[n] ?? ''); } }
    else if (k === 'nitro') { if (a === mine) { sfx.boost(); navigator.vibrate?.(40); } }
    else if (k === 'shield') { if (a === mine) sfx.turn(); }
    else if (k === 'fire') { if (a === mine || meshes[a].position.distanceTo(camera.position) < 60) sfx.shoot(); }
    else if (k === 'hit' || k === 'stop') {
      const at = meshes[b].position, hit = k === 'hit';
      powers?.boom(at, now, hit ? 3.4 : 2.4, hit ? 0xff8a2a : 0x4fc3ff); if (hit) whirl[b] = 1;
      if (a === mine || b === mine || at.distanceTo(camera.position) < 70) sfx.boom();
      if (b === mine) { if (hit) { shake = 0.6; navigator.vibrate?.([60, 40, 60]); note(`${from.name} sizni urdi`); } else note('O‘q sizga ta’sir qilmadi'); }
      else if (a === mine) note(hit ? `${to.name}ga tegdi!` : `${to.name} himoyada`);
    }
    else if (k === 'none') { if (a === mine) note('Oldinda yaqin raqib yo‘q'); }
    else if (k === 'shock' || k === 'block') {
      powers?.shock(a, b, now);
      if (k === 'shock') whirl[b] = 1;
      if (a !== mine && b !== mine) return;
      sfx.zap();
      if (b === mine) { if (k === 'shock') { shake = 0.5; navigator.vibrate?.([60, 40, 60]); note(`${from.name} sizga zarba berdi`); } else note('Qalqon zarbani to‘sdi'); }
      else note(k === 'shock' ? `Zarba ${to.name}ga tegdi` : `${to.name} himoyada`);
    }
  }
  const go = () => { phase = 'run'; if (hud) text(hud.big, 'Ketdik!'); sfx.uno(); };

  // ---------- kadr ----------
  let prev = 0, camYaw = 0, fov = 60, shake = 0, focus: Car | null = null;
  const look = new THREE.Vector3();
  function frame(now: number) {
    if (closed || !world) return;
    const ms = now - prev, dt = Math.min(0.1, Math.max(0, ms / 1000)); prev = now;
    if (paused) return; // pauzada chizilmaydi, batareya tejaladi
    if (phase === 'garage') {
      if (show) { show.rotation.y = now / 3200; kit.roll(0, show, 0, -0.5); }
      const W = root.clientWidth, H = root.clientHeight || 1, d = Math.min(30, Math.max(7, (6.2 * H) / (free.w * W), 3 / free.h));
      camera.position.set(track.x[0] + d, 1 + d * 0.2, track.z[0] + d * 0.3);
      if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
      camera.lookAt(look.set(track.x[0], 0.6, track.z[0]));
    } else if (race) {
      if (phase === 'count') {
        const was = Math.ceil(count); count -= dt; const n = Math.ceil(count);
        if (n !== was && n > 0 && n <= 3) { text(hud!.big, String(n)); sfx.msg(); }
        if (count <= 0) go();
      } else {
        const k = Math.max(1, Math.ceil(dt * 60 - 0.01));
        for (let i = 0; i < k; i++) { step(race, dt / k, input); if (own && own.hit > 5) shake = Math.max(shake, Math.min(0.5, own.hit * 0.02)); }
        if (own && phase === 'run' && own.mode === 'mine' && own.done == null && now - sentAt >= 48) {
          sentAt = now; const r = (v: number, q = 100) => Math.round(v * q) / q;
          host.send({ t: 'pos', p: [r(own.x), r(own.z), r(own.heading, 1000), r(own.vx), r(own.vz), r(own.steer), r(own.dist)] });
        }
      }
      const soft = Math.exp(-dt * 9);
      for (let i = 0; i < meshes.length; i++) {
        const c = race.cars[i], m = meshes[i], e = err[i]; m.visible = !c.out; if (tags[i]) tags[i]!.visible = !c.out;
        e.x *= soft; e.z *= soft; e.a *= soft; whirl[i] = Math.max(0, whirl[i] - dt / 0.95);
        m.position.set(c.x + e.x, c.out ? -50 : 0, c.z + e.z); m.rotation.y = -(c.heading + e.a) - c.steer * 0.07 - whirl[i] ** 2 * Math.PI * 2;
        m.children[0].rotation.x = m.children[1].rotation.x = c.steer * 0.05; // tagidagi nur qiyshaymaydi, yo'lga botmasin
        spin[i] += (speedOf(c) * dt) / 0.345; kit.roll(i, m, spin[i], c.steer); tags[i]?.position.set(m.position.x, 2.35, m.position.z);
      }
      if (!own && now - hudAt > 100) focus = over ? focus : standings(race)[0];
      const f = focus!, at = meshes[race.cars.indexOf(f)].position, e = err[race.cars.indexOf(f)], v = Math.max(0, speedOf(f)), rate = v / f.spec.top;
      camYaw += wrap(f.heading + e.a - camYaw) * (1 - Math.exp(-dt * 6.5));
      shake *= Math.exp(-dt * 7);
      const back = 7.2 + rate * 1.4, cx = Math.cos(camYaw), cz = Math.sin(camYaw), j = shake * Math.sin(now * 0.09);
      camera.position.set(at.x - cx * back, 3 + j, at.z - cz * back); look.set(at.x + cx * 7, 0.9 + j, at.z + cz * 7);
      const want = (camera.aspect < 1 ? 70 : 54) + Math.min(1.35, rate) * 12 + (f.boost > 0 ? 7 : 0);
      if (Math.abs(want - fov) > 0.05 || camera.fov === 50) { fov += (want - fov) * (1 - Math.exp(-dt * 4)); camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.lookAt(look);
      powers?.draw(now, dt, taken, race.cars, meshes);
      hum(own ? Math.min(1.2, rate) : rate * 0.6);
      if (now - hudAt > 100 && phase !== 'done') { hudAt = now; drawHud(); }
      if (phase === 'run') watch(ms);
    }
    world.sky.position.x = camera.position.x; world.sky.position.z = camera.position.z;
    gl.render(world.scene, camera);
  }

  function close() {
    if (closed) return;
    closed = true; gl.setAnimationLoop(null); ro.disconnect(); document.body.classList.remove('driving');
    removeEventListener('keydown', key); removeEventListener('keyup', key); document.removeEventListener('visibilitychange', hide);
    engine?.a.stop(); engine?.b.stop(); engine?.g.disconnect();
    clear(); world?.dispose(); kit.dispose(); gl.dispose(); gl.forceContextLoss(); root.remove();
  }
  gl.setAnimationLoop(frame);
  return { state, snap, cover, picker, roads, close, gl, input, get race() { return race; }, get own() { return own; }, get phase() { return phase; }, get level() { return level; } };
}
export type RaceView = ReturnType<typeof openRace>;
