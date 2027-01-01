import * as THREE from 'three/webgpu';
import type { Machine } from '../sim/machines';
import { CARGO, HITCH, TRAILER, TRAILER_HOME, Trailer, newTrailer, roomFor, type TrailerState } from '../sim/trailer';
import { MODEL } from '../resort/data';
import type { Gun } from '../resort/resort';
import { angDiff, clamp, smooth } from '../world/noise';
import type { Post, Wall } from '../world/solids';
import { TrailerModel } from '../vehicles/trailermodel';
import { gapTo } from './hop';
import type { Game } from './game';
import type { Act } from './hill';

const UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0);
/** A snowmobile on its way up or down the ramp. */
interface Move { uid: string; t: number; off: boolean; from: THREE.Vector3; yaw: number }

/** The trailer in play: hitching, loading, and keeping what is on it in place. */
export class Haul {
  readonly trailer: Trailer;
  private view!: TrailerModel;
  move: Move | null = null;
  private readonly v = new THREE.Vector3(); private readonly w = new THREE.Vector3(); private readonly q = new THREE.Quaternion(); private readonly q2 = new THREE.Quaternion();
  private readonly near5: Post[] = [];

  constructor(private readonly g: Game) { this.trailer = new Trailer(() => this.s, g.world.snow); }
  get s(): TrailerState { return (this.g.hill.resort.s.trailer ??= newTrailer()); }
  async build(): Promise<void> { this.view = await TrailerModel.create(); this.g.world.scene.add(this.view.root); }
  /** After loading or starting a game. */
  load(): void { this.move = null; this.trailer.load(); }
  /** Back beside the garage for a new winter. */
  home(): void { this.trailer.drop(); this.trailer.put(...TRAILER_HOME); }

  /** The truck it is on, if that truck is here and nobody else has it. */
  get truck(): Machine | null { return this.s.on ? this.g.machines.find((m) => m.id === this.s.on) ?? null : null; }
  has(uid: string): boolean { return this.s.deck.some((d) => d.uid === uid); }
  /** Metres from a point to its edge. */
  near(x: number, z: number): number { let d = 1e9; for (const o of this.trailer.solids()) d = Math.min(d, gapTo(o, x, z)); return d; }
  /** Its boxes, for everything except its own truck and what stands on it. */
  solids(m?: Machine): readonly Wall[] { return m && (this.s.on === m.id || this.has(m.id)) ? [] : this.trailer.solids(); }

  /** After each step of its truck. Returns how hard it was bumped. */
  pull(m: Machine, was: number, h: number): number { return this.trailer.pull(m, was, h, this.near5, this.walls); }
  private readonly walls: Wall[] = [];
  /** Things round the trailer, looked up once a frame. */
  gather(m: Machine): void {
    const p = this.trailer.p;
    this.near5.length = 0; this.near5.push(...this.g.ob.near(p.x, p.z, 7).map((o) => ({ ...o })));
    this.walls.length = 0;
    for (const w of this.g.ob.walls) if (Math.hypot(w.x - p.x, w.z - p.z) < 26) this.walls.push(w);
    for (const o of this.g.machines) if (o !== m && !this.has(o.id) && o.body.p.distanceToSquared(p) < 200) this.walls.push(...o.solids().map((b) => ({ ...b })));
  }

