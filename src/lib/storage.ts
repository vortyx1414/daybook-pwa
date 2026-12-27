import { CaseId, PrayerItemId } from '../data/schedule';

export interface DailyRecord {
  dateKey: string;
  previewSlotId: CaseId;
  confirmedSlotId: CaseId | null;
  completedBlockIds: string[];
  completedPrayers: PrayerItemId[];
  scheduledNotificationIds: string[];
  updatedAt: string;
}

interface StoragePayload {
  dateKey: string;
  previewSlotId: CaseId;
  confirmedSlotId: CaseId | null;
  completedBlockIds: string[];
  completedPrayers: PrayerItemId[];
  scheduledNotificationIds: string[];
  updatedAt: string;
}

const STORAGE_KEY = 'daybook_routine_tracker_v1';

function isValidSlot(val: unknown): val is CaseId {
  return (
    val === 'caseA' || val === 'caseB' || val === 'caseC' || val === 'caseD'
  );
}

export interface LoadDayRecordResult {
  record: DailyRecord;
  didRollover: boolean;
}

/**
 * Reads today's progress from localStorage using local YYYY-MM-DD key.
 * Automatically clears completed ticks AND confirmedSlotId if the saved date
 * is from a previous day, while keeping previewSlotId as a convenient default.
 */
export function loadDayRecordWithMeta(todayKey: string): LoadDayRecordResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        record: {
          dateKey: todayKey,
          previewSlotId: 'caseA',
          confirmedSlotId: null,
          completedBlockIds: [],
          completedPrayers: [],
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
          confirmedSlotId: isValidSlot(todayEntry.confirmedSlotId)
            ? todayEntry.confirmedSlotId
            : null,
          completedBlockIds: Array.isArray(todayEntry.completedBlockIds)
            ? todayEntry.completedBlockIds
            : [],
          completedPrayers: Array.isArray(todayEntry.completedPrayers)
            ? todayEntry.completedPrayers
            : [],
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
        confirmedSlotId: null,
        completedBlockIds: [],
        completedPrayers: [],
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

    // Exact date match -> restore today's preview slot, confirmed slot, ticks & scheduled IDs
    if (parsed.dateKey === todayKey) {
      const confirmedSlotId: CaseId | null = isValidSlot(parsed.confirmedSlotId)
        ? parsed.confirmedSlotId
        : null;
      return {
        record: {
          dateKey: todayKey,
          previewSlotId: fallbackPreview,
          confirmedSlotId,
          completedBlockIds: Array.isArray(parsed.completedBlockIds)
            ? parsed.completedBlockIds
            : [],
          completedPrayers: Array.isArray(parsed.completedPrayers)
            ? parsed.completedPrayers
            : [],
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

    // Past midnight (new local day) -> reset ticks, confirmedSlotId & scheduledNotificationIds
    const freshRecord: DailyRecord = {
      dateKey: todayKey,
      previewSlotId: fallbackPreview,
      confirmedSlotId: null,
      completedBlockIds: [],
      completedPrayers: [],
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
        confirmedSlotId: null,
        completedBlockIds: [],
        completedPrayers: [],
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
      confirmedSlotId: record.confirmedSlotId,
      completedBlockIds: record.completedBlockIds,
      completedPrayers: record.completedPrayers,
      scheduledNotificationIds: record.scheduledNotificationIds,
      updatedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage quota full or unavailable — fail quietly without breaking UI
  }
}
