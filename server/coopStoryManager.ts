import {
  COOP_ROLE_ORDER,
  CoopRoleId,
  CoopStoryActionRequest,
  CoopStorySnapshot,
} from '../shared/story/coopStoryTypes';
import type { GameRoom } from './roomManager';

const COOP_DESTINATION = { x: 300, z: 28, radius: 26 };

export function createEmptyCoopStoryState(): CoopStorySnapshot {
  return {
    active: false,
    chapterId: 'ch1_coop_signal',
    sceneId: 'coop_briefing',
    objectiveLabel: 'Assemble at the Main Gate to start Co-op Chapter One.',
    marker: [0, 68],
    rolesByPlayerId: {},
    completedObjectiveIds: [],
    arrivedPlayerIds: [],
    groupVehicleIds: [],
    activeConversation: null,
    activeDecision: null,
    challenge: null,
    revision: 0,
    statusLabel: 'sync_preview',
  };
}

export class CoopStoryManager {
  public assignRoles(room: GameRoom): void {
    const coop = room.world.coopStory;
    const orderedIds = Array.from(room.players.keys());
    const roles: Record<string, CoopRoleId> = {};
    orderedIds.forEach((pid, idx) => {
      roles[pid] = COOP_ROLE_ORDER[idx % COOP_ROLE_ORDER.length];
    });
    coop.rolesByPlayerId = roles;
    coop.revision += 1;
  }

  public handleAction(
    room: GameRoom,
    playerId: string,
    req: CoopStoryActionRequest
  ): { ok: boolean; error?: string } {
    const coop = room.world.coopStory;

    if (req.kind === 'start') {
      if (room.hostPlayerId !== playerId) {
        return { ok: false, error: 'Only the room host can start Co-op Story.' };
      }
      this.assignRoles(room);
      coop.active = true;
      coop.chapterId = 'ch1_coop_signal';
      coop.sceneId = 'coop_briefing';
      coop.objectiveLabel = 'Read the intercepted signal together and confirm readiness.';
      coop.marker = [0, 68];
      coop.completedObjectiveIds = [];
      coop.arrivedPlayerIds = [];
      coop.groupVehicleIds = [];
      coop.statusLabel = 'sync_preview';
      coop.activeConversation = {
        id: 'coop_beat_1',
        speakerName: 'Comms Intercept',
        text: 'Meera’s last campus ping routed east past the Main Gate toward the Old Brick Kiln Yard. Coordinate vehicles and head out together.',
        ackedByPlayerIds: [],
      };
      coop.activeDecision = null;
      coop.challenge = null;
      coop.revision += 1;
      return { ok: true };
    }

    if (req.kind === 'stop') {
      if (room.hostPlayerId !== playerId) {
        return { ok: false, error: 'Only the room host can end Co-op Story.' };
      }
      room.world.coopStory = createEmptyCoopStoryState();
      return { ok: true };
    }

    if (!coop.active) {
      return { ok: false, error: 'Co-op Story is not active.' };
    }

    if (req.kind === 'ack_conversation' && coop.activeConversation) {
      if (!coop.activeConversation.ackedByPlayerIds.includes(playerId)) {
        coop.activeConversation.ackedByPlayerIds.push(playerId);
      }
      const connectedIds = this.getConnectedPlayerIds(room);
      const allAcked =
        connectedIds.length > 0 &&
        connectedIds.every((id) => coop.activeConversation!.ackedByPlayerIds.includes(id));

      if (allAcked || room.hostPlayerId === playerId && coop.activeConversation.ackedByPlayerIds.length >= connectedIds.length) {
        if (coop.sceneId === 'coop_briefing') {
          coop.sceneId = 'coop_convoy';
          coop.completedObjectiveIds.push('coop_obj_briefing');
          coop.objectiveLabel = 'Travel together (vehicles or convoy) to the Old Brick Kiln Yard.';
          coop.marker = [COOP_DESTINATION.x, COOP_DESTINATION.z];
          coop.activeConversation = null;
        } else if (coop.sceneId === 'coop_confrontation') {
          coop.activeConversation = null;
          coop.activeDecision = {
            id: 'coop_dec_lead',
            prompt: 'Group Decision: After confronting Vikram & uncovering Riya’s ping, what is the crew’s next lead?',
            options: [
              { id: 'decrypt_drive', label: 'Decrypt Vikram’s drive at Lab G-02' },
              { id: 'stakeout_ridge', label: 'Stake out North Ridge Chowk at midnight' },
              { id: 'trace_caller', label: 'Trace the masked caller relay' },
            ],
            votesByPlayerId: {},
            resolvedOptionId: null,
          };
        }
      }
      coop.revision += 1;
      return { ok: true };
    }

    if (req.kind === 'clue_found' && coop.sceneId === 'coop_yard_search' && coop.challenge) {
      const clueId = typeof req.targetId === 'string' ? req.targetId : '';
      if (!coop.challenge.requiredClues.includes(clueId)) {
        return { ok: false, error: 'Unknown cooperative clue.' };
      }
      if (!coop.challenge.foundClues[clueId]) {
        coop.challenge.foundClues[clueId] = playerId;
      }
      if (coop.challenge.requiredClues.every((c) => Boolean(coop.challenge!.foundClues[c]))) {
        coop.challenge.completed = true;
        coop.completedObjectiveIds.push('coop_obj_yard_search');
        coop.sceneId = 'coop_confrontation';
        coop.objectiveLabel = 'Review the yard confrontation findings together.';
        coop.activeConversation = {
          id: 'coop_beat_reveal',
          speakerName: 'Meera Deshmukh',
          text: 'Your crew cut off both exits before Vikram could bolt. Look at the burner logs—Riya was the one pinging my location.',
          ackedByPlayerIds: [],
        };
      }
      coop.revision += 1;
      return { ok: true };
    }

    if (req.kind === 'vote_decision' && coop.activeDecision) {
      const optId = typeof req.optionId === 'string' ? req.optionId : '';
      if (!coop.activeDecision.options.some((o) => o.id === optId)) {
        return { ok: false, error: 'Invalid decision option.' };
      }
      coop.activeDecision.votesByPlayerId[playerId] = optId;

      const connectedIds = this.getConnectedPlayerIds(room);
      const allVoted =
        connectedIds.length > 0 &&
        connectedIds.every((id) => Boolean(coop.activeDecision!.votesByPlayerId[id]));
      if (allVoted) {
        const counts = new Map<string, number>();
        for (const v of Object.values(coop.activeDecision.votesByPlayerId)) {
          counts.set(v, (counts.get(v) ?? 0) + 1);
        }
        let bestId = coop.activeDecision.votesByPlayerId[room.hostPlayerId] ?? optId;
        let bestVotes = -1;
        for (const [k, count] of counts.entries()) {
          if (count > bestVotes) {
            bestVotes = count;
            bestId = k;
          }
        }
        coop.activeDecision.resolvedOptionId = bestId;
        coop.sceneId = 'coop_debrief';
        coop.completedObjectiveIds.push('coop_obj_decision');
        coop.objectiveLabel = `Co-op Chapter One Sync Complete · Next lead: ${bestId}`;
        coop.marker = null;
        coop.statusLabel = 'completed';
      }
      coop.revision += 1;
      return { ok: true };
    }

    return { ok: false, error: 'Action not valid in current Co-op scene.' };
  }

