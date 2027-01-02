import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as THREE from 'three/webgpu';
import { TSL } from '../render/tsl';
import { model } from '../render/assets';
import { POSES, COOK, STRIDE, outfit, type Figure, type Look } from '../render/crowd';
import { parts } from './rider';
import { CHAIRS, CLERK, DOOR_IN, HALL, LINE, PORCH, SHELVES, STOVE, spot } from '../world/hallplan';
import { DISH, DISHES, STUFF, STUFFS, type Kitchen } from '../resort/food';
import type { Resort } from '../resort/resort';
import type { Life } from './life';
import type { World } from './world';
import type { Person } from './folk';
import type { Post } from '../world/solids';
import { angDiff } from '../world/noise';

const { Fn, float, fract, hash, floor, mix, positionWorld, smoothstep, texture, uniform, vec3, cameraPosition } = TSL;
const K = Object.fromEntries(POSES.foot.map((n, i) => [n, i])) as Record<string, number>, CUP = parts('cup'), PHONE = parts('phone');
/** Tables of poses someone sitting drifts through. */
const SITS: [string, string, number][] = [['table', 'table2', 0], ['cup', 'cup2', CUP], ['table', 'table3', 0], ['table2', 'table', 0], ['cup2', 'cup', CUP], ['table3', 'table2', 0]];
const TALKS: [string, string, number][] = [['stand', 'look', 0], ['talk', 'talk2', 0], ['phone', 'phone', PHONE], ['pockets', 'stand', 0]];
type Spot = [number, number];
interface Eater { seed: number; x: number; f: number; yaw: number; v: number; walked: number; state: 'walk' | 'line' | 'pay' | 'sit'; path: Spot[]; then: () => void; chair: number; t: number; gone?: boolean }
const ease = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };

/** Inside the lodge: one room in a scene of its own, drawn instead of the mountain while you are in it. */
export class Hall {
  on = false;
  readonly scene = new THREE.Scene();
  /** People standing about, for whoever walks through. */
  readonly posts: Post[] = [];
  private readonly people: Eater[] = [];
  private readonly day = uniform(1); private readonly lamps = uniform(1); private readonly heat = uniform(1);
  private readonly skyTop = uniform(new THREE.Color()); private readonly skyLow = uniform(new THREE.Color()); private readonly ground = uniform(new THREE.Color());
  private readonly sunny = new THREE.DirectionalLight(0xdfeaff, 1); private readonly warm = new THREE.HemisphereLight(0xffdcae, 0x6b4526, 1); private readonly hearth = new THREE.PointLight(0xff8a3a, 4, 9, 1.8);
  private readonly pens: THREE.InstancedMesh; private crates?: THREE.InstancedMesh;
  private readonly canvas = document.createElement('canvas'); private readonly print: THREE.CanvasTexture; private sign = '';
  private readonly fig: Figure = { kind: 'foot', x: 0, y: 0, z: 0, yaw: 0, a: 0, b: 0, t: 0, seed: 0, gx: 0, gz: 0, held: 0 };
  /** Boxes stand a little apart, so they read as boxes. */
  private readonly small = new THREE.Vector3(0.9, 0.9, 0.9);
  private readonly look: Look = { mask: 0, pattern: 0, size: 1, wide: 1, head: 1, kid: false };
  private env?: THREE.RenderTarget; private pm?: THREE.PMREMGenerator; private lit = -1;
  private readonly root = new THREE.Group(); private t = 0; private wait = 0; private next = 0.11; private home: THREE.Object3D | null = null;
  private readonly m = new THREE.Matrix4();

