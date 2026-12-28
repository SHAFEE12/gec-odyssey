import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { AnimationMixer, LoopOnce, Quaternion, Object3D } from 'three';

if (typeof (globalThis as Record<string, unknown>).window === 'undefined') {
  (globalThis as Record<string, unknown>).window = {
    URL: { createObjectURL: () => '' },
  };
}
if (typeof (globalThis as Record<string, unknown>).document === 'undefined') {
  (globalThis as Record<string, unknown>).document = {
    createElementNS: () => ({ addEventListener: () => {}, removeEventListener: () => {} }),
  };
}

export interface SocialClipSpec {
  id: string;
  fbxName: string;
  category: 'conversation' | 'seated' | 'emotional' | 'phone' | 'locomotion';
  loop: boolean;
}

export const SOCIAL_ANIMATION_MANIFEST: readonly SocialClipSpec[] = [
  { id: 'social_agreeing', fbxName: 'Agreeing', category: 'conversation', loop: true },
  { id: 'social_arguing', fbxName: 'Standing Arguing', category: 'conversation', loop: true },
  { id: 'social_telling_secret', fbxName: 'Telling A Secret', category: 'conversation', loop: true },
  { id: 'social_waving', fbxName: 'Waving', category: 'conversation', loop: true },
  { id: 'social_laughing', fbxName: 'Laughing', category: 'conversation', loop: true },
  { id: 'sit_talking', fbxName: 'Sitting Talking', category: 'seated', loop: true },
  { id: 'sit_laughing', fbxName: 'Sitting Laughing', category: 'seated', loop: true },
  { id: 'emo_angry_point', fbxName: 'Angry Point', category: 'emotional', loop: false },
  { id: 'emo_reacting', fbxName: 'Reacting', category: 'emotional', loop: false },
  { id: 'emo_sad_idle', fbxName: 'Sad Idle', category: 'emotional', loop: true },
  { id: 'phone_talk_cell', fbxName: 'Talking On A Cell Phone', category: 'phone', loop: true },
  { id: 'phone_talk', fbxName: 'Talking On Phone', category: 'phone', loop: true },
  { id: 'phone_pacing', fbxName: 'Talking Phone Pacing', category: 'phone', loop: true },
  { id: 'loco_walking', fbxName: 'Walking', category: 'locomotion', loop: true },
  { id: 'loco_female_start_walk', fbxName: 'Female Start Walking', category: 'locomotion', loop: false },
  { id: 'loco_entry', fbxName: 'Entry', category: 'locomotion', loop: false },
];

const audit = JSON.parse(readFileSync('docs/M6_AVATAR_AUDIT.json', 'utf8'));
const joints: { name: string; parent: string; rotation: number[]; translation: number[] }[] =
  audit.skeletons[0].joints;
const target = new Map<string, Quaternion>();
for (const j of joints) {
  target.set(
    j.name,
    (target.get(j.parent)?.clone() ?? new Quaternion()).multiply(
      new Quaternion().fromArray(j.rotation)
    )
  );
}

function loadFbx(fbxName: string) {
  const data = readFileSync(`combat-source/${fbxName}.fbx`);
  const root = new FBXLoader().parse(Uint8Array.from(data).buffer, '');
  const bones = new Map<string, Object3D>();
  root.traverse((node) => bones.set(node.name.replace(/^mixamorig\d*:?/i, ''), node));
  for (const joint of joints) {
    if (/Eye|Hand./.test(joint.name)) continue;
    if (!bones.has(joint.name)) throw Error(`${fbxName}.fbx missing bone ${joint.name}`);
  }
  const clip = root.animations[0];
  if (!clip || clip.duration <= 0) {
    throw Error(`${fbxName}.fbx has no valid animation clip`);
  }
  const mixer = new AnimationMixer(root);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  root.updateMatrixWorld(true);
  const rest = new Map<string, Quaternion>();
  for (const [joint, bone] of bones) {
    rest.set(joint, bone.getWorldQuaternion(new Quaternion()).invert());
  }
  const restHipHeight = bones.get('Hips')!.position.y;
  mixer.update(0);
  root.updateMatrixWorld(true);
  return { root, bones, mixer, clip, rest, restHipHeight };
}

const output: Array<{
  name: string;
  category: string;
  loop: boolean;
  duration: number;
  count: number;
  tracks: Record<string, number[]>;
}> = [];

for (const spec of SOCIAL_ANIMATION_MANIFEST) {
  const filePath = `combat-source/${spec.fbxName}.fbx`;
  if (!existsSync(filePath)) {
    console.warn(`SKIP missing ${filePath}`);
    continue;
  }
  const { root, bones, mixer, clip, rest, restHipHeight } = loadFbx(spec.fbxName);
  const tracks: Record<string, number[]> = {};
  const effectiveDuration = Math.min(clip.duration, 12);
  const count = Math.max(2, Math.ceil(effectiveDuration * 24));
  const hip = bones.get('Hips')!;
  const scale = restHipHeight > 0.01 ? joints[0].translation[1] / restHipHeight : 1;

  for (let i = 0; i <= count; i++) {
    mixer.setTime((i * effectiveDuration) / count);
    root.updateMatrixWorld(true);
    const world = new Map<string, Quaternion>();
    for (const j of joints) {
      const bone = bones.get(j.name);
      if (!bone || !rest.has(j.name) || /Eye/.test(j.name)) continue;
      const q = bone
        .getWorldQuaternion(new Quaternion())
        .multiply(rest.get(j.name)!)
        .multiply(target.get(j.name)!);
      world.set(j.name, q);
      const local = (world.get(j.parent)?.clone() ?? new Quaternion())
        .invert()
        .multiply(q)
        .normalize();
      (tracks[j.name] ??= []).push(...local.toArray());
    }
    (tracks.height ??= []).push(hip.position.y * scale);
  }

  if (Object.values(tracks).some((t) => !t.every(Number.isFinite))) {
    throw Error(`Invalid non-finite samples in ${spec.fbxName}`);
  }
  output.push({
    name: spec.id,
    category: spec.category,
    loop: spec.loop,
    duration: effectiveDuration,
    count,
    tracks,
  });
  console.log(`IMPORTED ${spec.id} (${spec.category}) <- ${spec.fbxName}.fbx [${count + 1} frames]`);
}

writeFileSync(
  'src/character/social-animations.json',
  JSON.stringify(output, (_, v) => (typeof v === 'number' ? Number(v.toFixed(5)) : v))
);
console.log(`Saved ${output.length} social/emotional/phone clips to src/character/social-animations.json`);
