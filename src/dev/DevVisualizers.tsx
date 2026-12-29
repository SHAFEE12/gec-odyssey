import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CAMPUS_WAYPOINTS } from '../npc/campusWaypoints';
import { CAMPUS_INTERACTABLES } from '../world/Interactables';
import { RACE_TRACKS } from '../racing/raceTracks';
import { liveVehicleIkDebug } from '../vehicles/VehicleGltfViews';
import { useDevDebugStore } from './devDebugStore';

const SKELETON_PAIRS: readonly [string, string][] = [
  ['Hips', 'Spine'],
  ['Spine', 'Spine1'],
  ['Spine1', 'Spine2'],
  ['Spine2', 'Neck'],
  ['Neck', 'Head'],
  ['Spine2', 'LeftShoulder'],
  ['LeftShoulder', 'LeftArm'],
  ['LeftArm', 'LeftForeArm'],
  ['LeftForeArm', 'LeftHand'],
  ['Spine2', 'RightShoulder'],
  ['RightShoulder', 'RightArm'],
  ['RightArm', 'RightForeArm'],
  ['RightForeArm', 'RightHand'],
  ['Hips', 'LeftUpLeg'],
  ['LeftUpLeg', 'LeftLeg'],
  ['LeftLeg', 'LeftFoot'],
  ['LeftFoot', 'LeftToeBase'],
  ['Hips', 'RightUpLeg'],
  ['RightUpLeg', 'RightLeg'],
  ['RightLeg', 'RightFoot'],
  ['RightFoot', 'RightToeBase'],
];

const VehicleIkAndSkeletonVisualizer: React.FC = () => {
  const skeletonLineRef = useRef<THREE.LineSegments>(null);
  const bboxRef = useRef<THREE.LineSegments>(null);
  const markerRefs = useRef<(THREE.Mesh | null)[]>([]);

  const skeletonGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(SKELETON_PAIRS.length * 2 * 3), 3)
    );
    return geo;
  }, []);

  const bboxGeo = useMemo(() => {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const edges = new THREE.EdgesGeometry(unitBox);
    unitBox.dispose();
    return edges;
  }, []);

  const scratch = useMemo(
    () => ({
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      box: new THREE.Box3(),
      size: new THREE.Vector3(),
      center: new THREE.Vector3(),
    }),
    []
  );

  useFrame(() => {
    const dbg = liveVehicleIkDebug;
    const root = dbg.riderRoot;
    const frame = dbg.vehicleFrame;
    const visible = Boolean(dbg.active && root && frame);

    if (skeletonLineRef.current) {
      skeletonLineRef.current.visible = visible;
      if (visible && root) {
        const attr = skeletonGeo.getAttribute('position') as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        for (let i = 0; i < SKELETON_PAIRS.length; i++) {
          const [nA, nB] = SKELETON_PAIRS[i];
          const bA = root.getObjectByName(nA);
          const bB = root.getObjectByName(nB);
          if (bA && bB) {
            bA.getWorldPosition(scratch.a);
            bB.getWorldPosition(scratch.b);
            const off = i * 6;
            arr[off] = scratch.a.x;
            arr[off + 1] = scratch.a.y;
            arr[off + 2] = scratch.a.z;
            arr[off + 3] = scratch.b.x;
            arr[off + 4] = scratch.b.y;
            arr[off + 5] = scratch.b.z;
          }
        }
        attr.needsUpdate = true;
      }
    }

    if (bboxRef.current) {
      bboxRef.current.visible = visible;
      if (visible && frame) {
        scratch.box.setFromObject(frame);
        if (!scratch.box.isEmpty()) {
          scratch.box.getSize(scratch.size);
          scratch.box.getCenter(scratch.center);
          bboxRef.current.position.copy(scratch.center);
          bboxRef.current.scale.copy(scratch.size);
        }
      }
    }

    const targets: readonly [number, number, number][] = [
      dbg.seatWorld,
      dbg.leftGripWorld,
      dbg.rightGripWorld,
      dbg.leftFootWorld,
      dbg.rightFootWorld,
      dbg.leftKneePoleWorld,
      dbg.rightKneePoleWorld,
      dbg.hipWorld,
      dbg.headWorld,
    ];
    for (let i = 0; i < targets.length; i++) {
      const m = markerRefs.current[i];
      if (!m) continue;
      m.visible = visible;
      if (visible) {
        m.position.set(targets[i][0], targets[i][1], targets[i][2]);
      }
    }
  });

  const markerColors = [
    '#eab308', // seat target
    '#38bdf8', // left grip IK
    '#38bdf8', // right grip IK
    '#fb7185', // left foot IK
    '#fb7185', // right foot IK
    '#a855f7', // left knee pole
    '#a855f7', // right knee pole
    '#facc15', // live Hips bone
    '#22c55e', // live Head bone
  ];

  return (
    <group name="dev-vehicle-ik-skeleton-visualizer">
      <lineSegments ref={skeletonLineRef} geometry={skeletonGeo} frustumCulled={false}>
        <lineBasicMaterial color="#22d3ee" depthTest={false} />
      </lineSegments>
      <lineSegments ref={bboxRef} geometry={bboxGeo} frustumCulled={false}>
        <lineBasicMaterial color="#fde047" depthTest={false} />
      </lineSegments>
      {markerColors.map((color, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            markerRefs.current[idx] = el;
          }}
          visible={false}
          renderOrder={99}
        >
          <sphereGeometry args={[0.026, 8, 6]} />
          <meshBasicMaterial color={color} depthTest={false} />
        </mesh>
      ))}
    </group>
  );
};

