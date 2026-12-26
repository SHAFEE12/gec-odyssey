import React, { useState } from 'react';
import { useGameStore } from '../state/gameStore';

export const DialogueBox: React.FC = () => {
  const dialogue = useGameStore((s) => s.activeDialogue);
  const closeDialogue = useGameStore((s) => s.closeDialogue);
  const [showDirections, setShowDirections] = useState(false);

  if (!dialogue) return null;

  return (
    <div className="dialogue-overlay">
      <div className="dialogue-card">
        <div className="dialogue-header">
          <div>
            <div className="dialogue-role">{dialogue.roleLabel.toUpperCase()}</div>
            <div className="dialogue-name">{dialogue.name}</div>
          </div>
          <span className="dialogue-activity">{dialogue.activity}</span>
        </div>

        <p className="dialogue-text">
          {showDirections ? dialogue.directionsHint : dialogue.greeting}
        </p>

        <div className="dialogue-actions">
          <button
            className="btn-secondary"
            onClick={() => setShowDirections((v) => !v)}
          >
            {showDirections ? 'GREETING' : 'ASK FOR DIRECTIONS'}
          </button>
          <button
            className="btn-primary"
            onClick={() => {
              setShowDirections(false);
              closeDialogue();
            }}
          >
            CLOSE [E / ESC]
          </button>
        </div>
      </div>
    </div>
  );
};
