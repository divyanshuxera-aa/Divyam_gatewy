import { Check, CheckCircle2, Copy, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { OrderResponse } from '../types';
import { DivyamLogo } from './DivyamLogo';

interface SuccessScreenProps {
  order: OrderResponse;
  onProceed: () => void;
}

export function SuccessScreen({ order, onProceed }: SuccessScreenProps) {
  const [copied, setCopied] = useState(false);
  const licenseKey = order.licenseKey;

  // Hard guard: never render success screen without a server-verified key
  if (order.status !== 'SUCCESS' || !licenseKey) {
    return null;
  }

  async function handleCopyKey() {
    if (!licenseKey) return;
    try {
      await navigator.clipboard.writeText(licenseKey);
      setCopied(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = licenseKey;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
    }
    window.setTimeout(() => setCopied(false), 2600);
  }

  return (
    <div className="w-full max-w-[404px]">
      <section
        className="dboss-card dboss-card-glow relative overflow-hidden rounded-[22px] px-7 py-8 sm:px-8 text-center"
        aria-labelledby="payment-success-heading"
      >
        <div
          className="dboss-neon-edge pointer-events-none absolute inset-x-8 top-0 h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(52, 211, 153, 0.92) 50%, transparent 100%)',
          }}
        />

        {/* Official DIVYAM BOSS logo + animated success ring */}
        <div
          className="flex flex-col items-center dboss-stagger"
          style={{ '--stagger-i': 0 } as React.CSSProperties}
        >
          <DivyamLogo className="h-20 w-20 sm:h-22 sm:w-22" />
          <div className="relative mt-3 flex h-14 w-14 items-center justify-center">
            <span className="absolute inset-0 rounded-full bg-emerald-400/20 blur-xl" aria-hidden="true" />
            <div className="relative flex h-13 w-13 items-center justify-center rounded-full border-2 border-emerald-400/85 bg-emerald-500/15 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.4)] animate-check-pop">
              <CheckCircle2 className="h-7 w-7 stroke-[2.2]" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="dboss-stagger" style={{ '--stagger-i': 1 } as React.CSSProperties}>
          <h2
            id="payment-success-heading"
            className="mt-5 font-[var(--font-display)] text-[24px] font-bold tracking-[0.06em] text-white uppercase leading-tight"
          >
            Payment Successful
          </h2>
          <p className="mt-1.5 text-xs font-semibold tracking-[0.16em] text-cyan-300 uppercase">
            DIVYAM BOSS PREMIUM ACTIVATED
          </p>
        </div>

        {/* License Key Delivery Box */}
        <div
          className="mt-6 rounded-xl border border-cyan-400/35 bg-slate-950/85 p-4 shadow-[inset_0_0_24px_rgba(6,182,212,0.08)] dboss-stagger"
          style={{ '--stagger-i': 2 } as React.CSSProperties}
        >
          <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-400 uppercase">
            Your License Key
          </p>
          <p className="mt-2 select-all font-mono text-[15px] sm:text-[16px] font-bold tracking-[0.08em] text-cyan-200 break-all">
            {licenseKey}
          </p>

          <button
            type="button"
            onClick={handleCopyKey}
            className={`dboss-btn-neon mt-4 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] border text-xs font-bold tracking-[0.12em] uppercase ${
              copied
                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-cyan-400/40 bg-cyan-500/12 text-cyan-200 hover:bg-cyan-500/22'
            }`}
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Key Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Copy Key</span>
              </>
            )}
          </button>

          {copied && (
            <p className="mt-2 text-[11.5px] font-medium text-emerald-300 dboss-stagger" role="status">
              License key copied to clipboard.
            </p>
          )}
        </div>

        {/* Verified Receipt Details */}
        <div
          className="mt-4 rounded-xl border border-slate-800/90 bg-slate-950/60 px-4 py-3 text-left text-xs space-y-1.5 font-mono tabular-nums dboss-stagger"
          style={{ '--stagger-i': 3 } as React.CSSProperties}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Order ID</span>
            <span className="text-slate-200 truncate">{order.orderId}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Amount Paid</span>
            <span className="text-emerald-300 font-semibold">₹{order.amount}</span>
          </div>
          {order.utr && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 font-sans">UTR Ref</span>
              <span className="text-slate-200 truncate">{order.utr}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Validity</span>
            <span className="text-slate-200 font-sans">Lifetime</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onProceed}
          className="dboss-btn-primary mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-[11px] font-[var(--font-display)] text-[14px] font-bold tracking-[0.12em] text-slate-950 uppercase dboss-stagger"
          style={{ '--stagger-i': 4 } as React.CSSProperties}
        >
          Proceed
        </button>

        <div
          className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dboss-stagger"
          style={{ '--stagger-i': 5 } as React.CSSProperties}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" aria-hidden="true" />
          <span>Server-verified payment via FamGateway</span>
        </div>
      </section>
    </div>
  );
}
