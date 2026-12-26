import React, { Component, Suspense, useEffect } from 'react';
import { StartScreen } from './ui/StartScreen';
import { LoadingScreen } from './ui/LoadingScreen';
import { useBadmintonStore } from './sports/badmintonStore';
import { useCharacterStore } from './character/characterStore';
import { useGameStore } from './state/gameStore';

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

  useEffect(() => {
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
      {DevDebugOverlayLazy && (phase === 'playing' || phase === 'paused') && (
        <Suspense fallback={null}>
          <DevDebugOverlayLazy />
        </Suspense>
      )}
    </main>
  );
};

export default App;
