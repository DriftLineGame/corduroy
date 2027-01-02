import { PAVED } from '../resort/lot';
import * as THREE from 'three/webgpu';
import { ShadowTurns } from '../render/shadows';
import { CSMShadowNode } from 'three/examples/jsm/csm/CSMShadowNode.js';
import { Terrain } from '../world/terrain';
import { Forest } from '../world/forest';
import { SnowGrid } from '../world/snow';
import { Ground } from '../render/terrainmesh';
import { FineTexture } from '../render/finetex';
import { GridTextures } from '../render/groundtex';
import { StampLog, Stamps } from '../render/stamps';
import { ForestMesh } from '../render/forestmesh';
import { Sky } from '../render/sky';
import { noiseTex, snowDetail } from '../render/textures';
import { setGrit } from '../render/materials';
import { BaseArea } from './base';
import { PEAK } from '../world/layout';
import { Snowfall } from '../render/snowfall';
import type { Now } from '../resort/weather';
import type { Quality } from '../render/quality';

/** The mountain: simulation data plus everything needed to draw it. */
const NONE: THREE.PointLight[] = [];
export class World {
  readonly terrain = new Terrain();
  readonly forest = new Forest(this.terrain);
  readonly snow = new SnowGrid(this.terrain);
  readonly log = new StampLog();
  readonly scene = new THREE.Scene();
  readonly base = new BaseArea(this.terrain);
  /** The lift on the second mountain, once it is yours. */
  base2: BaseArea | null = null; private making: Promise<void> | null = null;
  /** Real lights shared between yard lamps; always present so shaders never rebuild. */
  readonly yard: THREE.PointLight[] = [];
  sky!: Sky;
  ground!: Ground;
  tex!: GridTextures;
  fine!: FineTexture;
  stamps!: Stamps;
  /** Fine snow texture, shared by everything made of snow. */
  detail!: THREE.Texture;
  trees!: ForestMesh;
  shadows!: ShadowTurns;
  flakes!: Snowfall;
  /** Wind you can hear and see, 0 to about 1.5, and how hard it is snowing or raining, 0 to 1. */
  readonly air = { wind: 0, snow: 0, rain: 0, gust: 0.5 };
  private readonly want = { over: 0.45, murk: 0, thick: 0, snow: 0, rain: 0, wind: 0 };
  private gustT = 0;
  hour = 7.9;
  day = 0;

  async build(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, q: Quality): Promise<void> {
    const detail = snowDetail(q.preset === 'low' ? 256 : 512), noise = noiseTex();
    setGrit(this.detail = detail);
    this.sky = new Sky(noise);
    this.tex = new GridTextures(this.snow, this.terrain, this.forest);
    this.fine = new FineTexture(this.snow.fine);
    this.stamps = new Stamps(this.log, q.stampRes, q.stampSpan, q.farRes);
    this.ground = new Ground(this.terrain, this.tex, this.stamps, this.fine, detail, noise, this.sky, { minLevel: q.minLevel, sparkle: q.sparkle, micro: true });
    this.tex.tall = (a, b, y) => this.ground.raise(a, b, y);
    this.trees = await ForestMesh.create(this.forest, this.tex, q.treeNear, q.treeMesh, q.msaa, this.ground.farShadow, this.sky.lightDir);
    this.flakes = new Snowfall(this.sky, q.preset === 'low' ? 1400 : q.preset === 'medium' ? 3200 : 6000);
    const sun = this.sky.light;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(q.shadowMap);
    sun.shadow.camera.layers.enable(1);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 600;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.05;
    sun.shadow.radius = q.preset === 'high' ? 1.6 : 1.1;
    const csm: any = new CSMShadowNode(sun, { cascades: q.cascades, maxFar: q.shadowFar, mode: 'practical', lightMargin: 160 });
    csm.fade = true;
    (sun.shadow as any).shadowNode = csm; this.shadows = new ShadowTurns(csm);
    // things that hide others are drawn first, and what is mostly hidden last
    this.sky.mesh.renderOrder = 6; this.ground.outer.renderOrder = this.ground.ocean.renderOrder = 5;
    await this.base.build();
    for (let i = 0; i < (q.preset === 'low' ? 2 : 3); i++) this.yard.push(new THREE.PointLight(0xffd9a0, 0, 60, 1.6));
    this.scene.add(this.base.group, ...this.yard, sun, sun.target, this.sky.mesh, this.sky.stars, this.ground.mesh, this.ground.outer, this.ground.ocean, this.trees.group, this.flakes.mesh);
    this.scene.fogNode = this.sky.fogNode();
    this.setTime(this.hour, this.day);
    this.tex.update(renderer);
    this.tex.updateShadow(this.sky.lightDir.value, 1e9);
    this.sky.updateEnv(renderer, this.scene, true);
    void camera;
  }

  /** Show or hide the lift on the second mountain. It is only made when first needed. */
  async peak(on: boolean): Promise<void> {
    if (on && !this.base2) { this.making ??= (async () => { const b = new BaseArea(this.terrain, PEAK.lift, true); await b.build(); this.scene.add(b.group); this.base2 = b; })(); await this.making; }
    if (this.base2) this.base2.group.visible = on;
  }
  /** The parking lot was made bigger, or put back. */
  repave(): void { this.tex.repave(PAVED.i0, PAVED.j0, PAVED.i1, PAVED.j1); }
  /** Forget every tool mark, for a new game or before loading one. */
  clearMarks(): void { this.log.clear(); this.stamps.invalidate(); }

