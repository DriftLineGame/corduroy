import * as THREE from 'three/webgpu';
import { TSL } from './tsl';

const { float, max, mix, normalMap, normalWorldGeometry, positionWorld, positionLocal, smoothstep, texture, uniform, vec3, uv } = TSL;

let grit: THREE.Texture;
export const setGrit = (t: THREE.Texture) => { grit = t; };

/** Repaint: swap one body colour for another, keeping its wear, dirt and shading. */
export interface Paint { from: 'red' | 'teal'; to: number }
export interface MachineLook {
  paint?: Paint;
  /** 0 clean, 1 buried. Machines left out in storms gather snow on everything that faces up. */
  snow: { value: number };
}

/** Baked machine or building material plus a live layer of settled snow. */
export function machineMaterial(src: THREE.MeshStandardMaterial, look: MachineLook, opts: { snowScale?: number; /** Each copy has its own paint colour, which must not reach tyres, trim or glass. */ paint?: boolean } = {}): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = src.name;
  const st = uv();
  let base: any = src.map ? texture(src.map, st).rgb : vec3(src.color.r, src.color.g, src.color.b);
  if (look.paint && src.map) {
    const red = look.paint.from === 'red', c = new THREE.Color(look.paint.to), k = base, main = red ? k.r : k.b, other = red ? k.g : k.r;
    const on = smoothstep(red ? 0.36 : 0.62, red ? 0.20 : 0.40, other.div(main.max(0.001))).mul(smoothstep(0.02, 0.07, main));
    base = mix(k, vec3(c.r, c.g, c.b).mul(main.div(red ? 0.42 : 0.125)), on);
  }
  const orm = src.roughnessMap ? texture(src.roughnessMap, st) : null;
  const k = opts.snowScale ?? 1;
  const n1 = texture(grit, positionLocal.xz.mul(0.35 * k).add(positionLocal.y.mul(0.21))).b;
  const n2 = texture(grit, positionLocal.xz.mul(1.9 * k).add(positionLocal.y.mul(0.9))).b;
  const up = normalWorldGeometry.y;
  const lie = smoothstep(float(1.02).sub(look.snow as any), float(1.16).sub(look.snow as any), up.mul(0.62).add(n1.mul(0.42)).add(n2.mul(0.16))).mul(smoothstep(0.05, 0.35, up));
  // wind-packed frost clings to the sides in patches once the decks are well covered
  const rime = smoothstep(0.62, 0.86, n2.mul(0.45).add(n1.mul(0.35)).add((look.snow as any).mul(0.42))).mul(float(1).sub(up.abs())).mul(smoothstep(0.12, 0.5, look.snow as any)).mul(0.75);
  const white = lie.max(rime);
  m.colorNode = mix(base, vec3(0.88, 0.91, 0.96).mul(n2.mul(0.2).add(0.86)), white);
  m.roughnessNode = mix(orm ? orm.g : float(src.roughness), 0.85, white);
  if (opts.paint) { const own = (TSL as any).varyingProperty('vec3', 'vInstanceColor'), low = base.r.min(base.g).min(base.b), body = smoothstep(0.22, 0.42, low).mul(orm ? float(1).sub(smoothstep(0.2, 0.5, orm.b)) : float(1)).mul(float(1).sub(lie)); m.colorNode = (m.colorNode as any).mul(mix(vec3(1, 1, 1).div(own.max(0.02)), vec3(1, 1, 1), body)); }
  m.metalnessNode = mix(orm ? orm.b : float(src.metalness), 0, lie);
  if (orm) m.aoNode = orm.r;
  if (src.normalMap) m.normalNode = normalMap(texture(src.normalMap, st));
  m.side = src.side;
  m.envMapIntensity = 1;
  void max; void positionWorld;
  return m;
}

/** See-through things must not write their own normals, or ambient occlusion shades what is behind them wrongly. */
export const keepNormals = (): any => TSL.mrt({ normal: TSL.vec4(0, 0, 0, 0) });

/** Snow and frost on a machine's windows, and what the wipers have cleared. */
export interface GlassLook {
  /** 0 clear, 1 caked. */
  snow: { value: number };
  /** 0 nothing wiped, 1 wiper arcs clean. */
  wiped: { value: number };
  /** World to machine space. */
  inv: { value: THREE.Matrix4 };
  /** Windscreen: how far forward it starts, and its lean as (up, forward) of the way up the pane. */
  front: number;
  lean: [number, number];
  /** Wiper pivots in machine space (x, up) and blade reach (from, to). */
  pivots: [number, number][];
  reach: [number, number];
}
export const glassLook = (front: number, lean: [number, number], pivots: [number, number][], reach: [number, number]): GlassLook =>
  ({ snow: uniform(0), wiped: uniform(0), inv: uniform(new THREE.Matrix4()), front, lean, pivots, reach });

/** Window glass: mostly reflection, a little tint, and snow that builds up around the wipers' sweep. */
export function glassMaterial(look?: GlassLook, tint = 0x9fb4b8, opacity = 0.13): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ color: tint, roughness: 0.04, metalness: 0.0, transparent: true, depthWrite: false });
  const { dot, normalView, positionViewDirection, pow, clamp, abs, vec2, vec4, length } = TSL;
  const f = pow(float(1).sub(clamp(abs(dot(normalView, positionViewDirection)), 0, 1)), 3);
  const clear = f.mul(0.62).add(opacity);
  if (look) {
    const p = (look.inv as any).mul(vec4(positionWorld, 1)).xyz;
    const q = vec2(p.x.add(p.z.mul(0.7)), p.y.add(p.z.mul(0.3)));
    const n = texture(grit, q.mul(0.9)).b.mul(0.6).add(texture(grit, q.mul(3.7)).b.mul(0.28)).add(texture(grit, q.mul(11)).b.mul(0.12));
    // more snow low on the pane and in patches
    let cake: any = smoothstep(float(0.86).sub((look.snow as any).mul(0.75)), float(1.0).sub((look.snow as any).mul(0.55)), n.add(0.18));
    let swept: any = float(0);
    const up = look.lean[0];
    for (const [px, py] of look.pivots) {
      const d = length(vec2(p.x.sub(px), p.y.sub(py).div(up)));
      swept = max(swept, smoothstep(look.reach[0] - 0.02, look.reach[0] + 0.01, d).mul(smoothstep(look.reach[1] + 0.012, look.reach[1] - 0.012, d)).mul(smoothstep(py + 0.0, py + 0.05, p.y)));
    }
    swept = swept.mul(smoothstep(look.front - 0.03, look.front + 0.03, p.z.add(p.y.sub(look.pivots[0][1]).mul(-look.lean[1] / up)))).mul(look.wiped as any);
    cake = cake.mul(float(1).sub(swept.mul(0.97)));
    m.colorNode = mix(vec3(...new THREE.Color(tint).toArray() as [number, number, number]), vec3(0.88, 0.92, 0.98), cake);
    m.roughnessNode = mix(float(0.04), float(0.85), cake);
    // a winter of road salt and diesel: a grey film the wipers keep off
    const film = smoothstep(0.35, 0.75, n).mul(0.10).add(0.035).mul(float(1).sub(swept.mul(0.8)));
    m.opacityNode = mix(clear.add(film), float(0.93), cake.mul(0.95));
  } else m.opacityNode = clear;
  m.side = THREE.DoubleSide;
  m.mrtNode = keepNormals();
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
