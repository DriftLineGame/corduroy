import * as THREE from 'three/webgpu';
import { If } from 'three/tsl';

/**
 * Lamps that are switched off cost nothing. Every lamp is part of every shader, so that switching one on
 * never builds a shader again; without this, seven dark lamps are still worked out for every pixel in full daylight.
 */
const skip = (Base: any) => class extends Base {
  static get type() { return Base.type; }
  setup(builder: any): any {
    const c = this.baseColorNode || this.colorNode;
    If(c.r.greaterThan(0), () => { super.setup(builder); });
  }
};
(THREE.SpotLight as any).registerNode(skip((THREE as any).SpotLightNode));
(THREE.PointLight as any).registerNode(skip((THREE as any).PointLightNode));