  /** What the air should look like. Changes ease in unless now is set. */
  setWeather(w: Now, now = false): void {
    const T = this.want, s = Math.min(1, w.snow / 2), wind = w.wind / 14;
    T.snow = w.snow > 0.05 ? Math.min(1, 0.22 + s * 0.78) : 0; T.rain = w.rain > 0.05 ? Math.min(1, 0.3 + w.rain * 0.5) : 0; T.wind = wind;
    T.over = Math.max(w.cloud, w.fog); T.murk = Math.min(1, Math.max(w.fog, T.snow * (0.45 + 0.6 * Math.min(1, wind)), T.rain * 0.5));
    T.thick = Math.min(1.5, w.fog * 0.75 + T.snow * T.snow * (0.16 + 0.95 * Math.min(1.2, wind) ** 1.5) + T.rain * 0.12);
    // a gale lifts snow off the ground and carries it along
    if (w.snow < 0.05 && w.wind > 16 && w.temp < 1) { T.snow = Math.min(0.55, (w.wind - 16) / 16); T.thick = Math.max(T.thick, T.snow * 0.55); T.murk = Math.max(T.murk, T.snow * 0.4); }
    this.storm = w.thunder ? 1 : 0;
    this.gloomy = w.wild === 'rainstorm' ? 0.42 : w.wild === 'bigsnow' ? 0.2 : w.wild === 'ice' ? 0.15 : 0;
    if (now) this.ease(1);
  }
  /** Lightning: 1 while a cell is overhead, how bright the flash is now, and a call for its thunder with how far away it was, 0 to 1. */
  storm = 0; flash = 0; /** How much daylight the thick cloud takes away. */ gloom = 0; private gloomy = 0; onThunder?: (far: number) => void; calmFlash = false;
  private strikeIn = 6; private strike = 9;
  private lightning(dt: number): void {
    if (this.storm && (this.strikeIn -= dt) <= 0) { this.strikeIn = 7 + Math.random() * 22; this.strike = 0; this.far = Math.random(); this.onThunder?.(this.far); }
    this.strike += dt;
    // two quick beats, never more, and only a soft glow for people who asked for less motion
    const t = this.strike, k = Math.exp(-t * 11) + (t > 0.17 ? 0.7 * Math.exp(-(t - 0.17) * 8) : 0);
    this.flash = t > 1.2 ? 0 : k * (this.calmFlash ? 0.12 : 0.95 - this.far * 0.55);
  }
  private far = 0;
  private ease(f: number): void {
    const T = this.want, S = this.sky, A = this.air, k = (a: number, b: number) => a + (b - a) * f;
    S.over = k(S.over, T.over); S.cloud.value = k(S.cloud.value as number, 0.12 + T.over * 0.88); S.murk.value = k(S.murk.value as number, T.murk); S.thick.value = k(S.thick.value as number, T.thick);
    A.wind = k(A.wind, T.wind); A.snow = k(A.snow, T.snow); A.rain = k(A.rain, T.rain); this.gloom = k(this.gloom, this.gloomy);
  }

  setTime(hour: number, day: number): void {
    if (Math.abs(hour - this.hour) > 0.05 || day !== this.day) this.shadows?.all();
    this.hour = hour;
    this.day = day;
    this.sky.update(hour, day);
    this.ground.farShadow.value = Math.min(1, Math.max(0, (this.sky.elevation + 1) / 3));
    this.base.glow.value = Math.min(1, Math.max(0, (1.5 - this.sky.elevation) / 3));
    const l = this.sky.light, d = this.sky.lightDir.value;
    l.position.copy(d).multiplyScalar(300);
    l.target.position.set(0, 0, 0);
    l.target.updateMatrixWorld();
    l.updateMatrixWorld();
  }

  /** Per-frame drawing upkeep. focus is the thing being driven or watched. */
  /** While nobody looks outside, only the weather goes on. */
  idle(dt: number): void { this.ease(Math.min(1, dt * 0.35)); this.gustT += dt; this.air.gust = 0.5 + 0.3 * Math.sin(this.gustT * 0.41) + 0.2 * Math.sin(this.gustT * 1.13 + 1); this.flash = 0; }
  update(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, dt: number): void {
    this.ease(Math.min(1, dt * 0.35)); this.lightning(dt);
    this.gustT += dt;
    const g = this.air.gust = 0.5 + 0.3 * Math.sin(this.gustT * 0.41) + 0.2 * Math.sin(this.gustT * 1.13 + 1);
    this.flakes.update(dt, this.air.snow, this.air.rain, this.air.wind * 14, g);
    this.sky.drift.value += dt * (0.0006 + this.air.wind * 0.004);
    this.sky.follow(camera, renderer.domElement.height);
    this.tex.update(renderer);
    this.tex.updateShadow(this.sky.lightDir.value);
    this.fine.update(renderer, focus.x, focus.z);
    this.stamps.update(renderer, focus.x, focus.z);
    this.ground.update(camera);
    this.trees.update(camera);
    this.shadows.update(camera);
    this.base.towerGlow = this.ground.towers.value as number;
    this.base.update(camera.position, this.yard); this.base.seat(dt, this.snow); this.base.side.update(dt, this.snow, camera.position);
    if (this.base2?.group.visible) { this.base2.update(camera.position, NONE); this.base2.side.update(dt, this.snow, camera.position); }
    this.sky.updateEnv(renderer, this.scene);
  }
}
