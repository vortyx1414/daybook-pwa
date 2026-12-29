import {
  CATEGORY_META,
  EffectiveRoutineBlock,
  formatDuration,
  formatTime12,
} from '../data/schedule';

interface DayRibbonProps {
  blocks: EffectiveRoutineBlock[];
  routineSeconds: number;
  activeBlockId: string | null;
  onJumpToBlock: (blockId: string) => void;
}

const TICK_LABELS = [
  { offsetMins: 0, label: '12:00 AM', mobileShow: true },
  { offsetMins: 360, label: '6:00 AM', mobileShow: false },
  { offsetMins: 720, label: '12:00 PM', mobileShow: true },
  { offsetMins: 1080, label: '6:00 PM', mobileShow: false },
  { offsetMins: 1440, label: '12:00 AM', mobileShow: true },
];

export function DayRibbon({
  blocks,
  routineSeconds,
  activeBlockId,
  onJumpToBlock,
}: DayRibbonProps) {
  const rawNowPct = Math.min(100, Math.max(0, (routineSeconds / 86400) * 100));
  const pillPct = Math.min(94, Math.max(6, rawNowPct));
  const visibleBlocks = blocks.filter((b) => b.durationMins > 0);

  return (
    <section aria-label="24-hour visual day map" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[var(--ink)]">
          Day Timeline
        </h2>
        <span className="text-xs font-medium text-[var(--ink-muted)]">
          Tap any block to jump to it
        </span>
      </div>

      <div className="card-frame rounded-2xl px-3.5 pt-5 pb-3.5 sm:px-5 sm:pt-6">
        <div className="relative pt-5">
          {/* "Now" pill positioned safely inside bounds */}
          <span
            aria-hidden="true"
            className="pointer-events-none font-mono absolute top-0 z-20 -translate-x-1/2 rounded bg-[var(--ink)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[var(--surface)] whitespace-nowrap"
            style={{ left: `${pillPct}%` }}
          >
            Now
          </span>

          {/* Exact vertical indicator needle */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-4 bottom-6 z-20 w-[2.5px] -translate-x-1/2 bg-[var(--ink)]"
            style={{ left: `${rawNowPct}%` }}
          />

          <div className="relative h-11 w-full overflow-hidden rounded-lg border-[1.5px] border-[var(--ink)]/55 bg-[var(--track)] sm:h-10">
            {visibleBlocks.map((block) => {
              const leftPct = (block.startOffset / 1440) * 100;
              const widthPct = (block.durationMins / 1440) * 100;
              const meta = CATEGORY_META[block.category];
              const isDone = block.effectiveStatus === 'done';
              const isAdjusted = block.effectiveStatus === 'adjusted';
              const isMissed = block.effectiveStatus === 'missed';
              const isActive = activeBlockId === block.id;

              const statusLabel = isDone
                ? ' · Done'
                : isAdjusted
                  ? ' · Adjusted'
                  : isMissed
                    ? ' · Missed'
                    : '';

              return (
                <button
                  key={block.id}
                  type="button"
                  onClick={() => onJumpToBlock(block.id)}
                  title={`${block.title} · ${formatTime12(block.start)} – ${formatTime12(block.end)} (${formatDuration(block.durationMins)})${statusLabel}`}
                  aria-label={`${block.title}, ${formatTime12(block.start)} to ${formatTime12(block.end)}${statusLabel}`}
                  className={`absolute top-0 bottom-0 cursor-pointer border-r border-white/85 transition-opacity hover:brightness-95 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--ink)] ${
                    isDone ? 'completed-hatch opacity-55' : ''
                  } ${isAdjusted ? 'ring-2 ring-inset ring-[#B45309]' : ''} ${
                    isMissed ? 'opacity-35 grayscale' : ''
                  } ${isActive ? 'z-10 ring-2 ring-inset ring-[var(--ink)]' : ''}`}
                  style={{
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    backgroundColor: isMissed ? '#BE123C' : meta.ribbon,
                  }}
                />
              );
            })}
          </div>

          {/* Time Axis Labels (12:00 AM to 12:00 AM) */}
          <div className="relative mt-2 h-4 w-full font-mono text-[10px] font-semibold text-[var(--ink-muted)] tabular-nums sm:text-[11px]">
            {TICK_LABELS.map((tick, idx) => {
              const pct = (tick.offsetMins / 1440) * 100;
              const alignClass =
                idx === 0
                  ? 'left-0'
                  : idx === TICK_LABELS.length - 1
                    ? 'right-0'
                    : '-translate-x-1/2';
              return (
                <span
                  key={`${tick.offsetMins}-${idx}`}
                  className={`absolute whitespace-nowrap ${alignClass} ${
                    tick.mobileShow ? '' : 'hidden sm:inline'
                  }`}
                  style={
                    idx === 0 || idx === TICK_LABELS.length - 1
                      ? undefined
                      : { left: `${pct}%` }
                  }
                >
                  {tick.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