  private constructor(private readonly w: World, private readonly r: Resort, private readonly life: Life) {
    this.root.position.set(HALL.x, HALL.floor, HALL.z); this.root.rotation.y = Math.PI;
    this.sunny.position.set(HALL.x + 2, 6, HALL.z - 12); this.sunny.target.position.set(HALL.x, 1, HALL.z); this.hearth.position.set(-6.0, 0.9, -0.8);
    this.canvas.width = 2772; this.canvas.height = 356;
    this.print = new THREE.CanvasTexture(this.canvas); this.print.colorSpace = THREE.SRGBColorSpace; this.print.anisotropy = 8;
    const disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dark = new THREE.MeshBasicNodeMaterial({ color: 0x120a05, transparent: true, depthWrite: false });
    dark.opacityNode = smoothstep(0.5, 0.08, TSL.uv().sub(0.5).length()).mul(0.5);
    this.pens = new THREE.InstancedMesh(disc, dark, 48); this.pens.frustumCulled = false; this.pens.count = 0;
    this.root.add(this.hearth);
    this.scene.add(this.root, this.sunny, this.sunny.target, this.warm, this.pens); this.scene.background = new THREE.Color(0x0a0705);
  }
  static async create(w: World, r: Resort, life: Life): Promise<Hall> { const h = new Hall(w, r, life); await h.build(); return h; }

