import {
  CaseId,
  CategoryId,
  PrayerItemId,
  RoutineBlock,
  TuitionCaseMeta,
  getOffsetFromRoutineStart,
} from '../data/schedule';

export type RoutineViewMode = CaseId | 'custom';
export type BlockLogStatus = 'done' | 'adjusted' | 'missed';

export interface BlockAdjustmentLog {
  status: BlockLogStatus;
  actualTitle?: string;
  actualStart?: string; // 24-hour "HH:MM"
  actualEnd?: string;   // 24-hour "HH:MM"
  durationShiftMins?: number;
  note?: string;
  updatedAt: string;
}

export interface DailyRecord {
  dateKey: string;
  previewSlotId: CaseId;
  previewMode: RoutineViewMode;
  confirmedSlotId: CaseId | null;
  completedBlockIds: string[];
  completedPrayers: PrayerItemId[];
  blockLogs: Record<string, BlockAdjustmentLog>;
  customBlocks: RoutineBlock[];
  scheduledNotificationIds: string[];
  updatedAt: string;
}

interface StoragePayload {
  dateKey: string;
  previewSlotId: CaseId;
  previewMode: RoutineViewMode;
  confirmedSlotId: CaseId | null;
  completedBlockIds: string[];
  completedPrayers: PrayerItemId[];
  blockLogs: Record<string, BlockAdjustmentLog>;
  customBlocks: RoutineBlock[];
  scheduledNotificationIds: string[];
  updatedAt: string;
}

const STORAGE_KEY = 'daybook_routine_tracker_v1';

const VALID_CATEGORIES = new Set<CategoryId>([
  'neet',
  'boards',
  'server',
  'prayer',
  'tuition',
  'break',
  'sleep',
]);

function isValidSlot(val: unknown): val is CaseId {
  return (
    val === 'caseA' || val === 'caseB' || val === 'caseC' || val === 'caseD'
  );
}

function isValidViewMode(val: unknown): val is RoutineViewMode {
  return val === 'custom' || isValidSlot(val);
}

function isValidTime(val: unknown): val is string {
  return typeof val === 'string' && /^\d{2}:\d{2}$/.test(val);
}

function sanitizeBlockLogs(
  raw: unknown
): Record<string, BlockAdjustmentLog> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, BlockAdjustmentLog> = {};
  for (const [id, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (e.status !== 'done' && e.status !== 'adjusted' && e.status !== 'missed') {
      continue;
    }
    result[id] = {
      status: e.status,
      actualTitle:
        typeof e.actualTitle === 'string' && e.actualTitle.trim()
          ? e.actualTitle.trim()
          : undefined,
      actualStart: isValidTime(e.actualStart) ? e.actualStart : undefined,
      actualEnd: isValidTime(e.actualEnd) ? e.actualEnd : undefined,
      durationShiftMins:
        typeof e.durationShiftMins === 'number' &&
        Number.isFinite(e.durationShiftMins)
          ? Math.round(e.durationShiftMins)
          : undefined,
      note:
        typeof e.note === 'string' && e.note.trim() ? e.note.trim() : undefined,
      updatedAt:
        typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString(),
    };
  }
  return result;
}

function sanitizeCustomBlocks(raw: unknown): RoutineBlock[] {
  if (!Array.isArray(raw)) return [];
  const list: RoutineBlock[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const b = item as Record<string, unknown>;
    if (
      typeof b.id !== 'string' ||
      !b.id.trim() ||
      typeof b.title !== 'string' ||
      !b.title.trim() ||
      !isValidTime(b.start) ||
      !isValidTime(b.end)
    ) {
      continue;
    }
    const section =
      b.section === 'morning' || b.section === 'day' || b.section === 'evening'
        ? b.section
        : 'day';
    const category: CategoryId =
      typeof b.category === 'string' &&
      VALID_CATEGORIES.has(b.category as CategoryId)
        ? (b.category as CategoryId)
        : 'break';
    const startOffset = getOffsetFromRoutineStart(b.start);
    let endOffset = getOffsetFromRoutineStart(b.end);
    if (endOffset <= startOffset) {
      endOffset += 1440;
    }
    const durationMins = endOffset - startOffset;
    const rawGoals =
      b.goals && typeof b.goals === 'object'
        ? (b.goals as RoutineBlock['goals'])
        : {};
    list.push({
      id: b.id.trim(),
      section,
      start: b.start,
      end: b.end,
      startOffset,
      durationMins,
      title: b.title.trim(),
      note:
        typeof b.note === 'string' && b.note.trim() ? b.note.trim() : undefined,
      category,
      goals: {
        neetMins: category === 'neet' ? durationMins : rawGoals.neetMins,
        boardsMins: category === 'boards' ? durationMins : rawGoals.boardsMins,
        serverMins: category === 'server' ? durationMins : rawGoals.serverMins,
        sleepMins: category === 'sleep' ? durationMins : rawGoals.sleepMins,
        prayers: Array.isArray(rawGoals.prayers) ? rawGoals.prayers : undefined,
      },
    });
  }
  return list.sort((a, b) => a.startOffset - b.startOffset);
}

