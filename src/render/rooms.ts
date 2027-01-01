import { TSL } from './tsl';

const { Fn, abs, cameraPosition, cross, dot, float, floor, fract, hash, If, length, max, min, mix, normalWorldGeometry, normalize, positionWorld, sign, smoothstep, step, time, vec2, vec3 } = TSL;

/**
 * Rooms behind glass, drawn without any geometry: a ray goes on through the window and hits the walls of a box.
 * They shift as you walk past, like real rooms, and cost one small sum per pixel of glass.
 */
const into = () => {
  const n = normalWorldGeometry.toVar(), t = normalize(cross(vec3(0, 1, 0), n)).toVar(), v = normalize(positionWorld.sub(cameraPosition)).toVar();
  return { t, dir: vec3(dot(v, t), v.y, max(dot(v, n).negate(), 0.02)).toVar() };
};
/** How far along the ray each pair of walls is. */
const reach = (p: any, d: any, size: any) => {
  const s = vec3(sign(d.x), sign(d.y), 1), e = s.mul(0.5).add(0.5).mul(size);
  return e.sub(p).div(s.mul(max(abs(d), 1e-4))).toVar();
};
/** How close the ray passes to a lamp, as a soft bright spot. Nothing when a wall is in the way. */
const lamp = (p: any, d: any, at: any, far: any, r: number) => {
  const c = at.sub(p).toVar(), k = dot(c, d).toVar(), q = length(c.sub(d.mul(k)));
  return smoothstep(r, r * 0.45, q).mul(step(k, far)).add(float(0.012).div(q.mul(q).add(0.03)).mul(step(k, far))).mul(step(0.0, k));
};
const plank = (u: any, w: number) => smoothstep(0, 0.05, fract(u.div(w))).mul(0.3).add(0.7);

/** An ordinary room with a hanging lamp, a table and something on the wall. Every window of a row looks into its own. */
export const roomBehind = (glow: any): any => Fn(() => {
  const { t, dir } = into(), size = vec3(3.1, 2.75, 3.6);
  const w = vec3(dot(positionWorld, t).add(0.7), positionWorld.y.sub(0.55), 0), id = floor(w.div(size)).toVar(), seed = hash(id.x.mul(17).add(id.y.mul(31)).add(floor(positionWorld.z.add(positionWorld.x).div(40)).mul(7)).add(500)).toVar();
  const p = vec3(w.x.sub(id.x.mul(size.x)), w.y.sub(id.y.mul(size.y)), 0).toVar(), r = reach(p, dir, size), far = min(r.x, min(r.y, r.z)).toVar(), h = p.add(dir.mul(far)).toVar();
  const at = vec3(mix(1.1, 2.0, seed), 2.05, 1.5).toVar(), col = vec3(0.50, 0.30, 0.16).mul(plank(h.y, 0.22)).toVar();
  If(r.y.lessThan(min(r.x, r.z)), () => { col.assign(mix(vec3(0.24, 0.13, 0.07).mul(plank(h.x, 0.16)), vec3(0.56, 0.40, 0.25), step(1, h.y))); })
    .ElseIf(r.z.lessThan(r.x), () => {
      // a picture, or a shelf of things
      const q = h.xy.sub(vec2(mix(1.0, 2.1, fract(seed.mul(7.3))), 1.65)), pic = step(abs(q.x), 0.42).mul(step(abs(q.y), 0.3)), edge = step(abs(q.x), 0.48).mul(step(abs(q.y), 0.36));
      col.assign(mix(col, vec3(0.09, 0.05, 0.03), edge)); col.assign(mix(col, mix(vec3(0.34, 0.45, 0.55), vec3(0.62, 0.66, 0.66), step(q.x.mul(0.5).add(hash(floor(q.x.mul(9)).add(40)).mul(0.14)), q.y)), pic));
    });
  // lit by its one lamp, and darker in the corners
  const away = length(h.sub(at));
  const light = float(0.95).div(away.mul(away).mul(0.5).add(0.55)).mul(mix(0.75, 1.15, fract(seed.mul(3.7)))).toVar();
  // table and chairs stand as dark shapes in front of the light
  const k = float(1.5).div(dir.z), q = p.add(dir.mul(k)).toVar(), tx = q.x.sub(at.x).toVar();
  const shape = step(abs(tx), 0.62).mul(step(abs(q.y.sub(0.74)), 0.035)).add(step(abs(abs(tx).sub(0.5)), 0.035).mul(step(q.y, 0.74))).add(step(abs(abs(tx).sub(0.95)), 0.05).mul(step(q.y, 0.98)).mul(step(0.3, seed)));
  const out = mix(col.mul(light), vec3(0.05, 0.028, 0.016), min(shape, 1).mul(step(k, far))).toVar();
  const some = step(0.16, fract(seed.mul(11.7))); // now and then a window is dark
  return out.mul(vec3(1.0, 0.74, 0.46)).add(vec3(1.0, 0.72, 0.38).mul(lamp(p, dir, at, far, 0.13)).mul(1.9)).mul(glow.mul(some).mul(0.85).add(0.13));
})();