  private async build(): Promise<void> {
    const src = (await model('hall')).scene, done = new Map<string, THREE.Material>();
    const make = (m: THREE.MeshStandardMaterial): THREE.Material => {
      let out = done.get(m.name); if (out) return out;
      const flick = this.heat;
      if (m.normalMap) {
        // the light was worked out beforehand: lamps, daylight and fire each in a channel of its own, as a square root
        const c: any = texture(m.map!).rgb, q: any = texture(m.normalMap).rgb, orm: any = texture(m.roughnessMap!).rgb, l = q.mul(q);
        const light = vec3(1.0, 0.74, 0.47).mul(l.r).mul(this.lamps).mul(3.1).add(vec3(0.74, 0.87, 1.0).mul(l.g).mul(this.day).mul(3.2)).add(vec3(1.0, 0.43, 0.14).mul(l.b).mul(flick).mul(1.5));
        const n = new THREE.MeshStandardNodeMaterial(); n.colorNode = c.mul(orm.b); n.metalnessNode = orm.b; n.roughnessNode = orm.g.max(0.16); n.emissiveNode = c.mul(light).mul(orm.r.mul(0.35).add(0.65)).mul(float(1).sub(orm.b.mul(0.6))); out = n;
      } else if (m.name === 'outside') {
        // what lies beyond the glass: snow, a dark line of trees and the sky
        const n = new THREE.MeshBasicNodeMaterial();
        n.colorNode = Fn(() => {
          const d: any = positionWorld.sub(cameraPosition).toVar(), y = d.y.div(d.xz.length().max(0.05)).toVar(), a = TSL.atan(d.x, d.z).add(4).toVar();
          // a row of firs: each one a cone with drooping tiers, its own height, and snow on the upper side of its branches
          const row = (n: number, tall: number, seed: number) => {
            const u = a.mul(n), i = floor(u), r = hash(i.add(seed)).toVar(), h = r.mul(0.5).add(0.6).mul(tall), k = y.add(0.03).div(h).toVar(), x = fract(u).sub(0.5).add(r.sub(0.5).mul(0.3)).abs().toVar(), tier = fract(k.mul(6)).toVar();
            return vec3(smoothstep(0.05, -0.05, x.sub(float(1).sub(k).mul(0.62).mul(float(1.12).sub(tier.mul(0.42))))).mul(smoothstep(1, 0.97, k)), smoothstep(0.35, 0.05, tier), 0);
          };
          const far = row(74, 0.13, 400).toVar(), near = row(31, 0.25, 900).toVar(), sky = mix(this.skyLow, this.skyTop, smoothstep(0.02, 0.9, y)), snow = mix(this.ground, this.ground.mul(0.72), smoothstep(-0.9, -0.02, y));
          const green = vec3(0.10, 0.14, 0.13), woods = mix(mix(sky, mix(this.ground.mul(green.mul(2.3)), this.skyLow, 0.28), far.x), this.ground.mul(mix(green, vec3(0.5, 0.56, 0.62), near.y.mul(0.5))), near.x);
          return mix(woods, snow, smoothstep(0.012, -0.012, y.add(0.02)));
        })(); out = n;
      } else if (m.name === 'fire') {
        // tongues of flame on upright sheets, torn at the edges and rising; where there is no flame the sheet is clear
        const n = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), t: any = TSL.time, P: any = vec3(float(HALL.x).sub(positionWorld.x), positionWorld.y.sub(HALL.floor), float(HALL.z).sub(positionWorld.z));
        const noise = (x: any, y: any) => { const i = floor(x).toVar(), j = floor(y).toVar(), u = fract(x).toVar(), v = fract(y).toVar(), q = (a: number, b: number) => hash(i.add(a).add(j.add(b).mul(57)).add(5000)), e = u.mul(u).mul(float(3).sub(u.mul(2))), g = v.mul(v).mul(float(3).sub(v.mul(2))); return mix(mix(q(0, 0), q(1, 0), e), mix(q(0, 1), q(1, 1), e), g); };
        const body = Fn(() => {
          const x = P.z.add(0.8).add(P.x.mul(31)).toVar(), y = P.y.sub(0.30).div(0.68).toVar(), w = noise(x.mul(7).add(40), y.mul(3).sub(t.mul(3.1)).add(200)).sub(0.5).mul(y.mul(0.34).add(0.03)).toVar(), lick = noise(x.add(w).mul(9).add(80), t.mul(2.3).add(30)).mul(0.55).add(0.5), side = float(1).sub(P.z.add(0.8).add(w).abs().div(0.42)).max(0);
          const k = side.mul(1.5).min(1).mul(lick).sub(y).toVar(), tear = noise(x.mul(15).add(90), y.mul(8).sub(t.mul(5)).add(300)).mul(0.34).mul(y.add(0.25)); return k.sub(tear);
        })();
        const hot = smoothstep(0.0, 0.5, body); n.colorNode = mix(vec3(0.95, 0.14, 0.015), vec3(1.0, 0.62, 0.20), hot).mul(flick).mul(hot.mul(1.5).add(0.5)); n.opacityNode = smoothstep(0.0, 0.10, body).mul(0.55); out = n;
      } else if (m.name === 'bulb' || m.name === 'case_light') { const n = new THREE.MeshBasicNodeMaterial(); n.colorNode = vec3(1.0, 0.78, 0.48).mul(this.lamps.mul(m.name === 'bulb' ? 4.2 : 1.6).add(0.15)); out = n; }
      else if (m.name === 'clear') { out = new THREE.MeshStandardNodeMaterial({ color: 0xcfe0e0, roughness: 0.05, transparent: true, opacity: 0.13, depthWrite: false }); }
      else out = new THREE.MeshStandardNodeMaterial({ color: 0x15181a, roughness: 0.7 });
      out.name = `hall_${m.name}`; done.set(m.name, out); return out;
    };
    src.traverse((o) => { const q = o as THREE.Mesh; if (q.isMesh) { q.material = make(q.material as THREE.MeshStandardMaterial); q.frustumCulled = false; } });
    this.root.add(src);
    this.root.add(this.signs());
    // the flames stand on full-width sheets, one behind another, in place of the model's small ones
    const flame = done.get('fire'); if (flame) { src.traverse((o) => { if ((o as THREE.Mesh).material === flame) o.visible = false; }); [0.34, 0.42, 0.5].forEach((d) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.78).rotateY(Math.PI / 2), flame); q.position.set(-HALL.w + d, 0.69, -0.8); q.frustumCulled = false; this.root.add(q); }); }
    // three boards over the counter, written by the game
    const g = new THREE.BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
    [-2.15, 0.5, 3.15].forEach((x, i) => { const a = i * 4, W = 1.14; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(x + (u * 2 - 1) * W, 2.32 + v * 0.79, -2.393 - v * 0.112); uv.push((i + u) / 3, v); } idx.push(a, a + 1, a + 2, a, a + 2, a + 3); });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const chalk = new THREE.MeshBasicNodeMaterial(); chalk.colorNode = texture(this.print).rgb.mul(this.lamps.mul(0.75).add(this.day.mul(0.35)).add(0.1));
    const sign = new THREE.Mesh(g, chalk); sign.frustumCulled = false; this.root.add(sign);
    const box = (await model('fleet')).scene.getObjectByName('crate');
    if (box) {
      box.updateWorldMatrix(true, true); const mesh = ((box as THREE.Mesh).isMesh ? box : box.children.find((o) => (o as THREE.Mesh).isMesh)) as THREE.Mesh, inv = box.matrixWorld.clone().invert(), at = inv.multiply(mesh.matrixWorld), old = mesh.material as THREE.MeshStandardMaterial;
      this.local = at; this.crates = new THREE.InstancedMesh(mesh.geometry, new THREE.MeshStandardNodeMaterial({ map: old.map, roughness: 0.85, emissiveMap: old.map, emissive: 0x3a2818 }), SHELVES.length); SHELVES.forEach((_, i) => this.crates!.setColorAt(i, new THREE.Color().setHSL(0.085 + 0.02 * Math.sin(i * 5.1), 0.25, 0.62 + 0.2 * Math.sin(i * 7.7)))); this.crates.frustumCulled = false; this.crates.count = 0; this.root.add(this.crates);
    }
    this.write();
  }
  private local = new THREE.Matrix4();

  // ------------------------------------------------------------------ coming and going
  /** Step in. The player and the crowd are drawn in this room until you leave. */
  enter(p: Person): void {
    if (this.on) return; this.on = true;
    this.home = p.rider.root.parent; this.scene.add(p.rider.root, this.life.crowd.group); this.life.indoors = true;
    const s = p.walker!, [x, z] = spot(DOOR_IN.x, DOOR_IN.f - 0.5); s.out = PORCH; s.floor = HALL.floor; s.place(x, z, 0); p.settle();
    this.fill(); this.write();
  }
  /** Back out onto the porch, or wherever the game wants the player next. */
  leave(p: Person, out?: [number, number]): void {
    if (!this.on) return; this.on = false; this.life.indoors = false;
    this.home?.add(p.rider.root, this.life.crowd.group); this.people.length = 0; this.posts.length = 0;
    const s = p.walker!; s.floor = null; if (out) s.place(out[0], out[1], Math.PI); p.settle();
  }
  /** What can be done where the player stands. */
  near(p: Person): 'door' | 'counter' | '' { const x = HALL.x - p.sim.p.x, f = HALL.z - p.sim.p.z; return f > 3.1 && Math.abs(x) < 1.5 ? 'door' : f < 0.2 && f > -2.1 && x > -3.9 && x < 4.9 ? 'counter' : ''; }

  // ------------------------------------------------------------------ people
  private get want(): number { const n = this.r.indoors; return Math.min(25, this.r.food.open ? n : Math.round(n * 0.45)); }
  private seat(): number { const free = CHAIRS.map((_, i) => i).filter((i) => !this.people.some((o) => o.chair === i)); return free.length ? free[Math.floor(Math.random() * free.length)] : -1; }
  private one(chair: number): Eater { this.next = (this.next + 0.6180339) % 0.97; return { seed: this.next, x: DOOR_IN.x, f: DOOR_IN.f + 0.6, yaw: 0, v: 0, walked: Math.random() * 3, state: 'walk', path: [], then: () => {}, chair, t: 0 }; }
  private fill(): void {
    this.people.length = 0;
    for (let n = this.want, k = 0; k < n; k++) {
      const c = this.seat(); if (c < 0) break; const o = this.one(c); this.people.push(o);
      if (k < Math.min(4, n * 0.25) && this.r.food.open) { o.state = 'line'; [o.x, o.f] = LINE(k); o.yaw = Math.PI; } else this.down(o);
    }
  }
  /** Every chair taken and every shelf full, to get all of it ready to draw. */
  full(): void { this.people.length = 0; for (let i = 0; i < 20; i++) { const o = this.one(i); this.people.push(o); this.down(o); } this.frame(0, this.cam, new THREE.Vector3(HALL.x, HALL.floor, HALL.z)); if (this.crates) this.crates.count = SHELVES.length; }
  private readonly cam = new THREE.PerspectiveCamera(80, 1.5);
  private down(o: Eater): void { const c = CHAIRS[o.chair]; o.state = 'sit'; o.x = c.x; o.f = c.f; o.yaw = c.s > 0 ? 0 : Math.PI; o.t = 30 + Math.random() * 120; o.v = 0; }
  private toSeat(o: Eater): void { const c = CHAIRS[o.chair], a = c.aisle; o.state = 'walk'; o.path = [...(a > -0.5 ? [[0.1, -0.75], [0.1, a]] as Spot[] : []), [c.x, a]]; o.then = () => this.down(o); }
  private out(o: Eater): void { const a = CHAIRS[o.chair].aisle; o.state = 'walk'; o.path = [[o.x, a], [0.1, a], [0.1, DOOR_IN.f + 0.8]]; o.then = () => { o.gone = true; }; }
  private live(dt: number, me: THREE.Vector3): void {
    const P = this.people, mx = HALL.x - me.x, mf = HALL.z - me.z, want = this.want; let here = 0; for (const o of P) if (o.path.length !== 3 || o.state !== 'walk') here++;
    if ((this.wait -= dt) <= 0) {
      this.wait = 1.4;
      if (P.length < want) { const c = this.seat(); if (c >= 0) { const o = this.one(c); P.push(o); if (this.r.food.open) { o.path = [[0.1, 2.0], [-0.6, -0.8]]; o.then = () => { o.state = 'line'; }; } else this.toSeatFrom(o); } } else if (here > want) { const o = P.find((q) => q.state === 'sit'); if (o) this.out(o); }
    }
    let place = 0;
    for (const o of P) {
      if (o.state === 'sit') { if ((o.t -= dt) <= 0) this.out(o); continue; }
      let to: Spot, top = 1.25;
      if (o.state === 'line') { const k = place++; to = LINE(Math.min(k, 7)); if (k === 0 && Math.hypot(to[0] - o.x, to[1] - o.f) < 0.15 && (o.t += dt) > 4.5) { o.t = 0; this.toSeat(o); continue; } } else to = o.path[0];
      const dx = to[0] - o.x, df = to[1] - o.f, d = Math.hypot(dx, df);
      // wait for whoever is straight ahead, the player too
      const ux = d ? dx / d : 0, uf = d ? df / d : 0, block = (x: number, f: number, r: number) => { const a = x - o.x, b = f - o.f, s = a * ux + b * uf; return s > 0 && s < r && Math.abs(a * uf - b * ux) < 0.42; };
      if (block(mx, mf, 0.9) || (o.state !== 'line' && P.some((q) => q !== o && q.state !== 'sit' && q.seed < o.seed && block(q.x, q.f, 0.7)))) top = 0;
      o.v += Math.max(-dt * 5, Math.min(dt * 2.5, Math.min(top, d * 2.4) - o.v)); const m = Math.min(d, Math.max(0, o.v) * dt);
      o.x += ux * m; o.f += uf * m; o.walked += m;
      if (d > 0.14) o.yaw += angDiff(Math.atan2(dx, df), o.yaw) * Math.min(1, dt * 6); else if (o.state === 'line') o.yaw += angDiff(place === 1 ? Math.PI : Math.PI / 2, o.yaw) * Math.min(1, dt * 4);
      if (o.state === 'walk' && d < 0.12) { o.path.shift(); if (!o.path.length) o.then(); }
    }
    for (let i = P.length - 1; i >= 0; i--) if (P[i].gone) P.splice(i, 1);
    this.posts.length = 0; for (const o of P) if (o.state === 'line') { const [x, z] = spot(o.x, o.f); this.posts.push({ x, z, r: 0.2 }); }
  }
  private toSeatFrom(o: Eater): void { const c = CHAIRS[o.chair], a = c.aisle; o.path = [[0.1, a], [c.x, a]]; o.then = () => this.down(o); }

  private put(x: number, f: number, yaw: number, seed: number, a: string | number, b: string | number, t: number, held = 0, y = 0): void {
    const g = this.fig; [g.x, g.z] = spot(x, f); g.y = HALL.floor + y; g.yaw = yaw + Math.PI; g.seed = seed; g.a = typeof a === 'string' ? K[a] : a; g.b = typeof b === 'string' ? K[b] : b; g.t = t; g.held = held;
    this.life.crowd.put(g, (g.x - this.life.eye.x) ** 2 + (g.z - this.life.eye.z) ** 2);
    if (this.pens.count < 48) this.pens.setMatrixAt(this.pens.count++, this.m.makeScale(0.95, 1, 0.95).setPosition(g.x, HALL.floor + 0.006, g.z));
  }
  private show(camera: THREE.PerspectiveCamera, me: THREE.Vector3): void {
    this.life.crowd.from(camera); this.life.eye.copy(camera.position); this.pens.count = 0;
    for (const o of this.people) {
      const size = outfit(o.seed, this.look).size;
      if (o.state === 'sit') { const w = this.t * 0.11 + o.seed * 40, k = Math.floor(w), s = SITS[(k + Math.floor(o.seed * 91)) % SITS.length], u = (w - k) * 4; this.put(o.x, o.f, o.yaw, o.seed, s[0], s[1], 0.5 - 0.5 * Math.cos(Math.PI * 2 * ease(u > 1 && u < 3 ? 0.5 : u <= 1 ? u / 2 : (u - 2) / 2)), s[2], 0.46 * (1 - size)); }
      else if (o.v > 0.12) { const u = ((o.walked / (1.44 * size)) % 1) * STRIDE, k = u | 0; this.put(o.x, o.f, o.yaw, o.seed, K.w0 + k, K.w0 + ((k + 1) % STRIDE), u - k); }
      else { const s = TALKS[Math.floor(o.seed * 50) % TALKS.length]; this.put(o.x, o.f, o.yaw, o.seed, s[0], s[1], 0.5 - 0.5 * Math.cos(this.t * 0.9 + o.seed * 9), s[2]); }
    }
    if (this.r.food.chef) {
      this.put(CLERK[0], CLERK[1], 0, COOK + 0.31, this.people.some((o) => o.state === 'line') ? 'talk' : 'stand', 'talk2', 0.5 - 0.5 * Math.cos(this.t * 1.3));
      // the chef goes from the stove to the bench and back
      const u = (this.t * 0.045) % 1, k = u < 0.5 ? ease(u * 12) : 1 - ease((u - 0.5) * 12), x = STOVE[0] + (k - 0.5) * 2.6, go = k > 0.02 && k < 0.98;
      if (go) { const s = ((x / 1.44) % 1 + 1) % 1 * STRIDE, n = s | 0; this.put(x, STOVE[1], u < 0.5 ? Math.PI / 2 : -Math.PI / 2, COOK + 0.62, K.w0 + n, K.w0 + ((n + 1) % STRIDE), s - n); } else this.put(x, STOVE[1], Math.PI, COOK + 0.62, 'talk', 'talk2', 0.5 - 0.5 * Math.cos(this.t * 3.1));
    }
    this.pens.setMatrixAt(this.pens.count++, this.m.makeScale(0.95, 1, 0.95).setPosition(me.x, HALL.floor + 0.006, me.z));
    this.pens.instanceMatrix.needsUpdate = true; this.life.crowd.done();
  }

  /** Painted signs: words, width, height, place in the room (x, height, f) and the way they face. All in one picture and one mesh. */
  private signs(): THREE.Mesh {
    const list: [string, number, number, number, number, number, number][] = [['FOOD COURT', 2.3, 0.36, 0.5, 0.55, -2.032, 0], ['RENTALS', 1.5, 0.34, HALL.w - 0.215, 2.72, -0.3, -Math.PI / 2], ['DELIVERIES', 0.95, 0.18, 6.15, 2.5, -HALL.d + 0.122, 0], ['EXIT', 0.55, 0.17, 0, 2.37, HALL.d - 0.172, Math.PI]];
    const cv = document.createElement('canvas'), H = 128; cv.width = 1024; cv.height = H * list.length; const c = cv.getContext('2d')!, geo: THREE.BufferGeometry[] = [];
    list.forEach(([t, w, h, x, y, f, yaw], i) => {
      const W = Math.min(1024, Math.round((H * w) / h)), k = W / ((H * w) / h); c.save(); c.translate(0, i * H); c.fillStyle = '#1f4a3c'; c.fillRect(0, 0, W, H); c.strokeStyle = '#d9c8a0'; c.lineWidth = 4; c.strokeRect(9, 9, W - 18, H - 18);
      c.translate(W / 2, H / 2 + 4); c.scale(k, 1); c.fillStyle = '#f2e6c8'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `600 74px ${getComputedStyle(document.body).fontFamily}`; (c as any).letterSpacing = '9px'; c.fillText(t, 4, 0); c.restore();
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv as THREE.BufferAttribute; for (let n = 0; n < 4; n++) uv.setXY(n, (uv.getX(n) * W) / 1024, 1 - (i + 1 - uv.getY(n)) / list.length);
      geo.push(g.rotateY(yaw).translate(x, y, f));
    });
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const m = new THREE.Mesh(mergeGeometries(geo), new THREE.MeshBasicNodeMaterial({ map, color: 0xc4b8a4 })); m.frustumCulled = false; return m;
  }

  // ------------------------------------------------------------------ the room
  /** The menu with today's prices. Dishes that have run out are crossed off. */
  write(): void {
    const k: Kitchen = this.r.food.k, F = this.r.food, on = DISHES.filter((d) => k.menu[d].on && F.can(d)), key = JSON.stringify([!!F.chef, on.map((d) => [d, k.menu[d].price, F.ready(d)])]);
    if (key === this.sign) return; this.sign = key;
    const c = this.canvas.getContext('2d')!, W = 924, H = 356; c.setTransform(2772 / (W * 3), 0, 0, 356 / H, 0, 0); c.fillStyle = '#14181a'; c.fillRect(0, 0, W * 3, H);
    const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', w = 600) => { c.font = `${w} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`; c.textAlign = align; c.fillStyle = color; c.fillText(s, x, y); };
    const list = (i: number, title: string, d: typeof DISHES) => {
      const x = i * W + 50, r = (i + 1) * W - 50; text(title, x, 62, 36, '#e9b46a'); c.fillStyle = '#e9b46a'; c.fillRect(x, 78, W - 100, 3);
      d.forEach((q, n) => { const y = 128 + n * 47, ok = F.ready(q), col = ok ? '#f2ede2' : '#77756f'; text(DISH[q].name, x, y, 32, col, 'left', 500); text(ok ? `$${k.menu[q].price.toFixed(2)}` : 'Sold out', r, y, ok ? 32 : 25, col, 'right'); });
    };
    if (!F.chef) { text('Tideline Kitchen', W * 1.5, 150, 54, '#e9b46a', 'center'); text('Closed until there is a chef', W * 1.5, 215, 34, '#f2ede2', 'center', 500); }
    else {
      const meals = on.filter((d) => !DISH[d].drink), cut = meals.length > 4 ? Math.ceil(meals.length / 2) : 4; list(0, 'From the grill', meals.slice(0, cut)); if (meals.length > cut) list(2, 'More to eat', meals.slice(cut)); else { text('Tideline Kitchen', W * 2.5, 170, 42, '#e9b46a', 'center'); text(F.chef.name, W * 2.5, 220, 30, '#f2ede2', 'center', 500); }
      list(1, 'Hot drinks', on.filter((d) => DISH[d].drink)); text(`Chef ${F.chef.name}`, W * 1.5, 318, 27, '#b9b2a4', 'center', 500);
    }
    this.print.needsUpdate = true;
  }
  private stock(): void {
    if (!this.crates) return; const k = this.r.food.k; let n = 0; for (const u of STUFFS) n += Math.ceil(k.stock[u] / STUFF[u].pack);
    n = Math.min(SHELVES.length, n); this.crates.count = n; for (let i = 0; i < n; i++) { const [x, f, y] = SHELVES[i]; this.crates.setMatrixAt(i, this.m.makeRotationY(Math.PI / 2 + Math.sin(i * 9.1) * 0.13).scale(this.small).setPosition(x, y, f).multiply(this.local)); } this.crates.instanceMatrix.needsUpdate = true;
  }
  /** Daylight through the glass, the fire and the lamps. Returns how bright to show the picture. */
  light(): number {
    const el = this.w.sky.elevation, d = ease((el + 7) / 16), gloom = 1 - this.w.gloom * 0.45, c = (q: any, r: number, g: number, b: number) => (q.value as THREE.Color).setRGB(r, g, b);
    this.day.value = d * gloom; this.lamps.value = 1 - d * 0.35;
    const red = ease((el + 7) / 6) * (1 - ease((el - 3) / 7)) * gloom; c(this.skyTop, 0.007 + d * 0.42, 0.011 + d * 0.72, 0.022 + d * 1.25); c(this.skyLow, 0.018 + d * 1.15 + red * 1.1, 0.026 + d * 1.35 + red * 0.25, 0.042 + d * 1.6); c(this.ground, 0.035 + d * 1.35 + red * 0.3, 0.045 + d * 1.5, 0.064 + d * 1.75);
    this.sunny.intensity = 1.5 * d * gloom; this.warm.intensity = 1.25 + 0.5 * (1 - d); return 0.98;
  }
  /** Reflections of the room itself, made again when the daylight has changed. */
  shine(renderer: THREE.WebGPURenderer): void {
    const k = this.day.value as number; if (this.lit >= 0 && Math.abs(k - this.lit) < 0.12) return; this.lit = k;
    const hide = [...this.scene.children].filter((o) => o !== this.root && !(o as THREE.Light).isLight && o !== this.sunny.target), was = hide.map((o) => o.visible), e = this.scene.environment; hide.forEach((o) => { o.visible = false; }); this.scene.environment = null;
    this.pm ??= new THREE.PMREMGenerator(renderer); this.env = this.pm.fromScene(this.scene, 0.02, 0.1, 40, { renderTarget: this.env ?? null, position: new THREE.Vector3(HALL.x, HALL.floor + 1.9, HALL.z - 0.8) } as any);
    hide.forEach((o, i) => { o.visible = was[i]; }); this.scene.environment = e ?? this.env.texture; this.scene.environment = this.env.texture; this.scene.environmentIntensity = 0.85;
  }
  /** One frame: everyone moves, and is put where they are. */
  frame(dt: number, camera: THREE.PerspectiveCamera, me: THREE.Vector3): void {
    this.t += dt; const f = (this.heat.value = 0.86 + 0.14 * Math.sin(this.t * 7.3) * Math.sin(this.t * 3.1) + 0.06 * Math.sin(this.t * 17)); this.hearth.intensity = 7 * f;
    this.live(dt, me); this.show(camera, me); if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) { this.write(); this.stock(); } else if (dt === 0) this.stock();
  }
}

