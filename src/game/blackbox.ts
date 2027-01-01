/** Notes what the game is doing, so a crash can be explained and undone after the browser closes the page. */
const KEY = 'corduroy.flight', PAST = 'corduroy.crashes';
export interface Crash { at: number; version: string; preset: string; doing: string; minutes: number; error: string; pixels: string }
interface Note extends Crash { live: boolean }

const read = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') ?? d; } catch { return d; } };
const write = (k: string, v: unknown): void => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private browsing */ } };

/** What went wrong and in which functions, short enough to read off a screenshot. */
export function faultText(e: unknown): string {
  const at: string[] = [];
  // Safari writes name@file, other browsers write "at name (file)"
  for (const l of String((e as Error)?.stack ?? '').split('\n').slice(0, 24)) { const n = (/^\s*at (?:async )?(?:\w+\.)*([\w$]+) \(/.exec(l) ?? /^\s*([\w$]+)@/.exec(l))?.[1]; if (n && !at.includes(n)) at.push(n); }
  const say = String((e as Error)?.message ?? e).replace(/\.+$/, '').slice(0, 110);
  return at.length ? `${say}, in ${at.slice(0, 5).join(' < ')}` : say;
}

export class BlackBox {
  private note: Note | null = null;
  private wait = 0;
  error = '';

  /** The last session, if it ended without the page being closed or left. Call once at the start. */
  static landed(): Crash | null {
    const n = read<Note | null>(KEY, null);
    write(KEY, null);
    if (!n?.live) return null;
    const c: Crash = { at: n.at, version: n.version, preset: n.preset, doing: n.doing, minutes: n.minutes, error: n.error, pixels: n.pixels };
    write(PAST, [c, ...BlackBox.past()].slice(0, 5));
    return c;
  }
  static past(): Crash[] { return read<Crash[]>(PAST, []); }
  static text(c: Crash): string {
    return `${new Date(c.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}: v${c.version}, ${c.preset} graphics at ${c.pixels}, ${c.doing}, after ${c.minutes} min${c.error ? `. ${c.error}` : ''}`;
  }

  constructor() {
    addEventListener('error', (e) => { this.error = String(e.message).slice(0, 160); });
    addEventListener('unhandledrejection', (e) => { this.error = String((e.reason as Error)?.message ?? e.reason).slice(0, 160); });
    // leaving the page, or a tablet clearing pages in the background, is not a crash
    addEventListener('pagehide', () => this.close());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.close(); else this.wait = 0; });
  }
  tick(dt: number, make: () => Omit<Crash, 'at' | 'error' | 'version'>): void {
    if ((this.wait -= dt) > 0) return;
    this.wait = 4;
    this.note = { ...make(), at: Date.now(), version: __VERSION__, error: this.error, live: true };
    write(KEY, this.note);
  }
  close(): void { if (this.note) { this.note = null; write(KEY, null); } }
}