export function buildCustomRoutineMeta(blocks: RoutineBlock[]): TuitionCaseMeta {
  const sorted = [...blocks].sort((a, b) => a.startOffset - b.startOffset);
  return {
    id: 'caseA',
    shortTime: 'Custom',
    timeRange: 'Custom / Off-Day',
    caseLabel: 'Custom',
    name: 'Custom / Off-Day',
    tagline: 'Day-only plan (master slots stay untouched)',
    accentBg: '#FEF3C7',
    accentFill: '#D97706',
    accentText: '#92400E',
    blocks: sorted,
  };
}

export function cloneBlocksForCustomDay(blocks: RoutineBlock[]): RoutineBlock[] {
  return blocks.map((b, idx) => ({
    ...b,
    id: `custom-${idx}-${b.id.replace(/^custom-\d+-/, '')}`,
    goals: {
      ...b.goals,
      prayers: b.goals.prayers ? [...b.goals.prayers] : undefined,
    },
  }));
}

export interface LoadDayRecordResult {
  record: DailyRecord;
  didRollover: boolean;
}

/**
 * Reads today's progress from localStorage using local YYYY-MM-DD key.
 * Automatically clears completed ticks, adjustment logs, custom blocks,
 * scheduled IDs, and confirmedSlotId if the saved date is from a previous day,
 * while keeping previewSlotId as a convenient default.
 */
