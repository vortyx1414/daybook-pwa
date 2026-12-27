import { useEffect, useMemo, useRef, useState } from 'react';
import {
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
  PrayerItemId,
  RoutineBlock,
  TUITION_CASES,
  calculateDayGoals,
  formatFriendlyDate,
  getLiveScheduleState,
  getMsUntilNextMidnight,
  getRoutineDateKey,
  isBlockTimeComplete,
} from './data/schedule';
import {
  BlockAdjustmentLog,
  DailyRecord,
  buildCustomRoutineMeta,
  cloneBlocksForCustomDay,
  loadDayRecord,
  loadDayRecordWithMeta,
  saveDayRecord,
} from './lib/storage';
import {
  buildRoutineTags,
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
import { Header, ReadingTone } from './components/Header';
import { HeroSpotlight } from './components/HeroSpotlight';
import { DailyGoalsStrip } from './components/DailyGoalsStrip';
import { DayRibbon } from './components/DayRibbon';
import { TimetableList } from './components/TimetableList';
import { ResetModal } from './components/ResetModal';
import { AdjustBlockModal } from './components/AdjustBlockModal';
import { CustomBlockModal } from './components/CustomBlockModal';
import { DailyReportModal } from './components/DailyReportModal';
import {
  AlertSetupStage,
  AlertsFlowControls,
  OfflineBanner,
  PWAInstallButton,
} from './components/PWAControls';
import { usePWAInstall } from './hooks/usePWA';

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
  const [adjustingBlock, setAdjustingBlock] = useState<RoutineBlock | null>(
    null
  );
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [editingCustomBlock, setEditingCustomBlock] =
    useState<RoutineBlock | null>(null);
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(
    null
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Track previous active block ID of the CONFIRMED routine for block-end alerts
  const prevConfirmedBlockIdRef = useRef<string | null>(null);

  function showToast(message: string) {
    setToastMessage(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 4200);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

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

  // Previewed routine drives what the user sees on screen (standard slot OR Custom / Off-Day)
  const isCustomMode = record.previewMode === 'custom';
  const previewCase = useMemo(
    () =>
      isCustomMode
        ? buildCustomRoutineMeta(record.customBlocks)
        : TUITION_CASES[record.previewSlotId],
    [isCustomMode, record.customBlocks, record.previewSlotId]
  );
  const live = useMemo(
    () => getLiveScheduleState(previewCase.blocks, now),
    [previewCase.blocks, now]
  );
  const totals = useMemo(
    () =>
      calculateDayGoals(
        previewCase.blocks,
        record.completedBlockIds,
        record.completedPrayers
      ),
    [previewCase.blocks, record.completedBlockIds, record.completedPrayers]
  );

  // Confirmed routine (ONLY) drives live block-end alerts and OneSignal sync
  const confirmedCase = record.confirmedSlotId
    ? TUITION_CASES[record.confirmedSlotId]
    : null;
  const confirmedLive = useMemo(
    () =>
      confirmedCase ? getLiveScheduleState(confirmedCase.blocks, now) : null,
    [confirmedCase, now]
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
        confirmedCase.blocks.find((b) => b.id === prevId) ?? null;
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
    confirmedLive,
    alertsEnabled,
    record.confirmedSlotId,
  ]);

  function persist(next: DailyRecord) {
    recordRef.current = next;
    setRecord(next);
    saveDayRecord(next);
  }

  function handleCycleTone() {
    setTone((curr) => {
      const idx = TONE_ORDER.indexOf(curr);
      return TONE_ORDER[(idx + 1) % TONE_ORDER.length];
    });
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
          const cLive = getLiveScheduleState(
            TUITION_CASES[confirmedId].blocks,
            new Date()
          );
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
    setAlertStage('confirmed');
    setAlertNotice(null);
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
    showToast('Custom block removed.');
  }

  function handleConfirmRoutine() {
    const targetSlot = record.previewSlotId;
    const prevConfirmed = record.confirmedSlotId;
    const previousScheduledIds = record.scheduledNotificationIds;
    const isSwitching =
      prevConfirmed !== null && prevConfirmed !== targetSlot;
    const friendlyLabel = getRoutineFriendlyLabel(targetSlot);

    // Reset previous block-end tracker so the newly confirmed routine starts fresh
    prevConfirmedBlockIdRef.current = null;

    // Preserve completed ticks, logs & custom blocks intact on switch
    // Clear old scheduledNotificationIds optimistically until server returns the new batch
    const nextRecord: DailyRecord = {
      ...record,
      dateKey: todayKey,
      previewSlotId: targetSlot,
      previewMode: targetSlot,
      confirmedSlotId: targetSlot,
      scheduledNotificationIds: [],
    };
    persist(nextRecord);

    console.info(
      isSwitching
        ? '[RoutineSync] Routine switched mid-day:'
        : '[RoutineSync] Routine confirmed for today:',
      {
        dateKey: todayKey,
        previousSlotId: prevConfirmed,
        confirmedSlotId: targetSlot,
        label: friendlyLabel,
        preservedTicks: record.completedBlockIds.length,
        previousScheduledCount: previousScheduledIds.length,
      }
    );

    const targetLive = getLiveScheduleState(
      TUITION_CASES[targetSlot].blocks,
      new Date()
    );
    const syncBackupTags = () => {
      syncConfirmedRoutineTags(targetSlot, todayKey);
      if (alertsEnabled) {
        syncOneSignalTags(buildRoutineTags(targetSlot, targetLive.nextBlock));
      }
    };

    const runServerSchedule = async () => {
      if (isOneSignalConfigured()) {
        await initOneSignal();
        syncBackupTags();
      }
      const res = await scheduleRoutineOnServer({
        slotId: targetSlot,
        dateKey: todayKey,
        previousNotificationIds: previousScheduledIds,
      });
      if (res.ok) {
        const latest = recordRef.current;
        if (
          latest.dateKey === todayKey &&
          latest.confirmedSlotId === targetSlot
        ) {
          persist({
            ...latest,
            scheduledNotificationIds: res.scheduledIds,
          });
        }
      }
    };
    void runServerSchedule();

    showToast(
      isSwitching
        ? `Switched routine to ${friendlyLabel}. Reminders updated.`
        : `Routine locked to ${friendlyLabel}. Reminders updated.`
    );
  }

  function handleToggleBlock(blockId: string) {
    const block = previewCase.blocks.find((b) => b.id === blockId);
    if (!block) return;
    const wasDone = record.completedBlockIds.includes(blockId);
    if (!wasDone && !isBlockTimeComplete(block, live.routineSeconds)) {
      return;
    }
    const nextBlocks = wasDone
      ? record.completedBlockIds.filter((id) => id !== blockId)
      : [...record.completedBlockIds, blockId];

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

    // Keep prayer checks cleanly in sync when toggling a block that holds prayers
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
    const nextLogs = {
      ...record.blockLogs,
      [blockId]: log,
    };
    persist({
      ...record,
      completedBlockIds: record.completedBlockIds.filter((id) => id !== blockId),
      blockLogs: nextLogs,
    });
    showToast('Adjustment logged for today.');
  }

  function handleClearBlockLog(blockId: string) {
    const nextLogs = { ...record.blockLogs };
    delete nextLogs[blockId];
    persist({
      ...record,
      completedBlockIds: record.completedBlockIds.filter((id) => id !== blockId),
      blockLogs: nextLogs,
    });
  }

  function handleToggleMissed(blockId: string) {
    const currentlyMissed = record.blockLogs[blockId]?.status === 'missed';
    const nextLogs = { ...record.blockLogs };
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
      blockLogs: nextLogs,
    });
  }

  function handleTogglePrayer(prayer: PrayerItemId) {
    const wasDone = record.completedPrayers.includes(prayer);
    const ownerBlock = previewCase.blocks.find((b) =>
      b.goals.prayers?.includes(prayer)
    );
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
    persist({
      ...record,
      completedBlockIds: [],
      completedPrayers: [],
      blockLogs: {},
      customBlocks: wipeCustomBlocks ? [] : record.customBlocks,
      previewMode: shouldReturnToSlot ? record.previewSlotId : record.previewMode,
    });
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

  const isViewingConfirmed =
    !isCustomMode && record.confirmedSlotId === record.previewSlotId;
  const hasConfirmedAnother =
    !isCustomMode && record.confirmedSlotId !== null && !isViewingConfirmed;

  return (
    <div className="flex min-h-[100dvh] flex-col">
      <Header
        dateLabel={friendlyDate}
        tone={tone}
        onCycleTone={handleCycleTone}
        onOpenReport={() => setReportOpen(true)}
        onOpenReset={() => setResetOpen(true)}
        hasAnyProgress={hasAnyProgress}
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
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-5"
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
                    className={`relative flex min-h-[58px] min-w-0 flex-col items-start justify-center rounded-2xl px-3 py-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:px-3.5 ${
                      isPreviewing
                        ? 'btn-tactile-active bg-[#FFE7EE] text-[#232030]'
                        : 'btn-tactile bg-[var(--surface)] text-[var(--ink)] hover:brightness-[0.98]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="font-display text-sm font-extrabold leading-tight whitespace-nowrap sm:text-[15px]">
                        {meta.shortTime}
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
                      {meta.caseLabel} · {meta.name.replace(' Tuition', '')}
                    </span>
                  </button>
                );
              })}

              {/* 5th option: Custom / Off-Day mode (day-only copy, master templates stay intact) */}
              <button
                type="button"
                aria-pressed={isCustomMode}
                onClick={handleEnterCustomMode}
                className={`col-span-2 flex min-h-[58px] min-w-0 flex-col items-start justify-center rounded-2xl px-3 py-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:col-span-1 sm:px-3.5 ${
                  isCustomMode
                    ? 'btn-tactile-active bg-[#FEF3C7] text-[#232030]'
                    : 'btn-tactile bg-[var(--surface)] text-[var(--ink)] hover:brightness-[0.98]'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span className="font-display text-sm font-extrabold leading-tight whitespace-nowrap sm:text-[15px]">
                    Custom
                  </span>
                  <SlidersHorizontal
                    className="h-3.5 w-3.5 shrink-0 opacity-75"
                    aria-hidden="true"
                  />
                </div>
                <span
                  className={`w-full truncate text-[11px] font-semibold leading-tight ${
                    isCustomMode
                      ? 'text-[#92400E]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  Off-Day plan
                </span>
              </button>
            </div>

            {/* Confirm / Switch Row (standard slots) OR Custom / Off-Day Toolbar */}
            {isCustomMode ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-[1.5px] border-[#D97706]/55 bg-[#FFF9EB] px-3.5 py-2.5 sm:px-4">
                <div className="min-w-0 text-xs font-medium text-[#7C3E00]">
                  <strong className="font-bold text-[#92400E]">
                    Custom / Off-Day active
                  </strong>{' '}
                  — edits apply only to today.
                  {record.confirmedSlotId && (
                    <span>
                      {' '}
                      Push alerts stay synced to{' '}
                      <strong className="font-bold">
                        {TUITION_CASES[record.confirmedSlotId].shortTime}
                      </strong>
                      .
                    </span>
                  )}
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
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {isViewingConfirmed ? (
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
                    onClick={handleConfirmRoutine}
                    className="btn-tactile inline-flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#059669] px-4 py-2.5 font-display text-xs font-extrabold text-white hover:brightness-[1.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ink)] sm:w-auto sm:px-5 sm:text-[13px]"
                  >
                    {hasConfirmedAnother ? (
                      <>
                        <RefreshCw className="h-4 w-4 shrink-0" />
                        <span>Switch Routine to {previewCase.shortTime}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>Confirm This Routine for Today</span>
                      </>
                    )}
                  </button>
                )}

                {hasConfirmedAnother && record.confirmedSlotId && (
                  <span className="text-xs font-medium text-[var(--ink-muted)]">
                    Previewing {previewCase.shortTime} · Currently synced to{' '}
                    <strong className="font-bold text-[var(--ink)]">
                      {TUITION_CASES[record.confirmedSlotId].shortTime}
                    </strong>
                  </span>
                )}
              </div>
            )}
          </section>

          {/* 2. Dominant Anchor: Right Now Live Block + Mascot Buddy */}
          <HeroSpotlight
            now={now}
            live={live}
            activeCase={previewCase}
            totals={totals}
            completedBlockIds={record.completedBlockIds}
            onToggleBlock={handleToggleBlock}
            onJumpToBlock={handleJumpToBlock}
          />

          {/* 3. Daily Goals Strip */}
          <DailyGoalsStrip totals={totals} />

          {/* 4. Compact 24-Hour Day Timeline */}
          <DayRibbon
            blocks={previewCase.blocks}
            routineSeconds={live.routineSeconds}
            completedBlockIds={record.completedBlockIds}
            activeBlockId={live.currentBlock?.id ?? null}
            onJumpToBlock={handleJumpToBlock}
          />

          {/* 5. Bordered Timetable Checklist */}
          <TimetableList
            activeCase={previewCase}
            isCustomMode={isCustomMode}
            routineSeconds={live.routineSeconds}
            activeBlockId={live.currentBlock?.id ?? null}
            nextBlockId={live.nextBlock?.id ?? null}
            secondsLeftInActive={live.secondsLeft}
            completedBlockIds={record.completedBlockIds}
            completedPrayers={record.completedPrayers}
            blockLogs={record.blockLogs}
            highlightedBlockId={highlightedBlockId}
            onToggleBlock={handleToggleBlock}
            onTogglePrayer={handleTogglePrayer}
            onOpenAdjust={(block) => setAdjustingBlock(block)}
            onToggleMissed={handleToggleMissed}
            onEditCustomBlock={(block) => {
              setEditingCustomBlock(block);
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
        completedBlockIds={record.completedBlockIds}
        blockLogs={record.blockLogs}
        onClose={() => setReportOpen(false)}
      />

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="safe-b pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border-[1.5px] border-[#059669] bg-[#DDF6EC] px-4 py-3 text-xs font-bold text-[#065F46] shadow-[0_6px_0_rgba(6,95,70,0.14)] sm:text-[13px]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toastMessage}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToastMessage(null)}
              className="ml-1 inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#065F46] hover:bg-[#059669]/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
