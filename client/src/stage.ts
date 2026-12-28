import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Character } from './character';
import { cell, isUno } from './dom';
import type { Pair } from './net';
import { buildRoom, buildTable, buildTea, chairMesh, TABLE_Y } from './interior';

const CW = 0.066, CH = CW * 1.4;
const BOUT = 2.6; // Durak kartalari: 3D da faqat uchadi, yotgani tiniq o'qilishi uchun HTML da chiziladi (main.ts renderBout)
const PILE = 2.35; // stoldagi karta kattaligi: telefonda o'qilishi uchun

export type Seat = { id: string; avatar: string };
type Player = { id: string; avatar: string; seat: THREE.Group; ch?: Character; dead?: boolean; count: number };
type Fly = { mesh: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; q0: THREE.Quaternion; q1: THREE.Quaternion; s0: number; s1: number; t: number; dur: number; arc: number; done?: () => void };

function cardGeometry({ col, row, cols, rows }: ReturnType<typeof cell>) {
  const r = 0.0045, w = CW / 2, h = CH / 2;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -Math.PI / 2, 0); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2);
  s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5);
  const g = new THREE.ShapeGeometry(s, 4);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (col + 0.004 + ((p.getX(i) + w) / CW) * 0.992) / cols, 1 - (row + 0.004 + (1 - (p.getY(i) + h) / CH) * 0.992) / rows);
  return g;
}

