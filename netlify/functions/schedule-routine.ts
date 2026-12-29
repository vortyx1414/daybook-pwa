type RoutineTagSlug = 'morning' | 'afternoon' | 'custom';

type CategoryId =
  | 'neet'
  | 'boards'
  | 'server'
  | 'prayer'
  | 'tuition'
  | 'break'
  | 'sleep';

interface NetlifyEvent {
  httpMethod: string;
  headers: Record<string, string | undefined>;
  body: string | null;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

interface ScheduleRoutineRequestBody {
  slotId?: unknown;
  routineType?: unknown;
  dateKey?: unknown;
  subscriptionId?: unknown;
  previousNotificationIds?: unknown;
  timezone?: unknown;
  timezoneOffset?: unknown;
  blocks?: unknown;
  customBlocks?: unknown;
}

interface SchedulableBlock {
  id: string;
  title: string;
  start: string;
  end: string;
  category: CategoryId;
}

const VALID_ROUTINE_SLUGS = new Set<RoutineTagSlug>([
  'morning',
  'afternoon',
  'custom',
]);

const VALID_CATEGORIES = new Set<CategoryId>([
  'neet',
  'boards',
  'server',
  'prayer',
  'tuition',
  'break',
  'sleep',
]);

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const TZ_OFFSET_PATTERN = /^([+-])(\d{2}):(\d{2})$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;
const SAFE_BLOCK_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const MAX_CANCEL_IDS = 60;
const MAX_BLOCKS = 40;
const DEFAULT_TIMEZONE = 'Asia/Kolkata';

function getCategoryFallbackSubtitle(category: CategoryId): string {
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

function resolveAllowedOrigin(
  requestOrigin: string | undefined,
  headers: Record<string, string | undefined>
): string {
  if (!requestOrigin) return '';

  const allowed = new Set<string>();
  const envUrls = [process.env.URL, process.env.DEPLOY_PRIME_URL];
  for (const raw of envUrls) {
    if (raw) {
      try {
        allowed.add(new URL(raw).origin);
      } catch {
        // Ignore malformed env URL
      }
    }
  }

  const host = headers['x-forwarded-host'] || headers.host;
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }

  if (allowed.has(requestOrigin)) {
    return requestOrigin;
  }

  try {
    const parsed = new URL(requestOrigin);
    if (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return requestOrigin;
    }
  } catch {
    return '';
  }

  return '';
}

function buildCorsHeaders(
  origin: string | undefined,
  reqHeaders: Record<string, string | undefined>
): Record<string, string> {
  const allowedOrigin = resolveAllowedOrigin(origin, reqHeaders);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }
  return headers;
}

function jsonResponse(
  statusCode: number,
  payload: Record<string, unknown>,
  corsHeaders: Record<string, string>
): NetlifyResponse {
  return {
    statusCode,
    headers: corsHeaders,
    body: JSON.stringify(payload),
  };
}

function validateTimeZone(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    return DEFAULT_TIMEZONE;
  }
  const candidate = raw.trim();
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getTimeZoneOffsetMs(utcMs: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const parts = dtf.formatToParts(new Date(utcMs));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const localAsUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    hour,
    map.minute,
    map.second
  );
  return localAsUtc - utcMs;
}

function parseOffsetToMs(raw: unknown): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(TZ_OFFSET_PATTERN);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const hours = Number(match[2]);
  const mins = Number(match[3]);
  if (hours > 14 || mins > 59) return null;
  return sign * (hours * 60 + mins) * 60 * 1000;
}

