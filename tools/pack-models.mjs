// Shrinks the raw Blender exports in .cache into public/models: meshopt geometry, and textures that stay compressed on the
// graphics chip (KTX2), which take a quarter of the memory. Trees keep WebP because their leaves are cut out by alpha.
// Needs toktx from https://github.com/KhronosGroup/KTX-Software/releases, with TOKTX set to where it is.
// node tools/pack-models.mjs [name ...]
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { dedup, prune, textureCompress, meshopt, weld, resample } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readdirSync, readFileSync, statSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const run = promisify(execFile), WEBP = new Set(['trees']);
async function ktx(doc) {
  const dir = mkdtempSync(join(tmpdir(), 'ktx-'));
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  for (const [i, t] of doc.getRoot().listTextures().entries()) {
    const color = /color|emissive/i.test(t.getName()), a = join(dir, `${i}.png`), b = join(dir, `${i}.ktx2`);
    writeFileSync(a, await sharp(t.getImage()).removeAlpha().png().toBuffer());
    await run(process.env.TOKTX || 'toktx', ['--t2', '--genmipmap', '--encode', 'uastc', '--uastc_quality', '2', '--uastc_rdo_l', /normal/i.test(t.getName()) ? '0.35' : '0.9', '--zcmp', '19', '--assign_oetf', color ? 'srgb' : 'linear', '--assign_primaries', color ? 'bt709' : 'none', b, a]);
    t.setImage(new Uint8Array(readFileSync(b))).setMimeType('image/ktx2');
  }
  rmSync(dir, { recursive: true });
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const names = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync('.cache').filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
const MOVING = new Set(['snowcat', 'truck', 'lift', 'props', 'sled', 'yard', 'loader', 'quad', 'forklift', 'fleet']);
mkdirSync('public/models', { recursive: true });
await Promise.all(names.map(async (n) => {
  const doc = await io.read(`.cache/${n}.glb`);
  // Quantising rewrites the transform of any node that holds a mesh, which would move the pivots of
  // needles, wipers and blades. Hang those meshes on a child so the named node keeps its pivot.
  if (MOVING.has(n)) for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh() || !node.getName() || node.getName() === 'link') continue;
    const child = doc.createNode(`${node.getName()}_m`).setMesh(node.getMesh());
    node.setMesh(null).addChild(child);
  }
  await doc.transform(
    dedup(), weld(), resample(),
    prune({ keepLeaves: true, keepAttributes: true }),
    ...(WEBP.has(n) ? [textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /normal/i, quality: 90 }), textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!.*normal)/i, quality: 84 })] : []),
    meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizeTexcoord: 14, quantizePosition: 14 }),
  );
  if (!WEBP.has(n)) await ktx(doc);
  await io.write(`public/models/${n}.glb`, doc);
  console.log(n, (statSync(`.cache/${n}.glb`).size / 1024) | 0, 'KB ->', (statSync(`public/models/${n}.glb`).size / 1024) | 0, 'KB');
}));
