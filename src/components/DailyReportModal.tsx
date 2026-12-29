import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  ClipboardList,
  Copy,
  X,
} from 'lucide-react';
import {
  DayGoalTotals,
  EffectiveRoutineBlock,
  TuitionCaseMeta,
  formatDuration,
  formatTime12,
} from '../data/schedule';

interface DailyReportModalProps {
  open: boolean;
  dateKey: string;
  dateLabel: string;
  activeCase: TuitionCaseMeta;
  blocks: EffectiveRoutineBlock[];
  totals: DayGoalTotals;
  onClose: () => void;
}

const SECTION_NAME: Record<'morning' | 'day' | 'evening', string> = {
  morning: 'Morning',
  day: 'Day & Tuition',
  evening: 'Evening & Night',
};

function formatShift(shiftMins: number): string | null {
  if (!shiftMins) return null;
  if (shiftMins > 0) return `+${formatDuration(shiftMins)}`;
  return `−${formatDuration(Math.abs(shiftMins))}`;
}

export function DailyReportModal({
  open,
  dateKey,
  dateLabel,
  activeCase,
  blocks,
  totals,
  onClose,
}: DailyReportModalProps) {
  const [copied, setCopied] = useState(false);

  const report = useMemo(() => {
    let doneCount = 0;
    let adjustedCount = 0;
    let missedCount = 0;
    let unloggedCount = 0;

    const sectionSlips: Record<
      'morning' | 'day' | 'evening',
      { adjusted: number; missed: number }
    > = {
      morning: { adjusted: 0, missed: 0 },
      day: { adjusted: 0, missed: 0 },
      evening: { adjusted: 0, missed: 0 },
    };

    let totalShiftMins = 0;
    const diffs: Array<{
      block: EffectiveRoutineBlock;
      kind: 'adjusted' | 'missed' | 'cascaded';
    }> = [];

    for (const block of blocks) {
      const timeChanged =
        block.start !== block.plannedStart || block.end !== block.plannedEnd;
      if (block.effectiveStatus === 'done') {
        doneCount += 1;
        if (timeChanged) {
          diffs.push({ block, kind: 'cascaded' });
        }
      } else if (block.effectiveStatus === 'adjusted') {
        adjustedCount += 1;
        sectionSlips[block.section].adjusted += 1;
        totalShiftMins += block.durationMins - block.plannedDurationMins;
        diffs.push({ block, kind: 'adjusted' });
      } else if (block.effectiveStatus === 'missed') {
        missedCount += 1;
        sectionSlips[block.section].missed += 1;
        diffs.push({ block, kind: 'missed' });
      } else {
        unloggedCount += 1;
        if (timeChanged) {
          diffs.push({ block, kind: 'cascaded' });
        }
      }
    }

    const slipEntries = (['morning', 'day', 'evening'] as const).map((key) => ({
      key,
      label: SECTION_NAME[key],
      total: sectionSlips[key].adjusted + sectionSlips[key].missed,
      adjusted: sectionSlips[key].adjusted,
      missed: sectionSlips[key].missed,
    }));
    slipEntries.sort((a, b) => b.total - a.total);
    const worst = slipEntries[0];

    let patternSummary = '';
    if (adjustedCount === 0 && missedCount === 0) {
      if (doneCount === 0) {
        patternSummary =
          'No deviations logged yet today. Mark tasks Done, Adjusted, or Missed as your day unfolds.';
      } else {
        patternSummary = `Clean run so far — ${doneCount} of ${blocks.length} tasks completed on plan.`;
      }
    } else {
      const details: string[] = [];
      if (worst.adjusted > 0) details.push(`${worst.adjusted} adjusted`);
      if (worst.missed > 0) details.push(`${worst.missed} missed`);
      patternSummary = `Most slips happened in ${worst.label} (${details.join(', ')}).`;
      if (totalShiftMins !== 0) {
        patternSummary +=
          totalShiftMins > 0
            ? ` Net shift: +${formatDuration(totalShiftMins)}.`
            : ` Net shift: −${formatDuration(Math.abs(totalShiftMins))}.`;
      }
    }

    const lines: string[] = [
      `Daybook Daily Report — ${dateLabel} (${dateKey})`,
      `Plan: ${activeCase.name}`,
      `Summary: ${doneCount} Done · ${adjustedCount} Adjusted · ${missedCount} Missed · ${unloggedCount} Left`,
      `Goals: NEET ${formatDuration(totals.neetMins)} · Boards ${formatDuration(totals.boardsMins)} · Total Study ${formatDuration(totals.totalStudyMins)} · Prayers ${totals.prayersDone}/5`,
      `Pattern: ${patternSummary}`,
    ];

    if (diffs.length > 0) {
      lines.push('', 'Planned vs Actual:');
      for (const { block, kind } of diffs) {
        const plannedTime = `${formatTime12(block.plannedStart)}–${formatTime12(block.plannedEnd)}`;
        if (kind === 'missed') {
          const reason = block.autoMissed ? ' (used up by earlier shift)' : '';
          lines.push(`- [Missed] ${plannedTime} ${block.plannedTitle}${reason}`);
        } else if (kind === 'cascaded') {
          const actualTime = `${formatTime12(block.start)}–${formatTime12(block.end)}`;
          lines.push(
            `- [Shifted] ${block.plannedTitle}: ${plannedTime} -> ${actualTime}`
          );
        } else {
          const actualTime = `${formatTime12(block.start)}–${formatTime12(block.end)}`;
          const shift = formatShift(block.durationMins - block.plannedDurationMins);
          const note = block.actualNote ? ` — Note: ${block.actualNote}` : '';
          lines.push(
            `- [Adjusted] Planned: ${plannedTime} ${block.plannedTitle} | Actual: ${actualTime} ${block.title}${shift ? ` (${shift})` : ''}${note}`
          );
        }
      }
    }

    return {
      doneCount,
      adjustedCount,
      missedCount,
      unloggedCount,
      patternSummary,
      diffs,
      shareText: lines.join('\n'),
    };
  }, [activeCase, blocks, totals, dateKey, dateLabel]);

  if (!open) return null;

  async function handleCopySummary() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(report.shareText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = report.shareText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Quietly ignore clipboard rejection in restricted contexts
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-report-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0D14]/45 p-4 backdrop-blur-[2px]"
    >
      <div className="card-focus flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-[var(--surface)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]">
              <ClipboardList className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3
                id="daily-report-title"
                className="font-display text-lg font-extrabold text-[var(--ink)] leading-tight"
              >
                Daily Report
              </h3>
              <p className="mt-0.5 text-xs font-medium text-[var(--ink-muted)]">
                {dateLabel} · {activeCase.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close daily report"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Status Counts */}
          <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
            <div className="rounded-2xl border-[1.5px] border-[#059669]/45 bg-[#DDF6EC] px-2.5 py-2.5 text-center">
              <p className="font-display text-xl font-extrabold text-[#065F46] tabular-nums">
                {report.doneCount}
              </p>
              <p className="text-[11px] font-bold text-[#065F46]">Done</p>
            </div>
            <div className="rounded-2xl border-[1.5px] border-[#D97706]/50 bg-[#FFF1D4] px-2.5 py-2.5 text-center">
              <p className="font-display text-xl font-extrabold text-[#92400E] tabular-nums">
                {report.adjustedCount}
              </p>
              <p className="text-[11px] font-bold text-[#92400E]">Adjusted</p>
            </div>
            <div className="rounded-2xl border-[1.5px] border-[#E11D48]/45 bg-[#FFE7EE] px-2.5 py-2.5 text-center">
              <p className="font-display text-xl font-extrabold text-[#9F1239] tabular-nums">
                {report.missedCount}
              </p>
              <p className="text-[11px] font-bold text-[#9F1239]">Missed</p>
            </div>
            <div className="rounded-2xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-2.5 py-2.5 text-center">
              <p className="font-display text-xl font-extrabold text-[var(--ink)] tabular-nums">
                {report.unloggedCount}
              </p>
              <p className="text-[11px] font-bold text-[var(--ink-muted)]">
                Left
              </p>
            </div>
          </div>

          {/* Deduplicated Goal Totals */}
          <div className="rounded-2xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-4 py-3">
            <p className="font-display text-xs font-extrabold uppercase tracking-wider text-[var(--ink-muted)]">
              Pattern Summary
            </p>
            <p className="mt-1 text-sm font-medium leading-relaxed text-[var(--ink)]">
              {report.patternSummary}
            </p>
            <p className="mt-2 font-mono text-xs font-semibold text-[var(--ink-muted)] tabular-nums">
              NEET {formatDuration(totals.neetMins)} · Boards {formatDuration(totals.boardsMins)} · Total study {formatDuration(totals.totalStudyMins)}
            </p>
          </div>

          {/* Planned vs Actual Diff List */}
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="font-display text-sm font-extrabold text-[var(--ink)]">
                Planned vs Actual
              </h4>
              <span className="text-xs font-medium text-[var(--ink-muted)]">
                {report.diffs.length === 0
                  ? 'No deviations'
                  : `${report.diffs.length} change${report.diffs.length > 1 ? 's' : ''}`}
              </span>
            </div>

            {report.diffs.length === 0 ? (
              <div className="mt-2.5 flex items-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-[var(--border-strong)] bg-[var(--paper-soft)] px-4 py-4 text-sm font-medium text-[var(--ink-muted)]">
                <Check className="h-4 w-4 shrink-0 text-[#059669]" />
                <span>Every task matched today’s plan so far.</span>
              </div>
            ) : (
              <ul className="mt-2.5 space-y-2.5">
                {report.diffs.map(({ block, kind }) => {
                  const plannedRange = `${formatTime12(block.plannedStart)} – ${formatTime12(block.plannedEnd)}`;
                  const actualRange = `${formatTime12(block.start)} – ${formatTime12(block.end)}`;
                  const shift = formatShift(
                    block.durationMins - block.plannedDurationMins
                  );
                  const isMissed = kind === 'missed';
                  const isCascaded = kind === 'cascaded';

                  return (
                    <li
                      key={block.id}
                      className={`rounded-2xl border-[1.5px] p-3.5 ${
                        isMissed
                          ? 'border-[#E11D48]/45 bg-[#FFE7EE]/55'
                          : isCascaded
                            ? 'border-[var(--border-strong)] bg-[var(--paper-soft)]'
                            : 'border-[#D97706]/45 bg-[#FFF1D4]/60'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`font-display text-[11px] font-extrabold uppercase tracking-wider ${
                            isMissed
                              ? 'text-[#9F1239]'
                              : isCascaded
                                ? 'text-[var(--ink-muted)]'
                                : 'text-[#92400E]'
                          }`}
                        >
                          {isMissed
                            ? block.autoMissed
                              ? 'Missed · Used up'
                              : 'Missed'
                            : isCascaded
                              ? 'Shifted'
                              : 'Adjusted'}
                        </span>
                        {!isMissed && shift && (
                          <span className="font-mono text-[11px] font-bold text-[#92400E] tabular-nums">
                            {shift}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 space-y-1 text-xs">
                        <p className="text-[var(--ink-muted)]">
                          <span className="font-semibold">Planned:</span>{' '}
                          <span className="font-mono tabular-nums">
                            {plannedRange}
                          </span>{' '}
                          · {block.plannedTitle}
                        </p>
                        {!isMissed && (
                          <p className="font-semibold text-[var(--ink)]">
                            <span>Actual:</span>{' '}
                            <span className="font-mono tabular-nums">
                              {actualRange}
                            </span>{' '}
                            · {block.title}
                          </p>
                        )}
                        {block.actualNote && (
                          <p className="pt-0.5 text-[var(--ink)]">
                            <span className="font-semibold text-[var(--ink-muted)]">
                              Note:
                            </span>{' '}
                            “{block.actualNote}”
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t-[1.5px] border-[var(--border-strong)] bg-[var(--paper-soft)] px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={handleCopySummary}
            className="btn-tactile-active inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--ink)] px-4 py-2 text-sm font-semibold text-[var(--surface)] cursor-pointer hover:opacity-95"
          >
            {copied ? (
              <>
                <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                <span>Copied ✓</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Copy Summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="btn-tactile min-h-[42px] rounded-xl bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--ink)] cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
