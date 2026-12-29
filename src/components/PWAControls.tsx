import { useState } from 'react';
import { Bell, BellRing, Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Automatically hide once installed or launched from Home Screen (standalone)
  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="btn-tactile inline-flex min-h-[42px] items-center gap-2 rounded-2xl bg-[#FFF1D4] px-4 py-2 text-xs font-bold text-[#232030] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:text-sm"
      >
        <Download className="h-4 w-4 text-[#7C3E00]" aria-hidden="true" />
        <span>Download App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="btn-tactile inline-flex min-h-[42px] items-center gap-2 rounded-2xl bg-[#FFF1D4] px-4 py-2 text-xs font-bold text-[#232030] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:text-sm"
        >
          <Download className="h-4 w-4 text-[#7C3E00]" aria-hidden="true" />
          <span>Download App</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0D14]/45 p-4 backdrop-blur-[2px]"
          >
            <div className="card-focus w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6">
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="font-display text-lg font-bold text-[var(--ink)]"
                >
                  Add Daybook to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] cursor-pointer hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--ink-muted)]">
                <li>
                  1. Tap the <strong className="text-[var(--ink)]">Share</strong> button in Safari.
                </li>
                <li>
                  2. Scroll down and tap{' '}
                  <strong className="text-[var(--ink)]">Add to Home Screen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-tactile-active mt-5 min-h-[42px] w-full rounded-xl bg-[var(--ink)] px-4 py-2 text-sm font-bold text-[var(--surface)] cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export type AlertSetupStage = 'enable' | 'test' | 'confirm' | 'confirmed';

interface AlertsFlowControlsProps {
  stage: AlertSetupStage;
  busy: boolean;
  onEnable: () => void;
  onSendTest: () => void;
  onConfirmReceived: () => void;
}

export function AlertsFlowControls({
  stage,
  busy,
  onEnable,
  onSendTest,
  onConfirmReceived,
}: AlertsFlowControlsProps) {
  if (stage === 'confirmed') return null;

  if (stage === 'enable') {
    return (
      <button
        type="button"
        disabled={busy}
        onClick={onEnable}
        className="btn-tactile inline-flex min-h-[42px] items-center gap-2 rounded-2xl bg-[var(--surface)] px-4 py-2 text-xs font-bold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:text-sm"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? 'Enabling...' : 'Enable Alerts'}</span>
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        disabled={busy}
        onClick={onSendTest}
        className="btn-tactile inline-flex min-h-[42px] items-center gap-2 rounded-2xl bg-[#E6F0FF] px-4 py-2 text-xs font-bold text-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:text-sm"
      >
        <BellRing className="h-4 w-4" aria-hidden="true" />
        <span>{busy ? 'Sending...' : 'Send Test Notification'}</span>
      </button>

      {stage === 'confirm' && (
        <button
          type="button"
          onClick={onConfirmReceived}
          className="btn-tactile-active inline-flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-[#DDF6EC] px-4 py-2 text-xs font-bold text-[#065F46] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:text-sm"
        >
          <span>Received it ✓</span>
        </button>
      )}
    </div>
  );
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b-[1.5px] border-[var(--ink)] bg-[#FFF1D4] text-[#232030]"
    >
      <div className="safe-x mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 py-2 text-center text-xs font-semibold leading-snug sm:px-6 lg:px-8">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          You’re offline — showing cached data. Some features may not work until
          you reconnect.
        </span>
      </div>
    </div>
  );
}
