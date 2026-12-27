export type CaseId = 'caseA' | 'caseB' | 'caseC' | 'caseD';

export type CategoryId =
  | 'neet'
  | 'boards'
  | 'server'
  | 'prayer'
  | 'tuition'
  | 'break'
  | 'sleep';

export type PrayerItemId =
  | 'fajr'
  | 'quran'
  | 'zuhr'
  | 'asr'
  | 'maghrib'
  | 'isha';

export interface RoutineBlock {
  id: string;
  section: 'morning' | 'day' | 'evening';
  /** Start time in 24-hour "HH:MM" format */
  start: string;
  /** End time in 24-hour "HH:MM" format */
  end: string;
  /** Start offset in minutes since 03:30 AM (0..1439) */
  startOffset: number;
  /** Duration in minutes */
  durationMins: number;
  title: string;
  note?: string;
  category: CategoryId;
  /** Minutes credited to daily goal categories */
  goals: {
    neetMins?: number;
    boardsMins?: number;
    serverMins?: number;
    sleepMins?: number;
    prayers?: PrayerItemId[];
  };
}

export interface TuitionCaseMeta {
  id: CaseId;
  shortTime: string;
  timeRange: string;
  caseLabel: string;
  name: string;
  tagline: string;
  accentBg: string;
  accentFill: string;
  accentText: string;
  blocks: RoutineBlock[];
}

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  softBg: string;
  fill: string;
  text: string;
  border: string;
  ribbon: string;
}

export const ROUTINE_START_MINUTE = 3 * 60 + 30; // 03:30 AM = 210 minutes after midnight

export const CATEGORY_META: Record<CategoryId, CategoryMeta> = {
  neet: {
    id: 'neet',
    label: 'NEET Focus',
    softBg: '#FFF1D4',
    fill: '#D97706',
    text: '#7C3E00',
    border: '#E5B254',
    ribbon: '#F6B138',
  },
  boards: {
    id: 'boards',
    label: 'Boards',
    softBg: '#E6F0FF',
    fill: '#2563EB',
    text: '#1E40AF',
    border: '#8AB4F8',
    ribbon: '#5C98F7',
  },
  server: {
    id: 'server',
    label: 'Server',
    softBg: '#DDF6EC',
    fill: '#059669',
    text: '#065F46',
    border: '#6ACBA3',
    ribbon: '#32C490',
  },
  prayer: {
    id: 'prayer',
    label: 'Prayers',
    softBg: '#F1EBFF',
    fill: '#7C3AED',
    text: '#5B21B6',
    border: '#B89AF7',
    ribbon: '#9D77F5',
  },
  tuition: {
    id: 'tuition',
    label: 'Tuition',
    softBg: '#FFE7EE',
    fill: '#E11D48',
    text: '#9F1239',
    border: '#F294A9',
    ribbon: '#F5627C',
  },
  break: {
    id: 'break',
    label: 'Meals & Break',
    softBg: '#F2F7DF',
    fill: '#65A30D',
    text: '#3F6212',
    border: '#B0D06E',
    ribbon: '#9BD43B',
  },
  sleep: {
    id: 'sleep',
    label: 'Sleep',
    softBg: '#E9EDF6',
    fill: '#475569',
    text: '#1E293B',
    border: '#9FB0C8',
    ribbon: '#7E8FA6',
  },
};

