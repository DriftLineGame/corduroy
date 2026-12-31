import * as THREE from 'three/webgpu';

/** How often this browser tab has restarted the game to get its graphics back. */
const COUNT = 'corduroy.mends';

/**
 * Watches the graphics chip. When it fails to build a shader, everything using that shader silently vanishes,
 * for instance the whole snow surface. Here the shader is built again, and if that does not help the game restarts itself.
 */
export class Guard {
  private readonly tries = new Map<number, number>();
  private done = false;

  constructor(renderer: THREE.WebGPURenderer, private readonly scene: () => THREE.Scene | undefined, private readonly restart: (why: string) => void) {
    THREE.setConsoleFunction((type, message, ...rest) => {
      console[type === 'log' ? 'info' : type](message, ...rest);
      if (type !== 'error') return;
      const m = /pipeline creation failed \(renderPipeline_.*_(\d+)\)/.exec(String(message));
      if (m) this.rebuild(Number(m[1]));
      else if (/Out ?Of ?Memory/i.test(String(message))) this.fail('Graphics memory ran out');
    });
    const lost = renderer.onDeviceLost;
    renderer.onDeviceLost = (info: any) => { lost.call(renderer, info); this.fail('The graphics chip was reset'); };
  }

  /** True once this tab has restarted twice for WebGPU: use WebGL 2, which takes a different path through the driver. */
  static get fallback(): boolean { return Number(sessionStorage.getItem(COUNT)) >= 2; }

  private rebuild(id: number): void {
    const n = (this.tries.get(id) ?? 0) + 1;
    this.tries.set(id, n);
    if (n > 3) return this.fail('A shader would not start');
    // disposing only drops the compiled shader; the next frame builds it again
    setTimeout(() => this.scene()?.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat()) if (m.id === id) { console.info(`Building shader ${id} again, try ${n}`); m.dispose(); }
    }), 60 * n);
  }

  private fail(why: string): void {
    if (this.done) return;
    this.done = true;
    const n = Number(sessionStorage.getItem(COUNT)) + 1;
    if (n > 3) { console.error(`${why}, and restarting did not help`); return; }
    sessionStorage.setItem(COUNT, String(n));
    console.info(`${why}, restarting (${n})`);
    this.restart(why);
  }
}
