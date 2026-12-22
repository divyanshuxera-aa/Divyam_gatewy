import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  History,
  KeyRound,
  Loader2,
  Power,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type { KeyManagementState } from '../types';
import { useAnimatedPresence } from './MotionSystem';

interface KeyManagementSectionProps {
  token: string;
  keyManagement: KeyManagementState;
  onUpdated: (nextState: KeyManagementState) => void;
}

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

function maskPreviewKey(rawKey: string): string {
  const key = rawKey.trim();
  if (!key) return '—';
  if (key.length <= 6) {
    return `${key.slice(0, 1)}${'•'.repeat(Math.max(key.length - 2, 2))}${key.slice(-1)}`;
  }
  const parts = key.split('-');
  if (parts.length >= 3) {
    const last = parts[parts.length - 1];
    const head = parts.slice(0, -2).join('-');
    return `${head}-••••-${last.slice(-4)}`;
  }
  return `${key.slice(0, 4)}${'•'.repeat(Math.min(Math.max(key.length - 8, 4), 8))}${key.slice(-4)}`;
}

function generateSecureKeySuggestion(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const group = (len: number) => {
    const arr = new Uint8Array(len);
    window.crypto.getRandomValues(arr);
    let out = '';
    for (let i = 0; i < len; i++) {
      out += alphabet[arr[i] % alphabet.length];
    }
    return out;
  };
  return `DIVYAM-BOSS-${group(4)}-${group(4)}-${group(4)}`;
}

