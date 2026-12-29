import {
  CaseId,
  CategoryId,
  RoutineBlock,
  TUITION_CASES,
  getRoutineDateKey,
} from '../data/schedule';
import { migrateLegacyViewMode, type SchedulableBlockPayload } from './storage';

/**
 * Uses VITE_ONESIGNAL_APP_ID from Netlify env vars when set (non-empty),
 * falling back to the configured project App ID.
 */
const RAW_ENV_APP_ID =
  typeof import.meta.env.VITE_ONESIGNAL_APP_ID === 'string'
    ? import.meta.env.VITE_ONESIGNAL_APP_ID.trim()
    : '';

export const ONESIGNAL_APP_ID =
  RAW_ENV_APP_ID && RAW_ENV_APP_ID !== 'YOUR_ONESIGNAL_APP_ID'
    ? RAW_ENV_APP_ID
    : 'a53c8ec1-3c57-4501-ab29-841b3803220e';

export const ONESIGNAL_SAFARI_WEB_ID =
  'web.onesignal.auto.204803f7-478b-4564-9a97-0318e873c676';

const PLACEHOLDER_ID = 'YOUR_ONESIGNAL_APP_ID';
const ONESIGNAL_TIMEOUT_MS = 4000;

export function isOneSignalConfigured(): boolean {
  return Boolean(
    ONESIGNAL_APP_ID &&
      ONESIGNAL_APP_ID !== PLACEHOLDER_ID &&
      ONESIGNAL_APP_ID.length > 8
  );
}

interface OneSignalInstance {
  init: (config: Record<string, unknown>) => Promise<void>;
  Notifications: {
    permission: boolean;
    permissionNative: NotificationPermission;
    requestPermission: () => Promise<void>;
    addEventListener: (
      event: 'permissionChange',
      handler: (granted: boolean) => void
    ) => void;
  };
  User: {
    PushSubscription: {
      id?: string | null;
      optedIn: boolean;
      optIn: () => Promise<void>;
      optOut: () => Promise<void>;
    };
    addTags: (tags: Record<string, string>) => void;
  };
}

declare global {
  interface Window {
    OneSignalDeferred?: Array<
      (oneSignal: OneSignalInstance) => void | Promise<void>
    >;
    OneSignal?: OneSignalInstance;
  }
}

let initPromise: Promise<OneSignalInstance | null> | null = null;
let initializedInstance: OneSignalInstance | null = null;
let swFallbackAttempted = false;

function logInfo(...args: unknown[]): void {
  console.info('[Alerts]', ...args);
}

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

/**
 * Ensures the unified root service worker (/OneSignalSDKWorker.js at scope '/')
 * is registered even when OneSignal's CDN is blocked by an ad-blocker or offline.
 */
export async function ensureRootServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    logInfo('Service Worker API unavailable in this browser.');
    return null;
  }

  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing) {
      logInfo('Existing root SW found:', {
        scope: existing.scope,
        active: existing.active?.scriptURL ?? null,
        waiting: existing.waiting?.scriptURL ?? null,
      });
      return existing;
    }

    if (!swFallbackAttempted) {
      swFallbackAttempted = true;
      logInfo('Registering unified /OneSignalSDKWorker.js at scope "/"');
      const reg = await navigator.serviceWorker.register(
        '/OneSignalSDKWorker.js',
        { scope: '/' }
      );
      logInfo('Unified SW registered:', { scope: reg.scope });
      return reg;
    }

    return null;
  } catch (err) {
    logInfo('SW registration failed:', err);
    return null;
  }
}

/**
 * Single-shot OneSignal v16 initializer.
 * Uses scope '/' + OneSignalSDKWorker.js (which also imports /sw-pwa.js) so
 * there is zero competition between two root service workers.
 */
