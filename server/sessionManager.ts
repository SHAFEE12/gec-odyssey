import crypto from 'node:crypto';

export interface ReconnectSessionRecord {
  tokenHash: string;
  playerId: string;
  roomId: string;
  expiresAtMs: number;
}

/**
 * Issues and verifies cryptographically random, time-limited reconnection tokens.
 * Stores SHA-256 hashes in memory so raw tokens are never persisted or logged.
 */
export class SessionManager {
  private readonly sessionsByPlayerId = new Map<string, ReconnectSessionRecord>();
  private readonly graceMs: number;

  constructor(graceMs = 60_000) {
    this.graceMs = graceMs;
  }

  public createPlayerId(): string {
    return crypto.randomUUID();
  }

  public issueToken(playerId: string, roomId: string, nowMs = Date.now()): string {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    this.sessionsByPlayerId.set(playerId, {
      tokenHash,
      playerId,
      roomId,
      expiresAtMs: nowMs + this.graceMs,
    });
    return rawToken;
  }

  public refreshExpiry(playerId: string, nowMs = Date.now()): void {
    const rec = this.sessionsByPlayerId.get(playerId);
    if (rec) {
      rec.expiresAtMs = nowMs + this.graceMs;
    }
  }

  public verifyToken(
    playerId: string,
    roomId: string,
    rawToken: string,
    nowMs = Date.now()
  ): boolean {
    if (typeof rawToken !== 'string' || rawToken.length < 16 || rawToken.length > 128) {
      return false;
    }
    const rec = this.sessionsByPlayerId.get(playerId);
    if (!rec || rec.roomId !== roomId) return false;
    if (nowMs > rec.expiresAtMs) {
      this.sessionsByPlayerId.delete(playerId);
      return false;
    }
    const candidateHash = this.hashToken(rawToken);
    return crypto.timingSafeEqual(Buffer.from(rec.tokenHash, 'hex'), Buffer.from(candidateHash, 'hex'));
  }

  public revokePlayer(playerId: string): void {
    this.sessionsByPlayerId.delete(playerId);
  }

  public pruneExpired(nowMs = Date.now()): number {
    let removed = 0;
    for (const [playerId, rec] of this.sessionsByPlayerId.entries()) {
      if (nowMs > rec.expiresAtMs) {
        this.sessionsByPlayerId.delete(playerId);
        removed += 1;
      }
    }
    return removed;
  }

  private hashToken(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }
}
