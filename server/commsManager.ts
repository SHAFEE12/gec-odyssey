import crypto from 'node:crypto';
import {
  NEARBY_CHAT_RADIUS_M,
  QUICK_COMMS_COOLDOWN_MS,
} from '../shared/multiplayer/protocol';
import {
  ChatChannel,
  ChatMessagePayload,
  QUICK_COMMS_PRESETS,
  QuickCommPresetId,
  VoiceChannel,
  VoiceConfigPayload,
  VoicePeerStatePayload,
} from '../shared/multiplayer/types';
import { GameRoom } from './roomManager';
import { ServerPlayerEntity } from './playerManager';

interface PlayerCommsState {
  chatTimestamps: number[];
  lastQuickCommAtMs: number;
  voiceActive: boolean;
  voiceChannel: VoiceChannel;
  isSpeaking: boolean;
  isMuted: boolean;
}

/**
 * Per-room server communication coordinator:
 * - Rate-limited, HTML-sanitized text chat (group & 45m nearby)
 * - Cooldown-guarded quick comms
 * - Voice channel membership & STUN/TURN configuration from environment
 */
export class CommsManager {
  private readonly playerComms = new Map<string, PlayerCommsState>();

  public getVoiceConfig(): VoiceConfigPayload {
    const stunRaw = process.env.STUN_URLS?.trim() || 'stun:stun.l.google.com:19302';
    const iceServers: VoiceConfigPayload['iceServers'] = [
      {
        urls: stunRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      },
    ];
    const turnUrl = process.env.TURN_URL?.trim();
    const turnUser = process.env.TURN_USERNAME?.trim();
    const turnCred = process.env.TURN_CREDENTIAL?.trim();
    if (turnUrl && turnUser && turnCred) {
      iceServers.push({
        urls: turnUrl,
        username: turnUser,
        credential: turnCred,
      });
    }
    return { iceServers };
  }

  public canSendChat(playerId: string, nowMs = Date.now()): boolean {
    const st = this.getOrCreate(playerId);
    const cutoff = nowMs - 5000;
    while (st.chatTimestamps.length > 0 && st.chatTimestamps[0] < cutoff) {
      st.chatTimestamps.shift();
    }
    if (st.chatTimestamps.length >= 6) {
      return false;
    }
    st.chatTimestamps.push(nowMs);
    return true;
  }

  public canSendQuickComm(playerId: string, nowMs = Date.now()): boolean {
    const st = this.getOrCreate(playerId);
    if (nowMs - st.lastQuickCommAtMs < QUICK_COMMS_COOLDOWN_MS) {
      return false;
    }
    st.lastQuickCommAtMs = nowMs;
    return true;
  }

  public buildPlayerChatMessage(params: {
    channel: 'group' | 'nearby';
    sender: ServerPlayerEntity;
    text: string;
    quickCommId?: QuickCommPresetId;
    nowMs?: number;
  }): ChatMessagePayload {
    return {
      id: crypto.randomUUID(),
      channel: params.channel,
      senderPlayerId: params.sender.playerId,
      senderName: params.sender.displayName,
      senderAccentColor: params.sender.accentColor,
      text: params.text,
      timestampMs: params.nowMs ?? Date.now(),
      ...(params.quickCommId ? { quickCommId: params.quickCommId } : {}),
    };
  }

  public buildQuickCommMessage(
    sender: ServerPlayerEntity,
    presetId: QuickCommPresetId,
    nowMs = Date.now()
  ): ChatMessagePayload {
    return this.buildPlayerChatMessage({
      channel: 'group',
      sender,
      text: QUICK_COMMS_PRESETS[presetId].text,
      quickCommId: presetId,
      nowMs,
    });
  }

  public buildSystemMessage(
    channel: Extract<ChatChannel, 'system' | 'race'>,
    text: string,
    nowMs = Date.now()
  ): ChatMessagePayload {
    return {
      id: crypto.randomUUID(),
      channel,
      senderPlayerId: null,
      senderName: channel === 'race' ? 'Race Control' : 'Campus Session',
      text,
      timestampMs: nowMs,
    };
  }

  public getRecipientsForChat(
    room: GameRoom,
    sender: ServerPlayerEntity,
    channel: 'group' | 'nearby'
  ): ServerPlayerEntity[] {
    const out: ServerPlayerEntity[] = [];
    for (const p of room.players.values()) {
      if (p.connectionStatus !== 'connected' || !p.socketId) continue;
      if (channel === 'group') {
        out.push(p);
      } else {
        const dist = Math.hypot(p.pos[0] - sender.pos[0], p.pos[2] - sender.pos[2]);
        const dy = Math.abs(p.pos[1] - sender.pos[1]);
        if (dist <= NEARBY_CHAT_RADIUS_M && dy <= 10) {
          out.push(p);
        }
      }
    }
    return out;
  }

  public setVoiceActive(
    playerId: string,
    active: boolean,
    channel: VoiceChannel,
    isSpeaking = false,
    isMuted = false
  ): VoicePeerStatePayload {
    const st = this.getOrCreate(playerId);
    st.voiceActive = active;
    st.voiceChannel = channel;
    st.isSpeaking = active ? isSpeaking : false;
    st.isMuted = isMuted;
    return {
      playerId,
      active: st.voiceActive,
      channel: st.voiceChannel,
      isSpeaking: st.isSpeaking,
      isMuted: st.isMuted,
    };
  }

  public getActiveVoicePeers(room: GameRoom): VoicePeerStatePayload[] {
    const out: VoicePeerStatePayload[] = [];
    for (const p of room.players.values()) {
      const st = this.playerComms.get(p.playerId);
      if (st?.voiceActive && p.connectionStatus === 'connected') {
        out.push({
          playerId: p.playerId,
          active: true,
          channel: st.voiceChannel,
          isSpeaking: st.isSpeaking,
          isMuted: st.isMuted,
        });
      }
    }
    return out;
  }

  public removePlayer(playerId: string): VoicePeerStatePayload | null {
    const st = this.playerComms.get(playerId);
    this.playerComms.delete(playerId);
    if (st?.voiceActive) {
      return {
        playerId,
        active: false,
        channel: st.voiceChannel,
        isSpeaking: false,
        isMuted: true,
      };
    }
    return null;
  }

  private getOrCreate(playerId: string): PlayerCommsState {
    let st = this.playerComms.get(playerId);
    if (!st) {
      st = {
        chatTimestamps: [],
        lastQuickCommAtMs: 0,
        voiceActive: false,
        voiceChannel: 'nearby',
        isSpeaking: false,
        isMuted: false,
      };
      this.playerComms.set(playerId, st);
    }
    return st;
  }
}