export const PRAYER_LABELS: Record<PrayerItemId, string> = {
  fajr: 'Fajr',
  quran: 'Quran (15m)',
  zuhr: 'Zuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

export const ALL_PRAYER_ITEMS: PrayerItemId[] = [
  'fajr',
  'quran',
  'zuhr',
  'asr',
  'maghrib',
  'isha',
];

export const DAILY_GOALS = {
  neetMins: 240, // 4 hrs
  boardsMins: 240, // 4 hrs
  serverMinMins: 180, // 3 hrs
  serverMaxMins: 240, // 4 hrs
  prayersCount: 5, // 5 prayers + Quran tracked separately
  sleepMins: 360, // 6 hrs
} as const;

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function getOffsetFromRoutineStart(hhmm: string): number {
  const mins = parseTimeToMinutes(hhmm);
  return (mins - ROUTINE_START_MINUTE + 1440) % 1440;
}

function makeBlock(
  id: string,
  section: 'morning' | 'day' | 'evening',
  start: string,
  end: string,
  title: string,
  category: CategoryId,
  goals: RoutineBlock['goals'],
  note?: string
): RoutineBlock {
  const startOffset = getOffsetFromRoutineStart(start);
  let endOffset = getOffsetFromRoutineStart(end);
  if (endOffset <= startOffset) {
    endOffset += 1440;
  }
  return {
    id,
    section,
    start,
    end,
    startOffset,
    durationMins: endOffset - startOffset,
    title,
    note,
    category,
    goals,
  };
}

export const MORNING_BLOCKS: RoutineBlock[] = [
  makeBlock(
    'morning-tahajjud',
    'morning',
    '03:30',
    '04:00',
    'Wake up, Tahajjud / Wudu, Morning Dua',
    'prayer',
    {},
    'Calm start before Fajr'
  ),
  makeBlock(
    'morning-fajr',
    'morning',
    '04:00',
    '04:30',
    'Fajr Prayer & 15 mins Quran Recitation',
    'prayer',
    { prayers: ['fajr', 'quran'] },
    'Counts toward Fajr & daily Quran'
  ),
  makeBlock(
    'morning-neet',
    'morning',
    '04:30',
    '08:30',
    'NEET Deep Focus — 4 Hours Self-Study',
    'neet',
    { neetMins: 240 },
    'Biology, Chemistry & Physics'
  ),
  makeBlock(
    'morning-breakfast-server',
    'morning',
    '08:30',
    '09:30',
    'Breakfast Prep & Eat, Morning Server Check',
    'server',
    { serverMins: 60 },
    'Includes 1 hr morning server check'
  ),
];

export const SLEEP_BLOCK: RoutineBlock = makeBlock(
  'sleep-rest',
  'evening',
  '21:30',
  '03:30',
  'Bedtime & Rest',
  'sleep',
  { sleepMins: 360 },
  '6 hrs deep sleep until 03:30 AM'
);

export const TUITION_CASES: Record<CaseId, TuitionCaseMeta> = {
  caseA: {
    id: 'caseA',
    shortTime: '10:00 AM',
    timeRange: '10:00 AM – 12:00 PM',
    caseLabel: 'Case A',
    name: 'Morning Tuition',
    tagline: 'Early class, wide open study afternoon',
    accentBg: '#FFE7EE',
    accentFill: '#F43F5E',
    accentText: '#BE123C',
    blocks: [
      ...MORNING_BLOCKS,
      makeBlock(
        'caseA-tuition',
        'day',
        '10:00',
        '12:00',
        "Tuition (Sir's Class)",
        'tuition',
        {},
        'Morning batch'
      ),
      makeBlock(
        'caseA-lunch',
        'day',
        '12:00',
        '12:30',
        'Lunch Prep & Eat',
        'break',
        {}
      ),
      makeBlock(
        'caseA-zuhr',
        'day',
        '12:30',
        '13:00',
        'Zuhr Prayer & Break',
        'prayer',
        { prayers: ['zuhr'] }
      ),
      makeBlock(
        'caseA-boards1',
        'day',
        '13:00',
        '15:00',
        'Boards Study (Block 1)',
        'boards',
        { boardsMins: 120 },
        '2 hrs focused session'
      ),
      makeBlock(
        'caseA-server1',
        'day',
        '15:00',
        '17:00',
        'Server Work + Asr Prayer',
        'server',
        { serverMins: 120, prayers: ['asr'] },
        '2 hrs server work'
      ),
      makeBlock(
        'caseA-boards2',
        'day',
        '17:00',
        '19:00',
        'Boards Study (Block 2)',
        'boards',
        { boardsMins: 120 },
        '2 hrs focused session'
      ),
      makeBlock(
        'caseA-maghrib-isha',
        'evening',
        '19:00',
        '20:30',
        'Maghrib, Dinner Prep, Isha Prayer',
        'prayer',
        { prayers: ['maghrib', 'isha'] }
      ),
      makeBlock(
        'caseA-server2',
        'evening',
        '20:30',
        '21:30',
        'Server Work & Wrap-up',
        'server',
        { serverMins: 60 },
        '1 hr closing session'
      ),
      SLEEP_BLOCK,
    ],
  },
  caseB: {
    id: 'caseB',
    shortTime: '11:30 AM',
    timeRange: '11:30 AM – 01:30 PM',
    caseLabel: 'Case B',
    name: 'Late Morning Tuition',
    tagline: 'Boards block first, midday class',
    accentBg: '#FFE7EE',
    accentFill: '#F43F5E',
    accentText: '#BE123C',
    blocks: [
      ...MORNING_BLOCKS,
      makeBlock(
        'caseB-boards1',
        'day',
        '09:30',
        '11:30',
        'Boards Study (Block 1)',
        'boards',
        { boardsMins: 120 },
        '2 hrs before class'
      ),
      makeBlock(
        'caseB-tuition',
        'day',
        '11:30',
        '13:30',
        "Tuition (Sir's Class)",
        'tuition',
        {},
        'Late morning batch'
      ),
      makeBlock(
        'caseB-zuhr-lunch',
        'day',
        '13:30',
        '14:00',
        'Zuhr Prayer & Quick Lunch',
        'prayer',
        { prayers: ['zuhr'] }
      ),
      makeBlock(
        'caseB-server1',
        'day',
        '14:00',
        '16:00',
        'Server Work + Asr Prayer',
        'server',
        { serverMins: 120, prayers: ['asr'] },
        '2 hrs server work'
      ),
      makeBlock(
        'caseB-boards2',
        'day',
        '16:00',
        '18:00',
        'Boards Study (Block 2)',
        'boards',
        { boardsMins: 120 },
        '2 hrs afternoon session'
      ),
      makeBlock(
        'caseB-maghrib-isha',
        'evening',
        '18:00',
        '19:30',
        'Maghrib, Dinner Prep & Isha',
        'prayer',
        { prayers: ['maghrib', 'isha'] }
      ),
      makeBlock(
        'caseB-server2',
        'evening',
        '19:30',
        '20:30',
        'Server Work',
        'server',
        { serverMins: 60 },
        '1 hr server work'
      ),
      makeBlock(
        'caseB-review',
        'evening',
        '20:30',
        '21:30',
        'Review & Pack Up',
        'break',
        {},
        'Reset desk for tomorrow'
      ),
      SLEEP_BLOCK,
    ],
  },
  caseC: {
    id: 'caseC',
    shortTime: '2:30 PM',
    timeRange: '02:30 PM – 04:30 PM',
    caseLabel: 'Case C',
    name: 'Afternoon Tuition',
    tagline: 'Strong morning output before class',
    accentBg: '#FFE7EE',
    accentFill: '#F43F5E',
    accentText: '#BE123C',
    blocks: [
      ...MORNING_BLOCKS,
      makeBlock(
        'caseC-boards1',
        'day',
        '09:30',
        '11:30',
        'Boards Study (Block 1)',
        'boards',
        { boardsMins: 120 },
        '2 hrs focused session'
      ),
      makeBlock(
        'caseC-server1',
        'day',
        '11:30',
        '13:30',
        'Server Work',
        'server',
        { serverMins: 120 },
        '2 hrs deep server block'
      ),
      makeBlock(
        'caseC-zuhr-lunch',
        'day',
        '13:30',
        '14:30',
        'Zuhr Prayer & Lunch Prep',
        'prayer',
        { prayers: ['zuhr'] }
      ),
      makeBlock(
        'caseC-tuition',
        'day',
        '14:30',
        '16:30',
        "Tuition (Sir's Class) + Asr Prayer",
        'tuition',
        { prayers: ['asr'] },
        'Afternoon batch'
      ),
      makeBlock(
        'caseC-boards2',
        'day',
        '16:30',
        '18:30',
        'Boards Study (Block 2)',
        'boards',
        { boardsMins: 120 },
        '2 hrs post-class session'
      ),
      makeBlock(
        'caseC-maghrib-isha',
        'evening',
        '18:30',
        '20:30',
        'Maghrib, Dinner, Isha Prayer',
        'prayer',
        { prayers: ['maghrib', 'isha'] }
      ),
      makeBlock(
        'caseC-server2',
        'evening',
        '20:30',
        '21:30',
        'Server Work & Review',
        'server',
        { serverMins: 60 },
        '1 hr wrap-up'
      ),
      SLEEP_BLOCK,
    ],
  },
  caseD: {
    id: 'caseD',
    shortTime: '5:30 PM',
    timeRange: '05:30 PM – 07:30 PM',
    caseLabel: 'Case D',
    name: 'Evening Tuition',
    tagline: 'Both Boards blocks done before class',
    accentBg: '#FFE7EE',
    accentFill: '#F43F5E',
    accentText: '#BE123C',
    blocks: [
      ...MORNING_BLOCKS,
      makeBlock(
        'caseD-boards1',
        'day',
        '09:30',
        '11:30',
        'Boards Study (Block 1)',
        'boards',
        { boardsMins: 120 },
        '2 hrs morning session'
      ),
      makeBlock(
        'caseD-server1',
        'day',
        '11:30',
        '13:30',
        'Server Work',
        'server',
        { serverMins: 120 },
        '2 hrs server block'
      ),
      makeBlock(
        'caseD-zuhr-lunch',
        'day',
        '13:30',
        '14:30',
        'Zuhr Prayer & Lunch',
        'prayer',
        { prayers: ['zuhr'] }
      ),
      makeBlock(
        'caseD-boards2',
        'day',
        '14:30',
        '16:30',
        'Boards Study (Block 2) + Asr',
        'boards',
        { boardsMins: 120, prayers: ['asr'] },
        '2 hrs afternoon session'
      ),
      makeBlock(
        'caseD-prep',
        'day',
        '16:30',
        '17:30',
        'Break / Pre-class Prep',
        'break',
        {},
        'Rest and pack for tuition'
      ),
      makeBlock(
        'caseD-tuition',
        'evening',
        '17:30',
        '19:30',
        "Tuition (Sir's Class) + Maghrib Prayer",
        'tuition',
        { prayers: ['maghrib'] },
        'Evening batch'
      ),
      makeBlock(
        'caseD-dinner-isha',
        'evening',
        '19:30',
        '20:30',
        'Dinner Prep & Isha Prayer',
        'prayer',
        { prayers: ['isha'] }
      ),
      makeBlock(
        'caseD-server2',
        'evening',
        '20:30',
        '21:30',
        'Server Work',
        'server',
        { serverMins: 60 },
        '1 hr night server check'
      ),
      SLEEP_BLOCK,
    ],
  },
};

export const CASE_ORDER: CaseId[] = ['caseA', 'caseB', 'caseC', 'caseD'];

export function formatTime12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h} hr${h > 1 ? 's' : ''}`;
  return `${h}h ${m}m`;
}

export function formatHoursDecimal(mins: number): string {
  const hrs = mins / 60;
  if (Number.isInteger(hrs)) return `${hrs}`;
  return hrs.toFixed(1);
}

export function formatLiveClock(date: Date): {
  time: string;
  period: string;
} {
  const h = date.getHours();
  const m = date.getMinutes();
  const s = date.getSeconds();
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return {
    time: `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
    period,
  };
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }
  if (m > 0) {
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  return `${s}s`;
}

