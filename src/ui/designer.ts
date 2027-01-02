import type { Game } from '../game/game';
import { KINDS, LEVELS, PARK, PRESETS, FEATURE, deckAt, dimsOf, fit, isJump, limitsOf, lipOf, ride, spec, wanted, type Design, type Dims, type Feature, type FeatureKind } from '../resort/park';
import { money } from '../resort/data';
import { h } from './dom';
import { button, choice, slider, type Screen } from './menu';
import { frame } from './resortpages';

const M = (v: number) => `${v.toFixed(1).replace(/\.0$/, '')} m`;
const LEVEL_COLOR = ['#63c07a', '#5aa9e6', '#e8e4da', '#ffb15c'];

/** A picture of a design, seen from beside and above, with a person for scale and the path through the air. */
export function drawDesign(c: HTMLCanvasElement, D: Design): void {
  const F = spec(D), x = c.getContext('2d')!, W = c.width, H = c.height, snow = isJump(D.kind), len = F.up + F.past, tilt = 0.16, high = Math.max(F.high, snow ? 0 : Math.max(F.mid, F.end)), air = ride(F).air;
  // as big as it can be, with the middle of it in the middle of the picture
  const k = Math.min(W / (len + 4.5), H / (len * tilt + F.wide * 0.5 + high + (air ? 2.6 : 1.8)), 110), mid = (F.past - F.up) / 2, ox = W / 2 - k * mid, oy = H * (snow ? 0.6 : 0.64) - k * (mid * tilt - high * 0.42);
  // s along, w across (towards you), y up
  const P = (s: number, w: number, y: number): [number, number] => [ox + k * (s - w * 0.3), oy + k * (s * tilt + w * 0.46 - y)];
  const poly = (pts: [number, number][], fill: string) => { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); x.closePath(); x.fillStyle = fill; x.strokeStyle = fill; x.lineWidth = 1; x.fill(); x.stroke(); };
  const ground = x.createLinearGradient(0, 0, 0, H); ground.addColorStop(0, '#8ea6c2'); ground.addColorStop(1, '#c9d6e4'); x.fillStyle = ground; x.fillRect(0, 0, W, H);
  // corduroy, running down the hill
  const far = (W + H) / k; x.lineWidth = 1; for (let w = -Math.ceil(H / k / 0.46) - 4; w < H / k / 0.46 + 4; w += 0.3) { x.strokeStyle = 'rgba(70,98,134,.17)'; x.beginPath(); x.moveTo(...P(-far, w, 0)); x.lineTo(...P(far, w, 0)); x.stroke(); }
  if (snow) {
    const half = F.wide / 2 + 1.6, nw = 34, ns = 84, ds = len / ns, dw = (half * 2) / nw, top = (s: number, w: number) => wanted(D, s, w);
    for (let j = 0; j < nw; j++) for (let i = 0; i < ns; i++) {
      const s = -F.up + i * ds, w = -half + j * dw, y = top(s, w), ys = top(s + ds, w), yw = top(s, w + dw), yy = top(s + ds, w + dw); if (y + ys + yw + yy < 0.03) continue;
      const nx = (y - ys) / ds, nz = (y - yw) / dw, l = Math.max(0, Math.min(1, (nx * -0.6 + 0.78 + nz * 0.34) / Math.hypot(nx, 1, nz))), v = 0.3 + 0.7 * l, thin = Math.min(1, (y + ys + yw + yy) / 0.5), m = (base: number, p: number) => Math.round(base * Math.pow(v, p));
      poly([P(s, w, y), P(s + ds, w, ys), P(s + ds, w + dw, yy), P(s, w + dw, yw)], `rgba(${m(238, 1)},${m(244, 0.88)},${m(254, 0.7)},${0.35 + 0.65 * thin})`);
    }
  }
  if (!snow) {
    const e = F.wide / 2, n = 48, paint = D.kind === 'rail' ? '#1b959c' : '#e0571c', leg = Math.max(2, Math.round(len / 1.9)); x.lineCap = 'round';
    for (let i = 0; i <= leg; i++) { const t = (0.6 + ((len - 1.2) * i) / leg) / len, s = (t - 0.5) * len, y = deckAt(F, t) - 0.05; x.strokeStyle = D.kind === 'box' ? '#30353a' : paint; x.lineWidth = Math.max(2, k * 0.06); for (const q of [-1, 1]) { x.beginPath(); x.moveTo(...P(s, q * (D.kind === 'box' ? e : 0.34), 0)); x.lineTo(...P(s, q * (D.kind === 'box' ? e : 0.04), y)); x.stroke(); } }
    for (let i = 0; i < n; i++) { const t = i / n, u = (i + 1) / n, s = (t - 0.5) * len, r = (u - 0.5) * len, y = deckAt(F, t), z = deckAt(F, u); if (D.kind === 'box') { poly([P(s, e, y), P(r, e, z), P(r, e, z - 0.24), P(s, e, y - 0.24)], paint); poly([P(s, -e, y), P(r, -e, z), P(r, e, z), P(s, e, y)], '#dfe5e8'); } else { x.strokeStyle = '#c3cacf'; x.lineWidth = Math.max(3, k * 0.13); x.beginPath(); x.moveTo(...P(s, 0, y)); x.lineTo(...P(r, 0, z)); x.stroke(); } }
  }
  const q = ride(F);
  if (q.air) {
    const th = lipOf(F), g = 9.6; x.setLineDash([k * 0.3, k * 0.3]); x.strokeStyle = '#d9480f'; x.lineWidth = 4; x.beginPath();
    for (let t = 0; t <= q.air; t += q.air / 24) { const s = q.v * Math.cos(th) * t, y = F.high + q.v * Math.sin(th) * t - (g / 2) * t * t; if (t) x.lineTo(...P(s, 0, y + 0.1)); else x.moveTo(...P(s, 0, y + 0.1)); } x.stroke(); x.setLineDash([]);
  }
  // someone 1.75 m tall, standing beside it
  const man = snow ? -F.up * 0.55 : -len / 2 - 1.2, off = F.wide / 2 + (snow ? 2.1 : 0.9), body = (u: number, v: number) => P(man + u, off, v); x.strokeStyle = '#1c2a3c'; x.lineCap = x.lineJoin = 'round'; x.lineWidth = Math.max(2.5, k * 0.17);
  const limb = (...p: [number, number][]) => { x.beginPath(); p.forEach(([u, v], i) => (i ? x.lineTo(...body(u, v)) : x.moveTo(...body(u, v)))); x.stroke(); };
  limb([-0.16, 0], [0, 0.85], [0.16, 0]); x.strokeStyle = '#c8402f'; x.lineWidth = Math.max(4, k * 0.3); limb([0, 0.9], [0, 1.35]); x.lineWidth = Math.max(2, k * 0.12); limb([-0.22, 0.85], [0, 1.4], [0.22, 0.85]); x.fillStyle = '#e8b13c'; x.beginPath(); x.arc(...body(0, 1.62), Math.max(3, k * 0.15), 0, 7); x.fill();
  // how long and how high
  x.font = `600 ${Math.round(H * 0.07)}px ${getComputedStyle(c).fontFamily}`; x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.shadowColor = '#0a1526'; x.shadowBlur = 9; const peak = high, p = P(snow ? F.top / 2 : 0, 0, peak + (q.air ? 1.9 : 0.5)); x.fillText(`${M(peak)} high`, p[0], Math.max(H * 0.1, p[1] - 8)); x.shadowBlur = 0;
}

