import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { keepNormals } from './materials';
import type { Sky } from './sky';

const { attribute, cameraViewMatrix, mix, positionGeometry, sin, smoothstep, uv, vec3, vec4, varying, cameraProjectionMatrix } = TSL;

/** Loose snow thrown up by tracks, plow and tiller. One pool, one draw call. */
export class Spray {
  readonly mesh: THREE.Mesh;
  private readonly a: Float32Array; // x, y, z, size
  private readonly b: Float32Array; // opacity, seed
  private readonly v: Float32Array;
  private readonly life: Float32Array;
  private readonly A: THREE.InstancedBufferAttribute;
  private readonly B: THREE.InstancedBufferAttribute;
  private next = 0;
  private alive = 0;
  readonly lamp = TSL.uniform(0);

  /** grow is how fast puffs spread, metres a second; fall is how quickly they sink; drag is how soon the air stops them; rise is how fast they appear. */
  constructor(sky: Sky, private readonly max = 420, private readonly grow = 0.55, private readonly fall = 1.9, private readonly drag = 2.2, private readonly rise = 8) {
    const MAX = max;
    this.a = new Float32Array(MAX * 4); this.b = new Float32Array(MAX * 2); this.v = new Float32Array(MAX * 3); this.life = new Float32Array(MAX * 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.A = new THREE.InstancedBufferAttribute(this.a, 4); this.B = new THREE.InstancedBufferAttribute(this.b, 2);
    this.A.setUsage(THREE.DynamicDrawUsage); this.B.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('pa', this.A); g.setAttribute('pb', this.B);
    g.instanceCount = MAX;
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true });
    const pa: any = attribute('pa', 'vec4'), pb: any = attribute('pb', 'vec2');
    m.vertexNode = cameraProjectionMatrix.mul((cameraViewMatrix as any).mul(vec4(pa.xyz, 1)).add(vec4(positionGeometry.xy.mul(pa.w), 0, 0)));
    const o = varying(pb.x);
    const r = uv().sub(0.5).length().mul(2);
    // ragged edges, different for every puff, so it reads as thrown snow and not as a ball. Puffs right in front of the camera thin out
    const id = varying(pb.y), c = uv().sub(0.5).mul(6);
    const torn = sin(c.x.mul(1.9).add(id.mul(41))).mul(sin(c.y.mul(2.3).add(id.mul(97)))).mul(0.5).add(sin(c.x.mul(4.7).sub(c.y.mul(3.1)).add(id.mul(211))).mul(0.3)).add(sin(c.y.mul(7.9).add(c.x.mul(5.3)).add(id.mul(61))).mul(0.2));
    const nearby = varying(smoothstep(1.2, 4.5, (cameraViewMatrix as any).mul(vec4(pa.xyz, 1)).z.negate()));
    // lit by the sky, a little by the sun, and by the machine's own lamps at night
    const amb = mix((sky as any).horizon, (sky as any).zenith, 0.45).mul(0.72).add((sky.sunColor as any).mul(0.10));
    m.colorNode = amb.add(vec3(1.0, 0.86, 0.66).mul(this.lamp.mul(0.10)));
    m.opacityNode = smoothstep(1.0, 0.1, r.add(torn.mul(0.45))).mul(smoothstep(1.0, 0.8, r)).mul(o).mul(nearby);
    m.mrtNode = keepNormals();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  emit(p: THREE.Vector3, vx: number, vy: number, vz: number, size: number, opacity: number, life: number): void {
    const i = this.next, r = Math.random;
    this.next = (i + 1) % this.max;
    this.a[i * 4] = p.x + (r() - 0.5) * 0.4; this.a[i * 4 + 1] = p.y + r() * 0.1; this.a[i * 4 + 2] = p.z + (r() - 0.5) * 0.4; this.a[i * 4 + 3] = size * (0.6 + r() * 0.8);
    this.v[i * 3] = vx + (r() - 0.5) * 0.8; this.v[i * 3 + 1] = vy * (0.6 + r() * 0.8); this.v[i * 3 + 2] = vz + (r() - 0.5) * 0.8;
    this.life[i * 2] = this.life[i * 2 + 1] = life * (0.7 + r() * 0.6);
    this.b[i * 2 + 1] = opacity;
  }

  update(dt: number): void {
    this.alive = 0;
    const drag = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.max; i++) {
      const l = (this.life[i * 2] -= dt);
      if (l <= 0) { this.b[i * 2] = 0; this.a[i * 4 + 3] = 0; continue; }
      this.alive++;
      const u = l / this.life[i * 2 + 1];
      this.v[i * 3] *= drag; this.v[i * 3 + 1] = this.v[i * 3 + 1] * drag - this.fall * dt; this.v[i * 3 + 2] *= drag;
      for (let k = 0; k < 3; k++) this.a[i * 4 + k] += this.v[i * 3 + k] * dt;
      this.a[i * 4 + 3] += dt * this.grow;
      this.b[i * 2] = this.b[i * 2 + 1] * u * Math.min(1, (1 - u) * this.rise);
    }
    this.mesh.visible = this.alive > 0;
    if (this.alive) this.A.needsUpdate = this.B.needsUpdate = true;
  }
}
