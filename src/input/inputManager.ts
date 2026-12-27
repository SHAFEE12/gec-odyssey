export interface InputSnapshot {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  zoomDelta: number;
  isPointerLocked: boolean;
}

class InputManager {
  private keys = new Set<string>();
  private lookDeltaX = 0;
  private lookDeltaY = 0;
  private zoomDelta = 0;
  private isDragging = false;
  private initialized = false;
  private pointerLocked = false;
  private onPauseRequested: (() => void) | null = null;
  private onRespawnRequested: (() => void) | null = null;
  private onToggleHelpRequested: (() => void) | null = null;
  private onInteractRequested: (() => void) | null = null;
  private onToggleMapRequested: (() => void) | null = null;
  private onSwitchCameraRequested: (() => void) | null = null;
  private onHornRequested: (() => void) | null = null;
  private onToggleJournalRequested: (() => void) | null = null;

  public init(callbacks?: {
    onPauseRequested?: () => void;
    onRespawnRequested?: () => void;
    onToggleHelpRequested?: () => void;
    onInteractRequested?: () => void;
    onToggleMapRequested?: () => void;
    onSwitchCameraRequested?: () => void;
    onHornRequested?: () => void;
    onToggleJournalRequested?: () => void;
  }): void {
    if (callbacks) {
      this.onPauseRequested = callbacks.onPauseRequested ?? null;
      this.onRespawnRequested = callbacks.onRespawnRequested ?? null;
      this.onToggleHelpRequested = callbacks.onToggleHelpRequested ?? null;
      this.onInteractRequested = callbacks.onInteractRequested ?? null;
      this.onToggleMapRequested = callbacks.onToggleMapRequested ?? null;
      this.onSwitchCameraRequested = callbacks.onSwitchCameraRequested ?? null;
      this.onHornRequested = callbacks.onHornRequested ?? null;
      this.onToggleJournalRequested = callbacks.onToggleJournalRequested ?? null;
    }

    if (this.initialized) return;
    this.initialized = true;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
  }

  public dispose(): void {
    if (!this.initialized) return;
    this.initialized = false;

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.keys.clear();
  }

  public requestPointerLock(element?: HTMLElement | null): void {
    const target = element ?? document.body;
    if (document.pointerLockElement !== target && target.requestPointerLock) {
      try {
        const res = target.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // Pointer lock may be declined in embedded browsers; drag-look remains active
          });
        }
      } catch {
        // Ignore pointer lock errors
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement && document.exitPointerLock) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }

  public getKeys(): {
    forward: boolean;
    backward: boolean;
    left: boolean;
    right: boolean;
    jump: boolean;
    sprint: boolean;
  } {
    return {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      jump: this.keys.has('Space'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };
  }

  public consumeSnapshot(): InputSnapshot {
    const snapshot: InputSnapshot = {
      forward: this.keys.has('KeyW') || this.keys.has('ArrowUp'),
      backward: this.keys.has('KeyS') || this.keys.has('ArrowDown'),
      left: this.keys.has('KeyA') || this.keys.has('ArrowLeft'),
      right: this.keys.has('KeyD') || this.keys.has('ArrowRight'),
      jump: this.keys.has('Space'),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      lookDeltaX: this.lookDeltaX,
      lookDeltaY: this.lookDeltaY,
      zoomDelta: this.zoomDelta,
      isPointerLocked: this.pointerLocked,
    };

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    return snapshot;
  }

  public reset(): void {
    this.keys.clear();
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.isDragging = false;
  }

  private textSuspended = false;

  public setTextSuspended(suspended: boolean): void {
    if (this.textSuspended === suspended) return;
    this.textSuspended = suspended;
    if (suspended) {
      this.reset();
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const activeTag = document.activeElement?.tagName;
    if (this.textSuspended || activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      if (e.code === 'Escape') {
        this.onPauseRequested?.();
      }
      return;
    }
    if (e.code === 'Escape') {
      this.onPauseRequested?.();
      return;
    }
    if (e.code === 'KeyR' && !e.repeat) {
      this.onRespawnRequested?.();
    }
    if (e.code === 'KeyH' && !e.repeat) {
      this.onHornRequested?.();
      this.onToggleHelpRequested?.();
    }
    if (e.code === 'KeyC' && !e.repeat) {
      this.onSwitchCameraRequested?.();
    }
    if (e.code === 'KeyJ' && !e.repeat) {
      this.onToggleJournalRequested?.();
    }
    if (e.code === 'KeyE' && !e.repeat) {
      this.onInteractRequested?.();
    }
    if (e.code === 'KeyM' && !e.repeat) {
      this.onToggleMapRequested?.();
    }
    this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.pointerLocked || this.isDragging) {
      this.lookDeltaX += e.movementX;
      this.lookDeltaY += e.movementY;
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button === 0 || e.button === 2) {
      this.isDragging = true;
    }
  };

  private handleMouseUp = (): void => {
    this.isDragging = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    this.zoomDelta += Math.sign(e.deltaY);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.isDragging = false;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement !== null;
  };
}

export const inputManager = new InputManager();
