import * as THREE from 'three';

export const TABLE_Y = 0.76;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

const speckle = (g: CanvasRenderingContext2D, n: number, w: number, h: number, alpha: number, light = '255,255,255') => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : light},${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.5, 1 + Math.random() * 1.5);
  }
};

/** Devordagi so'zana */
function suzani(g: CanvasRenderingContext2D, W: number, H: number) {
  g.fillStyle = '#e4d6bb'; g.fillRect(0, 0, W, H);
  const red = '#8f1d2c', deep = '#5d1220', ochre = '#c98a2b', ink = '#1d3a4c', green = '#4f6b43';
  const flower = (x: number, y: number, r: number) => {
    g.save(); g.translate(x, y);
    for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.fillStyle = i % 2 ? green : ink; g.beginPath(); g.ellipse(0, -r * 1.12, r * 0.09, r * 0.2, 0, 0, 7); g.fill(); }
    for (const [k, col] of [[1, red], [0.8, '#e4d6bb'], [0.72, deep], [0.5, ochre], [0.36, red], [0.17, ink]] as const) {
      g.fillStyle = col; g.beginPath();
      for (let i = 0; i <= 64; i++) { const an = (i / 64) * Math.PI * 2, rr = r * k * (1 + 0.07 * Math.cos(an * 12)); g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); }
      g.fill();
    }
    g.restore();
  };
  g.strokeStyle = green; g.lineWidth = 5;
  for (let y = 0; y < 3; y++) for (let x = 0; x < 2; x++) { g.beginPath(); g.arc(W * (0.32 + x * 0.36), H * (0.24 + y * 0.26), W * 0.2, 0, 7); g.stroke(); }
  flower(W / 2, H / 2, W * 0.2);
  for (const [x, y] of [[0.27, 0.25], [0.73, 0.25], [0.27, 0.75], [0.73, 0.75]]) flower(W * x, H * y, W * 0.13);
  for (const [x, y] of [[0.5, 0.21], [0.5, 0.79], [0.2, 0.5], [0.8, 0.5]]) flower(W * x, H * y, W * 0.065);
  g.strokeStyle = deep; g.lineWidth = W * 0.05; g.strokeRect(W * 0.03, W * 0.03, W * 0.94, H - W * 0.06);
  g.strokeStyle = ochre; g.lineWidth = 4; g.strokeRect(W * 0.075, W * 0.075, W * 0.85, H - W * 0.15);
  for (let i = 0; i < W * 2; i += 3) { g.fillStyle = `rgba(40,20,10,${0.02 + Math.random() * 0.05})`; g.fillRect(0, i, W, 1); g.fillRect(i, 0, 1, H); }
}

