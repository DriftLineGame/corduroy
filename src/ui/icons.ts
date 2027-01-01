import { svg } from './dom';

export type Glyph = 'cross' | 'circle' | 'square' | 'triangle' | 'l1' | 'r1' | 'l2' | 'r2' | 'l3' | 'r3' | 'dpadv' | 'dpadh' | 'options' | 'lstick' | 'rstick';
const KEY: Record<Glyph, string> = {
  cross: 'F', circle: 'Space', square: 'G', triangle: 'T', l1: 'Q', r1: 'E', l2: 'S', r2: 'W', l3: 'X', r3: 'C', dpadv: '↑ ↓', dpadh: '← →', options: 'Esc', lstick: 'A D', rstick: 'Mouse',
};
const S = 'fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
const ring = '<circle cx="16" cy="16" r="14" fill="rgba(8,14,26,.55)" stroke="currentColor" stroke-width="1.6"/>';
const wrap = (inner: string, label: string, w = 32) => `<svg class="glyph" viewBox="0 0 ${w} 32" role="img" aria-label="${label}">${inner}</svg>`;
const pill = (t: string) => wrap(`<rect x="2" y="6" width="36" height="20" rx="8" fill="rgba(8,14,26,.55)" stroke="currentColor" stroke-width="1.6"/><text x="20" y="21.5" text-anchor="middle" font-size="14" font-weight="700" fill="currentColor">${t}</text>`, t, 40);
const cross = '<path d="M12 4h8v8h8v8h-8v8h-8v-8H4v-8h8z" fill="rgba(8,14,26,.55)" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>';
const PAD: Record<Glyph, string> = {
  cross: wrap(`${ring}<path d="M11 11l10 10M21 11L11 21" ${S}/>`, 'Cross'),
  circle: wrap(`${ring}<circle cx="16" cy="16" r="6" ${S}/>`, 'Circle'),
  square: wrap(`${ring}<rect x="10.6" y="10.6" width="10.8" height="10.8" ${S}/>`, 'Square'),
  triangle: wrap(`${ring}<path d="M16 9.4l6.2 10.8H9.8z" ${S}/>`, 'Triangle'),
  l1: pill('L1'), r1: pill('R1'), l2: pill('L2'), r2: pill('R2'), l3: pill('L3'), r3: pill('R3'),
  dpadv: wrap(`${cross}<path d="M16 5.6l2.8 4.2h-5.6zM16 26.4l2.8-4.2h-5.6z" fill="currentColor"/>`, 'D-pad up and down'),
  dpadh: wrap(`${cross}<path d="M5.6 16l4.2 2.8v-5.6zM26.4 16l-4.2 2.8v-5.6z" fill="currentColor"/>`, 'D-pad left and right'),
  options: pill('OPT'),
  lstick: wrap(`${ring}<circle cx="16" cy="16" r="7.5" ${S}/><text x="16" y="20" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">L</text>`, 'Left stick'),
  rstick: wrap(`${ring}<circle cx="16" cy="16" r="7.5" ${S}/><text x="16" y="20" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">R</text>`, 'Right stick'),
};
/** Both versions are in the page; a class on the root shows the one for the device in use. */
export function glyph(g: Glyph, key = KEY[g]): HTMLElement {
  const e = document.createElement('span');
  e.className = 'btn-hint';
  e.append(svg(PAD[g]));
  const k = document.createElement('kbd');
  k.textContent = key;
  e.append(k);
  return e;
}
