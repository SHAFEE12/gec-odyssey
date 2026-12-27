import { DEFAULT_VOICE_RADIUS_M } from '../../shared/multiplayer/protocol';
import {
  VoiceChannel,
  VoiceConfigPayload,
  VoiceIcePayload,
  VoicePeerStatePayload,
  VoiceSdpPayload,
} from '../../shared/multiplayer/types';
import { audioManager } from '../audio/audioManager';
import { livePlayerTransform, liveVehicleTransform, useGameStore } from '../state/gameStore';
import { liveMultiplayerRuntime, useMultiplayerStore } from './multiplayerStore';

export interface VoiceSignalingSender {
  sendVoiceJoin: (channel: VoiceChannel) => void;
  sendVoiceLeave: () => void;
  sendVoiceState: (state: { channel: VoiceChannel; isMuted: boolean; isSpeaking: boolean }) => void;
  sendVoiceOffer: (toPlayerId: string, sdp: RTCSessionDescriptionInit) => void;
  sendVoiceAnswer: (toPlayerId: string, sdp: RTCSessionDescriptionInit) => void;
  sendVoiceIce: (toPlayerId: string, candidate: RTCIceCandidateInit) => void;
}

/**
 * Compute smooth proximity voice attenuation (0..1) given distance & hearing radius.
 */
export function computeProximityVoiceGain(
  distanceM: number,
  hearingRadiusM: number = DEFAULT_VOICE_RADIUS_M
): number {
  if (!Number.isFinite(distanceM) || hearingRadiusM <= 0) return 0;
  if (distanceM <= 2.5) return 1;
  if (distanceM >= hearingRadiusM) return 0;
  const t = (distanceM - 2.5) / Math.max(0.1, hearingRadiusM - 2.5);
  // Smooth quadratic rolloff for natural open-world falloff
  return Math.max(0, Math.min(1, (1 - t) * (1 - t * 0.45)));
}

/**
 * Compute stereo pan (-1 left .. +1 right) from listener yaw and relative XZ vector.
 */
export function computeStereoPan(
  listenerX: number,
  listenerZ: number,
  listenerYaw: number,
  sourceX: number,
  sourceZ: number
): number {
  const dx = sourceX - listenerX;
  const dz = sourceZ - listenerZ;
  const distSq = dx * dx + dz * dz;
  if (distSq < 0.04) return 0;
  const invLen = 1 / Math.sqrt(distSq);
  const nx = dx * invLen;
  const nz = dz * invLen;
  // Right vector for Three.js yaw around Y (forward = -sin(yaw), -cos(yaw) or sin(yaw), cos(yaw))
  const rightX = Math.cos(listenerYaw);
  const rightZ = -Math.sin(listenerYaw);
  const dot = nx * rightX + nz * rightZ;
  return Math.max(-0.88, Math.min(0.88, dot));
}

interface PeerConnectionBundle {
  playerId: string;
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
  remoteStream: MediaStream | null;
  hiddenAudioEl: HTMLAudioElement | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  filterNode: BiquadFilterNode | null;
  pannerNode: StereoPannerNode | null;
  gainNode: GainNode | null;
  analyserNode: AnalyserNode | null;
  analyserBins: Uint8Array | null;
  lastBytesRecv: number;
  lastStatsTimeMs: number;
  isCurrentlySpeaking: boolean;
}

class VoiceManager {
  private sender: VoiceSignalingSender | null = null;
  private localStream: MediaStream | null = null;
  private localCtx: AudioContext | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localBins: Uint8Array | null = null;
  private peers = new Map<string, PeerConnectionBundle>();
  private spatialTimer: number | null = null;
  private statsTimer: number | null = null;
  private lastLocalSpeaking = false;
  private lastSentMuted = false;
  private lastSentChannel: VoiceChannel = 'nearby';
  private lifecycleBound = false;

  public setSignalingSender(sender: VoiceSignalingSender | null): void {
    this.sender = sender;
  }