/** The big room of the lodge: a stone fireplace with a fire in it, timber ties, lamps in rows and tables. mid: x of its middle, height of its floor. */
export const hallBehind = (glow: any, mid: [number, number, number]): any => Fn(() => {
  const { t, dir } = into(), W = 14.6, D = 9.6, size = vec3(W, 7.9, D);
  const p = vec3(dot(positionWorld, t).sub(float(mid[0]).mul(t.x)).add(W / 2), positionWorld.y.sub(mid[1]), 0).toVar(), r = reach(p, dir, size);
  // the roof comes down on both sides
  const sx = sign(p.x.add(dir.x.mul(3)).sub(W / 2)), pitch = float(0.65), rise = dir.y.add(dir.x.mul(sx).mul(pitch)), roof = float(7.7).sub(p.y).sub(p.x.sub(W / 2).mul(sx).mul(pitch)).div(max(rise, 1e-3)).toVar();
  r.y.assign(dir.y.greaterThan(0).select(roof, r.y)); If(rise.greaterThan(0.001).and(roof.greaterThan(0)).and(roof.lessThan(min(r.x, r.z))), () => { r.y.assign(min(r.y, roof)); });
  const far = min(r.x, min(r.y, r.z)).toVar(), h = p.add(dir.mul(far)).toVar(), x = h.x.sub(W / 2).toVar();
  const col = vec3(0.52, 0.31, 0.16).mul(plank(h.y, 0.24)).toVar(), hot = float(0).toVar();
  If(r.y.lessThan(min(r.x, r.z)), () => { col.assign(mix(vec3(0.27, 0.15, 0.08).mul(plank(h.x, 0.18)), vec3(0.50, 0.32, 0.18).mul(plank(h.z, 0.3)), step(1, h.y))); })
    .ElseIf(r.z.lessThan(r.x), () => {
      const row = floor(h.y.div(0.28)), block = hash(floor(x.add(row.mul(0.37)).div(0.46)).add(row.mul(57)).add(900)), joint = smoothstep(0.0, 0.08, fract(h.y.div(0.28))).mul(smoothstep(0.0, 0.05, fract(x.add(row.mul(0.37)).div(0.46))));
      const breast = step(abs(x), mix(1.75, 1.15, step(2.2, h.y)));
      col.assign(mix(col, vec3(0.36, 0.34, 0.31).mul(block.mul(0.5).add(0.65)).mul(joint.mul(0.45).add(0.55)), breast));
      col.assign(mix(col, vec3(0.20, 0.11, 0.05), step(abs(x), 1.9).mul(step(abs(h.y.sub(1.62)), 0.09)))); // the mantel
      const fire = step(abs(x), 0.78).mul(step(h.y, 1.15)).mul(step(0.12, h.y));
      const lick = hash(floor(x.mul(9)).add(floor(time.mul(7)).mul(13)).add(100)).mul(0.35).add(0.35);
      col.assign(mix(col, vec3(0.03, 0.02, 0.015), fire)); hot.assign(fire.mul(smoothstep(lick.add(0.25), 0.1, h.y.sub(0.1).add(abs(x).mul(0.55)))));
    });
  const light = float(0.30).toVar(), spots = float(0).toVar();
  for (const [lx, ly, lz] of [[-2.4, 3.5, 2.4], [2.4, 3.5, 2.4], [-2.4, 3.5, 6.4], [2.4, 3.5, 6.4]]) {
    const at = vec3(W / 2 + lx, ly, lz), a = length(h.sub(at));
    light.addAssign(float(0.62).div(a.mul(a).mul(0.32).add(0.9))); spots.addAssign(lamp(p, dir, at, far, 0.17));
  }
  const fireAt = length(h.sub(vec3(W / 2, 0.6, D - 0.6))); light.addAssign(float(0.55).div(fireAt.mul(fireAt).mul(0.5).add(0.6)));
  const out = col.mul(light).toVar();
  // ties across the room, then tables and chairs, nearest last
  for (const z of [7.2, 4.2]) { const k = float(z).div(dir.z), q = p.add(dir.mul(k)); out.assign(mix(out, vec3(0.17, 0.095, 0.045), step(k, far).mul(step(abs(q.y.sub(4.0)), 0.15)))); }
  for (const [z, o] of [[7.0, 0.6], [4.6, 1.9], [2.0, 0.2]]) {
    const k = float(z).div(dir.z), q = p.add(dir.mul(k)).toVar(), c = fract(q.x.add(o).div(2.9)).sub(0.5).mul(2.9).toVar(), walk = step(0.9, abs(q.x.sub(W / 2)));
    const s = step(abs(c), 0.72).mul(step(abs(q.y.sub(0.73)), 0.04)).add(step(abs(abs(c).sub(0.6)), 0.04).mul(step(q.y, 0.73))).add(step(abs(abs(c).sub(1.02)), 0.055).mul(step(q.y, 1.0))).add(step(abs(abs(c).sub(0.9)), 0.13).mul(step(abs(q.y.sub(0.46)), 0.035)));
    out.assign(mix(out, vec3(0.075, 0.042, 0.022), min(s, 1).mul(step(k, far)).mul(walk)));
  }
  const flick = hash(floor(time.mul(9)).add(20)).mul(0.25).add(0.85);
  return out.mul(vec3(1.0, 0.75, 0.48)).add(vec3(1.0, 0.72, 0.40).mul(spots).mul(1.7)).add(vec3(1.0, 0.36, 0.06).mul(hot).mul(2.6).mul(flick)).mul(glow.mul(0.9).add(0.13));
})();
