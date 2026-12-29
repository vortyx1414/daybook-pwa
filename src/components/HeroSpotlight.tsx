import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Clock,
  Heart,
  Lock,
  PencilLine,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_META,
  DayGoalTotals,
  EffectiveRoutineBlock,
  LiveScheduleState,
  TuitionCaseMeta,
  formatCountdown,
  formatDuration,
  formatLiveClock,
  formatTime12,
} from '../data/schedule';

const MASCOT_STUDY_URL =
  '/src/assets/images/mascot_buddy_study_1798345315971.jpg';
const MASCOT_SLEEP_URL =
  '/src/assets/images/mascot_buddy_sleep_1798345315990.jpg';

interface HeroSpotlightProps {
  now: Date;
  live: LiveScheduleState;
  activeCase: TuitionCaseMeta;
  totals: DayGoalTotals;
  effectiveBlocks: EffectiveRoutineBlock[];
  onToggleBlock: (blockId: string) => void;
  onJumpToBlock: (blockId: string) => void;
}

function getBuddyNote(
  isSleep: boolean,
  status: 'done' | 'adjusted' | 'missed' | 'unlogged',
  allDone: boolean
): string {
  if (allDone) return 'All done today!';
  if (status === 'adjusted') return 'Adjusted today';
  if (status === 'missed') return 'Marked missed';
  if (isSleep) return 'Sleep well & recharge';
  if (status === 'done') return 'Nice work, keep going!';
  return 'One step at a time';
}

