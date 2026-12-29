import { CSSProperties, useState } from 'react';
import {
  Check,
  Lock,
  Pencil,
  PencilLine,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  CategoryId,
  EffectiveRoutineBlock,
  PRAYER_LABELS,
  PrayerItemId,
  RoutineBlock,
  TuitionCaseMeta,
  formatCountdown,
  formatDuration,
  formatTime12,
  getBlockTimeStatus,
} from '../data/schedule';
import { BlockAdjustmentLog } from '../lib/storage';

interface TimetableListProps {
  activeCase: TuitionCaseMeta;
  blocks: EffectiveRoutineBlock[];
  isCustomMode: boolean;
  routineSeconds: number;
  activeBlockId: string | null;
  nextBlockId: string | null;
  secondsLeftInActive: number;
  completedPrayers: PrayerItemId[];
  blockLogs: Record<string, BlockAdjustmentLog>;
  highlightedBlockId: string | null;
  onToggleBlock: (blockId: string) => void;
  onTogglePrayer: (prayer: PrayerItemId) => void;
  onOpenAdjust: (block: EffectiveRoutineBlock) => void;
  onToggleMissed: (blockId: string) => void;
  onEditCustomBlock: (block: RoutineBlock) => void;
  onDeleteCustomBlock: (blockId: string) => void;
}

const CONFETTI_VECTORS = [
  { tx: '-16px', ty: '-20px', color: '#F59E0B' },
  { tx: '2px', ty: '-24px', color: '#3B82F6' },
  { tx: '18px', ty: '-16px', color: '#10B981' },
  { tx: '20px', ty: '4px', color: '#F43F5E' },
  { tx: '-18px', ty: '5px', color: '#8B5CF6' },
];

const SECTION_LABELS: Record<'morning' | 'day' | 'evening', string> = {
  morning: 'Morning',
  day: 'Day & Tuition',
  evening: 'Evening & Night',
};

