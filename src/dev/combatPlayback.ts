import { Bone, Object3D, Quaternion } from 'three';
import type { Fighter } from '../../shared/combat/engine';
import { ATTACKS } from '../../shared/combat/config';

interface Take {name:string;duration:number;count:number;tracks:Record<string,number[]>}
const files = import.meta.glob<Take[]>('./combat-preview.json',{eager:true,import:'default'});
export const clips = new Map(Object.values(files).flat().map(t=>[t.name,t]));

export function motion(f:Fighter):string {
  if(f.attack) return f.attack;
  const dodge = f.state==='dodging';
  if(dodge || (f.state==='stance' && Math.hypot(f.moveX,f.moveZ)>0.1)){
    const x=dodge?f.dodgeX:f.moveX, z=dodge?f.dodgeZ:f.moveZ;
    const forward=x*Math.sin(f.yaw)+z*Math.cos(f.yaw);
    const right=-x*Math.cos(f.yaw)+z*Math.sin(f.yaw);
    if(Math.abs(right)>Math.abs(forward)) return (dodge?'dodge_':'strafe_')+(right>0?'right':'left');
    return (dodge?'dodge_':'')+(forward>0?'forward':'backward');
  }
  switch(f.state){
    case 'blocking': return 'block';
    case 'parrying': return 'parry';
    case 'stagger': return f.until-f.since<=12?'hit':'stagger';
    case 'getting_up': return 'getup';
    case 'knockout': return 'knockout';
    default: return 'stance';
  }
}

export function sampleTime(f:Fighter,tick:number,take:Take){
  const age=tick-f.since;
  if(f.attack){
    const spec=ATTACKS[f.attack];
    const start=spec.startup-(f.combo>1?2:0);
    const offset=f.state==='startup'?0:f.state==='active'?start:start+spec.active;
    return Math.min(1,(offset+age)/(start+spec.active+spec.recovery));
  }
  if(f.state==='stance'||f.state==='blocking') return (age/60/take.duration)%1;
  if(f.state==='knockout') return Math.min(1,age/(60*take.duration));
  return Math.min(1,age/Math.max(1,f.until-f.since));
}

export function playback(){
  const nodes=new Map<string,Object3D>(), previous=new Map<string,Quaternion>();
  const a=new Quaternion(), b=new Quaternion();
  let last='', blend=0, height=0;
  return (root:Object3D,f:Fighter,tick:number,dt:number)=>{
    if(!clips.size) return;
    if(!nodes.size) root.traverse(n=>{if((n as Bone).isBone) nodes.set(n.name,n);});
    const name=motion(f), take=clips.get(name);
    if(last!==name){blend=0;last=name;}
    blend=Math.min(1,blend+dt*14);
    const frame=take?sampleTime(f,tick,take)*take.count:0;
    const i=Math.floor(frame), j=Math.min(i+1,take?.count??0), alpha=frame-i;
    for(const [key,node] of nodes){
      const values=take?.tracks[key];
      if(!previous.has(key)) previous.set(key,node.quaternion.clone());
      const prev=previous.get(key)!;
      if(values) node.quaternion.copy(a.fromArray(values,i*4).slerp(b.fromArray(values,j*4),alpha));
      node.quaternion.slerp(prev,1-blend);
      prev.copy(node.quaternion);
      if(key==='Hips'){
        const h=take?.tracks.height;
        const y=h?h[i]+alpha*(h[j]-h[i]):node.position.y;
        height=height?height+(y-height)*blend:y;
        node.position.y=height;
      }
    }
  };
}