/**
 * Returns YYYY-MM-DD in local device time (rolls over at 12:00 AM midnight).
 */
export function getRoutineDateKey(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/**
 * Milliseconds until the next local device midnight (with a small 100ms buffer).
 */
export function getMsUntilNextMidnight(date: Date): number {
  const nextMidnight = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + 1,
    0,
    0,
    0,
    100
  );
  return Math.max(1000, nextMidnight.getTime() - date.getTime());
}

export function formatFriendlyDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export function getRoutineSecondsNow(date: Date): number {
  const secsSinceMidnight =
    date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
  return (secsSinceMidnight - ROUTINE_START_MINUTE * 60 + 86400) % 86400;
}

export type BlockTimeStatus = 'completed_time' | 'active' | 'upcoming';

export function getBlockTimeStatus(
  block: RoutineBlock,
  routineSeconds: number
): BlockTimeStatus {
  const startSec = block.startOffset * 60;
  const endSec = startSec + block.durationMins * 60;
  if (routineSeconds >= endSec) return 'completed_time';
  if (routineSeconds >= startSec) return 'active';
  return 'upcoming';
}

export function isBlockTimeComplete(
  block: RoutineBlock,
  routineSeconds: number
): boolean {
  return getBlockTimeStatus(block, routineSeconds) === 'completed_time';
}

