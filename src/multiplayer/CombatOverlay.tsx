import { useEffect, useRef } from 'react';
import { combatPrediction, useCombatNetwork } from './combatNetworkStore';
import { useMultiplayerStore } from './multiplayerStore';
import { multiplayerManager } from './multiplayerManager';
import { inputManager } from '../input/inputManager';
import { audioManager } from '../audio/audioManager';
import type { CombatInput } from '../../shared/combat/engine';

export function CombatOverlay() {
  const snapshot = useCombatNetwork(s => s.snapshot);
  const roomId = useMultiplayerStore(s => s.roomId);
  const me = useMultiplayerStore(s => s.localPlayerId);
  const participants = useMultiplayerStore(s => s.participants);
  const keys = useRef(new Set<string>());
  const sequence = useRef(0);
  const active = !!snapshot && (snapshot.challenger === me || snapshot.challenged === me) && snapshot.phase !== 'invited';
  useEffect(() => {
    if (!active || !snapshot) return;
    inputManager.setTextSuspended(true);
    inputManager.exitPointerLock();
    const actionKeys: Record<string, CombatInput['action']> = { KeyU: 'light', KeyI: 'heavy', KeyO: 'kick', KeyB: 'block', KeyP: 'parry', KeyK: 'dodge' };
    const send = (action: CombatInput['action'], x?: number, z?: number) => {
      const current = useCombatNetwork.getState().snapshot;
      const fighter = current?.fighters.find(f => f.id === me);
      if (!fighter || current?.phase !== 'fighting') return;
      sequence.current = Math.max(sequence.current + 1, fighter.lastSequence + 1);
      if (action === 'light' || action === 'heavy' || action === 'kick') {
        combatPrediction.actorId = fighter.id; combatPrediction.attack = action;
        combatPrediction.startedAt = performance.now();
        combatPrediction.expiresAt = performance.now() + 180;
        audioManager.unlockAndStart();
        audioManager.playCombatEffect('attack', { x: fighter.x, y: 0.12, z: fighter.z }, action, true);
      }
      multiplayerManager.sendCombatInput({ sequence: sequence.current, tick: fighter.tick, action, x, z,
        yaw: current.fighters.find(f => f.id !== me)
          ? Math.atan2(current.fighters.find(f => f.id !== me)!.x - fighter.x,
            current.fighters.find(f => f.id !== me)!.z - fighter.z) : fighter.yaw });
    };
    const down = (e: KeyboardEvent) => {
      if (document.activeElement instanceof HTMLElement &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) || document.activeElement.isContentEditable)) return;
      if (e.code === 'KeyX') { multiplayerManager.sendCombat('cancel'); return; }
      keys.current.add(e.code);
      if (!e.repeat && actionKeys[e.code]) send(actionKeys[e.code]);
    };
    const up = (e: KeyboardEvent) => { keys.current.delete(e.code); if (e.code === 'KeyB') send('release'); };
    const blur = () => keys.current.clear();
    const timer = setInterval(() => {
      const current = useCombatNetwork.getState().snapshot;
      const fighter = current?.fighters.find(f => f.id === me);
      if (!fighter || current?.phase !== 'fighting') return;
      const forward = Number(keys.current.has('KeyW')) - Number(keys.current.has('KeyS'));
      const side = Number(keys.current.has('KeyD')) - Number(keys.current.has('KeyA'));
      send('move', Math.sin(fighter.yaw) * forward - Math.cos(fighter.yaw) * side,
        Math.cos(fighter.yaw) * forward + Math.sin(fighter.yaw) * side);
    }, 50);
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    window.addEventListener('blur', blur); window.addEventListener('focusin', blur);
    return () => { clearInterval(timer); keys.current.clear(); window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up); window.removeEventListener('blur', blur);
      window.removeEventListener('focusin', blur); inputManager.setTextSuspended(false); inputManager.reset(); };
  }, [active, me, snapshot?.challenger, snapshot?.challenged]);
  if (!roomId || !me) return null;
  const meFighter = snapshot?.fighters.find(f => f.id === me);
  return <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 92, color: '#eee9dc',
    background: '#142024e8', padding: 12, font: '13px system-ui', minWidth: 190 }}>
    {!snapshot ? <><strong>Arena</strong>{participants.filter(p => p.playerId !== me && p.connectionStatus === 'connected').map(p =>
      <button key={p.playerId} onClick={() => multiplayerManager.sendCombat('challenge', p.playerId)} style={{ display: 'block' }}>
        Challenge {p.displayName}
      </button>)}</> : snapshot.phase === 'invited' ? <>
      <strong>{snapshot.challenger === me ? 'Challenge sent' : 'Fight invitation'}</strong>
      {snapshot.challenged === me && <><button onClick={() => multiplayerManager.sendCombat('accept')}>Accept</button>
        <button onClick={() => multiplayerManager.sendCombat('decline')}>Decline</button></>}
      {snapshot.challenger === me && <button onClick={() => multiplayerManager.sendCombat('cancel')}>Cancel</button>}
    </> : <>
      <div>{active ? 'Your fight' : 'Spectating'} · Round {snapshot.round} · {Math.ceil(snapshot.remaining / 60)}s</div>
      <div>{snapshot.wins.join('–')}</div>
      {snapshot.fighters.map(f => <div key={f.id}>{participants.find(p => p.playerId === f.id)?.displayName ?? f.id} · {f.health} HP · {Math.round(f.stamina)} stamina</div>)}
      <div>{snapshot.phase === 'countdown' ? Math.ceil(snapshot.countdown / 60) : snapshot.phase === 'results' ? 'Match complete' : snapshot.phase}</div>
      {meFighter && <small>WASD move · U/I/O strike · B block · P parry · K dodge</small>}
      {active && <button onClick={() => multiplayerManager.sendCombat('cancel')}>Exit [X]</button>}
      {active && snapshot.phase === 'results' && <button disabled={snapshot.rematchReady.includes(me)}
        onClick={() => multiplayerManager.sendCombat('rematch')}>Rematch</button>}
    </>}
  </div>;
}