export function initOneSignal(): Promise<OneSignalInstance | null> {
  if (typeof window === 'undefined' || !isOneSignalConfigured()) {
    logInfo('OneSignal not configured or SSR.');
    return Promise.resolve(null);
  }

  if (initializedInstance) {
    return Promise.resolve(initializedInstance);
  }

  if (initPromise) {
    return initPromise;
  }

  initPromise = withTimeout(
    new Promise<OneSignalInstance | null>((resolve) => {
      try {
        window.OneSignalDeferred = window.OneSignalDeferred || [];
        logInfo('Queueing OneSignal.init() with appId:', ONESIGNAL_APP_ID);

        window.OneSignalDeferred.push(async (OneSignal) => {
          try {
            if (!initializedInstance) {
              await OneSignal.init({
                appId: ONESIGNAL_APP_ID,
                safari_web_id: ONESIGNAL_SAFARI_WEB_ID,
                serviceWorkerPath: 'OneSignalSDKWorker.js',
                serviceWorkerParam: { scope: '/' },
                notifyButton: { enable: false },
              });
              initializedInstance = OneSignal;
              logInfo('OneSignal SDK initialized successfully.', {
                permission: OneSignal.Notifications.permissionNative,
                optedIn: OneSignal.User.PushSubscription.optedIn,
                subscriptionId: OneSignal.User.PushSubscription.id ?? null,
              });
              if (
                OneSignal.Notifications.permissionNative === 'granted' &&
                !OneSignal.User.PushSubscription.optedIn
              ) {
                try {
                  await OneSignal.User.PushSubscription.optIn();
                  logInfo('Auto-opted in existing granted permission:', {
                    optedIn: OneSignal.User.PushSubscription.optedIn,
                    subscriptionId: OneSignal.User.PushSubscription.id ?? null,
                  });
                } catch (optErr) {
                  logInfo('Auto optIn() warning:', optErr);
                }
              }
            }
            resolve(initializedInstance);
          } catch (err) {
            logInfo('OneSignal.init() error (may already be initialized or blocked):', err);
            if (window.OneSignal) {
              initializedInstance = window.OneSignal;
              resolve(window.OneSignal);
            } else {
              resolve(null);
            }
          }
        });
      } catch (err) {
        logInfo('OneSignalDeferred queue error:', err);
        resolve(null);
      }
    }),
    ONESIGNAL_TIMEOUT_MS,
    'OneSignal initialization'
  ).catch((err) => {
    logInfo('OneSignal unavailable/timed out — falling back to native SW:', err);
    void ensureRootServiceWorker();
    return null;
  });

  void initPromise.then((os) => {
    if (!os) {
      void ensureRootServiceWorker();
    }
  });

  return initPromise;
}

export type PermissionOutcome = 'granted' | 'denied' | 'default' | 'unsupported';

export async function subscribeOneSignalAlerts(): Promise<{
  outcome: PermissionOutcome;
  usedOneSignal: boolean;
  subscriptionId: string | null;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    logInfo('Notification API unsupported in this browser.');
    return { outcome: 'unsupported', usedOneSignal: false, subscriptionId: null };
  }

  logInfo('Starting alert enable flow. Current Notification.permission:', Notification.permission);

  const os = await initOneSignal();

  if (os) {
    try {
      logInfo('Requesting permission via OneSignal...');
      await withTimeout(
        os.Notifications.requestPermission(),
        ONESIGNAL_TIMEOUT_MS,
        'OneSignal.Notifications.requestPermission'
      );

      const nativeStatus = Notification.permission;
      logInfo('Permission after OneSignal prompt:', {
        nativeStatus,
        osPermission: os.Notifications.permission,
      });

      if (nativeStatus === 'granted' || os.Notifications.permission) {
        try {
          await withTimeout(
            os.User.PushSubscription.optIn(),
            ONESIGNAL_TIMEOUT_MS,
            'OneSignal.User.PushSubscription.optIn'
          );
          logInfo('OneSignal PushSubscription opted in.', {
            optedIn: os.User.PushSubscription.optedIn,
            subscriptionId: os.User.PushSubscription.id ?? null,
          });
        } catch (err) {
          logInfo('OneSignal optIn() warning:', err);
        }
        await ensureRootServiceWorker();
        return {
          outcome: 'granted',
          usedOneSignal: true,
          subscriptionId: os.User.PushSubscription.id ?? null,
        };
      }

      return {
        outcome: nativeStatus === 'denied' ? 'denied' : 'default',
        usedOneSignal: true,
        subscriptionId: null,
      };
    } catch (err) {
      logInfo('OneSignal permission prompt failed/timed out, using native fallback:', err);
    }
  }

  try {
    await ensureRootServiceWorker();
    logInfo('Requesting permission via native Notification.requestPermission()...');
    const res = await withTimeout(
      Notification.requestPermission(),
      ONESIGNAL_TIMEOUT_MS,
      'Notification.requestPermission'
    );
    logInfo('Native permission result:', res);
    return {
      outcome: res,
      usedOneSignal: false,
      subscriptionId: null,
    };
  } catch (err) {
    const current = Notification.permission;
    logInfo('Native permission call timed out/errored. Current state:', current, err);
    return {
      outcome: current,
      usedOneSignal: false,
      subscriptionId: null,
    };
  }
}