export function buildRoom(scene: THREE.Scene) {
  const tl = new THREE.TextureLoader();
  const wood = (rx: number, ry: number, file = 'wood') => {
    const t = tl.load(`/tex/${file}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
    if (file === 'wood') t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, recv = true) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = recv; scene.add(m); return m;
  };
  const floor = add(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ map: wood(5, 2), bumpMap: wood(5, 2, 'wood_b'), bumpScale: 0.6, color: 0x9a7358, roughness: 0.55 }), 0, 0, 0);
  floor.rotation.x = -Math.PI / 2;

  const plaster = new THREE.MeshStandardMaterial({ roughness: 0.95, map: canvasTex(256, 256, (g) => { g.fillStyle = '#4d6a68'; g.fillRect(0, 0, 256, 256); speckle(g, 9000, 256, 256, 0.05); }, [4, 2]) });
  const panel = new THREE.MeshStandardMaterial({ map: wood(6, 0.5), color: 0x5e4231, roughness: 0.6 });
  const trim = new THREE.MeshStandardMaterial({ map: wood(6, 0.1), color: 0x7a563d, roughness: 0.5 });
  const D = 3.1;
  for (const [x, z, ry] of [[0, -D, 0], [-D, 0, Math.PI / 2], [D, 0, -Math.PI / 2], [0, D + 0.6, Math.PI]] as const) {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
    const w1 = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.4), plaster); w1.position.y = 1.7; g.add(w1);
    const p = new THREE.Mesh(new THREE.BoxGeometry(8, 0.95, 0.05), panel); p.position.set(0, 0.475, 0.025); g.add(p);
    const r = new THREE.Mesh(new THREE.BoxGeometry(8, 0.06, 0.09), trim); r.position.set(0, 0.97, 0.045); g.add(r);
    [w1, p].forEach((m) => (m.receiveShadow = true));
  }
  // so'zana
  const suz = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.75), new THREE.MeshStandardMaterial({ map: canvasTex(720, 870, (g) => suzani(g, 720, 870)), roughness: 1 }));
  suz.position.set(0, 1.98, -D + 0.03); scene.add(suz);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.65), trim); rod.rotation.z = Math.PI / 2; rod.position.set(0, 2.87, -D + 0.05); scene.add(rod);
  // devor chiroqlari
  const glow = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xa87f3d, metalness: 0.9, roughness: 0.35 });
  const halo = new THREE.SpriteMaterial({ map: canvasTex(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 64); r.addColorStop(0, 'rgba(255,200,120,.55)'); r.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }), blending: THREE.AdditiveBlending, depthWrite: false });
  for (const x of [-1.25, 1.25]) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.2, 20, 1, true), glow); s.position.set(x, 1.95, -D + 0.16); scene.add(s);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), brass); h.position.set(x, 1.8, -D + 0.12); scene.add(h);
    const sp = new THREE.Sprite(halo); sp.scale.setScalar(1.5); sp.position.set(x, 1.98, -D + 0.25); scene.add(sp);
    const l = new THREE.PointLight(0xffb46b, 1.3, 3.2, 1.6); l.position.set(x, 1.95, -D + 0.35); scene.add(l);
  }
  // shift chirog'i
  const shade = new THREE.Mesh(new THREE.LatheGeometry([[0.03, 0.2], [0.09, 0.19], [0.2, 0.09], [0.27, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 36), new THREE.MeshStandardMaterial({ color: 0x17324a, roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide, emissive: 0x2a1605 }));
  shade.position.set(0, 2.2, -0.1); scene.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), glow); bulb.position.set(0, 2.24, -0.1); scene.add(bulb);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1), new THREE.MeshBasicMaterial({ color: 0x111111 })); cord.position.set(0, 2.9, -0.1); scene.add(cord);

  // yorug'lik
  const key = new THREE.SpotLight(0xffdfb8, 15, 7, 1.12, 0.75, 1.7);
  key.position.set(0.12, 2.45, 0.02); key.target.position.set(0, 0.6, -0.12);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.near = 0.5; key.shadow.camera.far = 3.5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.015; key.shadow.radius = 5;
  scene.add(key, key.target);
  const front = new THREE.DirectionalLight(0xffeedd, 1.2); front.position.set(0.6, 1.9, 3); front.target.position.set(0, 1, -0.6); scene.add(front, front.target);
  scene.add(new THREE.HemisphereLight(0xbfd4e6, 0x5b3c28, 0.32));
}

export function buildTable() {
  const g = new THREE.Group();
  const felt = canvasTex(1024, 1024, (c) => {
    const r = c.createRadialGradient(512, 512, 60, 512, 512, 560); r.addColorStop(0, '#1c5a41'); r.addColorStop(1, '#0f3a2a');
    c.fillStyle = r; c.fillRect(0, 0, 1024, 1024); speckle(c, 60000, 1024, 1024, 0.13, '190,255,220');
    c.strokeStyle = 'rgba(233,214,160,.5)'; c.lineWidth = 3; c.beginPath(); c.arc(512, 512, 425, 0, 7); c.stroke();
    c.fillStyle = 'rgba(233,214,160,.5)';
    for (let i = 0; i < 72; i++) { c.save(); c.translate(512, 512); c.rotate((i / 72) * Math.PI * 2); c.beginPath(); c.moveTo(0, -448); c.lineTo(9, -438); c.lineTo(0, -428); c.lineTo(-9, -438); c.fill(); c.restore(); }
  });
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.95, 72), new THREE.MeshStandardMaterial({ map: felt, roughness: 1 }));
  top.rotation.x = -Math.PI / 2; top.position.y = TABLE_Y; top.receiveShadow = true;
  const tl = new THREE.TextureLoader().load('/tex/wood.jpg'); tl.wrapS = tl.wrapT = THREE.RepeatWrapping; tl.repeat.set(8, 0.35); tl.colorSpace = THREE.SRGBColorSpace;
  const woodM = new THREE.MeshStandardMaterial({ map: tl, color: 0x8a5a3a, roughness: 0.35 });
  const prof = [[0.94, 0], [0.945, 0.012], [0.965, 0.018], [0.99, 0.014], [1.0, 0], [1.0, -0.03], [0.985, -0.045], [0.9, -0.05]].map(([x, y]) => new THREE.Vector2(x, y));
  const rim = new THREE.Mesh(new THREE.LatheGeometry(prof, 96), woodM); rim.position.y = TABLE_Y; rim.castShadow = rim.receiveShadow = true;
  const leg = new THREE.Mesh(new THREE.LatheGeometry([[0.12, 0.7], [0.07, 0.6], [0.09, 0.35], [0.07, 0.15], [0.3, 0.04], [0.32, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 24), woodM);
  g.add(top, rim, leg);
  return g;
}

/** Choynak va piyolalar */
export function buildTea() {
  const g = new THREE.Group();
  const glaze = (w: number, h: number) => canvasTex(w, h, (c) => {
    c.fillStyle = '#123f86'; c.fillRect(0, 0, w, h);
    const n = Math.round(w / 64);
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * (w / n); // paxta guli
      c.fillStyle = '#f5f7fb'; for (const [dx, dy] of [[0, -11], [-10, -2], [10, -2], [-6, 9], [6, 9]]) { c.beginPath(); c.arc(x + dx, h * 0.5 + dy, 9, 0, 7); c.fill(); }
      c.strokeStyle = '#d9a441'; c.lineWidth = 2; c.beginPath(); c.arc(x, h * 0.5, 25, 0, 7); c.stroke(); }
    c.fillStyle = '#d9a441'; c.fillRect(0, 3, w, 4); c.fillRect(0, h - 8, w, 4);
  });
  const mat = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.12, side: THREE.DoubleSide });
  const lathe = (p: number[][], m: THREE.Material, s = 32) => { const x = new THREE.Mesh(new THREE.LatheGeometry(p.map(([a, b]) => new THREE.Vector2(a, b)), s), m); x.castShadow = x.receiveShadow = true; return x; };
  const body = mat(glaze(512, 96)), white = new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.15, side: THREE.DoubleSide });
  const blue = new THREE.MeshStandardMaterial({ color: 0x123f86, roughness: 0.12 });
  const pot = new THREE.Group();
  pot.add(lathe([[0.035, 0], [0.055, 0.01], [0.075, 0.045], [0.072, 0.08], [0.05, 0.108], [0.034, 0.116]], body));
  const lid = lathe([[0.036, 0], [0.03, 0.012], [0.012, 0.02], [0.006, 0.026], [0.012, 0.034], [0, 0.042]], blue, 24); lid.position.y = 0.114; pot.add(lid);
  const tube = (pts: number[][], r: number) => { const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), 20, r, 10), blue); m.castShadow = true; return m; };
  pot.add(tube([[0.06, 0.04], [0.1, 0.06], [0.115, 0.1], [0.14, 0.125]], 0.011), tube([[-0.055, 0.095], [-0.1, 0.1], [-0.115, 0.06], [-0.07, 0.03]], 0.007));
  g.add(pot);
  const cup = (x: number, z: number) => {
    const c = new THREE.Group(); c.position.set(x, 0, z);
    const out = lathe([[0.02, 0], [0.022, 0.008], [0.038, 0.025], [0.046, 0.05]], body); (out.material as THREE.Material);
    const inn = lathe([[0, 0.012], [0.03, 0.02], [0.045, 0.05]], white);
    const tea = new THREE.Mesh(new THREE.CircleGeometry(0.0385, 24), new THREE.MeshStandardMaterial({ color: 0x9a6a14, roughness: 0.05 })); tea.rotation.x = -Math.PI / 2; tea.position.y = 0.036;
    c.add(out, inn, tea); g.add(c);
  };
  cup(0.15, 0.09); cup(-0.02, 0.16);
  return g;
}

export function chairMesh() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x4a2f20, roughness: 0.5 }), s = new THREE.MeshStandardMaterial({ color: 0x7b1f2d, roughness: 0.9 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat = m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); };
  box(0.44, 0.05, 0.42, 0, 0.42, 0.0); box(0.4, 0.04, 0.38, 0, 0.46, 0.0, s);
  for (const x of [-0.2, 0.2]) { box(0.035, 0.42, 0.035, x, 0.21, 0.18); box(0.035, 1.02, 0.035, x, 0.51, -0.21); }
  box(0.42, 0.09, 0.025, 0, 0.98, -0.215); box(0.4, 0.05, 0.02, 0, 0.7, -0.215);
  for (const x of [-0.1, 0, 0.1]) box(0.03, 0.26, 0.016, x, 0.83, -0.215);
  return g;
}
