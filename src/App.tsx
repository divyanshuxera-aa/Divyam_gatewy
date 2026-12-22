/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AmbientVideoOverlay } from './components/AmbientVideoOverlay';
import { CyberBackdrop } from './components/CyberBackdrop';
import { DivyamBrandLockup } from './components/DivyamLogo';
import { LoadingScreen } from './components/LoadingScreen';
import { GlobalClickRipple, useAnimatedStage } from './components/MotionSystem';
import { PaymentModal } from './components/PaymentModal';
import { PurchaseCard } from './components/PurchaseCard';
import { SuccessScreen } from './components/SuccessScreen';
import type { OrderResponse, PublicConfig } from './types';

type ViewMode = 'store' | 'admin';

const DEFAULT_CONFIG: PublicConfig = {
  productName: 'DIVYAM BOSS Premium Key',
  priceInr: 1,
  validity: 'Lifetime',
  gatewayConfigured: false,
  gatewayName: 'FamGateway',
  keyAvailable: true,
};

export default function App() {
  const [view, setView] = useState<ViewMode>(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'store',
  );
  const [isLoadingScreenVisible, setIsLoadingScreenVisible] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    // Skip intro loader when returning straight from gateway redirect or entering /admin
    return !window.location.pathname.startsWith('/admin') && !params.has('order_id');
  });

  const [config, setConfig] = useState<PublicConfig>(DEFAULT_CONFIG);
  const [activeOrder, setActiveOrder] = useState<OrderResponse | null>(null);
  const [lastVerifiedOrder, setLastVerifiedOrder] = useState<OrderResponse | null>(null);
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [cachedOrder, setCachedOrder] = useState<OrderResponse | null>(null);

  useEffect(() => {
    if (activeOrder) {
      setCachedOrder(activeOrder);
    }
  }, [activeOrder]);

  const targetStoreStage = !activeOrder
    ? 'purchase'
    : activeOrder.status === 'SUCCESS' && activeOrder.licenseKey
      ? 'success'
      : 'payment';

  const { renderedKey: renderedView, isExiting: isViewExiting } = useAnimatedStage(view, 220);
  const { renderedKey: renderedStage, isExiting: isStageExiting } = useAnimatedStage(
    targetStoreStage,
    240,
  );
  const displayOrder = activeOrder ?? cachedOrder;

  const navigate = useCallback((nextView: ViewMode) => {
    setView(nextView);
    const targetPath = nextView === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setView(window.location.pathname.startsWith('/admin') ? 'admin' : 'store');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    fetch('/api/config')
      .then((res) => (res.ok ? res.json() : DEFAULT_CONFIG))
      .then((data: PublicConfig) => setConfig(data))
      .catch(() => {});
  }, []);

  const verifyOrderOnServer = useCallback(async (orderId: string, utr?: string) => {
    setIsVerifying(true);
    setInlineError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(utr ? { utr } : {}),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data && data.orderId) {
          setActiveOrder(data as OrderResponse);
          setInlineError(data.errorMessage || data.error || 'Verification failed.');
        } else {
          setInlineError(data.error || 'Could not verify payment.');
        }
        return;
      }
      const order = data as OrderResponse;
      setActiveOrder(order);
      if (order.status === 'SUCCESS' && order.licenseKey) {
        setLastVerifiedOrder(order);
      } else if (order.status === 'PENDING' && utr) {
        setInlineError(
          order.errorMessage || 'Payment is still pending confirmation at FamGateway.',
        );
      }
    } catch {
      setInlineError('Network error contacting verification server. Please retry.');
    } finally {
      setIsVerifying(false);
    }
  }, []);

  // On return from FamGateway hosted checkout redirect (?order_id=...), verify strictly server-side
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const returnedOrderId = params.get('order_id');
    if (returnedOrderId) {
      window.history.replaceState({}, '', window.location.pathname);
      verifyOrderOnServer(returnedOrderId);
    }
  }, [verifyOrderOnServer]);

  // Automatic background sync: updates PENDING orders when verified AND keeps open SUCCESS key in sync with central DB
  useEffect(() => {
    if (
      !activeOrder ||
      (activeOrder.status !== 'PENDING' && activeOrder.status !== 'SUCCESS') ||
      view !== 'store'
    ) {
      return;
    }
    const pollMs = activeOrder.status === 'PENDING' ? 5000 : 8000;
    const intervalId = window.setInterval(async () => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(activeOrder.orderId)}`);
        if (!res.ok) return;
        const data = (await res.json()) as OrderResponse;
        if (data.status !== activeOrder.status || data.licenseKey !== activeOrder.licenseKey) {
          setActiveOrder(data);
          if (data.status === 'SUCCESS' && data.licenseKey) {
            setLastVerifiedOrder(data);
          } else if (data.status === 'SUCCESS' && !data.licenseKey) {
            setLastVerifiedOrder(null);
          }
        }
      } catch {
        // Ignore transient polling failures
      }
    }, pollMs);
    return () => window.clearInterval(intervalId);
  }, [activeOrder, view]);

  async function handleBuyNow() {
    if (isCreatingOrder) return;
    setIsCreatingOrder(true);
    setInlineError(null);
    try {
      const res = await fetch('/api/orders/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setInlineError(data.error || 'Could not create payment order.');
        return;
      }
      const created = data as OrderResponse;
      setActiveOrder(created);
      setConfig((prev) => ({ ...prev, gatewayConfigured: created.gatewayConfigured }));
    } catch {
      setInlineError('Network error while contacting server. Please retry.');
    } finally {
      setIsCreatingOrder(false);
    }
  }

  async function handleCancelOrder() {
    if (!activeOrder || isCancelling) return;
    setIsCancelling(true);
    setInlineError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(activeOrder.orderId)}/cancel`, {
        method: 'POST',
      });
      if (res.ok) {
        const updated = (await res.json()) as OrderResponse;
        setActiveOrder(updated);
      }
    } catch {
      setInlineError('Could not cancel order right now.');
    } finally {
      setIsCancelling(false);
    }
  }

  function handleResetToStore() {
    setActiveOrder(null);
    setInlineError(null);
  }

  return (
    <div className="relative min-h-screen flex flex-col text-slate-100">
      <GlobalClickRipple />
      <CyberBackdrop />
      <AmbientVideoOverlay />

      {isLoadingScreenVisible && (
        <LoadingScreen onComplete={() => setIsLoadingScreenVisible(false)} />
      )}

      {/* Reference-inspired Minimal Top Bar (DIVYAM BOSS left, LIVE + Admin right) */}
      <header className="relative z-20 mx-auto flex h-[72px] w-full max-w-[1200px] items-center justify-between gap-4 px-5 sm:px-8">
        <button
          type="button"
          onClick={() => {
            navigate('store');
            handleResetToStore();
          }}
          className="cursor-pointer rounded-md transition-transform duration-150 hover:scale-[1.015] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          aria-label="DIVYAM BOSS home"
        >
          <DivyamBrandLockup size="md" />
        </button>

        <div className="flex items-center gap-4 sm:gap-5 shrink-0">
          <div className="inline-flex items-center gap-2 text-[11.5px] font-bold tracking-[0.14em] text-emerald-400 uppercase whitespace-nowrap">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.85)] animate-status-pulse" />
            <span>LIVE</span>
          </div>

          <button
            type="button"
            onClick={() => navigate(view === 'admin' ? 'store' : 'admin')}
            className="dboss-btn-neon cursor-pointer rounded-lg border border-transparent px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-cyan-500/10 hover:text-cyan-200 whitespace-nowrap shrink-0"
          >
            {view === 'admin' ? 'Store' : 'Admin'}
          </button>
        </div>
      </header>

      {/* Main Viewport with Smooth Page Transitions */}
      {renderedView === 'admin' ? (
        <main
          className={`relative z-10 flex-1 ${
            isViewExiting ? 'dboss-page-exit' : 'dboss-page-enter-right'
          }`}
        >
          <AdminDashboard onBackToStore={() => navigate('store')} />
        </main>
      ) : (
        <main
          className={`relative z-10 flex flex-1 flex-col items-center justify-center px-4 pb-12 pt-4 sm:px-6 ${
            isViewExiting ? 'dboss-page-exit' : 'dboss-page-enter-left'
          }`}
        >
          {renderedStage === 'purchase' && (
            <div
              className={`w-full flex flex-col items-center ${
                isStageExiting ? 'dboss-modal-exit' : 'dboss-section-enter'
              }`}
            >
              <PurchaseCard
                productName={config.productName}
                priceInr={config.priceInr}
                validity={config.validity}
                isCreating={isCreatingOrder}
                gatewayConfigured={config.gatewayConfigured}
                onBuyNow={handleBuyNow}
                lastVerifiedKey={lastVerifiedOrder?.licenseKey ?? null}
                onViewVerifiedKey={async () => {
                  if (!lastVerifiedOrder) return;
                  try {
                    const res = await fetch(
                      `/api/orders/${encodeURIComponent(lastVerifiedOrder.orderId)}`,
                    );
                    if (res.ok) {
                      const fresh = (await res.json()) as OrderResponse;
                      setLastVerifiedOrder(fresh.status === 'SUCCESS' && fresh.licenseKey ? fresh : null);
                      setActiveOrder(fresh);
                      return;
                    }
                  } catch {
                    // Fallback to last fetched server state if offline momentarily
                  }
                  setActiveOrder(lastVerifiedOrder);
                }}
              />
              {inlineError && (
                <p
                  className="mt-4 max-w-[404px] text-center text-xs text-rose-400 dboss-stagger"
                  role="alert"
                >
                  {inlineError}
                </p>
              )}
            </div>
          )}

          {renderedStage === 'success' && displayOrder && (
            <div
              className={`w-full flex justify-center ${
                isStageExiting ? 'dboss-modal-exit' : 'dboss-modal-enter'
              }`}
            >
              <SuccessScreen order={displayOrder} onProceed={handleResetToStore} />
            </div>
          )}

          {renderedStage === 'payment' && displayOrder && (
            <div
              className={`w-full flex justify-center ${
                isStageExiting ? 'dboss-modal-exit' : 'dboss-modal-enter'
              }`}
            >
              <PaymentModal
                order={displayOrder}
                isVerifying={isVerifying}
                isCancelling={isCancelling}
                inlineError={inlineError}
                onVerify={(utr) => verifyOrderOnServer(displayOrder.orderId, utr)}
                onCancelOrder={handleCancelOrder}
                onRetryNewOrder={handleBuyNow}
                onCloseToHome={handleResetToStore}
              />
            </div>
          )}
        </main>
      )}

      {/* Minimal Branded Footer */}
      <footer className="relative z-10 mx-auto flex w-full max-w-[1200px] flex-col sm:flex-row items-center justify-between gap-2 px-5 py-4 sm:px-8 text-[11.5px] text-slate-400">
        <DivyamBrandLockup size="sm" />
        <p className="text-center sm:text-right text-slate-500">
          &copy; {new Date().getFullYear()} DIVYAM BOSS &middot; Premium Key Platform
        </p>
      </footer>
    </div>
  );
}