export function getAlertMessageForCategory(category: CategoryId): string {
  switch (category) {
    case 'neet':
    case 'boards':
      return "Hey, it's study time!";
    case 'prayer':
      return "Hey, it's namaz time!";
    case 'tuition':
      return 'Time for tuition!';
    case 'server':
      return 'Night Sync starts now!';
    case 'break':
      return 'Time for a break!';
    case 'sleep':
      return 'Time to rest!';
  }
}

export type RoutineTagSlug = 'morning' | 'afternoon' | 'custom';

export type RoutineSlotOrCustom = CaseId | 'custom';

const ROUTINE_FRIENDLY_LABELS: Record<RoutineSlotOrCustom, string> = {
  morning: 'Morning Tuition (11:30 AM)',
  afternoon: 'Afternoon Tuition (2:30 PM)',
  custom: 'Custom',
};

export function toRoutineTagSlug(slotId: RoutineSlotOrCustom): RoutineTagSlug {
  return slotId;
}

export function getRoutineFriendlyLabel(slotId: RoutineSlotOrCustom): string {
  return ROUTINE_FRIENDLY_LABELS[slotId];
}

function logRoutineSync(...args: unknown[]): void {
  console.info('[RoutineSync]', ...args);
}

function normalizeSlotInput(slotId: string | null): RoutineSlotOrCustom | null {
  if (!slotId || slotId === 'none' || slotId === 'unconfirmed') return null;
  return migrateLegacyViewMode(slotId);
}

function getLocalTimeZoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getLocalTimezoneOffsetString(): string {
  try {
    const offsetMins = -new Date().getTimezoneOffset();
    const sign = offsetMins >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMins);
    const hours = String(Math.floor(abs / 60)).padStart(2, '0');
    const mins = String(abs % 60).padStart(2, '0');
    return `${sign}${hours}:${mins}`;
  } catch {
    return '+00:00';
  }
}

export function buildRoutineTags(
  slot: RoutineSlotOrCustom,
  nextBlock: RoutineBlock | null,
  endedBlock?: RoutineBlock | null
): Record<string, string> {
  const tags: Record<string, string> = {
    active_routine: toRoutineTagSlug(slot),
    active_routine_date: getRoutineDateKey(new Date()),
    active_routine_label: ROUTINE_FRIENDLY_LABELS[slot],
    tuition_case: slot,
    tuition_slot: slot === 'custom' ? 'Custom' : TUITION_CASES[slot].caseLabel,
    tuition_time:
      slot === 'custom' ? 'Custom' : TUITION_CASES[slot].shortTime,
  };
  if (nextBlock) {
    tags.next_block = nextBlock.title;
    tags.next_block_type = nextBlock.category;
    tags.next_block_time = nextBlock.start;
    tags.next_alert_message = getAlertMessageForCategory(nextBlock.category);
  }
  if (endedBlock) {
    tags.last_ended_block = endedBlock.title;
    tags.last_ended_at = new Date().toISOString();
  }
  return tags;
}

export function syncConfirmedRoutineTags(
  slotId: string | null,
  dateKey?: string
): boolean {
  const resolvedSlot = normalizeSlotInput(slotId);
  const activeRoutine = resolvedSlot ? toRoutineTagSlug(resolvedSlot) : 'none';
  const activeRoutineDate = dateKey ?? getRoutineDateKey(new Date());
  const activeRoutineLabel = resolvedSlot
    ? ROUTINE_FRIENDLY_LABELS[resolvedSlot]
    : 'None';

  if (!initializedInstance) {
    logRoutineSync('Skipped OneSignal tag sync (SDK not initialized yet):', {
      active_routine: activeRoutine,
      active_routine_date: activeRoutineDate,
    });
    return false;
  }

  const nativeGranted =
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted';
  const isOptedIn = Boolean(initializedInstance.User.PushSubscription.optedIn);

  const tags: Record<string, string> = {
    active_routine: activeRoutine,
    active_routine_date: activeRoutineDate,
    active_routine_label: activeRoutineLabel,
    notifications_enabled: nativeGranted && isOptedIn ? 'true' : 'false',
    timezone_offset: getLocalTimeZoneName(),
  };

  try {
    initializedInstance.User.addTags(tags);
    logRoutineSync('Synced confirmed routine tags to OneSignal:', tags);
    return true;
  } catch (err) {
    logRoutineSync('Failed to sync confirmed routine tags:', err);
    return false;
  }
}

