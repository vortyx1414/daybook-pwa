import { LogOut, RefreshCw, Settings, X } from 'lucide-react';
import { type ReadingTone } from './Header';

interface SettingsModalProps {
  open: boolean;
  uid: string | null;
  isOnline: boolean;
  tone: ReadingTone;
  syncStatus: 'syncing' | 'synced' | 'offline' | 'error';
  lastSyncedAt: string | null;
  syncError: string | null;
  busy: boolean;
  onClose: () => void;
  onSelectTone: (tone: ReadingTone) => void;
  onSyncNow: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

const TONE_OPTIONS: Array<{ id: ReadingTone; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'sun', label: 'Sun' },
  { id: 'dim', label: 'Dim' },
];

function formatSyncTime(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}

export function SettingsModal({
  open,
  uid,
  isOnline,
  tone,
  syncStatus,
  lastSyncedAt,
  syncError,
  busy,
  onClose,
  onSelectTone,
  onSyncNow,
  onSignOut,
}: SettingsModalProps) {
  if (!open) return null;

  const formattedTime = formatSyncTime(lastSyncedAt);
  const statusLabel = !isOnline
    ? 'Offline (cached)'
    : syncStatus === 'syncing'
      ? 'Syncing…'
      : syncStatus === 'synced'
        ? formattedTime
          ? `Synced · ${formattedTime}`
          : 'Synced'
        : 'Needs attention';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0D14]/45 p-4 backdrop-blur-[2px]"
    >
      <div className="card-focus w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] text-[var(--ink)]">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--paper-soft)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <h3
          id="settings-modal-title"
          className="font-display mt-4 text-xl font-bold text-[var(--ink)]"
        >
          Settings
        </h3>

        <div className="mt-4 space-y-4">
          <div>
            <span className="block text-xs font-bold text-[var(--ink)]">
              Reading tone
            </span>
            <div
              role="group"
              aria-label="Reading tone options"
              className="mt-2 grid grid-cols-3 gap-2"
            >
              {TONE_OPTIONS.map((opt) => {
                const active = tone === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectTone(opt.id)}
                    className={`min-h-[40px] rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      active
                        ? 'btn-tactile-active bg-[#FFE7EE] text-[#232030]'
                        : 'btn-tactile bg-[var(--paper-soft)] text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-3.5 py-3 text-xs font-medium text-[var(--ink)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--ink-muted)]">Signed in as</span>
              <span className="truncate font-bold">{uid || '—'}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-[var(--ink-muted)]">Sync</span>
              <span
                className={`truncate font-bold ${
                  !isOnline
                    ? 'text-[#92400E]'
                    : syncStatus === 'synced'
                      ? 'text-[#065F46]'
                      : syncStatus === 'error'
                        ? 'text-[#9F1239]'
                        : 'text-[var(--ink)]'
                }`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          {syncError && isOnline && (
            <p
              role="alert"
              className="rounded-xl border border-[#BE123C]/40 bg-[#FFE7EE] px-3 py-2 text-xs font-medium text-[#9F1239]"
            >
              {syncError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void onSignOut()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#BE123C]/40 bg-[#FFE7EE] px-3 py-1.5 text-xs font-bold text-[#9F1239] cursor-pointer hover:bg-[#FFD6E2] disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>

            <button
              type="button"
              disabled={busy || !isOnline || syncStatus === 'syncing'}
              onClick={() => void onSyncNow()}
              className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--ink)] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncStatus === 'syncing' && isOnline ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Sync now</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
