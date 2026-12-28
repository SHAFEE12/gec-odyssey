import React, { Suspense } from 'react';
import { EnvironmentLighting } from './EnvironmentLighting';
import { TerrainAndRoads } from './TerrainAndRoads';
import { ExternalWorld } from './ExternalWorld';
import { Buildings } from './Buildings';
import { CampusProps } from './CampusProps';
import { Interactables } from './Interactables';
import { TrainingGround } from '../combat/TrainingGround';
import { InteriorManager } from '../interiors/InteriorManager';
import { InteriorLighting } from '../interiors/InteriorLighting';
import { VehicleWorld } from '../vehicles/VehicleWorld';
import { VehicleEffects } from '../vehicles/VehicleEffects';
import { NpcWorld } from '../npc/NpcWorld';
import { MissionRuntime } from '../missions/MissionRuntime';
import { RaceWorld } from '../racing/RaceWorld';
import { RacingHubs } from '../racing/RacingHubs';
import { BadmintonCourtController } from '../sports/BadmintonCourtController';
import { WeatherSystem } from './WeatherSystem';
import { RemotePlayerRenderer } from '../multiplayer/RemotePlayerRenderer';
import { StoryWorldRuntime } from '../story/StoryWorldRuntime';

const DevVisualizersLazy = import.meta.env.DEV
  ? React.lazy(() =>
      import('../dev/DevVisualizers').then((m) => ({ default: m.DevVisualizers }))
    )
  : null;

export const CampusWorld: React.FC = () => {
  return (
    <group name="gec-sheikhpura-world">
      <EnvironmentLighting />
      <TerrainAndRoads />
      <ExternalWorld />
      <Buildings />
      <CampusProps />
      <Interactables />
      <TrainingGround />
      <VehicleWorld />
      <VehicleEffects />
      <NpcWorld />
      <RemotePlayerRenderer />
      <MissionRuntime />
      <StoryWorldRuntime />
      <RaceWorld />
      <RacingHubs />
      <BadmintonCourtController />
      <WeatherSystem />
      <InteriorManager />
      <InteriorLighting />
      {DevVisualizersLazy && (
        <Suspense fallback={null}>
          <DevVisualizersLazy />
        </Suspense>
      )}
    </group>
  );
};
