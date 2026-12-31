import * as THREE from 'three/webgpu';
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
import type { Quality } from '../render/quality';

/** The mountain: simulation data plus everything needed to draw it. */
export class World {
  readonly terrain = new Terrain();
  readonly forest = new Forest(this.terrain);
  readonly snow = new SnowGrid(this.terrain);
  readonly log = new StampLog();
  readonly scene = new THREE.Scene();
  readonly base = new BaseArea(this.terrain);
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
    this.trees = await ForestMesh.create(this.forest, this.tex, q.treeNear, q.treeMesh, q.msaa, this.ground.farShadow, this.sky.lightDir);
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
    (sun.shadow as any).shadowNode = csm;
    await this.base.build();
    for (let i = 0; i < (q.preset === 'low' ? 2 : 3); i++) this.yard.push(new THREE.PointLight(0xffd9a0, 0, 60, 1.6));
    this.scene.add(this.base.group, ...this.yard, sun, sun.target, this.sky.mesh, this.ground.mesh, this.ground.outer, this.ground.ocean, this.trees.group);
    this.scene.fogNode = this.sky.fogNode();
    this.setTime(this.hour, this.day);
    this.tex.update(renderer);
    this.tex.updateShadow(this.sky.lightDir.value, 1e9);
    this.sky.updateEnv(renderer, this.scene, true);
    void camera;
  }

  /** Forget every tool mark, for a new game or before loading one. */
  clearMarks(): void { this.log.clear(); this.stamps.invalidate(); }

  setTime(hour: number, day: number): void {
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
  update(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, dt: number): void {
    this.sky.drift.value += dt * 0.0006;
    this.sky.mesh.position.copy(camera.position);
    this.tex.update(renderer);
    this.tex.updateShadow(this.sky.lightDir.value);
    this.fine.update(renderer, focus.x, focus.z);
    this.stamps.update(renderer, focus.x, focus.z);
    this.ground.update(camera);
    this.trees.update(camera.position);
    this.base.update(camera.position, this.yard);
    this.sky.updateEnv(renderer, this.scene);
  }
}
