/** Recorded machine sounds. Made by tools/sound/build.py; authors are in CREDITS.md. */
export const LOOPS = [
  'cat-idle', 'cat-load', 'cat-high', 'cat-tracks', 'cat-hydraulic', 'cat-tiller',
  'truck-idle', 'truck-load', 'truck-high', 'truck-tires', 'truck-pump', 'snow-scrape', 'snow-spray', 'ski-glide', 'ski-carve',
] as const;
export type LoopName = (typeof LOOPS)[number];

/** Each file repeats its own ends for this many seconds, so the gaps MP3 adds there are never played. */
export const PAD = 0.2;

const files = new Map<LoopName, Promise<ArrayBuffer>>();
const file = (n: LoopName) => {
  let p = files.get(n);
  if (!p) files.set(n, (p = fetch(`${import.meta.env.BASE_URL}audio/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r.arrayBuffer(); })));
  return p;
};
/** Single footsteps, eight to a file, one every half second. */
export const STEPS = ['steps-firm', 'steps-soft'] as const;
export const STEP_SLOT = 0.5;
export async function loadSteps(ctx: BaseAudioContext): Promise<AudioBuffer[]> {
  return Promise.all(STEPS.map(async (n) => ctx.decodeAudioData(await (await fetch(`${import.meta.env.BASE_URL}audio/${n}.mp3`)).arrayBuffer())));
}
/** Start the downloads early, so the first drive is not silent. */
export function fetchLoops(): void { for (const n of LOOPS) file(n).catch(() => files.delete(n)); }

/** One recording, looping from the start and silent until its gain is raised. */
export class Loop {
  readonly gain: GainNode;
  readonly rate: AudioParam | null = null;
  constructor(ctx: BaseAudioContext, buffer: AudioBuffer, to: AudioNode) {
    this.gain = ctx.createGain(); this.gain.gain.value = 0; this.gain.connect(to);
    const b = ctx.createBufferSource();
    b.buffer = buffer; b.loop = true; b.loopStart = PAD / 2; b.loopEnd = PAD / 2 + length(buffer);
    b.connect(this.gain); b.start(0, PAD / 2 + 0.01);
    this.rate = b.playbackRate;
  }
}
/** The exact repeat: decoders add a little silence at the ends, so measure it where the two copies line up. */
function length(b: AudioBuffer): number {
  const d = b.getChannelData(0), r = b.sampleRate, from = Math.round(PAD * 0.5 * r), n = Math.round(0.04 * r), guess = Math.round((b.duration - 2 * PAD) * r);
  let best = -Infinity, at = guess;
  for (let k = Math.max(1, guess - Math.round(0.09 * r)); k <= guess + 40 && from + k + n < d.length; k++) {
    let s = 0, e = 1e-9;
    for (let i = 0; i < n; i += 2) { const y = d[from + k + i]; s += d[from + i] * y; e += y * y; }
    s /= Math.sqrt(e);
    if (s > best) { best = s; at = k; }
  }
  return at / r;
}
export async function loadLoops(ctx: BaseAudioContext): Promise<Map<LoopName, AudioBuffer>> {
  const all = await Promise.allSettled(LOOPS.map(async (n) => [n, await ctx.decodeAudioData((await file(n)).slice(0))] as const));
  const out = new Map<LoopName, AudioBuffer>();
  for (const a of all) if (a.status === 'fulfilled') out.set(...a.value); else console.warn('A sound is missing:', a.reason);
  return out;
}
