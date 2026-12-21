export const OFFICIAL_LOGO_SRC = '/assets/aistudio/divyam-boss-logo_47e2c894.png';

interface DivyamLogoProps {
  className?: string;
  alt?: string;
  glow?: boolean;
}

/**
 * Displays the exact uploaded official DIVYAM BOSS logo asset
 * preserving original aspect ratio and quality via object-contain.
 */
export function DivyamLogo({
  className = 'h-24 w-24',
  alt = 'DIVYAM BOSS official logo',
  glow = true,
}: DivyamLogoProps) {
  return (
    <img
      src={OFFICIAL_LOGO_SRC}
      alt={alt}
      referrerPolicy="no-referrer"
      draggable={false}
      className={`select-none object-contain shrink-0 ${
        glow ? 'drop-shadow-[0_0_20px_rgba(34,211,238,0.4)]' : ''
      } ${className}`}
    />
  );
}

interface DivyamBrandLockupProps {
  size?: 'sm' | 'md';
}

export function DivyamBrandLockup({ size = 'md' }: DivyamBrandLockupProps) {
  const textClass = size === 'sm' ? 'text-[14px]' : 'text-[17px] sm:text-[19px]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      {size === 'md' ? (
        <span className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center overflow-hidden rounded-full border border-cyan-400/75 bg-[#020814] shadow-[0_0_16px_rgba(14,165,233,0.55),0_0_6px_rgba(34,211,238,0.45)]">
          <img
            src={OFFICIAL_LOGO_SRC}
            alt="DIVYAM BOSS official logo"
            referrerPolicy="no-referrer"
            draggable={false}
            className="h-full w-full select-none rounded-full object-cover object-center"
          />
        </span>
      ) : (
        <DivyamLogo className="h-8 w-8" glow={false} />
      )}
      <span
        className={`font-[var(--font-display)] font-bold tracking-[0.12em] uppercase leading-none ${textClass}`}
      >
        <span className="text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.22)]">DIVYAM</span>{' '}
        <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-cyan-200 bg-clip-text text-transparent">
          BOSS
        </span>
      </span>
    </span>
  );
}
