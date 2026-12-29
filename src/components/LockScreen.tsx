import { type FormEvent, useState } from 'react';
import { Loader2, Lock, RefreshCw, WifiOff } from 'lucide-react';

interface LockScreenProps {
  isOnline: boolean;
  isConfigured: boolean;
  checkingAuth: boolean;
  busy: boolean;
  onUnlock: (roomCode: string) => Promise<{ ok: boolean; error?: string }>;
  onRetryConnection: () => void;
}

export function LockScreen({
  isOnline,
  isConfigured,
  checkingAuth,
  busy,
  onUnlock,
  onRetryConnection,
}: LockScreenProps) {
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting || busy || !isOnline || !isConfigured) return;
    const trimmed = roomCode.trim();
    if (!trimmed) {
      setError('Enter your room code to unlock Daybook.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await onUnlock(trimmed);
      if (res.ok) {
        setRoomCode('');
      } else {
        setError(res.error || 'Invalid room code.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleRetry() {
    setRetrying(true);
    setError(null);
    onRetryConnection();
    window.setTimeout(() => {
      setRetrying(false);
    }, 600);
  }

  if (checkingAuth) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--paper)] px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
          <p className="font-display text-sm font-bold text-[var(--ink)]">
            Opening Daybook…
          </p>
        </div>
      </div>
    );
  }

  return (
    <main className="safe-x safe-b flex min-h-[100dvh] items-center justify-center bg-[var(--paper)] px-4 py-10">
      <div className="card-focus w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-[1.5px] ${
              !isOnline
                ? 'border-[#D97706]/60 bg-[#FFF1D4] text-[#92400E]'
                : 'border-[var(--border-strong)] bg-[var(--paper-soft)] text-[var(--ink)]'
            }`}
          >
            {!isOnline ? (
              <WifiOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Lock className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-[var(--ink)]">
              Daybook
            </h1>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              Enter your room code to continue
            </p>
          </div>
        </div>

        {!isConfigured ? (
          <div className="mt-5 rounded-2xl border-[1.5px] border-[#BE123C]/40 bg-[#FFE7EE] p-4 text-xs font-medium leading-relaxed text-[#9F1239]">
            Cloud sign-in is not configured on this deployment yet. Add your{' '}
            <strong className="font-bold">VITE_FIREBASE_*</strong> and Netlify
            room-code environment variables to unlock Daybook.
          </div>
        ) : !isOnline ? (
          <div className="mt-5 space-y-4">
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl border-[1.5px] border-[#D97706]/55 bg-[#FFF1D4] p-4 text-sm font-medium leading-relaxed text-[#7C3E00]"
            >
              You’re offline and can’t unlock Daybook until you reconnect to the
              internet.
            </div>
            <button
              type="button"
              disabled={retrying}
              onClick={handleRetry}
              className="btn-tactile-active inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-4 py-2.5 font-display text-sm font-extrabold text-[var(--surface)] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 shrink-0 ${retrying ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{retrying ? 'Checking…' : 'Retry connection'}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="lock-room-code"
                className="block text-xs font-bold text-[var(--ink)]"
              >
                Room code
              </label>
              <input
                id="lock-room-code"
                type="password"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value)}
                autoComplete="off"
                autoFocus
                placeholder="Enter your room code"
                className="mt-1.5 min-h-[46px] w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-3.5 text-sm font-medium text-[var(--ink)] placeholder:text-[var(--ink-muted)]/70 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--ink)]"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-[#BE123C]/40 bg-[#FFE7EE] px-3 py-2 text-xs font-medium text-[#9F1239]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || busy}
              className="btn-tactile-active inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--ink)] px-4 py-2.5 font-display text-sm font-extrabold text-[var(--surface)] cursor-pointer disabled:opacity-60"
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{submitting ? 'Unlocking…' : 'Unlock Daybook'}</span>
            </button>

            <p className="text-center text-xs leading-relaxed text-[var(--ink-muted)]">
              You’ll stay signed in on this device. Existing local data copies
              to cloud on first sign-in if empty.
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
