import { Check, Loader2, Lock, Zap } from 'lucide-react';
import { DivyamLogo } from './DivyamLogo';

interface PurchaseCardProps {
  productName: string;
  priceInr: number;
  validity: string;
  isCreating: boolean;
  gatewayConfigured: boolean;
  onBuyNow: () => void;
  lastVerifiedKey: string | null;
  onViewVerifiedKey: () => void;
}

const FEATURES = [
  'Premium Access',
  '24/7 Server Support',
  'Instant Key Delivery',
  'Lifetime License',
];

export function PurchaseCard({
  priceInr,
  validity,
  isCreating,
  gatewayConfigured,
  onBuyNow,
  lastVerifiedKey,
  onViewVerifiedKey,
}: PurchaseCardProps) {
  return (
    <div className="w-full max-w-[404px]">
      <section
        className="dboss-card dboss-card-glow relative overflow-hidden rounded-[22px] px-7 py-8 sm:px-8 sm:py-9"
        aria-labelledby="premium-access-heading"
      >
        {/* Top subtle animated cyan edge highlight */}
        <div
          className="dboss-neon-edge pointer-events-none absolute inset-x-10 top-0 h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(103, 232, 249, 0.9) 50%, transparent 100%)',
          }}
        />

        {/* Official DIVYAM BOSS logo */}
        <div className="flex justify-center dboss-stagger" style={{ '--stagger-i': 0 } as React.CSSProperties}>
          <DivyamLogo className="h-30 w-30 sm:h-34 sm:w-34" />
        </div>

        {/* Heading & Description */}
        <div className="mt-5 text-center dboss-stagger" style={{ '--stagger-i': 1 } as React.CSSProperties}>
          <h1
            id="premium-access-heading"
            className="font-[var(--font-display)] text-[26px] font-bold tracking-tight text-white leading-tight"
          >
            Premium Access
          </h1>
          <p className="mt-2 text-[14px] leading-relaxed text-slate-400">
            Unlock the full potential of DIVYAM BOSS tools.
          </p>

          {/* LIMITED OFFER indicator */}
          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3.5 py-1 text-[11px] font-bold tracking-[0.12em] text-amber-300 uppercase">
            <Zap className="h-3 w-3 fill-amber-300 text-amber-300" aria-hidden="true" />
            <span>LIMITED OFFER</span>
          </div>
        </div>

        {/* Price display */}
        <div
          className="mt-6 flex items-baseline justify-center gap-1.5 pb-6 border-b border-cyan-500/15 dboss-stagger"
          style={{ '--stagger-i': 2 } as React.CSSProperties}
        >
          <span className="font-[var(--font-display)] text-[44px] font-bold leading-none text-white tabular-nums tracking-tight drop-shadow-[0_0_16px_rgba(34,211,238,0.2)]">
            ₹{priceInr}
          </span>
          <span className="text-[15px] font-medium text-slate-400">/ {validity}</span>
        </div>

        {/* Features */}
        <ul className="mt-6 space-y-3" aria-label="Included features">
          {FEATURES.map((feature, idx) => (
            <li
              key={feature}
              className="flex items-center gap-3 text-[14.5px] font-medium text-slate-200 dboss-stagger"
              style={{ '--stagger-i': 3 + idx } as React.CSSProperties}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
                <Check className="h-3 w-3 stroke-[2.8]" aria-hidden="true" />
              </span>
              <span>{feature}</span>
            </li>
          ))}
        </ul>

        {/* Primary Purchase CTA */}
        <div className="dboss-stagger" style={{ '--stagger-i': 7 } as React.CSSProperties}>
          <button
            type="button"
            onClick={onBuyNow}
            disabled={isCreating}
            className="dboss-btn-primary mt-7 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[11px] font-[var(--font-display)] text-[14px] font-bold tracking-[0.12em] text-slate-950 uppercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#040a14] disabled:cursor-wait disabled:opacity-90 whitespace-nowrap"
          >
            {isCreating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>PLEASE WAIT...</span>
              </>
            ) : (
              <span>BUY NOW</span>
            )}
          </button>

          {/* Discreet verified key revisit link if user already verified a key in this session */}
          {lastVerifiedKey && (
            <button
              type="button"
              onClick={onViewVerifiedKey}
              className="dboss-btn-neon mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-emerald-400/30 bg-emerald-500/10 py-2.5 text-xs font-semibold tracking-wider text-emerald-300 uppercase hover:bg-emerald-500/15"
            >
              View Activated License Key
            </button>
          )}
        </div>

        {/* Quiet security & configuration caption */}
        <div
          className="mt-5 flex items-center justify-center gap-1.5 text-[11.5px] text-slate-500 dboss-stagger"
          style={{ '--stagger-i': 8 } as React.CSSProperties}
        >
          <Lock className="h-3 w-3 text-cyan-400/75" aria-hidden="true" />
          <span>
            {gatewayConfigured
              ? 'Secured by FamGateway · Server-Verified Key'
              : 'FamGateway Ready · Awaiting API Key Setup'}
          </span>
        </div>
      </section>
    </div>
  );
}
