import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();
const load = (name: string) => {
  let p = cache.get(name);
  if (!p) {
    p = loader.loadAsync(`/models/${name}.glb`);
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p;
};
export const preload = (id: string) => Promise.all([load(id), load(`anim_${id[0]}`)]);

const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), t = V(), u = V(), w = V(), ax = V();
const q = new THREE.Quaternion(), pq = new THREE.Quaternion(), q2 = new THREE.Quaternion();
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4();
const clamp = THREE.MathUtils.clamp;

/** Suyakni dunyo koordinatasidagi R ga buradi, mahalliy o'qlari qanday bo'lishidan qat'i nazar */
function rotateWorld(bone: THREE.Object3D, R: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(pq);
  q2.copy(pq).invert().multiply(R).multiply(pq);
  bone.quaternion.premultiply(q2);
  bone.updateWorldMatrix(false, true);
}

type Arm = { up: THREE.Object3D; fore: THREE.Object3D; hand: THREE.Object3D; fingers: THREE.Object3D[][]; side: 1 | -1; bones: Pose[] };
/** clip: suyakning animatsiya bergan sof holati (IK va bosh burilishisiz) */
type Pose = { bone: THREE.Object3D; clip: THREE.Quaternion };

export class Character {
  group = new THREE.Group();
  fan: THREE.InstancedMesh;
  lookAt = V();
  speaking = 0; // 0..1 ovoz balandligi
  smile = 0;
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private clips: Record<string, THREE.AnimationAction> = {};
  private base!: THREE.AnimationAction;
  private meshes: THREE.Mesh[] = [];
  private head: THREE.Object3D;
  private neck: THREE.Object3D;
  private L: Arm; private R: Arm;
  private yaw = 0; private pitch = 0;
  private blink = 2; private jaw = 0; private smileNow = 0; private time = Math.random() * 100;
  private reach = -1; private reachTo = V();
  private hold = 0; private count = 0;
  private nextIdle = 6 + Math.random() * 10;
  private poses: Pose[] = [];
  private act: THREE.AnimationAction | null = null; // hozirgi imo-ishora, bir vaqtda faqat bitta

  static async create(id: string, cardGeo: THREE.BufferGeometry, cardMat: THREE.Material) {
    const [body, anim] = await preload(id);
    return new Character(body, anim, cardGeo, cardMat);
  }

