import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { keepNormals } from './materials';
import type { Sky } from './sky';

const { Fn, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, fract, mix, normalize, positionGeometry, select, smoothstep, uniform, uv, varying, vec3, vec4, max, cross } = TSL;
const BOX = 22;

/**
 * Falling snow and rain: a box of flakes that wraps around the camera, moved entirely on the graphics chip.
 * One draw call, and nothing is drawn when the sky is dry.
 */
export class Snowfall {
  readonly mesh: THREE.Mesh;
  private readonly shift = uniform(new THREE.Vector3());
  private readonly vel = uniform(new THREE.Vector3(0, -1.2, 0));
  private readonly wet = uniform(0);
  private readonly lit = uniform(0);
  private readonly lampAt = uniform(new THREE.Vector3());
  private readonly lampDir = uniform(new THREE.Vector3(0, 0, 1));
  private readonly geo = new THREE.InstancedBufferGeometry();
  private amount = 0;

  constructor(sky: Sky, readonly most: number) {
    const g = this.geo, n = most, a = new Float32Array(n * 4);
    let s = 12345; const r = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
    for (let i = 0; i < n * 4; i++) a[i] = r();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('fs', new THREE.InstancedBufferAttribute(a, 4));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    const f: any = attribute('fs', 'vec4'), C = cameraPosition as any, S = this.shift as any, V = this.vel as any;
    const alpha = varying(float(0)) as any, glow = varying(float(0)) as any, shade = varying(float(1)) as any;
    m.vertexNode = Fn(() => {
      // every flake drifts at its own pace, and wraps to stay inside the box round the camera
      const sway = vec3(f.w.mul(40).add(S.y.mul(0.9)).sin().mul(0.35), 0, f.w.mul(71).add(S.y.mul(0.7)).cos().mul(0.35)).mul(float(1).sub(this.wet));
      const p = f.xyz.add(S.mul(f.w.mul(0.5).add(0.75)).div(BOX)).sub(C.div(BOX)), q = fract(p).sub(0.5).mul(BOX).add(sway).toVar();
      const d = q.length(), dir = normalize(q), along = normalize(V), side = normalize(cross(along, dir).add(vec3(0.0001, 0, 0))), size = f.w.mul(0.020).add(0.012);
      const long = V.length().mul(mix(float(0.0075), float(0.022), this.wet)).add(size), thin = select((this.wet as any).greaterThan(0.5), float(0.0035), size);
      const o = side.mul(positionGeometry.x.mul(thin)).add(along.mul(positionGeometry.y.mul(max(long, size))));
      shade.assign(mix(float(0.66), float(1.3), fract(f.w.mul(37))));
      alpha.assign(smoothstep(BOX * 0.5, BOX * 0.34, d).mul(smoothstep(0.5, 1.6, d)));
      // flakes in the headlights flare up
      const w = q.add(C).sub(this.lampAt), ld = w.length();
      glow.assign((this.lit as any).mul(smoothstep(0.72, 0.93, w.div(max(ld, 0.01)).dot(this.lampDir))).mul(float(26).div(ld.mul(ld).add(16))));
      return cameraProjectionMatrix.mul((cameraViewMatrix as any).mul(vec4(q.add(C).add(o), 1)));
    })();
    const amb = mix((sky as any).horizon, (sky as any).zenith, 0.35).mul(0.95).add((sky.sunColor as any).mul(0.08));
    // some catch the light and some are dark against the sky, so they show against white as well
    m.colorNode = amb.mul(shade).add(vec3(1, 0.9, 0.74).mul(glow));
    const rr = uv().sub(0.5).length().mul(2);
    m.opacityNode = smoothstep(1, 0.25, rr).mul(alpha).mul(mix(float(0.8), float(0.32), this.wet));
    m.mrtNode = keepNormals();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    // drawn once while warming up, so the first storm does not stutter
    g.instanceCount = 1;
  }

  /** Lamps shining into the snow: where they are and which way they point. */
  lamp(on: number, at?: THREE.Vector3, dir?: THREE.Vector3): void { this.lit.value = on; if (at) this.lampAt.value.copy(at); if (dir) this.lampDir.value.copy(dir); }

  /** snow and rain are 0 to 1; wind in metres a second blows from the west. */
  update(dt: number, snow: number, rain: number, wind: number, gust: number): void {
    const want = Math.max(snow, rain);
    this.amount += (want - this.amount) * Math.min(1, dt * 0.8);
    this.wet.value = rain > snow ? 1 : 0;
    const blow = wind * (0.55 + gust * 0.5), v = this.vel.value;
    v.set(blow, rain > snow ? -8.5 : -1.1 - wind * 0.05, blow * 0.32);
    this.shift.value.addScaledVector(v, dt);
    this.geo.instanceCount = this.amount < 0.01 ? 1 : Math.max(1, Math.round(this.most * Math.min(1, this.amount)));
  }
}
