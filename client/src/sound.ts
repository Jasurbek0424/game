// Barcha tovushlar kodda yasaladi, fayl yuklanmaydi
let ctx: AudioContext | null = null;
let noise: AudioBuffer;
export let muted = false;
try { muted = localStorage.getItem('108.mute') === '1'; } catch { /* xususiy rejim */ }
export const setMuted = (m: boolean) => { muted = m; try { localStorage.setItem('108.mute', m ? '1' : '0'); } catch { /* */ } };

export function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}
/** Telefonlar tovushni faqat barmoq tekkanidan keyin ochadi */
export const unlock = () => { for (const e of ['pointerup', 'touchend', 'keydown']) addEventListener(e, () => audio(), { passive: true }); };

function hiss(freq: number, q: number, dur: number, gain: number, at = 0) {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * 0.1, dur);
}
function tone(freq: number, dur: number, gain: number, at = 0, type: OscillatorType = 'sine') {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur);
}
export const sfx = {
  slap: () => { hiss(1500, 0.8, 0.07, 0.5); tone(110, 0.09, 0.35); },
  slide: () => hiss(3800, 0.9, 0.11, 0.16),
  turn: () => { tone(659, 0.35, 0.12); tone(988, 0.5, 0.1, 0.1); },
  uno: () => { tone(784, 0.18, 0.12); tone(1175, 0.4, 0.12, 0.12); },
  msg: () => tone(880, 0.16, 0.07),
  bad: () => tone(170, 0.2, 0.16, 0, 'triangle'),
  zap: () => { hiss(2400, 0.6, 0.3, 0.4); tone(90, 0.3, 0.3, 0, 'sawtooth'); },
  shoot: () => { hiss(1900, 0.7, 0.16, 0.4); tone(420, 0.14, 0.16, 0, 'square'); },
  boom: () => { hiss(420, 0.5, 0.38, 0.8); tone(62, 0.38, 0.45); },
  alarm: () => { tone(1320, 0.09, 0.1, 0, 'square'); tone(1320, 0.09, 0.1, 0.15, 'square'); },
  boost: () => { hiss(700, 0.5, 0.38, 0.5); hiss(1500, 0.5, 0.38, 0.3, 0.15); },
  shuffle: () => { for (let i = 0; i < 9; i++) hiss(2600 + i * 120, 1, 0.05, 0.16, i * 0.05); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.6, 0.11, i * 0.11)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.5, 0.09, i * 0.16)),
};
