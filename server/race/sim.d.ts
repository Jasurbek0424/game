// sim.js uchun turlar: hisobni server ham, brauzer ham ishlatadi, server esa TypeScript o'qimaydi
export type CarSpec = { id: string; name: string; color: number; top: number; acc: number; turn: number; grip: number };
export type Track = { id: string; n: number; len: number; step: number; x: Float32Array; z: Float32Array; tx: Float32Array; tz: Float32Array; bend: Float32Array };
export type Spot = { s: number; lat: number; x: number; z: number };
export type Mode = 'mine' | 'auto' | 'far';
export type Car = {
  id: string; spec: CarSpec; name: string; bot: boolean; color: number; mode: Mode; out: boolean; skill: number; lane: number;
  x: number; z: number; heading: number; vx: number; vz: number; steer: number;
  at: number; lat: number; dist: number; done: number | null; lost: number; hit: number; age: number;
  items: number[]; boost: number; shield: number; stun: number;
};
export type Shot = { s: number; lat: number; v: number; w: number };
export type Entry = { id: string; name: string; car: string; color?: number; bot: boolean };
export type Input = { steer: number; brake: boolean };
export type Race = { track: Track; laps: number; cars: Car[]; time: number };
export type TrackId = 'shahar' | 'tog' | 'sohil' | 'chol' | 'qish' | 'vulqon' | 'samarqand';

export const CARS: CarSpec[];
export const HALF: number;
export const SLOTS: number;
export const ITEMS: readonly ['', 'nitro', 'shield', 'shock', 'rocket', 'front', 'rear', 'triple', 'orb'];
export const TRACKS: Record<TrackId, { name: string; points: [number, number][] }>;
export function buildTrack(id?: string): Track;
export function spotsOf(t: Track): Spot[];
export function speedOf(c: Car): number;
export function lapOf(r: Race, c: Car): number;
export function makeCar(t: Track, slot: number, e: Entry, rnd?: () => number): Car;
export function locate(t: Track, c: Car): void;
export function place(t: Track, c: Car, dist: number): void;
export function rescue(t: Track, c: Car): void;
export function botInput(t: Track, c: Car, cars: Car[]): Input;
export function makeRace(track: Track, laps: number, entries: Entry[], rnd?: () => number): Race;
export function step(r: Race, dt: number, input?: Input): void;
export function gapOf(t: Track, a: number, b: number): number;
export function roadAt(t: Track, s: number, lat: number): { x: number; z: number; heading: number };
export function moveShot(o: Shot, dt: number): void;
export function standings(r: Race): Car[];
export function pack(r: Race): number[][];
export function unpack(c: Car, a: number[]): void;