  // ------------------------------------------------------------------ every frame
  update(dt: number): void {
    const g = this.g, s = this.s, R = g.hill.resort.s, T = this.trailer;
    if (s.on && (!this.truck || R.rigs.find((r) => r.uid === s.on)?.busy)) T.drop();
    // sold, sent off with crew, or put somewhere else
    const gone = s.deck.filter((d) => { const r = R.rigs.find((o) => o.uid === d.uid); return r ? !!r.busy : !R.guns.some((o) => o.uid === d.uid); });
    if (gone.length) { s.deck = s.deck.filter((d) => !gone.includes(d)); g.hill.stale = true; }
    if (!s.on) T.lie(null, 1); else if (this.truck?.hand && Math.abs(this.truck.speed) < 0.02) T.lie(this.truck, Math.min(1, dt * 8));
    if (this.move) this.roll(dt);
    for (const d of s.deck) {
      if (this.move?.uid === d.uid) continue;
      const m = g.machines.find((o) => o.id === d.uid);
      T.world(0, TRAILER.deck, this.mid(d), this.v);
      if (m) this.pin(m, this.v, T.q); else { const o = R.guns.find((q) => q.uid === d.uid); if (o) { o.x = this.v.x; o.z = this.v.z; o.yaw = o.at = T.yaw; } }
    }
    const v = this.view;
    for (const k of g.views.keys()) if (g.machines[k]?.kind === 'truck') v.fit(g.views[k].root);
    const t = this.truck, wants = this.move || (!(t && (g.at >= 0 && g.machines[g.at] === t)) && Math.abs(t?.speed ?? 0) < 0.3 && g.at !== -1 && this.near(g.focusOn.x, g.focusOn.z) < 9) ? 1 : 0;
    v.open = clamp(v.open + Math.sign(wants - v.open) * Math.min(Math.abs(wants - v.open), dt * 1.4), 0, 1);
    v.brake.value = t && g.world.sky.elevation < 1 ? (t.controls.brake > 0.1 || t.hand ? 2.2 : 0.7) : t && t.controls.brake > 0.1 && t.speed > 0.5 ? 1.6 : 0;
    v.sync(T);
  }
  private mid(d: { at: number; len: number }): number { return TRAILER.front - d.at - d.len / 2; }
  private pin(m: Machine, at: THREE.Vector3, q: THREE.Quaternion): void { m.body.pose(at, q); m.hand = true; m.controls.throttle = m.controls.brake = m.controls.steer = 0; }