export function getOneSignalSubscriptionId(): string | undefined {
  const id = initializedInstance?.User.PushSubscription.id;
  if (typeof id === 'string' && id.trim().length > 0) {
    return id.trim();
  }
  return undefined;
}

export interface ServerScheduleResult {
  ok: boolean;
  status?: number;
  scheduledIds: string[];
  cancelledCount: number;
  futureCount?: number;
  missingSubscriptionId?: boolean;
  error?: string;
  oneSignalStatus?: number;
  oneSignalResponse?: unknown;
  failures?: unknown;
}

/**
 * Calls the Netlify Serverless Function to cancel THIS device's previously
 * scheduled alerts and schedule fresh OneSignal push notifications for
 * today's final cascaded block list (Morning, Afternoon, or Custom, with
 * adjustments applied and missed/auto-missed blocks excluded).
 */
export async function scheduleRoutineOnServer(params: {
  slotId: RoutineSlotOrCustom | null;
  dateKey: string;
  previousNotificationIds: string[];
  blocks?: SchedulableBlockPayload[];
}): Promise<ServerScheduleResult> {
  const isCustom = params.slotId === 'custom';
  const slotSlug = params.slotId ? toRoutineTagSlug(params.slotId) : null;
  const routineType = params.slotId
    ? isCustom
      ? 'custom'
      : 'standard'
    : null;
  const subscriptionId = getOneSignalSubscriptionId();
  const timezone = getLocalTimeZoneName();
  const timezoneOffset = getLocalTimezoneOffsetString();

  if (slotSlug !== null && !subscriptionId) {
    const errorMsg =
      'Push alerts are not enabled on this device yet. Tap "Enable Alerts" first to schedule closed-app notifications.';
    logRoutineSync('Aborted scheduling — missing OneSignal subscriptionId:', {
      slotId: slotSlug,
      dateKey: params.dateKey,
    });
    return {
      ok: false,
      missingSubscriptionId: true,
      scheduledIds: [],
      cancelledCount: 0,
      futureCount: 0,
      error: errorMsg,
    };
  }

  const finalBlocks: SchedulableBlockPayload[] | undefined = params.blocks
    ? params.blocks.map((block) => ({
        id: block.id,
        title: block.title,
        start: block.start,
        end: block.end,
        category: block.category,
      }))
    : undefined;

  const body: Record<string, unknown> = {
    slotId: slotSlug,
    routineType,
    dateKey: params.dateKey,
    ...(subscriptionId ? { subscriptionId } : {}),
    previousNotificationIds: params.previousNotificationIds,
    timezone,
    timezoneOffset,
    ...(finalBlocks !== undefined ? { blocks: finalBlocks } : {}),
  };

  logRoutineSync('Calling /.netlify/functions/schedule-routine:', {
    slotId: slotSlug,
    routineType,
    dateKey: params.dateKey,
    hasSubscriptionId: Boolean(subscriptionId),
    cancellingCount: params.previousNotificationIds.length,
    blocksCount: finalBlocks?.length ?? 0,
    timezone,
    timezoneOffset,
  });

  try {
    const res = await withTimeout(
      fetch('/.netlify/functions/schedule-routine', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      }),
      15000,
      'schedule-routine function'
    );

    const data = (await res.json().catch(() => ({}))) as {
      ok?: unknown;
      scheduledIds?: unknown;
      cancelledCount?: unknown;
      futureCount?: unknown;
      error?: unknown;
      oneSignalStatus?: unknown;
      oneSignalResponse?: unknown;
      failures?: unknown;
    };

    const scheduledIds = Array.isArray(data.scheduledIds)
      ? data.scheduledIds.filter((id): id is string => typeof id === 'string')
      : [];
    const cancelledCount =
      typeof data.cancelledCount === 'number' ? data.cancelledCount : 0;
    const futureCount =
      typeof data.futureCount === 'number' ? data.futureCount : undefined;

    if (
      !res.ok ||
      data.ok !== true ||
      (futureCount !== undefined && scheduledIds.length !== futureCount)
    ) {
      const errorMsg =
        typeof data.error === 'string'
          ? data.error
          : `HTTP ${res.status} from scheduling function`;
      console.error('[RoutineSync] OneSignal scheduling failed:', {
        httpStatus: res.status,
        error: errorMsg,
        futureCount,
        scheduledCount: scheduledIds.length,
        oneSignalStatus: data.oneSignalStatus,
        oneSignalResponse: data.oneSignalResponse,
        failures: data.failures,
      });
      return {
        ok: false,
        status: res.status,
        scheduledIds,
        cancelledCount,
        futureCount,
        error: errorMsg,
        oneSignalStatus:
          typeof data.oneSignalStatus === 'number'
            ? data.oneSignalStatus
            : undefined,
        oneSignalResponse: data.oneSignalResponse,
        failures: data.failures,
      };
    }

    logRoutineSync('Server scheduling complete:', {
      httpStatus: res.status,
      slotId: slotSlug,
      routineType,
      cancelledCount,
      scheduledCount: scheduledIds.length,
      futureCount,
    });

    return {
      ok: true,
      status: res.status,
      scheduledIds,
      cancelledCount,
      futureCount,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[RoutineSync] Server scheduling unavailable:', msg);
    return {
      ok: false,
      scheduledIds: [],
      cancelledCount: 0,
      error: msg,
    };
  }
}

