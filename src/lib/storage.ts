import {
  ALL_PRAYER_ITEMS,
  CaseId,
  CategoryId,
  DAY_END_MINUTE,
  EffectiveRoutineBlock,
  PrayerItemId,
  RoutineBlock,
  TuitionCaseMeta,
  parseEndMinutes,
  parseTimeToMinutes,
  resolveEffectiveSchedule,
} from '../data/schedule';

export type RoutineViewMode = CaseId | 'custom';
export type BlockLogStatus = 'done' | 'adjusted' | 'missed';

export interface BlockAdjustmentLog {
  status: BlockLogStatus;
  actualTitle?: string;
  actualStart?: string; // 24-hour "HH:MM"
  actualEnd?: string;   // 24-hour "HH:MM" ("00:00" = 12:00 AM end of day)
  durationShiftMins?: number;
  note?: string;
  updatedAt: string;
}

export interface DailyRecord {
  dateKey: string;
  previewSlotId: CaseId;
  previewMode: RoutineViewMode;
  confirmedSlotId: RoutineViewMode | null;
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
  confirmedSlotId: RoutineViewMode | null;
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

const VALID_PRAYERS = new Set<string>(ALL_PRAYER_ITEMS);

export function isValidSlot(val: unknown): val is CaseId {
  return val === 'morning' || val === 'afternoon';
}

export function isValidViewMode(val: unknown): val is RoutineViewMode {
  return val === 'custom' || isValidSlot(val);
}

/**
 * Safely migrates old 4-case IDs from existing localStorage/Firestore records
 * onto the two new cases ("morning" 11:30 AM and "afternoon" 2:30 PM).
 */
export function migrateLegacySlotId(val: unknown): CaseId | null {
  if (val === 'morning' || val === 'caseA' || val === 'caseB' || val === 'case_a' || val === 'case_b') {
    return 'morning';
  }
  if (val === 'afternoon' || val === 'caseC' || val === 'caseD' || val === 'case_c' || val === 'case_d') {
    return 'afternoon';
  }
  return null;
}

export function migrateLegacyViewMode(val: unknown): RoutineViewMode | null {
  if (val === 'custom') return 'custom';
  return migrateLegacySlotId(val);
}

export function sanitizePrayers(raw: unknown): PrayerItemId[] {
  if (!Array.isArray(raw)) return [];
  const out: PrayerItemId[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && VALID_PRAYERS.has(item) && !out.includes(item as PrayerItemId)) {
      out.push(item as PrayerItemId);
    }
  }
  return out;
}

function isValidTime(val: unknown): val is string {
  return typeof val === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(val);
}

export function sanitizeBlockLogs(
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

export function sanitizeCustomBlocks(raw: unknown): RoutineBlock[] {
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
    const startMins = Math.max(0, Math.min(DAY_END_MINUTE - 1, parseTimeToMinutes(b.start)));
    const endMins = Math.max(
      startMins,
      Math.min(DAY_END_MINUTE, parseEndMinutes(b.end, startMins))
    );
    const durationMins = endMins - startMins;
    const rawGoals =
      b.goals && typeof b.goals === 'object'
        ? (b.goals as RoutineBlock['goals'])
        : {};
    const sanitizedPrayers = sanitizePrayers(rawGoals.prayers);
    list.push({
      id: b.id.trim(),
      section,
      start: b.start,
      end: endMins === DAY_END_MINUTE ? '00:00' : b.end,
      startOffset: startMins,
      durationMins,
      title: b.title.trim(),
      category,
      goals: {
        neetMins:
          category === 'neet'
            ? durationMins
            : typeof rawGoals.neetMins === 'number' && rawGoals.neetMins > 0
              ? Math.min(durationMins, rawGoals.neetMins)
              : undefined,
        boardsMins:
          category === 'boards'
            ? durationMins
            : typeof rawGoals.boardsMins === 'number' && rawGoals.boardsMins > 0
              ? Math.min(durationMins, rawGoals.boardsMins)
              : undefined,
        serverMins:
          category === 'server'
            ? durationMins
            : typeof rawGoals.serverMins === 'number' && rawGoals.serverMins > 0
              ? Math.min(durationMins, rawGoals.serverMins)
              : undefined,
        sleepMins:
          category === 'sleep'
            ? durationMins
            : typeof rawGoals.sleepMins === 'number' && rawGoals.sleepMins > 0
              ? Math.min(durationMins, rawGoals.sleepMins)
              : undefined,
        prayers: sanitizedPrayers.length > 0 ? sanitizedPrayers : undefined,
      },
    });
  }
  return list.sort((a, b) => a.startOffset - b.startOffset);
}