export function HeroSpotlight({
  now,
  live,
  activeCase,
  totals,
  effectiveBlocks,
  onToggleBlock,
  onJumpToBlock,
}: HeroSpotlightProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const { time, period } = formatLiveClock(now);
  const current = live.currentBlock
    ? effectiveBlocks.find((b) => b.id === live.currentBlock?.id) ?? null
    : null;
  const cat = current ? CATEGORY_META[current.category] : CATEGORY_META.break;
  const currentStatus = current?.effectiveStatus ?? 'unlogged';
  const isCurrentDone = currentStatus === 'done';
  const isCurrentAdjusted = currentStatus === 'adjusted';
  const isCurrentMissed = currentStatus === 'missed';
  const isSleep = current?.category === 'sleep';
  const allDone =
    totals.totalBlocks > 0 && totals.blocksDone === totals.totalBlocks;
  const mascotSrc = isSleep ? MASCOT_SLEEP_URL : MASCOT_STUDY_URL;
  const buddyNote = getBuddyNote(isSleep, currentStatus, allDone);

  const isDualGoal =
    current &&
    (current.goals.neetMins ?? 0) > 0 &&
    (current.goals.boardsMins ?? 0) > 0;

  return (
    <section
      aria-label="Current active routine block"
      className="card-focus rounded-3xl p-4 sm:p-6 md:p-7"
      style={{ backgroundColor: current ? cat.softBg : '#F2F7DF' }}
    >
      {/* Top Row: Eyebrow + Live Clock */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b-[1.5px] border-[#232030]/20 pb-3.5 sm:pb-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#3C374A]">
          <Clock className="h-3.5 w-3.5 text-[#232030]" aria-hidden="true" />
          <span className="font-bold text-[#232030]">Right now</span>
          <span aria-hidden="true">·</span>
          <span className="font-bold" style={{ color: cat.text }}>
            {current ? (isDualGoal ? 'NEET + Boards' : cat.label) : live.inBufferGap ? 'Open gap' : 'Day ended'}
          </span>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline">
            {activeCase.name}
          </span>
        </div>

        <div className="font-mono flex items-baseline gap-1 rounded-xl border-[1.5px] border-[#232030]/40 bg-white px-2.5 py-1 text-[#232030] tabular-nums sm:px-3">
          <span className="text-sm font-semibold tracking-tight sm:text-lg">
            {time}
          </span>
          <span className="text-[10px] font-semibold text-[#3C374A] sm:text-[11px]">
            {period}
          </span>
        </div>
      </div>

      {/* Main Row: Mascot Buddy + Title + Action */}
      <div className="mt-4 flex flex-col gap-4 sm:mt-5 md:flex-row md:items-center md:justify-between md:gap-6">
        <div className="flex min-w-0 items-center gap-3.5 sm:gap-5">
          <div className="flex shrink-0 flex-col items-center">
            <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border-2 border-[#232030] bg-white shadow-[0_3px_0_rgba(35,32,48,0.14)] sm:h-24 sm:w-24">
              {!imgFailed ? (
                <img
                  src={mascotSrc}
                  alt={
                    isSleep
                      ? 'Sleepy study buddy cat mascot curled up with a heart and nightcap'
                      : 'Friendly study buddy cat mascot wearing glasses and holding a heart and notebook'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="animate-mascot-bob mascot-tone h-[92%] w-[92%] object-contain"
                />
              ) : (
                <Heart
                  className="h-9 w-9 text-[#F43F5E]"
                  fill="#F43F5E"
                  aria-hidden="true"
                />
              )}
            </div>
            <span className="mt-1.5 text-[10px] font-semibold text-[#3C374A] whitespace-nowrap sm:text-[11px]">
              {buddyNote}
            </span>
          </div>

          {/* Active Block Title & Updated Time (NO description) */}
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-xl font-extrabold leading-tight tracking-tight text-[#232030] break-words sm:text-2xl md:text-3xl [text-wrap:balance]">
              {current
                ? current.title
                : live.inBufferGap
                  ? 'Free time before next task'
                  : 'End of day'}
            </h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium text-[#3C374A] sm:text-sm">
              {current ? (
                <>
                  <span className="font-mono font-semibold text-[#232030] tabular-nums">
                    {formatTime12(current.start)} – {formatTime12(current.end)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {formatDuration(current.durationMins)}
                  </span>
                </>
              ) : live.inBufferGap && live.bufferStart && live.bufferEnd ? (
                <span className="font-mono font-semibold text-[#232030] tabular-nums">
                  {formatTime12(live.bufferStart)} – {formatTime12(live.bufferEnd)}
                </span>
              ) : (
                <span>Resets automatically at 12:00 AM</span>
              )}
            </p>
          </div>
        </div>

        {current && (
          <button
            type="button"
            disabled={!isCurrentDone}
            onClick={() => onToggleBlock(current.id)}
            title={
              isCurrentDone
                ? 'Unmark this block'
                : isCurrentAdjusted
                  ? 'Marked Adjusted'
                  : isCurrentMissed
                    ? 'Marked Missed'
                    : `Unlocks at ${formatTime12(current.end)}`
            }
            className={`inline-flex min-h-[46px] w-full shrink-0 items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-bold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#232030] md:w-auto md:min-w-[168px] ${
              isCurrentDone
                ? 'btn-tactile-active bg-[#047857] text-white cursor-pointer'
                : isCurrentAdjusted
                  ? 'border-[1.5px] border-[#B45309] bg-[#D97706] text-white cursor-not-allowed'
                  : isCurrentMissed
                    ? 'border-[1.5px] border-[#9F1239] bg-[#BE123C] text-white cursor-not-allowed'
                    : 'border-[1.5px] border-[#232030]/45 bg-white/85 text-[#232030] cursor-not-allowed'
            }`}
          >
            {isCurrentDone ? (
              <>
                <Check className="h-4 w-4" strokeWidth={2.75} aria-hidden="true" />
                <span>Done</span>
              </>
            ) : isCurrentAdjusted ? (
              <>
                <PencilLine className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                <span>Adjusted</span>
              </>
            ) : isCurrentMissed ? (
              <>
                <XCircle className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                <span>Missed</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                <span className="font-mono tabular-nums">
                  Unlocks {formatTime12(current.end)}
                </span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Live Progress Bar */}
      <div className="mt-5 sm:mt-6">
        <div className="mb-2 flex items-baseline justify-between gap-2 text-xs sm:text-sm">
          <span className="font-mono font-semibold text-[#232030] tabular-nums">
            {formatCountdown(live.secondsLeft)}{' '}
            <span className="font-sans font-medium text-[#3C374A]">left</span>
          </span>
          <span className="font-mono text-[11px] font-semibold text-[#3C374A] tabular-nums sm:text-xs">
            {Math.round(live.progressPct)}% elapsed
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={Math.round(live.progressPct)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Current block elapsed progress"
          className="h-3.5 w-full overflow-hidden rounded-full border-[1.5px] border-[#232030]/55 bg-white"
        >
          <div
            className="h-full rounded-full transition-[transform] duration-500 ease-out origin-left"
            style={{
              backgroundColor: current ? cat.fill : '#65A30D',
              width: '100%',
              transform: `scaleX(${Math.max(0.015, live.progressPct / 100)})`,
            }}
          />
        </div>
      </div>

      {/* Footer Row: Up Next + Overall Blocks Count */}
      <div className="mt-4 flex flex-col gap-2 border-t-[1.5px] border-[#232030]/20 pt-3.5 text-xs sm:mt-5 sm:flex-row sm:items-center sm:justify-between sm:pt-4 sm:text-sm">
        {live.nextBlock ? (
          <button
            type="button"
            onClick={() => onJumpToBlock(live.nextBlock!.id)}
            className="group flex min-h-[32px] min-w-0 items-center gap-2 text-left cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#232030]"
          >
            <span className="shrink-0 font-semibold text-[#3C374A]">
              Up next
            </span>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 text-[#3C374A] transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
            <span className="truncate font-bold text-[#232030] group-hover:underline underline-offset-4">
              {live.nextBlock.title}
            </span>
            <span className="font-mono shrink-0 text-[11px] font-semibold text-[#3C374A] tabular-nums sm:text-xs">
              {formatTime12(live.nextBlock.start)}
            </span>
          </button>
        ) : (
          <span className="text-xs font-medium text-[#3C374A]">
            No more tasks today
          </span>
        )}

        <span className="font-mono shrink-0 text-xs font-semibold text-[#232030] tabular-nums">
          {totals.blocksDone}/{totals.totalBlocks} done today
        </span>
      </div>
    </section>
  );
}