export function syncOneSignalTags(tags: Record<string, string>): void {
  if (!initializedInstance) {
    logInfo('Skipping tag sync (OneSignal not initialized yet).');
    return;
  }
  try {
    initializedInstance.User.addTags(tags);
    logInfo('Synced OneSignal Data Tags:', tags);
  } catch (err) {
    logInfo('Failed to sync OneSignal tags:', err);
  }
}

export function playAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.52);
    });
  } catch {
    // Autoplay policies may silence audio before user interaction
  }
}

export function triggerDeviceVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([180, 90, 180]);
    }
  } catch {
    // Ignore unsupported platforms
  }
}

async function dispatchNotification(
  title: string,
  options: NotificationOptions & { vibrate?: number[]; renotify?: boolean }
): Promise<boolean> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    logInfo('Cannot show notification; permission is:', typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
    return false;
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = await withTimeout(
        navigator.serviceWorker.ready,
        2500,
        'navigator.serviceWorker.ready'
      );
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        logInfo('Notification shown via ServiceWorkerRegistration:', { title, scope: reg.scope });
        return true;
      }
    }
  } catch (err) {
    logInfo('SW showNotification unavailable, falling back to window Notification:', err);
  }

  try {
    new Notification(title, options);
    logInfo('Notification shown via window Notification API:', { title });
    return true;
  } catch (err) {
    logInfo('Window Notification API failed:', err);
    return false;
  }
}

export async function showBlockEndNotification(
  endedBlock: RoutineBlock,
  nextBlock: RoutineBlock | null
): Promise<void> {
  playAlertChime();
  triggerDeviceVibration();

  const title = nextBlock
    ? getAlertMessageForCategory(nextBlock.category)
    : `${endedBlock.title} complete!`;
  const body = nextBlock
    ? `${endedBlock.title} finished. Next: ${nextBlock.title}.`
    : 'Nice work finishing this block.';

  await dispatchNotification(title, {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'daybook-block-alert',
    renotify: true,
    silent: false,
    vibrate: [180, 90, 180],
  });
}

export async function sendTestNotification(): Promise<boolean> {
  logInfo('Triggering test notification...');
  playAlertChime();
  triggerDeviceVibration();

  return dispatchNotification('Daybook Alerts Working!', {
    body: "You'll get reminders for study, namaz & tuition.",
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'daybook-test-alert',
    renotify: true,
    silent: false,
    vibrate: [180, 90, 180],
  });
}
