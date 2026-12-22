import {
  AlertTriangle,
  Ban,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { OrderResponse } from '../types';
import { DivyamLogo } from './DivyamLogo';

interface PaymentModalProps {
  order: OrderResponse;
  isVerifying: boolean;
  isCancelling: boolean;
  inlineError: string | null;
  onVerify: (utr?: string) => void;
  onCancelOrder: () => void;
  onRetryNewOrder: () => void;
  onCloseToHome: () => void;
}

function getSafeExternalUrl(raw: string | null, allowedScheme: 'https:' | 'upi:'): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === allowedScheme ? raw : null;
  } catch {
    return null;
  }
}

export function PaymentModal({
  order,
  isVerifying,
  isCancelling,
  inlineError,
  onVerify,
  onCancelOrder,
  onRetryNewOrder,
  onCloseToHome,
}: PaymentModalProps) {
  const [utrInput, setUtrInput] = useState('');
  const [generatedQrDataUrl, setGeneratedQrDataUrl] = useState<string | null>(null);
  const [qrLoadFailed, setQrLoadFailed] = useState(false);

  const safeCheckoutUrl = getSafeExternalUrl(order.checkoutUrl, 'https:');
  const safeQrUrl = getSafeExternalUrl(order.qrUrl, 'https:');
  const safeUpiIntent = getSafeExternalUrl(order.upiIntent, 'upi:');

  useEffect(() => {
    setQrLoadFailed(false);
  }, [order.orderId, order.qrUrl]);

  // Generate QR locally from real FamGateway UPI intent if no qr_url image is returned or image fails
  useEffect(() => {
    let active = true;
    if (!safeUpiIntent) {
      setGeneratedQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(safeUpiIntent, {
      width: 220,
      margin: 1,
      color: { dark: '#020617', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setGeneratedQrDataUrl(url);
      })
      .catch(() => {
        if (active) setGeneratedQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [safeUpiIntent]);

  // ---------------------------------------------------------------------------
  // STATUS: Payment Failed
  // ---------------------------------------------------------------------------
  if (order.status === 'FAILED') {
    return (
      <div key="modal-failed" className="w-full max-w-[404px] dboss-modal-enter">
        <section className="dboss-card dboss-card-glow rounded-[22px] px-7 py-8 text-center">
          <div className="mb-4 flex justify-center">
            <DivyamLogo className="h-16 w-16" />
          </div>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-rose-500/40 bg-rose-500/12 text-rose-400">
            <XCircle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 font-[var(--font-display)] text-2xl font-bold text-white uppercase tracking-wide">
            Payment Failed
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            {order.errorMessage || 'Your ₹1 payment was not completed or expired before confirmation.'}
          </p>

          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-left text-xs space-y-2 font-mono tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Order ID</span>
              <span className="text-slate-200 truncate">{order.orderId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Amount</span>
              <span className="text-slate-200">₹{order.amount}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Status</span>
              <span className="font-semibold text-rose-400">FAILED</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRetryNewOrder}
            className="dboss-btn-primary mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[11px] font-[var(--font-display)] text-sm font-bold tracking-[0.1em] text-slate-950 uppercase"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Retry Payment</span>
          </button>
          <button
            type="button"
            onClick={onCloseToHome}
            className="dboss-btn-neon mt-3 flex h-11 w-full cursor-pointer items-center justify-center rounded-[11px] border border-slate-700/80 bg-slate-900/70 text-xs font-semibold tracking-[0.1em] text-slate-300 uppercase hover:bg-slate-800/80"
          >
            Back to Home
          </button>
        </section>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATUS: Payment Cancelled
  // ---------------------------------------------------------------------------
  if (order.status === 'CANCELLED') {
    return (
      <div key="modal-cancelled" className="w-full max-w-[404px] dboss-modal-enter">
        <section className="dboss-card dboss-card-glow rounded-[22px] px-7 py-8 text-center">
          <div className="mb-4 flex justify-center">
            <DivyamLogo className="h-16 w-16" />
          </div>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-slate-600/60 bg-slate-800/60 text-slate-300">
            <Ban className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 font-[var(--font-display)] text-2xl font-bold text-white uppercase tracking-wide">
            Payment Cancelled
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            No license key was issued because this order was cancelled before verification.
          </p>

          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-left text-xs space-y-2 font-mono tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Order ID</span>
              <span className="text-slate-200 truncate">{order.orderId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Status</span>
              <span className="font-semibold text-slate-300">CANCELLED</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRetryNewOrder}
            className="dboss-btn-primary mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-[11px] font-[var(--font-display)] text-sm font-bold tracking-[0.1em] text-slate-950 uppercase"
          >
            Start New Purchase
          </button>
          <button
            type="button"
            onClick={onCloseToHome}
            className="dboss-btn-neon mt-3 flex h-11 w-full cursor-pointer items-center justify-center rounded-[11px] border border-slate-700/80 bg-slate-900/70 text-xs font-semibold tracking-[0.1em] text-slate-300 uppercase hover:bg-slate-800/80"
          >
            Back to Home
          </button>
        </section>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATUS: Payment Verified, but Admin Key Delivery is Currently Inactive
  // ---------------------------------------------------------------------------
  if (order.status === 'SUCCESS' && !order.licenseKey) {
    return (
      <div key="modal-paused" className="w-full max-w-[404px] dboss-modal-enter">
        <section className="dboss-card dboss-card-glow rounded-[22px] px-7 py-8 text-center">
          <div className="mb-4 flex justify-center">
            <DivyamLogo className="h-16 w-16" />
          </div>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/12 text-amber-300">
            <ShieldAlert className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 font-[var(--font-display)] text-[22px] font-bold text-white uppercase tracking-wide">
            Key Delivery Paused
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
            {order.errorMessage ||
              'Your payment is verified, but the license key is currently inactive. Please check back shortly or contact support with your Order ID.'}
          </p>

          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-left text-xs space-y-2 font-mono tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Order ID</span>
              <span className="text-slate-200 truncate">{order.orderId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Payment</span>
              <span className="text-emerald-400 font-semibold">VERIFIED</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Key Status</span>
              <span className="text-amber-300 font-semibold">INACTIVE</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onVerify()}
            disabled={isVerifying}
            className="dboss-btn-primary mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[11px] font-[var(--font-display)] text-sm font-bold tracking-[0.1em] text-slate-950 uppercase disabled:cursor-wait"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>Check Key Status</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onCloseToHome}
            className="mt-3 flex h-11 w-full cursor-pointer items-center justify-center rounded-[11px] border border-slate-700/80 bg-slate-900/70 text-xs font-semibold tracking-[0.1em] text-slate-300 uppercase transition-colors hover:bg-slate-800/80"
          >
            Back to Home
          </button>
        </section>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATUS: Verification Error (including missing FamGateway secret setup notice)
  // ---------------------------------------------------------------------------
  if (order.status === 'VERIFICATION_ERROR') {
    return (
      <div key="modal-error" className="w-full max-w-[404px] dboss-modal-enter">
        <section className="dboss-card dboss-card-glow rounded-[22px] px-7 py-8 text-center">
          <div className="mb-4 flex justify-center">
            <DivyamLogo className="h-16 w-16" />
          </div>
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/12 text-amber-300">
            <ShieldAlert className="h-7 w-7" aria-hidden="true" />
          </div>
          <h2 className="mt-5 font-[var(--font-display)] text-[22px] font-bold text-white uppercase tracking-wide">
            Verification Error
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
            {order.errorMessage || 'We could not verify this payment with FamGateway right now.'}
          </p>

          {!order.gatewayConfigured && (
            <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-left text-xs leading-relaxed text-amber-200/90">
              <div className="flex items-center gap-1.5 font-semibold text-amber-300 mb-1">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Required Server Setup</span>
              </div>
              <p>
                Add <code className="font-mono text-amber-100">FAMGATEWAY_API_KEY</code> in Settings
                &rarr; Secrets. FamGateway uses that single key for both API calls and HMAC-SHA256
                webhook verification.
              </p>
            </div>
          )}

          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-left text-xs space-y-2 font-mono tabular-nums">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Order ID</span>
              <span className="text-slate-200 truncate">{order.orderId}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Amount</span>
              <span className="text-slate-200">₹{order.amount}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Key Released</span>
              <span className="text-amber-300 font-semibold">NO (Unverified)</span>
            </div>
          </div>

          {order.gatewayOrderId ? (
            <button
              type="button"
              onClick={() => onVerify()}
              disabled={isVerifying}
              className="dboss-btn-primary mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-[11px] font-[var(--font-display)] text-sm font-bold tracking-[0.1em] text-slate-950 uppercase disabled:cursor-wait"
            >
              {isVerifying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>VERIFYING...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  <span>Retry Verification</span>
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={onRetryNewOrder}
              className="dboss-btn-primary mt-6 flex h-12 w-full cursor-pointer items-center justify-center rounded-[11px] font-[var(--font-display)] text-sm font-bold tracking-[0.1em] text-slate-950 uppercase"
            >
              Try Again
            </button>
          )}

          <button
            type="button"
            onClick={onCloseToHome}
            className="dboss-btn-neon mt-3 flex h-11 w-full cursor-pointer items-center justify-center rounded-[11px] border border-slate-700/80 bg-slate-900/70 text-xs font-semibold tracking-[0.1em] text-slate-300 uppercase hover:bg-slate-800/80"
          >
            Back to Purchase Card
          </button>
        </section>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // STATUS: Payment Initiated / Pending (Complete Payment Modal — matches reference)
  // ---------------------------------------------------------------------------
  const displayQrSrc = !qrLoadFailed && safeQrUrl ? safeQrUrl : generatedQrDataUrl;
  const isInitiated = order.status === 'INITIATED';

  return (
    <div key={`modal-${order.status}`} className="w-full max-w-[404px] dboss-modal-enter">
      <section
        className="dboss-card dboss-card-glow relative overflow-hidden rounded-[22px] px-6 py-7 sm:px-7"
        aria-labelledby="complete-payment-heading"
      >
        <div
          className="dboss-neon-edge pointer-events-none absolute inset-x-10 top-0 h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(103, 232, 249, 0.9) 50%, transparent 100%)',
          }}
        />

        <div className="mb-3 flex justify-center">
          <DivyamLogo className="h-16 w-16 sm:h-18 sm:w-18" />
        </div>

        <div className="text-center">
          <h2
            id="complete-payment-heading"
            className="font-[var(--font-display)] text-[22px] font-bold tracking-tight text-white"
          >
            Complete Payment
          </h2>
          <p className="mt-1 text-[13px] text-slate-400">
            {isInitiated
              ? 'Payment initiated — waiting for FamGateway session'
              : `Scan QR or pay ₹${order.amount} via FamGateway`}
          </p>
        </div>

        {/* Compact Order Summary */}
        <div className="mt-4 rounded-xl border border-cyan-500/20 bg-slate-950/65 px-3.5 py-2.5 text-xs space-y-1.5 font-mono tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Product</span>
            <span className="text-slate-100 font-sans font-medium truncate">
              {order.productName}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Order ID</span>
            <span className="text-cyan-300 truncate">{order.orderId}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Amount</span>
            <span className="text-white font-bold">₹{order.amount}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500 font-sans">Status</span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-status-pulse" />
              {isInitiated ? 'PAYMENT INITIATED' : 'PAYMENT PENDING'}
            </span>
          </div>
        </div>

        {/* Dynamic QR Box */}
        <div className="mt-4 flex flex-col items-center">
          <div className="flex h-[176px] w-[176px] items-center justify-center overflow-hidden rounded-xl bg-white p-2.5 shadow-[0_0_28px_rgba(34,211,238,0.22)]">
            {displayQrSrc ? (
              <img
                src={displayQrSrc}
                alt={`FamGateway UPI QR code for ₹${order.amount}`}
                referrerPolicy="no-referrer"
                onError={() => setQrLoadFailed(true)}
                className="h-full w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center text-slate-700 px-2">
                <Loader2 className="h-6 w-6 animate-spin text-sky-600 mb-2" aria-hidden="true" />
                <span className="text-[11px] font-semibold">
                  Use checkout link below to complete payment
                </span>
              </div>
            )}
          </div>

          {order.upiId && (
            <p className="mt-2.5 text-xs text-slate-300 font-mono">
              <span className="text-slate-500 font-sans">UPI ID: </span>
              {order.upiId}
            </p>
          )}
        </div>

        {/* Gateway Action Buttons */}
        <div className="mt-3.5 space-y-2">
          {safeUpiIntent && (
            <a
              href={safeUpiIntent}
              className="dboss-btn-neon flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-cyan-500/35 bg-slate-900/80 text-xs font-bold tracking-[0.1em] text-cyan-200 uppercase hover:bg-slate-800/90"
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pay via UPI App</span>
            </a>
          )}

          {safeCheckoutUrl && (
            <a
              href={safeCheckoutUrl}
              rel="noopener noreferrer"
              className="dboss-btn-neon flex h-10 w-full items-center justify-center gap-2 rounded-[10px] border border-sky-400/40 bg-sky-500/15 text-xs font-bold tracking-[0.1em] text-sky-200 uppercase hover:bg-sky-500/25"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open FamGateway Checkout</span>
            </a>
          )}
        </div>

        {/* UTR / Transaction ID Verification Form */}
        <form
          className="mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            onVerify(utrInput.trim() || undefined);
          }}
        >
          <label
            htmlFor="utr-input"
            className="block text-[10.5px] font-semibold tracking-[0.12em] text-slate-400 uppercase mb-1.5"
          >
            UTR / Transaction ID (Optional)
          </label>
          <input
            id="utr-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={utrInput}
            onChange={(e) => setUtrInput(e.target.value)}
            placeholder="Enter 12-digit UTR Number"
            className="h-11 w-full rounded-[10px] border border-slate-700/90 bg-slate-950/90 px-3.5 text-sm font-mono text-white placeholder:font-sans placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/60"
          />

          {inlineError && (
            <p className="mt-2 text-xs text-rose-400" role="alert">
              {inlineError}
            </p>
          )}

          <button
            type="submit"
            disabled={isVerifying || isCancelling}
            className="dboss-btn-primary mt-3 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-[11px] font-[var(--font-display)] text-[13.5px] font-bold tracking-[0.12em] text-slate-950 uppercase disabled:cursor-wait"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Verifying...</span>
              </>
            ) : (
              <span>Verify Payment</span>
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={onCancelOrder}
          disabled={isVerifying || isCancelling}
          className="dboss-btn-neon mt-2.5 flex h-10 w-full cursor-pointer items-center justify-center rounded-[10px] border border-slate-700/80 bg-transparent text-xs font-semibold tracking-[0.1em] text-slate-300 uppercase hover:border-slate-500 hover:bg-slate-900/60 disabled:opacity-60"
        >
          {isCancelling ? 'Cancelling...' : 'Cancel'}
        </button>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <Lock className="h-3 w-3 text-cyan-400/75" aria-hidden="true" />
          <span>Secure server-side verification · Auto-checks every 5s</span>
        </div>
      </section>
    </div>
  );
}
