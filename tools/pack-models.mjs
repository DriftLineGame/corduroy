// Shrinks the raw Blender exports in .cache into public/models: WebP textures, meshopt geometry.
// node tools/pack-models.mjs [name ...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, weld, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readdirSync, statSync, mkdirSync } from 'node:fs';

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const names = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync('.cache').filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
mkdirSync('public/models', { recursive: true });
await Promise.all(names.map(async (n) => {
  const doc = await io.read(`.cache/${n}.glb`);
  await doc.transform(
    dedup(), weld(), resample(),
    prune({ keepLeaves: true, keepAttributes: true }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /normal/i, quality: 90 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!.*normal)/i, quality: 84 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeTexcoord: 14, quantizePosition: 14 }),
  );
  await io.write(`public/models/${n}.glb`, doc);
  console.log(n, (statSync(`.cache/${n}.glb`).size / 1024) | 0, 'KB ->', (statSync(`public/models/${n}.glb`).size / 1024) | 0, 'KB');
}));
