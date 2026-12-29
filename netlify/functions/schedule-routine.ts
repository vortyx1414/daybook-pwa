import { CaseId, CategoryId, TUITION_CASES } from '../../src/data/schedule';

type RoutineTagSlug = 'case_a' | 'case_b' | 'case_c' | 'case_d';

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
  dateKey?: unknown;
  subscriptionId?: unknown;
  previousNotificationIds?: unknown;
  timezone?: unknown;
}

const SLUG_TO_CASE_ID: Record<RoutineTagSlug, CaseId> = {
  case_a: 'caseA',
  case_b: 'caseB',
  case_c: 'caseC',
  case_d: 'caseD',
};

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{8,128}$/;
const MAX_CANCEL_IDS = 40;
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
      return 'Server work starts now!';
    case 'break':
      return 'Time for a break & meal!';
    case 'sleep':
      return 'Time to rest and sleep!';
  }
}

function resolveAllowedOrigin(
  requestOrigin: string | undefined,
  headers: Record<string, string | undefined>
): string {
  if (!requestOrigin) return '';

  const allowed = new Set<string>(['https://followroutine.netlify.app']);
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

/**
 * Converts a local calendar date (YYYY-MM-DD) and wall-clock time (HH:MM)
 * inside the user's IANA timezone into an exact UTC Date.
 */
function zonedWallClockToUtc(
  dateKey: string,
  hhmm: string,
  timeZone: string
): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hour, minute] = hhmm.split(':').map(Number);
  const naiveUtc = Date.UTC(year, month - 1, day, hour, minute, 0);

  const firstOffset = getTimeZoneOffsetMs(naiveUtc, timeZone);
  let targetUtc = naiveUtc - firstOffset;

  // Second pass ensures exact accuracy across DST boundaries
  const secondOffset = getTimeZoneOffsetMs(targetUtc, timeZone);
  if (secondOffset !== firstOffset) {
    targetUtc = naiveUtc - secondOffset;
  }
  return new Date(targetUtc);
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
  let slotSlug: RoutineTagSlug | null = null;
  if (rawSlotId === null || rawSlotId === undefined) {
    slotSlug = null;
  } else if (
    typeof rawSlotId === 'string' &&
    Object.prototype.hasOwnProperty.call(SLUG_TO_CASE_ID, rawSlotId)
  ) {
    slotSlug = rawSlotId as RoutineTagSlug;
  } else {
    return jsonResponse(
      400,
      {
        ok: false,
        error:
          'Invalid slotId. Expected "case_a", "case_b", "case_c", "case_d", or null.',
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

  const subscriptionId =
    typeof parsedBody.subscriptionId === 'string' &&
    SAFE_ID_PATTERN.test(parsedBody.subscriptionId.trim())
      ? parsedBody.subscriptionId.trim()
      : undefined;

  const previousIds: string[] = Array.isArray(parsedBody.previousNotificationIds)
    ? parsedBody.previousNotificationIds
        .filter(
          (id): id is string =>
            typeof id === 'string' && SAFE_ID_PATTERN.test(id.trim())
        )
        .map((id) => id.trim())
        .slice(0, MAX_CANCEL_IDS)
    : [];

  const authHeader = `Key ${restApiKey}`;

  // Step A: Cancel any previously scheduled alerts for today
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
        // 404 or already-sent responses are expected and safe to ignore
        if (res.ok) {
          return true;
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

  // Stop after cancelling when slotId is null (e.g. midnight reset)
  if (!slotSlug) {
    return jsonResponse(
      200,
      {
        ok: true,
        scheduledIds: [],
        cancelledCount,
      },
      corsHeaders
    );
  }

  // Step B: Schedule future block notifications for the confirmed slot
  const caseId = SLUG_TO_CASE_ID[slotSlug];
  const blocks = TUITION_CASES[caseId].blocks;
  const nowMs = Date.now();
  const minLeadMs = 15 * 1000; // avoid race with exact current second

  const futureBlocks = blocks
    .map((block) => ({
      block,
      sendAt: zonedWallClockToUtc(dateKey, block.start, timezone),
    }))
    .filter(({ sendAt }) => sendAt.getTime() > nowMs + minLeadMs);

  const scheduledIds: string[] = [];

  for (const { block, sendAt } of futureBlocks) {
    const subtitle =
      block.note?.trim() || getCategoryFallbackSubtitle(block.category);

    const notificationPayload: Record<string, unknown> = {
      app_id: appId,
      target_channel: 'push',
      headings: { en: block.title },
      contents: { en: subtitle },
      send_after: sendAt.toISOString(),
      data: {
        active_routine: slotSlug,
        active_routine_date: dateKey,
        block_id: block.id,
      },
    };

    if (subscriptionId) {
      notificationPayload.include_subscription_ids = [subscriptionId];
    } else {
      notificationPayload.filters = [
        {
          field: 'tag',
          key: 'active_routine',
          relation: '=',
          value: slotSlug,
        },
      ];
    }

    try {
      const res = await fetch('https://api.onesignal.com/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(notificationPayload),
      });

      if (!res.ok) {
        console.error(
          '[schedule-routine] OneSignal create failed:',
          res.status,
          block.id
        );
        continue;
      }

      const data = (await res.json()) as { id?: unknown; errors?: unknown };
      if (typeof data.id === 'string' && data.id.trim()) {
        scheduledIds.push(data.id.trim());
      } else {
        console.error('[schedule-routine] Not created:', block.id, JSON.stringify(data.errors));
      }
    } catch (err) {
      console.error(
        '[schedule-routine] Network error scheduling block:',
        block.id,
        err
      );
    }
  }

  console.log('[schedule-routine] future:', futureBlocks.length, 'scheduled:', scheduledIds.length);

  return jsonResponse(
    200,
    {
      ok: true,
      scheduledIds,
      cancelledCount,
    },
    corsHeaders
  );
}
