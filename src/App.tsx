import React, { Component, Suspense, useEffect } from 'react';
import { StartScreen } from './ui/StartScreen';
import { LoadingScreen } from './ui/LoadingScreen';
import { useBadmintonStore } from './sports/badmintonStore';
import { useCharacterStore } from './character/characterStore';
import { useGameStore } from './state/gameStore';
import { MultiplayerModal } from './multiplayer/MultiplayerModal';
import { multiplayerManager } from './multiplayer/multiplayerManager';
import { audioManager } from './audio/audioManager';
import { useProgressionStore } from './missions/progressionStore';
import { useRaceStore } from './racing/raceStore';
import { useStoryStore } from './story/storyStore';

const GameEngineLazy = React.lazy(() =>
  import('./engine/GameEngine').then((m) => ({ default: m.GameEngine }))
);
const HUDLazy = React.lazy(() => import('./ui/HUD').then((m) => ({ default: m.HUD })));
const PauseMenuLazy = React.lazy(() =>
  import('./ui/PauseMenu').then((m) => ({ default: m.PauseMenu }))
);
const FullMapModalLazy = React.lazy(() =>
  import('./ui/FullMapModal').then((m) => ({ default: m.FullMapModal }))
);
const DialogueBoxLazy = React.lazy(() =>
  import('./ui/DialogueBox').then((m) => ({ default: m.DialogueBox }))
);
const MissionJournalLazy = React.lazy(() =>
  import('./ui/MissionJournal').then((m) => ({ default: m.MissionJournal }))
);
const RaceSelectionModalLazy = React.lazy(() =>
  import('./racing/RaceSelectionModal').then((m) => ({ default: m.RaceSelectionModal }))
);
const RaceResultsModalLazy = React.lazy(() =>
  import('./racing/RaceResultsModal').then((m) => ({ default: m.RaceResultsModal }))
);
const MultiplayerRaceModalLazy = React.lazy(() =>
  import('./multiplayer/MultiplayerRaceModal').then((m) => ({ default: m.MultiplayerRaceModal }))
);
const MultiplayerRaceHUDLazy = React.lazy(() =>
  import('./multiplayer/MultiplayerRaceHUD').then((m) => ({ default: m.MultiplayerRaceHUD }))
);
const MultiplayerCommsOverlayLazy = React.lazy(() =>
  import('./multiplayer/MultiplayerCommsOverlay').then((m) => ({ default: m.MultiplayerCommsOverlay }))
);
const CombatOverlayLazy = React.lazy(() => import('./multiplayer/CombatOverlay').then(m => ({ default: m.CombatOverlay })));
const BadmintonHUDLazy = React.lazy(() =>
  import('./sports/BadmintonHUD').then((m) => ({ default: m.BadmintonHUD }))
);
const CharacterCustomizerLazy = React.lazy(() =>
  import('./ui/CharacterCustomizer').then((m) => ({ default: m.CharacterCustomizer }))
);

const DevDebugOverlayLazy = import.meta.env.DEV
  ? React.lazy(() =>
      import('./dev/DevDebugOverlay').then((m) => ({ default: m.DevDebugOverlay }))
    )
  : null;
const PerfDashboardLazy = import.meta.env.DEV
  ? React.lazy(() =>
      import('./dev/PerfDashboard').then((m) => ({ default: m.PerfDashboard }))
    )
  : null;
const CombatMenuLazy = React.lazy(() => import('./combat/CombatMenu').then(m => ({ default: m.CombatMenu })));
const PhoneOverlayLazy = React.lazy(() =>
  import('./story/PhoneOverlay').then((m) => ({ default: m.PhoneOverlay }))
);
const CinematicOverlayLazy = React.lazy(() =>
  import('./story/CinematicOverlay').then((m) => ({ default: m.CinematicOverlay }))
);
const StoryDialogueOverlayLazy = React.lazy(() =>
  import('./story/StoryDialogueOverlay').then((m) => ({ default: m.StoryDialogueOverlay }))
);
const StoryCombatHUDLazy = React.lazy(() =>
  import('./story/StoryCombatHUD').then((m) => ({ default: m.StoryCombatHUD }))
);
const ChapterSummaryOverlayLazy = React.lazy(() =>
  import('./story/ChapterSummaryOverlay').then((m) => ({ default: m.ChapterSummaryOverlay }))
);
const KalyaniPlayerHUDLazy = React.lazy(() =>
  import('./story/KalyaniPlayerHUD').then((m) => ({ default: m.KalyaniPlayerHUD }))
);
const CoopStoryOverlayLazy = React.lazy(() =>
  import('./multiplayer/CoopStoryOverlay').then((m) => ({ default: m.CoopStoryOverlay }))
);
const SanaCompanionMenuLazy = React.lazy(() =>
  import('./companion/SanaCompanionMenu').then((m) => ({ default: m.SanaCompanionMenu }))
);

interface EngineBoundaryState {
  hasError: boolean;
}

