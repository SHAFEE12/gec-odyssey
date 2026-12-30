import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { ImpactParticleKind } from './collisionSystem';
import { simulationLoop } from '../engine/simulationLoop';

const MAX_PUFFS = 64;
const MAX_SPARKS = 48;
const MAX_CHIPS = 36;
const MAX_SKID_MARKS = 96;

interface PuffSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  startSize: number;
  endSize: number;
  r: number;
  g: number;
  b: number;
  opacity: number;
  roll: number;
}

interface SparkSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
}

interface ChipSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

interface SkidSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  width: number;
  length: number;
}

const puffs: PuffSlot[] = Array.from({ length: MAX_PUFFS }, () => ({
  active: false,
  x: 0,
  y: -50,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  age: 0,
  life: 0.5,
  startSize: 0.25,
  endSize: 0.85,
  r: 0.78,
  g: 0.78,
  b: 0.76,
  opacity: 0.35,
  roll: 0,
}));
let puffCursor = 0;

const sparks: SparkSlot[] = Array.from({ length: MAX_SPARKS }, () => ({
  active: false,
  x: 0,
  y: -50,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  age: 0,
  life: 0.25,
  r: 1.0,
  g: 0.78,
  b: 0.28,
}));
let sparkCursor = 0;

const chips: ChipSlot[] = Array.from({ length: MAX_CHIPS }, () => ({
  active: false,
  x: 0,
  y: -50,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  age: 0,
  life: 0.4,
  size: 0.032,
  r: 0.42,
  g: 0.36,
  b: 0.28,
}));
let chipCursor = 0;

const skidMarks: SkidSlot[] = Array.from({ length: MAX_SKID_MARKS }, () => ({
  active: false,
  x: 0,
  y: -50,
  z: 0,
  yaw: 0,
  width: 0.22,
  length: 0.85,
}));
let skidCursor = 0;

function createSoftPuffTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.38, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.10)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function emitVehicleParticles(params: {
  x: number;
  y: number;
  z: number;
  kind: ImpactParticleKind;
  count: number;
  dirX?: number;
  dirZ?: number;
}): void {
  const count = Math.min(18, Math.max(0, params.count));
  const bx = params.dirX ?? 0;
  const bz = params.dirZ ?? 0;

  if (params.kind === 'sparks') {
    for (let i = 0; i < count; i++) {
      const sp = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      const ang = (i * 2.39996 + params.x * 0.7) % (Math.PI * 2);
      const speed = 3.2 + ((i * 19) % 10) * 0.52;
      sp.active = true;
      sp.x = params.x + Math.cos(ang) * 0.14;
      sp.y = params.y + 0.1;
      sp.z = params.z + Math.sin(ang) * 0.14;
      sp.vx = bx * 3.8 + Math.cos(ang) * speed;
      sp.vy = 1.6 + ((i * 11) % 7) * 0.55;
      sp.vz = bz * 3.8 + Math.sin(ang) * speed;
      sp.age = 0;
      sp.life = 0.18 + (i % 4) * 0.055;
      sp.r = 1.0;
      sp.g = 0.68 + (i % 3) * 0.11;
      sp.b = 0.22 + (i % 2) * 0.12;
    }
    // Add 2 tiny faint heat smoke wisps on metallic scrape
    for (let i = 0; i < Math.min(2, Math.ceil(count / 5)); i++) {
      const pf = puffs[puffCursor];
      puffCursor = (puffCursor + 1) % MAX_PUFFS;
      pf.active = true;
      pf.x = params.x + (i - 0.5) * 0.22;
      pf.y = params.y + 0.15;
      pf.z = params.z + (i - 0.5) * 0.22;
      pf.vx = bx * 0.8 + (i - 0.5) * 0.6;
      pf.vy = 0.75;
      pf.vz = bz * 0.8 + (0.5 - i) * 0.6;
      pf.age = 0;
      pf.life = 0.42;
      pf.startSize = 0.22;
      pf.endSize = 0.72;
      pf.r = 0.78;
      pf.g = 0.78;
      pf.b = 0.8;
      pf.opacity = 0.35;
      pf.roll = i * 1.4;
    }
    return;
  }

  // Soft billboarded smoke/dust puffs + subtle tiny gravel specks (never oversized cubes)
  const puffCount = Math.min(8, Math.max(1, Math.ceil(count * 0.65)));
  for (let i = 0; i < puffCount; i++) {
    const pf = puffs[puffCursor];
    puffCursor = (puffCursor + 1) % MAX_PUFFS;
    const ang = (i * 2.39996 + params.z * 0.5) % (Math.PI * 2);
    const radial = 0.6 + ((i * 13) % 7) * 0.22;
    pf.active = true;
    pf.x = params.x + Math.cos(ang) * 0.22;
    pf.y = params.y + 0.12 + (i % 3) * 0.08;
    pf.z = params.z + Math.sin(ang) * 0.22;
    pf.age = 0;
    pf.roll = ang;

    if (params.kind === 'tire_smoke') {
      pf.vx = Math.cos(ang) * 0.55;
      pf.vy = 0.48 + (i % 3) * 0.14;
      pf.vz = Math.sin(ang) * 0.55;
      pf.life = 0.55 + (i % 3) * 0.12;
      pf.startSize = 0.26;
      pf.endSize = 0.96;
      pf.r = 0.84;
      pf.g = 0.85;
      pf.b = 0.88;
      pf.opacity = 0.32;
    } else if (params.kind === 'dirt_debris') {
      pf.vx = bx * 1.3 + Math.cos(ang) * radial;
      pf.vy = 0.85 + (i % 3) * 0.25;
      pf.vz = bz * 1.3 + Math.sin(ang) * radial;
      pf.life = 0.5 + (i % 3) * 0.1;
      pf.startSize = 0.24;
      pf.endSize = 0.82;
      pf.r = 0.56;
      pf.g = 0.47;
      pf.b = 0.35;
      pf.opacity = 0.42;
    } else {
      // concrete_dust
      pf.vx = bx * 1.2 + Math.cos(ang) * radial;
      pf.vy = 0.72 + (i % 3) * 0.22;
      pf.vz = bz * 1.2 + Math.sin(ang) * radial;
      pf.life = 0.52 + (i % 3) * 0.12;
      pf.startSize = 0.25;
      pf.endSize = 0.88;
      pf.r = 0.76;
      pf.g = 0.74;
      pf.b = 0.7;
      pf.opacity = 0.38;
    }
  }

  if (params.kind === 'dirt_debris' || params.kind === 'concrete_dust') {
    const chipCount = Math.min(8, Math.max(2, Math.floor(count * 0.6)));
    for (let i = 0; i < chipCount; i++) {
      const ch = chips[chipCursor];
      chipCursor = (chipCursor + 1) % MAX_CHIPS;
      const ang = (i * 2.1 + params.x * 0.9) % (Math.PI * 2);
      const speed = 1.6 + ((i * 11) % 7) * 0.35;
      ch.active = true;
      ch.x = params.x + Math.cos(ang) * 0.16;
      ch.y = params.y + 0.08;
      ch.z = params.z + Math.sin(ang) * 0.16;
      ch.vx = bx * 2.1 + Math.cos(ang) * speed;
      ch.vy = 2.0 + (i % 4) * 0.5;
      ch.vz = bz * 2.1 + Math.sin(ang) * speed;
      ch.age = 0;
      ch.life = 0.36 + (i % 3) * 0.08;
      ch.size = 0.028 + (i % 3) * 0.008; // fine 2.8–4.4 cm pebble chips
      if (params.kind === 'dirt_debris') {
        ch.r = 0.42;
        ch.g = 0.34;
        ch.b = 0.24;
      } else {
        ch.r = 0.58;
        ch.g = 0.56;
        ch.b = 0.53;
      }
    }
  }
}

