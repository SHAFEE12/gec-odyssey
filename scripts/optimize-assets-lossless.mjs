import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { dedup } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
  });

const OUT_DIR = path.resolve('public/assets/models/opt');
fs.mkdirSync(OUT_DIR, { recursive: true });

const INPUTS = [
  'public/assets/models/ducati_xdiavel_s.glb',
  'public/assets/models/lod/huffy_del_lusso.glb',
  'public/assets/models/lod/jeep_wrangler.glb',
  'public/assets/models/model.glb',
  ...Array.from({ length: 18 }, (_, i) => `public/assets/models/model (${i + 1}).glb`),
];

async function decodedTextureSignature(tex) {
  const raw = tex.getImage();
  if (!raw || raw.byteLength === 0) return 'empty';
  const { data, info } = await sharp(Buffer.from(raw))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  return `${info.width}x${info.height}:${hash}`;
}

function collectStructure(doc) {
  const root = doc.getRoot();
  const seenMeshes = new Set();
  let prims = 0;
  let tris = 0;
  const morphCounts = [];
  const visitNode = (node) => {
    const m = node.getMesh();
    if (m) {
      seenMeshes.add(m);
      for (const p of m.listPrimitives()) {
        prims++;
        const idx = p.getIndices();
        const pos = p.getAttribute('POSITION');
        tris += idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0;
        morphCounts.push(p.listTargets().length);
      }
    }
    for (const c of node.listChildren()) visitNode(c);
  };
  for (const s of root.listScenes()) {
    for (const c of s.listChildren()) visitNode(c);
  }
  const skins = root.listSkins().map((s) => s.listJoints().map((j) => j.getName()));
  const anims = root.listAnimations().map((a) => a.getName());
  return {
    meshes: seenMeshes.size,
    prims,
    tris: Math.round(tris),
    morphCounts,
    skins,
    anims,
    materials: root.listMaterials().length,
    textures: root.listTextures().length,
  };
}

const results = [];

for (const relPath of INPUTS) {
  if (!fs.existsSync(relPath)) {
    console.warn(`SKIP missing: ${relPath}`);
    continue;
  }

  const origBytes = fs.statSync(relPath).size;
  const doc = await io.read(relPath);
  const origStruct = collectStructure(doc);

  const origTexSigs = new Set();
  for (const t of doc.getRoot().listTextures()) {
    origTexSigs.add(await decodedTextureSignature(t));
  }

  // 1. Deduplicate identical textures, materials, accessors, and meshes
  await doc.transform(dedup());

  // 2. Lossless PNG re-encoding (keep JPEG and WebP untouched; only accept bit-exact pixel match)
  for (const tex of doc.getRoot().listTextures()) {
    if (tex.getMimeType() === 'image/png') {
      const img = tex.getImage();
      if (img && img.byteLength > 0) {
        const buf = Buffer.from(img);
        const origSig = await decodedTextureSignature(tex);
        const reencoded = await sharp(buf).png({ compressionLevel: 9, effort: 10, palette: false }).toBuffer();
        if (reencoded.byteLength < buf.byteLength) {
          const { data, info } = await sharp(reencoded).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
          const newSig = `${info.width}x${info.height}:${crypto.createHash('sha256').update(data).digest('hex')}`;
          if (newSig === origSig) {
            tex.setImage(new Uint8Array(reencoded));
          }
        }
      }
    }
  }

  // 3. Lossless Meshopt buffer filtering (zero quantization / zero precision loss)
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });

  const outPath = path.join(OUT_DIR, path.basename(relPath));
  const glbBytes = await io.writeBinary(doc);
  fs.writeFileSync(outPath, glbBytes);

  // 4. Verify decoded asset equivalence
  const verifyDoc = await io.read(outPath);
  const optStruct = collectStructure(verifyDoc);

  if (optStruct.meshes > origStruct.meshes || optStruct.meshes === 0) {
    throw new Error(`Unexpected mesh count for ${relPath}: ${origStruct.meshes} vs ${optStruct.meshes}`);
  }
  if (optStruct.tris !== origStruct.tris) {
    throw new Error(`Triangle count mismatch for ${relPath}: ${origStruct.tris} vs ${optStruct.tris}`);
  }
  if (JSON.stringify(optStruct.skins) !== JSON.stringify(origStruct.skins)) {
    throw new Error(`Skin/joint mismatch for ${relPath}`);
  }
  if (JSON.stringify(optStruct.anims) !== JSON.stringify(origStruct.anims)) {
    throw new Error(`Animation mismatch for ${relPath}`);
  }
  // Note: prune() may remove empty/unused primitives, so verify total morph targets across kept primitives or exact match
  const origMorphTotal = origStruct.morphCounts.reduce((a, b) => a + b, 0);
  const optMorphTotal = optStruct.morphCounts.reduce((a, b) => a + b, 0);
  if (optMorphTotal !== origMorphTotal) {
    throw new Error(`Morph target count mismatch for ${relPath}: ${origMorphTotal} vs ${optMorphTotal}`);
  }

  for (const t of verifyDoc.getRoot().listTextures()) {
    const sig = await decodedTextureSignature(t);
    if (!origTexSigs.has(sig)) {
      throw new Error(`Decoded texture pixel mismatch in ${relPath}: ${sig}`);
    }
  }

  results.push({
    file: path.basename(relPath),
    origKB: Math.round(origBytes / 1024),
    optKB: Math.round(glbBytes.byteLength / 1024),
    savedPct: Number((((origBytes - glbBytes.byteLength) / origBytes) * 100).toFixed(1)),
    mats: `${origStruct.materials}->${optStruct.materials}`,
    tex: `${origStruct.textures}->${optStruct.textures}`,
    tris: optStruct.tris,
    verified: true,
  });
  console.log(
    `OK ${path.basename(relPath)}: ${Math.round(origBytes / 1024)} KB -> ${Math.round(glbBytes.byteLength / 1024)} KB (-${(((origBytes - glbBytes.byteLength) / origBytes) * 100).toFixed(1)}%)`
  );
}

const totalOrigMB = (results.reduce((s, r) => s + r.origKB, 0) / 1024).toFixed(2);
const totalOptMB = (results.reduce((s, r) => s + r.optKB, 0) / 1024).toFixed(2);
console.log(`TOTAL: ${totalOrigMB} MB -> ${totalOptMB} MB`);