class EngineErrorBoundary extends Component<
  { children: React.ReactNode },
  EngineBoundaryState
> {
  public state: EngineBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): EngineBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error): void {
    useGameStore
      .getState()
      .setLoadingError(error?.message || 'Failed to initialize 3D game engine or WebGL context.');
  }

  public render(): React.ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

export const App: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const isMapOpen = useGameStore((s) => s.isMapOpen);
  const setFullscreen = useGameStore((s) => s.setFullscreen);
  const matchState = useBadmintonStore((s) => s.matchState);
  const isCustomizerOpen = useCharacterStore((s) => s.isCustomizerOpen);
  const isSportActive = matchState !== 'AVAILABLE' && matchState !== 'CANCELLED';
  const activeTimeTrial = useProgressionStore((s) => s.activeRace);
  const compRaceState = useRaceStore((s) => s.raceState);
  const isRacing =
    activeTimeTrial !== null || compRaceState === 'COUNTDOWN' || compRaceState === 'RACING';
  const campaignMode = useStoryStore((s) => s.campaignMode);
  const storyCombatStatus = useStoryStore((s) => s.storyCombat.status);
  const storyMood = useStoryStore((s) => s.storyMood);
  const hasActiveDialogue = useStoryStore((s) => s.activeDialogue !== null);

  useEffect(() => {
    if (phase === 'menu') {
      void audioManager.setMusicTrack('menu');
    } else if (phase === 'playing') {
      if (isRacing) {
        void audioManager.setMusicTrack('racing');
      } else if (campaignMode === 'story') {
        if (storyCombatStatus === 'active') {
          void audioManager.setMusicTrack('combat_active', 0.85);
        } else if (storyCombatStatus === 'victory') {
          void audioManager.setMusicTrack('combat_victory', 0.5);
        } else if (storyCombatStatus === 'defeat') {
          void audioManager.setMusicTrack('combat_defeat', 0.5);
        } else if (storyMood === 'suspense') {
          void audioManager.setMusicTrack(
            hasActiveDialogue ? 'combat_confrontation' : 'combat_suspense',
            0.9
          );
        } else {
          void audioManager.setMusicTrack('exploration');
        }
      } else {
        void audioManager.setMusicTrack('exploration');
      }
    } else {
      void audioManager.setMusicTrack('none');
    }
  }, [phase, isRacing, campaignMode, storyCombatStatus, storyMood, hasActiveDialogue]);

  useEffect(() => {
    multiplayerManager.tryReconnectSavedSession();
    const onFullscreenChange = () => {
      setFullscreen(document.fullscreenElement !== null);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, [setFullscreen]);

  return (
    <main>
      {phase !== 'menu' && (
        <EngineErrorBoundary>
          <Suspense fallback={null}>
            <GameEngineLazy />
          </Suspense>
        </EngineErrorBoundary>
      )}
      {phase === 'menu' && <StartScreen />}
      {phase === 'loading' && <LoadingScreen />}
      {phase === 'playing' && !isMapOpen && !isSportActive && (
        <Suspense fallback={null}>
          <HUDLazy />
        </Suspense>
      )}
      {phase === 'playing' && isSportActive && (
        <Suspense fallback={null}>
          <BadmintonHUDLazy />
        </Suspense>
      )}
      {phase === 'playing' && isMapOpen && (
        <Suspense fallback={null}>
          <FullMapModalLazy />
        </Suspense>
      )}
      {phase === 'playing' && !isSportActive && (
        <Suspense fallback={null}>
          <DialogueBoxLazy />
          <MissionJournalLazy />
          <RaceSelectionModalLazy />
          <RaceResultsModalLazy />
          <MultiplayerRaceModalLazy />
          <MultiplayerRaceHUDLazy />
          <MultiplayerCommsOverlayLazy />
          <CombatOverlayLazy />
          <PhoneOverlayLazy />
          <CinematicOverlayLazy />
          <StoryDialogueOverlayLazy />
          <StoryCombatHUDLazy />
          <KalyaniPlayerHUDLazy />
          <ChapterSummaryOverlayLazy />
          <CoopStoryOverlayLazy />
          <SanaCompanionMenuLazy />
        </Suspense>
      )}
      {phase === 'paused' && (
        <Suspense fallback={null}>
          <PauseMenuLazy />
        </Suspense>
      )}
      {isCustomizerOpen && (
        <Suspense fallback={null}>
          <CharacterCustomizerLazy />
        </Suspense>
      )}
      <MultiplayerModal />
      {phase === 'playing' && <Suspense fallback={null}><CombatMenuLazy /></Suspense>}
      {DevDebugOverlayLazy && (phase === 'playing' || phase === 'paused') && (
        <Suspense fallback={null}>
          <DevDebugOverlayLazy />
        </Suspense>
      )}
      {PerfDashboardLazy && (phase === 'playing' || phase === 'paused') && (
        <Suspense fallback={null}>
          <PerfDashboardLazy />
        </Suspense>
      )}
    </main>
  );
};

export default App;
