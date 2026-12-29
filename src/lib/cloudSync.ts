import {
  onAuthStateChanged,
  signInWithCustomToken,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { type CaseId, type PrayerItemId, type RoutineBlock } from '../data/schedule';
import { type ReadingTone } from '../components/Header';
import {
  type BlockAdjustmentLog,
  type DailyRecord,
  type RoutineViewMode,
  migrateLegacySlotId,
  migrateLegacyViewMode,
  sanitizeBlockLogs,
  sanitizeCustomBlocks,
  sanitizePrayers,
} from './storage';
import { getFirebaseServices, isFirebaseConfigured } from './firebase';

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BATCH_DELETE = 400;

export interface CloudUserSettings {
  tone: ReadingTone;
  alertsEnabled: boolean;
  alertsConfirmed: boolean;
}

export interface CloudBaseTimings {
  defaultPreviewSlotId: CaseId;
}

export interface CloudUserDoc {
  settings: CloudUserSettings;
  baseTimings: CloudBaseTimings;
  customTemplates: RoutineBlock[];
  schemaVersion: 1;
  updatedAt: string;
}

/**
 * Daily document stored at apps/followroutine/users/{uid}/days/{dateKey}.
 * OneSignal scheduledNotificationIds are intentionally excluded so they remain
 * device-local in localStorage.
 */
export interface CloudDayDoc {
  dateKey: string;
  previewSlotId: CaseId;
  previewMode: RoutineViewMode;
  confirmedSlotId: RoutineViewMode | null;
  completedBlockIds: string[];
  completedPrayers: PrayerItemId[];
  blockLogs: Record<string, BlockAdjustmentLog>;
  customBlocks: RoutineBlock[];
  updatedAt: string;
}

export interface LocalSnapshotForCloud {
  record: DailyRecord;
  settings: CloudUserSettings;
  customTemplates: RoutineBlock[];
}

export interface CloudHydrationResult {
  userDoc: CloudUserDoc;
  dayDoc: CloudDayDoc | null;
  migratedLocalUser: boolean;
  migratedLocalDay: boolean;
}

function getUserDocRef(uid: string) {
  const services = getFirebaseServices();
  if (!services) return null;
  return doc(services.db, 'apps', 'followroutine', 'users', uid);
}

function getDaysCollectionRef(uid: string) {
  const services = getFirebaseServices();
  if (!services) return null;
  return collection(services.db, 'apps', 'followroutine', 'users', uid, 'days');
}

function getDayDocRef(uid: string, dateKey: string) {
  const services = getFirebaseServices();
  if (!services) return null;
  return doc(services.db, 'apps', 'followroutine', 'users', uid, 'days', dateKey);
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeTone(val: unknown): ReadingTone {
  return val === 'day' || val === 'sun' || val === 'dim' ? val : 'day';
}

function sanitizeCloudUserDoc(
  raw: Record<string, unknown> | undefined,
  fallback: CloudUserDoc
): CloudUserDoc {
  if (!raw) return fallback;
  const rawSettings =
    raw.settings && typeof raw.settings === 'object'
      ? (raw.settings as Record<string, unknown>)
      : {};
  const rawBase =
    raw.baseTimings && typeof raw.baseTimings === 'object'
      ? (raw.baseTimings as Record<string, unknown>)
      : {};
  return {
    settings: {
      tone: sanitizeTone(rawSettings.tone ?? fallback.settings.tone),
      alertsEnabled:
        typeof rawSettings.alertsEnabled === 'boolean'
          ? rawSettings.alertsEnabled
          : fallback.settings.alertsEnabled,
      alertsConfirmed:
        typeof rawSettings.alertsConfirmed === 'boolean'
          ? rawSettings.alertsConfirmed
          : fallback.settings.alertsConfirmed,
    },
    baseTimings: {
      defaultPreviewSlotId:
        migrateLegacySlotId(rawBase.defaultPreviewSlotId) ??
        fallback.baseTimings.defaultPreviewSlotId,
    },
    customTemplates: Array.isArray(raw.customTemplates)
      ? sanitizeCustomBlocks(raw.customTemplates)
      : fallback.customTemplates,
    schemaVersion: 1,
    updatedAt:
      typeof raw.updatedAt === 'string' ? raw.updatedAt : fallback.updatedAt,
  };
}

function sanitizeCloudDayDoc(
  raw: Record<string, unknown> | undefined,
  expectedDateKey: string
): CloudDayDoc | null {
  if (!raw) return null;
  const previewSlotId: CaseId =
    migrateLegacySlotId(raw.previewSlotId) ?? 'morning';
  const previewMode: RoutineViewMode =
    migrateLegacyViewMode(raw.previewMode) ?? previewSlotId;
  const confirmedSlotId: RoutineViewMode | null = migrateLegacyViewMode(
    raw.confirmedSlotId
  );
  return {
    dateKey: expectedDateKey,
    previewSlotId,
    previewMode,
    confirmedSlotId,
    completedBlockIds: Array.isArray(raw.completedBlockIds)
      ? raw.completedBlockIds.filter((id): id is string => typeof id === 'string')
      : [],
    completedPrayers: sanitizePrayers(raw.completedPrayers),
    blockLogs: sanitizeBlockLogs(raw.blockLogs),
    customBlocks: sanitizeCustomBlocks(raw.customBlocks),
    updatedAt:
      typeof raw.updatedAt === 'string'
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

export function buildCloudUserDoc(input: {
  settings: CloudUserSettings;
  defaultPreviewSlotId: CaseId;
  customTemplates: RoutineBlock[];
  updatedAt?: string;
}): CloudUserDoc {
  return stripUndefinedDeep({
    settings: {
      tone: sanitizeTone(input.settings.tone),
      alertsEnabled: Boolean(input.settings.alertsEnabled),
      alertsConfirmed: Boolean(input.settings.alertsConfirmed),
    },
    baseTimings: {
      defaultPreviewSlotId:
        migrateLegacySlotId(input.defaultPreviewSlotId) ?? 'morning',
    },
    customTemplates: sanitizeCustomBlocks(input.customTemplates),
    schemaVersion: 1 as const,
    updatedAt: input.updatedAt ?? new Date().toISOString(),
  });
}

export function buildCloudDayDoc(record: DailyRecord): CloudDayDoc {
  return stripUndefinedDeep({
    dateKey: record.dateKey,
    previewSlotId: record.previewSlotId,
    previewMode: record.previewMode,
    confirmedSlotId: record.confirmedSlotId,
    completedBlockIds: record.completedBlockIds,
    completedPrayers: sanitizePrayers(record.completedPrayers),
    blockLogs: sanitizeBlockLogs(record.blockLogs),
    customBlocks: sanitizeCustomBlocks(record.customBlocks),
    updatedAt: record.updatedAt || new Date().toISOString(),
  });
}

function hasLocalDailyActivity(record: DailyRecord): boolean {
  return (
    record.confirmedSlotId !== null ||
    record.completedBlockIds.length > 0 ||
    record.completedPrayers.length > 0 ||
    Object.keys(record.blockLogs).length > 0 ||
    record.customBlocks.length > 0
  );
}

export function subscribeAuthUser(
  callback: (user: User | null) => void
): Unsubscribe {
  const services = getFirebaseServices();
  if (!services) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(services.auth, callback);
}

export async function signInWithRoomCode(
  roomCode: string
): Promise<{ ok: true; uid: string } | { ok: false; error: string }> {
  const services = getFirebaseServices();
  if (!services || !isFirebaseConfigured()) {
    return {
      ok: false,
      error: 'Firebase web config env vars are not set yet.',
    };
  }

  const trimmed = roomCode.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter your room code first.' };
  }

  let response: Response;
  try {
    response = await fetch('/.netlify/functions/room-auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: trimmed }),
    });
  } catch {
    return {
      ok: false,
      error: 'Could not reach the sign-in server. Check your connection.',
    };
  }

  let payload: { ok?: unknown; token?: unknown; uid?: unknown; error?: unknown } =
    {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return {
      ok: false,
      error: `Unexpected server response (HTTP ${response.status}).`,
    };
  }

  if (!response.ok || payload.ok !== true || typeof payload.token !== 'string') {
    return {
      ok: false,
      error:
        typeof payload.error === 'string' && payload.error.trim()
          ? payload.error.trim()
          : 'Invalid room code.',
    };
  }

  try {
    const credential = await signInWithCustomToken(services.auth, payload.token);
    return { ok: true, uid: credential.user.uid };
  } catch {
    return {
      ok: false,
      error: 'Firebase rejected the sign-in token. Check project configuration.',
    };
  }
}

export async function signOutCloud(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  await firebaseSignOut(services.auth);
}

export async function saveCloudUserDoc(
  uid: string,
  userDoc: CloudUserDoc
): Promise<void> {
  const ref = getUserDocRef(uid);
  if (!ref) return;
  await setDoc(ref, stripUndefinedDeep(userDoc), { merge: true });
}

export async function saveCloudDayDoc(
  uid: string,
  dayDoc: CloudDayDoc
): Promise<void> {
  const ref = getDayDocRef(uid, dayDoc.dateKey);
  if (!ref) return;
  await setDoc(ref, stripUndefinedDeep(dayDoc));
}

/**
 * First-login / initial hydration:
 * - If apps/followroutine/users/{uid} does not exist yet, copies existing local
 *   settings, base timings, and custom templates up to Firestore.
 * - If days/{todayKey} does not exist yet and either cloud was empty or local
 *   has today's progress, copies today's local record (excluding OneSignal IDs).
 * - Otherwise hydrates from cloud. Never overwrites cloud data with empty local data.
 */
export async function hydrateOrSeedUserCloud(
  uid: string,
  local: LocalSnapshotForCloud
): Promise<CloudHydrationResult> {
  const userRef = getUserDocRef(uid);
  const dayRef = getDayDocRef(uid, local.record.dateKey);
  if (!userRef || !dayRef) {
    throw new Error('Firebase is not configured.');
  }

  const [userSnap, daySnap] = await Promise.all([getDoc(userRef), getDoc(dayRef)]);

  const localUserDoc = buildCloudUserDoc({
    settings: local.settings,
    defaultPreviewSlotId: local.record.previewSlotId,
    customTemplates:
      local.customTemplates.length > 0
        ? local.customTemplates
        : local.record.customBlocks,
  });

  let userDoc: CloudUserDoc;
  let migratedLocalUser = false;

  if (!userSnap.exists()) {
    await setDoc(userRef, stripUndefinedDeep(localUserDoc));
    userDoc = localUserDoc;
    migratedLocalUser = true;
  } else {
    userDoc = sanitizeCloudUserDoc(
      userSnap.data() as Record<string, unknown>,
      localUserDoc
    );
  }

  let dayDoc: CloudDayDoc | null = null;
  let migratedLocalDay = false;

  if (!daySnap.exists()) {
    if (migratedLocalUser || hasLocalDailyActivity(local.record)) {
      const localDay = buildCloudDayDoc(local.record);
      await setDoc(dayRef, stripUndefinedDeep(localDay));
      dayDoc = localDay;
      migratedLocalDay = true;
    }
  } else {
    dayDoc = sanitizeCloudDayDoc(
      daySnap.data() as Record<string, unknown>,
      local.record.dateKey
    );
  }

  return { userDoc, dayDoc, migratedLocalUser, migratedLocalDay };
}

/**
 * Deletes ONLY old day documents strictly older than todayKey under
 * apps/followroutine/users/{uid}/days. Never touches permanent user data
 * (settings, baseTimings, customTemplates) or today's document.
 */
export async function cleanupOldDayDocs(
  uid: string,
  todayKey: string
): Promise<number> {
  if (!DATE_KEY_PATTERN.test(todayKey)) return 0;
  const daysRef = getDaysCollectionRef(uid);
  const services = getFirebaseServices();
  if (!daysRef || !services) return 0;

  const snap = await getDocs(daysRef);
  const staleRefs = snap.docs
    .filter((d) => DATE_KEY_PATTERN.test(d.id) && d.id < todayKey)
    .map((d) => d.ref);

  if (staleRefs.length === 0) return 0;

  if (staleRefs.length === 1) {
    await deleteDoc(staleRefs[0]);
    return 1;
  }

  let deleted = 0;
  for (let i = 0; i < staleRefs.length; i += MAX_BATCH_DELETE) {
    const batch = writeBatch(services.db);
    const slice = staleRefs.slice(i, i + MAX_BATCH_DELETE);
    for (const ref of slice) {
      batch.delete(ref);
    }
    await batch.commit();
    deleted += slice.length;
  }

  return deleted;
}

export function subscribeCloudUserDoc(
  uid: string,
  fallback: CloudUserDoc,
  onData: (userDoc: CloudUserDoc) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = getUserDocRef(uid);
  if (!ref) return () => {};
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      onData(sanitizeCloudUserDoc(snap.data() as Record<string, unknown>, fallback));
    },
    onError
  );
}

export function subscribeCloudDayDoc(
  uid: string,
  dateKey: string,
  onData: (dayDoc: CloudDayDoc) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const ref = getDayDocRef(uid, dateKey);
  if (!ref) return () => {};
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.metadata.hasPendingWrites || !snap.exists()) return;
      const parsed = sanitizeCloudDayDoc(
        snap.data() as Record<string, unknown>,
        dateKey
      );
      if (parsed) onData(parsed);
    },
    onError
  );
}

export function formatCloudErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  if (code === 'permission-denied') {
    return 'Permission denied by Firestore rules for this account.';
  }
  if (code === 'unavailable') {
    return 'Offline — changes stay saved locally and will sync later.';
  }
  return 'Could not sync with cloud right now. Local data is safe.';
}
