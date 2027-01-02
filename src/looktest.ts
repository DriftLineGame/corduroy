import * as THREE from 'three/webgpu';
import { setupModels } from './render/assets';
import { World } from './game/world';
import { Pipeline } from './render/pipeline';
import { QUALITY, type Preset } from './render/quality';
import { SnowcatModel } from './vehicles/snowcatmodel';
import { Rider, stand } from './game/rider';
import { PATHS } from './world/layout';
import { Stroke } from './render/stamps';
import { groomQuality } from './world/snow';

/**
 * The look test: one patch of the green run with the cat, a skier and a snowboarder.
 * Open looktest.html?hour=8.2&view=cat to see it; the screenshot tool uses the same page.
 */
(THREE.Node as any).captureStackTrace = new URLSearchParams(location.search).has('trace');
const qs = new URLSearchParams(location.search);
const q = QUALITY[(qs.get('q') as Preset) ?? 'high'];
const canvas = document.querySelector('canvas')!;
const renderer = new THREE.WebGPURenderer({ canvas, antialias: q.msaa, forceWebGL: qs.has('webgl') });
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 60000);

async function main() {
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init(); setupModels(renderer);
  const w = new World();
  await w.build(renderer, camera, q);

  // groom a strip of the green run with real grid edits and real stamps
  const p = PATHS.green;
  const s0 = 60, s1 = 330;
  const at = (s: number, off: number) => {
    const i = Math.min(p.n - 2, Math.floor((s / p.len) * (p.n - 1)));
    const dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], l = Math.hypot(dx, dz);
    const t = (s / p.len) * (p.n - 1) - i;
    return { x: p.x[i] + dx * t - (dz / l) * off, z: p.z[i] + dz * t + (dx / l) * off, h: Math.atan2(dx, dz), nx: -dz / l, nz: dx / l };
  };
  for (const [off, end, sign] of [[-8, s1, 1], [-0.6, s1, -1], [6.8, 196, 1]] as [number, number, number][]) {
    let prev = at(s0, off);
    for (let s = s0 + 1; s < end; s += 1) {
      const c = at(s, off), H = 4.08;
      w.log.add(prev.x + prev.nx * -H, prev.z + prev.nz * -H, prev.x + prev.nx * H, prev.z + prev.nz * H, c.x + c.nx * -H, c.z + c.nz * -H, c.x + c.nx * H, c.z + c.nz * H, Stroke.Tiller, 0.95 * sign, s - 1, s);
      for (let u = -4; u <= 4; u += 0.5) for (const ds of [0, 0.5]) {
        const e = at(s + ds, off + u), k = w.snow.index(e.x, e.z);
        w.snow.till(k, 0.5, groomQuality(3.8, 0.4, 260, -5), e.h);
      }
      prev = c;
    }
  }
  const cat = await SnowcatModel.create();
  const c = at(200, 6.8);
  const put = (o: THREE.Object3D, x: number, z: number, heading: number) => {
    const e = 1.4, n = new THREE.Vector3(w.snow.height(x - e, z) - w.snow.height(x + e, z), 2 * e, w.snow.height(x, z - e) - w.snow.height(x, z + e)).normalize();
    const f = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)).projectOnPlane(n).normalize();
    o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(n, f), n, f));
    o.position.set(x, w.snow.height(x, z), z);
  };
  put(cat.root, c.x, c.z, c.h);
  cat.root.position.y -= 0.03;
  w.scene.add(cat.root);
  cat.pose({ left: 0.05, right: 0.05, bladeLift: 0.1, bladeYaw: 0, bladePitch: 0, bladeTilt: 0, tillerTip: 0, tillerRoll: 0, tillerLift: 0, rotor: 1, steer: 0, throttle: 0.5, rpm: 0.6, temp: 0.5, fuel: 0.7, wipers: 0, dt: 0 });
  cat.look.snow.value = Number(qs.get('snow') ?? 0.14);

  const skier = await Rider.create('ski'), boarder = await Rider.create('board'), walker = await Rider.create('foot');
  const a = at(222, -3), b = at(214, -9.4);
  put(skier.root, a.x, a.z, a.h + 0.42);
  skier.root.position.y += 0.062;
  skier.pose({ ...stand(), lean: 0.50, crouch: 0.45 });
  put(boarder.root, b.x, b.z, b.h - Math.PI / 2 - 0.35);
  boarder.root.position.y += 0.062;
  boarder.pose({ ...stand(), lean: -0.36, crouch: 0.5 });
  put(walker.root, b.x - 4, b.z, b.h);
  walker.pose(stand());
  w.scene.add(skier.root, boarder.root, walker.root);
  (window as any).riders = { skier, boarder, walker, stand, camera, THREE, scene: w.scene };

  const lampsOn = (on: boolean) => {
    for (const k of ['head', 'work', 'dash', 'tail', 'beacon'] as const) cat.lamps[k].on.value = on ? 1 : 0;
  };
  const spots: THREE.SpotLight[] = [];
  const mk = (part: string, dir: number, power: number, angle: number, down: number, shadow: boolean) => {
    const l = new THREE.SpotLight(0xffe2b8, power, 160, angle, 0.7, 1.35);
    const o = cat.find(part);
    l.position.set(0, 0.05, dir * 0.12);
    l.target.position.set(0, -down * 10, dir * 10);
    if (shadow) { l.castShadow = true; l.shadow.camera.layers.enable(2); l.shadow.mapSize.set(1024, 1024); l.shadow.camera.near = 0.6; l.shadow.bias = -0.002; l.shadow.normalBias = 0.04; }
    o.add(l, l.target);
    spots.push(l);
  };
  mk('light_head', 1, 85, 0.62, 0.07, true);
  mk('light_work', 1, 60, 0.85, 0.22, false);
  mk('light_rear', -1, 34, 1.0, 0.36, true);
  const dome = new THREE.PointLight(0xffb870, 1.6, 4, 2);
  dome.position.set(0, 2.45, 0.7);
  cat.root.add(dome);

  // ?hide=trees,ground,... drops parts of the scene, to find out which one breaks a backend
  const hide = (qs.get('hide') ?? '').split(',');
  const parts: Record<string, THREE.Object3D> = { trees: w.trees.group, ground: w.ground.mesh, outer: w.ground.outer, ocean: w.ground.ocean, sky: w.sky.mesh, cat: cat.root, riders: skier.root };
  for (const h of hide) parts[h]?.removeFromParent();
  if (hide.includes('riders')) { boarder.root.removeFromParent(); walker.root.removeFromParent(); }
  if (hide.includes('shadow')) w.sky.light.castShadow = false;
  if (hide.includes('fog')) w.scene.fogNode = null;
  const pipe = new Pipeline(renderer, w.scene, camera, q);
  const focus = cat.root.position.clone();
  const VIEWS: Record<string, () => void> = {
    cat: () => look(at(219, 17), 3.2, at(203, 5.2), 1.3, 42),
    back: () => look(at(181, 1.5), 4.0, at(214, 1.5), 1.0, 48),
    skier: () => look(at(230, -4.6), 1.5, a, 0.8, 34),
    boarder: () => look(at(221.5, -10.5), 1.5, b, 0.8, 34),
    snow: () => look(at(160, -4.4), 1.1, at(172, -4.6), 0.0, 50),
    wide: () => look(at(128, 6), 7.5, at(330, -20), -4, 55),
    down: () => look(at(300, -5), 3.0, at(200, 0), 6, 50),
    garage: () => { camera.position.set(44, 5.5, 200); camera.lookAt(28, 2.2, 236); camera.fov = 48; },
    lodge: () => { camera.position.set(-16, 4, 194); camera.lookAt(-36, 3.4, 224); camera.fov = 50; },
    lift: () => { camera.position.set(-6, 3.5, 190); camera.lookAt(-24, 6, 150); camera.fov = 55; },
    liftup: () => { camera.position.set(8, w.snow.height(8, -30) + 4, -30); camera.lookAt(-20, w.snow.height(-18, -90) + 7, -90); camera.fov = 55; },
    lot: () => { camera.position.set(150, 12, 292); camera.lookAt(60, 1, 235); camera.fov = 50; },
    base: () => { camera.position.set(20, 24, 150); camera.lookAt(20, 0, 240); camera.fov = 60; },
    black: () => { camera.position.set(120, w.snow.height(120, 60) + 14, 60); camera.lookAt(80, w.snow.height(80, -80), -80); camera.fov = 55; },
    hill: () => { camera.position.set(190, 120, 430); camera.lookAt(-30, 80, -90); camera.fov = 50; },
    far: () => { camera.position.set(-40, 214, -300); camera.lookAt(420, 120, 420); camera.fov = 60; },
    peak: () => { camera.position.set(60, 60, 330); camera.lookAt(-400, 210, -520); camera.fov = 45; },
  };
  function look(e: { x: number; z: number }, eh: number, t: { x: number; z: number }, th: number, fov: number) {
    camera.position.set(e.x, w.snow.height(e.x, e.z) + eh, e.z);
    camera.lookAt(t.x, w.snow.height(t.x, t.z) + th, t.z);
    camera.fov = fov;
  }
  const frame = (hour: number, view: string) => {
    w.setTime(hour, Number(qs.get('day') ?? 14));
    const night = w.sky.elevation < 2;
    lampsOn(night);
    spots.forEach((s) => (s.visible = night));
    dome.visible = night;
    renderer.toneMappingExposure = w.sky.exposure * Number(qs.get('ev') ?? 1);
    if (view !== 'keep') VIEWS[view]();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    w.tex.updateShadow(w.sky.lightDir.value, 1e9);
    w.update(renderer, camera, focus, 0.016);
    pipe.render();
  };
  (window as any).stats = () => {
    const by: Record<string, number> = {};
    w.scene.traverseVisible((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh) return;
      const g = m.geometry as THREE.InstancedBufferGeometry;
      const n = ((g.index ? g.index.count : g.attributes.position.count) / 3) * (m.isInstancedMesh ? m.count : g.isInstancedBufferGeometry ? g.instanceCount : 1);
      let top: THREE.Object3D = o;
      while (top.parent && top.parent !== w.scene) top = top.parent;
      const k = `${['trees', 'cat', 'skier', 'boarder', 'ground', 'outer', 'ocean'][[w.trees.group, cat.root, skier.root, boarder.root, w.ground.mesh, w.ground.outer, w.ground.ocean].indexOf(top as any)] ?? 'other'}${m.isInstancedMesh ? ' inst' : ''}${o.layers.mask}`;
      by[k] = (by[k] ?? 0) + n;
    });
    return by;
  };
  (window as any).shot = async (hour: number, view: string) => {
    frame(hour, view);
    await new Promise((r) => setTimeout(r, 30));
    frame(hour, view);
    await (renderer.backend as any).device?.queue.onSubmittedWorkDone();
    const i = (renderer as any).info.render;
    return { calls: i.drawCalls, tris: i.triangles, patches: w.ground.patches, trees: w.trees.near, el: w.sky.elevation };
  };
  frame(Number(qs.get('hour') ?? 8.4), qs.get('view') ?? 'cat');
  (window as any).ready = true;
}
main().catch((e) => { (window as any).failed = String(e?.stack ?? e); console.error(e); });