/**
 * DEV-ONLY 3D visualizers for NPC waypoint graph, E-key interaction radii,
 * Ring Road racing line, and Vehicle Calibration skeleton / IK / bounding box targets.
 */
export const DevVisualizers: React.FC = () => {
  const showNpcGraph = useDevDebugStore((s) => s.showNpcGraph);
  const showInteractZones = useDevDebugStore((s) => s.showInteractZones);
  const showRacingDiagnostics = useDevDebugStore((s) => s.showRacingDiagnostics);
  const showVehicleContacts = useDevDebugStore((s) => s.showVehicleContacts);
  const showVehicleCalibration = useDevDebugStore((s) => s.showVehicleCalibration);

  const raceLineGeometry = useMemo(() => {
    const track = RACE_TRACKS.ring_road_ccw;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < track.waypoints.length; i++) {
      const a = track.waypoints[i];
      const b = track.waypoints[(i + 1) % track.waypoints.length];
      pts.push(new THREE.Vector3(a.x, 0.35, a.z));
      pts.push(new THREE.Vector3(b.x, 0.35, b.z));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  const lineGeometry = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const seen = new Set<string>();
    for (const wp of Object.values(CAMPUS_WAYPOINTS)) {
      for (const nbId of wp.neighbors) {
        const key = [wp.id, nbId].sort().join('--');
        if (seen.has(key)) continue;
        seen.add(key);
        const nb = CAMPUS_WAYPOINTS[nbId];
        if (!nb) continue;
        pts.push(new THREE.Vector3(wp.x, wp.y + 0.35, wp.z));
        pts.push(new THREE.Vector3(nb.x, nb.y + 0.35, nb.z));
      }
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  return (
    <group name="dev-debug-visualizers">
      {(showVehicleContacts || showVehicleCalibration) && <VehicleIkAndSkeletonVisualizer />}

      {showNpcGraph && (
        <group>
          <lineSegments geometry={lineGeometry}>
            <lineBasicMaterial color="#f472b6" />
          </lineSegments>
          {Object.values(CAMPUS_WAYPOINTS).map((wp) => (
            <mesh key={wp.id} position={[wp.x, wp.y + 0.4, wp.z]}>
              <sphereGeometry args={[0.25, 8, 8]} />
              <meshBasicMaterial color="#ec4899" />
            </mesh>
          ))}
        </group>
      )}

      {showInteractZones && (
        <group>
          {CAMPUS_INTERACTABLES.map((item) => (
            <mesh
              key={item.id}
              position={[item.position[0], item.position[1] - 0.6, item.position[2]]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[Math.max(0.2, item.radius - 0.12), item.radius, 24]} />
              <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} />
            </mesh>
          ))}
        </group>
      )}

      {showRacingDiagnostics && (
        <group name="dev-racing-diagnostics">
          <lineSegments geometry={raceLineGeometry}>
            <lineBasicMaterial color="#facc15" />
          </lineSegments>
          {RACE_TRACKS.ring_road_ccw.waypoints.map((wp) => (
            <mesh key={wp.id} position={[wp.x, 0.45, wp.z]}>
              <sphereGeometry args={[0.32, 8, 8]} />
              <meshBasicMaterial color={wp.cornerAngleDeg > 0 ? '#ef4444' : '#facc15'} />
            </mesh>
          ))}
          {RACE_TRACKS.ring_road_ccw.checkpoints.map((cp) => (
            <mesh
              key={cp.id}
              position={[cp.x, 0.25, cp.z]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <ringGeometry args={[cp.radius - 0.22, cp.radius, 28]} />
              <meshBasicMaterial
                color={cp.isFinishLine ? '#22c55e' : '#38bdf8'}
                side={THREE.DoubleSide}
              />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
};
