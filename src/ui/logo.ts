import { h, svg } from './dom';

/**
 * The Corduroy wordmark: letters made of four groomed lines, like a fresh pass seen from above. Drawn for this game.
 * Each letter is the centre line of one pass; the lines come from a mask of ever thinner strokes.
 */
const LETTERS: [string, number][] = [
  ['M80 26A37 37 0 1 0 80 74', 94],                       // C
  ['M50 13A37 37 0 1 1 49.9 13', 104],                    // O
  ['M14 90V13H42A21 21 0 0 1 42 55H14M40 55L66 90', 86],  // R
  ['M14 13H34A37 37 0 0 1 34 87H14Z', 90],                // D
  ['M14 10V52A29 29 0 0 0 72 52V10', 92],                 // U
  ['M14 90V13H42A21 21 0 0 1 42 55H14M40 55L66 90', 86],  // R
  ['M50 13A37 37 0 1 1 49.9 13', 104],                    // O
  ['M8 10L39 52L70 10M39 50V90', 78],                     // Y
];
const PASSES = [[22, 1], [17, 0], [13.4, 1], [8.4, 0], [4.8, 1]] as const;
export const LOGO_WIDE = LETTERS.reduce((n, l) => n + l[1], 0);
let copies = 0;

/** grow: the lines are laid down from left to right as --done goes from 0 to 1. */
export function wordmark(grow = false): SVGElement {
  const id = `co${copies++}`;
  let x = 0;
  const line = LETTERS.map(([d, w], i) => { const s = `<path d="${d}" transform="translate(${x} 0)" pathLength="1" style="--i:${i}"/>`; x += w; return s; }).join('');
  const mask = PASSES.map(([w, on]) => `<g stroke="${on ? '#fff' : '#000'}" stroke-width="${w}">${line}</g>`).join('');
  return svg(`<svg viewBox="-4 -4 ${LOGO_WIDE + 4} 108" class="corduroy-logo${grow ? ' grow' : ''}" role="img" aria-label="Corduroy">
  <defs>
    <linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".52" stop-color="#fff3df"/><stop offset="1" stop-color="#ffc07a"/></linearGradient>
    <mask id="${id}m" maskUnits="userSpaceOnUse" x="-8" y="-8" width="${LOGO_WIDE + 16}" height="120"><g fill="none" stroke-linecap="butt" stroke-linejoin="round">${mask}</g></mask>
  </defs>
  ${grow ? `<g class="rough" fill="none" stroke="#8fa9d6" stroke-width="22" stroke-linejoin="round" opacity=".13">${line}</g>` : ''}
  <rect x="-8" y="-8" width="${LOGO_WIDE + 16}" height="120" fill="url(#${id}f)" mask="url(#${id}m)"/>
</svg>`);
}

/** The loading screen: the logo is groomed line by line as the real work gets done. Nothing here waits for show. */
export class Loading {
  private readonly status = h('p.load-say', { role: 'status' }, '');
  readonly el = h('div.loading', null, h('div.load-in', null, wordmark(true), this.status));
  private done = 0;
  /** part is how much of the work is finished, 0 to 1. It never goes back. */
  set(part: number, say?: string): void {
    this.done = Math.max(this.done, Math.min(1, part));
    this.el.style.setProperty('--done', this.done.toFixed(3));
    if (say !== undefined) this.status.textContent = say;
  }
  show(into: HTMLElement): void { this.el.classList.remove('out'); this.done = 0; this.set(0, ''); into.append(this.el); }
  hide(): void { this.el.classList.add('out'); setTimeout(() => { if (this.el.classList.contains('out')) this.el.remove(); }, 450); }
}
