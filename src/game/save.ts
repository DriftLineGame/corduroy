import type { MachineId, MachineState } from '../sim/machines';
import type { PersonId, PersonState } from '../sim/skier';
import type { Speed } from './clock';
import { GIFT, giftSled, STARTER } from '../resort/resort';
import { newTrailer } from '../sim/trailer';

/**
 * A save is a small JSON header plus named binary blocks, gzipped.
 * Raise VERSION and add a step to MIGRATE whenever the shape changes. Never edit an old step.
 */
export const VERSION = 8;
export const SLOTS = ['1', '2', '3', '4', '5'] as const;
export type SlotId = (typeof SLOTS)[number] | 'auto';

export interface Header {
  format: 'corduroy';
  version: number;
  name: string;
  /** The slot this game normally saves to. */
  slot: SlotId;
  /** Real-world time of saving, milliseconds. */
  saved: number;
  playSeconds: number;
  day: number;
  hour: number;
  speed: Speed;
  /** Money and stars are carried from the start so later chunks can fill them in. */
  cash: number;
  stars: number;
  /** Fly-camera position and direction: x, y, z, yaw, pitch. */
  camera: number[];
  current: MachineId | PersonId | 'fly';
  machines: MachineState[];
  /** Runs whose brush has been cleared, as a bit mask. */
  cleared: number;
  groomed: Record<string, { percent: number; grade: string }>;
  /** The to-do list: finished jobs, and the one the player picked. */
  jobs: { done: string[]; picked: string };
  /** Where each person waits, their views, and the best trick and run times. */
  riders: { people: PersonState[]; best: { trick: string; points: number; runs: Record<string, number> } };
  /** The business: weather, money, machines, guests, crew and history. Null in saves from before version 4. */
  resort: any;
}
export interface SaveData { head: Header; blocks: Record<string, Uint8Array> }
export interface SlotInfo { id: SlotId; head: Header; thumb: string }

export type Raw = { head: any; blocks: Record<string, Uint8Array> };
/** Step n turns a version n save into version n + 1. */
export const MIGRATE: Record<number, (s: Raw) => Raw> = {
  // up to v13.0 snowmobiles were only bought or rented. Every mountain has its own now.
  7: (s) => {
    const r = s.head.resort?.s;
    if (r?.rigs) for (const at of ['home', 'peak'] as const) {
      if ((at === 'peak' && !r.peak) || r.rigs.some((o: { uid: string }) => o.uid === GIFT[at].uid)) continue;
      const m = giftSled(at), busy = [...r.rigs, ...(s.head.machines ?? []).map((o: { p?: number[] }) => ({ x: o.p?.[0], z: o.p?.[2] }))];
      // beside the garage, wherever nothing else is parked
      if (at === 'home') for (const [x, z] of [[m.x, m.z], [14.4, 213], [43.6, 202.5], [52.6, 202], [14.4, 202]]) if (!busy.some((o) => Math.hypot(o.x - x, o.z - z) < 5)) { m.x = x; m.z = z; break; }
      r.rigs.push(m);
    }
    return { head: { ...s.head, version: 8 }, blocks: s.blocks };
  },
  // up to v12 a resort began with one snow gun and no trailer. Everyone has three guns and a trailer now.
  6: (s) => {
    const r = s.head.resort?.s;
    if (r?.guns && r.hydrants) {
      for (const [i, g] of STARTER.guns.entries()) if (i && !r.guns.some((o: { uid: string }) => o.uid === g.uid)) { r.guns.push({ ...g }); r.hydrants.push([...STARTER.hydrants[i]]); }
    }
    if (r) r.trailer ??= newTrailer();
    return { head: { ...s.head, version: 7 }, blocks: s.blocks };
  },
  // v3 saves had no business. It starts fresh on the same day, with the mountain as it was left.
  5: (s) => ({ head: { ...s.head, version: 6, resort: null }, blocks: s.blocks }),
  // v2.5 to 2.9 saves had machines only. The three people start in their usual places.
  4: (s) => ({ head: { ...s.head, version: 5, riders: { people: [], best: { trick: '', points: 0, runs: {} } } }, blocks: s.blocks }),
  // v2.2 to 2.4 saves had no to-do list. Anyone who has groomed already knows the first three jobs.
  3: (s) => ({ head: { ...s.head, version: 4, jobs: { done: (s.head.groomed?.green?.percent ?? 0) > 15 ? ['drive', 'tools', 'pass'] : [], picked: '' } }, blocks: s.blocks }),
  // v2.0 and 2.1 saves had no close-up snow. The run and lot keep their depth and grade; ruts and piles start clean.
  2: (s) => ({ head: { ...s.head, version: 3 }, blocks: s.blocks }),
  // v1.0 saves had a camera and a clock and nothing else. Machines and snow start fresh.
  1: (s) => ({ head: { ...s.head, version: 2, slot: s.head.slot ?? '1', current: 'cat', machines: [], cleared: 0, groomed: {} }, blocks: s.blocks }),
};

