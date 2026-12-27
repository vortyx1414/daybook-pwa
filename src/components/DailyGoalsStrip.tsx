import { Check } from 'lucide-react';
import {
  CATEGORY_META,
  DAILY_GOALS,
  DayGoalTotals,
  formatHoursDecimal,
} from '../data/schedule';

interface DailyGoalsStripProps {
  totals: DayGoalTotals;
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
  milestonePct?: number;
  spanClass?: string;
}

export function DailyGoalsStrip({ totals }: DailyGoalsStripProps) {
  const prayerTotal = 6;
  const prayerCount = totals.prayersDone + (totals.quranDone ? 1 : 0);

  const items: GoalTile[] = [
    {
      label: 'NEET',
      value: `${formatHoursDecimal(totals.neetMins)}h`,
      target: '4h',
      pct: (totals.neetMins / DAILY_GOALS.neetMins) * 100,
      done: totals.neetMins >= DAILY_GOALS.neetMins,
      color: CATEGORY_META.neet.fill,
      softBg: CATEGORY_META.neet.softBg,
      textColor: CATEGORY_META.neet.text,
      sublabel: totals.neetMins >= DAILY_GOALS.neetMins ? 'Done' : 'Self-study',
    },
    {
      label: 'Boards',
      value: `${formatHoursDecimal(totals.boardsMins)}h`,
      target: '4h',
      pct: (totals.boardsMins / DAILY_GOALS.boardsMins) * 100,
      done: totals.boardsMins >= DAILY_GOALS.boardsMins,
      color: CATEGORY_META.boards.fill,
      softBg: CATEGORY_META.boards.softBg,
      textColor: CATEGORY_META.boards.text,
      sublabel: totals.boardsMins >= DAILY_GOALS.boardsMins ? 'Done' : '2 blocks',
    },
    {
      label: 'Server',
      value: `${formatHoursDecimal(totals.serverMins)}h`,
      target: '3–4h',
      pct: (totals.serverMins / DAILY_GOALS.serverMaxMins) * 100,
      done: totals.serverMins >= DAILY_GOALS.serverMinMins,
      color: CATEGORY_META.server.fill,
      softBg: CATEGORY_META.server.softBg,
      textColor: CATEGORY_META.server.text,
      milestonePct: 75,
      sublabel:
        totals.serverMins >= DAILY_GOALS.serverMaxMins
          ? '4h hit'
          : totals.serverMins >= DAILY_GOALS.serverMinMins
          ? '3h target hit'
          : 'Min 3 hrs',
    },
    {
      label: 'Prayers',
      value: `${totals.prayersDone}/5`,
      target: totals.quranDone ? 'Quran ✓' : 'Quran',
      pct: (prayerCount / prayerTotal) * 100,
      done: prayerCount === prayerTotal,
      color: CATEGORY_META.prayer.fill,
      softBg: CATEGORY_META.prayer.softBg,
      textColor: CATEGORY_META.prayer.text,
      sublabel:
        prayerCount === prayerTotal
          ? 'All done'
          : `Quran ${totals.quranDone ? 'done' : 'pending'}`,
    },
    {
      label: 'Sleep',
      value: `${formatHoursDecimal(totals.sleepMins)}h`,
      target: '6h',
      pct: (totals.sleepMins / DAILY_GOALS.sleepMins) * 100,
      done: totals.sleepMins >= DAILY_GOALS.sleepMins,
      color: CATEGORY_META.sleep.fill,
      softBg: CATEGORY_META.sleep.softBg,
      textColor: CATEGORY_META.sleep.text,
      sublabel: totals.sleepMins >= DAILY_GOALS.sleepMins ? 'Done' : 'Rest',
      spanClass: 'col-span-2 sm:col-span-2 lg:col-span-1',
    },
  ];

  return (
    <section aria-label="Daily progress goals" className="space-y-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-bold text-[var(--ink)]">
          Daily Goals
        </h2>
        <span className="text-xs font-medium text-[var(--ink-muted)]">
          5 targets tracked automatically
        </span>
      </div>

      {/* gap-px on tone-aware divider background guarantees crisp borders in Day, Sun, and Dim */}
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
                {item.milestonePct !== undefined && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 bottom-0 w-[2px] bg-[var(--ink)]/60"
                    style={{ left: `${item.milestonePct}%` }}
                  />
                )}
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
