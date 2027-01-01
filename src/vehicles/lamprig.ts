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
  private readonly dome = new THREE.PointLight(0xffb870, 0, 2.5, 2);
  private on = false;
  private worn = false;
  /**
   * The lamps stay in one place in the scene and are carried along by hand. Hanging them on the machine instead
   * changes the order of the scene's lights, and then every shader in the picture is built again at each swap.
   */
  readonly group = new THREE.Group();
  private readonly holders: THREE.Object3D[] = [];
  private readonly home: THREE.Vector3[] = [];
  private readonly aim: THREE.Vector3[] = [];
  private cab: THREE.Object3D | null = null;
  /** Looking out from the driver's seat. */
  inside = false;
  private readonly seat = new THREE.Vector3();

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
      this.spots.push(l); this.home.push(new THREE.Vector3()); this.aim.push(new THREE.Vector3()); this.group.add(l, l.target);
    }
    this.group.add(this.dome);
  }

  attach(v: MachineView): void {
    SPOTS.forEach(([part, dir, , , down], i) => {
      this.home[i].set(0, 0.05, dir * 0.12);
      this.aim[i].set(0, -down * 10, dir * 10);
      this.holders[i] = v.find(part);
    });
    const cab = v.views.find((c) => c.kind === 'cab')!.at!;
    this.seat.set(0, cab[1] + 0.3, cab[2] + 0.05);
    this.cab = v.root;
    this.follow();
  }
  /** Bring the lamps to where their holders are now. */
  follow(): void {
    this.holders.forEach((h, i) => {
      if (!this.on && i) return;
      const l = this.spots[i];
      h.updateWorldMatrix(true, false);
      l.position.copy(this.home[i]).applyMatrix4(h.matrixWorld); l.target.position.copy(this.aim[i]).applyMatrix4(h.matrixWorld);
    });
    // from outside the cab is a warm box of light; the driver keeps it low to see out
    this.dome.intensity += ((this.on ? (this.inside ? 0.9 : 4.8) : 0) - this.dome.intensity) * 0.15;
    if (this.cab) this.dome.position.copy(this.seat).applyMatrix4(this.cab.matrixWorld);
  }

  /** A headlamp for someone on foot or on snow. The other lamps stay behind, dark. */
  wear(g: THREE.Object3D): void {
    this.home[0].set(0, 0.45, 0.75);
    this.aim[0].set(0, -1.9, 10);
    this.holders[0] = g;
    this.follow();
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
    if (!on || worn) this.dome.intensity = 0;
  }
}

export function glow(v: MachineView, on: boolean): void {
  for (const k of ['head', 'work', 'tail', 'beacon', 'dash'] as const) { const u = v.lamps[k].on; if (on ? u.value === 0 || k !== 'beacon' : true) u.value = on ? 1 : 0; }
}
