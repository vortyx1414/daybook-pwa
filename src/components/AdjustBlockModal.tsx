import { FormEvent, useEffect, useMemo, useState } from 'react';
import { PencilLine, RotateCcw, X } from 'lucide-react';
import {
  DAY_END_MINUTE,
  EffectiveRoutineBlock,
  formatDuration,
  formatTime12,
  minutesToHHMM,
  parseEndMinutes,
  parseTimeToMinutes,
} from '../data/schedule';
import { BlockAdjustmentLog } from '../lib/storage';

interface AdjustBlockModalProps {
  block: EffectiveRoutineBlock | null;
  existingLog?: BlockAdjustmentLog;
  onClose: () => void;
  onSave: (blockId: string, log: BlockAdjustmentLog) => void;
  onClear: (blockId: string) => void;
}

const SHIFT_PRESETS = [-30, -15, 15, 30, 60];

export function AdjustBlockModal({
  block,
  existingLog,
  onClose,
  onSave,
  onClear,
}: AdjustBlockModalProps) {
  const [actualTitle, setActualTitle] = useState('');
  const [actualStart, setActualStart] = useState('09:00');
  const [actualEnd, setActualEnd] = useState('10:00');
  const [startTouched, setStartTouched] = useState(false);
  const [endTouched, setEndTouched] = useState(false);
  const [note, setNote] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!block) return;
    setActualTitle(existingLog?.actualTitle || block.plannedTitle);
    setActualStart(existingLog?.actualStart || block.start);
    setActualEnd(existingLog?.actualEnd || block.end);
    setStartTouched(Boolean(existingLog?.actualStart));
    setEndTouched(Boolean(existingLog?.actualEnd));
    setNote(existingLog?.note || '');
    setValidationError(null);
  }, [block, existingLog]);

  const startMins = useMemo(() => parseTimeToMinutes(actualStart), [actualStart]);
  const endMins = useMemo(
    () => parseEndMinutes(actualEnd, startMins),
    [actualEnd, startMins]
  );

  const durationShiftMins = useMemo(() => {
    if (!block) return 0;
    const newDuration = Math.max(0, endMins - startMins);
    return newDuration - block.plannedDurationMins;
  }, [block, startMins, endMins]);

  if (!block) return null;

  function applyQuickShift(deltaMins: number) {
    const nextEnd = Math.min(
      DAY_END_MINUTE,
      Math.max(startMins + 5, endMins + deltaMins)
    );
    setActualEnd(minutesToHHMM(nextEnd));
    setEndTouched(true);
    setValidationError(null);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!block) return;

    if (endMins <= startMins) {
      setValidationError('End time must be after start time (up to 12:00 AM).');
      return;
    }

    const trimmedTitle = actualTitle.trim();
    const trimmedNote = note.trim();
    const savedStart =
      startTouched && actualStart !== block.plannedStart
        ? actualStart
        : undefined;
    const savedEnd =
      endTouched && actualEnd !== block.plannedEnd ? actualEnd : undefined;

    onSave(block.id, {
      status: 'adjusted',
      actualTitle:
        trimmedTitle && trimmedTitle !== block.plannedTitle
          ? trimmedTitle
          : undefined,
      actualStart: savedStart,
      actualEnd: savedEnd,
      durationShiftMins: durationShiftMins !== 0 ? durationShiftMins : undefined,
      note: trimmedNote || undefined,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  }

  const shiftLabel =
    durationShiftMins === 0
      ? 'Same length'
      : durationShiftMins > 0
        ? `+${formatDuration(durationShiftMins)} longer`
        : `−${formatDuration(Math.abs(durationShiftMins))} shorter`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="adjust-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0D14]/45 p-4 backdrop-blur-[2px]"
    >
      <div className="card-focus max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-[var(--surface)] p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#D97706]/55 bg-[#FFF1D4] text-[#92400E]">
              <PencilLine className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="adjust-dialog-title"
                className="font-display text-lg font-extrabold text-[var(--ink)] leading-tight"
              >
                Adjust Task
              </h3>
              <p className="mt-0.5 text-xs font-medium text-[var(--ink-muted)]">
                Planned: {formatTime12(block.plannedStart)} – {formatTime12(block.plannedEnd)} (
                {formatDuration(block.plannedDurationMins)})
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close adjustment modal"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--paper-soft)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="adjust-title"
              className="block text-xs font-bold text-[var(--ink)]"
            >
              Task name
            </label>
            <input
              id="adjust-title"
              type="text"
              value={actualTitle}
              onChange={(e) => setActualTitle(e.target.value)}
              placeholder={block.plannedTitle}
              className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-bold text-[var(--ink)]">
                Actual time
              </span>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  durationShiftMins === 0
                    ? 'text-[var(--ink-muted)]'
                    : durationShiftMins > 0
                      ? 'text-[#92400E]'
                      : 'text-[#1E40AF]'
                }`}
              >
                {shiftLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="adjust-start"
                  className="block text-[11px] font-semibold text-[var(--ink-muted)]"
                >
                  Start
                </label>
                <input
                  id="adjust-start"
                  type="time"
                  value={actualStart}
                  onChange={(e) => {
                    setActualStart(e.target.value);
                    setStartTouched(true);
                    setValidationError(null);
                  }}
                  className="mt-1 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-mono text-sm font-semibold text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="adjust-end"
                  className="block text-[11px] font-semibold text-[var(--ink-muted)]"
                >
                  End (00:00 = 12 AM)
                </label>
                <input
                  id="adjust-end"
                  type="time"
                  value={actualEnd}
                  onChange={(e) => {
                    setActualEnd(e.target.value);
                    setEndTouched(true);
                    setValidationError(null);
                  }}
                  className="mt-1 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-mono text-sm font-semibold text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="mr-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                Shift end:
              </span>
              {SHIFT_PRESETS.map((delta) => (
                <button
                  key={delta}
                  type="button"
                  onClick={() => applyQuickShift(delta)}
                  className="min-h-[30px] rounded-lg border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink)] cursor-pointer hover:border-[var(--ink)]"
                >
                  {delta > 0 ? `+${delta}m` : `${delta}m`}
                </button>
              ))}
            </div>

            <p className="text-[11px] font-medium text-[var(--ink-muted)]">
              Changing the end time moves the next task’s start time automatically. Nothing passes 12:00 AM.
            </p>

            {validationError && (
              <p role="alert" className="text-xs font-semibold text-[#9F1239]">
                {validationError}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="adjust-note"
              className="block text-xs font-bold text-[var(--ink)]"
            >
              Note{' '}
              <span className="font-medium text-[var(--ink-muted)]">
                (optional)
              </span>
            </label>
            <input
              id="adjust-note"
              type="text"
              maxLength={140}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Short reason for the change"
              className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {existingLog ? (
              <button
                type="button"
                onClick={() => {
                  onClear(block.id);
                  onClose();
                }}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border-[1.5px] border-[#BE123C]/40 bg-[#FFE7EE] px-3 py-2 text-xs font-semibold text-[#9F1239] cursor-pointer hover:bg-[#FFD6E2]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Undo adjustment</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-tactile min-h-[42px] rounded-xl bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn-tactile-active min-h-[42px] rounded-xl bg-[#D97706] px-4 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-[#B45309]"
              >
                Save Adjustment
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
