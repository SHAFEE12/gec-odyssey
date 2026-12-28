import React from 'react';
import { COOP_ROLE_LABELS } from '../../shared/story/coopStoryTypes';
import { useGameStore } from '../state/gameStore';
import { multiplayerManager } from './multiplayerManager';
import { useMultiplayerStore } from './multiplayerStore';

export const CoopStoryOverlay: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const mode = useMultiplayerStore((s) => s.mode);
  const localPlayerId = useMultiplayerStore((s) => s.localPlayerId);
  const hostPlayerId = useMultiplayerStore((s) => s.hostPlayerId);
  const coopStory = useMultiplayerStore((s) => s.coopStory);

  if (phase !== 'playing' || mode !== 'multiplayer' || !coopStory?.active) return null;

  const myRole = localPlayerId ? coopStory.rolesByPlayerId[localPlayerId] : undefined;
  const roleInfo = myRole ? COOP_ROLE_LABELS[myRole] : null;
  const isHost = Boolean(localPlayerId && hostPlayerId === localPlayerId);
  const conv = coopStory.activeConversation;
  const dec = coopStory.activeDecision;
  const hasAcked = Boolean(localPlayerId && conv?.ackedByPlayerIds.includes(localPlayerId));
  const myVote = localPlayerId && dec ? dec.votesByPlayerId[localPlayerId] : undefined;

  return (
    <div className="coop-story-panel" role="region" aria-label="Cooperative Story">
      <div className="coop-story-head">
        <span>CO-OP SYNC &middot; {roleInfo ? roleInfo.title : 'Crew'}</span>
        {isHost && (
          <button
            type="button"
            className="aaa-text-btn muted"
            onClick={() => multiplayerManager.sendCoopStoryAction({ kind: 'stop' })}
          >
            End
          </button>
        )}
      </div>

      <div className="coop-story-obj">{coopStory.objectiveLabel}</div>

      {coopStory.groupVehicleIds.length > 0 && (
        <div className="coop-story-meta">
          Vehicles in convoy: {coopStory.groupVehicleIds.length} &middot; Arrived:{' '}
          {coopStory.arrivedPlayerIds.length}
        </div>
      )}

      {conv && (
        <div className="coop-story-card">
          <div className="coop-story-speaker">{conv.speakerName}</div>
          <p className="coop-story-copy">{conv.text}</p>
          <button
            type="button"
            className={`aaa-choice ${hasAcked ? '' : 'active'}`}
            disabled={hasAcked}
            onClick={() =>
              multiplayerManager.sendCoopStoryAction({
                kind: 'ack_conversation',
                targetId: conv.id,
              })
            }
          >
            {hasAcked
              ? `Ready (${conv.ackedByPlayerIds.length} confirmed)`
              : 'Confirm & Continue'}
          </button>
        </div>
      )}

      {coopStory.challenge && !coopStory.challenge.completed && (
        <div className="coop-story-card">
          <div className="coop-story-speaker">{coopStory.challenge.label}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            {coopStory.challenge.requiredClues.map((clueId) => {
              const found = Boolean(coopStory.challenge?.foundClues[clueId]);
              return (
                <button
                  key={clueId}
                  type="button"
                  className={`aaa-choice ${found ? '' : 'active'}`}
                  disabled={found}
                  onClick={() =>
                    multiplayerManager.sendCoopStoryAction({
                      kind: 'clue_found',
                      targetId: clueId,
                    })
                  }
                >
                  {found ? `${clueId} (Scanned)` : `Scan ${clueId}`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {dec && !dec.resolvedOptionId && (
        <div className="coop-story-card">
          <div className="coop-story-speaker">{dec.prompt}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
            {dec.options.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`aaa-choice ${myVote === opt.id ? 'active' : ''}`}
                onClick={() =>
                  multiplayerManager.sendCoopStoryAction({
                    kind: 'vote_decision',
                    targetId: dec.id,
                    optionId: opt.id,
                  })
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
