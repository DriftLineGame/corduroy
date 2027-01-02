import * as THREE from 'three/webgpu';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { packNormalToRGB, sample, unpackRGBToNormal } from 'three/tsl';
import { dof } from 'three/examples/jsm/tsl/display/DepthOfFieldNode.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { fxaa } from 'three/examples/jsm/tsl/display/FXAANode.js';
import { TSL } from './tsl';
import type { Quality } from './quality';

const { Fn, float, luminance, mix, mrt, normalView, output, pass, renderOutput, screenUV, smoothstep, uniform, vec3, vec4, max, interleavedGradientNoise, screenCoordinate } = TSL;

/** Scene render, ambient occlusion, bloom, tone mapping and a light colour grade. */
export class Pipeline {
  private readonly rp: any; private readonly pass: any;
  /** What is drawn: the mountain, or a room. */
  set scene(s: THREE.Scene) { this.pass.scene = s; }
  readonly fade = uniform(0);
  readonly flash = uniform(0);
  /** Frost and snow on the windscreen, for cab view. */
  readonly vignette = uniform(0.24);
  private glowing: any = null;
  /** Glow round bright lights, 1 as it was made. */
  set glow(v: number) { if (this.glowing) this.glowing.strength.value = 0.16 * v; }

  private readonly sharp: any; private soft: any = null; private lens: any = null;
  private readonly far = uniform(10); private readonly range = uniform(6); private readonly blur = uniform(2.2);
  /** Camera lens focus for photographs, metres away. 0 is everything sharp, and frees what the blur needs. */
  focus(m: number): void {
    if (m > 0) { this.far.value = m; this.range.value = Math.max(1.5, m * 0.9); }
    if (m > 0 === !!this.lens) return;
    if (m > 0) { const l = this.make(); this.lens = l.lens; this.soft = l.out; } else { this.lens.dispose(); this.lens = this.soft = null; }
    this.rp.outputNode = this.soft ?? this.sharp; this.rp.needsUpdate = true;
  }
  private readonly make: () => { lens: any; out: any };

  constructor(readonly renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, q: Quality) {
    renderer.toneMapping = THREE.AgXToneMapping;
    const rp = (this.rp = new (THREE as any).RenderPipeline(renderer));
    rp.outputColorTransform = false;
    const sp: any = this.pass = pass(scene, camera, { samples: q.msaa ? 4 : 0 } as any);
    let c: any;
    if (q.gtao) {
      // see-through materials blend into the normals like they do into the colour, so spray and glass leave no trace
      const targets: any = mrt({ output, normal: packNormalToRGB(normalView) });
      targets.setBlendMode('normal', new (THREE as any).BlendMode((THREE as any).MaterialBlending));
      sp.setMRT(targets);
      // one byte per part of a normal is plenty here, and halves the second biggest thing in graphics memory
      const flat = sp.getTexture('normal'); flat.type = THREE.UnsignedByteType; flat.format = THREE.RGBAFormat;
      const depth = sp.getTextureNode('depth'), packedNor = sp.getTextureNode('normal'), nor: any = sample((at: any) => unpackRGBToNormal(packedNor.sample(at)));
      const a: any = ao(depth, nor, camera as any);
      a.resolutionScale = 0.5;
      a.samples.value = q.aoSamples;
      a.radius.value = 0.7;
      a.thickness.value = 1.2;
      a.scale.value = 1.15;
      const col = sp.getTextureNode('output');
      const occ = a.getTextureNode().sample(screenUV).r;
      // direct sun is brighter than ambient, so let bright pixels keep more of their light
      const keep = smoothstep(0.35, 1.5, luminance(col.rgb));
      c = col.rgb.mul(mix(mix(vec3(0.42, 0.50, 0.66), vec3(1), occ), vec3(1), keep.mul(0.7)));
    } else c = sp.getTextureNode('output').rgb;
    if (q.bloom) { const b = (this.glowing = bloom(vec4(c, 1) as any, 0.16, 0.55, 1.15) as any); c = c.add(b.rgb); }
    const grade = (c: any) => Fn(() => {
      const t = renderOutput(vec4(max(c, 0), 1), THREE.AgXToneMapping, THREE.SRGBColorSpace).rgb.toVar();
      // AgX is gentle; bring back some contrast and colour without clipping snow
      const l = luminance(t);
      t.assign(mix(vec3(l), t, 1.16));
      t.assign(mix(t, t.mul(t).mul(float(3).sub(t.mul(2))), 0.42));
      t.mulAssign(mix(vec3(0.95, 0.985, 1.05), vec3(1.022, 1.0, 0.975), smoothstep(0.15, 0.85, l)));
      const d = screenUV.sub(0.5);
      t.mulAssign(float(1).sub(d.dot(d).mul(this.vignette)));
      t.assign(mix(t, vec3(0.93, 0.95, 0.98), this.flash));
      t.mulAssign(float(1).sub(this.fade));
      t.addAssign(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255));
      return vec4(t, 1);
    })();
    const finish = (c: any) => { const g: any = grade(c); return q.msaa ? g : fxaa(g); };
    this.make = () => { const lens: any = dof(vec4(max(c, 0), 1) as any, sp.getViewZNode(), this.far as any, this.range as any, this.blur as any); return { lens, out: finish(lens.rgb) }; };
    rp.outputNode = this.sharp = finish(c);
  }

  render(): void {
    this.rp.render();
  }
}
