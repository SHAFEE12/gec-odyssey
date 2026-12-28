import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { AnimationMixer, LoopOnce, Quaternion, Object3D } from 'three';
import { REQUIRED_COMBAT_CLIPS } from '../src/combat/combatAnimation';

const audit = JSON.parse(readFileSync('docs/M6_AVATAR_AUDIT.json','utf8'));
const joints: {name:string,parent:string,rotation:number[],translation:number[]}[] = audit.skeletons[0].joints;
const target = new Map<string,Quaternion>();
for (const j of joints) target.set(j.name,(target.get(j.parent)?.clone() ?? new Quaternion()).multiply(new Quaternion().fromArray(j.rotation)));

function load(name:string) {
  const data = readFileSync('combat-source/'+name+'.fbx');
  const root = new FBXLoader().parse(Uint8Array.from(data).buffer,'');
  const bones = new Map<string,Object3D>();
  root.traverse(node=>bones.set(node.name.replace(/^mixamorig\d*:?/i,''),node));
  for (const joint of joints) {
    if (/Eye|Hand./.test(joint.name)) continue;
    if (!bones.has(joint.name)) throw Error(name+' missing '+joint.name);
  }
  const clip = root.animations[0];
  if (name !== 'reference' && (!clip || !(clip.duration > 0 && clip.duration <= 15))) throw Error(name+' needs one animated take up to 15 seconds');
  const mixer = new AnimationMixer(root);
  if (clip) {
    const action = mixer.clipAction(clip).setLoop(LoopOnce,1);
    action.clampWhenFinished = true;
    action.play();
  }
  root.updateMatrixWorld(true);
  const rest = new Map<string,Quaternion>();
  for (const [joint,bone] of bones) rest.set(joint,bone.getWorldQuaternion(new Quaternion()).invert());
  const restHipHeight = bones.get('Hips')!.position.y;
  mixer.update(0);
  root.updateMatrixWorld(true);
  return {root,bones,mixer,clip,rest,restHipHeight};
}

if (!REQUIRED_COMBAT_CLIPS.some(name => existsSync('combat-source/'+name+'.fbx'))) {
  throw Error('No combat animation FBX found in combat-source. Your model.glb contains a skeleton and one generic clip, but no combat motions. Add light.fbx or another named combat animation, then retry.');
}
const output = [];
for (const name of REQUIRED_COMBAT_CLIPS) {
  if (!existsSync('combat-source/'+name+'.fbx')) continue;
  const {root,bones,mixer,clip,rest,restHipHeight} = load(name);
  const tracks:Record<string,number[]> = {};
  const count = Math.ceil(clip.duration*30);
  const hip = bones.get('Hips')!;
  const scale = joints[0].translation[1]/restHipHeight;
  if (!Number.isFinite(scale) || scale<=0) throw Error('Invalid reference hip height');
  for(let i=0;i<=count;i++){
    mixer.setTime(i*clip.duration/count);
    root.updateMatrixWorld(true);
    const world = new Map<string,Quaternion>();
    for(const j of joints){
      const bone = bones.get(j.name);
      if (!bone || !rest.has(j.name) || /Eye/.test(j.name)) continue;
      const q = bone.getWorldQuaternion(new Quaternion()).multiply(rest.get(j.name)!).multiply(target.get(j.name)!);
      world.set(j.name,q);
      const local = (world.get(j.parent)?.clone() ?? new Quaternion()).invert().multiply(q).normalize();
      (tracks[j.name] ??= []).push(...local.toArray());
    }
    (tracks.height ??= []).push(hip.position.y*scale);
  }
  if(Object.values(tracks).some(t=>!t.every(Number.isFinite))) throw Error('Invalid samples in '+name);
  output.push({name,duration:clip.duration,count,tracks});
  console.log(name, count+1,'frames');
}
if (!output.length) throw Error('Add at least one named movement such as light.fbx');
writeFileSync('src/dev/combat-preview.json',JSON.stringify(output,(_,v)=>typeof v==='number'?Number(v.toFixed(6)):v));
console.log('Imported',output.length,'of',REQUIRED_COMBAT_CLIPS.length);
