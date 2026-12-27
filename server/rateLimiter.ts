import { MAX_MESSAGE_BYTES } from '../shared/multiplayer/protocol';

interface BucketState {
  msgTimestamps: number[];
  updateTimestamps: number[];
}

/**
 * Per-client sliding-window rate limiter & payload byte-size guard.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, BucketState>();
  private readonly maxMessagesPerSec: number;
  private readonly maxUpdatesPerSec: number;

  constructor(maxMessagesPerSec = 50, maxUpdatesPerSec = 36) {
    this.maxMessagesPerSec = maxMessagesPerSec;
    this.maxUpdatesPerSec = maxUpdatesPerSec;
  }

  public checkPayloadSize(payload: unknown, maxBytes = MAX_MESSAGE_BYTES): boolean {
    if (payload === undefined || payload === null) return true;
    try {
      const len = Buffer.byteLength(JSON.stringify(payload), 'utf8');
      return len <= maxBytes;
    } catch {
      return false;
    }
  }

  public allowMessage(socketId: string, nowMs = Date.now()): boolean {
    const bucket = this.getOrCreate(socketId);
    const cutoff = nowMs - 1000;
    while (bucket.msgTimestamps.length > 0 && bucket.msgTimestamps[0] < cutoff) {
      bucket.msgTimestamps.shift();
    }
    if (bucket.msgTimestamps.length >= this.maxMessagesPerSec) {
      return false;
    }
    bucket.msgTimestamps.push(nowMs);
    return true;
  }

  public allowPlayerUpdate(socketId: string, nowMs = Date.now()): boolean {
    const bucket = this.getOrCreate(socketId);
    const cutoff = nowMs - 1000;
    while (bucket.updateTimestamps.length > 0 && bucket.updateTimestamps[0] < cutoff) {
      bucket.updateTimestamps.shift();
    }
    if (bucket.updateTimestamps.length >= this.maxUpdatesPerSec) {
      return false;
    }
    bucket.updateTimestamps.push(nowMs);
    return true;
  }

  public remove(socketId: string): void {
    this.buckets.delete(socketId);
  }

  private getOrCreate(socketId: string): BucketState {
    let b = this.buckets.get(socketId);
    if (!b) {
      b = { msgTimestamps: [], updateTimestamps: [] };
      this.buckets.set(socketId, b);
    }
    return b;
  }
}