  private constructor(src: GLTF, anim: GLTF, cardGeo: THREE.BufferGeometry, cardMat: THREE.Material) {
    this.model = clone(src.scene);
    this.model.scale.multiplyScalar(0.01);
    this.group.add(this.model);
    this.model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat.name === 'opacity') { // soch va kiprik: saralash muammosisiz
        mat.transparent = false; mat.alphaTest = 0.22; mat.alphaToCoverage = true; mat.depthWrite = true; mat.side = THREE.DoubleSide; m.castShadow = false;
      }
      if (mat.name === 'head') mat.roughness = 0.68;
      mat.envMapIntensity = mat.name === 'head' ? 0.9 : 0.7;
      if (m.morphTargetDictionary) this.meshes.push(m);
    });
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of anim.animations) this.clips[clip.name] = this.mixer.clipAction(clip);
    this.base = this.clips[Math.random() < 0.5 ? 'neutral' : 'neutral2'];
    this.base.play();
    this.base.time = Math.random() * this.base.getClip().duration;
    const g = (n: string) => this.model.getObjectByName('Bip01_' + n)!;
    this.head = g('Head'); this.neck = g('Neck');
    const pose = (bone: THREE.Object3D): Pose => ({ bone, clip: bone.quaternion.clone() });
    const arm = (s: 'L' | 'R'): Arm => {
      const up = g(`${s}_UpperArm`), fore = g(`${s}_Forearm`), hand = g(`${s}_Hand`);
      const fingers = [1, 2, 3, 4].map((i) => ['', '1', '2'].map((j) => g(`${s}_Finger${i}${j}`)));
      return { up, fore, hand, fingers, side: s === 'L' ? 1 : -1, bones: [up, fore, hand, ...fingers.flat()].map(pose) };
    };
    this.L = arm('L'); this.R = arm('R');
    this.poses = [pose(this.neck), pose(this.head), ...this.L.bones, ...this.R.bones];
    this.fan = new THREE.InstancedMesh(cardGeo, cardMat, 36);
    this.fan.count = 0; this.fan.castShadow = true; this.fan.frustumCulled = false;
    this.group.add(this.fan);
  }

  setCards(n: number) {
    if (n === this.count) return;
    this.count = n;
    const vis = Math.min(n, 14), spread = Math.min(1.15, vis * 0.15);
    for (let i = 0; i < vis; i++) {
      const k = vis > 1 ? i / (vis - 1) - 0.5 : 0;
      const ang = k * spread;
      // yelpig'ich: hamma karta pastdagi bitta nuqta atrofida buriladi
      m1.makeRotationZ(ang);
      m2.makeTranslation(0, 0.062, i * -0.0012);
      m1.multiply(m2);
      this.fan.setMatrixAt(i, m1);
    }
    this.fan.count = vis;
    this.fan.instanceMatrix.needsUpdate = true;
  }

  /** O'ng qo'lini stoldagi nuqtaga uzatadi (karta tashlash yoki olish) */
  reachFor(world: THREE.Vector3) { this.reach = 0; this.reachTo.copy(world); }

  gesture(name: 'shrug' | 'think' | 'look' | 'face') {
    const act = this.clips[name];
    if (!act || this.act) return;
    act.reset().setLoop(THREE.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.setEffectiveWeight(0).play();
    this.act = act;
  }

  /** Imo-ishora va asosiy holat vazni doim birga 1 bo'ladi, aks holda gavda boshlang'ich pozaga og'adi */
  private blend() {
    if (!this.act) return;
    const left = this.act.getClip().duration - this.act.time;
    const k = THREE.MathUtils.smoothstep(Math.min(this.act.time / 0.6, left / 0.7), 0, 1);
    if (left < 0.02) { this.act.stop(); this.act = null; this.base.setEffectiveWeight(1); return; }
    this.act.setEffectiveWeight(k); this.base.setEffectiveWeight(1 - k);
  }

  headWorld(out: THREE.Vector3) { return this.head.getWorldPosition(out); }

  update(dt: number) {
    this.time += dt;
    // Mikser o'zgarmagan suyakni qayta yozmaydi. Oldin sof holatga qaytarmasak, burilishlar har kadrda yig'ilib qo'l qayrilib ketadi
    for (const p of this.poses) p.bone.quaternion.copy(p.clip);
    this.blend();
    this.mixer.update(dt);
    for (const p of this.poses) p.clip.copy(p.bone.quaternion);
    if ((this.nextIdle -= dt) < 0) {
      this.nextIdle = 14 + Math.random() * 22;
      this.gesture(Math.random() < 0.6 ? 'look' : 'think');
    }
    this.group.updateWorldMatrix(true, true);

    // boshni qaratish
    this.head.getWorldPosition(a);
    t.copy(this.lookAt).sub(a);
    this.group.getWorldQuaternion(q).invert();
    t.applyQuaternion(q);
    const ty = clamp(Math.atan2(t.x, t.z), -1.05, 1.05), tp = clamp(Math.atan2(t.y, Math.hypot(t.x, t.z)), -0.5, 0.3);
    const s = 1 - Math.exp(-dt * 4);
    this.yaw += (ty - this.yaw) * s; this.pitch += (tp - this.pitch) * s;
    this.group.getWorldQuaternion(q); // guruh burilishi
    const right = u.set(1, 0, 0).applyQuaternion(q).clone();
    for (const [bone, k] of [[this.neck, 0.4], [this.head, 0.5]] as const) {
      q.setFromAxisAngle(ax.set(0, 1, 0), this.yaw * k);
      rotateWorld(bone, q.clone());
      ax.copy(right).applyAxisAngle(w.set(0, 1, 0), this.yaw * (bone === this.neck ? 0.4 : 0.9));
      q.setFromAxisAngle(ax, -this.pitch * k * 0.8);
      rotateWorld(bone, q.clone());
    }

    // chap qo'l kartalarni ushlaydi
    this.hold += ((this.count > 0 ? 1 : 0) - this.hold) * (1 - Math.exp(-dt * 6));
    const sway = Math.sin(this.time * 0.9) * 0.006;
    this.fan.visible = this.hold > 0.3;
    this.fan.position.set(0.075, 0.915 + sway, 0.372);
    this.fan.rotation.set(-0.12, 0, 0.06);
    if (this.hold > 0.02) this.solve(this.L, c.set(0.125, 0.885 + sway, 0.36), this.hold, w.set(-0.62, 0.74, 0.22), u.set(-0.18, -0.12, -1), 0.42);

    // o'ng qo'l harakati
    if (this.reach >= 0) {
      this.reach += dt / 0.95;
      if (this.reach >= 1) this.reach = -1;
      else {
        const k = Math.sin(Math.min(1, this.reach) * Math.PI);
        c.copy(this.reachTo); this.group.worldToLocal(c);
        c.y = 0.86; const r = Math.hypot(c.x, c.z), m = Math.min(r, 0.62); c.x *= m / r; c.z *= m / r;
        c.y += Math.sin(this.reach * Math.PI * 2) * 0.03;
        this.solve(this.R, c, THREE.MathUtils.smoothstep(k, 0, 0.85), w.set(-c.x * 0.3 , -0.25, 1), u.set(0, -1, -0.25), 0.12);
      }
    }
    this.face(dt);
  }

  /** Ikki suyakli IK to'liq yechiladi, keyin animatsiya holati bilan weight bo'yicha aralashtiriladi. target, f (barmoq yo'nalishi), n (kaft yo'nalishi) guruhning mahalliy o'qlarida */
  private solve(arm: Arm, target: THREE.Vector3, weight: number, f: THREE.Vector3, n: THREE.Vector3, curl: number) {
    const gq = this.group.getWorldQuaternion(new THREE.Quaternion());
    const T = this.group.localToWorld(target.clone()), F = f.clone().normalize().applyQuaternion(gq), N = n.clone().normalize().applyQuaternion(gq);
    arm.up.getWorldPosition(a); arm.fore.getWorldPosition(b); arm.hand.getWorldPosition(c);
    const l1 = a.distanceTo(b), l2 = b.distanceTo(c);
    const d = clamp(a.distanceTo(T), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.005);
    // tirsak burchagi
    const cur = u.copy(a).sub(b).angleTo(w.copy(c).sub(b));
    const want = Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
    ax.crossVectors(u, w);
    if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0); ax.normalize();
    rotateWorld(arm.fore, new THREE.Quaternion().setFromAxisAngle(ax, want - cur));
    // yelkani nishonga burish
    arm.hand.getWorldPosition(c);
    rotateWorld(arm.up, new THREE.Quaternion().setFromUnitVectors(u.copy(c).sub(a).normalize(), w.copy(T).sub(a).normalize()));
    // tirsak pastga va biroz tashqariga qarasin
    const dir = T.clone().sub(a).normalize();
    arm.fore.getWorldPosition(b);
    const e1 = b.clone().sub(a).projectOnPlane(dir).normalize();
    const pole = new THREE.Vector3(arm.side * 0.45, -1, -0.15).applyQuaternion(gq).projectOnPlane(dir).normalize();
    const ang = Math.atan2(u.crossVectors(e1, pole).dot(dir), e1.dot(pole));
    rotateWorld(arm.up, new THREE.Quaternion().setFromAxisAngle(dir, ang));
    // kaft yo'nalishi
    arm.hand.getWorldPosition(c);
    const p = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
    const hf = p(arm.fingers[1][0]).sub(c).normalize();
    const hk = p(arm.fingers[0][0]).sub(p(arm.fingers[3][0])).projectOnPlane(hf).normalize();
    const hn = arm.side > 0 ? hf.clone().cross(hk) : hk.clone().cross(hf);
    N.projectOnPlane(F).normalize();
    m1.makeBasis(hf, hn, hf.clone().cross(hn)); m2.makeBasis(F, N, F.clone().cross(N));
    const R = new THREE.Quaternion().setFromRotationMatrix(m2.multiply(m1.transpose()));
    rotateWorld(arm.hand, R);
    // barmoqlarni bukish
    const K = F.clone().cross(N).normalize();
    const fq = new THREE.Quaternion().setFromAxisAngle(K, curl);
    for (const finger of arm.fingers) for (const j of finger) rotateWorld(j, fq);
    if (weight < 1) for (const p of arm.bones) p.bone.quaternion.slerpQuaternions(p.clip, q.copy(p.bone.quaternion), weight);
    arm.up.updateWorldMatrix(false, true);
  }

  private face(dt: number) {
    this.blink -= dt;
    if (this.blink < -0.16) this.blink = 1.8 + Math.random() * 4;
    const bl = this.blink < 0 ? Math.sin((-this.blink / 0.16) * Math.PI) : 0;
    this.jaw += (this.speaking - this.jaw) * (1 - Math.exp(-dt * 18));
    this.smileNow += (this.smile - this.smileNow) * (1 - Math.exp(-dt * 5));
    this.smile = Math.max(0, this.smile - dt * 0.25);
    const wob = 0.5 + 0.5 * Math.sin(this.time * 13), wob2 = 0.5 + 0.5 * Math.sin(this.time * 7.3 + 1);
    const v: Record<string, number> = {
      blinkL: bl, blinkR: bl, aa: this.jaw * wob * 0.9, oh: this.jaw * (1 - wob) * 0.7 * wob2, ee: this.jaw * (1 - wob2) * 0.5, jaw: this.jaw * 0.15,
      smileL: 0.08 + this.smileNow * 0.75, smileR: 0.08 + this.smileNow * 0.7, brow: this.jaw * wob2 * 0.3,
    };
    for (const m of this.meshes) for (const k in v) { const i = m.morphTargetDictionary![k]; if (i !== undefined) m.morphTargetInfluences![i] = v[k]; }
  }

  dispose() { this.mixer.stopAllAction(); this.fan.dispose(); this.group.removeFromParent(); }
}