export function emitTireMark(
  x: number,
  z: number,
  yaw: number,
  width = 0.22,
  length = 0.85
): void {
  const slot = skidMarks[skidCursor];
  skidCursor = (skidCursor + 1) % MAX_SKID_MARKS;
  slot.active = true;
  slot.x = x;
  slot.y = 0.036;
  slot.z = z;
  slot.yaw = yaw;
  slot.width = width;
  slot.length = length;
}

export const VehicleEffects: React.FC = () => {
  const { camera } = useThree();
  const puffMeshRef = useRef<THREE.InstancedMesh>(null);
  const sparkMeshRef = useRef<THREE.InstancedMesh>(null);
  const chipMeshRef = useRef<THREE.InstancedMesh>(null);
  const skidMeshRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const lookTarget = useMemo(() => new THREE.Vector3(), []);
  const colorScratch = useMemo(() => new THREE.Color(), []);
  const puffTex = useMemo(() => createSoftPuffTexture(), []);

  useEffect(() => {
    return () => {
      puffTex?.dispose();
    };
  }, [puffTex]);

  useFrame((_, delta) => {
    const enabled = simulationLoop.isSubsystemEnabled('particles');
    const pm = puffMeshRef.current;
    const spm = sparkMeshRef.current;
    const cm = chipMeshRef.current;
    const sm = skidMeshRef.current;

    if (!enabled) {
      if (pm) pm.visible = false;
      if (spm) spm.visible = false;
      if (cm) cm.visible = false;
      if (sm) sm.visible = false;
      simulationLoop.counters.pools.particleActive = 0;
      simulationLoop.counters.pools.particleCapacity = MAX_PUFFS + MAX_SPARKS + MAX_CHIPS + MAX_SKID_MARKS;
      return;
    }

    const dt = Math.min(delta, 0.05);
    let activeTotal = 0;

    // 1. Soft billboarded dust/smoke puffs
    if (pm) {
      let dirty = false;
      let anyVisible = false;
      for (let i = 0; i < MAX_PUFFS; i++) {
        const p = puffs[i];
        if (!p.active) continue;
        anyVisible = true;
        dirty = true;
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          pm.setMatrixAt(i, dummy.matrix);
          continue;
        }
        activeTotal++;
        const damp = Math.exp(-2.8 * dt);
        p.vx *= damp;
        p.vz *= damp;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const t = p.age / p.life;
        const fade = t < 0.2 ? t / 0.2 : Math.max(0, 1 - (t - 0.2) / 0.8);
        const size = THREE.MathUtils.lerp(p.startSize, p.endSize, Math.pow(t, 0.65));

        dummy.position.set(p.x, p.y, p.z);
        dummy.quaternion.copy(camera.quaternion);
        dummy.rotateZ(p.roll + p.age * 0.6);
        dummy.scale.setScalar(size * (0.65 + 0.35 * fade));
        dummy.updateMatrix();
        pm.setMatrixAt(i, dummy.matrix);
        const lum = 0.55 + 0.45 * fade;
        colorScratch.setRGB(p.r * lum, p.g * lum, p.b * lum);
        pm.setColorAt(i, colorScratch);
      }
      pm.visible = anyVisible;
      if (dirty) {
        pm.instanceMatrix.needsUpdate = true;
        if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
      }
    }

    // 2. Velocity-aligned thin spark streaks
    if (spm) {
      let dirty = false;
      let anyVisible = false;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const s = sparks[i];
        if (!s.active) continue;
        anyVisible = true;
        dirty = true;
        s.age += dt;
        if (s.age >= s.life) {
          s.active = false;
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          spm.setMatrixAt(i, dummy.matrix);
          continue;
        }
        activeTotal++;
        s.vy -= 18 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        if (s.y < 0.03) {
          s.y = 0.03;
          s.vy = Math.abs(s.vy) * 0.35;
          s.vx *= 0.72;
          s.vz *= 0.72;
        }
        const fade = 1 - s.age / s.life;
        const speed = Math.hypot(s.vx, s.vy, s.vz);
        dummy.position.set(s.x, s.y, s.z);
        lookTarget.set(s.x + s.vx, s.y + s.vy, s.z + s.vz);
        dummy.lookAt(lookTarget);
        dummy.scale.set(1, 1, Math.max(0.35, Math.min(2.2, speed * 0.14)) * fade);
        dummy.updateMatrix();
        spm.setMatrixAt(i, dummy.matrix);
        colorScratch.setRGB(s.r * fade, s.g * fade, s.b * fade);
        spm.setColorAt(i, colorScratch);
      }
      spm.visible = anyVisible;
      if (dirty) {
        spm.instanceMatrix.needsUpdate = true;
        if (spm.instanceColor) spm.instanceColor.needsUpdate = true;
      }
    }

    // 3. Fine gravel/dirt specks
    if (cm) {
      let dirty = false;
      let anyVisible = false;
      for (let i = 0; i < MAX_CHIPS; i++) {
        const c = chips[i];
        if (!c.active) continue;
        anyVisible = true;
        dirty = true;
        c.age += dt;
        if (c.age >= c.life) {
          c.active = false;
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          cm.setMatrixAt(i, dummy.matrix);
          continue;
        }
        activeTotal++;
        c.vy -= 15 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.z += c.vz * dt;
        if (c.y < 0.03) {
          c.y = 0.03;
          c.vy = Math.abs(c.vy) * 0.22;
        }
        const fade = 1 - c.age / c.life;
        dummy.position.set(c.x, c.y, c.z);
        dummy.rotation.set(c.age * 9, c.age * 7, 0);
        dummy.scale.setScalar(c.size * (0.45 + 0.55 * fade));
        dummy.updateMatrix();
        cm.setMatrixAt(i, dummy.matrix);
        colorScratch.setRGB(c.r, c.g, c.b);
        cm.setColorAt(i, colorScratch);
      }
      cm.visible = anyVisible;
      if (dirty) {
        cm.instanceMatrix.needsUpdate = true;
        if (cm.instanceColor) cm.instanceColor.needsUpdate = true;
      }
    }

    // 4. Tire skid marks (updated only when skid cursor changes)
    if (sm) {
      let anySkids = false;
      for (let i = 0; i < MAX_SKID_MARKS; i++) {
        const s = skidMarks[i];
        if (!s.active) continue;
        anySkids = true;
        activeTotal++;
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(-Math.PI / 2, 0, -s.yaw);
        dummy.scale.set(s.width, s.length, 1);
        dummy.updateMatrix();
        sm.setMatrixAt(i, dummy.matrix);
      }
      sm.visible = anySkids;
      if (anySkids) {
        sm.instanceMatrix.needsUpdate = true;
      }
    }

    simulationLoop.counters.pools.particleActive = activeTotal;
    simulationLoop.counters.pools.particleCapacity = MAX_PUFFS + MAX_SPARKS + MAX_CHIPS + MAX_SKID_MARKS;
  });

  return (
    <group name="vehicle-effects-pool">
      <instancedMesh ref={puffMeshRef} args={[undefined, undefined, MAX_PUFFS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={puffTex}
          vertexColors
          transparent
          opacity={0.42}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
      <instancedMesh ref={sparkMeshRef} args={[undefined, undefined, MAX_SPARKS]} frustumCulled={false}>
        <boxGeometry args={[0.014, 0.014, 0.2]} />
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </instancedMesh>
      <instancedMesh ref={chipMeshRef} args={[undefined, undefined, MAX_CHIPS]} frustumCulled={false}>
        <dodecahedronGeometry args={[0.5, 0]} />
        <meshBasicMaterial vertexColors />
      </instancedMesh>
      <instancedMesh ref={skidMeshRef} args={[undefined, undefined, MAX_SKID_MARKS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          color="#18191b"
          transparent
          opacity={0.46}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
        />
      </instancedMesh>
    </group>
  );
};
