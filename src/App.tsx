import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CASE_ORDER,
  CaseId,
  EffectiveRoutineBlock,
  PrayerItemId,
  RoutineBlock,
  TUITION_CASES,
  calculateDayGoalTargets,
  calculateDayGoals,
  formatFriendlyDate,
  getLiveScheduleState,
  getMsUntilNextMidnight,
  getRoutineDateKey,
  isBlockTimeComplete,
  resolveEffectiveSchedule,
} from './data/schedule';
import {
  BlockAdjustmentLog,
  DailyRecord,
  RoutineViewMode,
  SyncedScheduleMeta,
  buildCustomRoutineMeta,
  buildFinalSchedulableBlocks,
  cloneBlocksForCustomDay,
  computeScheduleFingerprint,
  loadCustomTemplates,
  loadDayRecord,
  loadDayRecordWithMeta,
  loadSyncedScheduleMeta,
  saveCustomTemplates,
  saveDayRecord,
  saveSyncedScheduleMeta,
} from './lib/storage';
import {
  buildRoutineTags,
  getOneSignalSubscriptionId,
  getRoutineFriendlyLabel,
  initOneSignal,
  isOneSignalConfigured,
  playAlertChime,
  scheduleRoutineOnServer,
  sendTestNotification,
  showBlockEndNotification,
  subscribeOneSignalAlerts,
  syncConfirmedRoutineTags,
  syncOneSignalTags,
  triggerDeviceVibration,
} from './lib/onesignal';
import { isFirebaseConfigured } from './lib/firebase';
import {
  buildCloudDayDoc,
  buildCloudUserDoc,
  cleanupOldDayDocs,
  formatCloudErrorMessage,
  hydrateOrSeedUserCloud,
  saveCloudDayDoc,
  saveCloudUserDoc,
  signInWithRoomCode,
  signOutCloud,
  subscribeAuthUser,
  subscribeCloudDayDoc,
  subscribeCloudUserDoc,
  type CloudUserSettings,
} from './lib/cloudSync';
import { Header, ReadingTone } from './components/Header';
import { HeroSpotlight } from './components/HeroSpotlight';
import { DailyGoalsStrip } from './components/DailyGoalsStrip';
import { DayRibbon } from './components/DayRibbon';
import { TimetableList } from './components/TimetableList';
import { ResetModal } from './components/ResetModal';
import { AdjustBlockModal } from './components/AdjustBlockModal';
import { CustomBlockModal } from './components/CustomBlockModal';
import { DailyReportModal } from './components/DailyReportModal';
import { SettingsModal } from './components/SettingsModal';
import { LockScreen } from './components/LockScreen';
import {
  AlertSetupStage,
  AlertsFlowControls,
  OfflineBanner,
  PWAInstallButton,
} from './components/PWAControls';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWA';

const TONE_STORAGE_KEY = 'daybook_reading_tone_v1';
const ALERTS_STORAGE_KEY = 'daybook_alerts_enabled_v1';
const ALERTS_CONFIRMED_KEY = 'daybook_alerts_confirmed_v1';
const TONE_ORDER: ReadingTone[] = ['day', 'sun', 'dim'];
const TONE_THEME_COLOR: Record<ReadingTone, string> = {
  day: '#F7F4EC',
  sun: '#FFFFFF',
  dim: '#E5DCC9',
};

function loadInitialTone(): ReadingTone {
  try {
    const saved = window.localStorage.getItem(TONE_STORAGE_KEY);
    if (saved === 'day' || saved === 'sun' || saved === 'dim') {
      return saved;
    }
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-contrast: more)').matches
    ) {
      return 'sun';
    }
  } catch {
    // Ignore storage issues
  }
  return 'day';
}

