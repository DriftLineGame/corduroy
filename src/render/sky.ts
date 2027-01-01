import * as THREE from 'three/webgpu';
import { TSL } from './tsl';
import { clamp as cl, lerp } from '../world/noise';

const { Fn, cameraPosition, dot, exp, float, max, mix, normalize, positionWorld, pow, smoothstep, texture, uniform, vec2, vec3, vec4, output, abs, clamp, fract, sin, step } = TSL;

/** One mood of the day, chosen by how high the sun is. Colours are linear. */
interface Mood {
  el: number;
  zenith: number[]; horizon: number[]; glow: number[]; anti: number[];
  sun: number[]; sunI: number; env: number; exposure: number; haze: number;
}
const MOODS: Mood[] = [
  { el: -14, zenith: [0.0035, 0.0065, 0.018], horizon: [0.012, 0.019, 0.042], glow: [0.0, 0.0, 0.0], anti: [0.008, 0.012, 0.028], sun: [0.50, 0.64, 1.0], sunI: 0.30, env: 1.0, exposure: 2.5, haze: 0.8 },
  { el: -6, zenith: [0.018, 0.034, 0.105], horizon: [0.17, 0.125, 0.17], glow: [0.55, 0.20, 0.10], anti: [0.055, 0.06, 0.13], sun: [0.50, 0.64, 1.0], sunI: 0.10, env: 1.0, exposure: 2.1, haze: 1.0 },
  { el: -1, zenith: [0.06, 0.105, 0.27], horizon: [0.52, 0.33, 0.28], glow: [1.5, 0.55, 0.20], anti: [0.24, 0.185, 0.30], sun: [1.0, 0.42, 0.2], sunI: 0.12, env: 1.0, exposure: 1.42, haze: 1.1 },
  { el: 3.5, zenith: [0.10, 0.185, 0.43], horizon: [0.72, 0.52, 0.40], glow: [2.2, 1.0, 0.42], anti: [0.42, 0.34, 0.44], sun: [1.0, 0.60, 0.33], sunI: 3.3, env: 1.0, exposure: 1.0, haze: 1.05 },
  { el: 9, zenith: [0.115, 0.235, 0.54], horizon: [0.66, 0.66, 0.68], glow: [1.7, 1.15, 0.7], anti: [0.50, 0.55, 0.68], sun: [1.0, 0.80, 0.60], sunI: 4.4, env: 1.0, exposure: 0.88, haze: 0.9 },
  { el: 17, zenith: [0.10, 0.235, 0.58], horizon: [0.56, 0.68, 0.82], glow: [1.0, 0.92, 0.78], anti: [0.50, 0.62, 0.80], sun: [1.0, 0.92, 0.81], sunI: 5.0, env: 1.0, exposure: 0.80, haze: 0.75 },
  { el: 40, zenith: [0.09, 0.23, 0.6], horizon: [0.5, 0.66, 0.86], glow: [0.8, 0.8, 0.75], anti: [0.5, 0.64, 0.85], sun: [1.0, 0.96, 0.9], sunI: 5.0, env: 1.0, exposure: 0.76, haze: 0.7 },
];

const LAT = (49.7 * Math.PI) / 180;

/** Sun direction for an hour of the day (0 to 24) and day of winter (0 = December 1). */
export function sunDirection(hour: number, day: number, out = new THREE.Vector3()): THREE.Vector3 {
  const doy = 335 + day;
  const decl = -0.4093 * Math.cos((2 * Math.PI * (doy + 10)) / 365.25);
  const H = ((hour - 12.2) / 24) * 2 * Math.PI;
  const y = Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H);
  const east = -Math.cos(decl) * Math.sin(H);
  const north = Math.cos(LAT) * Math.sin(decl) - Math.sin(LAT) * Math.cos(decl) * Math.cos(H);
  return out.set(east, y, -north).normalize();
}

