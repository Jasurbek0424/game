import { h, icon } from './dom';
import type { ChatMsg } from './net';

const MAX = 120;

/**
 * Jonli efirdagi kabi chat: xabarlar o'yin ustida shaffof oqim bo'lib turadi, eskilari tepada so'nib boradi.
 * Telefonda pastki panel ustida, yozish qatori tugma bilan ochiladi. Keng ekranda o'ng pastda, yozish qatori doim ochiq.
 */
export class Chat {
  me = '';
  private feed = h('ul.feed', { role: 'log', 'aria-live': 'polite', 'aria-label': 'Chat xabarlari' });
  private input = h('input.field', { maxLength: MAX, placeholder: 'Xabar yozing', 'aria-label': 'Xabar', autocomplete: 'off', enterkeyhint: 'send' }) as HTMLInputElement;
  private root: HTMLElement;

  constructor(phrases: string[], private onText: (text: string) => void) {
    const quick = h('div.quick', { role: 'group', 'aria-label': 'Tezkor gaplar' }, phrases.map((p) => h('button', { onclick: () => { onText(p); this.close(); } }, p)));
    const form = h('form.write', { onsubmit: (e: Event) => { e.preventDefault(); const text = this.input.value.trim(); if (text) this.onText(text); } },
      this.input, h('button.btn.main', { type: 'submit', 'aria-label': 'Yuborish' }, icon('send')));
    this.root = h('section.live', { hidden: true, 'aria-label': 'Chat' }, this.feed, h('div.compose', {}, quick, form));
    document.body.append(this.root);
    // iPhone klaviaturasi sahifani qisqartirmaydi, ustini yopadi: yozish qatorini uning ustiga ko'taramiz
    const vv = window.visualViewport;
    const lift = () => { if (vv) this.root.style.setProperty('--kb', `${Math.max(0, innerHeight - vv.height - vv.offsetTop)}px`); this.end(); };
    vv?.addEventListener('resize', lift); vv?.addEventListener('scroll', lift);
    // o'yinga tegilsa, yozish qatori yopiladi
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as Element;
      if (this.opened && !this.root.contains(t) && !t.closest('.chatbtn')) this.close();
    });
  }

  get opened() { return this.root.classList.contains('open'); }

  show(on: boolean) { this.root.hidden = !on; if (!on) this.close(); else this.end(); }
  /** Pastdagi panel balandligi: oqim uning ustida turadi */
  above(px: number) { this.root.style.setProperty('--base', `${Math.round(px)}px`); }
  open() { this.root.classList.add('open'); this.input.focus(); this.end(); }
  close() { this.root.classList.remove('open'); this.input.blur(); this.end(); }
  button() { return h('button.icon.big.chatbtn', { 'aria-label': 'Xabar yozish', onclick: () => (this.opened ? this.close() : this.open()) }, icon('chat')); }

  add(m: ChatMsg) {
    if (m.id === this.me && this.input.value.trim() === m.text) this.input.value = ''; // yetib bordi
    this.feed.append(this.row(m)); this.end();
  }
  /** Qayta ulanganda server shu raunddagi xabarlarni beradi */
  reset(list: ChatMsg[] = []) { this.feed.replaceChildren(...list.map((m) => this.row(m))); this.end(); }

  private row(m: ChatMsg) {
    return h('li', { class: m.id === this.me ? 'me' : '' }, h('img', { src: `/faces/${m.avatar}.webp`, alt: '', width: 30, height: 30 }), h('div', {}, h('b', {}, m.name), h('span', {}, m.text)));
  }
  private end() { this.feed.scrollTop = this.feed.scrollHeight; }
}
