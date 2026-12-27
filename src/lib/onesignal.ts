import {
  CaseId,
  CategoryId,
  RoutineBlock,
  TUITION_CASES,
  getRoutineDateKey,
} from '../data/schedule';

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
 * Safely resolves to null on ad-blocker / Incognito / timeout / offline.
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
            // If init threw because it was already initialized, recover instance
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

  // Always guarantee a root SW registration even if OneSignal CDN fails silently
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

  // Try OneSignal first, strictly bounded by a 4-second timeout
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

  // Fallback to native browser Notification API (ad-blocker, Incognito, slow CDN)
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
      return 'Server work starts now!';
    case 'break':
      return 'Time for a break & meal!';
    case 'sleep':
      return 'Time to rest and sleep!';
  }
}

export type RoutineTagSlug = 'case_a' | 'case_b' | 'case_c' | 'case_d';

const SLOT_TO_TAG_SLUG: Record<CaseId, RoutineTagSlug> = {
  caseA: 'case_a',
  caseB: 'case_b',
  caseC: 'case_c',
  caseD: 'case_d',
};

const SLUG_TO_SLOT: Record<RoutineTagSlug, CaseId> = {
  case_a: 'caseA',
  case_b: 'caseB',
  case_c: 'caseC',
  case_d: 'caseD',
};

const ROUTINE_FRIENDLY_LABELS: Record<CaseId, string> = {
  caseA: 'Morning (10:00 AM)',
  caseB: 'Late Morning (11:30 AM)',
  caseC: 'Afternoon (2:30 PM)',
  caseD: 'Evening (5:30 PM)',
};

export function toRoutineTagSlug(slotId: CaseId): RoutineTagSlug {
  return SLOT_TO_TAG_SLUG[slotId];
}

export function getRoutineFriendlyLabel(slotId: CaseId): string {
  return ROUTINE_FRIENDLY_LABELS[slotId];
}

function logRoutineSync(...args: unknown[]): void {
  console.info('[RoutineSync]', ...args);
}

function normalizeSlotInput(slotId: string | null): CaseId | null {
  if (!slotId || slotId === 'none' || slotId === 'unconfirmed') return null;
  if (
    slotId === 'caseA' ||
    slotId === 'caseB' ||
    slotId === 'caseC' ||
    slotId === 'caseD'
  ) {
    return slotId;
  }
  if (slotId in SLUG_TO_SLOT) {
    return SLUG_TO_SLOT[slotId as RoutineTagSlug];
  }
  return null;
}

function getLocalTimeZoneName(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function buildRoutineTags(
  slot: CaseId,
  nextBlock: RoutineBlock | null,
  endedBlock?: RoutineBlock | null
): Record<string, string> {
  const meta = TUITION_CASES[slot];
  const tags: Record<string, string> = {
    active_routine: SLOT_TO_TAG_SLUG[slot],
    active_routine_date: getRoutineDateKey(new Date()),
    active_routine_label: ROUTINE_FRIENDLY_LABELS[slot],
    tuition_case: slot,
    tuition_slot: meta.caseLabel,
    tuition_time: meta.shortTime,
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

/**
 * Source-of-truth OneSignal Data Tag sync for the user's confirmed daily routine.
 * Runs ONLY after verifying OneSignal is initialized.
 * Overwrites `active_routine` immediately so old-slot alerts stop cleanly.
 */
export function syncConfirmedRoutineTags(
  slotId: string | null,
  dateKey?: string
): boolean {
  const resolvedSlot = normalizeSlotInput(slotId);
  const activeRoutine = resolvedSlot ? SLOT_TO_TAG_SLUG[resolvedSlot] : 'none';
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
  scheduledIds: string[];
  cancelledCount: number;
  error?: string;
}

/**
 * Calls the Netlify Serverless Function to cancel previously scheduled alerts
 * and schedule fresh OneSignal push notifications for the confirmed routine.
 * Gracefully degrades when offline or running outside Netlify.
 */
export async function scheduleRoutineOnServer(params: {
  slotId: CaseId | null;
  dateKey: string;
  previousNotificationIds: string[];
}): Promise<ServerScheduleResult> {
  const slotSlug = params.slotId ? SLOT_TO_TAG_SLUG[params.slotId] : null;
  const subscriptionId = getOneSignalSubscriptionId();
  const timezone = getLocalTimeZoneName();

  const body = {
    slotId: slotSlug,
    dateKey: params.dateKey,
    subscriptionId,
    previousNotificationIds: params.previousNotificationIds,
    timezone,
  };

  logRoutineSync('Calling /.netlify/functions/schedule-routine:', {
    slotId: slotSlug,
    dateKey: params.dateKey,
    hasSubscriptionId: Boolean(subscriptionId),
    cancellingCount: params.previousNotificationIds.length,
    timezone,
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
      12000,
      'schedule-routine function'
    );

    const data = (await res.json().catch(() => ({}))) as {
      ok?: unknown;
      scheduledIds?: unknown;
      cancelledCount?: unknown;
      error?: unknown;
    };

    if (!res.ok || data.ok !== true) {
      const errorMsg =
        typeof data.error === 'string'
          ? data.error
          : `HTTP ${res.status} from scheduling function`;
      logRoutineSync('Server scheduling skipped/failed:', errorMsg);
      return {
        ok: false,
        scheduledIds: [],
        cancelledCount: 0,
        error: errorMsg,
      };
    }

    const scheduledIds = Array.isArray(data.scheduledIds)
      ? data.scheduledIds.filter((id): id is string => typeof id === 'string')
      : [];
    const cancelledCount =
      typeof data.cancelledCount === 'number' ? data.cancelledCount : 0;

    logRoutineSync('Server scheduling complete:', {
      slotId: slotSlug,
      cancelledCount,
      scheduledCount: scheduledIds.length,
    });

    return {
      ok: true,
      scheduledIds,
      cancelledCount,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logRoutineSync('Server scheduling unavailable (offline or local dev):', msg);
    return {
      ok: false,
      scheduledIds: [],
      cancelledCount: 0,
      error: msg,
    };
  }
}

/**
 * Syncs Data Tags ONLY after verifying OneSignal initialized cleanly.
 */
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

/**
 * Play a gentle two-note chime offline using Web Audio API (no MP3 download).
 */
export function playAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25]; // C5 -> E5 soft chime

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
