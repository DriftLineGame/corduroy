import * as THREE from 'three/webgpu';
import { TSL } from './tsl';

const { float, max, mix, normalMap, normalWorldGeometry, positionWorld, positionLocal, smoothstep, texture, uniform, vec3, uv } = TSL;

let grit: THREE.Texture;
export const setGrit = (t: THREE.Texture) => { grit = t; };

export interface MachineLook {
  /** 0 clean, 1 buried. Machines left out in storms gather snow on everything that faces up. */
  snow: { value: number };
}

/** Baked machine or building material plus a live layer of settled snow. */
export function machineMaterial(src: THREE.MeshStandardMaterial, look: MachineLook, opts: { snowScale?: number } = {}): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = src.name;
  const st = uv();
  const base = src.map ? texture(src.map, st).rgb : vec3(src.color.r, src.color.g, src.color.b);
  const orm = src.roughnessMap ? texture(src.roughnessMap, st) : null;
  const k = opts.snowScale ?? 1;
  const n1 = texture(grit, positionLocal.xz.mul(0.35 * k).add(positionLocal.y.mul(0.21))).b;
  const n2 = texture(grit, positionLocal.xz.mul(1.9 * k).add(positionLocal.y.mul(0.9))).b;
  const up = normalWorldGeometry.y;
  const lie = smoothstep(float(1.02).sub(look.snow as any), float(1.16).sub(look.snow as any), up.mul(0.62).add(n1.mul(0.42)).add(n2.mul(0.16))).mul(smoothstep(0.05, 0.35, up));
  m.colorNode = mix(base, vec3(0.88, 0.91, 0.96).mul(n2.mul(0.2).add(0.86)), lie);
  m.roughnessNode = mix(orm ? orm.g : float(src.roughness), 0.85, lie);
  m.metalnessNode = mix(orm ? orm.b : float(src.metalness), 0, lie);
  if (orm) m.aoNode = orm.r;
  if (src.normalMap) m.normalNode = normalMap(texture(src.normalMap, st));
  m.side = src.side;
  m.envMapIntensity = 1;
  void max; void positionWorld;
  return m;
}

/** Window glass: mostly reflection, a little tint. */
export function glassMaterial(tint = 0x9fb4b8, opacity = 0.16): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ color: tint, roughness: 0.04, metalness: 0.0, transparent: true, depthWrite: false });
  const { dot, normalView, positionViewDirection, pow, clamp, abs } = TSL;
  const f = pow(float(1).sub(clamp(abs(dot(normalView, positionViewDirection)), 0, 1)), 3);
  m.opacityNode = f.mul(0.62).add(opacity);
  m.side = THREE.DoubleSide;
  return m;
}

/** A lamp lens whose glow follows a switch. */
export function lampMaterial(color: number, gain: number): { material: THREE.MeshStandardNodeMaterial; on: { value: number } } {
  const on = uniform(0);
  const m = new THREE.MeshStandardNodeMaterial({ color, roughness: 0.18, metalness: 0 });
  const c = new THREE.Color(color);
  m.emissiveNode = vec3(c.r, c.g, c.b).mul(on.mul(gain));
  return { material: m, on };
}