  private bindWindowLifecycle(): void {
    if (this.lifecycleBound || typeof window === 'undefined') return;
    this.lifecycleBound = true;
    const stopPtt = () => {
      if (useMultiplayerStore.getState().pttActive) {
        this.setPttActive(false);
      }
    };
    window.addEventListener('blur', stopPtt);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopPtt();
    });
  }

  private getOrCreateAudioContext(): AudioContext | null {
    const shared = audioManager.getAudioContext();
    if (shared) {
      if (shared.state === 'suspended') {
        void shared.resume().catch(() => {});
      }
      return shared;
    }
    if (!this.localCtx && typeof window !== 'undefined') {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctor) {
        this.localCtx = new Ctor();
      }
    }
    if (this.localCtx && this.localCtx.state === 'suspended') {
      void this.localCtx.resume().catch(() => {});
    }
    return this.localCtx;
  }

  public async refreshDevices(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
      const speakers = devices
        .filter((d) => d.kind === 'audiooutput')
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Speaker ${i + 1}` }));
      useMultiplayerStore.getState().setVoiceStatePatch({
        availableMics: mics,
        availableSpeakers: speakers,
      });
    } catch {
      // Ignore enumeration errors
    }
  }

  public async enableVoice(): Promise<boolean> {
    this.bindWindowLifecycle();
    const store = useMultiplayerStore.getState();
    if (store.mode !== 'multiplayer' || !store.roomId) return false;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      store.setVoiceStatePatch({
        micPermission: 'unavailable',
        voiceError: 'Microphone API unavailable in this browser context.',
        voiceEnabled: false,
      });
      return false;
    }

    try {
      const micId = store.selectedMicId;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: micId ? { exact: micId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      this.stopLocalTracks();
      this.localStream = stream;
      this.setupLocalAnalyser(stream);
      this.applyTrackTransmitState();

      store.setVoiceStatePatch({
        micPermission: 'granted',
        voiceEnabled: true,
        voiceError: null,
      });

      await this.refreshDevices();
      this.startTimers();
      this.sender?.sendVoiceJoin(store.voiceChannel);
      this.syncAllPeerConnections();
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone permission denied.';
      const name = err instanceof Error ? err.name : '';
      const denied = name === 'NotAllowedError' || name === 'PermissionDeniedError';
      store.setVoiceStatePatch({
        micPermission: denied ? 'denied' : 'unavailable',
        voiceEnabled: false,
        voiceError: denied
          ? 'Microphone permission denied. Allow mic access in browser site settings and retry.'
          : `Microphone error: ${msg}`,
      });
      return false;
    }
  }

  public disableVoice(): void {
    const store = useMultiplayerStore.getState();
    if (store.voiceEnabled) {
      this.sender?.sendVoiceLeave();
    }
    this.disposeAllPeers();
    this.stopLocalTracks();
    this.stopTimers();
    audioManager.setVoiceDucking(false);
    this.lastLocalSpeaking = false;
    store.setVoiceStatePatch({
      voiceEnabled: false,
      pttActive: false,
      localSpeaking: false,
      voiceAudioNodeCount: 0,
    });
  }

  public async reconnectVoice(): Promise<void> {
    const store = useMultiplayerStore.getState();
    if (!store.voiceEnabled) {
      await this.enableVoice();
      return;
    }
    this.disposeAllPeers();
    store.setVoiceStatePatch({ voiceError: null });
    this.sender?.sendVoiceJoin(store.voiceChannel);
    this.syncAllPeerConnections();
  }

  public setPttActive(active: boolean): void {
    const store = useMultiplayerStore.getState();
    if (store.pttActive === active) return;
    store.setVoiceStatePatch({ pttActive: active });
    this.applyTrackTransmitState();
  }

  public setOpenMic(openMic: boolean): void {
    useMultiplayerStore.getState().setVoiceStatePatch({ openMic });
    this.applyTrackTransmitState();
  }

  public setMicMuted(micMuted: boolean): void {
    useMultiplayerStore.getState().setVoiceStatePatch({ micMuted });
    this.applyTrackTransmitState();
    this.emitLocalVoiceState(true);
  }

  public setVoiceChannel(voiceChannel: VoiceChannel): void {
    useMultiplayerStore.getState().setVoiceStatePatch({ voiceChannel });
    this.emitLocalVoiceState(true);
    this.updateSpatialAudio();
  }

  public async setMicDevice(deviceId: string): Promise<void> {
    useMultiplayerStore.getState().setVoiceStatePatch({ selectedMicId: deviceId });
    if (!useMultiplayerStore.getState().voiceEnabled) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.stopLocalTracks();
      this.localStream = stream;
      this.setupLocalAnalyser(stream);
      this.applyTrackTransmitState();

      const newTrack = stream.getAudioTracks()[0];
      if (newTrack) {
        for (const bundle of this.peers.values()) {
          const sender = bundle.pc.getSenders().find((s) => s.track?.kind === 'audio');
          if (sender) {
            void sender.replaceTrack(newTrack);
          } else {
            bundle.pc.addTrack(newTrack, stream);
          }
        }
      }
    } catch (err) {
      useMultiplayerStore.getState().setVoiceStatePatch({
        voiceError: err instanceof Error ? err.message : 'Failed to switch microphone',
      });
    }
  }

  public async setSpeakerDevice(deviceId: string): Promise<void> {
    useMultiplayerStore.getState().setVoiceStatePatch({ selectedSpeakerId: deviceId });
    const ctx = this.getOrCreateAudioContext() as (AudioContext & {
      setSinkId?: (id: string) => Promise<void>;
    }) | null;
    if (ctx && typeof ctx.setSinkId === 'function' && deviceId) {
      try {
        await ctx.setSinkId(deviceId);
      } catch {
        // Not supported or denied on this platform
      }
    }
  }

  private applyTrackTransmitState(): void {
    const s = useMultiplayerStore.getState();
    const canTransmit = s.voiceEnabled && !s.micMuted && (s.openMic || s.pttActive);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = canTransmit;
      }
    }
    if (!canTransmit && s.localSpeaking) {
      s.setVoiceStatePatch({ localSpeaking: false });
      this.lastLocalSpeaking = false;
      this.emitLocalVoiceState(true);
    }
  }

  private setupLocalAnalyser(stream: MediaStream): void {
    try {
      this.localSource?.disconnect();
    } catch {
      // ignore
    }
    const ctx = this.getOrCreateAudioContext();
    if (!ctx) return;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.5;
    source.connect(analyser);
    this.localSource = source;
    this.localAnalyser = analyser;
    this.localBins = new Uint8Array(analyser.frequencyBinCount);
  }

  private stopLocalTracks(): void {
    try {
      this.localSource?.disconnect();
    } catch {
      // ignore
    }
    this.localSource = null;
    this.localAnalyser = null;
    this.localBins = null;
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        t.stop();
      }
      this.localStream = null;
    }
  }

  private emitLocalVoiceState(force = false): void {
    const s = useMultiplayerStore.getState();
    if (!s.voiceEnabled) return;
    if (
      !force &&
      s.localSpeaking === this.lastLocalSpeaking &&
      s.micMuted === this.lastSentMuted &&
      s.voiceChannel === this.lastSentChannel
    ) {
      return;
    }
    this.lastLocalSpeaking = s.localSpeaking;
    this.lastSentMuted = s.micMuted;
    this.lastSentChannel = s.voiceChannel;
    this.sender?.sendVoiceState({
      channel: s.voiceChannel,
      isMuted: s.micMuted,
      isSpeaking: s.localSpeaking,
    });
  }

  public handleVoiceConfig(_cfg: VoiceConfigPayload): void {
    // Store already updated; if voice is active, keep existing connections.
  }

  public handleVoicePeerState(payload: VoicePeerStatePayload): void {
    const store = useMultiplayerStore.getState();
    if (payload.playerId === store.localPlayerId) return;
    if (!payload.active) {
      this.disposePeer(payload.playerId);
      store.removePeerVoiceState(payload.playerId);
      return;
    }
    store.upsertPeerVoiceState(payload);
    if (store.voiceEnabled) {
      const isInitiator = (store.localPlayerId ?? '') < payload.playerId;
      this.ensurePeerConnection(payload.playerId, isInitiator);
    }
  }

  public handleParticipantLeft(playerId: string): void {
    this.disposePeer(playerId);
    useMultiplayerStore.getState().removePeerVoiceState(playerId);
  }

  public async handleOffer(payload: VoiceSdpPayload): Promise<void> {
    const fromId = payload.fromPlayerId;
    if (!fromId) return;
    const store = useMultiplayerStore.getState();
    if (!store.voiceEnabled) return;
    const bundle = this.ensurePeerConnection(fromId, false);
    if (!bundle) return;

    const localId = store.localPlayerId ?? '';
    const polite = localId < fromId;
    const offerCollision = bundle.makingOffer || bundle.pc.signalingState !== 'stable';
    bundle.ignoreOffer = !polite && offerCollision;
    if (bundle.ignoreOffer) return;

    try {
      await bundle.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      await this.flushPendingIce(bundle);
      const answer = await bundle.pc.createAnswer();
      await bundle.pc.setLocalDescription(answer);
      if (bundle.pc.localDescription) {
        const desc = bundle.pc.localDescription;
        if (desc.sdp) {
          this.sender?.sendVoiceAnswer(fromId, { type: 'answer', sdp: desc.sdp });
        }
      }
    } catch (err) {
      store.setVoiceStatePatch({
        voiceError: `Voice negotiation error: ${err instanceof Error ? err.message : 'offer failed'}`,
      });
    }
  }

  public async handleAnswer(payload: VoiceSdpPayload): Promise<void> {
    const fromId = payload.fromPlayerId;
    if (!fromId) return;
    const bundle = this.peers.get(fromId);
    if (!bundle) return;
    try {
      await bundle.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
      await this.flushPendingIce(bundle);
    } catch {
      // Ignore stale answers
    }
  }

  public async handleIce(payload: VoiceIcePayload): Promise<void> {
    const fromId = payload.fromPlayerId;
    if (!fromId) return;
    const bundle = this.peers.get(fromId);
    if (!bundle) return;
    try {
      if (!bundle.pc.remoteDescription) {
        bundle.pendingIce.push(payload.candidate);
      } else {
        await bundle.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      }
    } catch {
      if (!bundle.ignoreOffer) {
        // Ignore transient candidate failures
      }
    }
  }

  private async flushPendingIce(bundle: PeerConnectionBundle): Promise<void> {
    while (bundle.pendingIce.length > 0) {
      const c = bundle.pendingIce.shift()!;
      try {
        await bundle.pc.addIceCandidate(new RTCIceCandidate(c));
      } catch {
        // ignore
      }
    }
  }

  private syncAllPeerConnections(): void {
    const store = useMultiplayerStore.getState();
    if (!store.voiceEnabled) return;
    for (const [peerId, peer] of Object.entries(store.peerVoiceStates)) {
      if (peer.active && peerId !== store.localPlayerId) {
        const isInitiator = (store.localPlayerId ?? '') < peerId;
        this.ensurePeerConnection(peerId, isInitiator);
      }
    }
  }

  private ensurePeerConnection(remotePlayerId: string, shouldOffer = true): PeerConnectionBundle | null {
    if (this.peers.has(remotePlayerId)) {
      return this.peers.get(remotePlayerId)!;
    }
    if (typeof RTCPeerConnection === 'undefined') return null;

    const store = useMultiplayerStore.getState();
    const iceServers = store.voiceConfig?.iceServers ?? [{ urls: 'stun:stun.l.google.com:19302' }];
    const pc = new RTCPeerConnection({ iceServers });

    const bundle: PeerConnectionBundle = {
      playerId: remotePlayerId,
      pc,
      makingOffer: false,
      ignoreOffer: false,
      pendingIce: [],
      remoteStream: null,
      hiddenAudioEl: null,
      sourceNode: null,
      filterNode: null,
      pannerNode: null,
      gainNode: null,
      analyserNode: null,
      analyserBins: null,
      lastBytesRecv: 0,
      lastStatsTimeMs: 0,
      isCurrentlySpeaking: false,
    };

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    if (shouldOffer) {
      pc.onnegotiationneeded = async () => {
        try {
          bundle.makingOffer = true;
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (pc.localDescription) {
            this.sender?.sendVoiceOffer(remotePlayerId, pc.localDescription.toJSON());
          }
        } catch {
          // ignore
        } finally {
          bundle.makingOffer = false;
        }
      };
    }

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sender?.sendVoiceIce(remotePlayerId, e.candidate.toJSON());
      }
    };

    pc.onconnectionstatechange = () => {
      useMultiplayerStore.getState().updatePeerVoiceMetrics(remotePlayerId, {
        connectionState: pc.connectionState,
      });
      if (pc.connectionState === 'failed') {
        useMultiplayerStore.getState().setVoiceStatePatch({
          voiceError: 'Voice peer connection failed (NAT/firewall). Try Reconnect Voice.',
        });
      }
    };

    pc.ontrack = (e) => {
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      this.attachRemoteStream(bundle, stream);
    };

    this.peers.set(remotePlayerId, bundle);
    this.updateAudioNodeCount();
    return bundle;
  }

  private attachRemoteStream(bundle: PeerConnectionBundle, stream: MediaStream): void {
    if (bundle.remoteStream === stream) return;
    bundle.remoteStream = stream;

    // Chromium requires a muted <audio> element attached to remote WebRTC MediaStream
    // so the MediaStreamAudioSourceNode receives active audio frames.
    if (typeof document !== 'undefined' && !bundle.hiddenAudioEl) {
      const el = document.createElement('audio');
      el.autoplay = true;
      el.muted = true;
      el.srcObject = stream;
      el.style.display = 'none';
      document.body.appendChild(el);
      void el.play().catch(() => {});
      bundle.hiddenAudioEl = el;
    }

    const ctx = this.getOrCreateAudioContext();
    if (!ctx) return;

    try {
      bundle.sourceNode?.disconnect();
      bundle.filterNode?.disconnect();
      bundle.pannerNode?.disconnect();
      bundle.gainNode?.disconnect();
      bundle.analyserNode?.disconnect();
    } catch {
      // ignore
    }

    const source = ctx.createMediaStreamSource(stream);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 22000;

    const panner = ctx.createStereoPanner();
    panner.pan.value = 0;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;

    source.connect(filter);
    filter.connect(panner);
    panner.connect(gain);
    gain.connect(analyser);
    gain.connect(ctx.destination);

    bundle.sourceNode = source;
    bundle.filterNode = filter;
    bundle.pannerNode = panner;
    bundle.gainNode = gain;
    bundle.analyserNode = analyser;
    bundle.analyserBins = new Uint8Array(analyser.frequencyBinCount);
    this.updateAudioNodeCount();
  }

  private updateAudioNodeCount(): void {
    let count = this.localAnalyser ? 2 : 0;
    for (const b of this.peers.values()) {
      if (b.gainNode) count += 5;
    }
    useMultiplayerStore.getState().setVoiceStatePatch({ voiceAudioNodeCount: count });
  }

  private startTimers(): void {
    if (this.spatialTimer === null && typeof window !== 'undefined') {
      this.spatialTimer = window.setInterval(() => {
        this.sampleLocalSpeaking();
        this.updateSpatialAudio();
      }, 66);
    }
    if (this.statsTimer === null && typeof window !== 'undefined') {
      this.statsTimer = window.setInterval(() => {
        void this.pollRtcStats();
      }, 1000);
    }
  }

  private stopTimers(): void {
    if (this.spatialTimer !== null) {
      clearInterval(this.spatialTimer);
      this.spatialTimer = null;
    }
    if (this.statsTimer !== null) {
      clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  private sampleLocalSpeaking(): void {
    const s = useMultiplayerStore.getState();
    const canTransmit = s.voiceEnabled && !s.micMuted && (s.openMic || s.pttActive);
    let speaking = false;
    if (canTransmit && this.localAnalyser && this.localBins) {
      this.localAnalyser.getByteFrequencyData(this.localBins);
      let sum = 0;
      for (let i = 0; i < this.localBins.length; i++) sum += this.localBins[i];
      const avg = sum / Math.max(1, this.localBins.length);
      speaking = avg > 14;
    }
    if (speaking !== s.localSpeaking) {
      s.setVoiceStatePatch({ localSpeaking: speaking });
      this.emitLocalVoiceState(true);
    }
  }

  private updateSpatialAudio(): void {
    const s = useMultiplayerStore.getState();
    if (!s.voiceEnabled) return;

    const listenerX = liveVehicleTransform.active ? liveVehicleTransform.x : livePlayerTransform.x;
    const listenerZ = liveVehicleTransform.active ? liveVehicleTransform.z : livePlayerTransform.z;
    const listenerYaw = liveVehicleTransform.active ? liveVehicleTransform.yaw : livePlayerTransform.yaw;
    const localInterior = useGameStore.getState().currentInterior?.buildingId ?? null;
    const nowMs = performance.now();

    let anyRemoteSpeaking = false;

    for (const [peerId, bundle] of this.peers.entries()) {
      const peerState = s.peerVoiceStates[peerId];
      const meta = liveMultiplayerRuntime.remoteMeta.get(peerId);

      // Compute peer's live world position (preferring active vehicle transform if mounted)
      let peerX = meta?.pos[0] ?? listenerX;
      let peerZ = meta?.pos[2] ?? listenerZ;
      if (meta?.vehicleId) {
        const veh = liveMultiplayerRuntime.vehicleSyncBuffer.sampleVehicle(meta.vehicleId, nowMs);
        if (veh) {
          peerX = veh.pos[0];
          peerZ = veh.pos[2];
        }
      }

      const isGroup = s.voiceChannel === 'group' || peerState?.channel === 'group';
      const peerMuted = peerState?.muted || peerState?.isMuted;
      let targetGain = 0;
      let targetPan = 0;
      let targetCutoff = 22000;

      if (!peerMuted) {
        const baseVol = s.incomingVoiceVolume * (peerState?.volume ?? 1);
        if (isGroup) {
          targetGain = baseVol;
          targetPan = 0;
        } else {
          const dist = Math.hypot(peerX - listenerX, peerZ - listenerZ);
          const atten = computeProximityVoiceGain(dist, s.hearingRadiusM);
          targetGain = baseVol * atten;
          targetPan = computeStereoPan(listenerX, listenerZ, listenerYaw, peerX, peerZ);
          const peerInterior = meta?.interiorBuildingId ?? null;
          if (localInterior !== peerInterior) {
            targetCutoff = 950;
            targetGain *= 0.65;
          }
        }
      }

      const ctx = this.getOrCreateAudioContext();
      if (ctx && bundle.gainNode && bundle.pannerNode && bundle.filterNode) {
        const now = ctx.currentTime;
        bundle.gainNode.gain.setTargetAtTime(Math.max(0, Math.min(2, targetGain)), now, 0.06);
        bundle.pannerNode.pan.setTargetAtTime(targetPan, now, 0.06);
        bundle.filterNode.frequency.setTargetAtTime(targetCutoff, now, 0.1);
      }

      // Remote speaking detection via audio analyser
      let remoteSpeaking = Boolean(peerState?.isSpeaking);
      if (bundle.analyserNode && bundle.analyserBins && targetGain > 0.02) {
        bundle.analyserNode.getByteFrequencyData(bundle.analyserBins);
        let sum = 0;
        for (let i = 0; i < bundle.analyserBins.length; i++) sum += bundle.analyserBins[i];
        if (sum / Math.max(1, bundle.analyserBins.length) > 12) {
          remoteSpeaking = true;
        }
      }
      bundle.isCurrentlySpeaking = remoteSpeaking && targetGain > 0.02;
      if (bundle.isCurrentlySpeaking) {
        anyRemoteSpeaking = true;
      }

      const audible = targetGain > 0.02;
      if (peerState && peerState.audible !== audible) {
        s.updatePeerVoiceMetrics(peerId, { audible });
      }
    }

    audioManager.setVoiceDucking(s.duckingEnabled && anyRemoteSpeaking);
  }

  private async pollRtcStats(): Promise<void> {
    const now = performance.now();
    for (const [peerId, bundle] of this.peers.entries()) {
      try {
        const stats = await bundle.pc.getStats();
        let rttMs = 0;
        let packetLossPct = 0;
        let bytesRecv = 0;
        let iceType = 'unknown';

        const remoteCandidates = new Map<string, string>();
        stats.forEach((report) => {
          if (report.type === 'remote-candidate' && report.candidateType) {
            remoteCandidates.set(report.id, String(report.candidateType));
          }
        });

        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            (report.nominated || report.state === 'succeeded')
          ) {
            if (typeof report.currentRoundTripTime === 'number') {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
            if (report.remoteCandidateId && remoteCandidates.has(report.remoteCandidateId)) {
              iceType = remoteCandidates.get(report.remoteCandidateId)!;
            }
          }
          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            bytesRecv += Number(report.bytesReceived ?? 0);
            const lost = Number(report.packetsLost ?? 0);
            const recv = Number(report.packetsReceived ?? 0);
            if (lost + recv > 0) {
              packetLossPct = Math.round((lost / (lost + recv)) * 1000) / 10;
            }
          }
        });

        let bitrateKbps = 0;
        if (bundle.lastStatsTimeMs > 0 && now > bundle.lastStatsTimeMs) {
          const dtSec = (now - bundle.lastStatsTimeMs) / 1000;
          bitrateKbps = Math.max(
            0,
            Math.round(((bytesRecv - bundle.lastBytesRecv) * 8) / (dtSec * 1000))
          );
        }
        bundle.lastBytesRecv = bytesRecv;
        bundle.lastStatsTimeMs = now;

        useMultiplayerStore.getState().updatePeerVoiceMetrics(peerId, {
          rttMs,
          packetLossPct,
          bitrateKbps,
          iceType,
          connectionState: bundle.pc.connectionState,
        });
      } catch {
        // Ignore stats error on closed connection
      }
    }
  }

  private disposePeer(playerId: string): void {
    const bundle = this.peers.get(playerId);
    if (!bundle) return;
    this.peers.delete(playerId);
    try {
      bundle.sourceNode?.disconnect();
      bundle.filterNode?.disconnect();
      bundle.pannerNode?.disconnect();
      bundle.gainNode?.disconnect();
      bundle.analyserNode?.disconnect();
    } catch {
      // ignore
    }
    if (bundle.hiddenAudioEl) {
      bundle.hiddenAudioEl.srcObject = null;
      bundle.hiddenAudioEl.remove();
      bundle.hiddenAudioEl = null;
    }
    try {
      bundle.pc.close();
    } catch {
      // ignore
    }
    this.updateAudioNodeCount();
  }

  private disposeAllPeers(): void {
    for (const id of Array.from(this.peers.keys())) {
      this.disposePeer(id);
    }
  }

  public disposeAll(): void {
    this.disposeAllPeers();
    this.stopLocalTracks();
    this.stopTimers();
    audioManager.setVoiceDucking(false);
    this.lastLocalSpeaking = false;
    useMultiplayerStore.getState().setVoiceStatePatch({
      voiceEnabled: false,
      pttActive: false,
      localSpeaking: false,
      voiceAudioNodeCount: 0,
    });
  }
}

export const voiceManager = new VoiceManager();
