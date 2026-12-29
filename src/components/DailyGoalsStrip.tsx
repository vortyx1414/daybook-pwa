import { Check } from 'lucide-react';
import {
  CATEGORY_META,
  DayGoalTargets,
  DayGoalTotals,
  formatDuration,
} from '../data/schedule';

interface DailyGoalsStripProps {
  totals: DayGoalTotals;
  targets: DayGoalTargets;
}

interface GoalTile {
  label: string;
  value: string;
  target: string;
  pct: number;
  done: boolean;
  color: string;
  softBg: string;
  textColor: string;
  sublabel: string;
  spanClass?: string;
}

export function DailyGoalsStrip({ totals, targets }: DailyGoalsStripProps) {
  const neetTarget = targets.neetMins || 1;
  const boardsTarget = targets.boardsMins || 1;
  const serverTarget = targets.serverMins || 1;
  const sleepTarget = targets.sleepMins || 1;
  const prayersTarget = targets.prayersCount || 5;

  const items: GoalTile[] = [
    {
      label: 'NEET',
      value: formatDuration(totals.neetMins),
      target: formatDuration(targets.neetMins),
      pct: targets.neetMins > 0 ? (totals.neetMins / neetTarget) * 100 : 0,
      done: targets.neetMins > 0 && totals.neetMins >= targets.neetMins,
      color: CATEGORY_META.neet.fill,
      softBg: CATEGORY_META.neet.softBg,
      textColor: CATEGORY_META.neet.text,
      sublabel: 'Blocks 1, 2 & 6',
    },
    {
      label: 'Boards',
      value: formatDuration(totals.boardsMins),
      target: formatDuration(targets.boardsMins),
      pct: targets.boardsMins > 0 ? (totals.boardsMins / boardsTarget) * 100 : 0,
      done: targets.boardsMins > 0 && totals.boardsMins >= targets.boardsMins,
      color: CATEGORY_META.boards.fill,
      softBg: CATEGORY_META.boards.softBg,
      textColor: CATEGORY_META.boards.text,
      sublabel: 'Blocks 3/4, 5 & 6',
    },
    {
      label: 'Night Sync',
      value: formatDuration(totals.serverMins),
      target: formatDuration(targets.serverMins),
      pct: targets.serverMins > 0 ? (totals.serverMins / serverTarget) * 100 : 0,
      done: targets.serverMins > 0 && totals.serverMins >= targets.serverMins,
      color: CATEGORY_META.server.fill,
      softBg: CATEGORY_META.server.softBg,
      textColor: CATEGORY_META.server.text,
      sublabel: totals.serverMins >= targets.serverMins && targets.serverMins > 0 ? 'Done' : '10:00 PM – 12:00 AM',
    },
    {
      label: 'Prayers',
      value: `${totals.prayersDone}/${prayersTarget}`,
      target: `${prayersTarget}`,
      pct: (totals.prayersDone / prayersTarget) * 100,
      done: totals.prayersDone >= prayersTarget,
      color: CATEGORY_META.prayer.fill,
      softBg: CATEGORY_META.prayer.softBg,
      textColor: CATEGORY_META.prayer.text,
      sublabel: totals.prayersDone >= prayersTarget ? 'All done' : 'Daily namaz',
    },
    {
      label: 'Nap',
      value: formatDuration(totals.sleepMins),
      target: formatDuration(targets.sleepMins),
      pct: targets.sleepMins > 0 ? (totals.sleepMins / sleepTarget) * 100 : 0,
      done: targets.sleepMins > 0 && totals.sleepMins >= targets.sleepMins,
      color: CATEGORY_META.sleep.fill,
      softBg: CATEGORY_META.sleep.softBg,
      textColor: CATEGORY_META.sleep.text,
      sublabel: totals.sleepMins >= targets.sleepMins && targets.sleepMins > 0 ? 'Done' : 'Rest',
      spanClass: 'col-span-2 sm:col-span-2 lg:col-span-1',
    },
  ];

  return (
    <section aria-label="Daily progress goals" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[var(--ink)]">
          Daily Goals
        </h2>
        <span className="font-mono text-xs font-medium text-[var(--ink-muted)] tabular-nums">
          Total study: {formatDuration(totals.totalStudyMins)} / {formatDuration(targets.totalStudyMins)}
        </span>
      </div>

      <div className="card-frame grid grid-cols-2 gap-[1px] overflow-hidden rounded-2xl bg-[var(--border-soft)] sm:grid-cols-3 lg:grid-cols-5">
        {items.map((item) => {
          const clamped = Math.min(100, Math.max(0, item.pct));
          return (
            <div
              key={item.label}
              className={`flex min-w-0 flex-col justify-between p-3.5 sm:p-4 ${
                item.spanClass ?? ''
              }`}
              style={{
                backgroundColor: item.done ? item.softBg : 'var(--surface)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="text-xs font-semibold"
                  style={{ color: item.done ? '#3C374A' : 'var(--ink-muted)' }}
                >
                  {item.label}
                </span>
                {item.done && (
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: item.color }}
                  >
                    <Check
                      className="h-3 w-3"
                      strokeWidth={3}
                      aria-hidden="true"
                    />
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums sm:mt-2.5">
                <span
                  className="font-display text-xl font-extrabold leading-none sm:text-2xl"
                  style={{ color: item.done ? item.textColor : 'var(--ink)' }}
                >
                  {item.value}
                </span>
                <span
                  className="text-[11px] font-medium sm:text-xs"
                  style={{ color: item.done ? '#3C374A' : 'var(--ink-muted)' }}
                >
                  / {item.target}
                </span>
              </div>

              <div className="relative mt-2.5 h-2.5 w-full overflow-hidden rounded-full border border-[var(--ink)]/30 bg-[var(--track)] sm:mt-3">
                <div
                  className="h-full rounded-full transition-[transform] duration-400 ease-out origin-left"
                  style={{
                    backgroundColor: item.color,
                    width: '100%',
                    transform: `scaleX(${clamped / 100})`,
                  }}
                />
              </div>

              <span
                className="mt-1.5 text-[11px] font-semibold"
                style={{ color: item.done ? item.textColor : 'var(--ink-muted)' }}
              >
                {item.sublabel}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
