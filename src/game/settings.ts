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
}
export const DEFAULTS: Settings = {
  preset: null, dynamicRes: true, machines: 0.8, ambience: 0.7, interface: 0.7, look: 1, invertY: false, rumble: true,
  slowClock: true, textScale: 1, reduceMotion: false, debug: false, shapes: false, music: 0.5, steady: true, beeper: true, intro: true,
};
const KEY = 'corduroy.settings';

export function parseSettings(raw: string | null): Settings {
  const out: Settings = { ...DEFAULTS };
  try {
    const o = JSON.parse(raw ?? '{}');
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
      const v = o?.[k];
      if (k === 'preset') { if (v === 'low' || v === 'medium' || v === 'high') out.preset = v; } else if (typeof v === typeof DEFAULTS[k]) (out as any)[k] = v;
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