/** Design a jump, a box, a rail or a banked turn. With `was`, change one that already stands. */
export function designScreen(g: Game, was?: Feature): Screen {
  const R = g.hill.resort, s = R.s; let D: Design = was ? { name: spec(was).name, kind: was.kind, d: was.d ? { ...was.d } : dimsOf(was.kind) } : { ...PRESETS[2], d: { ...PRESETS[2].d } }, from = was ? '' : D.name;
  const pic = h('canvas.design', { width: 1000, height: 540 }) as HTMLCanvasElement, facts = h('div'), side = h('div');
  /** A changed ready-made design becomes the player's own, with a number so that two never share a name. */
  const own = () => { if (PRESETS.some((p) => p.name === D.name)) nameIt(); };
  const set = (q: Partial<Dims>) => { own(); D = { ...D, d: fit(D.kind, { ...D.d, ...q }) }; draw(); };
  const pick = (q: Design) => { D = { name: q.name, kind: q.kind, d: { ...q.d } }; from = q.name; };
  const draw = () => {
    drawDesign(pic, D); const F = spec(D), q = ride(F), snow = isJump(D.kind), more = was ? Math.max(0, F.buy - spec(was).buy) : F.buy;
    facts.replaceChildren(h('h2', null, D.name), h('dl.facts', null, h('dt', null, 'Level'), h('dd', null, h('b', { style: `color:${LEVEL_COLOR[q.level]}` }, LEVELS[q.level])),
      ...(q.air ? [h('dt', null, 'Speed to land it'), h('dd', null, `${Math.round(q.from * 3.6)} km/h`), h('dt', null, 'In the air'), h('dd', null, `${q.air.toFixed(1)} s`)] : []), h('dt', null, 'Length'), h('dd', null, M(F.up + F.past)), ...(snow ? [h('dt', null, 'Snow it takes'), h('dd', null, `${Math.round(F.snow)} m³, from beside it`)] : []), h('dt', null, 'Price'), h('dd', null, `${money(more)} of your ${money(R.cash)}`)));
    for (const b of side.querySelectorAll<HTMLButtonElement>('button[data-f="place"]')) { const n = b.querySelector('small'); if (n) n.textContent = money(more); b.disabled = R.cash < more; }
  };
  const go = () => {
    if (was) { const no = R.editFeature(was.uid, D); if (no) return g.hud.toast(no, 3.5); g.hill.stale = true; g.menus.clear(); g.pause('Build'); return g.hud.toast(isJump(D.kind) ? `${D.name}: shape it again` : `${D.name} is changed`, 3); }
    if (!s.park || s.park.items.length >= PARK.most) return g.hud.toast(`A park holds ${PARK.most} things`, 3);
    const what = { name: D.name, kind: D.kind, d: { ...D.d } }; g.resume(); g.setOut(what);
  };
  const keep = () => { own(); const no = R.saveDesign(D); g.hud.toast(no || `${D.name} is saved`, 2.6); from = D.name; fill('Save this design'); };
  const fill = (key?: string) => {
    const L = limitsOf(D.kind), snow = isJump(D.kind), d = D.d, mine = s.designs ?? [], all = [...PRESETS, ...mine];
    const bar = (label: string, q: keyof Dims, text = M) => { const l = L[q]; return l ? slider(label, d[q], l[0], l[1], l[2], text, (v) => set({ [q]: v })) : null; };
    const rows: (HTMLElement | null)[] = [
      choice('Start from', [...(from && all.some((p) => p.name === from) ? [] : [['', D.name] as [string, string]]), ...all.map((p) => [p.name, p.name] as [string, string])], all.some((p) => p.name === from) ? from : '', (v) => { const p = all.find((q) => q.name === v); if (p) { pick(p); fill('Start from'); } }),
      choice('Kind', KINDS.filter((k) => k !== 'small').map((k) => [k, k === 'big' ? 'Jump' : FEATURE[k].name] as [FeatureKind, string]), D.kind === 'small' ? 'big' : D.kind, (v) => { const keepSize = isJump(v) && snow; D = { name: FEATURE[v].name, kind: v, d: fit(v, keepSize ? { ...dimsOf(v), high: d.high, wide: d.wide } : dimsOf(v)) }; from = 'kind'; D.name = ''; nameIt(); fill('Kind'); }),
      bar(snow ? 'Height' : 'Start height', 'high'), snow ? null : bar('Middle height', 'mid'), snow ? null : bar('End height', 'end'),
      snow ? bar(D.kind === 'bank' || D.kind === 'roller' ? 'Way in' : 'Take-off', 'up') : slider('Length', d.up + d.down, 3, 20, 1, M, (v) => set({ up: v / 2, down: v / 2 })),
      snow && D.kind !== 'bank' ? bar('Flat top', 'top') : null, snow ? bar(D.kind === 'bank' || D.kind === 'roller' ? 'Way out' : 'Landing', 'down') : null, bar('Width', 'wide'),
      snow && D.kind !== 'bank' && D.kind !== 'roller' ? bar('Curve', 'kick', (v) => (v < 1.25 ? 'Straight' : v < 1.7 ? 'Gentle' : v < 2.15 ? 'Curved' : 'Steep')) : null,
      D.kind === 'bank' ? choice('High side', [[-1, 'Left'], [1, 'Right']] as [number, string][], d.side, (v) => set({ side: v })) : null, snow ? null : choice('Line', [[0, 'With corners'], [1, 'Smooth arc']] as [number, string][], d.arc, (v) => set({ arc: v })),
    ];
    side.replaceChildren(...rows.filter((r): r is HTMLElement => !!r), h('div.list.inset2', { style: 'margin-top:.7rem' }, button(was ? 'Change it' : 'Place it on a run', go, { key: 'place', note: ' ' }), button('Save this design', keep, { key: 'Save this design' }), mine.some((q) => q.name === D.name) ? button('Delete this design', () => { R.dropDesign(D.name); pick(PRESETS[2]); fill('Start from'); }, { key: 'delete' }) : null));
    draw(); if (key) g.menus.refocus(key);
  };
  const nameIt = () => { const base = `My ${D.kind === 'big' ? 'jump' : FEATURE[D.kind].name.toLowerCase()}`; let n = 1; while (s.designs?.some((q) => q.name === `${base} ${n}`) || s.park?.items.some((o) => o.name === `${base} ${n}`)) n++; D.name = `${base} ${n}`; };
  fill();
  return frame(g, was ? 'Change a design' : 'Design something', h('div.two.designer', null, h('div', null, pic, facts), side), () => g.menus.pop(), { shown: draw });
}
