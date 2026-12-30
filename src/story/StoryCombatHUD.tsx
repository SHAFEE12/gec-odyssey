import React, { useEffect, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { liveStoryCombatHud } from './StoryCombatController';
import { useStoryStore } from './storyStore';

export const StoryCombatHUD: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const storyCombat = useStoryStore((s) => s.storyCombat);
  const locale = useStoryStore((s) => s.locale);
  const retryStoryCombat = useStoryStore((s) => s.retryStoryCombat);
  const recoverToCheckpoint = useStoryStore((s) => s.recoverToCheckpoint);

  const [, setTick] = useState(0);

  useEffect(() => {
    if (storyCombat.status !== 'active' || phase !== 'playing') return;
    const id = window.setInterval(() => setTick((n) => n + 1), 70);
    return () => window.clearInterval(id);
  }, [storyCombat.status, phase]);

  if (phase !== 'playing') return null;

  if (storyCombat.status === 'defeat') {
    return (
      <div className="aaa-overlay" role="dialog" aria-modal="true" aria-label="Encounter failed">
        <div className="aaa-modal" style={{ width: 'min(420px, 90vw)' }}>
          <div className="aaa-modal-header">
            <h2 className="aaa-modal-title">
              {locale === 'hi' ? 'मुकाबला अधूरा रहा' : 'Knocked Down'}
            </h2>
          </div>
          <p className="journal-item-copy" style={{ marginBottom: 18 }}>
            {locale === 'hi'
              ? 'मुकाबला अधूरा रह गया। यहीं से फिर कोशिश करें या अंतिम चेकपॉइंट पर लौटें।'
              : 'You were caught off-guard in the courtyard. Retry this bout or return to the yard entrance checkpoint.'}
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="aaa-choice active" onClick={retryStoryCombat}>
              {locale === 'hi' ? 'फिर से लड़ें' : 'Retry Encounter'}
            </button>
            <button type="button" className="aaa-choice" onClick={recoverToCheckpoint}>
              {locale === 'hi' ? 'चेकपॉइंट पर लौटें' : 'Last Checkpoint'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (storyCombat.status !== 'active') return null;

  const showCallout =
    liveStoryCombatHud.callout.length > 0 &&
    Date.now() <= liveStoryCombatHud.calloutExpiresAtMs;
  const calloutColor =
    liveStoryCombatHud.calloutTone === 'hit'
      ? '#f97316'
      : liveStoryCombatHud.calloutTone === 'good'
        ? '#34d399'
        : liveStoryCombatHud.calloutTone === 'warn'
          ? '#f87171'
          : '#cbd5e1';

  return (
    <div className="story-combat-hud">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.72rem',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          color: '#e5b869',
          marginBottom: 6,
        }}
      >
        <span>
          {locale === 'hi'
            ? `मुकाबला ${storyCombat.stageIndex + 1} / 3`
            : `Bout ${storyCombat.stageIndex + 1} / 3`}
        </span>
        <span style={{ color: liveStoryCombatHud.lockOn ? '#34d399' : '#94a3b8' }}>
          {liveStoryCombatHud.lockOn ? 'Lock-On [L]' : 'Free Aim [L]'}
        </span>
      </div>

      <div className="story-combat-bars">
        <div className="story-combat-fighter">
          <div className="story-combat-label">
            <span>Saleem</span>
            <span>{Math.max(0, Math.round(liveStoryCombatHud.playerHp))} HP</span>
          </div>
          <div className="story-combat-track">
            <div
              className="story-combat-fill hp"
              style={{ width: `${Math.max(0, Math.min(100, liveStoryCombatHud.playerHp))}%` }}
            />
          </div>
          <div className="story-combat-track slim">
            <div
              className="story-combat-fill stm"
              style={{ width: `${Math.max(0, Math.min(100, liveStoryCombatHud.playerStamina))}%` }}
            />
          </div>
        </div>

        <div className="story-combat-fighter">
          <div className="story-combat-label">
            <span>{liveStoryCombatHud.opponentName}</span>
            <span>{Math.max(0, Math.round(liveStoryCombatHud.opponentHp))} HP</span>
          </div>
          <div className="story-combat-track">
            <div
              className="story-combat-fill opp"
              style={{ width: `${Math.max(0, Math.min(100, liveStoryCombatHud.opponentHp))}%` }}
            />
          </div>
          <div className="story-combat-track slim">
            <div
              className="story-combat-fill stm"
              style={{ width: `${Math.max(0, Math.min(100, liveStoryCombatHud.opponentStamina))}%` }}
            />
          </div>
        </div>
      </div>

      {showCallout && (
        <div
          style={{
            textAlign: 'center',
            fontSize: '0.82rem',
            fontWeight: 700,
            letterSpacing: '0.1em',
            textTransform: 'uppercase',
            color: calloutColor,
            marginTop: 4,
          }}
        >
          {liveStoryCombatHud.callout}
        </div>
      )}

      <div className="story-combat-controls">
        WASD Move &middot; U Jab &middot; I Cross &middot; O Kick &middot; Hold B Block &middot; P Parry &middot; K/Space Dodge &middot; L Lock-on
      </div>
    </div>
  );
};
