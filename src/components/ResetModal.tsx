import { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';

interface ResetModalProps {
  open: boolean;
  dateLabel: string;
  hasCustomBlocks: boolean;
  onCancel: () => void;
  onConfirm: (wipeCustomBlocks: boolean) => void;
}

export function ResetModal({
  open,
  dateLabel,
  hasCustomBlocks,
  onCancel,
  onConfirm,
}: ResetModalProps) {
  const [wipeCustom, setWipeCustom] = useState(false);

  useEffect(() => {
    if (open) {
      setWipeCustom(false);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0D14]/45 p-4 backdrop-blur-[2px]"
    >
      <div className="card-focus w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border-[1.5px] border-[#BE123C]/50 bg-[#FFE7EE] text-[#BE123C]">
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--paper-soft)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <h3
          id="reset-dialog-title"
          className="font-display mt-4 text-xl font-bold text-[var(--ink)]"
        >
          Reset today’s logs?
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
          This clears all Done, Adjusted, and Missed logs and prayer ticks for{' '}
          <span className="font-semibold text-[var(--ink)]">{dateLabel}</span>.
          Master schedules stay untouched.
        </p>

        {hasCustomBlocks && (
          <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-2xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-3.5 py-3 text-xs font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              checked={wipeCustom}
              onChange={(e) => setWipeCustom(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#BE123C]"
            />
            <span>
              Also clear today’s <strong className="font-bold">Custom / Off-Day</strong> blocks
              (leave unchecked to keep your custom blocks and reset only the logs).
            </span>
          </label>
        )}

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="btn-tactile min-h-[42px] rounded-xl bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--ink)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(wipeCustom)}
            className="btn-tactile-active min-h-[42px] rounded-xl bg-[#BE123C] px-4 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-[#9F1239]"
          >
            {wipeCustom ? 'Reset Logs & Custom' : 'Reset Logs Only'}
          </button>
        </div>
      </div>
    </div>
  );
}
