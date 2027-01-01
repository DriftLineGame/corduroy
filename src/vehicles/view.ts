import type { Group, Object3D } from 'three/webgpu';
import type { Machine } from '../sim/machines';
import type { Lamps } from './snowcatmodel';

export interface CamView { name: string; kind: 'chase' | 'cab' | 'tool' | 'orbit'; at?: [number, number, number]; yaw?: number; pitch?: number; fov?: number }
/** What the game needs from a machine's model. A replacement model only has to provide this. */
export interface MachineView {
  readonly root: Group;
  readonly lamps: Lamps;
  readonly views: CamView[];
  /** How far the driver's head moves up and forward to watch the blade, metres. */
  readonly lean: [number, number];
  /** Chase camera: how far behind, how high it looks, how steeply down, and how far behind the middle of the machine it aims. */
  readonly chase: { dist: number; up: number; tip?: number; back?: number };
  /** How much the cab shakes. */
  readonly rough: number;
  wipers: boolean;
  /** Where the exhaust comes out, metres in the machine's own space. */
  readonly stack: [number, number, number];
  find(name: string): Object3D;
  /** Match the simulation. ground is the bare ground height under the blade, so it never shows below it. */
  sync(m: Machine, dt: number, ground: number): void;
}