export function TimetableList({
  activeCase,
  blocks,
  isCustomMode,
  routineSeconds,
  activeBlockId,
  nextBlockId,
  secondsLeftInActive,
  completedPrayers,
  blockLogs,
  highlightedBlockId,
  onToggleBlock,
  onTogglePrayer,
  onOpenAdjust,
  onToggleMissed,
  onEditCustomBlock,
  onDeleteCustomBlock,
}: TimetableListProps) {
  const [burstBlockId, setBurstBlockId] = useState<string | null>(null);

  const grouped = {
    morning: blocks.filter((b) => b.section === 'morning'),
    day: blocks.filter((b) => b.section === 'day'),
    evening: blocks.filter((b) => b.section === 'evening'),
  };

  function handleCheck(block: EffectiveRoutineBlock, canToggle: boolean) {
    if (!canToggle || block.autoMissed) return;
    const willBeDone = block.effectiveStatus !== 'done';
    onToggleBlock(block.id);
    if (willBeDone) {
      setBurstBlockId(block.id);
      window.setTimeout(() => {
        setBurstBlockId((curr) => (curr === block.id ? null : curr));
      }, 540);
    }
  }

  return (
    <section aria-label="Full day timetable" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[var(--ink)]">
          Today’s Schedule
        </h2>
        <span className="text-xs font-medium text-[var(--ink-muted)]">
          {activeCase.name} · unlocks after each task ends
        </span>
      </div>

      <div className="card-frame overflow-hidden rounded-2xl bg-[var(--surface)]">
        {(['morning', 'day', 'evening'] as const).map((sectionKey, secIdx) => {
          const rows = grouped[sectionKey];
          if (rows.length === 0) return null;
          const sectionTitle = SECTION_LABELS[sectionKey];
          // Adjusted and Missed NEVER count as Done
          const sectionDone = rows.filter((r) => r.effectiveStatus === 'done').length;

          return (
            <div
              key={sectionKey}
              className={
                secIdx > 0
                  ? 'border-t-[1.5px] border-[var(--border-strong)]'
                  : ''
              }
            >
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-soft)] bg-[var(--paper-soft)] px-3.5 py-2.5 sm:px-5">
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {sectionTitle}
                </h3>
                <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap shrink-0">
                  {sectionDone}/{rows.length}
                </span>
              </div>

              <div className="divide-y divide-[var(--border-soft)]">
                {rows.map((block) => {
                  const cat = CATEGORY_META[block.category as CategoryId];
                  const log = blockLogs[block.id];
                  const isDone = block.effectiveStatus === 'done';
                  const isAdjusted = block.effectiveStatus === 'adjusted';
                  const isMissed = block.effectiveStatus === 'missed';
                  const isDualGoal =
                    (block.goals.neetMins ?? 0) > 0 &&
                    (block.goals.boardsMins ?? 0) > 0;
                  const timeChanged =
                    block.start !== block.plannedStart ||
                    block.end !== block.plannedEnd;

                  const timeStatus = block.autoMissed
                    ? 'upcoming'
                    : getBlockTimeStatus(block, routineSeconds);
                  const isUnlocked =
                    !block.autoMissed && timeStatus === 'completed_time';
                  const canToggleBlock = !block.autoMissed && (isUnlocked || isDone);
                  const isActive = !block.autoMissed && activeBlockId === block.id;
                  const isNext =
                    !block.autoMissed && nextBlockId === block.id && !isActive;
                  const isHighlighted = highlightedBlockId === block.id;
                  const showBurst = burstBlockId === block.id;

                  const rowInk = isActive ? '#232030' : 'var(--ink)';
                  const rowMuted = isActive ? '#3C374A' : 'var(--ink-muted)';

                  const rowBg = isActive
                    ? cat.softBg
                    : isDone
                      ? '#F1FAF5'
                      : isAdjusted
                        ? '#FFF9EB'
                        : isMissed
                          ? '#FFF3F6'
                          : 'var(--surface)';

                  return (
                    <div
                      key={block.id}
                      id={`block-${block.id}`}
                      className={`group scroll-mt-20 px-3.5 py-3 transition-colors sm:px-5 sm:py-3.5 ${
                        isHighlighted
                          ? 'ring-2 ring-inset ring-[var(--ink)]'
                          : isActive
                            ? 'ring-2 ring-inset ring-[#232030]'
                            : ''
                      }`}
                      style={{ backgroundColor: rowBg }}
                    >
                      <div className="flex items-start gap-2.5 sm:items-center sm:gap-4">
                        {/* Distinct Left Status Indicator / Checkbox */}
                        <div className="relative flex shrink-0 items-center justify-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isDone}
                            aria-disabled={!canToggleBlock}
                            disabled={!canToggleBlock}
                            title={
                              block.autoMissed
                                ? `${block.title} was fully used up by an earlier adjustment`
                                : isAdjusted
                                  ? `${block.title} is Adjusted — tap to mark Done if unlocked`
                                  : isMissed
                                    ? `${block.title} is Missed`
                                    : canToggleBlock
                                      ? `Mark "${block.title}" as ${isDone ? 'incomplete' : 'complete'}`
                                      : `Locked until ${formatTime12(block.end)}`
                            }
                            aria-label={
                              block.autoMissed
                                ? `${block.title} missed because time was used up`
                                : canToggleBlock
                                  ? `Mark "${block.title}" as ${isDone ? 'incomplete' : 'complete'}`
                                  : `${block.title} is locked until ${formatTime12(block.end)}`
                            }
                            onClick={() => handleCheck(block, canToggleBlock)}
                            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                              canToggleBlock
                                ? 'cursor-pointer active:scale-95'
                                : 'cursor-not-allowed'
                            }`}
                          >
                            {isDone ? (
                              <span
                                className={`flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[#047857] bg-[#047857] text-white transition-colors ${
                                  showBurst ? 'animate-check-pop' : ''
                                }`}
                              >
                                <Check
                                  className="h-3.5 w-3.5"
                                  strokeWidth={3}
                                  aria-hidden="true"
                                />
                              </span>
                            ) : isAdjusted ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[#B45309] bg-[#D97706] text-white">
                                <PencilLine
                                  className="h-3.5 w-3.5"
                                  strokeWidth={2.5}
                                  aria-hidden="true"
                                />
                              </span>
                            ) : isMissed ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[#9F1239] bg-[#BE123C] text-white">
                                <XCircle
                                  className="h-3.5 w-3.5"
                                  strokeWidth={2.5}
                                  aria-hidden="true"
                                />
                              </span>
                            ) : isUnlocked ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[var(--border-key)] bg-white text-transparent transition-colors group-hover:border-[var(--ink)]">
                                <Check
                                  className="h-3.5 w-3.5"
                                  strokeWidth={3}
                                  aria-hidden="true"
                                />
                              </span>
                            ) : (
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-lg border-[1.5px]"
                                style={{
                                  borderColor: isActive
                                    ? '#555066'
                                    : 'var(--border-strong)',
                                  backgroundColor: isActive
                                    ? '#FFFFFF'
                                    : 'var(--surface-locked)',
                                  color: rowInk,
                                }}
                              >
                                <Lock
                                  className="h-3 w-3"
                                  strokeWidth={2.25}
                                  aria-hidden="true"
                                />
                              </span>
                            )}
                          </button>

                          {showBurst && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 left-1/2"
                            >
                              {CONFETTI_VECTORS.map((v, i) => (
                                <span
                                  key={i}
                                  className="confetti-dot absolute h-1.5 w-1.5 rounded-full"
                                  style={
                                    {
                                      backgroundColor: v.color,
                                      '--tx': v.tx,
                                      '--ty': v.ty,
                                    } as CSSProperties
                                  }
                                />
                              ))}
                            </span>
                          )}
                        </div>

                        {/* Task Name & Updated Times (NO descriptions) */}
                        <div className="min-w-0 flex-1 pt-1.5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:pt-0">
                          <div className="min-w-0 flex-1">
                            <div
                              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium sm:text-xs"
                              style={{ color: rowMuted }}
                            >
                              <span
                                className={`font-mono font-semibold tabular-nums ${
                                  block.autoMissed ? 'line-through opacity-70' : ''
                                }`}
                                style={{ color: rowInk }}
                              >
                                {block.autoMissed
                                  ? `${formatTime12(block.plannedStart)} – ${formatTime12(block.plannedEnd)}`
                                  : `${formatTime12(block.start)} – ${formatTime12(block.end)}`}
                              </span>
                              {!block.autoMissed && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">
                                    {formatDuration(block.durationMins)}
                                  </span>
                                </>
                              )}
                              {!block.autoMissed && timeChanged && (
                                <span className="font-mono text-[10px] font-semibold text-[#92400E] tabular-nums">
                                  (was {formatTime12(block.plannedStart)}–{formatTime12(block.plannedEnd)})
                                </span>
                              )}
                              <span aria-hidden="true">·</span>
                              <span
                                className="font-bold"
                                style={{ color: cat.text }}
                              >
                                {isDualGoal ? 'NEET + Boards' : cat.label}
                              </span>
                              {block.autoMissed && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-bold text-[#9F1239]">
                                    Missed · Used up
                                  </span>
                                </>
                              )}
                              {isActive && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono font-bold text-[#232030] tabular-nums">
                                    In progress ({formatCountdown(secondsLeftInActive)} left)
                                  </span>
                                </>
                              )}
                              {!isActive && !block.autoMissed && timeStatus === 'upcoming' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {isNext ? 'Up next · ' : ''}Unlocks {formatTime12(block.end)}
                                  </span>
                                </>
                              )}
                            </div>

                            <h4
                              className={`font-display mt-0.5 text-[15px] font-bold leading-snug break-words sm:text-base ${
                                isDone || isMissed
                                  ? 'line-through decoration-[var(--ink)]/45'
                                  : ''
                              }`}
                              style={{
                                color: isDone || isMissed ? rowMuted : rowInk,
                              }}
                            >
                              {block.title}
                            </h4>

                            {/* Compact Adjustment Tag (only when user logged an adjustment) */}
                            {isAdjusted && log && (
                              <button
                                type="button"
                                onClick={() => onOpenAdjust(block)}
                                className="mt-1.5 flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-[#D97706]/45 bg-[#FFF1D4] px-2.5 py-1 text-left text-[11px] font-semibold text-[#92400E] cursor-pointer hover:border-[#D97706]"
                              >
                                <span>
                                  Adjusted:{' '}
                                  <span className="font-mono tabular-nums">
                                    {formatTime12(block.start)}–{formatTime12(block.end)}
                                  </span>
                                </span>
                                {log.note && (
                                  <span className="font-medium text-[#7C3E00]">
                                    “{log.note}”
                                  </span>
                                )}
                              </button>
                            )}

                            {/* Quick per-block status actions + optional Custom edit/delete */}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={!canToggleBlock}
                                onClick={() => handleCheck(block, canToggleBlock)}
                                title={
                                  block.autoMissed
                                    ? 'Time used up by an earlier adjustment'
                                    : canToggleBlock
                                      ? `Mark "${block.title}" Done`
                                      : `Unlocks at ${formatTime12(block.end)}`
                                }
                                aria-pressed={isDone}
                                className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                  isDone
                                    ? 'border-[#047857] bg-[#047857] text-white cursor-pointer'
                                    : canToggleBlock
                                      ? 'border-[var(--border-strong)] bg-white text-[var(--ink)] cursor-pointer hover:border-[#047857] hover:text-[#047857]'
                                      : 'border-[var(--border-soft)] bg-[var(--surface-locked)] text-[var(--ink-muted)] cursor-not-allowed'
                                }`}
                              >
                                <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
                                <span>Done</span>
                              </button>

                              <button
                                type="button"
                                disabled={block.autoMissed}
                                onClick={() => onOpenAdjust(block)}
                                aria-pressed={isAdjusted}
                                title={
                                  block.autoMissed
                                    ? 'Undo or shorten the earlier adjustment to restore this task'
                                    : `Adjust "${block.title}"`
                                }
                                className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                  block.autoMissed
                                    ? 'border-[var(--border-soft)] bg-[var(--surface-locked)] text-[var(--ink-muted)] cursor-not-allowed'
                                    : isAdjusted
                                      ? 'border-[#B45309] bg-[#D97706] text-white cursor-pointer'
                                      : 'border-[var(--border-strong)] bg-white text-[var(--ink)] cursor-pointer hover:border-[#D97706] hover:text-[#92400E]'
                                }`}
                              >
                                <PencilLine className="h-3 w-3" aria-hidden="true" />
                                <span>Adjusted</span>
                              </button>

                              <button
                                type="button"
                                disabled={block.autoMissed}
                                onClick={() => onToggleMissed(block.id)}
                                aria-pressed={isMissed}
                                title={
                                  block.autoMissed
                                    ? 'Automatically marked Missed because its time was used up'
                                    : `Mark "${block.title}" Missed (moves no times)`
                                }
                                className={`inline-flex min-h-[28px] items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                                  isMissed
                                    ? 'border-[#9F1239] bg-[#BE123C] text-white cursor-pointer'
                                    : 'border-[var(--border-strong)] bg-white text-[var(--ink)] cursor-pointer hover:border-[#BE123C] hover:text-[#9F1239]'
                                } ${block.autoMissed ? 'cursor-not-allowed opacity-85' : ''}`}
                              >
                                <XCircle className="h-3 w-3" aria-hidden="true" />
                                <span>{block.autoMissed ? 'Used up' : 'Missed'}</span>
                              </button>

                              {isCustomMode && (
                                <div className="ml-auto flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => onEditCustomBlock(block)}
                                    aria-label={`Edit custom block ${block.title}`}
                                    title="Edit block"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-white text-[var(--ink-muted)] cursor-pointer hover:border-[var(--ink)] hover:text-[var(--ink)]"
                                  >
                                    <Pencil className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteCustomBlock(block.id)}
                                    aria-label={`Delete custom block ${block.title}`}
                                    title="Delete block"
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-white text-[#9F1239] cursor-pointer hover:border-[#BE123C] hover:bg-[#FFE7EE]"
                                  >
                                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Individual Prayer Checkbox */}
                          {block.goals.prayers &&
                            block.goals.prayers.length > 0 &&
                            !block.autoMissed && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-0 sm:shrink-0 sm:justify-end">
                                {block.goals.prayers.map((prayerId) => {
                                  const pDone =
                                    !isAdjusted &&
                                    !isMissed &&
                                    completedPrayers.includes(prayerId);
                                  const canTogglePrayer =
                                    isUnlocked || pDone;
                                  return (
                                    <button
                                      key={prayerId}
                                      type="button"
                                      disabled={!canTogglePrayer}
                                      title={
                                        canTogglePrayer
                                          ? `Toggle ${PRAYER_LABELS[prayerId]}`
                                          : `Unlocks at ${formatTime12(block.end)}`
                                      }
                                      onClick={() => {
                                        if (canTogglePrayer) {
                                          onTogglePrayer(prayerId);
                                        }
                                      }}
                                      aria-pressed={pDone}
                                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border-[1.5px] px-3 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ink)] sm:min-h-[32px] sm:px-2.5 sm:text-[11px] ${
                                        pDone
                                          ? 'border-[#232030] bg-[#7C3AED] text-white cursor-pointer'
                                          : canTogglePrayer
                                            ? 'border-[var(--border-key)] bg-white text-[#232030] cursor-pointer hover:border-[#232030]'
                                            : 'border-[var(--border-strong)] bg-[var(--surface-locked)] text-[var(--ink-muted)] cursor-not-allowed'
                                      }`}
                                    >
                                      {pDone ? (
                                        <Check
                                          className="h-3 w-3"
                                          strokeWidth={2.75}
                                          aria-hidden="true"
                                        />
                                      ) : canTogglePrayer ? (
                                        <Check
                                          className="h-3 w-3 opacity-35"
                                          strokeWidth={2.75}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Lock
                                          className="h-2.5 w-2.5"
                                          strokeWidth={2.25}
                                          aria-hidden="true"
                                        />
                                      )}
                                      {PRAYER_LABELS[prayerId]}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
