import { h, svg } from './dom';

/** The SCODE studio splash: molten white "SC" floating in a glass bubble. */
let copies = 0;
export function splashMark(): SVGElement {
  // ids must be unique, or a hidden copy takes the colours away from the others
  const id = `sc${copies++}-`;
  return svg(`<svg viewBox="0 0 400 400" class="scode-mark" role="img" aria-label="SCODE">
  <defs>
    <linearGradient id="sc-body" x1=".12" y1=".06" x2=".86" y2=".96"><stop offset="0" stop-color="#ff7ac8"/><stop offset=".30" stop-color="#e455d8"/><stop offset=".56" stop-color="#8f4df2"/><stop offset=".82" stop-color="#4a5cf7"/><stop offset="1" stop-color="#3d8bff"/></linearGradient>
    <radialGradient id="sc-depth" cx=".5" cy=".5" r=".5"><stop offset=".58" stop-color="#1a0a52" stop-opacity="0"/><stop offset=".86" stop-color="#1b0a5c" stop-opacity=".40"/><stop offset=".965" stop-color="#ffd6f6" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity=".9"/></radialGradient>
    <radialGradient id="sc-pool" cx=".68" cy=".82" r=".42"><stop offset="0" stop-color="#a9d2ff" stop-opacity=".85"/><stop offset="1" stop-color="#6d8bff" stop-opacity="0"/></radialGradient>
    <radialGradient id="sc-rose" cx=".22" cy=".34" r=".45"><stop offset="0" stop-color="#ffc2e6" stop-opacity=".75"/><stop offset="1" stop-color="#ff7ac8" stop-opacity="0"/></radialGradient>
    <linearGradient id="sc-shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".92"/><stop offset="1" stop-color="#fff" stop-opacity=".03"/></linearGradient>
    <linearGradient id="sc-ink" x1=".2" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#fdf3ff"/><stop offset="1" stop-color="#d5dcff"/></linearGradient>
    <filter id="sc-melt" x="-20%" y="-20%" width="140%" height="140%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="9" result="b"/>
      <feColorMatrix in="b" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10" result="goo"/>
      <feGaussianBlur in="goo" stdDeviation="6" result="dome"/>
      <feSpecularLighting in="dome" surfaceScale="7" specularConstant="1.05" specularExponent="26" lighting-color="#ffffff" result="spec"><feDistantLight azimuth="235" elevation="48"/></feSpecularLighting>
      <feComposite in="spec" in2="goo" operator="in" result="hi"/>
      <feDiffuseLighting in="dome" surfaceScale="6" diffuseConstant="1.12" lighting-color="#ffffff" result="dif"><feDistantLight azimuth="235" elevation="56"/></feDiffuseLighting>
      <feComposite in="dif" in2="goo" operator="in" result="shade"/>
      <feBlend in="shade" in2="goo" mode="multiply" result="lit"/>
      <feMerge><feMergeNode in="lit"/><feMergeNode in="hi"/></feMerge>
    </filter>
    <filter id="sc-soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="8"/></filter>
    <filter id="sc-glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <circle cx="200" cy="206" r="150" fill="url(#sc-body)" opacity=".55" filter="url(#sc-glow)"/>
  <circle cx="200" cy="200" r="158" fill="url(#sc-body)"/>
  <circle cx="200" cy="200" r="158" fill="url(#sc-rose)"/>
  <circle cx="200" cy="200" r="158" fill="url(#sc-pool)"/>
  <circle cx="200" cy="200" r="158" fill="url(#sc-depth)"/>
  <g transform="translate(5 11)" opacity=".42" filter="url(#sc-soft)" fill="none" stroke="#2b0f7a" stroke-width="35" stroke-linecap="round" stroke-linejoin="round">
    <path d="M190 152c-9-13-24-19-41-18-22 1-37 13-37 30 0 39 81 24 81 67 0 20-18 33-42 33-20 0-37-8-46-24"/><path d="M296 160c-11-17-29-26-49-24-36 3-58 31-57 65 1 36 26 63 61 63 20 0 37-9 47-25"/></g>
  <g filter="url(#sc-melt)" fill="none" stroke="url(#sc-ink)" stroke-width="35" stroke-linecap="round" stroke-linejoin="round">
    <path d="M190 152c-9-13-24-19-41-18-22 1-37 13-37 30 0 39 81 24 81 67 0 20-18 33-42 33-20 0-37-8-46-24"/>
    <path d="M296 160c-11-17-29-26-49-24-36 3-58 31-57 65 1 36 26 63 61 63 20 0 37-9 47-25"/>
  </g>
  <path d="M74 158C88 92 142 54 206 56c56 2 98 32 117 74-32-34-76-50-126-47-54 3-94 30-123 75z" fill="url(#sc-shine)" opacity=".62"/>
  <ellipse cx="118" cy="104" rx="24" ry="13" transform="rotate(-38 118 104)" fill="#fff" opacity=".9"/>
  <path d="M268 330c30-14 52-37 65-68" fill="none" stroke="#e6f0ff" stroke-width="7" stroke-linecap="round" opacity=".75"/>
</svg>`.replaceAll('sc-', id).replace(`class="${id}`, 'class="sc-'));
}

/** Plays once, and waits for the loading work behind it. Any press skips the show (not the loading). */
export class Splash {
  readonly el = h('div.splash', null, h('div.splash-in', null, splashMark(), h('div.splash-word', null, 'SCODE')));
  private done = false;
  private readonly began = performance.now();
  constructor(private readonly quick: boolean) { if (quick) this.el.classList.add('plain'); }
  skip(): void { this.done = true; }
  private over: () => void = () => {};
  /** Settles once the mark has played or been skipped. */
  readonly gone = new Promise<void>((ok) => { this.over = ok; });
  async finish(): Promise<void> {
    const len = this.quick ? 0 : 2600;
    while (!this.done && performance.now() - this.began < len) await new Promise((r) => setTimeout(r, 40));
    this.el.classList.add('out');
    setTimeout(() => this.el.remove(), 500); this.over();
  }
}
