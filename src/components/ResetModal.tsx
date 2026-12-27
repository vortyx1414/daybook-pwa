import { RotateCcw, X } from 'lucide-react';

interface ResetModalProps {
  open: boolean;
  dateLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ResetModal({
  open,
  dateLabel,
  onCancel,
  onConfirm,
}: ResetModalProps) {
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
          Reset today’s check-offs?
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-muted)]">
          This clears all completed blocks and prayers for{' '}
          <span className="font-semibold text-[var(--ink)]">{dateLabel}</span>.
          Your chosen tuition slot stays selected.
        </p>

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
            onClick={onConfirm}
            className="btn-tactile-active min-h-[42px] rounded-xl bg-[#BE123C] px-4 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-[#9F1239]"
          >
            Reset Day
          </button>
        </div>
      </div>
    </div>
  );
}