export function loadDayRecordWithMeta(todayKey: string): LoadDayRecordResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        record: {
          dateKey: todayKey,
          previewSlotId: 'caseA',
          previewMode: 'caseA',
          confirmedSlotId: null,
          completedBlockIds: [],
          completedPrayers: [],
          blockLogs: {},
          customBlocks: [],
          scheduledNotificationIds: [],
          updatedAt: new Date().toISOString(),
        },
        didRollover: false,
      };
    }

    const parsed = JSON.parse(raw) as Partial<StoragePayload> & {
      slot?: unknown;
      lastSlot?: unknown;
      days?: Record<string, Partial<DailyRecord & { slot?: unknown }>>;
    };

    // Migrate gracefully if an older v1 { lastSlot, days } shape exists
    if (parsed.days && typeof parsed.days === 'object') {
      const todayEntry = parsed.days[todayKey];
      const fallbackSlot: CaseId = isValidSlot(parsed.lastSlot)
        ? parsed.lastSlot
        : 'caseA';
      if (todayEntry) {
        const entrySlot: CaseId = isValidSlot(todayEntry.previewSlotId)
          ? todayEntry.previewSlotId
          : isValidSlot(todayEntry.slot)
            ? todayEntry.slot
            : fallbackSlot;
        const record: DailyRecord = {
          dateKey: todayKey,
          previewSlotId: entrySlot,
          previewMode: isValidViewMode(todayEntry.previewMode)
            ? todayEntry.previewMode
            : entrySlot,
          confirmedSlotId: isValidSlot(todayEntry.confirmedSlotId)
            ? todayEntry.confirmedSlotId
            : null,
          completedBlockIds: Array.isArray(todayEntry.completedBlockIds)
            ? todayEntry.completedBlockIds
            : [],
          completedPrayers: Array.isArray(todayEntry.completedPrayers)
            ? todayEntry.completedPrayers
            : [],
          blockLogs: sanitizeBlockLogs(todayEntry.blockLogs),
          customBlocks: sanitizeCustomBlocks(todayEntry.customBlocks),
          scheduledNotificationIds: Array.isArray(
            todayEntry.scheduledNotificationIds
          )
            ? todayEntry.scheduledNotificationIds.filter(
                (id): id is string => typeof id === 'string'
              )
            : [],
          updatedAt: todayEntry.updatedAt ?? new Date().toISOString(),
        };
        saveDayRecord(record);
        return { record, didRollover: false };
      }
      const fresh: DailyRecord = {
        dateKey: todayKey,
        previewSlotId: fallbackSlot,
        previewMode: fallbackSlot,
        confirmedSlotId: null,
        completedBlockIds: [],
        completedPrayers: [],
        blockLogs: {},
        customBlocks: [],
        scheduledNotificationIds: [],
        updatedAt: new Date().toISOString(),
      };
      saveDayRecord(fresh);
      return { record: fresh, didRollover: true };
    }

    const fallbackPreview: CaseId = isValidSlot(parsed.previewSlotId)
      ? parsed.previewSlotId
      : isValidSlot(parsed.slot)
        ? parsed.slot
        : 'caseA';

    // Exact date match -> restore today's state
    if (parsed.dateKey === todayKey) {
      const confirmedSlotId: CaseId | null = isValidSlot(parsed.confirmedSlotId)
        ? parsed.confirmedSlotId
        : null;
      const previewMode: RoutineViewMode = isValidViewMode(parsed.previewMode)
        ? parsed.previewMode
        : fallbackPreview;
      return {
        record: {
          dateKey: todayKey,
          previewSlotId: fallbackPreview,
          previewMode,
          confirmedSlotId,
          completedBlockIds: Array.isArray(parsed.completedBlockIds)
            ? parsed.completedBlockIds
            : [],
          completedPrayers: Array.isArray(parsed.completedPrayers)
            ? parsed.completedPrayers
            : [],
          blockLogs: sanitizeBlockLogs(parsed.blockLogs),
          customBlocks: sanitizeCustomBlocks(parsed.customBlocks),
          scheduledNotificationIds: Array.isArray(
            parsed.scheduledNotificationIds
          )
            ? parsed.scheduledNotificationIds.filter(
                (id): id is string => typeof id === 'string'
              )
            : [],
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        },
        didRollover: false,
      };
    }

    // Past midnight (new local day) -> reset ticks, logs, custom blocks, confirmedSlotId & scheduledNotificationIds
    const freshRecord: DailyRecord = {
      dateKey: todayKey,
      previewSlotId: fallbackPreview,
      previewMode: fallbackPreview,
      confirmedSlotId: null,
      completedBlockIds: [],
      completedPrayers: [],
      blockLogs: {},
      customBlocks: [],
      scheduledNotificationIds: [],
      updatedAt: new Date().toISOString(),
    };
    saveDayRecord(freshRecord);
    return { record: freshRecord, didRollover: true };
  } catch {
    return {
      record: {
        dateKey: todayKey,
        previewSlotId: 'caseA',
        previewMode: 'caseA',
        confirmedSlotId: null,
        completedBlockIds: [],
        completedPrayers: [],
        blockLogs: {},
        customBlocks: [],
        scheduledNotificationIds: [],
        updatedAt: new Date().toISOString(),
      },
      didRollover: false,
    };
  }
}

export function loadDayRecord(todayKey: string): DailyRecord {
  return loadDayRecordWithMeta(todayKey).record;
}

export function saveDayRecord(record: DailyRecord): void {
  try {
    const payload: StoragePayload = {
      dateKey: record.dateKey,
      previewSlotId: record.previewSlotId,
      previewMode: record.previewMode,
      confirmedSlotId: record.confirmedSlotId,
      completedBlockIds: record.completedBlockIds,
      completedPrayers: record.completedPrayers,
      blockLogs: record.blockLogs,
      customBlocks: record.customBlocks,
      scheduledNotificationIds: record.scheduledNotificationIds,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage quota full or unavailable — fail quietly without breaking UI
  }
}
