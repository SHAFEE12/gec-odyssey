import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const data = readFileSync(new URL('../public/assets/models/model.glb', import.meta.url));
if (data.toString('ascii', 0, 4) !== 'glTF') throw new Error('Not a GLB');
const json = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
const parents = new Map();
json.nodes.forEach((n, i) => n.children?.forEach(c => parents.set(c, i)));
console.log(JSON.stringify({
  source: 'public/assets/models/model.glb', bytes: data.length,
  sha256: createHash('sha256').update(data).digest('hex'),
  animations: (json.animations ?? []).map(a => ({ name: a.name, channels: a.channels.length,
    durationSeconds: Math.max(...a.samplers.map(s => json.accessors[s.input].max?.[0] ?? 0)),
    targets: [...new Set(a.channels.map(c => `${json.nodes[c.target.node].name}.${c.target.path}`))] })),
  skeletons: json.skins.map(s => ({ name: s.name, joints: s.joints.map(i => ({
    name: json.nodes[i].name, parent: json.nodes[parents.get(i)]?.name ?? null,
    rotation: json.nodes[i].rotation ?? [0, 0, 0, 1], translation: json.nodes[i].translation ?? [0, 0, 0],
  })) })),
  meshes: json.meshes.map(m => m.name),
}, null, 2));
