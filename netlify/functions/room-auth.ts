import { createHash, timingSafeEqual } from 'node:crypto';
import {
  type App,
  type ServiceAccount,
  cert,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface NetlifyEvent {
  httpMethod: string;
  body?: string | null;
  headers?: Record<string, string | undefined>;
}

interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

const ADMIN_APP_NAME = 'followroutine-room-auth';
const MAX_CODE_LENGTH = 128;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getHeader(
  headers: Record<string, string | undefined> | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target && typeof value === 'string') {
      return value.trim();
    }
  }
  return '';
}

function buildHeaders(
  headers: Record<string, string | undefined> | undefined
): Record<string, string> {
  const responseHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };

  const origin = getHeader(headers, 'origin');
  if (!origin) return responseHeaders;

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHost = (
      getHeader(headers, 'x-forwarded-host') || getHeader(headers, 'host')
    )
      .split(',')[0]
      .trim()
      .toLowerCase();
    const configuredAppUrl = (process.env.APP_URL || '').trim();
    let appHost = '';
    if (configuredAppUrl) {
      try {
        appHost = new URL(configuredAppUrl).host.toLowerCase();
      } catch {
        appHost = '';
      }
    }

    if (
      (requestHost && originHost === requestHost) ||
      (appHost && originHost === appHost)
    ) {
      responseHeaders['Access-Control-Allow-Origin'] = origin;
      responseHeaders['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      responseHeaders['Access-Control-Allow-Headers'] = 'Content-Type';
    }
  } catch {
    // Ignore malformed Origin header
  }

  return responseHeaders;
}

function jsonResponse(
  statusCode: number,
  payload: Record<string, unknown>,
  headers: Record<string, string | undefined> | undefined
): NetlifyResponse {
  return {
    statusCode,
    headers: buildHeaders(headers),
    body: JSON.stringify(payload),
  };
}

function safeEqualText(a: string, b: string): boolean {
  const digestA = createHash('sha256').update(a, 'utf8').digest();
  const digestB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(digestA, digestB);
}

function getClientIp(headers: Record<string, string | undefined> | undefined): string {
  const forwarded = getHeader(headers, 'x-nf-client-connection-ip')
    || getHeader(headers, 'x-forwarded-for');
  if (!forwarded) return 'unknown';
  return forwarded.split(',')[0].trim() || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry) return false;
  if (now >= entry.resetAt) {
    failedAttempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailure(ip: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || now >= entry.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

function clearFailures(ip: string): void {
  failedAttempts.delete(ip);
}

function parseServiceAccountFromEnv(): ServiceAccount | null {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    let decoded = rawJson;
    if (!rawJson.startsWith('{')) {
      try {
        decoded = Buffer.from(rawJson, 'base64').toString('utf8').trim();
      } catch {
        throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON or base64.');
      }
    }
    const parsed = JSON.parse(decoded) as {
      project_id?: string;
      client_email?: string;
      private_key?: string;
      projectId?: string;
      clientEmail?: string;
      privateKey?: string;
    };
    const projectId = (parsed.project_id || parsed.projectId || '').trim();
    const clientEmail = (parsed.client_email || parsed.clientEmail || '').trim();
    const privateKey = (parsed.private_key || parsed.privateKey || '')
      .replace(/\\n/g, '\n')
      .trim();

    if (!projectId || !clientEmail || !privateKey) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email, or private_key.'
      );
    }
    return { projectId, clientEmail, privateKey };
  }

  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.VITE_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || '')
    .replace(/\\n/g, '\n')
    .trim();

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  return null;
}

function getAdminApp(): App {
  const existing = getApps().find((app) => app.name === ADMIN_APP_NAME);
  if (existing) return existing;

  const serviceAccount = parseServiceAccountFromEnv();
  if (!serviceAccount) {
    throw new Error('Firebase Admin credentials are not configured on the server.');
  }

  return initializeApp(
    {
      credential: cert(serviceAccount),
      projectId: serviceAccount.projectId,
    },
    ADMIN_APP_NAME
  );
}

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: buildHeaders(event.headers),
      body: '',
    };
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(
      405,
      { ok: false, error: 'Method not allowed.' },
      event.headers
    );
  }

  const code1 = (process.env.ROOM_CODE_1 || '').trim();
  const code2 = (process.env.ROOM_CODE_2 || '').trim();

  if (!code1 && !code2) {
    return jsonResponse(
      500,
      { ok: false, error: 'Room codes are not configured on the server.' },
      event.headers
    );
  }

  const clientIp = getClientIp(event.headers);
  if (isRateLimited(clientIp)) {
    return jsonResponse(
      429,
      { ok: false, error: 'Too many attempts. Please wait and try again.' },
      event.headers
    );
  }

  let body: { roomCode?: unknown };
  try {
    body = JSON.parse(event.body || '{}') as { roomCode?: unknown };
  } catch {
    return jsonResponse(
      400,
      { ok: false, error: 'Invalid JSON request body.' },
      event.headers
    );
  }

  const submittedCode =
    typeof body.roomCode === 'string' ? body.roomCode.trim() : '';

  if (!submittedCode || submittedCode.length > MAX_CODE_LENGTH) {
    recordFailure(clientIp);
    return jsonResponse(
      401,
      { ok: false, error: 'Invalid room code.' },
      event.headers
    );
  }

  // Always run both checks to avoid early-exit timing leaks
  const matches1 = code1.length > 0 && safeEqualText(submittedCode, code1);
  const matches2 = code2.length > 0 && safeEqualText(submittedCode, code2);

  let uid: 'user1' | 'user2' | null = null;
  if (matches1) {
    uid = 'user1';
  } else if (matches2) {
    uid = 'user2';
  }

  if (!uid) {
    recordFailure(clientIp);
    return jsonResponse(
      401,
      { ok: false, error: 'Invalid room code.' },
      event.headers
    );
  }

  clearFailures(clientIp);

  try {
    const adminApp = getAdminApp();
    const token = await getAuth(adminApp).createCustomToken(uid, {
      room: uid,
    });
    return jsonResponse(200, { ok: true, token, uid }, event.headers);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Could not create sign-in token.';
    console.error('[room-auth] Failed to mint custom token:', message);
    return jsonResponse(
      500,
      { ok: false, error: 'Cloud sign-in is not configured correctly on the server.' },
      event.headers
    );
  }
}
