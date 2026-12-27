import { CSSProperties, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import {
  CATEGORY_META,
  CategoryId,
  PRAYER_LABELS,
  PrayerItemId,
  TuitionCaseMeta,
  formatCountdown,
  formatDuration,
  formatTime12,
  getBlockTimeStatus,
} from '../data/schedule';

interface TimetableListProps {
  activeCase: TuitionCaseMeta;
  routineSeconds: number;
  activeBlockId: string | null;
  nextBlockId: string | null;
  secondsLeftInActive: number;
  completedBlockIds: string[];
  completedPrayers: PrayerItemId[];
  highlightedBlockId: string | null;
  onToggleBlock: (blockId: string) => void;
  onTogglePrayer: (prayer: PrayerItemId) => void;
}

const CONFETTI_VECTORS = [
  { tx: '-16px', ty: '-20px', color: '#F59E0B' },
  { tx: '2px', ty: '-24px', color: '#3B82F6' },
  { tx: '18px', ty: '-16px', color: '#10B981' },
  { tx: '20px', ty: '4px', color: '#F43F5E' },
  { tx: '-18px', ty: '5px', color: '#8B5CF6' },
];

const SECTION_LABELS: Record<
  'morning' | 'day' | 'evening',
  { title: string; subtitle: string }
> = {
  morning: {
    title: 'Morning',
    subtitle: 'Same every day',
  },
  day: {
    title: 'Day & Tuition',
    subtitle: 'Adjusted to selected slot',
  },
  evening: {
    title: 'Evening & Sleep',
    subtitle: 'Wind down for 6 hrs rest',
  },
};

export function TimetableList({
  activeCase,
  routineSeconds,
  activeBlockId,
  nextBlockId,
  secondsLeftInActive,
  completedBlockIds,
  completedPrayers,
  highlightedBlockId,
  onToggleBlock,
  onTogglePrayer,
}: TimetableListProps) {
  const [burstBlockId, setBurstBlockId] = useState<string | null>(null);

  const grouped = {
    morning: activeCase.blocks.filter((b) => b.section === 'morning'),
    day: activeCase.blocks.filter((b) => b.section === 'day'),
    evening: activeCase.blocks.filter((b) => b.section === 'evening'),
  };

  function handleCheck(blockId: string, canToggle: boolean) {
    if (!canToggle) return;
    const willBeDone = !completedBlockIds.includes(blockId);
    onToggleBlock(blockId);
    if (willBeDone) {
      setBurstBlockId(blockId);
      window.setTimeout(() => {
        setBurstBlockId((curr) => (curr === blockId ? null : curr));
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
          Unlocks after each block’s time ends
        </span>
      </div>

      {/* Clean bordered timetable sheet with strong section and row dividers */}
      <div className="card-frame overflow-hidden rounded-2xl bg-[var(--surface)]">
        {(['morning', 'day', 'evening'] as const).map((sectionKey, secIdx) => {
          const rows = grouped[sectionKey];
          if (rows.length === 0) return null;
          const info = SECTION_LABELS[sectionKey];
          const sectionDone = rows.filter((r) =>
            completedBlockIds.includes(r.id)
          ).length;

          return (
            <div
              key={sectionKey}
              className={
                secIdx > 0
                  ? 'border-t-[1.5px] border-[var(--border-strong)]'
                  : ''
              }
            >
              {/* Section Heading Band */}
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border-soft)] bg-[var(--paper-soft)] px-3.5 py-2.5 sm:px-5">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                    {info.title}
                  </h3>
                  <span className="text-xs font-medium text-[var(--ink-muted)]">
                    {info.subtitle}
                  </span>
                </div>
                <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap shrink-0">
                  {sectionDone}/{rows.length}
                </span>
              </div>

              {/* Case A natural transition buffer row */}
              {sectionKey === 'day' && activeCase.id === 'caseA' && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-soft)] bg-[var(--surface-done)] px-3.5 py-2 text-xs font-medium text-[var(--ink-muted)] sm:px-5">
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    09:30 AM – 10:00 AM
                  </span>
                  <span>30m buffer before Tuition</span>
                </div>
              )}

              {/* Rows */}
              <div className="divide-y divide-[var(--border-soft)]">
                {rows.map((block) => {
                  const cat = CATEGORY_META[block.category as CategoryId];
                  const isDone = completedBlockIds.includes(block.id);
                  const timeStatus = getBlockTimeStatus(block, routineSeconds);
                  const isUnlocked = timeStatus === 'completed_time';
                  const canToggleBlock = isUnlocked || isDone;
                  const isActive = activeBlockId === block.id;
                  const isNext = nextBlockId === block.id && !isActive;
                  const isHighlighted = highlightedBlockId === block.id;
                  const showBurst = burstBlockId === block.id;

                  const rowInk = isActive ? '#232030' : 'var(--ink)';
                  const rowMuted = isActive ? '#3C374A' : 'var(--ink-muted)';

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
                      style={{
                        backgroundColor: isActive
                          ? cat.softBg
                          : isDone
                          ? 'var(--surface-done)'
                          : 'var(--surface)',
                      }}
                    >
                      <div className="flex items-start gap-2.5 sm:items-center sm:gap-4">
                        {/* Crisp 44px Checkbox / Lock Hitbox */}
                        <div className="relative flex shrink-0 items-center justify-center">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isDone}
                            aria-disabled={!canToggleBlock}
                            disabled={!canToggleBlock}
                            title={
                              canToggleBlock
                                ? `Mark "${block.title}" as ${isDone ? 'incomplete' : 'complete'}`
                                : `Locked until ${formatTime12(block.end)}`
                            }
                            aria-label={
                              canToggleBlock
                                ? `Mark "${block.title}" as ${isDone ? 'incomplete' : 'complete'}`
                                : `${block.title} is locked until ${formatTime12(block.end)}`
                            }
                            onClick={() => handleCheck(block.id, canToggleBlock)}
                            className={`flex h-11 w-11 items-center justify-center rounded-xl transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] ${
                              canToggleBlock
                                ? 'cursor-pointer active:scale-95'
                                : 'cursor-not-allowed'
                            }`}
                          >
                            {isDone ? (
                              <span
                                className={`flex h-6 w-6 items-center justify-center rounded-lg border-2 border-[var(--ink)] bg-[var(--ink)] text-[var(--surface)] transition-colors ${
                                  showBurst ? 'animate-check-pop' : ''
                                }`}
                              >
                                <Check
                                  className="h-3.5 w-3.5"
                                  strokeWidth={3}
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

                        {/* Content + Optional Prayer Checkboxes */}
                        <div className="min-w-0 flex-1 pt-1.5 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:pt-0">
                          <div className="min-w-0 flex-1">
                            <div
                              className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium sm:text-xs"
                              style={{ color: rowMuted }}
                            >
                              <span
                                className="font-mono font-semibold tabular-nums"
                                style={{ color: rowInk }}
                              >
                                {formatTime12(block.start)} –{' '}
                                {formatTime12(block.end)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatDuration(block.durationMins)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className="font-bold"
                                style={{ color: cat.text }}
                              >
                                {cat.label}
                              </span>
                              {isActive && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono font-bold text-[#232030] tabular-nums">
                                    In progress ({formatCountdown(secondsLeftInActive)} left)
                                  </span>
                                </>
                              )}
                              {!isActive && timeStatus === 'upcoming' && (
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
                                isDone
                                  ? 'line-through decoration-[var(--ink)]/55'
                                  : ''
                              }`}
                              style={{
                                color: isDone ? rowMuted : rowInk,
                              }}
                            >
                              {block.title}
                            </h4>

                            {block.note && (
                              <p
                                className="mt-0.5 text-xs font-medium"
                                style={{ color: rowMuted }}
                              >
                                {block.note}
                              </p>
                            )}
                          </div>

                          {/* Touch-friendly individual prayer checkboxes */}
                          {block.goals.prayers &&
                            block.goals.prayers.length > 0 && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-0 sm:shrink-0 sm:justify-end">
                                {block.goals.prayers.map((prayerId) => {
                                  const pDone =
                                    completedPrayers.includes(prayerId);
                                  const canTogglePrayer = isUnlocked || pDone;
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