  public step(room: GameRoom): boolean {
    const coop = room.world.coopStory;
    if (!coop.active) return false;

    const connected = Array.from(room.players.values()).filter(
      (p) => p.connectionStatus === 'connected'
    );
    if (connected.length === 0) return false;

    let changed = false;

    // Ensure every participant has a supporting role
    for (const p of connected) {
      if (!coop.rolesByPlayerId[p.playerId]) {
        this.assignRoles(room);
        changed = true;
        break;
      }
    }

    if (coop.sceneId === 'coop_convoy') {
      const vehIds = new Set<string>();
      const arrived: string[] = [];
      for (const p of connected) {
        if (p.vehicleId) vehIds.add(p.vehicleId);
        const d = Math.hypot(p.pos[0] - COOP_DESTINATION.x, p.pos[2] - COOP_DESTINATION.z);
        if (d <= COOP_DESTINATION.radius) {
          arrived.push(p.playerId);
        }
      }
      const nextVehList = Array.from(vehIds).sort();
      if (JSON.stringify(nextVehList) !== JSON.stringify(coop.groupVehicleIds)) {
        coop.groupVehicleIds = nextVehList;
        changed = true;
      }
      if (JSON.stringify(arrived.sort()) !== JSON.stringify([...coop.arrivedPlayerIds].sort())) {
        coop.arrivedPlayerIds = arrived;
        changed = true;
      }
      if (arrived.length === connected.length) {
        coop.sceneId = 'coop_yard_search';
        coop.completedObjectiveIds.push('coop_obj_convoy');
        coop.objectiveLabel = 'Coordinate at the Kiln Yard: scan both clues together.';
        coop.challenge = {
          id: 'coop_kiln_scan',
          label: 'Kiln Yard Clues',
          requiredClues: ['clue_meera_lanyard', 'clue_vikram_crate'],
          foundClues: {},
          completed: false,
        };
        changed = true;
      }
    }

    if (changed) {
      coop.revision += 1;
    }
    return changed;
  }

  private getConnectedPlayerIds(room: GameRoom): string[] {
    return Array.from(room.players.values())
      .filter((p) => p.connectionStatus === 'connected')
      .map((p) => p.playerId);
  }
}