export class Stage {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.05, 20);
  onPlates: (list: { id: string; x: number; y: number; visible: boolean }[]) => void = () => {};
  onDeckTap: () => void = () => {};
  onLoaded: () => void = () => {};
  focus: string | null = null; // navbatdagi o'yinchi
  speaker: string | null = null;
  me = '';
  private table = buildTable();
  private tea = buildTea();
  private players = new Map<string, Player>();
  private order: string[] = [];
  private mat!: THREE.MeshStandardMaterial;
  private unoMat: THREE.MeshStandardMaterial | null = null;
  private thick = 0.00032;
  private backGeo = cardGeometry({ col: 9, row: 0, cols: 10, rows: 4 });
  private geos = new Map<string, THREE.BufferGeometry>();
  private pile = new THREE.Group();
  private deck!: THREE.Group;
  private deckBody!: THREE.Mesh;
  private flies: Fly[] = [];
  private pileTop: string | null = null;
  private pan = 0; private panTo = 0; private autoPan = 0; private lastDrag = 0;
  private clock = new THREE.Timer();
  private bout = new Map<string, THREE.Mesh>(); // Durak: stoldagi hujum va yopish kartalari
  private boutNext: Pair[] | null = null; private boutHold = 0;
  private trump: THREE.Mesh | null = null;
  private size = { a: 0.8, b: 0.8 };
  private bottom = 0.25;
  private frames = 0; private slow = 0; private dpr = 1; private running = true;
  private pilePos = new THREE.Vector3(0.105, TABLE_Y + 0.002, 0.14);
  private deckPos = new THREE.Vector3(-0.11, TABLE_Y, 0.11);

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.dpr = Math.min(devicePixelRatio, 2);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.22;
    this.scene.background = new THREE.Color(0x0c1415);
    buildRoom(this.scene);
    this.scene.add(this.table, this.tea, this.pile);

    this.mat = this.cardMat('/cards.webp');

    this.deck = new THREE.Group();
    this.deckBody = new THREE.Mesh(new THREE.BoxGeometry(CW * 0.985, CH * 0.985, 1), new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.8 }));
    this.deckBody.castShadow = this.deckBody.receiveShadow = true;
    const top = new THREE.Mesh(this.backGeo, this.mat); top.name = 'top'; top.receiveShadow = true;
    this.deck.add(this.deckBody, top);
    this.deck.rotation.set(-Math.PI / 2, 0, 0.12); this.deck.scale.setScalar(PILE); this.deck.visible = false;
    this.scene.add(this.deck);

    this.gestures();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    this.resize();
    document.addEventListener('visibilitychange', () => { this.running = !document.hidden && !this.asleep; if (this.running) { this.clock.reset(); this.renderer.setAnimationLoop(this.tick); } else this.renderer.setAnimationLoop(null); });
    this.renderer.setAnimationLoop(this.tick);
  }

  private asleep = false;
  /** Poyga paytida stol umuman chizilmaydi */
  sleep(on: boolean) { this.asleep = on; this.clock.reset(); this.renderer.setAnimationLoop(on ? null : this.tick); }

  private cardMat(url: string) {
    const tex = new THREE.TextureLoader().load(url);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  }
  /** UNO rasmlari faqat kerak bo'lganda yuklanadi. Koloda 108 ta karta, shuning uchun yupqaroq */
  setKind(kind: string) {
    if (kind === 'uno' && !this.unoMat) { this.unoMat = this.cardMat('/uno.webp'); this.unoMat.color.setScalar(0.6); } // chiroq ostida ranglar oqarib ketmasin
    this.thick = kind === 'uno' ? 0.00014 : 0.00032;
    if (kind === 'durak') { this.deckPos.set(0.34, TABLE_Y, -0.42); this.pilePos.set(0, TABLE_Y + 0.002, 0.1); }
    else { this.deckPos.set(-0.11, TABLE_Y, 0.11); this.pilePos.set(0.105, TABLE_Y + 0.002, 0.14); }
  }
  private face(card: string) { return new THREE.Mesh(this.geo(card), isUno(card) && this.unoMat ? this.unoMat : this.mat); }

  private geo(card: string) {
    let g = this.geos.get(card);
    if (!g) this.geos.set(card, (g = cardGeometry(cell(card))));
    return g;
  }

  /** Pastdagi panel ekranning qancha qismini yopib turibdi (0..1) */
  setBottom(f: number) { if (Math.abs(f - this.bottom) > 0.005) { this.bottom = f; this.resize(); } }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    const free = h * (1 - this.bottom);
    const asp = w / free;
    this.camera.aspect = asp;
    this.camera.fov = asp < 0.75 ? 62 : asp < 1.2 ? 52 : 42;
    // sahna faqat ochiq qismga markazlanadi, pastini panel yopadi
    this.camera.setViewOffset(w, free, 0, 0, w, h);
    this.camera.updateProjectionMatrix();
    const k = THREE.MathUtils.clamp((asp - 0.5) / 1.1, 0, 1);
    const grow = 1 + this.crowd * 0.07; // 6 kishidan oshsa stol kattalashadi
    this.size = { a: (0.66 + k * 0.36) * grow, b: (0.74 - k * 0.02) * grow };
    this.table.scale.set(this.size.a, 1, this.size.b);
    this.tea.position.set(-this.size.a * 0.42, TABLE_Y, -this.size.b * 0.42);
    this.place();
  }

  /** 5 tadan ortiq raqib soni */
  private get crowd() { return Math.max(0, this.order.length - 5); }

  setSeats(seats: Seat[], me: string) {
    this.me = me;
    // men doim ekran oldidaman, qolganlar soat yo'nalishi bo'yicha
    const i = seats.findIndex((s) => s.id === me);
    const others = i < 0 ? seats : [...seats.slice(i + 1), ...seats.slice(0, i)];
    for (const [id, p] of this.players) {
      const s = others.find((x) => x.id === id);
      if (!s || s.avatar !== p.avatar) { p.dead = true; p.ch?.dispose(); p.seat.removeFromParent(); this.players.delete(id); }
    }
    for (const s of others) if (!this.players.has(s.id)) {
      const p: Player = { ...s, seat: new THREE.Group(), count: 0 };
      p.seat.add(chairMesh());
      this.scene.add(p.seat);
      this.players.set(s.id, p);
      Character.create(s.avatar, this.backGeo, this.mat).then((ch) => {
        if (p.dead) return ch.dispose();
        p.ch = ch; p.seat.add(ch.group); ch.setCards(p.count); this.onLoaded();
      }).catch((e) => console.error('model', e));
    }
    this.order = others.map((s) => s.id);
    this.resize(); this.place();
  }

  private place() {
    const n = this.order.length, k = THREE.MathUtils.clamp((this.camera.aspect - 0.5) / 1.1, 0, 1);
    const T = [0, 0, 0.46, 0.72, 0.88, 1.0, 1.12, 1.24, 1.36, 1.48][n] + k * [0, 0, 0.16, 0.25, 0.3, 0.3, 0.3, 0.3, 0.28, 0.25][n];
    this.order.forEach((id, i) => {
      const t = n > 1 ? -T + (2 * T * i) / (n - 1) : 0;
      const s = this.players.get(id)!.seat;
      s.position.set(Math.sin(t) * (this.size.a + 0.27), 0, -Math.cos(t) * (this.size.b + 0.27));
      s.rotation.y = Math.atan2(-s.position.x, 0.1 - s.position.z);
    });
  }

  character(id: string) { return this.players.get(id)?.ch; }

  setCounts(counts: { id: string; count: number }[]) {
    for (const c of counts) { const p = this.players.get(c.id); if (p) { p.count = c.count; p.ch?.setCards(c.count); } }
  }

  setTable(top: string | null, discardCount: number, deckCount: number) {
    this.deck.visible = deckCount > 0;
    const th = Math.max(0.0004, deckCount * this.thick);
    this.deckBody.scale.z = th; this.deckBody.position.z = th / 2;
    this.deck.getObjectByName('top')!.position.z = th + 0.0003;
    this.deck.position.copy(this.deckPos);
    if (!top) { this.pile.clear(); this.pileTop = null; return; }
    if (top !== this.pileTop && !this.flies.some((f) => f.mesh.userData.card === top)) this.drop(top);
    while (this.pile.children.length > Math.min(8, discardCount)) this.pile.remove(this.pile.children[0]);
  }

  private pileSpot() { return { rot: (Math.random() - 0.5) * 0.5, x: (Math.random() - 0.5) * 0.025, z: (Math.random() - 0.5) * 0.025 }; }
  private drop(card: string, spot = this.pileSpot()) {
    const m = this.face(card);
    m.scale.setScalar(PILE); m.receiveShadow = true;
    m.rotation.set(-Math.PI / 2, 0, spot.rot);
    m.position.copy(this.pilePos).add(new THREE.Vector3(spot.x, 0, spot.z));
    this.pile.add(m); this.pileTop = card;
    this.pile.children.forEach((c, i) => (c.position.y = TABLE_Y + 0.002 + i * 0.0009));
  }

  private origin(id: string) {
    if (id === this.me) return new THREE.Vector3(0, 0.95, this.size.b + 0.12);
    const p = this.players.get(id);
    return p ? p.seat.localToWorld(new THREE.Vector3(0.06, 0.98, 0.42)) : new THREE.Vector3(0, 1, -1);
  }

  // ---------- Durak ----------
  private slot(list: Pair[], card: string) {
    const i = list.findIndex((p) => p.a === card || p.d === card), n = list.length, beat = list[i]?.d === card;
    const row = Math.floor(i / 3), inRow = Math.min(3, n - row * 3);
    const x = ((i % 3) - (inRow - 1) / 2) * 0.245 + (beat ? 0.035 : -0.01), z = (n > 3 ? -0.13 + row * 0.34 : 0.06) + (beat ? 0.085 : 0);
    return { pos: new THREE.Vector3(x, TABLE_Y + (beat ? 0.004 : 0.002), z), rot: beat ? -0.16 : 0.05 };
  }
  private layBout(list: Pair[]) {
    const cards = list.flatMap((p) => (p.d ? [p.a, p.d] : [p.a]));
    for (const [c, m] of this.bout) if (!cards.includes(c)) { m.removeFromParent(); this.bout.delete(c); }
    for (const c of cards) {
      let m = this.bout.get(c);
      if (!m) { m = this.face(c); m.scale.setScalar(BOUT); m.receiveShadow = m.castShadow = true; this.scene.add(m); this.bout.set(c, m); }
      const s = this.slot(list, c);
      m.position.copy(s.pos); m.rotation.set(-Math.PI / 2, 0, s.rot);
      m.visible = false;
    }
  }
  /** Stoldagi juftliklar va koloda tagidagi ochiq kozir */
  setBout(list: Pair[], trump: string | null, deckCount: number) {
    if (this.boutHold) this.boutNext = list; else this.layBout(list);
    if (this.trump?.userData.trump !== trump) {
      this.trump?.removeFromParent(); this.trump = null;
      if (trump) {
        const m = (this.trump = this.face(trump)); m.userData.trump = trump; m.scale.setScalar(PILE); m.receiveShadow = true;
        m.rotation.set(-Math.PI / 2, 0, 0.12 + Math.PI / 2); m.position.copy(this.deckPos).add(new THREE.Vector3(-0.1, 0.001, 0.012)); this.scene.add(m);
      }
    }
    if (trump) this.deck.visible = deckCount > 1;
  }
  /** Oxirgi holatni biroz ko'rsatib turadi, keyin kartalarni olgan odamga yoki bitoga suradi */
  endBout(list: Pair[], taker: string | null, done?: () => void) {
    clearTimeout(this.boutHold); this.boutNext = []; this.layBout(list);
    this.boutHold = window.setTimeout(() => {
      this.boutHold = 0;
      const to = taker ? this.origin(taker) : new THREE.Vector3(-this.size.a * 0.85, TABLE_Y + 0.02, 0.05);
      for (const [c, m] of this.bout) {
        const q = m.quaternion.clone(), mesh = this.face(c);
        this.fly({ mesh, from: m.position.clone(), to, q0: q, q1: q.clone(), s0: BOUT, s1: taker ? 1.1 : 0.5, dur: 0.45, arc: 0.06 }, 0);
      }
      this.layBout([]); this.layBout(this.boutNext ?? []); done?.();
    }, 1250);
  }
  private clearBout() { clearTimeout(this.boutHold); this.boutHold = 0; this.layBout([]); }
  /** Durakda karta o'z juftligi ustiga uchadi */
  playTo(id: string, card: string, list: Pair[], done?: () => void) {
    const s = this.slot(list, card), mine = id === this.me;
    this.players.get(id)?.ch?.reachFor(this.pilePos);
    const mesh = this.face(card); mesh.castShadow = true; mesh.userData.card = card;
    this.fly({ mesh, from: this.origin(id), to: s.pos.clone().setY(TABLE_Y + 0.01), q0: new THREE.Quaternion().setFromEuler(new THREE.Euler(mine ? -0.7 : 0.5, mine ? 0 : Math.PI, 0.4)), q1: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, s.rot)), s0: 1.5, s1: BOUT, dur: 0.5, arc: 0.1, done }, mine ? 0 : 0.22);
  }

  /** Karta tashlash */
  play(id: string, card: string, done?: () => void) {
    const spot = this.pileSpot();
    this.players.get(id)?.ch?.reachFor(this.pilePos);
    const mesh = this.face(card); mesh.castShadow = true; mesh.userData.card = card;
    this.pileTop = card;
    const from = this.origin(id), q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(id === this.me ? -0.7 : 0.5, id === this.me ? 0 : Math.PI, 0.4));
    this.fly({ mesh, from, to: this.pilePos.clone().add(new THREE.Vector3(spot.x, 0.01, spot.z)), q0, q1: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, spot.rot)), s0: 1.5, s1: PILE, dur: 0.5, arc: 0.1, done: () => { this.drop(card, spot); done?.(); } }, id === this.me ? 0 : 0.22);
  }

  /** Kolodadan karta olish */
  draw(id: string, n: number, delay = 0, each?: () => void) {
    if (id !== this.me) setTimeout(() => this.players.get(id)?.ch?.reachFor(this.deckPos), delay * 1000);
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(this.backGeo, this.mat); mesh.castShadow = true;
      const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.1));
      this.fly({ mesh, from: this.deckPos.clone().setY(TABLE_Y + 0.03), to: this.origin(id), q0: flat, q1: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, 0, 0)), s0: PILE, s1: 1.1, dur: 0.48, arc: 0.12, done: each }, delay + 0.18 + i * 0.2);
    }
  }

  deal(ids: string[], per: number, tick: () => void) {
    this.pile.clear(); this.pileTop = null; this.clearBout();
    let k = 0;
    for (let r = 0; r < per; r++) for (const id of ids) {
      const mesh = new THREE.Mesh(this.backGeo, this.mat);
      const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0.1));
      this.fly({ mesh, from: this.deckPos.clone().setY(TABLE_Y + 0.03), to: this.origin(id), q0: flat, q1: flat.clone(), s0: PILE, s1: 1, dur: 0.34, arc: 0.06, done: k % 2 ? undefined : tick }, 0.2 + k * (1.7 / (per * ids.length))); k++;
    }
  }

  private fly(f: Omit<Fly, 't'>, delay: number) {
    f.mesh.position.copy(f.from); f.mesh.quaternion.copy(f.q0); f.mesh.scale.setScalar(f.s0); f.mesh.visible = false;
    this.scene.add(f.mesh); this.flies.push({ ...f, t: -delay });
  }

  private gestures() {
    let x0 = 0, y0 = 0, p0 = 0, moved = false;
    const el = this.canvas;
    el.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; p0 = this.panTo; moved = false; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 8) moved = true;
      if (moved) { this.panTo = THREE.MathUtils.clamp(p0 + (dx / el.clientWidth) * 1.3, -0.75, 0.75); this.lastDrag = performance.now(); }
    });
    el.addEventListener('pointerup', (e) => {
      if (moved || !this.deck.visible) return;
      const v = this.deckPos.clone().project(this.camera), r = el.getBoundingClientRect();
      const [px, py] = this.toScreen(v, r.width, r.height);
      if (Math.hypot(px - (e.clientX - r.left), py - (e.clientY - r.top)) < 58 && Math.hypot(e.clientX - x0, e.clientY - y0) < 12) this.onDeckTap();
    });
  }
  // setViewOffset proyeksiyaga kirgan, shuning uchun NDC butun kanvasga tegishli
  private toScreen(v: THREE.Vector3, w: number, h: number) { return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h]; }

  private tick = () => {
    this.clock.update();
    const raw = this.clock.getDelta(), dt = Math.min(raw, 0.05);
    this.quality(raw);
    this.step(dt);
    if (this.frames++ % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  };

  /** Telefon qiynalsa, tiniqlikni bosqichma-bosqich tushiradi */
  private quality(raw: number) {
    if (raw > 0.2) return;
    this.slow = this.slow * 0.97 + (raw > 0.03 ? 0.03 : 0);
    if (this.frames > 150 && this.slow > 0.6 && this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.35); this.slow = 0; this.frames = 0; this.resize(); }
  }

  step(dt: number) {
    const tmp = new THREE.Vector3();
    const e = 1 - Math.exp(-dt * 3);
    // kamera: navbatdagi odam tomonga yengil buriladi, barmoq bilan ham aylantirsa bo'ladi
    const f = this.focus && this.focus !== this.me ? this.players.get(this.focus) : null;
    if (performance.now() - this.lastDrag > 3500) this.panTo *= 1 - e * 0.5;
    const narrow = this.camera.aspect < 0.9 ? 0.32 : 0.1;
    this.autoPan += ((f ? -f.seat.position.x * narrow : 0) - this.autoPan) * e * 0.6;
    this.pan += (this.panTo - this.pan) * (1 - Math.exp(-dt * 12));
    // odam ko'p bo'lsa tor ekranda kamera orqaroqqa chekinadi
    const yaw = this.pan + this.autoPan, z = this.size.b + (this.camera.aspect < 0.9 ? 0.66 + [0, 0, 0, 0, 0.2, 0.55][Math.min(5, this.order.length)] : 0.55) + this.crowd * 0.05;
    this.camera.position.set(0, 1.62, z);
    const d = z + this.size.b * 0.55;
    this.camera.lookAt(-Math.sin(yaw) * d, 0.93, z - Math.cos(yaw) * d);
    this.camera.updateMatrixWorld();

    // hamma navbatdagi yoki gapirayotgan odamga qaraydi
    const target = this.speaker ?? this.focus, spots: Parameters<Stage['onPlates']>[0] = [];
    for (const p of this.players.values()) {
      const ch = p.ch;
      if (ch) {
        if (target === p.id || !target) ch.lookAt.copy(this.focus === p.id ? tmp.copy(this.pilePos) : this.camera.position);
        else if (target === this.me) ch.lookAt.copy(this.camera.position).setY(1.4);
        else { const o = this.players.get(target); if (o?.ch) o.ch.headWorld(ch.lookAt); else ch.lookAt.copy(this.pilePos); }
        ch.update(dt);
      }
      p.seat.localToWorld(tmp.set(0, 1.5, 0.05)).project(this.camera);
      const [x, y] = this.toScreen(tmp, this.canvas.clientWidth, this.canvas.clientHeight);
      spots.push({ id: p.id, x, y, visible: tmp.z < 1 });
    }
    this.onPlates(spots);
    for (const fl of [...this.flies]) {
      fl.t += dt;
      if (fl.t < 0) continue;
      fl.mesh.visible = true;
      const k = Math.min(1, fl.t / fl.dur), s = k * k * (3 - 2 * k);
      fl.mesh.position.lerpVectors(fl.from, fl.to, s); fl.mesh.position.y += Math.sin(k * Math.PI) * fl.arc;
      fl.mesh.quaternion.slerpQuaternions(fl.q0, fl.q1, s); fl.mesh.scale.setScalar(fl.s0 + (fl.s1 - fl.s0) * s);
      if (k >= 1) { fl.mesh.removeFromParent(); this.flies.splice(this.flies.indexOf(fl), 1); fl.done?.(); }
    }
  }
}
