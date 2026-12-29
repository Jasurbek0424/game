import type { Snap } from './race/race';

export type Member = { id: string; name: string; avatar: string; bot: boolean; online: boolean; mic: boolean; cid: string | null; num: number; pending: boolean; car?: string };
export type Result = { id: string; hand: string[]; add: number; total: number; reset: boolean; out: boolean };
export type Pair = { a: string; d: string | null };
export type Game = {
  phase: 'play' | 'roundEnd' | 'gameEnd'; round: number; turn: string | null; top: string | null; discardCount: number; suit: string; deck: number;
  dir?: 1 | -1; uno?: string | null; called?: boolean; chain?: string | null; target?: number; // faqat UNO
  table?: Pair[]; trumpCard?: string | null; attacker?: string; defender?: string; taking?: boolean; targets?: Record<string, string[]>; // faqat Durak
  cover: '8' | 'A' | null; drawn: boolean; pending: number; hand: string[]; playable: string[];
  players: { id: string; count: number; score: number; out: boolean; place: number }[]; results: Result[] | null; winner: string | null;
};
export type Ev = { t: string; id?: string; card?: string; suit?: string; n?: number; rank?: string; winner?: string; loser?: string; place?: number; by?: string; round?: number; as?: 'attack' | 'beat' | 'transfer'; taken?: boolean; table?: Pair[] };
export type ChatMsg = { id: string; name: string; avatar: string; text: string };
export type Options = { handSize: number; turnTime: number; penaltySkips?: boolean; kingOfSpades?: boolean; target?: number; stacking?: boolean; strictFour?: boolean; transfer?: boolean; track?: string; laps?: number; powers?: boolean; fill?: boolean };
export type State = { kind: '108' | 'uno' | 'durak' | 'race'; max: number; seq: number; code: string; host: string; options: Options; left: number | null; members: Member[]; game: Game | null; events: Ev[] };

type Handlers = {
  state(s: State): void; snap(m: Snap): void; welcome(m: { you: string; token: string; code: string; cid: string }): void; error(e: string): void;
  refused(e: string, gone: boolean): void; chat(m: ChatMsg): void; chats(list: ChatMsg[]): void; rtc(from: string, data: object): void; audio(b: ArrayBuffer): void; link(up: boolean): void; kicked(removed: boolean): void;
};

export class Net {
  private ws: WebSocket | null = null;
  private join: Record<string, unknown> | null = null;
  private retry = 0; private timer = 0; private seen = 0;
  constructor(private h: Handlers) {
    const wake = () => { if (this.join && (!this.ws || this.ws.readyState > 1 || Date.now() - this.seen > 25_000)) this.open(); };
    document.addEventListener('visibilitychange', () => !document.hidden && wake());
    addEventListener('online', wake);
    setInterval(() => {
      if (this.ws?.readyState !== 1) return;
      if (Date.now() - this.seen > 25_000) this.open(); else this.send({ t: 'ping' });
    }, 8000);
  }
  connect(join: Record<string, unknown>) { this.join = join; this.retry = 0; this.open(); }
  leave() { this.join = null; this.send({ t: 'leave' }); setTimeout(() => this.ws?.close(), 100); }

  private open() {
    clearTimeout(this.timer);
    if (this.ws) { this.ws.onclose = this.ws.onmessage = null; this.ws.close(); }
    const ws = (this.ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`));
    ws.binaryType = 'arraybuffer';
    this.seen = Date.now();
    ws.onopen = () => { this.retry = 0; ws.send(JSON.stringify({ t: 'join', ...this.join })); };
    ws.onmessage = ({ data }) => {
      this.seen = Date.now();
      if (typeof data !== 'string') { this.h.audio(data); return; }
      const m = JSON.parse(data);
      if (m.t === 'welcome') { this.join = { ...this.join, code: m.code, token: m.token }; this.h.link(true); this.h.welcome(m); }
      else if (m.t === 'snap') this.h.snap(m);
      else if (m.t === 'state') this.h.state(m);
      else if (m.t === 'error') this.h.error(m.error);
      else if (m.t === 'refused') { this.join = null; this.h.refused(m.error, !!m.gone); }
      else if (m.t === 'chat') this.h.chat(m);
      else if (m.t === 'chats') this.h.chats(m.list);
      else if (m.t === 'rtc') this.h.rtc(m.from, m.data);
    };
    ws.onclose = (e) => {
      if (!this.join) return; // o'zi chiqqan
      if (e.code === 4001 || e.code === 4002) { this.join = null; this.h.kicked(e.code === 4002); return; }
      this.h.link(false);
      this.timer = window.setTimeout(() => this.open(), Math.min(6000, 400 * 2 ** this.retry++));
    };
  }
  send(m: object) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }
  bin(b: ArrayBuffer) { if (this.ws?.readyState === 1 && this.ws.bufferedAmount < 32_000) this.ws.send(b); }
}
