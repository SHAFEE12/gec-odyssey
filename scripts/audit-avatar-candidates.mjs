import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

const folder = path.resolve('public/assets/models');
function inspect(filename) {
  const bytes = readFileSync(path.join(folder, filename));
  if (bytes.toString('ascii', 0, 4) !== 'glTF') throw new Error(`${filename}: invalid GLB header`);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  const parent = new Map();
  json.nodes.forEach((node, i) => node.children?.forEach(child => parent.set(child, i)));
  const joints = json.skins?.flatMap(skin => skin.joints.map(i => ({
    name: json.nodes[i]?.name ?? `<${i}>`,
    parent: json.nodes[parent.get(i)]?.name ?? null,
    rotation: json.nodes[i]?.rotation ?? [0, 0, 0, 1],
    translation: json.nodes[i]?.translation ?? [0, 0, 0],
  }))) ?? [];
  return {
    filename, bytes: bytes.length, hash: createHash('sha256').update(bytes).digest('hex'),
    nodes: json.nodes.length, meshes: json.meshes?.length ?? 0,
    primitives: json.meshes?.reduce((sum, mesh) => sum + mesh.primitives.length, 0) ?? 0,
    vertices: json.meshes?.reduce((sum, mesh) => sum + mesh.primitives.reduce((n, p) => n + (json.accessors[p.attributes.POSITION]?.count ?? 0), 0), 0) ?? 0,
    materials: json.materials?.length ?? 0, images: json.images?.length ?? 0,
    embeddedImageBytes: json.images?.reduce((sum, image) => sum + (json.bufferViews?.[image.bufferView]?.byteLength ?? 0), 0) ?? 0,
    animations: json.animations?.map(a => a.name ?? '<unnamed>') ?? [],
    skinCount: json.skins?.length ?? 0, joints,
  };
}
const base = inspect('model.glb');
const baseMap = new Map(base.joints.map(j => [j.name, j]));
const results = Array.from({ length: 10 }, (_, i) => inspect(`model (${i + 1}).glb`));
console.log(JSON.stringify({ reference: { filename: base.filename, bytes: base.bytes, jointCount: base.joints.length,
  animations: base.animations }, candidates: results.map(result => {
  const jointMap = new Map(result.joints.map(j => [j.name, j]));
  const missing = base.joints.filter(j => !jointMap.has(j.name)).map(j => j.name);
  const extra = result.joints.filter(j => !baseMap.has(j.name)).map(j => j.name);
  const differentParents = base.joints.filter(j => jointMap.has(j.name) && jointMap.get(j.name).parent !== j.parent).map(j => j.name);
  const restRotationDifferences = base.joints.filter(j => jointMap.has(j.name) &&
    j.rotation.some((value, index) => Math.abs(value - jointMap.get(j.name).rotation[index]) > 0.001)).map(j => j.name);
  return { filename: result.filename, MiB: +(result.bytes / 1048576).toFixed(2), sha256: result.hash.slice(0, 16),
    nodes: result.nodes, meshes: result.meshes, primitives: result.primitives, vertices: result.vertices,
    materials: result.materials, images: result.images, embeddedImageMiB: +(result.embeddedImageBytes / 1048576).toFixed(2),
    skins: result.skinCount, joints: result.joints.length, animations: result.animations,
    missingJoints: missing, extraJoints: extra, differentParents, restRotationDifferences,
  };
}) }, null, 2));
