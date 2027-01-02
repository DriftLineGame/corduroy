import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Swap a model by replacing the file or changing its name here. Nothing else refers to file names. */
export const MODELS = {
  snowcat: 'models/snowcat.glb',
  truck: 'models/truck.glb',
  yard: 'models/yard.glb',
  skier: 'models/skier.glb',
  boarder: 'models/boarder.glb',
  trees: 'models/trees.glb',
  garage: 'models/base_a.glb',
  lodge: 'models/lodge.glb',
  signs: 'models/base_b.glb',
  lift: 'models/lift.glb',
  sled: 'models/sled.glb',
  loader: 'models/loader.glb',
  quad: 'models/quad.glb',
  forklift: 'models/forklift.glb',
  fleet: 'models/fleet.glb',
  hall: 'models/hall.glb',
  park: 'models/park.glb',
  props: 'models/props.glb',
  crowdSki: 'models/crowd_ski.glb',
  crowdBoard: 'models/crowd_board.glb',
  extraSki: 'models/extra_ski.glb',
  extraBoard: 'models/extra_board.glb',
  treeColor: 'models/tree_imp_color.webp',
  treeNormal: 'models/tree_imp_normal.webp',
} as const;
export type ModelName = keyof typeof MODELS;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Textures stay compressed on the graphics chip, in whatever form it can read. Call once, before loading anything. */
export function setupModels(renderer: THREE.WebGPURenderer): void {
  loader.setKTX2Loader(new KTX2Loader().setTranscoderPath(import.meta.env.BASE_URL + 'basis/').setWorkerLimit(2).detectSupport(renderer as any));
}
/** Once a texture is on the graphics chip, let go of the copy in ordinary memory. */
export function forget(t: THREE.Texture): void {
  t.onUpdate = () => {
    t.onUpdate = null;
    const c = t as THREE.CompressedTexture, img = t.image as any;
    if (c.isCompressedTexture) for (const m of c.mipmaps) (m as any).data = null;
    else if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) img.close();
  };
}

const cache = new Map<string, Promise<GLTF>>();
const url = (n: ModelName) => import.meta.env.BASE_URL + MODELS[n];

export function model(n: ModelName): Promise<GLTF> {
  let p = cache.get(n);
  if (!p) cache.set(n, (p = loader.loadAsync(url(n)).then((g) => {
    const seen = new Set<THREE.Texture>();
    g.scene.traverse((o) => { for (const m of [(o as THREE.Mesh).material ?? []].flat()) for (const v of Object.values(m)) if ((v as THREE.Texture)?.isTexture) seen.add(v as THREE.Texture); });
    seen.forEach(forget);
    return g;
  })));
  return p;
}

export async function image(n: ModelName, srgb: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(url(n));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  forget(t);
  return t;
}