function sanitizeBlocks(raw: unknown): {
  blocks: SchedulableBlock[];
  invalidCount: number;
} {
  if (!Array.isArray(raw)) {
    return { blocks: [], invalidCount: 1 };
  }
  const cleaned: SchedulableBlock[] = [];
  let invalidCount = 0;

  for (let i = 0; i < raw.length && cleaned.length < MAX_BLOCKS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      invalidCount += 1;
      continue;
    }
    const b = item as Record<string, unknown>;
    const title = typeof b.title === 'string' ? b.title.trim().slice(0, 120) : '';
    const start = typeof b.start === 'string' ? b.start.trim() : '';
    const rawEnd = typeof b.end === 'string' ? b.end.trim() : '';

    if (!title || !TIME_HHMM_PATTERN.test(start)) {
      invalidCount += 1;
      continue;
    }
    if (rawEnd && !TIME_HHMM_PATTERN.test(rawEnd)) {
      invalidCount += 1;
      continue;
    }
    const safeEnd = rawEnd || start;
    const id =
      typeof b.id === 'string' && SAFE_BLOCK_ID_PATTERN.test(b.id.trim())
        ? b.id.trim()
        : `block-${i}`;
    const category: CategoryId =
      typeof b.category === 'string' &&
      VALID_CATEGORIES.has(b.category as CategoryId)
        ? (b.category as CategoryId)
        : 'break';
    cleaned.push({ id, title, start, end: safeEnd, category });
  }
  return { blocks: cleaned, invalidCount };
}

/**
 * Converts a local calendar date (YYYY-MM-DD) and wall-clock time (HH:MM)
 * inside the user's IANA timezone (or explicit offset fallback) into UTC Date.
 */
