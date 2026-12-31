import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** Swap a model by replacing the file or changing its name here. Nothing else refers to file names. */
export const MODELS = {
  snowcat: 'models/snowcat.glb',
  truck: 'models/truck.glb',
  skier: 'models/skier.glb',
  boarder: 'models/boarder.glb',
  trees: 'models/trees.glb',
  garage: 'models/base_a.glb',
  lodge: 'models/base_b.glb',
  lift: 'models/lift.glb',
  treeColor: 'models/tree_imp_color.webp',
  treeNormal: 'models/tree_imp_normal.webp',
} as const;
export type ModelName = keyof typeof MODELS;

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();
const url = (n: ModelName) => import.meta.env.BASE_URL + MODELS[n];

export function model(n: ModelName): Promise<GLTF> {
  let p = cache.get(n);
  if (!p) cache.set(n, (p = loader.loadAsync(url(n))));
  return p;
}

export async function image(n: ModelName, srgb: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(url(n));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
