// Light copies of the finished skier and snowboarder for guests: .cache/skier.glb -> .cache/crowd_ski.glb.
// Cuts triangles only where the shape hardly changes, and never across a change of cloth, so colours keep crisp edges.
// node tools/crowd.mjs [error in metres] [most triangles], then node tools/pack-models.mjs crowd_ski crowd_board
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, weld, dedup, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptSimplifier.ready;
const ERR = Number(process.argv[2] ?? 0.005), MOST = Number(process.argv[3] ?? 7600), io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const [src, out] of [['skier', 'crowd_ski'], ['boarder', 'crowd_board']]) {
  const doc = await io.read(`.cache/${src}.glb`), root = doc.getRoot();
  for (const t of root.listTextures()) t.dispose();
  for (const m of root.listMaterials()) m.dispose();
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
  // the baked shade in the folds goes onto the corners, in place of the texture map they no longer need
  const { data: px, info } = await sharp(`.cache/${src}_orm.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (const p of prims) {
    const P = p.getAttribute('POSITION').getArray(), S = p.getAttribute('TEXCOORD_1').getArray(), t = p.getAttribute('TEXCOORD_0'), uv = t.getArray(), n = t.getCount(), sum = new Map(), key = (i) => `${P[i * 3].toFixed(4)},${P[i * 3 + 1].toFixed(4)},${P[i * 3 + 2].toFixed(4)},${S[i * 2].toFixed(3)}`;
    for (let i = 0; i < n; i++) { const x = Math.min(info.width - 1, Math.max(0, uv[i * 2] * info.width | 0)), y = Math.min(info.height - 1, Math.max(0, uv[i * 2 + 1] * info.height | 0)), k = key(i), e = sum.get(k) ?? [0, 0]; e[0] = Math.max(e[0], px[(y * info.width + x) * info.channels] / 255); e[1]++; sum.set(k, e); }
    const a = t.clone(), o = new Float32Array(n * 2); for (let i = 0; i < n; i++) o[i * 2] = Math.round(sum.get(key(i))[0] * 64) / 64; a.setArray(o); p.setAttribute('TEXCOORD_0', a);
  }
  await doc.transform(weld());
  for (const p of prims) {
    const P = p.getAttribute('POSITION').getArray(), N = p.getAttribute('NORMAL').getArray(), I = new Uint32Array(p.getIndices().getArray()), n = P.length / 3;
    // faces of one cloth share its vertices only with each other, so borders between cloths are kept as seams
    const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(I, new Float32Array(P), 3, new Float32Array(N), 3, [0.02, 0.02, 0.02], null, MOST * 3, ERR, ['ErrorAbsolute', 'Prune']);
    p.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx)).setBuffer(root.listBuffers()[0]));
    compactPrimitive(p);
    console.log(out, 'triangles', I.length / 3, '->', idx.length / 3, 'vertices', n, '->', p.getAttribute('POSITION').getCount(), 'error mm', (err * 1000).toFixed(1));
  }
  root.listMeshes()[0].setName('near');
  await doc.transform(dedup(), prune({ keepAttributes: true }));
  await io.write(`.cache/${out}.glb`, doc);
}
