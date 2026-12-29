import {
  ClipboardList,
  Eye,
  MoonStar,
  RotateCcw,
  Settings,
  Sun,
} from 'lucide-react';

export type ReadingTone = 'day' | 'sun' | 'dim';

interface HeaderProps {
  dateLabel: string;
  tone: ReadingTone;
  onCycleTone: () => void;
  onOpenReport: () => void;
  onOpenReset: () => void;
  hasAnyProgress: boolean;
  onOpenSettings: () => void;
}

const TONE_META: Record<
  ReadingTone,
  { label: string; title: string; Icon: typeof Sun }
> = {
  day: {
    label: 'Day',
    title: 'Reading tone: Day (tap for Bright Sun high contrast)',
    Icon: Eye,
  },
  sun: {
    label: 'Sun',
    title: 'Reading tone: Bright Sun high contrast (tap for Dim Room)',
    Icon: Sun,
  },
  dim: {
    label: 'Dim',
    title: 'Reading tone: Dim Room warm parchment (tap for Day)',
    Icon: MoonStar,
  },
};

export function Header({
  dateLabel,
  tone,
  onCycleTone,
  onOpenReport,
  onOpenReset,
  hasAnyProgress,
  onOpenSettings,
}: HeaderProps) {
  const { label, title, Icon } = TONE_META[tone];

  return (
    <header className="sticky top-0 z-30 border-b-[1.5px] border-[var(--border-strong)] bg-[var(--paper)]/95 backdrop-blur-sm">
      <div className="safe-x mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 sm:h-16 sm:gap-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-baseline gap-3">
          <span className="font-display whitespace-nowrap shrink-0 text-xl font-extrabold tracking-tight text-[var(--ink)] sm:text-[22px]">
            Daybook
          </span>
          <span className="hidden truncate text-xs font-medium text-[var(--ink-muted)] md:inline">
            {dateLabel}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenReport}
            title="Open Daily Report (Planned vs Actual)"
            aria-label="Open Daily Report"
            className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:min-h-[42px] sm:px-3.5"
          >
            <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Daily Report</span>
            <span className="sm:hidden">Report</span>
          </button>

          <button
            type="button"
            onClick={onCycleTone}
            title={title}
            aria-label={title}
            className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:min-h-[42px] sm:px-3"
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Open settings"
            className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:min-h-[42px] sm:px-3"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenReset}
            disabled={!hasAnyProgress}
            aria-label="Reset Day"
            className="btn-tactile inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:min-h-[42px] sm:gap-2 sm:px-3.5"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset Day</span>
            <span className="sm:hidden">Reset</span>
          </button>
        </div>
      </div>
    </header>
  );
}