export interface LiveScheduleState {
  currentBlock: RoutineBlock | null;
  nextBlock: RoutineBlock | null;
  inBufferGap: boolean;
  bufferStart: string | null;
  bufferEnd: string | null;
  secondsLeft: number;
  progressPct: number;
  routineSeconds: number;
}

export function getLiveScheduleState(
  blocks: RoutineBlock[],
  now: Date
): LiveScheduleState {
  const routineSeconds = getRoutineSecondsNow(now);

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const startSec = b.startOffset * 60;
    const endSec = startSec + b.durationMins * 60;
    if (routineSeconds >= startSec && routineSeconds < endSec) {
      const elapsed = routineSeconds - startSec;
      const total = endSec - startSec;
      const nextBlock = blocks[(i + 1) % blocks.length];
      return {
        currentBlock: b,
        nextBlock,
        inBufferGap: false,
        bufferStart: null,
        bufferEnd: null,
        secondsLeft: total - elapsed,
        progressPct: Math.min(100, Math.max(0, (elapsed / total) * 100)),
        routineSeconds,
      };
    }
  }

  // Handle transition gap (e.g., Case A 09:30 AM – 10:00 AM before Tuition)
  for (let i = 0; i < blocks.length - 1; i++) {
    const prev = blocks[i];
    const next = blocks[i + 1];
    const prevEndSec = (prev.startOffset + prev.durationMins) * 60;
    const nextStartSec = next.startOffset * 60;
    if (routineSeconds >= prevEndSec && routineSeconds < nextStartSec) {
      const total = nextStartSec - prevEndSec;
      const elapsed = routineSeconds - prevEndSec;
      return {
        currentBlock: null,
        nextBlock: next,
        inBufferGap: true,
        bufferStart: prev.end,
        bufferEnd: next.start,
        secondsLeft: nextStartSec - routineSeconds,
        progressPct: Math.min(100, Math.max(0, (elapsed / total) * 100)),
        routineSeconds,
      };
    }
  }

  return {
    currentBlock: null,
    nextBlock: blocks[0] ?? null,
    inBufferGap: false,
    bufferStart: null,
    bufferEnd: null,
    secondsLeft: 0,
    progressPct: 0,
    routineSeconds,
  };
}

