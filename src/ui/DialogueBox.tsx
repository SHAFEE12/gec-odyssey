import React, { useState } from 'react';
import { useGameStore } from '../state/gameStore';

export const DialogueBox: React.FC = () => {
  const dialogue = useGameStore((s) => s.activeDialogue);
  const closeDialogue = useGameStore((s) => s.closeDialogue);
  const [showDirections, setShowDirections] = useState(false);

  if (!dialogue) return null;

  return (
    <div className="dialogue-overlay" role="dialog" aria-label={`Conversation with ${dialogue.name}`}>
      <div className="dialogue-card">
        <div className="dialogue-header">
          <div>
            <div className="dialogue-name">{dialogue.name}</div>
            <div className="dialogue-role">{dialogue.roleLabel}</div>
          </div>
          <span className="dialogue-activity">{dialogue.activity}</span>
        </div>

        <p className="dialogue-text">
          &ldquo;{showDirections ? dialogue.directionsHint : dialogue.greeting}&rdquo;
        </p>

        <div className="dialogue-actions">
          <button
            className="aaa-choice"
            onClick={() => setShowDirections((v) => !v)}
          >
            {showDirections ? 'Back' : 'Ask directions'}
          </button>
          <button
            className="aaa-choice active"
            onClick={() => {
              setShowDirections(false);
              closeDialogue();
            }}
          >
            Close [E]
          </button>
        </div>
      </div>
    </div>
  );
};
