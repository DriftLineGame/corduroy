import * as THREE from 'three/webgpu';

/** How often each shadow map is drawn again, in frames, and how far the view may move or turn before it cannot wait. Nearest first. */
const PLAN = [{ every: 1, move: 0, turn: 0 }, { every: 2, move: 1.2, turn: 0.03 }, { every: 3, move: 3.5, turn: 0.055 }];

/**
 * The sun's shadows come in rings: sharp close by, softer far away. Drawing every ring on every frame was the most expensive part
 * of the picture. Distant shadows hardly change from one frame to the next, so those rings take turns, unless the view swings round.
 * A ring keeps the place it was drawn from until it is drawn again, so a shadow never slides over the snow.
 */
export class ShadowTurns {
  private frame = 0;
  private readonly seen: { p: THREE.Vector3; d: THREE.Vector3 }[] = PLAN.map(() => ({ p: new THREE.Vector3(1e9, 0, 0), d: new THREE.Vector3() }));
  private readonly d = new THREE.Vector3();
  /** Rings drawn on the last frame. */
  drawn = 0;

  constructor(private readonly node: { lights: { shadow: { autoUpdate: boolean; needsUpdate: boolean } }[] }) {}

  /** Draw them all on the next frame: the light or the scene jumped. */
  all(): void { for (const s of this.seen) s.p.set(1e9, 0, 0); }

  update(camera: THREE.Camera): void {
    this.frame++; this.drawn = 0;
    camera.getWorldDirection(this.d);
    for (const [k, l] of this.node.lights.entries()) {
      const P = PLAN[Math.min(k, PLAN.length - 1)], s = this.seen[k];
      const due = P.every === 1 || (this.frame + k) % P.every === 0 || s.p.distanceToSquared(camera.position) > P.move * P.move || s.d.dot(this.d) < Math.cos(P.turn);
      l.shadow.autoUpdate = false;
      if (!due) continue;
      l.shadow.needsUpdate = true; this.drawn++;
      s.p.copy(camera.position); s.d.copy(this.d);
    }
  }
}
