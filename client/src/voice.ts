import { audio } from './sound';

/**
 * Ovozli aloqa. Asosiy yo'l: WebRTC, telefondan telefonga.
 * Mobil operator (CGNAT) to'g'ridan-to'g'ri ulanishga yo'l qo'ymasa, 7 soniyadan keyin
 * o'sha do'stga ovoz server orqali boradi (16 kHz mu-law, faqat gapirganda).
 */
type Peer = {
  cid: string; num: number; id: string; pc: RTCPeerConnection; polite: boolean;
  making: boolean; ignore: boolean; sender?: RTCRtpSender; el?: HTMLAudioElement; meter?: AnalyserNode;
  since: number; wait: RTCIceCandidateInit[];
};
type Member = { id: string; cid: string | null; num: number; mic: boolean; bot: boolean };

const RELAY_RATE = 16000;
const WORKLET = `registerProcessor('cap',class extends AudioWorkletProcessor{constructor(){super();this.b=[];this.p=0;this.s=0;this.n=0}
process(i){const c=i[0][0];if(!c)return true;const r=sampleRate/${RELAY_RATE};for(let k=0;k<c.length;k++){this.s+=c[k];this.n++;this.p++;if(this.p>=r){this.p-=r;this.b.push(this.s/this.n);this.s=0;this.n=0}}
while(this.b.length>=640)this.port.postMessage(new Float32Array(this.b.splice(0,640)));return true}})`;

const enc = (x: number) => { const s = x < 0 ? 0x80 : 0, v = Math.min(32635, Math.abs(x) * 32767) + 132; const e = Math.max(0, Math.floor(Math.log2(v)) - 7); return ~(s | (e << 4) | ((v >> (e + 3)) & 15)) & 255; };
const DEC = Float32Array.from({ length: 256 }, (_, i) => { const u = ~i & 255, e = (u >> 4) & 7, v = ((((u & 15) << 3) + 132) << e) - 132; return (u & 128 ? -v : v) / 32768; });

export class Voice {
  on = false;
  levels = new Map<string, number>(); // o'yinchi id -> 0..1
  onChange: () => void = () => {};
  private stream: MediaStream | null = null;
  private peers = new Map<string, Peer>();
  private members: Member[] = [];
  private me = ''; private myCid = '';
  private ice: Promise<RTCIceServer[]> | null = null;
  private relay = ''; private selfMeter?: AnalyserNode;
  private quiet = 0; private buf = new Uint8Array(256);
  private play = new Map<number, { at: number; gain: GainNode; meter: AnalyserNode }>();
  private capturing = false;

  constructor(private send: (m: object) => void, private sendBin: (b: ArrayBuffer) => void) {
    setInterval(() => this.checkRelay(), 1000);
  }

  private servers() { return (this.ice ??= fetch('/ice').then((r) => r.json()).catch(() => [])); }

