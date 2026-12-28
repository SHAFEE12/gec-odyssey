import { combatLab, useCombatLab } from './combatLabStore';
import { useGameStore } from '../state/gameStore';
import { ATTACKS } from '../../shared/combat/config';
import { clips, motion } from './combatPlayback';
import { audioManager } from '../audio/audioManager';
import { CHAMPIONSHIP_BRACKET } from '../combat/championship';

export function CombatLabHUD() {
  const state = useCombatLab();
  const phase = useGameStore(s => s.phase);
  const sim = combatLab.sim;
  if (!state.active || !sim || phase !== 'playing') return null;
  const match = combatLab.match;
  const ended = !match && sim.fighters.some(f => !f.health);
  const bracket = state.championshipStage === null ? null : CHAMPIONSHIP_BRACKET[state.championshipStage];
  return <div style={{ position:'fixed', top:20, left:'50%', transform:'translateX(-50%)', width:'min(650px,72vw)',
    zIndex:80, color:'#fff', font:'12px system-ui', textShadow:'0 1px 4px black', pointerEvents:'none' }}>
    <div style={{ display:'flex', gap:60 }}>
      {sim.fighters.map((f,i) => <div key={f.id} style={{flex:1}}>
        <strong>{i ? state.difficulty === 'target' ? 'Practice target' : bracket?.opponent ?? 'Vale · '+state.difficulty : 'You'} · {f.health} HP</strong>
        {[f.health,f.stamina].map((v,j) => <div key={j} style={{background:'#10191dd9',marginTop:4}}>
          <div style={{height:j?4:8,width:v+'%',background:j?'#79c7bc':'#ede6cf'}} />
        </div>)}
      </div>)}
    </div>
    {bracket && <div style={{textAlign:'center',marginTop:7}}>{bracket.stage} · {CHAMPIONSHIP_BRACKET.map((entry, i) =>
      <span key={entry.stage} style={{opacity:i === state.championshipStage ? 1 : .55}}>
        {i ? '  /  ' : ''}{entry.opponent}</span>)}</div>}
    {match && <div style={{textAlign:'center',fontSize:18,marginTop:8}}>
      {match.phase === 'countdown' ? Math.ceil(match.countdown / 60) :
        match.phase === 'fighting' ? `Round ${match.round} · ${Math.ceil(match.remaining / 60)}s · ${match.wins[0]}–${match.wins[1]}` :
        match.phase === 'round_complete' ? `Round ${match.round} · ${match.lastWinner === 'draw' ? 'Draw' : match.lastWinner === 0 ? 'You win' : 'Vale wins'}` :
        `Match ${match.winner === 'draw' ? 'draw' : match.winner === 0 ? 'won' : 'lost'} · ${match.wins[0]}–${match.wins[1]}`}
    </div>}
    <div style={{textAlign:'center',marginTop:12,background:'#10191dcc',padding:7,pointerEvents:'auto'}}>
      {match?.phase === 'results' ? bracket ? match.winner === 0 && state.championshipStage !== 2
        ? <button onClick={state.continueChampionship}>Next opponent</button>
        : match.winner === 0 ? <strong>Campus Champion</strong>
        : <button onClick={state.startChampionship}>Restart championship</button>
        : <button onClick={()=>state.start(state.difficulty)}>Rematch</button> :
        ended ? <button onClick={()=>state.start(state.difficulty)}>Practice again</button> :
        'WASD move · U jab · I cross · O kick · Hold B guard · P parry · K dodge · L lock · Arrows turn'}
      <button className="aaa-text-btn" onClick={state.stop}>Exit [X]</button>
    </div>
  </div>;
}

export function CombatLabDiagnostics() {
  const state = useCombatLab();
  const sim = combatLab.sim;
  if (!sim) return <p>{clips.size} imported clips · Missing motions use procedural poses</p>;
  const [a,b] = sim.fighters;
  const name = motion(a);
  const audio = audioManager.getCombatAudioStatus();
  return <div>
    <div>Practice · {a.state} · {a.health} HP · {a.stamina.toFixed(1)} stamina</div>
    <div>{name} · {clips.has(name)?'FBX':'procedural'} · AI {combatLab.ai?.state ?? 'target'}</div>
    <div>Reach {a.attack ? ATTACKS[a.attack].reach : '–'} m · Distance {Math.hypot(a.position.x-b.position.x,a.position.z-b.position.z).toFixed(2)} m</div>
    <div>Rejected {sim.rejected} · {combatLab.processingMs.toFixed(2)} ms · local</div>
    <div>Audio {audio.context} · SFX {audio.sfxVolume.toFixed(2)} · played {audio.played} · skipped {audio.skipped}</div>
    <button onClick={() => { audioManager.unlockAndStart(); audioManager.playCombatEffect('hit', a.position, 'kick', true); }}>Test combat sound</button>
    <label><input type="checkbox" checked={state.volumes} onChange={e=>useCombatLab.setState({volumes:e.target.checked})}/> Hit volumes</label>
  </div>;
}
