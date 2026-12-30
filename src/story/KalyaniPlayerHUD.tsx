import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { useStoryStore } from './storyStore';

const KALYANI_URL = '/assets/audio/music/kalyani.mp3';

function formatTrackTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export const KalyaniPlayerHUD: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const kalyaniPlayerOpen = useStoryStore((s) => s.kalyaniPlayerOpen);
  const setKalyaniPlayerOpen = useStoryStore((s) => s.setKalyaniPlayerOpen);
  const activeDialogue = useStoryStore((s) => s.activeDialogue);
  const incomingCall = useStoryStore((s) => s.incomingCall);
  const locale = useStoryStore((s) => s.locale);

  const [available, setAvailable] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.55);
  const [trackTime, setTrackTime] = useState({ current: 0, duration: 0 });
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!kalyaniPlayerOpen) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
      setPlaying(false);
      setTrackTime({ current: 0, duration: 0 });
      return;
    }
    let cancelled = false;
    fetch(KALYANI_URL, { method: 'HEAD' })
      .then((res) => {
        if (cancelled) return;
        const ct = res.headers.get('content-type') ?? '';
        const isAudio = res.ok && (ct.startsWith('audio/') || ct === 'application/octet-stream');
        setAvailable(isAudio);
      })
      .catch(() => {
        if (!cancelled) setAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kalyaniPlayerOpen]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
    };
  }, []);

  // Duck volume smoothly during ringing call or second-call phone conversation
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const isPhoneBusy =
      Boolean(incomingCall) ||
      activeDialogue?.treeId === 'dlg_s11_second_call' ||
      activeDialogue?.source === 'phone';
    audio.volume = isPhoneBusy ? volume * 0.2 : volume;
  }, [volume, activeDialogue, incomingCall]);

  if (phase !== 'playing' || !kalyaniPlayerOpen || available !== true) return null;

  const handlePlayToggle = () => {
    if (!available) return;
    if (!audioRef.current) {
      const el = new Audio(KALYANI_URL);
      el.loop = false;
      el.volume = volume;
      el.onloadedmetadata = () => {
        setTrackTime({ current: el.currentTime, duration: el.duration });
      };
      el.ontimeupdate = () => {
        setTrackTime({ current: el.currentTime, duration: el.duration || 0 });
      };
      el.onended = () => {
        setPlaying(false);
        setTrackTime((t) => ({ current: 0, duration: t.duration }));
      };
      audioRef.current = el;
    }
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      void audioRef.current
        .play()
        .then(() => setPlaying(true))
        .catch(() => setPlaying(false));
    }
  };

  const handleClose = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    setPlaying(false);
    setKalyaniPlayerOpen(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        right: 20,
        bottom: 132,
        zIndex: 28,
        width: 248,
        padding: '12px 14px',
        background: 'rgba(11, 14, 19, 0.86)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        borderRadius: 10,
        backdropFilter: 'blur(12px)',
        color: '#f1f5f9',
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
      }}
      aria-label="In-vehicle music player"
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div>
          <div style={{ fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#94a3b8' }}>
            {locale === 'hi' ? 'म्यूज़िक प्लेयर' : 'Audio Player'}
          </div>
          <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>
            Kalyani
            {trackTime.duration > 0 && (
              <span style={{ fontSize: '0.72rem', fontWeight: 400, color: '#94a3b8', marginLeft: 8 }}>
                {formatTrackTime(trackTime.current)} / {formatTrackTime(trackTime.duration)}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          className="aaa-text-btn"
          style={{ fontSize: '0.78rem', padding: '2px 6px' }}
          onClick={handleClose}
          aria-label="Close player"
        >
          ✕
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <button
          type="button"
          className="aaa-choice active"
          style={{ padding: '6px 12px', fontSize: '0.78rem', flex: 1 }}
          onClick={handlePlayToggle}
        >
          {playing
            ? locale === 'hi' ? 'रोकें' : 'Pause'
            : audioRef.current
              ? locale === 'hi' ? 'जारी रखें' : 'Resume'
              : locale === 'hi' ? 'कल्याणी चलाएं' : 'Play Kalyani'}
        </button>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.74rem', color: '#cbd5e1' }}>
        <span>Vol</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
          style={{ flex: 1, accentColor: '#e5b869' }}
        />
      </label>
    </div>
  );
};
