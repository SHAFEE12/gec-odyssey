export type CoopRoleId = 'lead' | 'navigator' | 'comms' | 'lookout';

export const COOP_ROLE_ORDER: readonly CoopRoleId[] = [
  'lead',
  'navigator',
  'comms',
  'lookout',
];

export const COOP_ROLE_LABELS: Record<CoopRoleId, { title: string; summary: string }> = {
  lead: {
    title: 'Lead Investigator',
    summary: 'Coordinates the crew at the gate and leads the face-to-face confrontation.',
  },
  navigator: {
    title: 'Route Navigator',
    summary: 'Guides the convoy out of campus along the East Highway turnoff.',
  },
  comms: {
    title: 'Signal & Comms',
    summary: 'Tracks incoming phone pings, burner relays, and ledger timestamps.',
  },
  lookout: {
    title: 'Perimeter Lookout',
    summary: 'Secures the brick kiln perimeter and spots flanking threats.',
  },
};

export type CoopStorySceneId =
  | 'coop_briefing'
  | 'coop_convoy'
  | 'coop_yard_search'
  | 'coop_confrontation'
  | 'coop_debrief';

export interface CoopConversationBeat {
  id: string;
  speakerName: string;
  text: string;
  ackedByPlayerIds: string[];
}

export interface CoopDecisionOption {
  id: string;
  label: string;
}

export interface CoopDecisionState {
  id: string;
  prompt: string;
  options: CoopDecisionOption[];
  votesByPlayerId: Record<string, string>;
  resolvedOptionId: string | null;
}

export interface CoopChallengeState {
  id: string;
  label: string;
  requiredClues: string[];
  foundClues: Record<string, string>; // clueId -> playerId
  completed: boolean;
}

export interface CoopStorySnapshot {
  active: boolean;
  chapterId: string;
  sceneId: CoopStorySceneId;
  objectiveLabel: string;
  marker: [number, number] | null;
  rolesByPlayerId: Record<string, CoopRoleId>;
  completedObjectiveIds: string[];
  arrivedPlayerIds: string[];
  groupVehicleIds: string[];
  activeConversation: CoopConversationBeat | null;
  activeDecision: CoopDecisionState | null;
  challenge: CoopChallengeState | null;
  revision: number;
  /** Cooperative story sync prototype; requires live 2-4 player session verification before marking generally playable. */
  statusLabel: 'sync_preview' | 'completed';
}

export interface CoopStoryActionRequest {
  kind:
    | 'start'
    | 'stop'
    | 'ack_conversation'
    | 'clue_found'
    | 'advance_confrontation'
    | 'vote_decision';
  targetId?: string;
  optionId?: string;
}
