import { cardEl, cell, h, isUno } from './dom';

const order = (c: string) => (isUno(c) ? cell(c).row : 'SHCD'.indexOf(c[0])) * 20 + cell(c).col;

/** Pastdagi qo'l: ustidan barmoq yurgizsa karta ko'tariladi, ikkinchi tegish yoki tepaga surish tashlaydi */
export class Hand {
  el = h('div.hand', { role: 'group', 'aria-label': 'Sizning kartalaringiz' });
  onPlay: (card: string) => void = () => {};
  onBad: (card: string) => void = () => {};
  private cards = new Map<string, HTMLElement>();
  private sorted: string[] = []; private ok = new Set<string>();
  private sel: string | null = null; private live = false;
  private pos: { x: number; w: number }[] = [];
  private drag: { id: number; x: number; y: number; card: string | null; was: boolean; dy: number } | null = null;

  constructor() {
    const e = this.el;
    e.addEventListener('pointerdown', (ev) => {
      const c = this.at(ev.clientX); if (!c) return;
      e.setPointerCapture(ev.pointerId);
      this.drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, card: c, was: this.sel === c, dy: 0 };
      this.select(c);
    });
    e.addEventListener('pointermove', (ev) => {
      const d = this.drag; if (!d || d.id !== ev.pointerId) return;
      d.dy = Math.min(0, ev.clientY - d.y);
      if (d.dy > -22) { const c = this.at(ev.clientX); if (c && c !== d.card) { d.card = c; d.was = false; this.select(c); } }
      this.layout();
    });
    const up = (ev: PointerEvent) => {
      const d = this.drag; if (!d || d.id !== ev.pointerId) return;
      this.drag = null;
      const still = Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 10;
      if (ev.type === 'pointerup' && d.card && (d.dy < -46 || (still && d.was))) this.play(d.card);
      this.layout();
    };
    e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up);
    // barmoq ko'tarilgach brauzer yuboradigan «click» endi ochilgan oynadagi tugmaga tushmasin
    e.addEventListener('touchend', (ev) => { if (ev.cancelable) ev.preventDefault(); }, { passive: false });
    e.addEventListener('keydown', (ev) => {
      const i = this.sel ? this.sorted.indexOf(this.sel) : -1;
      if (ev.key === 'ArrowRight') this.select(this.sorted[Math.min(this.sorted.length - 1, i + 1)]);
      else if (ev.key === 'ArrowLeft') this.select(this.sorted[Math.max(0, i - 1)]);
      else if ((ev.key === 'Enter' || ev.key === ' ') && this.sel) { ev.preventDefault(); this.play(this.sel); }
    });
    e.tabIndex = 0;
    new ResizeObserver(() => this.layout()).observe(e);
  }

  private play(c: string) { if (this.live && this.ok.has(c)) this.onPlay(c); else this.onBad(c); }
  private select(c: string | null) { this.sel = c; this.layout(); }
  private at(x: number) {
    const r = this.el.getBoundingClientRect(); x -= r.left;
    for (let i = this.pos.length - 1; i >= 0; i--) if (x >= this.pos[i].x) return x <= this.pos[i].x + this.pos[i].w + 14 ? this.sorted[i] : null;
    return this.pos.length && x > this.pos[0].x - 14 ? this.sorted[0] : null;
  }

  set(cards: string[], playable: string[], live: boolean) {
    this.sorted = [...cards].sort((a, b) => order(a) - order(b));
    this.ok = new Set(playable); this.live = live;
    if (this.sel && !cards.includes(this.sel)) this.sel = null;
    for (const [c, el] of this.cards) if (!cards.includes(c)) { el.remove(); this.cards.delete(c); }
    this.sorted.forEach((c, i) => {
      let el = this.cards.get(c);
      if (!el) { el = cardEl(c); el.classList.add('new'); this.cards.set(c, el); this.el.append(el); const n = el; requestAnimationFrame(() => requestAnimationFrame(() => n.classList.remove('new'))); }
      el.style.zIndex = String(i);
      el.classList.toggle('dim', live && !this.ok.has(c)); el.classList.toggle('ok', live && this.ok.has(c));
    });
    this.layout();
  }

  layout() {
    const W = this.el.clientWidth, H = this.el.clientHeight, n = this.sorted.length;
    if (!W || !n) return;
    const cw = Math.min(H / 1.4 / 1.24, W / 3.6), ch = cw * 1.4, pad = 10;
    const step = n > 1 ? Math.min(cw * 0.74, (W - pad * 2 - cw) / (n - 1)) : 0;
    const x0 = (W - (step * (n - 1) + cw)) / 2;
    this.pos = [];
    this.sorted.forEach((c, i) => {
      const k = n > 1 ? (i / (n - 1) - 0.5) * 2 : 0, el = this.cards.get(c)!, on = this.sel === c;
      const arc = k * k * Math.min(12, n * 1.6), rot = k * Math.min(7, n * 0.9);
      const lift = on ? -ch * 0.15 + (this.drag?.card === c ? this.drag.dy : 0) : 0, x = x0 + i * step;
      el.style.width = `${cw}px`; el.style.height = `${ch}px`;
      el.style.transform = `translate(${x}px,${H - ch + arc - 4 + lift}px) rotate(${on ? rot * 0.4 : rot}deg)`;
      el.classList.toggle('sel', on);
      this.pos.push({ x, w: i === n - 1 ? cw : step });
    });
  }
}
