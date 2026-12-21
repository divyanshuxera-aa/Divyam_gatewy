import { memo, useEffect, useRef, useState } from 'react';

const OVERLAY_VIDEO_SRC = '/assets/aistudio/d65e71f892bc52dfcc8d5e784279a62a_720w_f3e8a4b0.mp4';

/**
 * Persistent full-viewport animated video overlay.
 * Memoized and mounted once at the root so view changes, modals,
 * and payment state transitions never unmount or restart playback.
 */
export const AmbientVideoOverlay = memo(function AmbientVideoOverlay() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasPlaybackStarted, setHasPlaybackStarted] = useState(false);
  const [hasVideoError, setHasVideoError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Enforce muted & inline attributes directly on DOM for strict mobile autoplay rules
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.loop = true;
    video.setAttribute('webkit-playsinline', 'true');
    video.setAttribute('x5-playsinline', 'true');

    const tryPlay = () => {
      if (!video || hasVideoError) return;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            setHasPlaybackStarted(true);
          })
          .catch(() => {
            // Autoplay blocked by browser policy; fallback listener below will resume on first gesture
          });
      }
    };

    const handleCanPlay = () => tryPlay();
    const handlePlaying = () => setHasPlaybackStarted(true);
    const handleEnded = () => {
      // Safety net if a mobile WebView ignores the native loop attribute
      video.currentTime = 0;
      tryPlay();
    };
    const handleError = () => setHasVideoError(true);

    const handleFirstInteraction = () => {
      if (video.paused) {
        tryPlay();
      }
      if (!video.paused) {
        window.removeEventListener('pointerdown', handleFirstInteraction);
        window.removeEventListener('touchstart', handleFirstInteraction);
        window.removeEventListener('keydown', handleFirstInteraction);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && video.paused) {
        tryPlay();
      }
    };

    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleError);

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('touchstart', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    tryPlay();

    return () => {
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleError);
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('touchstart', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hasVideoError]);

  if (hasVideoError) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-0 h-[100vh] w-[100vw] overflow-hidden pointer-events-none select-none"
      aria-hidden="true"
    >
      <video
        ref={videoRef}
        src={OVERLAY_VIDEO_SRC}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
        className={`h-full w-full object-cover object-center transform-gpu will-change-transform transition-opacity duration-700 ${
          hasPlaybackStarted ? 'opacity-100' : 'opacity-90'
        }`}
      />

      {/* Subtle dark translucent scrim for crisp readability across all cards & text */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(2, 6, 13, 0.42) 0%, rgba(2, 6, 13, 0.68) 65%, rgba(2, 6, 13, 0.84) 100%)',
        }}
      />
      <div className="absolute inset-0 bg-[#020814]/22 pointer-events-none" />
    </div>
  );
});