export interface DayGoalTotals {
  neetMins: number;
  boardsMins: number;
  serverMins: number;
  sleepMins: number;
  prayersDone: number;
  quranDone: boolean;
  blocksDone: number;
  totalBlocks: number;
}

export function calculateDayGoals(
  blocks: RoutineBlock[],
  completedBlockIds: string[],
  completedPrayers: PrayerItemId[]
): DayGoalTotals {
  const doneSet = new Set(completedBlockIds);
  const prayerSet = new Set(completedPrayers);

  let neetMins = 0;
  let boardsMins = 0;
  let serverMins = 0;
  let sleepMins = 0;
  let blocksDone = 0;

  for (const b of blocks) {
    if (doneSet.has(b.id)) {
      blocksDone += 1;
      neetMins += b.goals.neetMins ?? 0;
      boardsMins += b.goals.boardsMins ?? 0;
      serverMins += b.goals.serverMins ?? 0;
      sleepMins += b.goals.sleepMins ?? 0;
    }
  }

  const fivePrayers: PrayerItemId[] = ['fajr', 'zuhr', 'asr', 'maghrib', 'isha'];
  const prayersDone = fivePrayers.filter((p) => prayerSet.has(p)).length;
  const quranDone = prayerSet.has('quran');

  return {
    neetMins,
    boardsMins,
    serverMins,
    sleepMins,
    prayersDone,
    quranDone,
    blocksDone,
    totalBlocks: blocks.length,
  };
}
