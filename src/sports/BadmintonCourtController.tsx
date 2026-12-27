import React, { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import { useGameStore } from '../state/gameStore';
import { useCharacterStore } from '../character/characterStore';
import { StylizedCharacterMesh } from '../character/StylizedCharacterMesh';
import {
  computeShotVelocity,
  COURT,
  ShuttleState,
  stepShuttlePhysics,
} from './badmintonEngine';
import { useBadmintonStore } from './badmintonStore';
import { BADMINTON_DIFFICULTIES } from './sportTypes';

/**
 * Live GEC Badminton Championship court controller placed directly inside
 * the existing South Badminton Court (X: 21, Z: 23.5).
 */
export const BadmintonCourtController: React.FC = () => {
  const { camera } = useThree();
  const phase = useGameStore((s) => s.phase);
  const appearance = useCharacterStore((s) => s.appearance);
  const matchState = useBadmintonStore((s) => s.matchState);
  const difficulty = useBadmintonStore((s) => s.difficulty);
  const server = useBadmintonStore((s) => s.server);
  const countdownSec = useBadmintonStore((s) => s.countdownSec);
  const setCountdown = useBadmintonStore((s) => s.setCountdown);
  const beginServe = useBadmintonStore((s) => s.beginServe);
  const beginRally = useBadmintonStore((s) => s.beginRally);
  const scorePoint = useBadmintonStore((s) => s.scorePoint);
  const nextServeAfterPoint = useBadmintonStore((s) => s.nextServeAfterPoint);

  const playerRef = useRef<THREE.Group>(null);
  const opponentRef = useRef<THREE.Group>(null);
  const shuttleRef = useRef<THREE.Mesh>(null);

  const playerPos = useRef({ x: COURT.centerX, z: COURT.centerZ + 4.2 });
  const opponentPos = useRef({ x: COURT.centerX, z: COURT.centerZ - 4.2 });
  const shuttle = useRef<ShuttleState>({
    x: COURT.centerX,
    y: 1.25,
    z: COURT.centerZ + 3.6,
    vx: 0,
    vy: 0,
    vz: 0,
    lastHitter: 'player',
  });

  const countdownTimer = useRef(0);
  const pointPauseTimer = useRef(0);
  const aiServeTimer = useRef(0);
  const aiReactTimer = useRef(0);
  const desiredCamPosRef = useRef(new THREE.Vector3());
  const isMatchActive = matchState !== 'AVAILABLE' && matchState !== 'CANCELLED';

  // Reset positions on new match / serve
  useEffect(() => {
    if (matchState === 'COUNTDOWN' || matchState === 'SERVING') {
      playerPos.current = { x: COURT.centerX, z: COURT.centerZ + 4.4 };
      opponentPos.current = { x: COURT.centerX, z: COURT.centerZ - 4.4 };
      const pServe = server === 'player';
      shuttle.current = {
        x: pServe ? COURT.centerX : COURT.centerX,
        y: 1.35,
        z: pServe ? COURT.centerZ + 3.8 : COURT.centerZ - 3.8,
        vx: 0,
        vy: 0,
        vz: 0,
        lastHitter: server,
      };
      aiServeTimer.current = 0;
      aiReactTimer.current = 0;
    }
  }, [matchState, server]);

  // Input listeners for Serve (Space), Normal Shot (Left Click), Smash (Right Click)
  useEffect(() => {
    if (!isMatchActive) return;

    const performPlayerShot = (isSmash: boolean) => {
      const s = useBadmintonStore.getState();
      if (s.matchState !== 'PLAYING') return;
      const dx = shuttle.current.x - playerPos.current.x;
      const dz = shuttle.current.z - playerPos.current.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 3.1 || shuttle.current.z < COURT.netZ - 0.5) return;

      const aimX = COURT.centerX + (Math.random() - 0.5) * 3.8;
      const aimZ = COURT.centerZ - (isSmash ? 4.2 : 4.8 + Math.random() * 1.2);
      const vel = computeShotVelocity(shuttle.current.x, shuttle.current.z, aimX, aimZ, isSmash, 1.0);
      shuttle.current.vx = vel.vx;
      shuttle.current.vy = vel.vy;
      shuttle.current.vz = vel.vz;
      shuttle.current.lastHitter = 'player';
      audioManager.playBadmintonHit(isSmash);
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const s = useBadmintonStore.getState();
      if (s.matchState === 'SERVING' && s.server === 'player') {
        const vel = computeShotVelocity(
          shuttle.current.x,
          shuttle.current.z,
          COURT.centerX + (Math.random() - 0.5) * 2.4,
          COURT.centerZ - 4.0,
          false,
          1.0
        );
        shuttle.current.vx = vel.vx;
        shuttle.current.vy = vel.vy;
        shuttle.current.vz = vel.vz;
        shuttle.current.lastHitter = 'player';
        audioManager.playBadmintonServe();
        beginRally();
      }
    };

    const handleMouse = (e: MouseEvent) => {
      if (e.button === 0) performPlayerShot(false);
      if (e.button === 2) performPlayerShot(true);
    };

    const preventContext = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleMouse);
    window.addEventListener('contextmenu', preventContext);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleMouse);
      window.removeEventListener('contextmenu', preventContext);
    };
  }, [isMatchActive, beginRally]);

  useFrame((_, delta) => {
    if (!isMatchActive || phase !== 'playing') return;
    const dt = Math.min(delta, 0.05);
    const diffCfg = BADMINTON_DIFFICULTIES[difficulty];

    // Smooth broadcast badminton camera keeping both players, net, and shuttle visible
    desiredCamPosRef.current.set(
      COURT.centerX + (playerPos.current.x - COURT.centerX) * 0.35,
      4.6,
      COURT.centerZ + 11.4
    );
    camera.position.lerp(desiredCamPosRef.current, 1 - Math.exp(-6 * dt));
    camera.lookAt(COURT.centerX, 1.1, COURT.centerZ + 0.3);

    // Player court movement (clamped to player's court half)
    const keys = inputManager.getKeys();
    const moveSpeed = keys.sprint ? 7.2 : 5.0;
    const mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const mz = (keys.backward ? 1 : 0) - (keys.forward ? 1 : 0);
    playerPos.current.x = THREE.MathUtils.clamp(
      playerPos.current.x + mx * moveSpeed * dt,
      COURT.centerX - COURT.halfWidth - 0.6,
      COURT.centerX + COURT.halfWidth + 0.6
    );
    playerPos.current.z = THREE.MathUtils.clamp(
      playerPos.current.z + mz * moveSpeed * dt,
      COURT.netZ + 0.7,
      COURT.centerZ + COURT.halfLength + 0.4
    );

    if (matchState === 'COUNTDOWN') {
      countdownTimer.current += dt;
      if (countdownTimer.current >= 1.0) {
        countdownTimer.current = 0;
        if (countdownSec <= 1) beginServe();
        else setCountdown(countdownSec - 1);
      }
    } else if (matchState === 'SERVING') {
      if (server === 'player') {
        shuttle.current.x = playerPos.current.x + 0.35;
        shuttle.current.z = playerPos.current.z - 0.35;
        shuttle.current.y = 1.25;
      } else {
        aiServeTimer.current += dt;
        if (aiServeTimer.current >= 1.1) {
          aiServeTimer.current = 0;
          const vel = computeShotVelocity(
            shuttle.current.x,
            shuttle.current.z,
            COURT.centerX + (Math.random() - 0.5) * 3.0,
            COURT.centerZ + 3.8,
            false,
            diffCfg.shotPower
          );
          shuttle.current.vx = vel.vx;
          shuttle.current.vy = vel.vy;
          shuttle.current.vz = vel.vz;
          shuttle.current.lastHitter = 'opponent';
          audioManager.playBadmintonServe();
          beginRally();
        }
      }
    } else if (matchState === 'PLAYING') {
      // Deterministic AI tracking shuttle when heading toward opponent half
      const targetX =
        shuttle.current.vz < 0
          ? THREE.MathUtils.clamp(
              shuttle.current.x,
              COURT.centerX - COURT.halfWidth,
              COURT.centerX + COURT.halfWidth
            )
          : COURT.centerX;
      const targetZ =
        shuttle.current.vz < 0
          ? THREE.MathUtils.clamp(
              shuttle.current.z,
              COURT.centerZ - COURT.halfLength + 0.6,
              COURT.netZ - 1.2
            )
          : COURT.centerZ - 4.0;

      const odx = targetX - opponentPos.current.x;
      const odz = targetZ - opponentPos.current.z;
      const odist = Math.hypot(odx, odz);
      if (odist > 0.1) {
        const step = Math.min(odist, diffCfg.aiSpeed * dt);
        opponentPos.current.x += (odx / odist) * step;
        opponentPos.current.z += (odz / odist) * step;
      }

      // Advance shuttle physics
      const res = stepShuttlePhysics(shuttle.current, dt);
      if (res.pointWinner) {
        scorePoint(res.pointWinner, res.reason);
        const bmAfter = useBadmintonStore.getState();
        if (bmAfter.matchState === 'COMPLETED' && bmAfter.winner) {
          audioManager.playBadmintonMatchEnd(bmAfter.winner === 'player');
        } else {
          audioManager.playBadmintonPoint(res.pointWinner === 'player');
        }
        pointPauseTimer.current = 0;
      } else if (
        shuttle.current.lastHitter === 'player' &&
        shuttle.current.z < COURT.netZ - 0.4
      ) {
        const hitDist = Math.hypot(
          shuttle.current.x - opponentPos.current.x,
          shuttle.current.z - opponentPos.current.z
        );
        if (hitDist < 1.9 && shuttle.current.y > 0.35 && shuttle.current.y < 2.6) {
          aiReactTimer.current += dt;
          if (aiReactTimer.current >= diffCfg.reactionSec * 0.25) {
            aiReactTimer.current = 0;
            const makeMistake = Math.random() < diffCfg.errorRate;
            const aimX = makeMistake
              ? COURT.centerX + (Math.random() > 0.5 ? 4.2 : -4.2) // hit wide!
              : COURT.centerX + (Math.random() - 0.5) * 4.2;
            const aimZ = COURT.centerZ + (3.2 + Math.random() * 2.6);
            const vel = computeShotVelocity(
              shuttle.current.x,
              shuttle.current.z,
              aimX,
              aimZ,
              !makeMistake && Math.random() < 0.25,
              diffCfg.shotPower
            );
            shuttle.current.vx = vel.vx;
            shuttle.current.vy = vel.vy;
            shuttle.current.vz = vel.vz;
            shuttle.current.lastHitter = 'opponent';
            audioManager.playBadmintonHit(false);
          }
        }
      }
    } else if (matchState === 'POINT_SCORED') {
      pointPauseTimer.current += dt;
      if (pointPauseTimer.current >= 1.4) {
        nextServeAfterPoint();
      }
    }

    // Update 3D meshes
    if (playerRef.current) {
      playerRef.current.position.set(playerPos.current.x, 0, playerPos.current.z);
    }
    if (opponentRef.current) {
      opponentRef.current.position.set(opponentPos.current.x, 0, opponentPos.current.z);
    }
    if (shuttleRef.current) {
      shuttleRef.current.position.set(shuttle.current.x, shuttle.current.y, shuttle.current.z);
    }
  });

  // Always show idle NPC opponent waiting at court edge when no match is active
  if (!isMatchActive) {
    return (
      <group position={[COURT.centerX, 0, COURT.centerZ - 4.0]}>
        <mesh position={[0, 1.54, 0]}>
          <sphereGeometry args={[0.16, 10, 10]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.78} />
        </mesh>
        <mesh position={[0, 1.05, 0]} castShadow>
          <boxGeometry args={[0.42, 0.56, 0.24]} />
          <meshStandardMaterial color="#0d9488" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.42, 0]}>
          <boxGeometry args={[0.3, 0.72, 0.2]} />
          <meshStandardMaterial color="#1f2937" roughness={0.85} />
        </mesh>
      </group>
    );
  }

  return (
    <group name="badminton-match-active">
      {/* Player with Customized Appearance & Racket (facing North -Z) */}
      <group
        ref={playerRef}
        position={[playerPos.current.x, 0, playerPos.current.z]}
        rotation={[0, Math.PI, 0]}
      >
        <StylizedCharacterMesh appearance={appearance} showRacket racketColor="#f59e0b" />
      </group>

      {/* Opponent NPC with Racket */}
      <group ref={opponentRef} position={[opponentPos.current.x, 0, opponentPos.current.z]}>
        <mesh position={[0, 1.54, 0]} castShadow>
          <sphereGeometry args={[0.16, 10, 10]} />
          <meshStandardMaterial color="#d8a27c" roughness={0.78} />
        </mesh>
        <mesh position={[0, 1.05, 0]} castShadow>
          <boxGeometry args={[0.42, 0.56, 0.24]} />
          <meshStandardMaterial color="#0d9488" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.42, 0]}>
          <boxGeometry args={[0.3, 0.72, 0.2]} />
          <meshStandardMaterial color="#1f2937" roughness={0.85} />
        </mesh>
        <mesh position={[-0.34, 1.15, 0.35]} rotation={[-0.5, 0, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.65, 6]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
        <mesh position={[-0.34, 1.38, 0.62]} rotation={[-0.5, 0, 0]}>
          <torusGeometry args={[0.16, 0.02, 6, 14]} />
          <meshStandardMaterial color="#2dd4bf" />
        </mesh>
      </group>

      {/* Shuttlecock */}
      <mesh ref={shuttleRef} position={[shuttle.current.x, shuttle.current.y, shuttle.current.z]} castShadow>
        <coneGeometry args={[0.11, 0.22, 8]} />
        <meshStandardMaterial color="#ffffff" emissive="#fef08a" emissiveIntensity={0.65} />
      </mesh>
    </group>
  );
};
