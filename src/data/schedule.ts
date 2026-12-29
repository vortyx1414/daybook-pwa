export type CaseId = 'morning' | 'afternoon';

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
  | 'zuhr'
  | 'asr'
  | 'maghrib'
  | 'isha';

export interface RoutineBlock {
  id: string;
  section: 'morning' | 'day' | 'evening';
  /** Start time in 24-hour "HH:MM" format */
  start: string;
  /** End time in 24-hour "HH:MM" format ("00:00" represents 12:00 AM end of day) */
  end: string;
  /** Start offset in minutes since 12:00 AM midnight (0..1439) */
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

export interface AdjustmentLogInput {
  status: 'done' | 'adjusted' | 'missed';
  actualTitle?: string;
  actualStart?: string;
  actualEnd?: string;
  durationShiftMins?: number;
  note?: string;
  updatedAt?: string;
}

export interface EffectiveRoutineBlock extends RoutineBlock {
  plannedStart: string;
  plannedEnd: string;
  plannedDurationMins: number;
  plannedTitle: string;
  effectiveStatus: 'done' | 'adjusted' | 'missed' | 'unlogged';
  autoMissed: boolean;
  isCascaded: boolean;
  isAdjustedDirect: boolean;
  actualNote?: string;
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

/** 12:00 AM midnight starts and ends the day (0..1440 minutes). */
export const ROUTINE_START_MINUTE = 0;
export const DAY_END_MINUTE = 1440;

export const CATEGORY_META: Record<CategoryId, CategoryMeta> = {
  neet: {
    id: 'neet',
    label: 'NEET',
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
    label: 'Break',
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
  zuhr: 'Zuhr',
  asr: 'Asr',
  maghrib: 'Maghrib',
  isha: 'Isha',
};

export const ALL_PRAYER_ITEMS: PrayerItemId[] = [
  'fajr',
  'zuhr',
  'asr',
  'maghrib',
  'isha',
];

export const DAILY_GOALS = {
  neetMins: 285, // Study Block 1 (120) + Block 2 (75) + Block 6 (90) = 4h 45m
  boardsMins: 265, // Afternoon max: Block 3 (120) + Block 5 (55) + Block 6 (90) = 4h 25m
  serverMins: 120, // Night Sync = 2h
  prayersCount: 5,
  sleepMins: 75, // Nap = 1h 15m
} as const;

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

/**
 * Parses an end time in "HH:MM" format.
 * "00:00" and "24:00" represent 12:00 AM end of day (1440 minutes).
 */
export function parseEndMinutes(endHHMM: string, startMins = 0): number {
  const trimmed = endHHMM.trim();
  if (trimmed === '24:00') return DAY_END_MINUTE;
  const mins = parseTimeToMinutes(trimmed);
  if (mins === 0 && startMins >= 0) return DAY_END_MINUTE;
  return mins;
}

export function minutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(DAY_END_MINUTE, Math.round(totalMinutes)));
  if (clamped >= DAY_END_MINUTE) return '00:00';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getOffsetFromRoutineStart(hhmm: string): number {
  const mins = parseTimeToMinutes(hhmm);
  return Math.max(0, Math.min(DAY_END_MINUTE - 1, mins - ROUTINE_START_MINUTE));
}

function makeBlock(
  id: string,
  section: 'morning' | 'day' | 'evening',
  start: string,
  end: string,
  title: string,
  category: CategoryId,
  goals: RoutineBlock['goals']
): RoutineBlock {
  const startMins = Math.max(0, Math.min(DAY_END_MINUTE, parseTimeToMinutes(start)));
  const endMins = Math.max(
    startMins,
    Math.min(DAY_END_MINUTE, parseEndMinutes(end, startMins))
  );
  return {
    id,
    section,
    start,
    end: endMins === DAY_END_MINUTE ? '00:00' : end,
    startOffset: startMins,
    durationMins: endMins - startMins,
    title,
    category,
    goals,
  };
}

const SHARED_MORNING_BLOCKS: RoutineBlock[] = [
  makeBlock(
    'shared-fajr',
    'morning',
    '06:00',
    '06:15',
    'Fajr Jamaat',
    'prayer',
    { prayers: ['fajr'] }
  ),
  makeBlock(
    'shared-nap',
    'morning',
    '06:15',
    '07:30',
    'Nap',
    'sleep',
    { sleepMins: 75 }
  ),
  makeBlock(
    'shared-wakeup',
    'morning',
    '07:30',
    '07:45',
    'Wake Up',
    'break',
    {}
  ),
  makeBlock(
    'shared-study1',
    'morning',
    '07:45',
    '09:45',
    'Study Block 1',
    'neet',
    { neetMins: 120 }
  ),
  makeBlock(
    'shared-breakfast',
    'morning',
    '09:45',
    '10:15',
    'Breakfast',
    'break',
    {}
  ),
  makeBlock(
    'shared-study2',
    'morning',
    '10:15',
    '11:30',
    'Study Block 2',
    'neet',
    { neetMins: 75 }
  ),
];

const SHARED_ZUHR_LUNCH: RoutineBlock = makeBlock(
  'shared-zuhr-lunch',
  'day',
  '13:30',
  '14:30',
  'Zuhr + Lunch',
  'prayer',
  { prayers: ['zuhr'] }
);

const SHARED_EVENING_BLOCKS: RoutineBlock[] = [
  makeBlock(
    'shared-asr',
    'day',
    '16:15',
    '16:40',
    'Asr Break',
    'prayer',
    { prayers: ['asr'] }
  ),
  makeBlock(
    'shared-study5',
    'day',
    '16:40',
    '17:35',
    'Study Block 5',
    'boards',
    { boardsMins: 55 }
  ),
  makeBlock(
    'shared-maghrib',
    'evening',
    '17:35',
    '18:00',
    'Maghrib',
    'prayer',
    { prayers: ['maghrib'] }
  ),
  makeBlock(
    'shared-study6',
    'evening',
    '18:00',
    '19:30',
    'Study Block 6',
    'neet',
    // Counts toward BOTH NEET and Boards without double-counting total study hours
    { neetMins: 90, boardsMins: 90 }
  ),
  makeBlock(
    'shared-isha-dinner',
    'evening',
    '19:30',
    '20:40',
    'Isha + Dinner',
    'prayer',
    { prayers: ['isha'] }
  ),
  makeBlock(
    'shared-chill',
    'evening',
    '20:40',
    '22:00',
    'Pure Chill',
    'break',
    {}
  ),
  makeBlock(
    'shared-night-sync',
    'evening',
    '22:00',
    '00:00',
    'Night Sync',
    'server',
    { serverMins: 120 }
  ),
];

export const TUITION_CASES: Record<CaseId, TuitionCaseMeta> = {
  morning: {
    id: 'morning',
    shortTime: '11:30 AM',
    timeRange: '11:30 AM – 01:30 PM',
    caseLabel: 'Morning Tuition',
    name: 'Morning Tuition',
    tagline: 'Tuition at 11:30 AM, Study Block 4 at 2:30 PM',
    accentBg: '#FFE7EE',
    accentFill: '#F43F5E',
    accentText: '#BE123C',
    blocks: [
      ...SHARED_MORNING_BLOCKS,
      makeBlock(
        'morning-tuition',
        'day',
        '11:30',
        '13:30',
        'Tuition',
        'tuition',
        {}
      ),
      SHARED_ZUHR_LUNCH,
      makeBlock(
        'morning-study4',
        'day',
        '14:30',
        '16:15',
        'Study Block 4',
        'boards',
        { boardsMins: 105 }
      ),
      ...SHARED_EVENING_BLOCKS,
    ],
  },
  afternoon: {
    id: 'afternoon',
    shortTime: '2:30 PM',
    timeRange: '02:30 PM – 04:15 PM',
    caseLabel: 'Afternoon Tuition',
    name: 'Afternoon Tuition',
    tagline: 'Study Block 3 at 11:30 AM, Tuition at 2:30 PM',
    accentBg: '#FFE7EE',
    accentFill: '#F43F5E',
    accentText: '#BE123C',
    blocks: [
      ...SHARED_MORNING_BLOCKS,
      makeBlock(
        'afternoon-study3',
        'day',
        '11:30',
        '13:30',
        'Study Block 3',
        'boards',
        { boardsMins: 120 }
      ),
      SHARED_ZUHR_LUNCH,
      makeBlock(
        'afternoon-tuition',
        'day',
        '14:30',
        '16:15',
        'Tuition',
        'tuition',
        {}
      ),
      ...SHARED_EVENING_BLOCKS,
    ],
  },
};

export const CASE_ORDER: CaseId[] = ['morning', 'afternoon'];

function clampMins(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function scaleGoalsForDuration(
  goals: RoutineBlock['goals'],
  origDurationMins: number,
  newDurationMins: number
): RoutineBlock['goals'] {
  if (newDurationMins <= 0) {
    return {
      prayers: goals.prayers ? [...goals.prayers] : undefined,
    };
  }
  if (newDurationMins === origDurationMins) {
    return {
      ...goals,
      prayers: goals.prayers ? [...goals.prayers] : undefined,
    };
  }
  const hasNeet = (goals.neetMins ?? 0) > 0;
  const hasBoards = (goals.boardsMins ?? 0) > 0;
  const hasServer = (goals.serverMins ?? 0) > 0;
  const hasSleep = (goals.sleepMins ?? 0) > 0;
  return {
    neetMins: hasNeet ? newDurationMins : undefined,
    boardsMins: hasBoards ? newDurationMins : undefined,
    serverMins: hasServer ? newDurationMins : undefined,
    sleepMins: hasSleep ? newDurationMins : undefined,
    prayers: goals.prayers ? [...goals.prayers] : undefined,
  };
}

/**
 * Pure, deterministic cascading schedule resolver:
 * - No task is fixed.
 * - When a task's end time changes, the next task starts at that new end time
 *   and keeps its own original end time.
 * - If a task is fully used up (new start >= its end), it is marked Missed
 *   (autoMissed: true) and the remaining time carries forward to the next task(s).
 * - Tasks never overlap and never pass 12:00 AM (1440 mins).
 * - Manually marking a task Missed moves NO times.
 * - Editing or undoing any adjustment always recalculates from baseBlocks.
 */
export function resolveEffectiveSchedule(
  baseBlocks: RoutineBlock[],
  blockLogs: Record<string, AdjustmentLogInput>,
  completedBlockIds: string[] = []
): EffectiveRoutineBlock[] {
  const doneSet = new Set(completedBlockIds);
  const result: EffectiveRoutineBlock[] = [];
  let carryEndMins: number | null = null;

  for (const block of baseBlocks) {
    const plannedStartMins = clampMins(parseTimeToMinutes(block.start), 0, DAY_END_MINUTE);
    const plannedEndMins = clampMins(
      parseEndMinutes(block.end, plannedStartMins),
      plannedStartMins,
      DAY_END_MINUTE
    );
    const plannedDurationMins = Math.max(0, plannedEndMins - plannedStartMins);
    const log = blockLogs[block.id];

    const isDirectAdjusted = log?.status === 'adjusted';
    const isDirectMissed = log?.status === 'missed';

    let newStartMins = plannedStartMins;
    let isCascaded = false;

    if (carryEndMins !== null) {
      newStartMins = clampMins(carryEndMins, 0, DAY_END_MINUTE);
      isCascaded = newStartMins !== plannedStartMins;
    }

    if (isDirectMissed) {
      // Manual Missed moves NO times. Only a prior carry could consume it.
      if (carryEndMins !== null && newStartMins >= plannedEndMins) {
        result.push({
          ...block,
          start: minutesToHHMM(newStartMins),
          end: minutesToHHMM(newStartMins),
          startOffset: Math.min(DAY_END_MINUTE, newStartMins),
          durationMins: 0,
          goals: scaleGoalsForDuration(block.goals, plannedDurationMins, 0),
          plannedStart: block.start,
          plannedEnd: plannedEndMins === DAY_END_MINUTE ? '00:00' : block.end,
          plannedDurationMins,
          plannedTitle: block.title,
          effectiveStatus: 'missed',
          autoMissed: true,
          isCascaded: true,
          isAdjustedDirect: false,
          actualNote: log?.note,
        });
        // Keep carryEndMins moving forward to next task
        continue;
      }

      const finalEndMins = plannedEndMins;
      const finalDuration = Math.max(0, finalEndMins - newStartMins);
      carryEndMins = null;
      result.push({
        ...block,
        start: minutesToHHMM(newStartMins),
        end: finalEndMins === DAY_END_MINUTE ? '00:00' : minutesToHHMM(finalEndMins),
        startOffset: Math.min(DAY_END_MINUTE, newStartMins),
        durationMins: finalDuration,
        goals: scaleGoalsForDuration(block.goals, plannedDurationMins, finalDuration),
        plannedStart: block.start,
        plannedEnd: plannedEndMins === DAY_END_MINUTE ? '00:00' : block.end,
        plannedDurationMins,
        plannedTitle: block.title,
        effectiveStatus: 'missed',
        autoMissed: false,
        isCascaded,
        isAdjustedDirect: false,
        actualNote: log?.note,
      });
      continue;
    }

    if (isDirectAdjusted) {
      const hasCustomStart =
        typeof log.actualStart === 'string' && /^\d{2}:\d{2}$/.test(log.actualStart);
      const hasCustomEnd =
        typeof log.actualEnd === 'string' && /^\d{2}:\d{2}$/.test(log.actualEnd);

      if (hasCustomStart) {
        const parsedStart = clampMins(
          parseTimeToMinutes(log.actualStart!),
          0,
          DAY_END_MINUTE
        );
        // Never overlap previous carried end time
        newStartMins =
          carryEndMins !== null ? Math.max(carryEndMins, parsedStart) : parsedStart;
      }

      let newEndMins = plannedEndMins;
      if (hasCustomEnd) {
        const parsedEnd = clampMins(
          parseEndMinutes(log.actualEnd!, newStartMins),
          0,
          DAY_END_MINUTE
        );
        newEndMins = clampMins(parsedEnd, newStartMins, DAY_END_MINUTE);
      } else {
        newEndMins = clampMins(plannedEndMins, newStartMins, DAY_END_MINUTE);
      }

      // If a prior adjustment completely consumed this block and the user didn't extend its end
      if (carryEndMins !== null && !hasCustomEnd && newStartMins >= plannedEndMins) {
        result.push({
          ...block,
          start: minutesToHHMM(newStartMins),
          end: minutesToHHMM(newStartMins),
          startOffset: Math.min(DAY_END_MINUTE, newStartMins),
          durationMins: 0,
          title: log.actualTitle?.trim() || block.title,
          goals: scaleGoalsForDuration(block.goals, plannedDurationMins, 0),
          plannedStart: block.start,
          plannedEnd: plannedEndMins === DAY_END_MINUTE ? '00:00' : block.end,
          plannedDurationMins,
          plannedTitle: block.title,
          effectiveStatus: 'missed',
          autoMissed: true,
          isCascaded: true,
          isAdjustedDirect: true,
          actualNote: log.note,
        });
        continue;
      }

      const finalDuration = Math.max(0, newEndMins - newStartMins);
      // Ripple ONLY when this task's end time changed
      if (hasCustomEnd && newEndMins !== plannedEndMins) {
        carryEndMins = newEndMins;
      } else {
        carryEndMins = null;
      }

      result.push({
        ...block,
        start: minutesToHHMM(newStartMins),
        end: newEndMins === DAY_END_MINUTE ? '00:00' : minutesToHHMM(newEndMins),
        startOffset: Math.min(DAY_END_MINUTE, newStartMins),
        durationMins: finalDuration,
        title: log.actualTitle?.trim() || block.title,
        goals: scaleGoalsForDuration(block.goals, plannedDurationMins, finalDuration),
        plannedStart: block.start,
        plannedEnd: plannedEndMins === DAY_END_MINUTE ? '00:00' : block.end,
        plannedDurationMins,
        plannedTitle: block.title,
        effectiveStatus: 'adjusted',
        autoMissed: false,
        isCascaded,
        isAdjustedDirect: true,
        actualNote: log.note,
      });
      continue;
    }

    // Normal block (done or unlogged)
    if (carryEndMins !== null && newStartMins >= plannedEndMins) {
      // Fully used up by preceding adjustment -> auto-mark Missed & carry forward
      result.push({
        ...block,
        start: minutesToHHMM(newStartMins),
        end: minutesToHHMM(newStartMins),
        startOffset: Math.min(DAY_END_MINUTE, newStartMins),
        durationMins: 0,
        goals: scaleGoalsForDuration(block.goals, plannedDurationMins, 0),
        plannedStart: block.start,
        plannedEnd: plannedEndMins === DAY_END_MINUTE ? '00:00' : block.end,
        plannedDurationMins,
        plannedTitle: block.title,
        effectiveStatus: 'missed',
        autoMissed: true,
        isCascaded: true,
        isAdjustedDirect: false,
      });
      continue;
    }

    const finalEndMins = plannedEndMins;
    const finalDuration = Math.max(0, finalEndMins - newStartMins);
    carryEndMins = null;

    const isDone = log?.status === 'done' || doneSet.has(block.id);

    result.push({
      ...block,
      start: minutesToHHMM(newStartMins),
      end: finalEndMins === DAY_END_MINUTE ? '00:00' : minutesToHHMM(finalEndMins),
      startOffset: Math.min(DAY_END_MINUTE, newStartMins),
      durationMins: finalDuration,
      goals: scaleGoalsForDuration(block.goals, plannedDurationMins, finalDuration),
      plannedStart: block.start,
      plannedEnd: plannedEndMins === DAY_END_MINUTE ? '00:00' : block.end,
      plannedDurationMins,
      plannedTitle: block.title,
      effectiveStatus: isDone ? 'done' : 'unlogged',
      autoMissed: false,
      isCascaded,
      isAdjustedDirect: false,
    });
  }

  return result;
}

export function formatTime12(hhmm: string): string {
  if (hhmm === '24:00') return '12:00 AM';
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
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
  return date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds();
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
  // Skip zero-duration / auto-missed blocks when finding active or upcoming tasks
  const activeList = blocks.filter((b) => b.durationMins > 0);

  for (let i = 0; i < activeList.length; i++) {
    const b = activeList[i];
    const startSec = b.startOffset * 60;
    const endSec = startSec + b.durationMins * 60;
    if (routineSeconds >= startSec && routineSeconds < endSec) {
      const elapsed = routineSeconds - startSec;
      const total = endSec - startSec;
      const nextBlock = activeList[i + 1] ?? null;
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

  // Before the first block of the day (e.g., 12:00 AM – 06:00 AM)
  if (activeList.length > 0 && routineSeconds < activeList[0].startOffset * 60) {
    const first = activeList[0];
    const nextStartSec = first.startOffset * 60;
    return {
      currentBlock: null,
      nextBlock: first,
      inBufferGap: true,
      bufferStart: '00:00',
      bufferEnd: first.start,
      secondsLeft: nextStartSec - routineSeconds,
      progressPct:
        nextStartSec > 0
          ? Math.min(100, Math.max(0, (routineSeconds / nextStartSec) * 100))
          : 0,
      routineSeconds,
    };
  }

  // Between two blocks (gap created by adjustment or missed/removed block)
  for (let i = 0; i < activeList.length - 1; i++) {
    const prev = activeList[i];
    const next = activeList[i + 1];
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
        progressPct:
          total > 0 ? Math.min(100, Math.max(0, (elapsed / total) * 100)) : 0,
        routineSeconds,
      };
    }
  }

  return {
    currentBlock: null,
    nextBlock: null,
    inBufferGap: false,
    bufferStart: null,
    bufferEnd: null,
    secondsLeft: 0,
    progressPct: activeList.length > 0 ? 100 : 0,
    routineSeconds,
  };
}

export interface DayGoalTargets {
  neetMins: number;
  boardsMins: number;
  totalStudyMins: number;
  serverMins: number;
  sleepMins: number;
  prayersCount: number;
}

export interface DayGoalTotals {
  neetMins: number;
  boardsMins: number;
  /** Deduplicated total study minutes (Study Block 6 counted ONCE). */
  totalStudyMins: number;
  serverMins: number;
  sleepMins: number;
  prayersDone: number;
  blocksDone: number;
  totalBlocks: number;
}

export function calculateDayGoalTargets(blocks: RoutineBlock[]): DayGoalTargets {
  let neetMins = 0;
  let boardsMins = 0;
  let totalStudyMins = 0;
  let serverMins = 0;
  let sleepMins = 0;
  const prayerIds = new Set<PrayerItemId>();

  for (const b of blocks) {
    const bNeet = b.goals.neetMins ?? 0;
    const bBoards = b.goals.boardsMins ?? 0;
    neetMins += bNeet;
    boardsMins += bBoards;
    if (bNeet > 0 || bBoards > 0) {
      totalStudyMins += b.durationMins;
    }
    serverMins += b.goals.serverMins ?? 0;
    sleepMins += b.goals.sleepMins ?? 0;
    if (b.goals.prayers) {
      for (const p of b.goals.prayers) prayerIds.add(p);
    }
  }

  return {
    neetMins,
    boardsMins,
    totalStudyMins,
    serverMins,
    sleepMins,
    prayersCount: prayerIds.size || DAILY_GOALS.prayersCount,
  };
}

/**
 * Calculates daily goal progress.
 * - Adjusted and Missed blocks (manual OR auto-missed) NEVER count as done.
 * - Study Block 6 counts toward BOTH neetMins and boardsMins,
 *   while totalStudyMins counts its hours ONLY ONCE.
 */
export function calculateDayGoals(
  blocks: RoutineBlock[],
  completedBlockIds: string[],
  completedPrayers: PrayerItemId[],
  blockLogs: Record<string, AdjustmentLogInput> = {}
): DayGoalTotals {
  const doneSet = new Set(completedBlockIds);
  const prayerSet = new Set(completedPrayers);

  let neetMins = 0;
  let boardsMins = 0;
  let totalStudyMins = 0;
  let serverMins = 0;
  let sleepMins = 0;
  let blocksDone = 0;

  for (const b of blocks) {
    const logStatus = blockLogs[b.id]?.status;
    const autoMissed =
      'autoMissed' in b && Boolean((b as EffectiveRoutineBlock).autoMissed);
    if (logStatus === 'adjusted' || logStatus === 'missed' || autoMissed) {
      continue;
    }
    if (doneSet.has(b.id) || logStatus === 'done') {
      blocksDone += 1;
      const bNeet = b.goals.neetMins ?? 0;
      const bBoards = b.goals.boardsMins ?? 0;
      neetMins += bNeet;
      boardsMins += bBoards;
      // Count dual-goal study block (Study Block 6) ONCE in total study hours
      if (bNeet > 0 || bBoards > 0) {
        totalStudyMins += b.durationMins;
      }
      serverMins += b.goals.serverMins ?? 0;
      sleepMins += b.goals.sleepMins ?? 0;
    }
  }

  const prayersDone = ALL_PRAYER_ITEMS.filter((p) => prayerSet.has(p)).length;

  return {
    neetMins,
    boardsMins,
    totalStudyMins,
    serverMins,
    sleepMins,
    prayersDone,
    blocksDone,
    totalBlocks: blocks.length,
  };
}