function zonedWallClockToUtc(
  dateKey: string,
  hhmm: string,
  timeZone: string,
  explicitOffsetMs: number | null
): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = hhmm.split(':').map(Number);
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0);

  if (timeZone !== DEFAULT_TIMEZONE || explicitOffsetMs === null) {
    const firstOffset = getTimeZoneOffsetMs(naiveUtc, timeZone);
    let targetUtc = naiveUtc - firstOffset;
    const secondOffset = getTimeZoneOffsetMs(targetUtc, timeZone);
    if (secondOffset !== firstOffset) {
      targetUtc = naiveUtc - secondOffset;
    }
    return new Date(targetUtc);
  }

  return new Date(naiveUtc - explicitOffsetMs);
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  const corsHeaders = buildCorsHeaders(event.headers.origin, event.headers);

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: corsHeaders,
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(
      405,
      { ok: false, error: 'Method not allowed. Use POST.' },
      corsHeaders
    );
  }

  const appId = (
    process.env.ONESIGNAL_APP_ID ||
    process.env.VITE_ONESIGNAL_APP_ID ||
    ''
  ).trim();
  const restApiKey = (process.env.ONESIGNAL_REST_API_KEY || '').trim();

  if (!restApiKey) {
    return jsonResponse(
      500,
      {
        ok: false,
        error:
          'Server is missing ONESIGNAL_REST_API_KEY. Add it in Netlify Environment Variables.',
      },
      corsHeaders
    );
  }

  if (!appId) {
    return jsonResponse(
      500,
      {
        ok: false,
        error:
          'Server is missing ONESIGNAL_APP_ID. Add it in Netlify Environment Variables.',
      },
      corsHeaders
    );
  }

  let parsedBody: ScheduleRoutineRequestBody;
  try {
    parsedBody = event.body ? JSON.parse(event.body) : {};
  } catch {
    return jsonResponse(
      400,
      { ok: false, error: 'Invalid JSON request body.' },
      corsHeaders
    );
  }

  const rawSlotId = parsedBody.slotId;
  const isCustomRoutineType = parsedBody.routineType === 'custom';
  let slotSlug: RoutineTagSlug | null = null;

  if (isCustomRoutineType || rawSlotId === 'custom') {
    slotSlug = 'custom';
  } else if (rawSlotId === null || rawSlotId === undefined) {
    slotSlug = null;
  } else if (
    typeof rawSlotId === 'string' &&
    VALID_ROUTINE_SLUGS.has(rawSlotId as RoutineTagSlug)
  ) {
    slotSlug = rawSlotId as RoutineTagSlug;
  } else {
    return jsonResponse(
      400,
      {
        ok: false,
        error: 'Invalid slotId. Expected "morning", "afternoon", "custom", or null.',
      },
      corsHeaders
    );
  }

  if (
    typeof parsedBody.dateKey !== 'string' ||
    !DATE_KEY_PATTERN.test(parsedBody.dateKey)
  ) {
    return jsonResponse(
      400,
      { ok: false, error: 'Invalid dateKey. Expected YYYY-MM-DD.' },
      corsHeaders
    );
  }
  const dateKey = parsedBody.dateKey;

  const timezone = validateTimeZone(parsedBody.timezone);
  const explicitOffsetMs = parseOffsetToMs(parsedBody.timezoneOffset);

  const subscriptionId =
    typeof parsedBody.subscriptionId === 'string' &&
    SAFE_ID_PATTERN.test(parsedBody.subscriptionId.trim())
      ? parsedBody.subscriptionId.trim()
      : undefined;

  const previousIds: string[] = Array.isArray(parsedBody.previousNotificationIds)
    ? Array.from(
        new Set(
          parsedBody.previousNotificationIds
            .filter(
              (id): id is string =>
                typeof id === 'string' && SAFE_ID_PATTERN.test(id.trim())
            )
            .map((id) => id.trim())
        )
      ).slice(0, MAX_CANCEL_IDS)
    : [];

  const authHeader = `Key ${restApiKey}`;

  // Step A: Cancel all previously scheduled alerts for THIS device BEFORE creating new ones
  let cancelledCount = 0;
  if (previousIds.length > 0) {
    const cancelResults = await Promise.allSettled(
      previousIds.map(async (id) => {
        const res = await fetch(
          `https://api.onesignal.com/notifications/${encodeURIComponent(id)}?app_id=${encodeURIComponent(appId)}`,
          {
            method: 'DELETE',
            headers: {
              Authorization: authHeader,
            },
          }
        );
        if (res.ok) {
          return true;
        }
        if (res.status !== 404) {
          const errBody = await res.text().catch(() => '');
          console.warn(
            '[schedule-routine] Unexpected cancel response:',
            id,
            res.status,
            errBody.slice(0, 200)
          );
        }
        return false;
      })
    );

    for (const r of cancelResults) {
      if (r.status === 'fulfilled' && r.value) {
        cancelledCount += 1;
      }
    }
  }

  // Stop after cancelling when slotId is null (e.g. midnight reset or unconfirm)
  if (!slotSlug) {
    return jsonResponse(
      200,
      {
        ok: true,
        scheduledIds: [],
        cancelledCount,
        futureCount: 0,
      },
      corsHeaders
    );
  }

  // Separate users: strictly require this device's OneSignal subscription ID (NO tag fallback)
  if (!subscriptionId) {
    console.warn(
      '[schedule-routine] Refused to schedule without subscriptionId for routine:',
      slotSlug
    );
    return jsonResponse(
      400,
      {
        ok: false,
        error:
          'Missing push subscription ID. Enable Alerts on this device first to schedule closed-app notifications.',
        scheduledIds: [],
        cancelledCount,
        futureCount: 0,
      },
      corsHeaders
    );
  }

  // Step B: Validate today's final block list (Morning, Afternoon, or Custom)
  const rawList =
    parsedBody.blocks !== undefined
      ? parsedBody.blocks
      : parsedBody.customBlocks;

  if (!Array.isArray(rawList)) {
    return jsonResponse(
      400,
      {
        ok: false,
        error: 'Missing blocks list. Expected an array of today’s routine blocks.',
        scheduledIds: [],
        cancelledCount,
      },
      corsHeaders
    );
  }

  const validated = sanitizeBlocks(rawList);
  if (rawList.length > 0 && validated.blocks.length === 0) {
    return jsonResponse(
      400,
      {
        ok: false,
        error:
          'No valid blocks found in the provided schedule list. Check block titles and HH:MM times.',
        scheduledIds: [],
        cancelledCount,
      },
      corsHeaders
    );
  }
  if (slotSlug === 'custom' && validated.blocks.length === 0) {
    return jsonResponse(
      400,
      {
        ok: false,
        error:
          'No valid custom blocks provided. Add at least one block before confirming.',
        scheduledIds: [],
        cancelledCount,
      },
      corsHeaders
    );
  }
  if (validated.invalidCount > 0) {
    console.warn(
      '[schedule-routine] Skipped invalid blocks:',
      validated.invalidCount
    );
  }
  const blocks = validated.blocks;

  const nowMs = Date.now();
  const minLeadMs = 15 * 1000;

  const futureBlocks = blocks
    .map((block) => ({
      block,
      sendAt: zonedWallClockToUtc(
        dateKey,
        block.start,
        timezone,
        explicitOffsetMs
      ),
    }))
    .filter(({ sendAt }) => sendAt.getTime() > nowMs + minLeadMs);

  const scheduledIds: string[] = [];
  let lastOneSignalStatus: number | undefined;
  let lastOneSignalResponse: unknown;
  const failures: Array<{
    blockId: string;
    status?: number;
    response: unknown;
  }> = [];

  for (const { block, sendAt } of futureBlocks) {
    const notificationPayload: Record<string, unknown> = {
      app_id: appId,
      target_channel: 'push',
      include_subscription_ids: [subscriptionId],
      headings: { en: block.title },
      contents: { en: getCategoryFallbackSubtitle(block.category) },
      send_after: sendAt.toISOString(),
      data: {
        active_routine: slotSlug,
        active_routine_date: dateKey,
        block_id: block.id,
      },
    };

    try {
      const res = await fetch('https://api.onesignal.com/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(notificationPayload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        id?: unknown;
        errors?: unknown;
      };
      lastOneSignalStatus = res.status;
      lastOneSignalResponse = data;

      if (!res.ok) {
        console.error(
          '[schedule-routine] OneSignal create failed:',
          res.status,
          block.id,
          JSON.stringify(data)
        );
        failures.push({
          blockId: block.id,
          status: res.status,
          response: data,
        });
        continue;
      }

      if (typeof data.id === 'string' && data.id.trim()) {
        scheduledIds.push(data.id.trim());
      } else {
        console.error(
          '[schedule-routine] Not created:',
          block.id,
          JSON.stringify(data.errors ?? data)
        );
        failures.push({
          blockId: block.id,
          status: res.status,
          response: data,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(
        '[schedule-routine] Network error scheduling block:',
        block.id,
        err
      );
      lastOneSignalResponse = { error: msg };
      failures.push({
        blockId: block.id,
        response: { error: msg },
      });
    }
  }

  console.log(
    '[schedule-routine] routine:',
    slotSlug,
    'future:',
    futureBlocks.length,
    'scheduled:',
    scheduledIds.length,
    'failed:',
    failures.length,
    'cancelled:',
    cancelledCount
  );

  // Strict guarantee: ONLY return ok: true when ALL future blocks were scheduled
  if (failures.length > 0 || scheduledIds.length !== futureBlocks.length) {
    console.error(
      '[schedule-routine] Incomplete scheduling:',
      JSON.stringify({
        routine: slotSlug,
        futureCount: futureBlocks.length,
        scheduledCount: scheduledIds.length,
        failedCount: failures.length,
        lastOneSignalStatus,
        lastOneSignalResponse,
      })
    );
    const httpStatus =
      lastOneSignalStatus && lastOneSignalStatus >= 400
        ? lastOneSignalStatus
        : 502;
    const errorMsg =
      scheduledIds.length === 0
        ? 'OneSignal rejected all scheduled notifications.'
        : `Only scheduled ${scheduledIds.length} of ${futureBlocks.length} future notifications.`;
    return jsonResponse(
      httpStatus,
      {
        ok: false,
        error: errorMsg,
        scheduledIds,
        cancelledCount,
        futureCount: futureBlocks.length,
        oneSignalStatus: lastOneSignalStatus,
        oneSignalResponse: lastOneSignalResponse,
        failures,
      },
      corsHeaders
    );
  }

  return jsonResponse(
    200,
    {
      ok: true,
      scheduledIds,
      cancelledCount,
      futureCount: futureBlocks.length,
    },
    corsHeaders
  );
}