  /** Ride the ramp. The path runs from where the sled stood to the foot of the ramp, up it, and along the deck. */
  private roll(dt: number): void {
    const M = this.move!, d = this.s.deck.find((o) => o.uid === M.uid), m = this.g.machines.find((o) => o.id === M.uid);
    if (!d || !m) { this.move = null; return; }
    M.t = Math.min(1, M.t + dt / 2.4);
    const T = this.trailer, u = smooth(0, 1, M.off ? 1 - M.t : M.t), snow = this.g.world.snow;
    const foot = T.world(0, 0, TRAILER.foot - 0.9, new THREE.Vector3()), top = T.world(0, TRAILER.deck, TRAILER.back, new THREE.Vector3()), end = T.world(0, TRAILER.deck, this.mid(d), new THREE.Vector3());
    foot.y = snow.height(foot.x, foot.z);
    const P = [M.from, foot, top, end], L = [0]; for (let i = 1; i < 4; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
    const at = (s: number, o: THREE.Vector3) => { let i = 1; while (i < 3 && s > L[i]) i++; const k = clamp((s - L[i - 1]) / Math.max(0.01, L[i] - L[i - 1]), i === 1 ? -9 : 0, i === 3 ? 9 : 1); return o.lerpVectors(P[i - 1], P[i], k); };
    const s = L[3] * u, a = at(s - 0.9, this.v), b = at(s + 0.9, this.w), pitch = Math.atan2(b.y - a.y, Math.max(0.2, Math.hypot(b.x - a.x, b.z - a.z)));
    // turn in line with the trailer before the ramp
    const line = smooth(0, Math.max(0.6, L[1] * 0.8), s), yaw = M.yaw + angDiff(T.yaw, M.yaw) * line;
    const mid = a.add(b).multiplyScalar(0.5);
    this.q.setFromAxisAngle(UP, yaw).multiply(this.q2.setFromAxisAngle(SIDE, -pitch));
    if (s > L[2]) this.q.slerp(T.q, smooth(0, 1, (s - L[2]) / Math.max(0.1, L[3] - L[2])));
    this.pin(m, mid, this.q); m.rpm = 0.45; for (let i = 0; i < m.travel.length; i++) m.travel[i] += (M.off ? -1 : 1) * dt * 2.4;
    if (M.t < 1) return;
    this.move = null;
    if (M.off) { this.s.deck = this.s.deck.filter((o) => o !== d); m.place(M.from.x, M.from.z, T.yaw); m.settle(); this.g.hud.toast('Off the trailer', 1.6); } else this.g.hud.toast('Loaded. Get off, then drive the truck', 3);
  }

  // ------------------------------------------------------------------ Triangle
  /** Room and weight for something, or why not. */
  private put(uid: string, model: string): boolean {
    const [len, kg] = CARGO[model], at = roomFor(this.s.deck, len);
    if (at < 0) { this.g.news('The trailer is full'); return false; }
    this.s.deck.push({ uid, at, len, kg }); this.g.hill.stale = true;
    return true;
  }
  /** What a machine or person beside the trailer can do. */
  act(): Act | null {
    const g = this.g, m = g.at >= 0 ? g.machines[g.at] : null, T = this.trailer, p = g.focusOn, s = this.s;
    if (this.move) return null;
    if (m?.kind === 'truck') {
      if (Math.abs(m.speed) > 0.6) return null;
      if (s.on === m.id) return { text: 'Unhitch the trailer', run: () => { T.drop(); g.news('Unhitched'); } };
      if (!s.on && T.reach(m) < HITCH) return { text: 'Hitch the trailer', run: () => this.hitch(m) };
      return null;
    }
    const still = Math.abs(this.truck?.speed ?? 0) < 0.3;
    if (m?.kind === 'sled') {
      if (this.has(m.id)) return still ? { text: 'Ride off the trailer', run: () => { const f = T.world(0, 0, TRAILER.foot - 3.4, new THREE.Vector3()); f.y = g.world.snow.height(f.x, f.z); this.move = { uid: m.id, t: 0, off: true, from: f, yaw: T.yaw }; } } : null;
      const [x, z] = T.local(p.x, p.z);
      if (still && Math.abs(m.speed) < 3 && Math.abs(x) < 3 && z < TRAILER.back - 0.8 && z > TRAILER.foot - 6) return { text: 'Ride onto the trailer', run: () => { if (!this.put(m.id, 'sled')) return; const f = m.body.at(0, 0, 0, new THREE.Vector3()); this.move = { uid: m.id, t: 0, off: false, from: f, yaw: m.body.heading }; g.mcam.reset(); } };
      return null;
    }
    if (!g.who?.walker || !still) return null;
    for (const d of s.deck) { const o = g.hill.resort.s.guns.find((q) => q.uid === d.uid); if (o && Math.hypot(o.x - p.x, o.z - p.z) < 2.6) return { text: 'Take the snow gun off the trailer', run: () => { s.deck = s.deck.filter((q) => q !== d); g.hill.stale = true; g.hill.take('gun', o.uid); } }; }
    const e = T.eye({ x: 0, z: 0 });
    if (Math.hypot(e.x - p.x, e.z - p.z) < 1.9) {
      if (s.on) return { text: 'Unhitch the trailer', run: () => { T.drop(); g.news('Unhitched'); } };
      const t = g.machines.find((o, k) => o.kind === 'truck' && !g.hill.taken(k) && T.reach(o) < HITCH);
      if (t) return { text: 'Hitch the trailer', run: () => this.hitch(t) };
    }
    return null;
  }
  private hitch(m: Machine): void { this.trailer.hitch(m); this.g.sound?.thump(0.4); this.g.news('Hitched. Turn gently when you back up'); }
  /** A gun being moved by hand or on a tow bar, close enough to load. */
  gunAct(o: Gun): Act | null {
    if (this.near(o.x, o.z) > 3 || Math.abs(this.truck?.speed ?? 0) > 0.3 || roomFor(this.s.deck, CARGO[o.model][0]) < 0) return null;
    return { text: 'Put the snow gun on the trailer', run: () => { if (!this.put(o.uid, o.model)) return; this.g.hill.load = null; o.on = o.auto = false; this.g.news('The snow gun is on the trailer'); } };
  }
  /** Ring round the coupler while a truck is looking for it. */
  target(): { x: number; z: number; ready: boolean } | null {
    const g = this.g, m = g.at >= 0 ? g.machines[g.at] : null;
    if (m?.kind !== 'truck' || this.s.on) return null;
    const d = this.trailer.reach(m);
    return d < 14 ? { ...this.trailer.eye({ x: 0, z: 0 }), ready: d < HITCH } : null;
  }
  /** For a trailer that got stuck somewhere: it appears behind the truck. */
  fetch(m: Machine): void { this.trailer.drop(); this.trailer.behind(m); this.trailer.hitch(m); }
  /** Off the deck without riding, when a machine is reset or taken. */
  release(uid: string): void { this.s.deck = this.s.deck.filter((d) => d.uid !== uid); if (this.move?.uid === uid) this.move = null; }
  nameOf(uid: string): string { const r = this.g.hill.resort.s.rigs.find((o) => o.uid === uid); return r ? MODEL[r.model].name : 'Snow gun'; }
}
