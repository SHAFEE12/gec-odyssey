import React, { useMemo } from 'react';
import * as THREE from 'three';
import { CAMPUS_WAYPOINTS } from '../npc/campusWaypoints';
import { CAMPUS_INTERACTABLES } from '../world/Interactables';
import { RACE_TRACKS } from '../racing/raceTracks';
import { useDevDebugStore } from './devDebugStore';

/**
 * DEV-ONLY 3D visualizers for NPC waypoint graph, E-key interaction radii,
 * and Ring Road racing line / waypoints / checkpoint boundaries.
 */
export const DevVisualizers: React.FC = () => {
  const showNpcGraph = useDevDebugStore((s) => s.showNpcGraph);
  const showInteractZones = useDevDebugStore((s) => s.showInteractZones);
  const showRacingDiagnostics = useDevDebugStore((s) => s.showRacingDiagnostics);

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