  async toggle() {
    const ctx = audio();
    if (!this.stream) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Mikrofon faqat HTTPS sahifada ishlaydi');
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        throw new Error((e as DOMException).name === 'NotAllowedError' ? 'Mikrofonga ruxsat berilmadi. Brauzer sozlamalaridan ruxsat bering.' : 'Mikrofon topilmadi');
      }
      const src = ctx.createMediaStreamSource(this.stream);
      this.selfMeter = ctx.createAnalyser(); this.selfMeter.fftSize = 512; src.connect(this.selfMeter);
      this.stream.getAudioTracks()[0].onended = () => { this.stream = null; this.on = false; this.capturing = false; this.peers.forEach((p) => { if (p.sender) p.pc.removeTrack(p.sender); p.sender = undefined; }); this.announce(); };
    }
    this.on = !this.on;
    this.stream.getAudioTracks().forEach((t) => (t.enabled = this.on));
    this.announce();
    if (this.on) this.attach();
  }
  private announce() { this.send({ t: 'mic', on: this.on }); this.onChange(); }

  /** Har holat yangilanganda: kim bor, kim ketdi */
  sync(members: Member[], me: string, cid: string) {
    if (cid !== this.myCid) { this.reset(); this.me = me; this.myCid = cid; if (this.on) this.send({ t: 'mic', on: true }); }
    this.members = members;
    for (const [c, p] of this.peers) if (!members.some((m) => m.cid === c)) this.drop(p);
    if (this.on) this.attach();
  }

  private reset() { for (const p of [...this.peers.values()]) this.drop(p); this.relay = ''; }
  private drop(p: Peer) { p.pc.close(); p.el?.remove(); this.peers.delete(p.cid); this.levels.delete(p.id); }

  private async attach() {
    await this.servers();
    for (const m of this.members) {
      if (m.bot || !m.cid || m.id === this.me) continue;
      const p = this.peer(m, await this.servers());
      if (!p.sender && this.stream) { p.since = Date.now(); p.sender = p.pc.addTrack(this.stream.getAudioTracks()[0], this.stream); }
    }
  }

  private peer(m: Member, iceServers: RTCIceServer[]) {
    const old = this.peers.get(m.cid!);
    if (old) return old;
    const pc = new RTCPeerConnection({ iceServers });
    const p: Peer = { cid: m.cid!, num: m.num, id: m.id, pc, polite: this.myCid < m.cid!, making: false, ignore: false, since: Date.now(), wait: [] };
    this.peers.set(p.cid, p);
    pc.onnegotiationneeded = async () => {
      try { p.making = true; await pc.setLocalDescription(); this.rtc(p, { d: pc.localDescription }); } catch (e) { console.warn(e); } finally { p.making = false; }
    };
    pc.onicecandidate = (e) => e.candidate && this.rtc(p, { c: e.candidate });
    pc.oniceconnectionstatechange = () => { if (pc.iceConnectionState === 'failed') pc.restartIce(); };
    pc.ontrack = (e) => {
      const s = e.streams[0] ?? new MediaStream([e.track]);
      p.el ??= Object.assign(document.createElement('audio'), { autoplay: true });
      p.el.setAttribute('playsinline', ''); p.el.srcObject = s; p.el.hidden = true; document.body.append(p.el);
      const go = () => p.el?.play().catch(() => addEventListener('pointerup', go, { once: true })); go();
      const ctx = audio(); p.meter = ctx.createAnalyser(); p.meter.fftSize = 512; ctx.createMediaStreamSource(s).connect(p.meter);
    };
    return p;
  }
  private rtc(p: Peer, data: object) { this.send({ t: 'rtc', to: p.cid, data }); }

  async signal(from: string, data: { d?: RTCSessionDescriptionInit; c?: RTCIceCandidateInit }) {
    const ice = await this.servers();
    const m = this.members.find((x) => x.cid === from);
    if (!m) return;
    const p = this.peer(m, ice), pc = p.pc;
    try {
      if (data.d) {
        const clash = data.d.type === 'offer' && (p.making || pc.signalingState !== 'stable');
        p.ignore = !p.polite && clash;
        if (p.ignore) return;
        await pc.setRemoteDescription(data.d);
        for (const c of p.wait.splice(0)) await pc.addIceCandidate(c);
        if (data.d.type === 'offer') { await pc.setLocalDescription(); this.rtc(p, { d: pc.localDescription }); }
      } else if (data.c) {
        if (!pc.remoteDescription) { p.wait.push(data.c); return; }
        try { await pc.addIceCandidate(data.c); } catch (e) { if (!p.ignore) throw e; }
      }
    } catch (e) { console.warn('rtc', e); }
  }

  // --- zaxira yo'l ---
  private checkRelay() {
    const need = this.on ? [...this.peers.values()].filter((p) => p.sender && p.pc.connectionState !== 'connected' && Date.now() - p.since > 7000).map((p) => p.cid) : [];
    const key = need.sort().join();
    if (key === this.relay) return;
    this.relay = key;
    this.send({ t: 'relay', to: need });
    if (need.length) this.capture().catch(console.warn);
  }

  private async capture() {
    if (this.capturing || !this.stream) return;
    this.capturing = true;
    const ctx = audio();
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(url).catch(() => {}); URL.revokeObjectURL(url);
    const node = new AudioWorkletNode(ctx, 'cap', { numberOfOutputs: 0 });
    ctx.createMediaStreamSource(this.stream).connect(node);
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (!this.relay || !this.on) return;
      let e = 0; for (const x of data) e += x * x;
      if (Math.sqrt(e / data.length) > 0.008) this.quiet = 0; else if (++this.quiet > 8) return; // jimlikni yubormaymiz
      const out = new Uint8Array(data.length); for (let i = 0; i < data.length; i++) out[i] = enc(data[i]);
      this.sendBin(out.buffer);
    };
  }

  packet(buf: ArrayBuffer) {
    const b = new Uint8Array(buf), num = b[0], ctx = audio();
    if (ctx.state !== 'running') return;
    let s = this.play.get(num);
    if (!s) { const gain = ctx.createGain(), meter = ctx.createAnalyser(); meter.fftSize = 512; gain.connect(meter); gain.connect(ctx.destination); this.play.set(num, (s = { at: 0, gain, meter })); }
    if (s.at > ctx.currentTime + 0.6) return; // kechikish yig'ilmasin
    if (s.at < ctx.currentTime) s.at = ctx.currentTime + 0.12;
    const ab = ctx.createBuffer(1, b.length - 1, RELAY_RATE), d = ab.getChannelData(0);
    for (let i = 1; i < b.length; i++) d[i - 1] = DEC[b[i]];
    const n = ctx.createBufferSource(); n.buffer = ab; n.connect(s.gain); n.start(s.at); s.at += ab.duration;
  }

  private read(m?: AnalyserNode) {
    if (!m) return 0;
    m.getByteTimeDomainData(this.buf);
    let e = 0; for (const x of this.buf) e += ((x - 128) / 128) ** 2;
    const r = Math.sqrt(e / this.buf.length);
    return r < 0.012 ? 0 : Math.min(1, r * 7);
  }
  measure() {
    if (this.me) this.levels.set(this.me, this.on ? this.read(this.selfMeter) : 0);
    for (const m of this.members) if (!m.bot && m.id !== this.me) {
      const p = m.cid ? this.peers.get(m.cid) : undefined;
      this.levels.set(m.id, m.mic ? Math.max(this.read(p?.meter), this.read(this.play.get(m.num)?.meter)) : 0);
    }
    return this.levels;
  }
}
