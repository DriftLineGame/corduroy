import type { Preset } from '../render/quality';

export interface Settings {
  preset: Preset | null;
  dynamicRes: boolean;
  machines: number; ambience: number; interface: number;
  look: number; invertY: boolean; rumble: boolean;
  slowClock: boolean; textScale: number; reduceMotion: boolean;
  debug: boolean; shapes: boolean;
  music: number; steady: boolean;
  /** The warning beeps when a machine backs up. */
  beeper: boolean;
  /** The short film of the mountain before the title. */
  intro: boolean;
  /** Loudness of everything together. */
  master: number;
  /** How far a stick moves before it counts, how sharply steering answers (0 gentle, 1 quick), and how long a long press is. */
  dead: number; quick: number; hold: number; swapSticks: boolean; buzz: number;
  /** Camera: degrees added to every view, distance behind, and looking ahead again by itself. */
  wide: number; back: number; recentre: boolean;
  /** Picture: brightness, glow round lights, and the most frames a second (0 for no limit). */
  bright: number; glow: number; limit: number;
  /** Screen: solid panels, how many button hints, miles instead of kilometres, and the marker that points the way. */
  contrast: boolean; hints: string; miles: boolean; markers: boolean; /** Short hints when something goes wrong. */ tips: boolean;
  /** Minutes between autosaves. */
  autosave: number;
}
export const DEFAULTS: Settings = {
  preset: null, dynamicRes: true, machines: 0.8, ambience: 0.7, interface: 0.7, look: 1, invertY: false, rumble: true,
  slowClock: true, textScale: 1, reduceMotion: false, debug: false, shapes: false, music: 0.5, steady: true, beeper: true, intro: true,
  master: 1, dead: 0.12, quick: 0.5, hold: 0.32, swapSticks: false, buzz: 1, wide: 0, back: 1, recentre: true, bright: 1, glow: 1, limit: 0,
  contrast: false, hints: 'all', miles: false, markers: true, tips: true, autosave: 2,
};
const KEY = 'corduroy.settings';

export function parseSettings(raw: string | null): Settings {
  const out: Settings = { ...DEFAULTS };
  try {
    const o = JSON.parse(raw ?? '{}');
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
      const v = o?.[k];
      if (k === 'preset') { if (v === 'low' || v === 'medium' || v === 'high') out.preset = v; } else if (typeof v === typeof DEFAULTS[k] && (typeof v !== 'number' || Number.isFinite(v))) (out as any)[k] = v;
    }
  } catch { /* a broken settings entry just means defaults */ }
  return out;
}
export function loadSettings(): Settings {
  try { return parseSettings(localStorage.getItem(KEY)); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private browsing: settings last for this visit only */ }
}
