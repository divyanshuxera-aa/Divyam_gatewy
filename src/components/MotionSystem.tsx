import { useEffect, useState } from 'react';

/**
 * Lightweight delegated click ripple system.
 * Uses GPU-composited transform/opacity with pointer-events: none so it
 * never delays, blocks, or re-renders buttons or payment controls.
 */
export function GlobalClickRipple() {
  useEffect(() => {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const interactive = target.closest('button, a') as HTMLElement | null;
      if (!interactive || (interactive as HTMLButtonElement).disabled) return;
      if (interactive.dataset.noRipple === 'true') return;

      const rect = interactive.getBoundingClientRect();
      if (rect.width < 28 || rect.height < 24) return;

      // Ensure positioning context without altering layout
      const computed = window.getComputedStyle(interactive);
      if (computed.position === 'static') {
        interactive.style.position = 'relative';
      }
      if (computed.overflow === 'visible') {
        interactive.style.overflow = 'hidden';
      }

      const size = Math.max(rect.width, rect.height) * 0.9;
      const ripple = document.createElement('span');
      ripple.className = 'dboss-ripple';
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left}px`;
      ripple.style.top = `${event.clientY - rect.top}px`;

      interactive.appendChild(ripple);
      window.setTimeout(() => {
        ripple.remove();
      }, 560);
    };

    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, []);

  return null;
}

/**
 * Keeps a keyed view mounted briefly during exit so real exit animations
 * (fade-out + gentle scale-down / slide) play before the next view enters.
 */
export function useAnimatedStage<T extends string>(
  targetKey: T,
  exitDurationMs = 220,
): { renderedKey: T; isExiting: boolean } {
  const [renderedKey, setRenderedKey] = useState<T>(targetKey);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (targetKey === renderedKey) {
      setIsExiting(false);
      return;
    }

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setRenderedKey(targetKey);
      setIsExiting(false);
      return;
    }

    setIsExiting(true);
    const timer = window.setTimeout(() => {
      setRenderedKey(targetKey);
      setIsExiting(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [targetKey, renderedKey, exitDurationMs]);

  return { renderedKey, isExiting };
}

/**
 * Keeps a boolean-controlled modal mounted long enough to play its exit animation.
 */
export function useAnimatedPresence(isOpen: boolean, exitDurationMs = 240): {
  shouldRender: boolean;
  isExiting: boolean;
} {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (isOpen) {
      setShouldRender(true);
      setIsExiting(false);
      return;
    }

    if (!shouldRender) return;

    if (prefersReduced) {
      setShouldRender(false);
      setIsExiting(false);
      return;
    }

    setIsExiting(true);
    const timer = window.setTimeout(() => {
      setShouldRender(false);
      setIsExiting(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [isOpen, shouldRender, exitDurationMs]);

  return { shouldRender, isExiting };
}
