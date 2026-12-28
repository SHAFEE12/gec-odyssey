import { useCombatLab } from '../dev/combatLabStore';
import { CombatLabHUD } from '../dev/CombatLabHUD';

export function CombatMenu() {
  const open = useCombatLab(s => s.menuOpen);
  const start = useCombatLab(s => s.start);
  const close = useCombatLab(s => s.closeMenu);
  const championship = useCombatLab(s => s.startChampionship);
  if (!open) return <CombatLabHUD />;
  return <div style={{ position: 'fixed', inset: 0, zIndex: 90, display: 'grid', placeItems: 'center',
    background: 'rgba(8,12,14,.5)', color: '#eee9dc', fontFamily: 'system-ui' }}>
    <div style={{ background: '#172124', padding: 24, minWidth: 250, display: 'grid', gap: 12 }}>
      <strong style={{ fontSize: 20 }}>Sparring Trainer</strong>
      <button onClick={() => start('target')}>Practice target</button>
      <button onClick={() => start('easy')}>Fight NPC · Easy</button>
      <button onClick={() => start('normal')}>Fight NPC · Normal</button>
      <button onClick={() => start('hard')}>Fight NPC · Hard</button>
      <button onClick={championship}>Campus Championship</button>
      <button onClick={close}>Leave</button>
    </div>
  </div>;
}
