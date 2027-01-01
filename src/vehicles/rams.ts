import * as THREE from 'three/webgpu';

interface Ram { barrel: THREE.Object3D; rod: THREE.Object3D; /** What carries each eye, and where on it. */ on: [THREE.Object3D, THREE.Object3D]; at: [THREE.Vector3, THREE.Vector3]; rest: THREE.Vector3 }
const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), I = new THREE.Matrix4(), M = new THREE.Matrix4();

/** Hydraulic cylinders that really push: the model's hydN_a (barrel) and hydN_b (rod) always point at each other. */
export class Rams {
  private readonly all: Ram[] = [];
  constructor(private readonly body: THREE.Object3D, node: Map<string, THREE.Object3D>) {
    body.updateWorldMatrix(true, true);
    for (let i = 0; node.has(`hyd${i}_a`); i++) {
      const barrel = node.get(`hyd${i}_a`)!, rod = node.get(`hyd${i}_b`)!, on: Ram['on'] = [barrel.parent!, rod.parent!];
      const at: Ram['at'] = [barrel.position.clone(), rod.position.clone()];
      // both halves then live on the body, so one sum places them
      for (const o of [barrel, rod]) body.attach(o);
      this.all.push({ barrel, rod, on, at, rest: rod.position.clone().sub(barrel.position).normalize() });
    }
  }
  hide(): void { for (const r of this.all) r.barrel.visible = r.rod.visible = false; }
  get count(): number { return this.all.length; }
  /** After the arms have moved. */
  update(): void {
    if (!this.all.length) return;
    this.body.updateWorldMatrix(false, true); I.copy(this.body.matrixWorld).invert();
    for (const r of this.all) {
      A.copy(r.at[0]).applyMatrix4(M.multiplyMatrices(I, r.on[0].matrixWorld)); B.copy(r.at[1]).applyMatrix4(M.multiplyMatrices(I, r.on[1].matrixWorld));
      r.barrel.position.copy(A); r.rod.position.copy(B);
      r.barrel.quaternion.setFromUnitVectors(r.rest, D.copy(B).sub(A).normalize()); r.rod.quaternion.copy(r.barrel.quaternion);
    }
  }
}

/** A springy aerial: leans against every jolt of its mount, then swings back a few times. */
export class Whip {
  private x = 0; private z = 0; private vx = 0; private vz = 0;
  private readonly last = new THREE.Vector3(); private readonly vel = new THREE.Vector3(); private seen = false;
  constructor(private readonly o: THREE.Object3D | undefined, private readonly root: THREE.Object3D, private readonly soft = 1) {}
  update(dt: number, shake: number): void {
    const o = this.o; if (!o || dt <= 0) return;
    A.copy(o.position).applyMatrix4(this.root.matrixWorld);
    B.copy(A).sub(this.last).divideScalar(dt); D.copy(B).sub(this.vel); this.last.copy(A); this.vel.copy(B);
    if (!this.seen || D.lengthSq() > 400) { this.seen = true; return; } // placed somewhere new, not driven there
    // the push felt at the mount, in the machine's own directions, and a little wind from driving
    M.copy(this.root.matrixWorld).setPosition(0, 0, 0); D.multiplyScalar(0.055 * this.soft).addScaledVector(B, 0.02 * this.soft); D.applyMatrix4(I.copy(M).invert()); D.divideScalar(this.root.scale.x || 1);
    const n = Math.min(4, Math.ceil(dt / 0.016)), h = dt / n;
    this.vx += D.x * 2.4 + (Math.random() - 0.5) * shake; this.vz += D.z * 2.4 + (Math.random() - 0.5) * shake;
    for (let i = 0; i < n; i++) {
      this.vx += (-this.x * 190 - this.vx * 3.2) * h; this.vz += (-this.z * 190 - this.vz * 3.2) * h;
      this.x += this.vx * h; this.z += this.vz * h;
    }
    this.x = Math.max(-0.5, Math.min(0.5, this.x)); this.z = Math.max(-0.5, Math.min(0.5, this.z));
    o.rotation.set(-this.z, 0, this.x);
  }
}