export class Sky {
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0));
  readonly moonDir = uniform(new THREE.Vector3(-0.42, 0.62, 0.55).normalize());
  readonly lightDir = uniform(new THREE.Vector3(0, 1, 0));
  readonly sunColor = uniform(new THREE.Color());
  private readonly zenith = uniform(new THREE.Color());
  private readonly horizon = uniform(new THREE.Color());
  private readonly glow = uniform(new THREE.Color());
  private readonly anti = uniform(new THREE.Color());
  private readonly night = uniform(0);
  private readonly disc = uniform(1);
  readonly cloud = uniform(0.45);
  readonly drift = uniform(0);
  readonly haze = uniform(1);
  /** Extra fog for bad weather, 0 to 1. */
  readonly murk = uniform(0);
  /** How thick falling snow and fog make the air. 1 hides everything past about 90 m. */
  readonly thick = uniform(0);
  /** Cloud cover from the weather, 0 to 1: greys the sky and softens the sun. */
  over = 0;
  readonly mesh: THREE.Mesh;
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  exposure = 1;
  elevation = 0;
  private readonly envScene = new THREE.Scene();
  private pmrem?: THREE.PMREMGenerator;
  private envRT?: THREE.RenderTarget;
  private envKey = 1e9;
  private readonly noise: THREE.Texture;

  constructor(noise: THREE.Texture) {
    this.noise = noise;
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    const dir = normalize(positionWorld.sub(cameraPosition));
    mat.colorNode = this.full(dir);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
    this.mesh.scale.setScalar(52000);
    this.mesh.frustumCulled = false;

    // a simplified copy, with snow below the horizon, lights everything indirectly
    const em = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false });
    const ed = normalize(positionWorld);
    const up = this.gradient(ed).add(this.clouds(ed).mul(0.5));
    const bounce = this.horizon.mul(0.55).add(this.zenith.mul(0.45)).mul(0.5).add(this.sunColor.mul(max(this.lightDir.y, 0)).mul(0.13));
    em.colorNode = mix(bounce, up, smoothstep(-0.05, 0.03, ed.y));
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), em));
  }

  /** Sky without clouds or discs. Also used as the fog colour so distance melts into the sky. */
  gradient = (dir: any): any => {
    const y = max(dir.y, 0);
    const toSun = max(dot(dir, this.sunDir), 0);
    const flat = normalize(vec3(this.sunDir.x, 0, this.sunDir.z));
    const side = dot(normalize(vec3(dir.x, 0.0001, dir.z)), flat).mul(0.5).add(0.5);
    const hor = mix(this.anti, this.horizon, smoothstep(0.1, 0.95, side));
    const base = mix(hor, this.zenith, pow(y, 0.52).mul(1.12).clamp(0, 1));
    const g = pow(toSun, 5).mul(0.16).add(pow(toSun, 40).mul(0.35)).add(pow(toSun, 380).mul(0.9));
    const band = exp(y.mul(-7)).mul(pow(side, 4)).mul(0.24);
    return base.add(this.glow.mul(g.add(band)));
  };

  private clouds = (dir: any): any => {
    const p = dir.xz.div(max(dir.y, 0.02).add(0.09));
    const n1 = texture(this.noise, p.mul(0.085).add(vec2(this.drift, this.drift.mul(0.4)))).r;
    const n2 = texture(this.noise, p.mul(0.31).add(vec2(this.drift.mul(2.2), 0.3))).g;
    const d = smoothstep(float(0.70).sub(this.cloud.mul(0.42)), float(0.96).sub(this.cloud.mul(0.3)), n1.mul(0.7).add(n2.mul(0.42)));
    const fade = smoothstep(0.015, 0.16, dir.y);
    const lit = pow(max(dot(dir, this.sunDir), 0), 3);
    const c = mix(this.horizon, this.anti, 0.45).mul(1.12).add(this.glow.mul(lit.mul(0.5).add(0.05)));
    return c.mul(d).mul(fade);
  };

  private full = (dir: any): any =>
    Fn(() => {
      const c = this.gradient(dir).toVar();
      // stars
      const sp = dir.mul(210);
      const cell = sp.floor();
      const h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
      const off = sp.fract().sub(0.5);
      const star = step(0.9966, h).mul(smoothstep(0.34, 0.02, off.length())).mul(fract(h.mul(913.7)).mul(0.85).add(0.15));
      c.addAssign(vec3(0.75, 0.85, 1).mul(star).mul(this.night).mul(0.55).mul(smoothstep(0.02, 0.25, dir.y)));
      // moon with a soft halo
      const m = dot(dir, this.moonDir);
      const face = texture(this.noise, dir.xy.mul(11)).r.mul(0.45).add(0.62);
      c.addAssign(vec3(0.95, 0.97, 1).mul(smoothstep(0.99990, 0.99994, m)).mul(face).mul(this.night).mul(1.7));
      c.addAssign(vec3(0.4, 0.5, 0.75).mul(pow(max(m, 0), 900)).mul(this.night).mul(0.14));
      const cl_ = this.clouds(dir);
      const dens = clamp(cl_.length().mul(1.6), 0, 0.85);
      c.assign(c.mul(float(1).sub(dens.mul(0.6))).add(cl_));
      c.addAssign(this.sunColor.mul(smoothstep(0.99995, 0.99998, dot(dir, this.sunDir))).mul(this.disc).mul(6));
      return mix(c, this.gradient(vec3(dir.x, 0.03, dir.z).normalize()), this.murk.mul(0.92));
    })();

  /** Distance and height fog, coloured by the sky behind it. */
  fogNode(): any {
    return Fn(() => {
      const v = positionWorld.sub(cameraPosition);
      const dist = v.length();
      const dir = v.div(max(dist, 0.001));
      const col = this.gradient(normalize(vec3(dir.x, max(dir.y, 0.015), dir.z)));
      // haze thickens toward the ocean 1,080 m below
      const b = 0.00125;
      const dy = v.y.mul(b);
      const integ = abs(dy).greaterThan(0.001).select(float(1).sub(exp(dy.negate())).div(dy), float(1));
      const od = dist.mul(exp(cameraPosition.y.mul(-b)).mul(integ).clamp(0, 60)).mul(this.haze.mul(0.000062).add(this.thick.mul(0.034)));
      const amt = float(1).sub(exp(od.negate())).mul(0.985);
      return vec4(mix(output.rgb, col, amt), output.a);
    })();
  }

  update(hour: number, day: number): void {
    const s = sunDirection(hour, day, this.sunDir.value);
    const el = (this.elevation = (Math.asin(s.y) * 180) / Math.PI);
    let i = 0;
    while (i < MOODS.length - 2 && MOODS[i + 1].el < el) i++;
    const a = MOODS[i], b = MOODS[i + 1];
    const t = cl((el - a.el) / (b.el - a.el), 0, 1);
    const L = (u: THREE.Color, p: number[], q: number[]) => u.setRGB(lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t));
    L(this.zenith.value, a.zenith, b.zenith);
    L(this.horizon.value, a.horizon, b.horizon);
    L(this.glow.value, a.glow, b.glow);
    L(this.anti.value, a.anti, b.anti);
    this.night.value = cl((-el - 5) / 6, 0, 1);
    this.disc.value = cl((el + 1.2) / 1.5, 0, 1);
    const O = cl((this.over - 0.35) / 0.6, 0, 1);
    if (O > 0) {
      // under cloud the whole sky is one soft grey, a little brighter low down
      const c = (u: THREE.Color, k: number) => { const g = (u.r * 0.25 + u.g * 0.5 + u.b * 0.25) * k; u.setRGB(lerp(u.r, g * 0.93, O * 0.86), lerp(u.g, g * 0.99, O * 0.86), lerp(u.b, g * 1.12, O * 0.86)); };
      c(this.zenith.value, 1.75); c(this.horizon.value, 0.86); c(this.anti.value, 0.95);
      this.glow.value.multiplyScalar(1 - O * 0.93);
      this.night.value *= 1 - O; this.disc.value *= 1 - O;
    }
    this.haze.value = lerp(a.haze, b.haze, t);
    this.exposure = lerp(a.exposure, b.exposure, t) * (1 + O * (el > 0 ? 0.16 : 0.05));
    // one shadow-casting light: the sun by day, the moon by night, crossing over while both are dim
    const day_ = el > -3.5;
    const dirV = day_ ? s : this.moonDir.value;
    this.lightDir.value.copy(dirV);
    if (day_ && dirV.y < 0.02) this.lightDir.value.setY(0.02).normalize();
    const k = day_ ? cl((el + 2) / 4.5, 0, 1) : cl((-3.5 - el) / 3, 0, 1);
    const inten = day_ ? lerp(a.sunI, b.sunI, t) * k : 0.30 * k;
    const col = day_ ? L(new THREE.Color(), a.sun, b.sun) : new THREE.Color(0.52, 0.66, 1);
    const dim = (1 - this.murk.value * 0.88) * (1 - O * 0.86);
    this.light.color.copy(col);
    this.light.intensity = inten * dim;
    this.sunColor.value.copy(col).multiplyScalar(inten * dim);
  }

  /** Rebuild the reflection and ambient map when the light has changed enough to matter. */
  updateEnv(renderer: THREE.WebGPURenderer, scene: THREE.Scene, force = false): void {
    const key = this.elevation + this.murk.value * 24 + this.over * 16;
    if (!force && Math.abs(key - this.envKey) < 0.6) return;
    this.envKey = key;
    this.pmrem ??= new THREE.PMREMGenerator(renderer);
    // always the same texture: a new one would make every lit material build its shader again, all through the day
    this.envRT = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { renderTarget: this.envRT ?? null } as any);
    if (scene.environment !== this.envRT.texture) scene.environment = this.envRT.texture;
  }
}

