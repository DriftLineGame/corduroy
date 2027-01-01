import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { keepNormals } from './materials';
import { puffTex } from './textures';
import type { Sky } from './sky';

const { attribute, cameraViewMatrix, cos, float, floor, hash, instanceIndex, mix, positionGeometry, sin, smoothstep, texture, uv, vec2, vec3, vec4, varying, cameraProjectionMatrix } = TSL;
let sheet: THREE.Texture | null = null;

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
    // every puff takes one of four painted clouds and turns it its own way, slowly while it hangs in the air
    const seed = hash(instanceIndex.add(17)), kind = floor(hash(instanceIndex.add(911)).mul(3.999)), turn = seed.mul(Math.PI * 2).add(pa.w.mul(seed.sub(0.5)).mul(1.6));
    const q = uv().sub(0.5), st = varying(vec2(q.x.mul(cos(turn)).sub(q.y.mul(sin(turn))), q.x.mul(sin(turn)).add(q.y.mul(cos(turn)))).add(0.5));
    const cell = varying(vec2(kind.mod(2), floor(kind.div(2))));
    const puff = texture((sheet ??= puffTex()), st.clamp(0.004, 0.996).add(cell).mul(0.5)).r;
    // puffs right in front of the camera thin out
    const nearby = varying(smoothstep(1.2, 4.5, (cameraViewMatrix as any).mul(vec4(pa.xyz, 1)).z.negate()));
    // lit by the sky, a little by the sun, and by the machine's own lamps at night
    // thrown snow is white: it takes the brightness of the light round it, and only a little of its colour
    const raw: any = mix((sky as any).horizon, (sky as any).zenith, 0.5).mul(0.78).add((sky.sunColor as any).mul(0.17)), amb = mix(vec3(raw.dot(vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.93, 0.99, 1.12)), raw, 0.3);
    m.colorNode = amb.add(vec3(1.0, 0.86, 0.66).mul(this.lamp.mul(0.10)));
    m.opacityNode = puff.mul(o).mul(nearby).mul(float(1.35)).min(1);
    m.mrtNode = keepNormals();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  emit(p: THREE.Vector3, vx: number, vy: number, vz: number, size: number, opacity: number, life: number, spread = 0.4): void {
    const i = this.next, r = Math.random;
    this.next = (i + 1) % this.max;
    this.a[i * 4] = p.x + (r() - 0.5) * spread; this.a[i * 4 + 1] = p.y + r() * 0.1; this.a[i * 4 + 2] = p.z + (r() - 0.5) * spread; this.a[i * 4 + 3] = size * (0.6 + r() * 0.8);
    this.v[i * 3] = vx + (r() - 0.5) * 2 * spread; this.v[i * 3 + 1] = vy * (0.6 + r() * 0.8); this.v[i * 3 + 2] = vz + (r() - 0.5) * 2 * spread;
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
