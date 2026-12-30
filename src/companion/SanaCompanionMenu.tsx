import React, { useMemo, useState } from 'react';
import { inputManager } from '../input/inputManager';
import { livePlayerTransform, liveVehiclePositions, useGameStore } from '../state/gameStore';
import { useStoryStore } from '../story/storyStore';
import { liveVehicleMotionById } from '../vehicles/vehicleAnimationStateMachine';
import { PARKED_VEHICLES, SAFE_EXIT_MAX_SPEED_MS, VEHICLE_CONFIGS } from '../vehicles/vehicleRegistry';
import {
  findNearbySharedSeat,
  SANA_CONTEXTUAL_LINES,
  useSanaCompanionStore,
} from './sanaCompanionStore';

/**
 * Compact, GTA-inspired contextual companion interaction menu when speaking with Sana.
 * Gates contextual options ("Sit together", "Ride with me", "Follow in another vehicle")
 * by actual seat/vehicle availability and clear user feedback.
 */
export const SanaCompanionMenu: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const playerMode = useGameStore((s) => s.playerMode);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const selectedStoryVehicleId = useStoryStore((s) => s.selectedVehicleId);

  const state = useSanaCompanionStore((s) => s.state);
  const menuOpen = useSanaCompanionStore((s) => s.menuOpen);
  const convTopic = useSanaCompanionStore((s) => s.convTopic);
  const convLineIndex = useSanaCompanionStore((s) => s.convLineIndex);
  const targetVehicleId = useSanaCompanionStore((s) => s.targetVehicleId);

  const closeMenu = useSanaCompanionStore((s) => s.closeMenu);
  const cycleContextualChat = useSanaCompanionStore((s) => s.cycleContextualChat);
  const commandComeWithMe = useSanaCompanionStore((s) => s.commandComeWithMe);
  const commandWaitHere = useSanaCompanionStore((s) => s.commandWaitHere);
  const commandSitTogether = useSanaCompanionStore((s) => s.commandSitTogether);
  const commandStandFromSeat = useSanaCompanionStore((s) => s.commandStandFromSeat);
  const commandBoardVehicle = useSanaCompanionStore((s) => s.commandBoardVehicle);
  const commandFollowInVehicle = useSanaCompanionStore((s) => s.commandFollowInVehicle);
  const parkAndDismountSeparateVehicle = useSanaCompanionStore(
    (s) => s.parkAndDismountSeparateVehicle
  );
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const [showVehiclePicker, setShowVehiclePicker] = useState(false);

  const nearbySeat = useMemo(
    () =>
      menuOpen
        ? findNearbySharedSeat(livePlayerTransform.x, livePlayerTransform.y, livePlayerTransform.z, 5.5)
        : null,
    [menuOpen]
  );

  // Compute nearest compatible stopped 2+ seat vehicle for shared riding AND available motorcycles for separate following
  const vehicleOptions = useMemo(() => {
    if (!menuOpen) {
      return {
        sharedRideTarget: null as { id: string; label: string; mountPos: [number, number, number]; stopped: boolean } | null,
        convoyMotos: [] as Array<{ id: string; label: string; dist: number; mountPos: [number, number, number] }>,
        hasUnsupportedVehicleOnly: false,
      };
    }

    let sharedRideTarget: { id: string; label: string; mountPos: [number, number, number]; stopped: boolean } | null = null;
    let bestSharedScore = Infinity;
    const convoyMotos: Array<{ id: string; label: string; dist: number; mountPos: [number, number, number] }> = [];
    let hasUnsupportedVehicleOnly = false;
    const preferredVehicleId = activeVehicleId ?? selectedStoryVehicleId;

    for (const v of PARKED_VEHICLES) {
      const vp = liveVehiclePositions[v.instanceId];
      if (!vp) continue;
      const cfg = VEHICLE_CONFIGS[v.configId];
      const dist = Math.hypot(vp.x - livePlayerTransform.x, vp.z - livePlayerTransform.z);
      const motion = liveVehicleMotionById[v.instanceId];
      const stopped = !motion || Math.abs(motion.speedMs) <= SAFE_EXIT_MAX_SPEED_MS;

      // Shared ride: motorcycles & cars within 30m (prioritize player's current/recent vehicle)
      if ((cfg.kind === 'motorcycle' || cfg.kind === 'car') && dist <= 30.0) {
        const score = v.instanceId === preferredVehicleId ? dist * 0.25 : dist;
        if (score < bestSharedScore) {
          bestSharedScore = score;
          const rightX = Math.cos(vp.yaw);
          const rightZ = -Math.sin(vp.yaw);
          const side = cfg.kind === 'car' ? 1.25 : 0.80;
          sharedRideTarget = {
            id: v.instanceId,
            label: v.label,
            mountPos: [vp.x + rightX * side, 0.04, vp.z + rightZ * side],
            stopped,
          };
        }
      }

      // Separate-vehicle following: Stage 3 supports compatible motorcycles not driven by player
      if (dist <= 30 && v.instanceId !== activeVehicleId) {
        if (cfg.kind === 'motorcycle' && stopped) {
          const rightX = Math.cos(vp.yaw);
          const rightZ = -Math.sin(vp.yaw);
          convoyMotos.push({
            id: v.instanceId,
            label: v.label,
            dist,
            mountPos: [vp.x - rightX * 0.85, 0.04, vp.z - rightZ * 0.85],
          });
        } else if (cfg.kind !== 'motorcycle') {
          hasUnsupportedVehicleOnly = true;
        }
      }
    }

    convoyMotos.sort((a, b) => a.dist - b.dist);
    return { sharedRideTarget, convoyMotos, hasUnsupportedVehicleOnly };
  }, [menuOpen, activeVehicleId, selectedStoryVehicleId]);

  if (phase !== 'playing' || !menuOpen) return null;

  const linesPool = SANA_CONTEXTUAL_LINES[convTopic] ?? SANA_CONTEXTUAL_LINES.general;
  const activeExchange = linesPool[convLineIndex % linesPool.length];

  const handleClose = () => {
    setShowVehiclePicker(false);
    closeMenu();
    inputManager.reset();
  };

  return (
    <div className="dialogue-overlay" role="dialog" aria-modal="true" aria-label="Companion Menu — Sana">
      <div className="dialogue-card" style={{ width: 'min(480px, 92vw)' }}>
        <div className="dialogue-header">
          <div>
            <div className="dialogue-name">Sana</div>
            <div className="dialogue-role">Companion · {state.replace('_', ' ')}</div>
          </div>
          <button
            type="button"
            className="aaa-choice"
            style={{ padding: '4px 10px', fontSize: '0.78rem' }}
            onClick={() => cycleContextualChat()}
          >
            Chat
          </button>
        </div>

        <div
          style={{
            background: 'rgba(15, 23, 42, 0.55)',
            borderRadius: 8,
            padding: '10px 12px',
            marginBottom: 12,
            fontSize: '0.9rem',
            lineHeight: 1.45,
          }}
        >
          {activeExchange.map((line, i) => (
            <div key={i} style={{ marginBottom: i === 0 ? 6 : 0 }}>
              <strong style={{ color: line.speaker === 'Sana' ? '#7ea89a' : '#e5b869' }}>
                {line.speaker}:{' '}
              </strong>
              <span>{line.text}</span>
            </div>
          ))}
        </div>

        {showVehiclePicker ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: '0.82rem', color: '#cbd5e1', marginBottom: 2 }}>
              Select a compatible motorcycle for Sana (motorcycles supported first):
            </div>
            {vehicleOptions.convoyMotos.map((m) => (
              <button
                key={m.id}
                type="button"
                className="aaa-choice active"
                onClick={() => {
                  setShowVehiclePicker(false);
                  commandFollowInVehicle(m.id, m.mountPos);
                }}
              >
                {m.label} ({Math.round(m.dist)}m)
              </button>
            ))}
            <button
              type="button"
              className="aaa-choice"
              onClick={() => setShowVehiclePicker(false)}
            >
              Back
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button
              type="button"
              className={`aaa-choice ${state === 'waiting' || state === 'sitting' || state === 'driving_separate' ? 'active' : ''}`}
              onClick={() => {
                if (state === 'driving_separate' && targetVehicleId) {
                  const vp = liveVehiclePositions[targetVehicleId];
                  parkAndDismountSeparateVehicle(
                    [vp?.x ?? livePlayerTransform.x + 1.5, 0.04, vp?.z ?? livePlayerTransform.z],
                    vp?.yaw ?? livePlayerTransform.yaw
                  );
                } else {
                  commandComeWithMe();
                }
              }}
            >
              {state === 'sitting' ? 'Stand & Come with me' : 'Come with me'}
            </button>

            <button
              type="button"
              className="aaa-choice"
              disabled={state === 'waiting'}
              onClick={() => {
                if (state === 'sitting') commandStandFromSeat();
                commandWaitHere();
              }}
            >
              Wait here
            </button>

            <button
              type="button"
              className={`aaa-choice ${nearbySeat ? 'active' : ''}`}
              disabled={!nearbySeat || playerMode !== 'ON_FOOT'}
              title={
                nearbySeat
                  ? `Sit together at ${nearbySeat.label}`
                  : 'Move close to a campus bench or canteen table first'
              }
              onClick={() => {
                if (nearbySeat) {
                  commandSitTogether(nearbySeat);
                }
              }}
            >
              {nearbySeat ? `Sit together (${nearbySeat.kind === 'canteen' ? 'Canteen' : 'Bench'})` : 'Sit together (No seat nearby)'}
            </button>

            <button
              type="button"
              className={`aaa-choice ${vehicleOptions.sharedRideTarget?.stopped ? 'active' : ''}`}
              disabled={!vehicleOptions.sharedRideTarget || !vehicleOptions.sharedRideTarget.stopped || state === 'riding_passenger'}
              title={
                !vehicleOptions.sharedRideTarget
                  ? 'No motorcycle or car within 30m'
                  : !vehicleOptions.sharedRideTarget.stopped
                    ? 'Stop the vehicle first before boarding'
                    : `Board ${vehicleOptions.sharedRideTarget.label}`
              }
              onClick={() => {
                if (vehicleOptions.sharedRideTarget?.stopped) {
                  commandBoardVehicle(
                    vehicleOptions.sharedRideTarget.id,
                    vehicleOptions.sharedRideTarget.mountPos
                  );
                }
              }}
            >
              {state === 'riding_passenger'
                ? 'Riding together'
                : !vehicleOptions.sharedRideTarget
                  ? 'Ride with me (No 2-seat vehicle)'
                  : !vehicleOptions.sharedRideTarget.stopped
                    ? 'Ride with me (Stop first)'
                    : 'Ride with me'}
            </button>

            <button
              type="button"
              className={`aaa-choice ${vehicleOptions.convoyMotos.length > 0 ? 'active' : ''}`}
              disabled={vehicleOptions.convoyMotos.length === 0}
              title={
                vehicleOptions.convoyMotos.length > 0
                  ? 'Choose a nearby motorcycle for Sana to ride behind you'
                  : vehicleOptions.hasUnsupportedVehicleOnly
                    ? 'Only motorcycles are currently supported for separate following'
                    : 'Park near a free motorcycle (< 30m) first'
              }
              onClick={() => setShowVehiclePicker(true)}
            >
              {vehicleOptions.convoyMotos.length > 0
                ? 'Follow in another vehicle'
                : vehicleOptions.hasUnsupportedVehicleOnly
                  ? 'Follow in vehicle (Moto only)'
                  : 'Follow in another vehicle'}
            </button>

            <button
              type="button"
              className="aaa-choice"
              title="Exit to the Main Menu"
              onClick={() => {
                setShowVehiclePicker(false);
                closeMenu();
                inputManager.reset();
                returnToMenu();
              }}
            >
              Exit Game
            </button>
          </div>
        )}

        <div className="dialogue-actions" style={{ marginTop: 12 }}>
          <button type="button" className="aaa-choice" onClick={handleClose}>
            Close [E / Esc]
          </button>
        </div>
      </div>
    </div>
  );
};
