type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;
/** Kichik element yasagich: matn doim textContent orqali tushadi, HTML sifatida emas */
export function h(tag: string, props: Props = {}, ...kids: (Child | Child[])[]): HTMLElement {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') e.className += ' ' + v;
    else if (k === 'style') e.style.cssText = String(v);
    else if (k in e && k !== 'list') (e as unknown as Props)[k] = v;
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const PATHS: Record<string, string> = {
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21',
  micoff: 'M9 9v2a3 3 0 0 0 4.6 2.5M15 11V6a3 3 0 0 0-5.7-1.3M5.5 11a6.5 6.5 0 0 0 10.2 5.3M18.5 11a6.5 6.5 0 0 1-.6 2.7M12 17.5V21M4 4l16 16',
  chat: 'M4 5.5h16v11H10l-4.5 3.5v-3.5H4Z',
  send: 'M4 12 20 4.500l-5 15-3.500-6ZM11.500 13.500 20 4.500',
  list: 'M5 20v-7M12 20V5M19 20v-10',
  menu: 'M5 7h14M5 12h14M5 17h14',
  share: 'M12 15V4M8 7.5 12 3.500l4 4M5 13v6.500h14V13',
  people: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c0-3.500 2.900-6 6.500-6s6.500 2.500 6.500 6M17 9h5',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  brake: 'M12 4v12M6.500 11l5.500 5.500 5.500-5.500M6 20.500h12',
  nitro: 'M12 3c.5 4 5.500 5.500 5.500 11a5.500 5.500 0 0 1-11 0c0-2.500 1.500-3.500 2-5.500 1.500 1 2 2 2 3.500 1.500-2 2-5 1.500-9Z',
  shield: 'M12 3.500 19 6v5.500c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6Z',
  shock: 'M13.500 3 5.500 13.500H11L10 21l8.500-11.500H13Z',
  rocket: 'M12 2.500c3 2.500 4 6 4 9.500V16H8v-4c0-3.500 1-7 4-9.500ZM8 12l-3 4v3l3-2M16 12l3 4v3l-3-2M12 19v3',
  front: 'M12 20V4M5.500 10.500 12 4l6.500 6.500',
  rear: 'M12 4v16M5.500 13.500 12 20l6.500-6.500',
  triple: 'M12 20V4M9 7l3-3 3 3M9.500 20 4.500 8M3.500 12l1-4 3.700 1.700M14.500 20l5-12M20.500 12l-1-4-3.700 1.700',
  orb: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 9a3 3 0 0 0-3 3M12 1.500V2M12 22v.5M1.500 12H2M22 12h.5',
  pause: 'M8.500 6v12M15.500 6v12',
  close: 'M6 6l12 12M18 6 6 18',
  sound: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  mute: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM16 9.500l5 5M21 9.500l-5 5',
};
export function icon(n: string) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', PATHS[n]); s.append(p);
  return s;
}
const SUIT: Record<string, string> = {
  S: 'M50 4C38 26 8 42 8 64c0 15 11 23 22 23 7 0 13-3 17-8-1 8-5 13-12 17h30c-7-4-11-9-12-17 4 5 10 8 17 8 11 0 22-8 22-23C92 42 62 26 50 4Z',
  H: 'M50 94C40 76 6 56 6 30 6 15 17 6 28 6c10 0 18 6 22 16C54 12 62 6 72 6c11 0 22 9 22 24 0 26-34 46-44 64Z',
  D: 'M50 3C60 22 74 38 88 50 74 62 60 78 50 97 40 78 26 62 12 50 26 38 40 22 50 3Z',
  C: 'M50 5c13 0 22 10 22 21 0 6-2 11-6 15 3-1 6-2 9-2 12 0 20 9 20 21S86 82 74 82c-8 0-15-4-20-11 1 11 5 20 13 25H33c8-5 12-14 13-25-5 7-12 11-20 11C14 82 5 72 5 60s8-21 20-21c3 0 6 1 9 2-4-4-6-9-6-15C28 15 37 5 50 5Z',
};
export const SUIT_NAME: Record<string, string> = { S: 'qarg‘a', H: 'toppon', D: 'g‘ishtin', C: 'chillak' };
export function suitIcon(s: string) {
  const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  v.setAttribute('viewBox', '0 0 100 100'); v.setAttribute('class', `suit ${s === 'H' || s === 'D' ? 'red' : 'black'}`); v.setAttribute('role', 'img'); v.setAttribute('aria-label', SUIT_NAME[s]);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', SUIT[s]); v.append(p);
  return v;
}
/** 108 da odam ko'p bo'lsa ikkinchi koloda qo'shiladi, uning kartalari 'x' bilan tugaydi */
export const rankOf = (c: string) => c.slice(1).replace('x', '');
const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const UNO_COLOR: Record<string, string> = { R: 'qizil', Y: 'sariq', G: 'yashil', B: 'ko‘k' };
/** UNO kartasi: rang + qiymat + nusxa raqami ('R71', 'WF2'), rang harflari 108 mastlariga to'g'ri kelmaydi */
export const isUno = (c: string) => 'RYGBW'.includes(c[0]);
export const colorChip = (c: string) => h(`i.chip.${c}`, { role: 'img', 'aria-label': UNO_COLOR[c] });
/** Kartaning rasm varag'idagi o'rni: cards.webp 10x4, uno.webp 13x5 */
export function cell(c: string) {
  if (!isUno(c)) return { col: RANKS.indexOf(rankOf(c)), row: 'SHDC'.indexOf(c[0]), cols: 10, rows: 4 };
  return { col: c[0] === 'W' ? 'WF'.indexOf(c[1]) : '0123456789SRD'.indexOf(c[1]), row: 'RYGBW'.indexOf(c[0]), cols: 13, rows: 5 };
}
export const cardStyle = (c: string) => { const p = cell(c); return `background-position:${(p.col / (p.cols - 1)) * 100}% ${(p.row / (p.rows - 1)) * 100}%`; };
const RN: Record<string, string> = { J: 'valet', Q: 'dama', K: 'qirol', A: 'tuz' };
const UN: Record<string, string> = { S: 'o‘tkazish', R: 'yo‘nalish', D: '+2' };
export const cardName = (c: string) => isUno(c) ? (c[0] === 'W' ? (c[1] === 'F' ? '+4' : 'rang tanlash') : `${UNO_COLOR[c[0]]} ${UN[c[1]] ?? c[1]}`) : `${SUIT_NAME[c[0]]} ${RN[rankOf(c)] ?? rankOf(c)}`;
export const cardEl = (c: string, tag = 'div') => h(`${tag}.card${isUno(c) ? '.uno' : ''}`, { style: cardStyle(c), 'aria-label': cardName(c) });