export function KeyManagementSection({
  token,
  keyManagement,
  onUpdated,
}: KeyManagementSectionProps) {
  const [draftKey, setDraftKey] = useState(keyManagement.currentKey);
  const [draftActive, setDraftActive] = useState(keyManagement.isActive);
  const [copiedCurrent, setCopiedCurrent] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const { shouldRender: showConfirmDialog, isExiting: isConfirmExiting } =
    useAnimatedPresence(confirmOpen, 240);

  // Sync draft state whenever authoritative server data refreshes
  useEffect(() => {
    setDraftKey(keyManagement.currentKey);
    setDraftActive(keyManagement.isActive);
  }, [keyManagement.currentKey, keyManagement.isActive, keyManagement.updatedAt]);

  const trimmedDraft = draftKey.trim();
  const keyChanged = trimmedDraft !== keyManagement.currentKey;
  const activeChanged = draftActive !== keyManagement.isActive;
  const hasChanges = keyChanged || activeChanged;

  async function handleCopyCurrent() {
    try {
      await navigator.clipboard.writeText(keyManagement.currentKey);
      setCopiedCurrent(true);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = keyManagement.currentKey;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedCurrent(true);
    }
    window.setTimeout(() => setCopiedCurrent(false), 2200);
  }

  function handleCancel() {
    setDraftKey(keyManagement.currentKey);
    setDraftActive(keyManagement.isActive);
    setValidationError(null);
    setStatusMessage(null);
    setConfirmOpen(false);
  }

  function handleRequestSave(e: React.FormEvent) {
    e.preventDefault();
    setValidationError(null);
    setStatusMessage(null);

    if (!hasChanges) {
      setValidationError('No changes detected to save.');
      return;
    }

    if (trimmedDraft.length < 6 || trimmedDraft.length > 64) {
      setValidationError('License key must be between 6 and 64 characters long.');
      return;
    }
    if (!/^[A-Za-z0-9._-]+$/.test(trimmedDraft)) {
      setValidationError(
        'Only letters, numbers, hyphens (-), underscores (_), and dots (.) are allowed.',
      );
      return;
    }

    setConfirmOpen(true);
  }

  async function handleConfirmSave() {
    setIsSaving(true);
    setValidationError(null);
    setStatusMessage(null);

    try {
      const res = await fetch('/api/admin/key', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          newKey: trimmedDraft,
          isActive: draftActive,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setValidationError(data.error || 'Could not update the license key.');
        setConfirmOpen(false);
        return;
      }

      const nextState = data.keyManagement as KeyManagementState;
      onUpdated(nextState);
      setConfirmOpen(false);
      setStatusMessage(
        data.changed
          ? 'Active license key updated and synchronized across the platform.'
          : 'No changes were required.',
      );
    } catch {
      setValidationError('Network error while saving license key. Please retry.');
      setConfirmOpen(false);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section
      className="dboss-section-enter dboss-card-glow mt-8 rounded-xl border border-cyan-500/25 bg-[#06101e]/92 p-5 sm:p-6"
      aria-labelledby="key-management-heading"
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-800/80">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-cyan-500/35 bg-cyan-500/12 text-cyan-300">
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2
              id="key-management-heading"
              className="font-[var(--font-display)] text-lg font-bold tracking-[0.06em] text-white uppercase"
            >
              KEY MANAGEMENT
            </h2>
            <p className="text-xs text-slate-400">
              Updates sync globally to all new verified purchases and active success screens.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold shrink-0">
          {keyManagement.isActive ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Active</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Power className="h-4 w-4" aria-hidden="true" />
              <span>Inactive</span>
            </span>
          )}
        </div>
      </div>

      {/* Current Active License Key Readout */}
      <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/75 p-4">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.1em] text-slate-400 uppercase">
              Current Active License Key
            </p>
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-cyan-500/25 bg-[#040c18] px-3.5 py-2.5">
              <span className="font-mono text-sm font-bold text-cyan-200 tracking-[0.06em] break-all select-all">
                {keyManagement.currentKey}
              </span>
              <button
                type="button"
                onClick={handleCopyCurrent}
                aria-label="Copy current license key"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:border-cyan-400/50 hover:text-cyan-200"
              >
                {copiedCurrent ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            {copiedCurrent && (
              <p className="mt-1.5 text-[11px] text-emerald-400" role="status">
                Current key copied to clipboard.
              </p>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 pt-3 border-t border-slate-800/80 text-xs">
            <div>
              <p className="text-slate-500">Last Updated</p>
              <p className="mt-0.5 font-mono text-[11.5px] text-slate-200 tabular-nums">
                {formatDate(keyManagement.updatedAt)}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Updated By</p>
              <p className="mt-0.5 font-mono text-[11.5px] text-slate-200 truncate">
                {keyManagement.updatedBy}
              </p>
            </div>
          </div>
        </div>

        {/* Update License Key Form */}
        <form className="lg:col-span-7 flex flex-col justify-between space-y-4" onSubmit={handleRequestSave}>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="update-license-key-input"
                className="text-[11px] font-semibold tracking-[0.1em] text-slate-400 uppercase"
              >
                Update License Key
              </label>
              <button
                type="button"
                onClick={() => {
                  setDraftKey(generateSecureKeySuggestion());
                  setValidationError(null);
                  setStatusMessage(null);
                }}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-cyan-300 transition-colors hover:text-cyan-200"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Generate Key</span>
              </button>
            </div>
            <input
              id="update-license-key-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={draftKey}
              onChange={(e) => {
                setDraftKey(e.target.value);
                setValidationError(null);
                setStatusMessage(null);
              }}
              placeholder="Enter new license key (e.g. DIVYAM-BOSS-XXXX-XXXX)"
              className="h-11 w-full rounded-[10px] border border-slate-700/90 bg-slate-950/90 px-3.5 text-sm font-mono text-white placeholder:font-sans placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/60"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              6&ndash;64 characters. Allowed: letters, numbers, hyphens (-), underscores (_), and dots (.).
            </p>
          </div>

          {/* Key Status Selector */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="block text-[11px] font-semibold tracking-[0.1em] text-slate-400 uppercase mb-1.5">
                Key Status
              </span>
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950/80 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setDraftActive(true);
                    setValidationError(null);
                    setStatusMessage(null);
                  }}
                  className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    draftActive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Active
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftActive(false);
                    setValidationError(null);
                    setStatusMessage(null);
                  }}
                  className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    !draftActive
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-slate-400 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  Inactive
                </button>
              </div>
            </div>

            {/* Save Changes / Cancel Buttons */}
            <div className="flex items-center gap-2.5 self-end">
              <button
                type="button"
                onClick={handleCancel}
                disabled={!hasChanges && !validationError}
                className="flex h-10 cursor-pointer items-center justify-center rounded-[10px] border border-slate-700/80 bg-slate-900/70 px-4 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!hasChanges || isSaving}
                className="dboss-btn-primary flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] px-5 font-[var(--font-display)] text-xs font-bold tracking-[0.08em] text-slate-950 uppercase disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>

          {validationError && (
            <p className="text-xs text-rose-400" role="alert">
              {validationError}
            </p>
          )}
          {statusMessage && (
            <p className="text-xs text-emerald-400" role="status">
              {statusMessage}
            </p>
          )}
        </form>
      </div>

      {/* Key Update History Table */}
      <div className="mt-6 pt-5 border-t border-slate-800/80">
        <div className="flex items-center gap-2 mb-3">
          <History className="h-4 w-4 text-cyan-400" aria-hidden="true" />
          <h3 className="font-[var(--font-display)] text-sm font-semibold text-white">
            Key Update History
          </h3>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/60">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-slate-950/90 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-2.5">Previous Key</th>
                  <th className="px-4 py-2.5">New Key</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Updated By</th>
                  <th className="px-4 py-2.5 text-right">Date &amp; Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {keyManagement.history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                      No key update history recorded yet.
                    </td>
                  </tr>
                ) : (
                  keyManagement.history.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="px-4 py-2.5 font-mono text-slate-400">
                        {entry.previousKeyMasked}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-cyan-300">
                        {entry.newKeyMasked}
                      </td>
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                        <span
                          className={
                            entry.action === 'DEACTIVATED'
                              ? 'text-amber-300'
                              : entry.action === 'ACTIVATED'
                                ? 'text-emerald-400'
                                : 'text-sky-300'
                          }
                        >
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">
                        {entry.updatedBy}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-400 tabular-nums whitespace-nowrap">
                        {formatDate(entry.updatedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* In-App Confirmation Dialog with real enter & exit animations */}
      {showConfirmDialog && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center bg-[#02060d]/80 backdrop-blur-sm px-4 ${
            isConfirmExiting ? 'dboss-backdrop-exit' : 'dboss-backdrop-enter'
          }`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-key-update-title"
        >
          <div
            className={`dboss-card dboss-card-glow w-full max-w-[420px] rounded-[20px] p-6 ${
              isConfirmExiting ? 'dboss-modal-exit' : 'dboss-modal-enter'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/12 text-amber-300">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3
                    id="confirm-key-update-title"
                    className="font-[var(--font-display)] text-lg font-bold text-white"
                  >
                    Confirm Key Update
                  </h3>
                  <p className="text-xs text-slate-400">
                    This change applies immediately across the platform.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={isSaving}
                aria-label="Close confirmation dialog"
                className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs space-y-2 font-mono tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans">Previous Key</span>
                <span className="text-slate-300 truncate">
                  {maskPreviewKey(keyManagement.currentKey)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans">New Key</span>
                <span className="text-cyan-300 font-semibold truncate">
                  {maskPreviewKey(trimmedDraft)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 font-sans">Key Status</span>
                <span
                  className={`font-sans font-semibold ${
                    draftActive ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {draftActive ? 'Active (Delivery Enabled)' : 'Inactive (Delivery Paused)'}
                </span>
              </div>
            </div>

            {!draftActive && (
              <p className="mt-3 text-xs text-amber-200/90 leading-relaxed">
                Deactivating the key pauses license key delivery on both new verified orders and
                active success screens until reactivated.
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={isSaving}
                className="flex h-10 cursor-pointer items-center justify-center rounded-[10px] border border-slate-700 bg-slate-900 px-4 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                disabled={isSaving}
                className="dboss-btn-primary flex h-10 cursor-pointer items-center justify-center gap-2 rounded-[10px] px-5 font-[var(--font-display)] text-xs font-bold tracking-[0.08em] text-slate-950 uppercase disabled:cursor-wait"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Confirm &amp; Save</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