export function buildCustomRoutineMeta(blocks: RoutineBlock[]): TuitionCaseMeta {
  const sorted = [...blocks].sort((a, b) => a.startOffset - b.startOffset);
  return {
    id: 'morning',
    shortTime: 'Custom',
    timeRange: 'Custom / Off-Day',
    caseLabel: 'Custom',
    name: 'Custom',
    tagline: 'Day-only plan',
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
    note: undefined,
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

function makeFreshRecord(todayKey: string, previewSlotId: CaseId = 'morning'): DailyRecord {
  return {
    dateKey: todayKey,
    previewSlotId,
    previewMode: previewSlotId,
    confirmedSlotId: null,
    completedBlockIds: [],
    completedPrayers: [],
    blockLogs: {},
    customBlocks: [],
    scheduledNotificationIds: [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Reads today's progress from localStorage using local YYYY-MM-DD key.
 * Automatically clears daily state if the saved date is from a previous day,
 * while keeping previewSlotId as a convenient default.
 * Safely migrates legacy 4-case IDs (caseA–caseD).
 */
export function loadDayRecordWithMeta(todayKey: string): LoadDayRecordResult {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        record: makeFreshRecord(todayKey),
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
      const fallbackSlot: CaseId = migrateLegacySlotId(parsed.lastSlot) ?? 'morning';
      if (todayEntry) {
        const entrySlot: CaseId =
          migrateLegacySlotId(todayEntry.previewSlotId) ??
          migrateLegacySlotId(todayEntry.slot) ??
          fallbackSlot;
        const record: DailyRecord = {
          dateKey: todayKey,
          previewSlotId: entrySlot,
          previewMode: migrateLegacyViewMode(todayEntry.previewMode) ?? entrySlot,
          confirmedSlotId: migrateLegacyViewMode(todayEntry.confirmedSlotId),
          completedBlockIds: Array.isArray(todayEntry.completedBlockIds)
            ? todayEntry.completedBlockIds.filter((id): id is string => typeof id === 'string')
            : [],
          completedPrayers: sanitizePrayers(todayEntry.completedPrayers),
          blockLogs: sanitizeBlockLogs(todayEntry.blockLogs),
          customBlocks: sanitizeCustomBlocks(todayEntry.customBlocks),
          scheduledNotificationIds: Array.isArray(todayEntry.scheduledNotificationIds)
            ? todayEntry.scheduledNotificationIds.filter((id): id is string => typeof id === 'string')
            : [],
          updatedAt: todayEntry.updatedAt ?? new Date().toISOString(),
        };
        saveDayRecord(record);
        return { record, didRollover: false };
      }
      const fresh = makeFreshRecord(todayKey, fallbackSlot);
      saveDayRecord(fresh);
      return { record: fresh, didRollover: true };
    }

    const fallbackPreview: CaseId =
      migrateLegacySlotId(parsed.previewSlotId) ??
      migrateLegacySlotId(parsed.slot) ??
      'morning';

    // Exact date match -> restore today's state
    if (parsed.dateKey === todayKey) {
      const confirmedSlotId = migrateLegacyViewMode(parsed.confirmedSlotId);
      const previewMode = migrateLegacyViewMode(parsed.previewMode) ?? fallbackPreview;
      return {
        record: {
          dateKey: todayKey,
          previewSlotId: fallbackPreview,
          previewMode,
          confirmedSlotId,
          completedBlockIds: Array.isArray(parsed.completedBlockIds)
            ? parsed.completedBlockIds.filter((id): id is string => typeof id === 'string')
            : [],
          completedPrayers: sanitizePrayers(parsed.completedPrayers),
          blockLogs: sanitizeBlockLogs(parsed.blockLogs),
          customBlocks: sanitizeCustomBlocks(parsed.customBlocks),
          scheduledNotificationIds: Array.isArray(parsed.scheduledNotificationIds)
            ? parsed.scheduledNotificationIds.filter((id): id is string => typeof id === 'string')
            : [],
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        },
        didRollover: false,
      };
    }

    // Past midnight (new local day) -> reset ticks, logs, custom blocks, confirmedSlotId & scheduledNotificationIds
    const freshRecord = makeFreshRecord(todayKey, fallbackPreview);
    saveDayRecord(freshRecord);
    return { record: freshRecord, didRollover: true };
  } catch {
    return {
      record: makeFreshRecord(todayKey),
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

const CUSTOM_TEMPLATES_KEY = 'daybook_custom_templates_v1';

export function loadCustomTemplates(): RoutineBlock[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_TEMPLATES_KEY);
    if (!raw) return [];
    return sanitizeCustomBlocks(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveCustomTemplates(blocks: RoutineBlock[]): void {
  try {
    window.localStorage.setItem(
      CUSTOM_TEMPLATES_KEY,
      JSON.stringify(sanitizeCustomBlocks(blocks))
    );
  } catch {
    // Ignore storage quota issues
  }
}

export interface SchedulableBlockPayload {
  id: string;
  title: string;
  start: string;
  end: string;
  category: CategoryId;
}

/**
 * Builds today's final schedulable block list for ANY routine (Morning, Afternoon, or Custom):
 * - Runs the cascading schedule resolver so updated times always match the UI.
 * - Excludes both manually Missed AND auto-Missed (fully used up) blocks.
 * - Excludes zero-duration blocks.
 * - Sorts ascending by updated start time.
 */
export function buildFinalSchedulableBlocks(
  mode: RoutineViewMode,
  baseSlotBlocks: RoutineBlock[],
  customBlocks: RoutineBlock[],
  blockLogs: Record<string, BlockAdjustmentLog>,
  preResolved?: EffectiveRoutineBlock[]
): SchedulableBlockPayload[] {
  const effective =
    preResolved ??
    resolveEffectiveSchedule(
      mode === 'custom' ? customBlocks : baseSlotBlocks,
      blockLogs
    );

  const result: Array<{ payload: SchedulableBlockPayload; offset: number }> = [];

  for (const block of effective) {
    if (block.effectiveStatus === 'missed' || block.autoMissed || block.durationMins <= 0) {
      continue;
    }

    result.push({
      offset: block.startOffset,
      payload: {
        id: block.id,
        title: block.title.trim(),
        start: block.start,
        end: block.end,
        category: block.category,
      },
    });
  }

  result.sort((a, b) => a.offset - b.offset);
  return result.map((entry) => entry.payload);
}

/**
 * Deterministic fingerprint for today's confirmed routine & final block list.
 * Used to detect when local or cross-device changes require rescheduling.
 */
export function computeScheduleFingerprint(
  dateKey: string,
  mode: RoutineViewMode | null,
  blocks: SchedulableBlockPayload[]
): string {
  if (!mode) return `${dateKey}|none`;
  const parts = blocks.map(
    (b) => `${b.id}~${b.start}~${b.end}~${b.category}~${b.title}`
  );
  return `${dateKey}|${mode}|${parts.join('||')}`;
}

export interface SyncedScheduleMeta {
  dateKey: string;
  fingerprint: string;
  syncedAt: string;
  scheduledCount: number;
  futureCount: number;
}

const SYNCED_SCHEDULE_META_KEY = 'daybook_notifications_synced_v1';

/**
 * Device-local record of the exact schedule fingerprint successfully synced
 * with OneSignal for THIS device's push subscription. Never stored in Firestore.
 */
export function loadSyncedScheduleMeta(todayKey: string): SyncedScheduleMeta | null {
  try {
    const raw = window.localStorage.getItem(SYNCED_SCHEDULE_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SyncedScheduleMeta>;
    if (
      parsed.dateKey !== todayKey ||
      typeof parsed.fingerprint !== 'string' ||
      !parsed.fingerprint
    ) {
      return null;
    }
    return {
      dateKey: parsed.dateKey,
      fingerprint: parsed.fingerprint,
      syncedAt:
        typeof parsed.syncedAt === 'string'
          ? parsed.syncedAt
          : new Date().toISOString(),
      scheduledCount:
        typeof parsed.scheduledCount === 'number' ? parsed.scheduledCount : 0,
      futureCount:
        typeof parsed.futureCount === 'number' ? parsed.futureCount : 0,
    };
  } catch {
    return null;
  }
}

export function saveSyncedScheduleMeta(meta: SyncedScheduleMeta | null): void {
  try {
    if (!meta) {
      window.localStorage.removeItem(SYNCED_SCHEDULE_META_KEY);
      return;
    }
    window.localStorage.setItem(SYNCED_SCHEDULE_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage issues
  }
}
