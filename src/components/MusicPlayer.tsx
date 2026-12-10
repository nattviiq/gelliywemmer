import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useResolvedMediaUrl } from '../services/cloudMedia.ts';
import type { MusicSettings } from '../types.ts';

interface MusicPlayerProps {
  music: MusicSettings;
}

export function MusicPlayer({ music }: MusicPlayerProps) {
  const resolvedUrl = useResolvedMediaUrl(music.url);
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [userMuted, setUserMuted] = useState(false);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el) return;

    el.volume = Math.max(0, Math.min(1, music.volume ?? 0.65));

    if (!resolvedUrl || !music.enabled) {
      el.pause();
      setIsPlaying(false);
      return;
    }

    if (userMuted) {
      el.pause();
      setIsPlaying(false);
      return;
    }

    const attemptPlay = () => {
      el.play()
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    };

    attemptPlay();

    const handleFirstInteraction = () => {
      if (!userMuted && music.enabled && resolvedUrl && el.paused) {
        attemptPlay();
      }
    };

    window.addEventListener('pointerdown', handleFirstInteraction, { once: true });
    window.addEventListener('keydown', handleFirstInteraction, { once: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [resolvedUrl, music.enabled, music.volume, userMuted]);

  if (!resolvedUrl) return null;

  const togglePlayback = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      setUserMuted(true);
    } else {
      setUserMuted(false);
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  };

  return (
    <>
      <video
        ref={mediaRef}
        src={resolvedUrl}
        loop
        playsInline
        preload="auto"
        className="hidden"
      />
      {music.enabled && (
        <button
          type="button"
          onClick={togglePlayback}
          aria-label={isPlaying ? 'ปิดเสียงเพลง' : 'เปิดเสียงเพลง'}
          title={isPlaying ? 'กำลังเล่นเพลง (แตะเพื่อพัก)' : 'แตะเพื่อเล่นเพลง'}
          className="fixed top-4 right-4 z-30 flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-pink-200 bg-white/90 px-3 text-xs font-medium text-[#7B445A] shadow-sm backdrop-blur-md transition-transform hover:scale-105 active:scale-95"
        >
          {isPlaying ? (
            <Volume2 className="h-4 w-4 text-[#DF6C98]" />
          ) : (
            <VolumeX className="h-4 w-4 text-[#A4798A]" />
          )}
          <span className="hidden sm:inline whitespace-nowrap">
            {isPlaying ? 'กำลังเล่นเพลง' : 'แตะเปิดเพลง'}
          </span>
        </button>
      )}
    </>
  );
}