function loadInitialAlertsEnabled(): boolean {
  try {
    return window.localStorage.getItem(ALERTS_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function loadInitialAlertStage(): AlertSetupStage {
  try {
    if (window.localStorage.getItem(ALERTS_CONFIRMED_KEY) === 'true') {
      return 'confirmed';
    }
    const enabled = window.localStorage.getItem(ALERTS_STORAGE_KEY) === 'true';
    const granted =
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted';
    if (granted && enabled) {
      return 'test';
    }
    if (granted) {
      return 'test';
    }
  } catch {
    // Ignore storage issues
  }
  return 'enable';
}

export default function App() {
  const [now, setNow] = useState<Date>(() => new Date());
  const todayKey = useMemo(() => getRoutineDateKey(now), [now]);
  const [tone, setTone] = useState<ReadingTone>(loadInitialTone);
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(
    loadInitialAlertsEnabled
  );
  const [alertStage, setAlertStage] = useState<AlertSetupStage>(
    loadInitialAlertStage
  );
  const [alertsBusy, setAlertsBusy] = useState(false);
  const [alertNotice, setAlertNotice] = useState<string | null>(null);

  const [initialLoad] = useState(() =>
    loadDayRecordWithMeta(getRoutineDateKey(new Date()))
  );
  const [record, setRecord] = useState<DailyRecord>(initialLoad.record);
  const recordRef = useRef<DailyRecord>(record);
  recordRef.current = record;

  const [resetOpen, setResetOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [adjustingBlock, setAdjustingBlock] =
    useState<EffectiveRoutineBlock | null>(null);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingCustomBlock, setEditingCustomBlock] =
    useState<RoutineBlock | null>(null);
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(
    null
  );
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error';
  } | null>(null);
  const [customTemplates, setCustomTemplates] = useState<RoutineBlock[]>(
    loadCustomTemplates
  );
  const customTemplatesRef = useRef<RoutineBlock[]>(customTemplates);
  customTemplatesRef.current = customTemplates;

  const toneRef = useRef<ReadingTone>(tone);
  toneRef.current = tone;
  const alertsEnabledRef = useRef<boolean>(alertsEnabled);
  alertsEnabledRef.current = alertsEnabled;
  const alertStageRef = useRef<AlertSetupStage>(alertStage);
  alertStageRef.current = alertStage;

  const networkOnline = useOnlineStatus();
  const [isOnline, setIsOnline] = useState<boolean>(networkOnline);
  const isOnlineRef = useRef<boolean>(isOnline);
  isOnlineRef.current = isOnline;
  useEffect(() => {
    setIsOnline(networkOnline);
  }, [networkOnline]);

  const [authReady, setAuthReady] = useState<boolean>(
    () => !isFirebaseConfigured()
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [cloudUid, setCloudUid] = useState<string | null>(null);
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const [cloudStatus, setCloudStatus] = useState<
    'syncing' | 'synced' | 'offline' | 'error'
  >('syncing');
  const [cloudLastSyncedAt, setCloudLastSyncedAt] = useState<string | null>(
    null
  );
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);
  const cloudUidRef = useRef<string | null>(null);
  cloudUidRef.current = cloudUid;
  const cloudHydratedRef = useRef(false);
  cloudHydratedRef.current = cloudHydrated;
  const needsInitialHydrationRef = useRef(false);
  const pendingDaySaveRef = useRef(false);
  const pendingUserSaveRef = useRef(false);
  const wasOfflineRef = useRef(!networkOnline);
  const cloudUserUpdatedAtRef = useRef<string>('');
  const daySaveTimerRef = useRef<number | null>(null);
  const userSaveTimerRef = useRef<number | null>(null);

  const [confirmingRoutine, setConfirmingRoutine] = useState(false);
  const [customDirty, setCustomDirty] = useState(false);
  const [syncedScheduleMeta, setSyncedScheduleMeta] =
    useState<SyncedScheduleMeta | null>(() =>
      loadSyncedScheduleMeta(getRoutineDateKey(new Date()))
    );
  const syncedScheduleMetaRef = useRef<SyncedScheduleMeta | null>(
    syncedScheduleMeta
  );
  syncedScheduleMetaRef.current = syncedScheduleMeta;
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const autoRescheduleTimerRef = useRef<number | null>(null);
  const rescheduleInFlightRef = useRef(false);
  const reschedulePendingRef = useRef<{
    showFeedback: boolean;
    isSwitch: boolean;
  } | null>(null);
  const lastAutoAttemptFpRef = useRef<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Track previous active block ID of the CONFIRMED routine for block-end alerts
  const prevConfirmedBlockIdRef = useRef<string | null>(null);

  function updateSyncedScheduleMeta(next: SyncedScheduleMeta | null) {
    syncedScheduleMetaRef.current = next;
    setSyncedScheduleMeta(next);
    saveSyncedScheduleMeta(next);
  }

  function getFinalBlocksForMode(
    mode: RoutineViewMode,
    customBlocks: RoutineBlock[],
    blockLogs: Record<string, BlockAdjustmentLog>
  ) {
    const baseBlocks =
      mode === 'custom' ? customBlocks : TUITION_CASES[mode].blocks;
    const effective = resolveEffectiveSchedule(baseBlocks, blockLogs);
    return buildFinalSchedulableBlocks(
      mode,
      baseBlocks,
      customBlocks,
      blockLogs,
      effective
    );
  }

  function getCurrentSettings(): CloudUserSettings {
    return {
      tone: toneRef.current,
      alertsEnabled: alertsEnabledRef.current,
      alertsConfirmed: alertStageRef.current === 'confirmed',
    };
  }

  function queueCloudDaySave(nextRecord: DailyRecord) {
    const uid = cloudUidRef.current;
    if (!uid) return;
    if (!isOnlineRef.current || !cloudHydratedRef.current) {
      pendingDaySaveRef.current = true;
      if (!isOnlineRef.current) {
        setCloudStatus('offline');
      }
      return;
    }
    if (daySaveTimerRef.current !== null) {
      window.clearTimeout(daySaveTimerRef.current);
    }
    daySaveTimerRef.current = window.setTimeout(() => {
      daySaveTimerRef.current = null;
      const activeUid = cloudUidRef.current;
      if (!activeUid || !cloudHydratedRef.current) return;
      if (!isOnlineRef.current) {
        pendingDaySaveRef.current = true;
        setCloudStatus('offline');
        return;
      }
      setCloudStatus('syncing');
      void saveCloudDayDoc(activeUid, buildCloudDayDoc(nextRecord))
        .then(() => {
          pendingDaySaveRef.current = false;
          setCloudStatus('synced');
          setCloudError(null);
          setCloudLastSyncedAt(new Date().toISOString());
        })
        .catch((err) => {
          pendingDaySaveRef.current = true;
          if (!isOnlineRef.current) {
            setCloudStatus('offline');
          } else {
            setCloudStatus('error');
            setCloudError(formatCloudErrorMessage(err));
          }
        });
    }, 400);
  }

  function queueCloudUserSave(overrides?: {
    settings?: CloudUserSettings;
    defaultPreviewSlotId?: CaseId;
    customTemplates?: RoutineBlock[];
  }) {
    const uid = cloudUidRef.current;
    if (!uid) return;
    if (!isOnlineRef.current || !cloudHydratedRef.current) {
      pendingUserSaveRef.current = true;
      if (!isOnlineRef.current) {
        setCloudStatus('offline');
      }
      return;
    }
    if (userSaveTimerRef.current !== null) {
      window.clearTimeout(userSaveTimerRef.current);
    }
    userSaveTimerRef.current = window.setTimeout(() => {
      userSaveTimerRef.current = null;
      const activeUid = cloudUidRef.current;
      if (!activeUid || !cloudHydratedRef.current) return;
      if (!isOnlineRef.current) {
        pendingUserSaveRef.current = true;
        setCloudStatus('offline');
        return;
      }
      const updatedAt = new Date().toISOString();
      cloudUserUpdatedAtRef.current = updatedAt;
      const userDoc = buildCloudUserDoc({
        settings: overrides?.settings ?? getCurrentSettings(),
        defaultPreviewSlotId:
          overrides?.defaultPreviewSlotId ?? recordRef.current.previewSlotId,
        customTemplates:
          overrides?.customTemplates ?? customTemplatesRef.current,
        updatedAt,
      });
      setCloudStatus('syncing');
      void saveCloudUserDoc(activeUid, userDoc)
        .then(() => {
          pendingUserSaveRef.current = false;
          setCloudStatus('synced');
          setCloudError(null);
          setCloudLastSyncedAt(updatedAt);
        })
        .catch((err) => {
          pendingUserSaveRef.current = true;
          if (!isOnlineRef.current) {
            setCloudStatus('offline');
          } else {
            setCloudStatus('error');
            setCloudError(formatCloudErrorMessage(err));
          }
        });
    }, 400);
  }

  async function runCloudHydration(uid: string): Promise<void> {
    if (!isOnlineRef.current) {
      needsInitialHydrationRef.current = true;
      setCloudStatus('offline');
      setCloudError(null);
      return;
    }

    setCloudStatus('syncing');
    setCloudError(null);

    try {
      const hadPendingDay = pendingDaySaveRef.current;
      const hadPendingUser = pendingUserSaveRef.current;
      const result = await hydrateOrSeedUserCloud(uid, {
        record: recordRef.current,
        settings: getCurrentSettings(),
        customTemplates: customTemplatesRef.current,
      });

      if (cloudUidRef.current !== uid) return;

      // Apply permanent user settings/templates unless device has unsynced offline edits
      if (hadPendingUser) {
        const updatedAt = new Date().toISOString();
        cloudUserUpdatedAtRef.current = updatedAt;
        await saveCloudUserDoc(
          uid,
          buildCloudUserDoc({
            settings: getCurrentSettings(),
            defaultPreviewSlotId: recordRef.current.previewSlotId,
            customTemplates: customTemplatesRef.current,
            updatedAt,
          })
        );
        pendingUserSaveRef.current = false;
      } else {
        cloudUserUpdatedAtRef.current = result.userDoc.updatedAt;
        setTone(result.userDoc.settings.tone);
        customTemplatesRef.current = result.userDoc.customTemplates;
        setCustomTemplates(result.userDoc.customTemplates);
        saveCustomTemplates(result.userDoc.customTemplates);
      }

      // Apply today's cloud doc unless device has unsynced offline edits; keep OneSignal IDs local
      if (hadPendingDay) {
        await saveCloudDayDoc(uid, buildCloudDayDoc(recordRef.current));
        pendingDaySaveRef.current = false;
      } else if (result.dayDoc) {
        const merged: DailyRecord = {
          ...result.dayDoc,
          scheduledNotificationIds: recordRef.current.scheduledNotificationIds,
        };
        recordRef.current = merged;
        setRecord(merged);
        saveDayRecord(merged);
      } else if (result.userDoc.baseTimings.defaultPreviewSlotId) {
        const baseSlot = result.userDoc.baseTimings.defaultPreviewSlotId;
        const current = recordRef.current;
        if (current.previewSlotId !== baseSlot && !current.confirmedSlotId) {
          const updated: DailyRecord = {
            ...current,
            previewSlotId: baseSlot,
            previewMode:
              current.previewMode === 'custom' ? 'custom' : baseSlot,
          };
          recordRef.current = updated;
          setRecord(updated);
          saveDayRecord(updated);
        }
      }

      needsInitialHydrationRef.current = false;
      cloudHydratedRef.current = true;
      setCloudHydrated(true);
      setCloudStatus('synced');
      setCloudError(null);
      setCloudLastSyncedAt(new Date().toISOString());

      if (result.migratedLocalUser || result.migratedLocalDay) {
        showToast('Existing local data copied to cloud.');
      }

      // Delete only old day documents (< todayKey); permanent user data stays untouched
      void cleanupOldDayDocs(uid, recordRef.current.dateKey).catch(() => {
        // Non-critical background cleanup
      });
    } catch (err) {
      if (cloudUidRef.current !== uid) return;
      if (!isOnlineRef.current) {
        needsInitialHydrationRef.current = true;
        setCloudStatus('offline');
        setCloudError(null);
      } else {
        needsInitialHydrationRef.current = true;
        setCloudStatus('error');
        setCloudError(formatCloudErrorMessage(err));
      }
    }
  }

  function showToast(message: string, tone: 'success' | 'error' = 'success') {
    setToast({ message, tone });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, tone === 'error' ? 5600 : 4200);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (daySaveTimerRef.current !== null) {
        window.clearTimeout(daySaveTimerRef.current);
      }
      if (userSaveTimerRef.current !== null) {
        window.clearTimeout(userSaveTimerRef.current);
      }
      if (autoRescheduleTimerRef.current !== null) {
        window.clearTimeout(autoRescheduleTimerRef.current);
      }
    };
  }, []);

  // Listen to Firebase Auth state, hydrate/migrate on first login BEFORE attaching snapshots
  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setAuthReady(true);
      return;
    }

    let cancelled = false;
    const unsubscribe = subscribeAuthUser((user) => {
      if (cancelled) return;
      setAuthReady(true);
      if (!user) {
        cloudHydratedRef.current = false;
        needsInitialHydrationRef.current = false;
        pendingDaySaveRef.current = false;
        pendingUserSaveRef.current = false;
        setCloudHydrated(false);
        setCloudUid(null);
        setCloudError(null);
        setCloudStatus('syncing');
        return;
      }

      const uid = user.uid;
      cloudHydratedRef.current = false;
      setCloudHydrated(false);
      setCloudUid(uid);
      void runCloudHydration(uid);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // On offline -> online reconnect: flush pending cloud changes and clear offline state
  useEffect(() => {
    if (!isOnline) {
      wasOfflineRef.current = true;
      if (cloudUidRef.current) {
        setCloudStatus('offline');
      }
      return;
    }

    const reconnected = wasOfflineRef.current;
    wasOfflineRef.current = false;
    if (!reconnected) return;

    // Allow auto-reschedule effect to run cleanly on reconnect
    lastAutoAttemptFpRef.current = null;
    setScheduleError(null);

    const uid = cloudUidRef.current;
    if (!uid || !isFirebaseConfigured()) return;

    if (needsInitialHydrationRef.current || !cloudHydratedRef.current) {
      void runCloudHydration(uid);
      return;
    }

    if (pendingDaySaveRef.current || pendingUserSaveRef.current) {
      setCloudStatus('syncing');
      const tasks: Array<Promise<void>> = [];
      if (pendingUserSaveRef.current) {
        const updatedAt = new Date().toISOString();
        cloudUserUpdatedAtRef.current = updatedAt;
        tasks.push(
          saveCloudUserDoc(
            uid,
            buildCloudUserDoc({
              settings: getCurrentSettings(),
              defaultPreviewSlotId: recordRef.current.previewSlotId,
              customTemplates: customTemplatesRef.current,
              updatedAt,
            })
          ).then(() => {
            pendingUserSaveRef.current = false;
          })
        );
      }
      if (pendingDaySaveRef.current) {
        tasks.push(
          saveCloudDayDoc(uid, buildCloudDayDoc(recordRef.current)).then(() => {
            pendingDaySaveRef.current = false;
          })
        );
      }
      void Promise.all(tasks)
        .then(() => {
          setCloudStatus('synced');
          setCloudError(null);
          setCloudLastSyncedAt(new Date().toISOString());
          showToast('Back online — synced pending changes.');
        })
        .catch((err) => {
          setCloudStatus('error');
          setCloudError(formatCloudErrorMessage(err));
        });
    } else {
      setCloudStatus('synced');
    }
  }, [isOnline]);

  // Keep signed-in devices in sync via Firestore snapshots ONLY after initial hydration succeeds
  useEffect(() => {
    if (!cloudUid || !cloudHydrated || !isOnline || !isFirebaseConfigured()) {
      return;
    }

    const fallbackUserDoc = buildCloudUserDoc({
      settings: getCurrentSettings(),
      defaultPreviewSlotId: recordRef.current.previewSlotId,
      customTemplates: customTemplatesRef.current,
    });

    const unsubUser = subscribeCloudUserDoc(
      cloudUid,
      fallbackUserDoc,
      (remoteUser) => {
        if (!cloudHydratedRef.current) return;
        if (pendingUserSaveRef.current) return;
        if (
          cloudUserUpdatedAtRef.current &&
          remoteUser.updatedAt <= cloudUserUpdatedAtRef.current
        ) {
          return;
        }
        cloudUserUpdatedAtRef.current = remoteUser.updatedAt;
        setTone(remoteUser.settings.tone);
        customTemplatesRef.current = remoteUser.customTemplates;
        setCustomTemplates(remoteUser.customTemplates);
        saveCustomTemplates(remoteUser.customTemplates);
        setCloudStatus('synced');
        setCloudLastSyncedAt(new Date().toISOString());
      },
      (err) => {
        if (!isOnlineRef.current) {
          setCloudStatus('offline');
        } else {
          setCloudStatus('error');
          setCloudError(formatCloudErrorMessage(err));
        }
      }
    );

    const unsubDay = subscribeCloudDayDoc(
      cloudUid,
      todayKey,
      (remoteDay) => {
        if (!cloudHydratedRef.current) return;
        if (pendingDaySaveRef.current) return;
        const local = recordRef.current;
        if (local.dateKey !== remoteDay.dateKey) return;
        if (local.updatedAt && remoteDay.updatedAt <= local.updatedAt) return;
        const merged: DailyRecord = {
          ...remoteDay,
          scheduledNotificationIds: local.scheduledNotificationIds,
        };
        recordRef.current = merged;
        setRecord(merged);
        saveDayRecord(merged);
        setCloudStatus('synced');
        setCloudLastSyncedAt(new Date().toISOString());
      },
      (err) => {
        if (!isOnlineRef.current) {
          setCloudStatus('offline');
        } else {
          setCloudStatus('error');
          setCloudError(formatCloudErrorMessage(err));
        }
      }
    );

    return () => {
      unsubUser();
      unsubDay();
    };
  }, [cloudUid, cloudHydrated, isOnline, todayKey]);

  // Initialize OneSignal Web Push cleanly on unified root / scope and sync confirmed routine tags
  useEffect(() => {
    if (!isOneSignalConfigured()) return;
    let active = true;
    void initOneSignal().then((os) => {
      if (!active || !os) return;
      const latest = recordRef.current;
      if (initialLoad.didRollover) {
        console.info(
          '[RoutineSync] Midnight rollover detected on load — clearing active_routine tag:',
          { newDate: latest.dateKey }
        );
      }
      syncConfirmedRoutineTags(latest.confirmedSlotId, latest.dateKey);
    });
    return () => {
      active = false;
    };
  }, [initialLoad.didRollover]);

  // Sync reading tone onto <html> and mobile status bar theme-color
  useEffect(() => {
    document.documentElement.setAttribute('data-tone', tone);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', TONE_THEME_COLOR[tone]);
    }
    try {
      window.localStorage.setItem(TONE_STORAGE_KEY, tone);
    } catch {
      // Ignore storage issues
    }
  }, [tone]);

  // Persist alerts toggle state
  useEffect(() => {
    try {
      window.localStorage.setItem(ALERTS_STORAGE_KEY, String(alertsEnabled));
    } catch {
      // Ignore storage issues
    }
  }, [alertsEnabled]);

  // Live 1-second clock tick
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Sync state with local device date (auto-resets ticks & confirmed slot at 12:00 AM midnight)
  useEffect(() => {
    const syncDateAndTags = (reason: 'visibility' | 'midnight') => {
      const currentNow = new Date();
      const currentKey = getRoutineDateKey(currentNow);
      setNow(currentNow);

      const latest = recordRef.current;
      if (latest.dateKey !== currentKey) {
        const previousScheduledIds = latest.scheduledNotificationIds;
        prevConfirmedBlockIdRef.current = null;
        lastAutoAttemptFpRef.current = null;
        updateSyncedScheduleMeta(null);
        setScheduleError(null);
        const fresh = loadDayRecord(currentKey);
        recordRef.current = fresh;
        setRecord(fresh);
        console.info('[RoutineSync] Midnight reset triggered:', {
          reason,
          previousDate: latest.dateKey,
          newDate: currentKey,
          confirmedSlotId: null,
          cancellingCount: previousScheduledIds.length,
        });
        if (isOneSignalConfigured()) {
          void initOneSignal().then((os) => {
            if (os) syncConfirmedRoutineTags(null, currentKey);
          });
        }
        if (previousScheduledIds.length > 0) {
          void scheduleRoutineOnServer({
            slotId: null,
            dateKey: currentKey,
            previousNotificationIds: previousScheduledIds,
          });
        }
        if (cloudUidRef.current && cloudHydratedRef.current) {
          void cleanupOldDayDocs(cloudUidRef.current, currentKey).catch(() => {
            // Non-critical background cleanup
          });
        }
        return;
      }

      if (reason === 'visibility' && isOneSignalConfigured()) {
        console.info('[RoutineSync] Tab resumed — syncing routine tags:', {
          dateKey: latest.dateKey,
          confirmedSlotId: latest.confirmedSlotId,
        });
        void initOneSignal().then((os) => {
          if (os) {
            syncConfirmedRoutineTags(latest.confirmedSlotId, latest.dateKey);
          }
        });
      }
    };

    // Check immediately when returning to the tab / app
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDateAndTags('visibility');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Lightweight timer targeting the exact next local midnight (12:00 AM)
    let midnightTimeoutId: number;
    const scheduleMidnightReset = () => {
      const delay = getMsUntilNextMidnight(new Date());
      midnightTimeoutId = window.setTimeout(() => {
        syncDateAndTags('midnight');
        scheduleMidnightReset();
      }, delay);
    };
    scheduleMidnightReset();

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearTimeout(midnightTimeoutId);
    };
  }, []);

  // Previewed routine drives what the user sees on screen (Morning, Afternoon, or Custom)
  const isCustomMode = record.previewMode === 'custom';
  const previewCase = useMemo(
    () =>
      isCustomMode
        ? buildCustomRoutineMeta(record.customBlocks)
        : TUITION_CASES[record.previewSlotId],
    [isCustomMode, record.customBlocks, record.previewSlotId]
  );
  const previewEffectiveBlocks = useMemo(
    () =>
      resolveEffectiveSchedule(
        previewCase.blocks,
        record.blockLogs,
        record.completedBlockIds
      ),
    [previewCase.blocks, record.blockLogs, record.completedBlockIds]
  );
  const live = useMemo(
    () => getLiveScheduleState(previewEffectiveBlocks, now),
    [previewEffectiveBlocks, now]
  );
  const targets = useMemo(
    () => calculateDayGoalTargets(previewCase.blocks),
    [previewCase.blocks]
  );
  const totals = useMemo(
    () =>
      calculateDayGoals(
        previewEffectiveBlocks,
        record.completedBlockIds,
        record.completedPrayers,
        record.blockLogs
      ),
    [
      previewEffectiveBlocks,
      record.completedBlockIds,
      record.completedPrayers,
      record.blockLogs,
    ]
  );

  // Confirmed routine (ONLY) drives live block-end alerts and OneSignal sync
  const confirmedCase = useMemo(() => {
    if (!record.confirmedSlotId) return null;
    if (record.confirmedSlotId === 'custom') {
      return buildCustomRoutineMeta(record.customBlocks);
    }
    return TUITION_CASES[record.confirmedSlotId];
  }, [record.confirmedSlotId, record.customBlocks]);
  const confirmedEffectiveBlocks = useMemo(
    () =>
      confirmedCase
        ? resolveEffectiveSchedule(
            confirmedCase.blocks,
            record.blockLogs,
            record.completedBlockIds
          )
        : [],
    [confirmedCase, record.blockLogs, record.completedBlockIds]
  );
  const confirmedLive = useMemo(
    () =>
      confirmedCase
        ? getLiveScheduleState(
            confirmedEffectiveBlocks.filter(
              (b) => b.effectiveStatus !== 'missed' && !b.autoMissed
            ),
            now
          )
        : null,
    [confirmedCase, confirmedEffectiveBlocks, now]
  );

  // Keep OneSignal next-block tags synced ONLY for the confirmed routine
  useEffect(() => {
    if (!alertsEnabled || !record.confirmedSlotId || !confirmedLive) return;
    const tags = buildRoutineTags(
      record.confirmedSlotId,
      confirmedLive.nextBlock
    );
    syncOneSignalTags(tags);
  }, [alertsEnabled, record.confirmedSlotId, confirmedLive?.nextBlock?.id]);

  // Detect when a block in the CONFIRMED routine ends live -> tag OneSignal + sound/vibrate/notify
  useEffect(() => {
    if (!confirmedCase || !confirmedLive || !record.confirmedSlotId) {
      prevConfirmedBlockIdRef.current = null;
      return;
    }

    const currentId = confirmedLive.currentBlock?.id ?? null;
    const prevId = prevConfirmedBlockIdRef.current;

    if (prevId && prevId !== currentId) {
      const endedBlock =
        confirmedEffectiveBlocks.find((b) => b.id === prevId) ?? null;
      if (
        endedBlock &&
        isBlockTimeComplete(endedBlock, confirmedLive.routineSeconds)
      ) {
        const nextUp = confirmedLive.currentBlock ?? confirmedLive.nextBlock;
        if (alertsEnabled) {
          syncOneSignalTags(
            buildRoutineTags(record.confirmedSlotId, nextUp, endedBlock)
          );
          void showBlockEndNotification(endedBlock, nextUp);
        }
      }
    }

    prevConfirmedBlockIdRef.current = currentId;
  }, [
    confirmedCase,
    confirmedEffectiveBlocks,
    confirmedLive,
    alertsEnabled,
    record.confirmedSlotId,
  ]);

  function persist(next: DailyRecord) {
    const stamped: DailyRecord = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    const prevSlot = recordRef.current.previewSlotId;
    recordRef.current = stamped;
    setRecord(stamped);
    saveDayRecord(stamped);
    queueCloudDaySave(stamped);
    if (stamped.previewSlotId !== prevSlot) {
      queueCloudUserSave({ defaultPreviewSlotId: stamped.previewSlotId });
    }
  }

  function updateCustomTemplates(blocks: RoutineBlock[]) {
    customTemplatesRef.current = blocks;
    setCustomTemplates(blocks);
    saveCustomTemplates(blocks);
    queueCloudUserSave({ customTemplates: blocks });
  }

  function handleSelectTone(nextTone: ReadingTone) {
    toneRef.current = nextTone;
    setTone(nextTone);
    queueCloudUserSave({
      settings: {
        ...getCurrentSettings(),
        tone: nextTone,
      },
    });
  }

  function handleCycleTone() {
    const idx = TONE_ORDER.indexOf(toneRef.current);
    const next = TONE_ORDER[(idx + 1) % TONE_ORDER.length];
    handleSelectTone(next);
  }

  function handleRetryConnection() {
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      setIsOnline(true);
    } else {
      setIsOnline(false);
    }
  }

  async function handleSubmitRoomCode(
    roomCode: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isOnlineRef.current) {
      return {
        ok: false,
        error: 'You’re offline and can’t unlock until you reconnect.',
      };
    }
    setCloudBusy(true);
    try {
      const res = await signInWithRoomCode(roomCode);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      return { ok: true };
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleSyncNow() {
    const uid = cloudUidRef.current;
    if (!uid) return;
    if (!isOnlineRef.current) {
      setCloudStatus('offline');
      showToast('You’re offline — changes will sync when you reconnect.', 'error');
      return;
    }
    setCloudBusy(true);
    setCloudStatus('syncing');
    setCloudError(null);
    try {
      if (needsInitialHydrationRef.current || !cloudHydratedRef.current) {
        await runCloudHydration(uid);
        return;
      }
      const updatedAt = new Date().toISOString();
      cloudUserUpdatedAtRef.current = updatedAt;
      const userDoc = buildCloudUserDoc({
        settings: getCurrentSettings(),
        defaultPreviewSlotId: recordRef.current.previewSlotId,
        customTemplates: customTemplatesRef.current,
        updatedAt,
      });
      await Promise.all([
        saveCloudUserDoc(uid, userDoc),
        saveCloudDayDoc(uid, buildCloudDayDoc(recordRef.current)),
      ]);
      pendingDaySaveRef.current = false;
      pendingUserSaveRef.current = false;
      void cleanupOldDayDocs(uid, recordRef.current.dateKey).catch(() => {
        // Non-critical background cleanup
      });
      setCloudStatus('synced');
      setCloudLastSyncedAt(updatedAt);
      showToast('Synced with cloud.');
    } catch (err) {
      setCloudStatus('error');
      setCloudError(formatCloudErrorMessage(err));
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleSignOutCloud() {
    setCloudBusy(true);
    try {
      if (daySaveTimerRef.current !== null) {
        window.clearTimeout(daySaveTimerRef.current);
        daySaveTimerRef.current = null;
      }
      if (userSaveTimerRef.current !== null) {
        window.clearTimeout(userSaveTimerRef.current);
        userSaveTimerRef.current = null;
      }
      if (autoRescheduleTimerRef.current !== null) {
        window.clearTimeout(autoRescheduleTimerRef.current);
        autoRescheduleTimerRef.current = null;
      }
      await signOutCloud();
      setSettingsOpen(false);
      showToast('Signed out. Local data stays on this device.');
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleEnableAlerts() {
    setAlertNotice(null);
    setAlertsBusy(true);
    try {
      const { outcome, usedOneSignal, subscriptionId } =
        await subscribeOneSignalAlerts();

      if (outcome === 'granted') {
        setAlertsEnabled(true);
        setAlertStage('test');
        playAlertChime();
        triggerDeviceVibration();
        const confirmedId = recordRef.current.confirmedSlotId;
        syncConfirmedRoutineTags(confirmedId, recordRef.current.dateKey);
        if (confirmedId) {
          const confirmedBase =
            confirmedId === 'custom'
              ? recordRef.current.customBlocks
              : TUITION_CASES[confirmedId].blocks;
          const confirmedResolved = resolveEffectiveSchedule(
            confirmedBase,
            recordRef.current.blockLogs,
            recordRef.current.completedBlockIds
          ).filter((b) => b.effectiveStatus !== 'missed' && !b.autoMissed);
          const cLive = getLiveScheduleState(confirmedResolved, new Date());
          syncOneSignalTags(buildRoutineTags(confirmedId, cLive.nextBlock));
        }
        const slotCopy = confirmedId
          ? getRoutineFriendlyLabel(confirmedId)
          : 'your routine once confirmed';
        setAlertNotice(
          usedOneSignal
            ? subscriptionId
              ? `Subscribed! Tap "Send Test Notification" to verify.`
              : `Alerts enabled for ${slotCopy}. Tap "Send Test Notification" to verify.`
            : `Local alerts enabled for ${slotCopy}. Tap "Send Test Notification" to verify.`
        );
      } else if (outcome === 'denied') {
        setAlertsEnabled(false);
        setAlertStage('enable');
        setAlertNotice(
          'Blocked in browser settings. Enable notifications in Chrome site permissions.'
        );
      } else if (outcome === 'unsupported') {
        setAlertsEnabled(false);
        setAlertStage('enable');
        setAlertNotice('Notifications are not supported in this browser.');
      } else {
        setAlertsEnabled(false);
        setAlertStage('enable');
        setAlertNotice('Permission dismissed. Tap "Enable Alerts" to try again.');
      }
    } catch {
      setAlertStage('enable');
      setAlertNotice('Could not enable alerts right now. Please try again.');
    } finally {
      setAlertsBusy(false);
    }
  }

  async function handleSendTestNotification() {
    setAlertNotice(null);
    setAlertsBusy(true);
    try {
      const ok = await sendTestNotification();
      setAlertStage('confirm');
      setAlertNotice(
        ok
          ? 'Test notification sent — tap "Received it ✓" once you see it.'
          : 'Played chime & vibration. Allow notifications in Chrome settings if no banner appeared.'
      );
    } finally {
      setAlertsBusy(false);
    }
  }

  function handleConfirmTestReceived() {
    try {
      window.localStorage.setItem(ALERTS_CONFIRMED_KEY, 'true');
    } catch {
      // Ignore storage issues
    }
    alertStageRef.current = 'confirmed';
    setAlertStage('confirmed');
    setAlertNotice(null);
    queueCloudUserSave({
      settings: {
        ...getCurrentSettings(),
        alertsConfirmed: true,
      },
    });
  }

  function handlePreviewSlot(slot: CaseId) {
    if (record.previewMode === slot && record.previewSlotId === slot) return;
    persist({
      ...record,
      previewSlotId: slot,
      previewMode: slot,
    });
  }

  function handleEnterCustomMode() {
    const baseBlocks =
      record.customBlocks.length > 0
        ? record.customBlocks
        : customTemplatesRef.current.length > 0
          ? cloneBlocksForCustomDay(customTemplatesRef.current)
          : cloneBlocksForCustomDay(TUITION_CASES[record.previewSlotId].blocks);
    persist({
      ...record,
      previewMode: 'custom',
      customBlocks: baseBlocks,
    });
  }

  function handleResetCustomFromSlot() {
    const freshBlocks = cloneBlocksForCustomDay(
      TUITION_CASES[record.previewSlotId].blocks
    );
    persist({
      ...record,
      previewMode: 'custom',
      customBlocks: freshBlocks,
    });
    updateCustomTemplates(freshBlocks);
    if (record.confirmedSlotId === 'custom') {
      setCustomDirty(true);
    }
    showToast(
      `Copied blocks from ${TUITION_CASES[record.previewSlotId].shortTime} into Custom / Off-Day.`
    );
  }

  function handleSaveCustomBlock(block: RoutineBlock) {
    const exists = record.customBlocks.some((b) => b.id === block.id);
    const nextBlocks = exists
      ? record.customBlocks.map((b) => (b.id === block.id ? block : b))
      : [...record.customBlocks, block];
    nextBlocks.sort((a, b) => a.startOffset - b.startOffset);
    persist({
      ...record,
      previewMode: 'custom',
      customBlocks: nextBlocks,
    });
    updateCustomTemplates(nextBlocks);
    if (record.confirmedSlotId === 'custom') {
      setCustomDirty(true);
    }
    showToast(exists ? 'Custom block updated.' : 'Custom block added for today.');
  }

  function handleDeleteCustomBlock(blockId: string) {
    const nextBlocks = record.customBlocks.filter((b) => b.id !== blockId);
    const nextLogs = { ...record.blockLogs };
    delete nextLogs[blockId];
    persist({
      ...record,
      customBlocks: nextBlocks,
      completedBlockIds: record.completedBlockIds.filter((id) => id !== blockId),
      blockLogs: nextLogs,
    });
    updateCustomTemplates(nextBlocks);
    if (record.confirmedSlotId === 'custom') {
      setCustomDirty(true);
    }
    showToast('Custom block removed.');
  }

  async function executeRoutineSchedule(params: {
    targetMode: RoutineViewMode;
    dateKey: string;
    showFeedback: boolean;
    isSwitch: boolean;
    prevConfirmed: RoutineViewMode | null;
    updateConfirmedState: boolean;
  }): Promise<boolean> {
    if (rescheduleInFlightRef.current) {
      reschedulePendingRef.current = {
        showFeedback:
          params.showFeedback || Boolean(reschedulePendingRef.current?.showFeedback),
        isSwitch: params.isSwitch || Boolean(reschedulePendingRef.current?.isSwitch),
      };
      return false;
    }

    if (!isOnlineRef.current) {
      const msg =
        'You’re offline — notification changes need internet and will sync when you reconnect.';
      if (params.updateConfirmedState) {
        const latest = recordRef.current;
        const isTargetCustom = params.targetMode === 'custom';
        prevConfirmedBlockIdRef.current = null;
        const nextRecord: DailyRecord = {
          ...latest,
          dateKey: params.dateKey,
          previewMode: params.targetMode,
          previewSlotId:
            params.targetMode === 'custom'
              ? latest.previewSlotId
              : params.targetMode,
          confirmedSlotId: params.targetMode,
        };
        persist(nextRecord);
        if (isTargetCustom) {
          setCustomDirty(false);
        }
      }
      updateSyncedScheduleMeta(null);
      setScheduleError(msg);
      if (params.showFeedback) {
        showToast(msg, 'error');
      }
      return false;
    }

    rescheduleInFlightRef.current = true;
    if (params.showFeedback) {
      setConfirmingRoutine(true);
    }

    try {
      if (isOneSignalConfigured()) {
        await initOneSignal();
      }

      const latest = recordRef.current;
      const isTargetCustom = params.targetMode === 'custom';
      const finalBlocks = getFinalBlocksForMode(
        params.targetMode,
        latest.customBlocks,
        latest.blockLogs
      );

      if (isTargetCustom && finalBlocks.length === 0) {
        const msg =
          latest.customBlocks.length === 0
            ? 'Add at least one block first to confirm your Custom routine.'
            : 'All custom blocks are dismissed. Restore or add a block to schedule reminders.';
        updateSyncedScheduleMeta(null);
        setScheduleError(msg);
        if (params.showFeedback) {
          showToast(msg, 'error');
        }
        return false;
      }

      const subscriptionId = getOneSignalSubscriptionId();
      if (!subscriptionId) {
        const msg =
          'Push alerts are not enabled on this device yet. Tap "Enable Alerts" first to schedule closed-app notifications.';
        updateSyncedScheduleMeta(null);
        setScheduleError(msg);
        if (params.showFeedback) {
          showToast(msg, 'error');
        }
        return false;
      }

      const fingerprint = computeScheduleFingerprint(
        params.dateKey,
        params.targetMode,
        finalBlocks
      );
      lastAutoAttemptFpRef.current = fingerprint;

      const res = await scheduleRoutineOnServer({
        slotId: params.targetMode,
        dateKey: params.dateKey,
        previousNotificationIds: latest.scheduledNotificationIds,
        blocks: finalBlocks,
      });

      const currentAfter = recordRef.current;

      if (!res.ok) {
        const errorMsg = res.error
          ? `Could not sync reminders: ${res.error}`
          : 'Could not sync reminders. Please try again.';
        console.error('[RoutineSync] Scheduling did not sync all blocks:', {
          targetMode: params.targetMode,
          error: res.error,
          futureCount: res.futureCount,
          scheduledCount: res.scheduledIds.length,
          oneSignalStatus: res.oneSignalStatus,
          oneSignalResponse: res.oneSignalResponse,
          failures: res.failures,
        });
        updateSyncedScheduleMeta(null);
        setScheduleError(errorMsg);
        // Save any IDs created before failure so the next retry cancels them cleanly
        if (res.scheduledIds.length > 0 || res.cancelledCount > 0) {
          const nextLocal: DailyRecord = {
            ...currentAfter,
            scheduledNotificationIds: res.scheduledIds,
          };
          recordRef.current = nextLocal;
          setRecord(nextLocal);
          saveDayRecord(nextLocal);
        }
        showToast(errorMsg, 'error');
        return false;
      }

      // Strictly only reached when ALL future blocks were scheduled cleanly
      const syncedMeta: SyncedScheduleMeta = {
        dateKey: params.dateKey,
        fingerprint,
        syncedAt: new Date().toISOString(),
        scheduledCount: res.scheduledIds.length,
        futureCount: res.futureCount ?? res.scheduledIds.length,
      };
      updateSyncedScheduleMeta(syncedMeta);
      setScheduleError(null);

      if (params.updateConfirmedState) {
        prevConfirmedBlockIdRef.current = null;
        const nextRecord: DailyRecord = {
          ...currentAfter,
          dateKey: params.dateKey,
          previewMode: params.targetMode,
          previewSlotId:
            params.targetMode === 'custom'
              ? currentAfter.previewSlotId
              : params.targetMode,
          confirmedSlotId: params.targetMode,
          scheduledNotificationIds: res.scheduledIds,
        };
        persist(nextRecord);
        if (isTargetCustom) {
          setCustomDirty(false);
        }
      } else {
        const nextLocal: DailyRecord = {
          ...currentAfter,
          scheduledNotificationIds: res.scheduledIds,
        };
        recordRef.current = nextLocal;
        setRecord(nextLocal);
        saveDayRecord(nextLocal);
        if (isTargetCustom) {
          setCustomDirty(false);
        }
      }

      const friendlyLabel = getRoutineFriendlyLabel(params.targetMode);
      console.info(
        params.isSwitch
          ? '[RoutineSync] Routine switched mid-day:'
          : '[RoutineSync] Routine notifications synced:',
        {
          dateKey: params.dateKey,
          previousSlotId: params.prevConfirmed,
          confirmedSlotId: params.targetMode,
          label: friendlyLabel,
          scheduledCount: res.scheduledIds.length,
          futureCount: res.futureCount,
          cancelledCount: res.cancelledCount,
          preservedTicks: currentAfter.completedBlockIds.length,
        }
      );

      if (isOneSignalConfigured()) {
        syncConfirmedRoutineTags(params.targetMode, params.dateKey);
        if (alertsEnabledRef.current) {
          const targetBase =
            params.targetMode === 'custom'
              ? currentAfter.customBlocks
              : TUITION_CASES[params.targetMode].blocks;
          const targetResolved = resolveEffectiveSchedule(
            targetBase,
            currentAfter.blockLogs,
            currentAfter.completedBlockIds
          ).filter((b) => b.effectiveStatus !== 'missed' && !b.autoMissed);
          const targetLive = getLiveScheduleState(targetResolved, new Date());
          syncOneSignalTags(
            buildRoutineTags(params.targetMode, targetLive.nextBlock)
          );
        }
      }

      if (params.showFeedback) {
        showToast(
          params.isSwitch
            ? `Switched routine to ${friendlyLabel}. Reminders updated.`
            : `Routine locked to ${friendlyLabel}. Reminders updated.`
        );
      } else {
        showToast('Schedule changed — notifications updated.');
      }
      return true;
    } finally {
      rescheduleInFlightRef.current = false;
      if (params.showFeedback) {
        setConfirmingRoutine(false);
      }
      const pending = reschedulePendingRef.current;
      if (pending) {
        reschedulePendingRef.current = null;
        const latest = recordRef.current;
        if (latest.confirmedSlotId) {
          void executeRoutineSchedule({
            targetMode: latest.confirmedSlotId,
            dateKey: latest.dateKey,
            showFeedback: pending.showFeedback,
            isSwitch: pending.isSwitch,
            prevConfirmed: latest.confirmedSlotId,
            updateConfirmedState: false,
          });
        }
      }
    }
  }

  // Compute deterministic fingerprint of today's CONFIRMED final block list
  const confirmedFinalBlocks = useMemo(() => {
    if (!record.confirmedSlotId) return [];
    return getFinalBlocksForMode(
      record.confirmedSlotId,
      record.customBlocks,
      record.blockLogs
    );
  }, [record.confirmedSlotId, record.customBlocks, record.blockLogs]);

  const confirmedFingerprint = useMemo(
    () =>
      computeScheduleFingerprint(
        todayKey,
        record.confirmedSlotId,
        confirmedFinalBlocks
      ),
    [todayKey, record.confirmedSlotId, confirmedFinalBlocks]
  );

  const isConfirmedSyncedOnDevice = Boolean(
    isOnline &&
      record.confirmedSlotId &&
      syncedScheduleMeta &&
      syncedScheduleMeta.dateKey === todayKey &&
      syncedScheduleMeta.fingerprint === confirmedFingerprint
  );

  // Automatically reschedule (or cancel) whenever today's confirmed routine,
  // edited times, custom blocks, or dismissed blocks change (local, cross-device, or reconnect)
  useEffect(() => {
    if (autoRescheduleTimerRef.current !== null) {
      window.clearTimeout(autoRescheduleTimerRef.current);
      autoRescheduleTimerRef.current = null;
    }

    if (!cloudUid) {
      return;
    }

    if (!isOnline) {
      if (record.confirmedSlotId) {
        const isStale =
          !syncedScheduleMetaRef.current ||
          syncedScheduleMetaRef.current.dateKey !== todayKey ||
          syncedScheduleMetaRef.current.fingerprint !== confirmedFingerprint;
        if (isStale) {
          setScheduleError(
            'You’re offline — notifications will reschedule when you reconnect.'
          );
        }
      }
      return;
    }

    if (!record.confirmedSlotId) {
      lastAutoAttemptFpRef.current = null;
      if (syncedScheduleMetaRef.current !== null) {
        updateSyncedScheduleMeta(null);
      }
      setScheduleError(null);
      if (record.scheduledNotificationIds.length > 0 && !rescheduleInFlightRef.current) {
        const idsToCancel = record.scheduledNotificationIds;
        rescheduleInFlightRef.current = true;
        void scheduleRoutineOnServer({
          slotId: null,
          dateKey: todayKey,
          previousNotificationIds: idsToCancel,
        })
          .then((res) => {
            if (res.ok) {
              const curr = recordRef.current;
              const cleared: DailyRecord = {
                ...curr,
                scheduledNotificationIds: [],
              };
              recordRef.current = cleared;
              setRecord(cleared);
              saveDayRecord(cleared);
            }
          })
          .finally(() => {
            rescheduleInFlightRef.current = false;
          });
      }
      return;
    }

    // Already synced for this exact fingerprint on THIS device
    if (
      syncedScheduleMetaRef.current &&
      syncedScheduleMetaRef.current.dateKey === todayKey &&
      syncedScheduleMetaRef.current.fingerprint === confirmedFingerprint
    ) {
      setScheduleError(null);
      return;
    }

    // Avoid looping on repeated automatic attempts for the exact same failed fingerprint
    if (lastAutoAttemptFpRef.current === confirmedFingerprint) {
      return;
    }

    autoRescheduleTimerRef.current = window.setTimeout(() => {
      autoRescheduleTimerRef.current = null;
      const latest = recordRef.current;
      if (!isOnlineRef.current || !latest.confirmedSlotId || latest.dateKey !== todayKey) {
        return;
      }
      void executeRoutineSchedule({
        targetMode: latest.confirmedSlotId,
        dateKey: todayKey,
        showFeedback: false,
        isSwitch: false,
        prevConfirmed: latest.confirmedSlotId,
        updateConfirmedState: false,
      });
    }, 650);

    return () => {
      if (autoRescheduleTimerRef.current !== null) {
        window.clearTimeout(autoRescheduleTimerRef.current);
        autoRescheduleTimerRef.current = null;
      }
    };
  }, [
    cloudUid,
    isOnline,
    record.confirmedSlotId,
    record.scheduledNotificationIds.length,
    confirmedFingerprint,
    todayKey,
    alertsEnabled,
  ]);

  async function handleConfirmRoutine() {
    if (confirmingRoutine) return;

    const targetMode = record.previewMode;
    const isTargetCustom = targetMode === 'custom';
    if (isTargetCustom && record.customBlocks.length === 0) {
      showToast(
        'Add at least one block first to confirm your Custom routine.',
        'error'
      );
      return;
    }

    const prevConfirmed = record.confirmedSlotId;
    const isSwitching =
      prevConfirmed !== null && prevConfirmed !== targetMode;

    // Reset auto-attempt guard so an explicit user click always retries cleanly
    lastAutoAttemptFpRef.current = null;
    await executeRoutineSchedule({
      targetMode,
      dateKey: todayKey,
      showFeedback: true,
      isSwitch: isSwitching,
      prevConfirmed,
      updateConfirmedState: true,
    });
  }

  function handleToggleBlock(blockId: string) {
    const block = previewEffectiveBlocks.find((b) => b.id === blockId);
    if (!block || block.autoMissed) return;
    const wasDone = block.effectiveStatus === 'done';
    if (!wasDone && !isBlockTimeComplete(block, live.routineSeconds)) {
      return;
    }
    const nextBlocks = wasDone
      ? record.completedBlockIds.filter((id) => id !== blockId)
      : Array.from(new Set([...record.completedBlockIds, blockId]));

    const nextLogs = { ...record.blockLogs };
    if (wasDone) {
      if (nextLogs[blockId]?.status === 'done') {
        delete nextLogs[blockId];
      }
    } else {
      nextLogs[blockId] = {
        status: 'done',
        updatedAt: new Date().toISOString(),
      };
    }

    let nextPrayers = [...record.completedPrayers];
    if (block.goals.prayers && block.goals.prayers.length > 0) {
      if (wasDone) {
        const removeSet = new Set(block.goals.prayers);
        nextPrayers = nextPrayers.filter((p) => !removeSet.has(p));
      } else {
        for (const p of block.goals.prayers) {
          if (!nextPrayers.includes(p)) {
            nextPrayers.push(p);
          }
        }
      }
    }

    persist({
      ...record,
      completedBlockIds: nextBlocks,
      completedPrayers: nextPrayers,
      blockLogs: nextLogs,
    });
  }

  function handleSaveAdjustment(blockId: string, log: BlockAdjustmentLog) {
    const block = previewCase.blocks.find((b) => b.id === blockId);
    const nextLogs = {
      ...record.blockLogs,
      [blockId]: log,
    };
    const removePrayers = new Set(block?.goals.prayers ?? []);
    persist({
      ...record,
      completedBlockIds: record.completedBlockIds.filter((id) => id !== blockId),
      completedPrayers:
        removePrayers.size > 0
          ? record.completedPrayers.filter((p) => !removePrayers.has(p))
          : record.completedPrayers,
      blockLogs: nextLogs,
    });
    showToast('Adjustment saved — schedule updated.');
  }

  function handleClearBlockLog(blockId: string) {
    const nextLogs = { ...record.blockLogs };
    delete nextLogs[blockId];
    persist({
      ...record,
      completedBlockIds: record.completedBlockIds.filter((id) => id !== blockId),
      blockLogs: nextLogs,
    });
    showToast('Adjustment undone — restored original times.');
  }

  function handleToggleMissed(blockId: string) {
    const effective = previewEffectiveBlocks.find((b) => b.id === blockId);
    if (effective?.autoMissed) return;
    const currentlyMissed = record.blockLogs[blockId]?.status === 'missed';
    const nextLogs = { ...record.blockLogs };
    const removePrayers = new Set(effective?.goals.prayers ?? []);
    if (currentlyMissed) {
      delete nextLogs[blockId];
    } else {
      nextLogs[blockId] = {
        status: 'missed',
        updatedAt: new Date().toISOString(),
      };
    }
    persist({
      ...record,
      completedBlockIds: record.completedBlockIds.filter((id) => id !== blockId),
      completedPrayers:
        !currentlyMissed && removePrayers.size > 0
          ? record.completedPrayers.filter((p) => !removePrayers.has(p))
          : record.completedPrayers,
      blockLogs: nextLogs,
    });
  }

  function handleTogglePrayer(prayer: PrayerItemId) {
    const wasDone = record.completedPrayers.includes(prayer);
    const ownerBlock = previewEffectiveBlocks.find((b) =>
      b.goals.prayers?.includes(prayer)
    );
    if (ownerBlock?.autoMissed) return;
    if (
      !wasDone &&
      ownerBlock &&
      !isBlockTimeComplete(ownerBlock, live.routineSeconds)
    ) {
      return;
    }
    const nextPrayers = wasDone
      ? record.completedPrayers.filter((p) => p !== prayer)
      : [...record.completedPrayers, prayer];

    let nextBlocks = [...record.completedBlockIds];
    const nextLogs = { ...record.blockLogs };
    if (
      ownerBlock &&
      ownerBlock.category === 'prayer' &&
      ownerBlock.goals.prayers
    ) {
      const allOwnerPrayersDone = ownerBlock.goals.prayers.every((p) =>
        nextPrayers.includes(p)
      );
      if (allOwnerPrayersDone && !nextBlocks.includes(ownerBlock.id)) {
        nextBlocks.push(ownerBlock.id);
        nextLogs[ownerBlock.id] = {
          status: 'done',
          updatedAt: new Date().toISOString(),
        };
      } else if (!allOwnerPrayersDone && nextBlocks.includes(ownerBlock.id)) {
        nextBlocks = nextBlocks.filter((id) => id !== ownerBlock.id);
        if (nextLogs[ownerBlock.id]?.status === 'done') {
          delete nextLogs[ownerBlock.id];
        }
      }
    }

    persist({
      ...record,
      completedBlockIds: nextBlocks,
      completedPrayers: nextPrayers,
      blockLogs: nextLogs,
    });
  }

  function handleConfirmReset(wipeCustomBlocks: boolean) {
    const shouldReturnToSlot = wipeCustomBlocks && record.previewMode === 'custom';
    const clearCustomConfirm =
      wipeCustomBlocks && record.confirmedSlotId === 'custom';
    persist({
      ...record,
      completedBlockIds: [],
      completedPrayers: [],
      blockLogs: {},
      customBlocks: wipeCustomBlocks ? [] : record.customBlocks,
      previewMode: shouldReturnToSlot ? record.previewSlotId : record.previewMode,
      confirmedSlotId: clearCustomConfirm ? null : record.confirmedSlotId,
    });
    if (wipeCustomBlocks) {
      setCustomDirty(false);
    }
    setResetOpen(false);
    showToast(
      wipeCustomBlocks
        ? 'Today’s logs and custom blocks cleared.'
        : 'Today’s logs cleared.'
    );
  }

  function handleJumpToBlock(blockId: string) {
    const el = document.getElementById(`block-${blockId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedBlockId(blockId);
      window.setTimeout(() => {
        setHighlightedBlockId((curr) => (curr === blockId ? null : curr));
      }, 1500);
    }
  }

  const hasAnyProgress =
    record.completedBlockIds.length > 0 ||
    record.completedPrayers.length > 0 ||
    Object.keys(record.blockLogs).length > 0 ||
    record.customBlocks.length > 0;
  const friendlyDate = formatFriendlyDate(todayKey);
  const showDownloadBtn = !isInstalled && (isInstallable || isIOS);
  const showAlertsFlow = alertStage !== 'confirmed';
  const showActionRow = showDownloadBtn || showAlertsFlow || Boolean(alertNotice);

  const isViewingConfirmed = isCustomMode
    ? record.confirmedSlotId === 'custom' && !customDirty
    : record.confirmedSlotId === record.previewSlotId;
  const isViewingConfirmedAndSynced =
    isViewingConfirmed && isConfirmedSyncedOnDevice;
  const hasConfirmedAnother =
    record.confirmedSlotId !== null && record.confirmedSlotId !== record.previewMode;
  const customHasNoBlocks = isCustomMode && record.customBlocks.length === 0;
  const confirmedShortLabel = record.confirmedSlotId
    ? record.confirmedSlotId === 'custom'
      ? 'Custom (Off-Day)'
      : TUITION_CASES[record.confirmedSlotId].shortTime
    : null;

  // Full-screen room code lock screen gate: app opens ONLY after successful sign-in
  if (!authReady || !cloudUid) {
    return (
      <LockScreen
        isOnline={isOnline}
        isConfigured={isFirebaseConfigured()}
        checkingAuth={!authReady}
        busy={cloudBusy}
        onUnlock={handleSubmitRoomCode}
        onRetryConnection={handleRetryConnection}
      />
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <Header
        dateLabel={friendlyDate}
        tone={tone}
        onCycleTone={handleCycleTone}
        onOpenReport={() => setReportOpen(true)}
        onOpenReset={() => setResetOpen(true)}
        hasAnyProgress={hasAnyProgress}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <OfflineBanner />

      <main className="safe-x mx-auto w-full max-w-5xl flex-1 pt-5 pb-12 sm:px-6 sm:pt-7 sm:pb-14 lg:px-8">
        <div className="space-y-6 sm:space-y-7">
          {/* Playful App Actions Bar: automatically vanishes once installed and alerts confirmed */}
          {showActionRow && (
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <PWAInstallButton />
                <AlertsFlowControls
                  stage={alertStage}
                  busy={alertsBusy}
                  onEnable={handleEnableAlerts}
                  onSendTest={handleSendTestNotification}
                  onConfirmReceived={handleConfirmTestReceived}
                />
              </div>

              {alertNotice && (
                <p
                  role="status"
                  aria-live="polite"
                  className="text-xs font-medium text-[var(--ink-muted)]"
                >
                  {alertNotice}
                </p>
              )}
            </div>
          )}

          {/* 1. Tuition Slot Picker (Preview vs. Confirmed Active Routine + Custom / Off-Day) */}
          <section
            aria-label="Choose and confirm today's tuition timing"
            className="space-y-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-display text-sm font-bold text-[var(--ink)]">
                Tuition Slot
              </h2>
              <span className="truncate text-xs font-medium text-[var(--ink-muted)] md:hidden">
                {friendlyDate}
              </span>
            </div>

            <div
              role="group"
              aria-label="Tuition timing options"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
            >
              {CASE_ORDER.map((slotId) => {
                const meta = TUITION_CASES[slotId];
                const isPreviewing =
                  !isCustomMode && record.previewSlotId === slotId;
                const isConfirmed = record.confirmedSlotId === slotId;
                return (
                  <button
                    key={slotId}
                    type="button"
                    aria-pressed={isPreviewing}
                    onClick={() => handlePreviewSlot(slotId)}
                    className={`relative flex min-h-[58px] min-w-0 flex-col items-start justify-center rounded-2xl px-3.5 py-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:px-4 ${
                      isPreviewing
                        ? 'btn-tactile-active bg-[#FFE7EE] text-[#232030]'
                        : 'btn-tactile bg-[var(--surface)] text-[var(--ink)] hover:brightness-[0.98]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="font-display text-sm font-extrabold leading-tight whitespace-nowrap sm:text-[15px]">
                        {meta.name}
                      </span>
                      {isConfirmed && (
                        <span
                          title="Active confirmed routine"
                          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#059669] text-white"
                        >
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <span
                      className={`w-full truncate text-[11px] font-semibold leading-tight ${
                        isPreviewing
                          ? 'text-[#9F1239]'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {meta.shortTime}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                aria-pressed={isCustomMode}
                onClick={handleEnterCustomMode}
                className={`flex min-h-[58px] min-w-0 flex-col items-start justify-center rounded-2xl px-3.5 py-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:px-4 ${
                  isCustomMode
                    ? 'btn-tactile-active bg-[#FEF3C7] text-[#232030]'
                    : 'btn-tactile bg-[var(--surface)] text-[var(--ink)] hover:brightness-[0.98]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span className="font-display text-sm font-extrabold leading-tight whitespace-nowrap sm:text-[15px]">
                    Custom
                  </span>
                  {record.confirmedSlotId === 'custom' ? (
                    <span
                      title="Active confirmed routine"
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#059669] text-white"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  ) : (
                    <SlidersHorizontal
                      className="h-3.5 w-3.5 shrink-0 opacity-75"
                      aria-hidden="true"
                    />
                  )}
                </div>
                <span
                  className={`w-full truncate text-[11px] font-semibold leading-tight ${
                    isCustomMode
                      ? 'text-[#92400E]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  Today only
                </span>
              </button>
            </div>

            {/* Custom / Off-Day Toolbar */}
            {isCustomMode && (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-[1.5px] border-[#D97706]/55 bg-[#FFF9EB] px-3.5 py-2.5 sm:px-4">
                <div className="min-w-0 text-xs font-medium text-[#7C3E00]">
                  <strong className="font-bold text-[#92400E]">
                    Custom / Off-Day active
                  </strong>{' '}
                  — edits apply only to today.
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCustomBlock(null);
                      setCustomModalOpen(true);
                    }}
                    className="btn-tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-bold text-white cursor-pointer hover:bg-[#047857]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add Block</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetCustomFromSlot}
                    className="btn-tactile inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Copy {TUITION_CASES[record.previewSlotId].shortTime}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Shared Confirm / Switch / Active Routine Row (works identically for Case A–D and Custom) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {isViewingConfirmedAndSynced ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl border-[1.5px] border-[#059669] bg-[#DDF6EC] px-4 py-2 font-display text-xs font-extrabold text-[#065F46] sm:text-[13px]"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-[#059669]"
                    aria-hidden="true"
                  />
                  <span>✓ Active Routine · Notifications synced</span>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={confirmingRoutine || customHasNoBlocks}
                  onClick={() => void handleConfirmRoutine()}
                  className="btn-tactile inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#059669] px-4 py-2.5 font-display text-xs font-extrabold text-white hover:brightness-[1.04] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:w-auto sm:px-5 sm:text-[13px]"
                >
                  {confirmingRoutine ? (
                    <>
                      <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                      <span>Confirming...</span>
                    </>
                  ) : hasConfirmedAnother ? (
                    <>
                      <RefreshCw className="h-4 w-4 shrink-0" />
                      <span>
                        Switch Routine to{' '}
                        {isCustomMode ? 'Custom (Off-Day)' : previewCase.shortTime}
                      </span>
                    </>
                  ) : isViewingConfirmed && !isConfirmedSyncedOnDevice ? (
                    <>
                      <RefreshCw className="h-4 w-4 shrink-0" />
                      <span>
                        {!isOnline ? 'Offline · Sync Pending' : 'Sync Notifications'}
                      </span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>Confirm This Routine for Today</span>
                    </>
                  )}
                </button>
              )}

              {customHasNoBlocks ? (
                <span className="text-xs font-medium text-[#92400E]">
                  Add at least one block first to confirm your Custom routine.
                </span>
              ) : isViewingConfirmed && scheduleError ? (
                <span role="alert" className="text-xs font-medium text-[#9F1239]">
                  {scheduleError}
                </span>
              ) : hasConfirmedAnother && confirmedShortLabel ? (
                <span className="text-xs font-medium text-[var(--ink-muted)]">
                  Previewing{' '}
                  {isCustomMode ? 'Custom (Off-Day)' : previewCase.shortTime} ·
                  Currently synced to{' '}
                  <strong className="font-bold text-[var(--ink)]">
                    {confirmedShortLabel}
                  </strong>
                </span>
              ) : isCustomMode && customDirty ? (
                <span className="text-xs font-medium text-[#92400E]">
                  Custom blocks changed — tap Confirm to re-sync reminders.
                </span>
              ) : null}
            </div>
          </section>

          {/* 2. Dominant Anchor: Right Now Live Block + Mascot Buddy */}
          <HeroSpotlight
            now={now}
            live={live}
            activeCase={previewCase}
            totals={totals}
            effectiveBlocks={previewEffectiveBlocks}
            onToggleBlock={handleToggleBlock}
            onJumpToBlock={handleJumpToBlock}
          />

          {/* 3. Daily Goals Strip */}
          <DailyGoalsStrip totals={totals} targets={targets} />

          {/* 4. Compact 24-Hour Day Timeline */}
          <DayRibbon
            blocks={previewEffectiveBlocks}
            routineSeconds={live.routineSeconds}
            activeBlockId={live.currentBlock?.id ?? null}
            onJumpToBlock={handleJumpToBlock}
          />

          {/* 5. Bordered Timetable Checklist */}
          <TimetableList
            activeCase={previewCase}
            blocks={previewEffectiveBlocks}
            isCustomMode={isCustomMode}
            routineSeconds={live.routineSeconds}
            activeBlockId={live.currentBlock?.id ?? null}
            nextBlockId={live.nextBlock?.id ?? null}
            secondsLeftInActive={live.secondsLeft}
            completedPrayers={record.completedPrayers}
            blockLogs={record.blockLogs}
            highlightedBlockId={highlightedBlockId}
            onToggleBlock={handleToggleBlock}
            onTogglePrayer={handleTogglePrayer}
            onOpenAdjust={(block) => setAdjustingBlock(block)}
            onToggleMissed={handleToggleMissed}
            onEditCustomBlock={(block) => {
              const base =
                record.customBlocks.find((b) => b.id === block.id) ?? block;
              setEditingCustomBlock(base);
              setCustomModalOpen(true);
            }}
            onDeleteCustomBlock={handleDeleteCustomBlock}
          />
        </div>
      </main>

      <footer className="safe-b border-t-[1.5px] border-[var(--border-strong)] bg-[var(--paper)]">
        <div className="safe-x mx-auto flex max-w-5xl items-center justify-center py-4 text-xs font-medium text-[var(--ink-muted)] sm:px-6 lg:px-8">
          <span>Daybook · Offline-ready & saved locally</span>
        </div>
      </footer>

      <ResetModal
        open={resetOpen}
        dateLabel={friendlyDate}
        hasCustomBlocks={record.customBlocks.length > 0}
        onCancel={() => setResetOpen(false)}
        onConfirm={handleConfirmReset}
      />

      <AdjustBlockModal
        block={adjustingBlock}
        existingLog={
          adjustingBlock ? record.blockLogs[adjustingBlock.id] : undefined
        }
        onClose={() => setAdjustingBlock(null)}
        onSave={handleSaveAdjustment}
        onClear={handleClearBlockLog}
      />

      <CustomBlockModal
        open={customModalOpen}
        editingBlock={editingCustomBlock}
        onClose={() => {
          setCustomModalOpen(false);
          setEditingCustomBlock(null);
        }}
        onSave={handleSaveCustomBlock}
      />

      <DailyReportModal
        open={reportOpen}
        dateKey={todayKey}
        dateLabel={friendlyDate}
        activeCase={previewCase}
        blocks={previewEffectiveBlocks}
        totals={totals}
        onClose={() => setReportOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        uid={cloudUid}
        isOnline={isOnline}
        tone={tone}
        syncStatus={cloudStatus}
        lastSyncedAt={cloudLastSyncedAt}
        syncError={cloudError}
        busy={cloudBusy}
        onClose={() => setSettingsOpen(false)}
        onSelectTone={handleSelectTone}
        onSyncNow={handleSyncNow}
        onSignOut={handleSignOutCloud}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="safe-b pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
        >
          <div
            className={`pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border-[1.5px] px-4 py-3 text-xs font-bold sm:text-[13px] ${
              toast.tone === 'error'
                ? 'border-[#BE123C] bg-[#FFE7EE] text-[#9F1239] shadow-[0_6px_0_rgba(159,18,57,0.14)]'
                : 'border-[#059669] bg-[#DDF6EC] text-[#065F46] shadow-[0_6px_0_rgba(6,95,70,0.14)]'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className={`ml-1 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg ${
                toast.tone === 'error'
                  ? 'text-[#9F1239] hover:bg-[#BE123C]/10'
                  : 'text-[#065F46] hover:bg-[#059669]/10'
              }`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
