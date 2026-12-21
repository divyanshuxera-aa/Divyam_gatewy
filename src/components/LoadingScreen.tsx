import { useEffect, useState } from 'react';
import { DivyamLogo } from './DivyamLogo';

interface LoadingScreenProps {
  onComplete: () => void;
}

export function LoadingScreen({ onComplete }: LoadingScreenProps) {
  const [progress, setProgress] = useState(0);
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const startTime = performance.now();
    const duration = 1850;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const ratio = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - ratio, 2.2);
      setProgress(Math.round(eased * 100));

      if (ratio < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setExiting(true);
        window.setTimeout(onComplete, 340);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [onComplete]);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#02060d]/72 backdrop-blur-[4px] px-6 transition-all duration-350 ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      aria-live="polite"
      aria-label="Loading DIVYAM BOSS"
    >
      <div
        className="absolute w-[420px] h-[420px] rounded-full pointer-events-none"
        style={{
          background:
            'radial-gradient(circle, rgba(6, 182, 212, 0.22) 0%, rgba(14, 165, 233, 0.08) 45%, transparent 72%)',
        }}
      />

      <div className="relative z-10 flex w-full max-w-[320px] flex-col items-center">
        <DivyamLogo className="h-44 w-44 sm:h-52 sm:w-52" />

        <p className="mt-5 font-[var(--font-display)] text-xs font-semibold tracking-[0.28em] text-cyan-300/90 uppercase">
          INITIALIZING...
        </p>

        {/* Animated neon cyan progress bar */}
        <div className="relative mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-900 border border-cyan-500/20">
          <div
            className="relative h-full overflow-hidden rounded-full bg-gradient-to-r from-cyan-500 via-sky-400 to-cyan-200 transition-[width] duration-75"
            style={{
              width: `${progress}%`,
              boxShadow: '0 0 16px rgba(34, 211, 238, 0.7)',
            }}
          >
            <div className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent animate-shimmer" />
          </div>
        </div>

        <div className="mt-3 flex w-full items-center justify-between text-xs font-mono tabular-nums">
          <span className="text-slate-400">Secure Portal</span>
          <span className="font-semibold text-cyan-300">{progress}%</span>
        </div>
      </div>
    </div>
  );
}
