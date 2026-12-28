// Poyga ekrani: garaj, sanoq, poyga, natija. Faqat tanlanganda yuklanadi (main.ts dagi import()).
import * as THREE from 'three';
import './race.css';
import { h, icon } from '../dom';
import { audio, muted, sfx } from '../sound';
import { buildTrack, CARS, lapOf, LAPS, makeRace, speedOf, standings, step, type Input, type Race } from './sim';
import { Garage } from './car';
import { buildWorld } from './world';

const BOTS = ['Botir', 'Gulnora', 'Sardor', 'Malika', 'Jahongir'];
const SPARE = 0xf2f4ff; // beshinchi botga mashina yetmaydi, oq rangda takrorlanadi
// Tiniqlik pog'onalari. Kadr kechiksa keyingisiga tushadi, ko'rish masofasi ham qisqaradi
const DPR = [1.75, 1.35, 1.1, 0.9, 0.72, 0.58];
const store = {
  get: (k: string) => { try { return localStorage.getItem('108.race.' + k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem('108.race.' + k, v); } catch { /* xususiy rejim */ } },
};
const clock = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

export function openRace(opts: { name: string; onExit: () => void }) {
  const track = buildTrack(), canvas = h('canvas.rgl') as HTMLCanvasElement, ui = h('div.rui'), root = h('div.race', {}, canvas, ui);
  document.body.append(root);
  const touch = matchMedia('(pointer: coarse)').matches;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance', stencil: false });
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 350);
  const world = buildWorld(track), scene = world.scene, garageKit = new Garage(BOTS.length + 1);
  let spin: number[] = [];
  scene.add(garageKit.wheels);
  let carId = Math.max(0, CARS.findIndex((c) => c.id === store.get('car')));
  let race: Race | null = null, meshes: THREE.Group[] = [];
  let phase: 'garage' | 'count' | 'run' | 'done' = 'garage', paused = false, count = 0, closed = false;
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
  function resize() {
    const w = root.clientWidth, hh = root.clientHeight; if (!w || !hh) return;
    gl.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(root);

  // ---------- motor tovushi ----------
  let engine: { a: OscillatorNode; b: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  function hum(v: number) {
    if (!engine) {
      const c = audio(), a = c.createOscillator(), b = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; g.gain.value = 0; a.connect(f); b.connect(f); f.connect(g).connect(c.destination); a.start(); b.start();
      engine = { a, b, f, g };
    }
    const t = engine.g.context.currentTime, gear = v < 0.02 ? 0 : (v * 4.2) % 1, rpm = 48 + v * 55 + gear * 42;
    engine.a.frequency.setTargetAtTime(rpm, t, 0.05); engine.b.frequency.setTargetAtTime(rpm / 2, t, 0.05); engine.f.frequency.setTargetAtTime(260 + v * 900, t, 0.08);
    engine.g.gain.setTargetAtTime(muted || paused || (phase !== 'run' && phase !== 'count') ? 0 : 0.035 + v * 0.03, t, 0.08);
  }

  // ---------- boshqaruv ----------
  const held = { left: false, right: false, brake: false };
  const apply = () => { input.steer = (held.right ? 1 : 0) - (held.left ? 1 : 0); input.brake = held.brake; };
  const pad = (k: keyof typeof held, label: string) => {
    const b = h(`button.pad.${k}`, { 'aria-label': label }, icon(k)), set = (v: boolean) => { held[k] = v; b.classList.toggle('on', v); apply(); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => set(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    return b;
  };
  const KEYS: Record<string, keyof typeof held> = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'brake', KeyS: 'brake', Space: 'brake' };
  const key = (e: KeyboardEvent) => {
    if (e.code === 'Escape' && e.type === 'keydown' && (phase === 'run' || phase === 'count')) return pause(!paused);
    const k = KEYS[e.code]; if (!k || (phase !== 'run' && phase !== 'count') || paused) return;
    e.preventDefault(); held[k] = e.type === 'keydown'; apply();
  };
  addEventListener('keydown', key); addEventListener('keyup', key);
  const drop = () => { held.left = held.right = held.brake = false; apply(); };
  const hide = () => { if (document.hidden) { drop(); if (phase === 'run' || phase === 'count') pause(true); hum(0); } else void awake(); };
  document.addEventListener('visibilitychange', hide);
  let lock: WakeLockSentinel | undefined;
  async function awake() { try { lock = await navigator.wakeLock?.request('screen'); if (closed) void lock?.release(); } catch { /* shart emas */ } }
  void awake();

  // ---------- garaj ----------
  let show: THREE.Group | null = null;
  const free = (g: THREE.Group) => { scene.remove(g); g.children.forEach((m) => (m as THREE.Mesh).geometry.dispose()); };
  function clearCars() { meshes.forEach(free); meshes = []; if (show) free(show); show = null; race = null; garageKit.wheels.count = 0; }
  function garage() {
    phase = 'garage'; paused = false; clearCars();
    const bar = (label: string, v: number) => h('div.stat', {}, h('span', {}, label), h('i', {}, h('b', { style: `transform:scaleX(${v})` })));
    const draw = () => {
      const c = CARS[carId]; if (show) free(show);
      show = garageKit.car(c); show.position.set(track.x[0], 0, track.z[0]); scene.add(show);
      const norm = (k: 'top' | 'acc' | 'turn') => { const all = CARS.map((x) => x[k]), lo = Math.min(...all), hi = Math.max(...all); return 0.45 + (0.55 * (c[k] - lo)) / (hi - lo); };
      const go = (d: number) => () => { carId = (carId + d + CARS.length) % CARS.length; store.set('car', CARS[carId].id); draw(); };
      const best = Number(store.get('best'));
      ui.replaceChildren(
        h('div.rtop', {}, h('button.rbtn', { 'aria-label': 'Chiqish', onclick: close }, icon('close')), h('b', {}, 'Neon poyga'), h('span', {}, best ? `Rekord ${clock(best)}` : '')),
        h('div.garage', {},
          h('div.pickcar', {}, h('button.rbtn', { 'aria-label': 'Oldingi mashina', onclick: go(-1) }, icon('left')), h('h2', {}, c.name), h('button.rbtn', { 'aria-label': 'Keyingi mashina', onclick: go(1) }, icon('right'))),
          h('div.stats', {}, bar('Tezlik', norm('top')), bar('Tezlanish', norm('acc')), bar('Burilish', norm('turn'))),
          h('p', {}, `Tungi shahar, ${LAPS} aylana, 5 ta raqib`),
          h('button.btn.main', { onclick: start }, 'Poygani boshlash')));
    };
    draw();
  }

  // ---------- poyga ----------
  type Hud = { place: HTMLElement; lap: HTMLElement; speed: HTMLElement; time: HTMLElement; big: HTMLElement; map: CanvasRenderingContext2D; base: HTMLCanvasElement; at: (x: number, z: number) => [number, number] };
  let hud: Hud | null = null, hudAt = 0;
  function start() {
    audio(); clearCars();
    race = makeRace(track, CARS[carId], opts.name, BOTS);
    let dup = 0;
    const used = new Set<string>([CARS[carId].id]);
    meshes = race.cars.map((c) => { const again = c.bot && used.has(c.spec.id) && ++dup > 0; used.add(c.spec.id); const m = garageKit.car(c.spec, again ? SPARE : undefined); scene.add(m); return m; });
    spin = race.cars.map(() => 0);
    phase = 'count'; paused = false; count = 3.4; drop(); camYaw = race.me.heading; tuned = false; frames = sum = before = useless = 0;

    const S = 104, map = h('canvas.map', { width: S * 2, height: S * 2, 'aria-hidden': 'true' }) as HTMLCanvasElement, base = document.createElement('canvas'); base.width = base.height = S * 2;
    const x0 = Math.min(...track.x), x1 = Math.max(...track.x), z0 = Math.min(...track.z), z1 = Math.max(...track.z), k = (S * 2 - 24) / Math.max(x1 - x0, z1 - z0);
    const at = (x: number, z: number): [number, number] => [S + (x - (x0 + x1) / 2) * k, S + (z - (z0 + z1) / 2) * k];
    const b = base.getContext('2d')!; b.lineJoin = 'round'; b.beginPath(); for (let i = 0; i < track.n; i += 2) b.lineTo(...at(track.x[i], track.z[i])); b.closePath();
    b.strokeStyle = 'rgba(8,5,22,.75)'; b.lineWidth = 15; b.stroke(); b.strokeStyle = '#cfc8ff'; b.lineWidth = 7; b.stroke();
    hud = { place: h('b.place'), lap: h('span'), speed: h('b'), time: h('span'), big: h('div.big', { role: 'status' }), map: map.getContext('2d')!, base, at };
    ui.replaceChildren(
      h('div.rtop.hud', {}, h('div.pos', {}, hud.place, h('div', {}, hud.lap, hud.time)), h('button.rbtn', { 'aria-label': 'Pauza', onclick: () => pause(true) }, icon('pause'))),
      map, hud.big, h('div.speed', {}, hud.speed, 'km/soat'),
      h('div.pads', {}, pad('left', 'Chapga'), pad('brake', 'Tormoz'), pad('right', 'O‘ngga')));
    drawHud(true);
  }
  const text = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
  function drawHud(all = false) {
    if (!race || !hud) return;
    const me = race.me, u = hud;
    text(u.place, `${standings(race).indexOf(me) + 1}/${race.cars.length}`); text(u.lap, `Aylana ${lapOf(track, me)}/${LAPS}`);
    text(u.time, clock(race.time)); text(u.speed, String(Math.round(Math.max(0, speedOf(me)) * 3.6)));
    if (phase === 'run') { const back = me.lost > 0.7; if (back) text(u.big, 'Teskari!'); else if (race.time > 1.2) text(u.big, ''); }
    const g = u.map; g.clearRect(0, 0, 208, 208); g.drawImage(u.base, 0, 0);
    for (const c of race.cars) { const [x, y] = u.at(c.x, c.z), mine = c === me; g.beginPath(); g.arc(x, y, mine ? 10 : 7, 0, 7); g.fillStyle = mine ? '#fff' : '#' + c.spec.color.toString(16).padStart(6, '0'); g.fill(); if (mine) { g.strokeStyle = '#e8203c'; g.lineWidth = 5; g.stroke(); } }
    if (all) text(u.big, '3');
  }
  let menu: HTMLElement | null = null;
  function pause(on: boolean) {
    if (on === paused) return;
    paused = on; menu?.remove(); menu = null; drop();
    if (on) ui.append((menu = h('div.rmenu', { role: 'dialog', 'aria-label': 'Pauza' }, h('h2', {}, 'Pauza'), h('button.btn.main', { onclick: () => pause(false) }, 'Davom etish'), h('button.btn', { onclick: start }, 'Boshidan'), h('button.btn', { onclick: garage }, 'Mashina almashtirish'), h('button.btn.danger', { onclick: close }, 'Chiqish'))));
  }
  function finish() {
    if (!race) return;
    phase = 'done'; drop();
    const place = standings(race).indexOf(race.me) + 1, t = race.me.done!, best = Number(store.get('best')), record = !best || t < best;
    if (record) store.set('best', String(t));
    (place <= 3 ? sfx.win : sfx.lose)();
    const list = h('ol.rlist');
    const fill = () => { if (phase !== 'done' || !race || closed) return; list.replaceChildren(...standings(race).map((c, i) => h('li', { class: c === race!.me ? 'me' : '' }, h('b', {}, i + 1), h('span', {}, c === race!.me ? 'Siz' : c.name), h('small', {}, c.spec.name), h('i', {}, c.done == null ? 'yo‘lda' : clock(c.done))))); if (race.cars.some((c) => c.done == null)) setTimeout(fill, 500); };
    fill();
    ui.replaceChildren(h('div.rmenu.end', { role: 'dialog', 'aria-label': 'Natija' }, h('h2', {}, place === 1 ? 'Siz yutdingiz!' : `Siz ${place}-o‘rinda`), h('p', {}, record ? `Yangi rekord: ${clock(t)}` : `Vaqtingiz ${clock(t)}, rekord ${clock(best)}`), list,
      h('button.btn.main', { onclick: start }, 'Yana poyga'), h('div.row', {}, h('button.btn', { onclick: garage }, 'Mashina almashtirish'), h('button.btn', { onclick: close }, 'Chiqish'))));
  }

  // ---------- kadr ----------
  let last = 0, camYaw = 0, fov = 60, shake = 0;
  const look = new THREE.Vector3();
  function frame(now: number) {
    if (closed) return;
    const ms = now - last, dt = Math.min(0.1, Math.max(0, ms / 1000)); last = now;
    if (paused) { hum(0); return; } // pauzada chizilmaydi, batareya tejaladi
    if (phase === 'garage') {
      const a = now / 3200, tall = camera.aspect < 1;
      if (show) { show.rotation.y = a; garageKit.roll(0, show, 0, -0.5); }
      const side = !tall && root.clientHeight <= 560, d = tall ? 12.5 : side ? 8.5 : 7; camera.position.set(track.x[0] + d, 2.5, track.z[0] + 2);
      // mashina panel yopmagan joyda ko'rinsin
      look.set(track.x[0], tall ? -1.6 : side ? 0.6 : -0.9, track.z[0] - (side ? 2.1 : 0)); if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
      camera.lookAt(look);
    } else if (race) {
      if (phase === 'count') {
        const was = Math.ceil(count - 0.4); count -= dt; const n = Math.ceil(count - 0.4);
        if (n !== was) { if (n > 0) { text(hud!.big, String(n)); sfx.msg(); } else { text(hud!.big, 'Ketdik!'); sfx.uno(); phase = 'run'; } }
      } else {
        const k = Math.max(1, Math.ceil(dt * 60 - 0.01));
        for (let i = 0; i < k; i++) { step(race, input, dt / k); if (race.me.hit > 5) shake = Math.min(0.5, race.me.hit * 0.02); }
        if (phase === 'run' && race.me.done != null) finish();
      }
      for (let i = 0; i < meshes.length; i++) { const c = race.cars[i], m = meshes[i]; m.position.set(c.x, 0, c.z); m.rotation.y = -c.heading - c.steer * 0.07; m.children[0].rotation.x = m.children[1].rotation.x = c.steer * 0.05; spin[i] += (speedOf(c) * dt) / 0.345; garageKit.roll(i, m, spin[i], c.steer); } // tagidagi nur qiyshaymaydi, yo'lga botmasin
      const me = race.me, v = Math.max(0, speedOf(me)), rate = v / me.spec.top;
      let d = me.heading - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); camYaw += d * (1 - Math.exp(-dt * 6.5));
      shake *= Math.exp(-dt * 7);
      const back = 7.2 + rate * 1.4, cx = Math.cos(camYaw), cz = Math.sin(camYaw), j = shake * Math.sin(now * 0.09);
      camera.position.set(me.x - cx * back, 3 + j, me.z - cz * back); look.set(me.x + cx * 7, 0.9 + j, me.z + cz * 7);
      const want = (camera.aspect < 1 ? 70 : 54) + rate * 12;
      if (Math.abs(want - fov) > 0.05) { fov += (want - fov) * (1 - Math.exp(-dt * 4)); camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.lookAt(look);
      hum(rate);
      if (now - hudAt > 100 && phase !== 'done') { hudAt = now; drawHud(); }
      if (phase === 'run') watch(ms);
    }
    world.sky.position.x = camera.position.x; world.sky.position.z = camera.position.z;
    gl.render(scene, camera);
  }

  function close() {
    if (closed) return;
    closed = true; gl.setAnimationLoop(null); ro.disconnect();
    removeEventListener('keydown', key); removeEventListener('keyup', key); document.removeEventListener('visibilitychange', hide);
    engine?.a.stop(); engine?.b.stop(); engine?.g.disconnect(); void lock?.release();
    scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.MeshBasicMaterial | undefined; mat?.map?.dispose(); mat?.dispose(); });
    garageKit.dispose(); gl.dispose(); gl.forceContextLoss(); root.remove(); opts.onExit();
  }

  garage(); quality(); gl.compile(scene, camera);
  gl.setAnimationLoop(frame);
  return { close, gl, get race() { return race; }, get level() { return level; }, input };
}
