import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AdminOverviewResponse, KeyManagementState, PaymentStatus } from '../types';
import { DivyamLogo } from './DivyamLogo';
import { KeyManagementSection } from './KeyManagementSection';

interface AdminDashboardProps {
  onBackToStore: () => void;
}

const FILTER_OPTIONS = [
  { id: 'ALL', label: 'All' },
  { id: 'SUCCESS', label: 'Success' },
  { id: 'PENDING', label: 'Pending' },
  { id: 'FAILED', label: 'Failed' },
  { id: 'CANCELLED', label: 'Cancelled' },
  { id: 'VERIFICATION_ERROR', label: 'Error' },
];

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function getStatusColorClass(status: PaymentStatus): string {
  switch (status) {
    case 'SUCCESS':
      return 'text-emerald-400';
    case 'PENDING':
    case 'INITIATED':
      return 'text-amber-300';
    case 'FAILED':
      return 'text-rose-400';
    case 'CANCELLED':
      return 'text-slate-400';
    case 'VERIFICATION_ERROR':
      return 'text-orange-300';
  }
}

export function AdminDashboard({ onBackToStore }: AdminDashboardProps) {
  // Admin session token lives strictly in React memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{ needsBootstrap: boolean; envConfigured: boolean } | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [reverifyingId, setReverifyingId] = useState<string | null>(null);
  const [reverifyMessage, setReverifyMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((res) => res.json())
      .then((data) => {
        if (active) setAuthStatus(data);
      })
      .catch(() => {
        if (active) setAuthStatus({ needsBootstrap: false, envConfigured: false });
      });
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = useCallback(
    async (activeToken: string, filter: string, query: string) => {
      setLoadingOverview(true);
      setOverviewError(null);
      try {
        const params = new URLSearchParams();
        params.set('status', filter);
        if (query.trim()) params.set('q', query.trim());

        const res = await fetch(`/api/admin/overview?${params.toString()}`, {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (res.status === 401) {
          setToken(null);
          setOverview(null);
          setAuthError('Session expired. Please sign in again.');
          return;
        }
        if (!res.ok) {
          throw new Error('Could not load admin dashboard.');
        }
        const data = (await res.json()) as AdminOverviewResponse;
        setOverview(data);
      } catch (err) {
        setOverviewError(err instanceof Error ? err.message : 'Failed to fetch orders.');
      } finally {
        setLoadingOverview(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!token) return;
    const timer = window.setTimeout(() => {
      loadOverview(token, statusFilter, searchQuery);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [token, statusFilter, searchQuery, loadOverview]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);

    if (authStatus?.needsBootstrap) {
      if (password.length < 8) {
        setAuthError('Choose a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Passwords do not match.');
        return;
      }
    }

    setAuthLoading(true);
    try {
      const endpoint = authStatus?.needsBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setAuthStatus((prev) => (prev ? { ...prev, needsBootstrap: false } : prev));
      setToken(data.token);
    } catch {
      setAuthError('Could not connect to the server.');
    } finally {
      setAuthLoading(false);
    }
  }

  async function handleLogout() {
    if (token) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
    setOverview(null);
    setPassword('');
    setReverifyMessage(null);
  }

  async function handleReverify(orderId: string) {
    if (!token) return;
    setReverifyingId(orderId);
    setReverifyMessage(null);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/reverify`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.ok) {
        setReverifyMessage(`Order ${orderId} verified successfully and license key issued.`);
      } else {
        setReverifyMessage(data.message || data.error || `Order ${orderId} is still unverified.`);
      }
      await loadOverview(token, statusFilter, searchQuery);
    } catch {
      setReverifyMessage(`Network error verifying ${orderId}.`);
    } finally {
      setReverifyingId(null);
    }
  }

  const webhookUrl = `${window.location.origin}/api/webhooks/famgateway`;

  // ---------------------------------------------------------------------------
  // Unauthenticated View: First-Run Setup or Secure Login
  // ---------------------------------------------------------------------------
  if (!token) {
    return (
      <div className="flex min-h-[calc(100vh-76px)] items-center justify-center px-4 py-10">
        <div className="w-full max-w-[404px] dboss-modal-enter">
          <section className="dboss-card dboss-card-glow rounded-[22px] px-7 py-8 sm:px-8">
            <div className="flex flex-col items-center text-center">
              <DivyamLogo className="h-24 w-24 sm:h-26 sm:w-26" />
              <h1 className="mt-4 font-[var(--font-display)] text-2xl font-bold text-white tracking-wide">
                {authStatus?.needsBootstrap ? 'Claim Admin Access' : 'Admin Sign In'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-400">
                {authStatus?.needsBootstrap
                  ? 'Set the first-run admin password for DIVYAM BOSS. This locks setup permanently once claimed.'
                  : 'Enter your admin passcode to inspect orders, payments, and webhook logs.'}
              </p>
            </div>

            {authStatus === null ? (
              <div className="mt-8 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-400" aria-label="Loading status" />
              </div>
            ) : (
              <form className="mt-6 space-y-4" onSubmit={handleAuthSubmit}>
                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-[11px] font-semibold tracking-[0.1em] text-slate-400 uppercase mb-1.5"
                  >
                    {authStatus.needsBootstrap ? 'New Admin Password' : 'Admin Password'}
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    required
                    minLength={authStatus.needsBootstrap ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authStatus.needsBootstrap ? 'Minimum 8 characters' : 'Enter password'}
                    className="h-11 w-full rounded-[10px] border border-slate-700 bg-slate-950/90 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/60"
                  />
                </div>

                {authStatus.needsBootstrap && (
                  <div>
                    <label
                      htmlFor="admin-password-confirm"
                      className="block text-[11px] font-semibold tracking-[0.1em] text-slate-400 uppercase mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="admin-password-confirm"
                      type="password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="h-11 w-full rounded-[10px] border border-slate-700 bg-slate-950/90 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/60"
                    />
                  </div>
                )}

                {authError && (
                  <p className="text-xs text-rose-400" role="alert">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authLoading}
                  className="dboss-btn-primary flex h-11.5 w-full cursor-pointer items-center justify-center gap-2 rounded-[11px] font-[var(--font-display)] text-sm font-bold tracking-[0.1em] text-slate-950 uppercase disabled:cursor-wait"
                >
                  {authLoading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Please Wait...</span>
                    </>
                  ) : (
                    <span>{authStatus.needsBootstrap ? 'Set Password & Enter' : 'Sign In'}</span>
                  )}
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={onBackToStore}
              className="mt-4 flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-slate-700/80 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-900/70"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Storefront</span>
            </button>
          </section>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Authenticated Admin Dashboard
  // ---------------------------------------------------------------------------
  const stats = overview?.stats;

  return (
    <div className="mx-auto w-full max-w-[1160px] px-4 py-6 sm:px-6 lg:py-8">
      {/* Admin Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-800/90">
        <div className="flex items-center gap-3.5">
          <DivyamLogo className="h-12 w-12 sm:h-14 sm:w-14" />
          <div>
            <h1 className="font-[var(--font-display)] text-2xl font-bold tracking-tight text-white">
              Admin Console
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Transaction history, FamGateway verification controls, and webhook logs.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => token && loadOverview(token, statusFilter, searchQuery)}
            disabled={loadingOverview}
            className="dboss-btn-neon flex h-9.5 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3.5 text-xs font-medium text-slate-200 hover:border-cyan-500/40 hover:text-white whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingOverview ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onBackToStore}
            className="dboss-btn-neon flex h-9.5 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/80 px-3.5 text-xs font-medium text-slate-200 hover:border-slate-500 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Store</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="dboss-btn-neon flex h-9.5 cursor-pointer items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Gateway Setup Banner */}
      {stats && (
        <div
          className={`mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            stats.gatewayConfigured
              ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-200'
              : 'border-amber-500/30 bg-amber-500/8 text-amber-200'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2.5">
            {stats.gatewayConfigured ? (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5 sm:mt-0" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5 sm:mt-0" aria-hidden="true" />
            )}
            <span>
              {stats.gatewayConfigured ? (
                <>
                  <strong>FamGateway API Key detected.</strong> Live server-to-server order creation
                  and HMAC-SHA256 webhook verification are active.
                </>
              ) : (
                <>
                  <strong>FamGateway API Key missing.</strong> Set{' '}
                  <code className="font-mono text-amber-100">FAMGATEWAY_API_KEY</code> in Settings
                  &rarr; Secrets before accepting live ₹1 payments.
                </>
              )}
            </span>
          </div>
          <div className="font-mono text-[11px] text-slate-300 shrink-0">
            Webhook: <span className="text-cyan-300 select-all">{webhookUrl}</span>
          </div>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div className="mt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className="rounded-xl border border-slate-800 bg-[#06101e]/90 p-5 transition-colors hover:border-cyan-500/35 dboss-stagger"
          style={{ '--stagger-i': 0 } as React.CSSProperties}
        >
          <p className="text-xs font-medium text-slate-400">Total Orders</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold text-white tabular-nums">
            {stats?.totalOrders ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Revenue: ₹{stats?.totalRevenueInr ?? 0}
          </p>
        </div>

        <div
          className="rounded-xl border border-slate-800 bg-[#06101e]/90 p-5 transition-colors hover:border-emerald-500/35 dboss-stagger"
          style={{ '--stagger-i': 1 } as React.CSSProperties}
        >
          <p className="text-xs font-medium text-slate-400">Successful Payments</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold text-emerald-400 tabular-nums">
            {stats?.successfulPayments ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Verified keys issued</p>
        </div>

        <div
          className="rounded-xl border border-slate-800 bg-[#06101e]/90 p-5 transition-colors hover:border-amber-500/35 dboss-stagger"
          style={{ '--stagger-i': 2 } as React.CSSProperties}
        >
          <p className="text-xs font-medium text-slate-400">Pending Payments</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold text-amber-300 tabular-nums">
            {stats?.pendingPayments ?? '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500">Awaiting confirmation</p>
        </div>

        <div
          className="rounded-xl border border-slate-800 bg-[#06101e]/90 p-5 transition-colors hover:border-rose-500/35 dboss-stagger"
          style={{ '--stagger-i': 3 } as React.CSSProperties}
        >
          <p className="text-xs font-medium text-slate-400">Failed Payments</p>
          <p className="mt-2 font-[var(--font-display)] text-3xl font-bold text-rose-400 tabular-nums">
            {stats ? stats.failedPayments + stats.verificationErrors : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Cancelled: {stats?.cancelledPayments ?? 0}
          </p>
        </div>
      </div>

      {/* Key Management & Update History */}
      {overview?.keyManagement && token && (
        <KeyManagementSection
          token={token}
          keyManagement={overview.keyManagement}
          onUpdated={(nextKeyState: KeyManagementState) => {
            setOverview((prev) =>
              prev
                ? {
                    ...prev,
                    keyManagement: nextKeyState,
                    orders: prev.orders.map((ord) =>
                      ord.status === 'SUCCESS'
                        ? {
                            ...ord,
                            licenseKey: nextKeyState.isActive ? nextKeyState.currentKey : null,
                          }
                        : ord,
                    ),
                  }
                : prev,
            );
          }}
        />
      )}

      {/* Filters & Search */}
      <div className="mt-8 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/70 p-1">
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStatusFilter(opt.id)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === opt.id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search order ID, UTR, status..."
            className="h-9.5 w-full rounded-lg border border-slate-800 bg-slate-950/80 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
          />
        </div>
      </div>

      {reverifyMessage && (
        <div className="mt-4 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2.5 text-xs text-cyan-200">
          {reverifyMessage}
        </div>
      )}

      {overviewError && (
        <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300" role="alert">
          {overviewError}
        </div>
      )}

      {/* Transaction History Table */}
      <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 bg-[#06101e]/90">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Payment Date</th>
                <th className="px-4 py-3">Payment Status</th>
                <th className="px-4 py-3">UTR / Source</th>
                <th className="px-4 py-3">License Key</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loadingOverview && !overview ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-cyan-400 mb-2" />
                    Loading transactions...
                  </td>
                </tr>
              ) : !overview || overview.orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                    No transactions match your current filter. Real orders will appear here as soon
                    as customers click BUY NOW.
                  </td>
                </tr>
              ) : (
                overview.orders.map((order) => (
                  <tr key={order.orderId} className="hover:bg-slate-900/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-slate-100">
                      <div>{order.orderId}</div>
                      {order.gatewayOrderId && (
                        <div className="text-[10.5px] text-slate-500">FG: {order.gatewayOrderId}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-white tabular-nums">
                      ₹{order.amount}
                    </td>
                    <td className="px-4 py-3 text-slate-300 tabular-nums whitespace-nowrap">
                      {formatDate(order.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-semibold whitespace-nowrap">
                      <span className={getStatusColorClass(order.status)}>
                        {order.status.replace('_', ' ')}
                      </span>
                      {order.errorMessage && (
                        <p className="mt-0.5 max-w-[200px] truncate text-[10.5px] font-normal text-slate-500">
                          {order.errorMessage}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      <div>{order.utr || '—'}</div>
                      {order.verificationSource && (
                        <div className="text-[10.5px] font-sans text-slate-500">
                          via {order.verificationSource === 'webhook' ? 'Webhook' : 'Server API'}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-cyan-300">
                      {order.licenseKey || <span className="text-slate-600">Locked</span>}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {order.status !== 'SUCCESS' && order.gatewayOrderId ? (
                        <button
                          type="button"
                          onClick={() => handleReverify(order.orderId)}
                          disabled={reverifyingId === order.orderId}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-cyan-500/35 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:opacity-50"
                        >
                          {reverifyingId === order.orderId ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <RefreshCw className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Verify</span>
                        </button>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Webhook Audit Log */}
      <div className="mt-8 rounded-xl border border-slate-800 bg-[#06101e]/90 p-5">
        <h2 className="font-[var(--font-display)] text-sm font-semibold text-white">
          Recent Webhook Deliveries
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Every incoming FamGateway webhook is validated with HMAC-SHA256 before updating orders.
        </p>

        {!overview || overview.webhooks.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            No webhook events received yet.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-800/70">
            {overview.webhooks.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {entry.signatureValid ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
                  )}
                  <span className="font-mono text-slate-300">{entry.gatewayOrderId || 'No ID'}</span>
                  <span className="text-slate-600">&middot;</span>
                  <span className="text-slate-400 truncate">{entry.outcome}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  {formatDate(entry.receivedAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
