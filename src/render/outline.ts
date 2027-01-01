/** Heights, 0 to 1, at which a tree card has its corners. */
export const ROWS = [0, 0.2, 0.5, 1];
/** Room left round the outline for the softer, smaller copies of the picture used far away. */
const EDGE = 0.07;

/**
 * How wide a card must be at each of ROWS to hold every picture of one kind of tree, 0 to 1 of the full card.
 * far(y) is the furthest painted point from the middle at height y. Between rows the edge is a straight line.
 */
export function fit(far: ArrayLike<number>): number[] {
  const n = far.length, w = ROWS.map(() => 0);
  const at = (y: number) => { let k = 0; while (k < ROWS.length - 2 && y > ROWS[k + 1]) k++; const u = (y - ROWS[k]) / (ROWS[k + 1] - ROWS[k]); return [k, u] as const; };
  for (let pass = 0; pass < 60; pass++) {
    let worst = 0, k = 0, u = 0;
    for (let i = 0; i < n; i++) {
      if (!far[i]) continue;
      const [a, b] = at((i + 0.5) / n), need = far[i] + EDGE - (w[a] * (1 - b) + w[a + 1] * b);
      if (need > worst) { worst = need; k = a; u = b; }
    }
    if (worst < 1e-4) break;
    // lift the two corners round the worst spot just enough, the closer one more
    const s = worst / ((1 - u) * (1 - u) + u * u);
    w[k] += s * (1 - u); w[k + 1] += s * u;
  }
  return w.map((v) => Math.min(1, v));
}

/** Outlines of every kind on a sheet of cards: one kind to a row, its views side by side. */
export function outlines(img: CanvasImageSource, kinds: number, views: number): number[][] {
  const cw = 48, ch = 96, c = document.createElement('canvas');
  c.width = cw * views; c.height = ch * kinds;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  return Array.from({ length: kinds }, (_, k) => {
    const far = new Float32Array(ch);
    for (let y = 0; y < ch; y++) for (let i = 0; i < c.width; i++) if (d[((k * ch + ch - 1 - y) * c.width + i) * 4 + 3] > 4) far[y] = Math.max(far[y], (Math.abs((i % cw) + 0.5 - cw / 2) + 0.5) / (cw / 2));
    return fit(far);
  });
}