export function migrate(s: Raw): SaveData {
  if (s.head?.format !== 'corduroy') throw new Error('This file is not a Corduroy save.');
  if (typeof s.head.version !== 'number' || s.head.version < 1) throw new Error('This save is damaged.');
  if (s.head.version > VERSION) throw new Error('This save is from a newer version of Corduroy. Update the game, then try again.');
  while (s.head.version < VERSION) {
    const from = s.head.version, step = MIGRATE[from];
    if (!step) throw new Error(`No way to update a version ${from} save.`);
    s = step(s);
    if (s.head.version !== from + 1) throw new Error(`Updating from version ${from} went wrong.`);
  }
  return s as SaveData;
}

const MAGIC = 0x59445243; // "CRDY"
async function pipe(b: Uint8Array, t: GenericTransformStream): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([b as BlobPart]).stream().pipeThrough(t as any)).arrayBuffer());
}

/** Pack to one file: magic, header length, header, then a gzipped body. */
export async function encode(s: Raw): Promise<Uint8Array> {
  const names = Object.keys(s.blocks);
  const table = names.map((n) => [n, s.blocks[n].length]);
  let total = 0;
  for (const n of names) total += s.blocks[n].length;
  const body = new Uint8Array(total);
  let o = 0;
  for (const n of names) { body.set(s.blocks[n], o); o += s.blocks[n].length; }
  const zip = await pipe(body, new CompressionStream('gzip'));
  const head = new TextEncoder().encode(JSON.stringify({ head: s.head, table }));
  const out = new Uint8Array(12 + head.length + zip.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, MAGIC, true);
  v.setUint32(4, head.length, true);
  v.setUint32(8, zip.length, true);
  out.set(head, 12);
  out.set(zip, 12 + head.length);
  return out;
}

export async function decode(b: Uint8Array): Promise<SaveData> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 12 || v.getUint32(0, true) !== MAGIC) throw new Error('This file is not a Corduroy save.');
  const hl = v.getUint32(4, true), zl = v.getUint32(8, true);
  if (b.length !== 12 + hl + zl) throw new Error('This save file is cut short. Copy it again and retry.');
  const { head, table } = JSON.parse(new TextDecoder().decode(b.subarray(12, 12 + hl)));
  const body = await pipe(b.subarray(12 + hl), new DecompressionStream('gzip'));
  const blocks: Record<string, Uint8Array> = {};
  let o = 0;
  for (const [n, len] of table as [string, number][]) { blocks[n] = body.slice(o, o + len); o += len; }
  if (o !== body.length) throw new Error('This save is damaged.');
  return migrate({ head, blocks });
}

let packer: Worker | null | undefined;
let jobs = 0;
/** encode(), off the main thread. Falls back to doing it here if workers are unavailable. The blocks are copied across. */
export async function encodeAway(s: Raw): Promise<Uint8Array> {
  if (packer === undefined) { try { packer = new Worker(new URL('./pack.worker.ts', import.meta.url), { type: 'module' }); } catch { packer = null; } }
  const w = packer;
  if (!w) return encode(s);
  const n = ++jobs;
  return new Promise((ok, no) => {
    const done = () => { w.removeEventListener('message', msg); w.removeEventListener('error', err); };
    const msg = (e: MessageEvent) => { if (e.data.n !== n) return; done(); e.data.error ? no(new Error(e.data.error)) : ok(e.data.data); };
    // the script itself failed to load: the blocks were copied, so they can still be packed here
    const err = () => { done(); packer = null; encode(s).then(ok, no); };
    w.addEventListener('message', msg); w.addEventListener('error', err);
    w.postMessage({ n, raw: s });
  });
}

// ---------------------------------------------------------------- storage
interface Row { id: SlotId; head: Header; thumb: string; data: Uint8Array }
let dbp: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('corduroy', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('saves', { keyPath: 'id' });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = undefined; no(new Error('This browser is not letting the game store saves.')); };
  }));
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('saves', mode), r = fn(t.objectStore('saves'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no(t.error ?? new Error('Saving failed.'));
  });
}
export const store = {
  async put(id: SlotId, s: SaveData, thumb: string): Promise<void> {
    const data = await encodeAway(s);
    await run('readwrite', (o) => o.put({ id, head: s.head, thumb, data } satisfies Row));
    navigator.storage?.persist?.().catch(() => {});
  },
  async get(id: SlotId): Promise<SaveData | null> {
    const r = (await run('readonly', (o) => o.get(id))) as Row | undefined;
    return r ? decode(r.data) : null;
  },
  async list(): Promise<SlotInfo[]> {
    const rows = (await run('readonly', (o) => o.getAll())) as Row[];
    return rows.map(({ id, head, thumb }) => ({ id, head, thumb }));
  },
  async file(id: SlotId): Promise<Uint8Array | null> {
    return ((await run('readonly', (o) => o.get(id))) as Row | undefined)?.data ?? null;
  },
  async remove(id: SlotId): Promise<void> { await run('readwrite', (o) => o.delete(id)); },
};
