import * as THREE from 'three/webgpu';
import type { Quality } from '../render/quality';
import type { MachineView } from './view';

const WARM = 0xffe2b8;
// part, direction, strength, cone, tilt down. They fade slower than real lamps, or the plow and blade right in front burn out
const SPOTS = [['light_head', 1, 38, 0.62, 0.07], ['light_rear', -1, 17, 1.0, 0.36], ['light_work', 1, 28, 0.85, 0.22]] as const;

/**
 * One set of real lamps that moves to whichever machine is being driven. The lights always exist,
 * so turning them on never makes the browser rebuild every shader.
 */
export class LampRig {
  private readonly spots: THREE.SpotLight[] = [];
  private readonly dome = new THREE.PointLight(0xffb870, 0, 4, 2);
  private on = false;
  private worn = false;

  constructor(q: Quality) {
    for (const [i, [, , , angle]] of SPOTS.entries()) {
      const l = new THREE.SpotLight(WARM, 0, 160, angle, 0.7, 1);
      if (i < q.lampShadows) {
        l.castShadow = true;
        l.shadow.camera.layers.enable(2);
        l.shadow.mapSize.setScalar(q.preset === 'high' ? 1024 : 768);
        l.shadow.camera.near = 0.6;
        l.shadow.bias = -0.002;
        l.shadow.normalBias = 0.04;
        l.shadow.autoUpdate = false;
      }
      this.spots.push(l);
    }
  }

  attach(v: MachineView): void {
    SPOTS.forEach(([part, dir, , , down], i) => {
      const l = this.spots[i];
      l.position.set(0, 0.05, dir * 0.12);
      l.target.position.set(0, -down * 10, dir * 10);
      v.find(part).add(l, l.target);
    });
    const cab = v.views.find((c) => c.kind === 'cab')!.at!;
    this.dome.position.set(0, cab[1] + 0.3, cab[2] + 0.05);
    v.root.add(this.dome);
  }

  /** A headlamp for someone on foot or on snow. The other lamps stay behind, dark. */
  wear(g: THREE.Object3D): void {
    const l = this.spots[0];
    l.position.set(0, 0.45, 0.75);
    l.target.position.set(0, -1.9, 10);
    g.add(l, l.target);
  }

  set(on: boolean, worn = false): void {
    if (on === this.on && worn === this.worn) return;
    this.on = on; this.worn = worn;
    SPOTS.forEach(([, , power], i) => {
      const l = this.spots[i];
      l.intensity = !on ? 0 : worn ? (i ? 0 : 22) : power;
      l.shadow.autoUpdate = on;
      l.shadow.needsUpdate = true;
    });
    this.dome.intensity = on ? 1.1 : 0;
  }
}

export function glow(v: MachineView, on: boolean): void {
  for (const k of ['head', 'work', 'tail', 'beacon', 'dash'] as const) v.lamps[k].on.value = on ? 1 : 0;
}
