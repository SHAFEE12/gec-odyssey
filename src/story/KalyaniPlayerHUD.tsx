import React, { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../state/gameStore';
import { useStoryStore } from './storyStore';

const KALYANI_URL = '/assets/audio/music/kalyani.mp3';

export const KalyaniPlayerHUD: React.FC = () => {
  const phase = useGameStore((s) => s.phase);
  const kalyaniPlayerOpen = useStoryStore((s) => s.kalyaniPlayerOpen);
  const setKalyaniPlayerOpen = useStoryStore((s) => s.setKalyaniPlayerOpen);
  const activeDialogue = useStoryStore((s) => s.activeDialogue);
  const locale = useStoryStore((s) => s.locale);

  const [available, setAvailable] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.55);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!kalyaniPlayerOpen) return;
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

  // Duck volume smoothly during hands-free phone call (Scene 11)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const isHandsFreeCall =
      activeDialogue?.source === 'hands_free' && activeDialogue.treeId === 'dlg_s11_second_call';
    audio.volume = isHandsFreeCall ? volume * 0.2 : volume;
  }, [volume, activeDialogue]);

  if (phase !== 'playing' || !kalyaniPlayerOpen || available !== true) return null;

  const handlePlayToggle = () => {
    if (!available) return;
    if (!audioRef.current) {
      const el = new Audio(KALYANI_URL);
      el.loop = false;
      el.volume = volume;
      el.onended = () => setPlaying(false);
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
          <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>Kalyani</div>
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
