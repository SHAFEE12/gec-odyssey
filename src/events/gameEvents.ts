export type GameEventType =
  | 'LOCATION_ENTERED'
  | 'BUILDING_ENTERED'
  | 'ROOM_ENTERED'
  | 'NPC_INTERACTED'
  | 'VEHICLE_ENTERED'
  | 'VEHICLE_EXITED'
  | 'CHECKPOINT_REACHED'
  | 'LANDMARK_DISCOVERED'
  | 'FURNITURE_INTERACTED'
  | 'INTERACTED'
  | 'RACE_COMPLETED'
  | 'SPORT_MATCH_STARTED'
  | 'SPORT_POINT_SCORED'
  | 'SPORT_MATCH_COMPLETED';

export interface GameEvent {
  type: GameEventType;
  targetId: string;
  meta?: Record<string, string | number | boolean>;
  timestamp: number;
}

type EventListener = (event: GameEvent) => void;

class GameEventBus {
  private listeners = new Set<EventListener>();

  public subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public emit(type: GameEventType, targetId: string, meta?: Record<string, string | number | boolean>): void {
    const event: GameEvent = {
      type,
      targetId,
      meta,
      timestamp: Date.now(),
    };
    this.listeners.forEach((fn) => fn(event));
  }
}

export const gameEvents = new GameEventBus();
