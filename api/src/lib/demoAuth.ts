import type { Bindings } from '../env.js';

export const DEMO_ACCOUNT_IDS = ['stf-01', 'stf-03', 'stf-04'] as const;
export type DemoAccountId = (typeof DEMO_ACCOUNT_IDS)[number];

export const DEMO_SESSION_TTL_SECONDS = 7200; // 2 hours
const MIN_SECRET_LENGTH = 32;

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const rateBuckets = new Map<string, number[]>();

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function isDemoAccountId(value: string): value is DemoAccountId {
  return (DEMO_ACCOUNT_IDS as readonly string[]).includes(value);
}

/**
 * Staging-only demo authentication gate.
 * Always returns false in production, development, or when secret is missing/short.
 */
export function isStagingDemoAuthEnabled(env: Pick<Bindings, 'APP_ENV' | 'DEMO_AUTH_ENABLED' | 'DEMO_SESSION_SECRET'>): boolean {
  if (env.APP_ENV !== 'staging') return false;
  if (env.DEMO_AUTH_ENABLED !== 'true') return false;
  if (typeof env.DEMO_SESSION_SECRET !== 'string') return false;
  return env.DEMO_SESSION_SECRET.trim().length >= MIN_SECRET_LENGTH;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error('Malformed base64url segment');
  }
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string, usages: Array<'sign' | 'verify'>): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret.trim()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    usages,
  );
}

interface DemoTokenPayload {
  sub: string;
  uid: DemoAccountId;
  env: 'staging';
  typ: 'demo';
  iat: number;
  exp: number;
}

export async function signDemoSessionToken(
  input: { sub: string; uid: DemoAccountId },
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<{ token: string; expiresAt: string }> {
  if (secret.trim().length < MIN_SECRET_LENGTH) {
    throw new Error('DEMO_SESSION_SECRET must be at least 32 characters.');
  }

  const exp = nowSec + DEMO_SESSION_TTL_SECONDS;
  const payload: DemoTokenPayload = {
    sub: input.sub,
    uid: input.uid,
    env: 'staging',
    typ: 'demo',
    iat: nowSec,
    exp,
  };

  const payloadSegment = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payloadSegment));
  const sigSegment = toBase64Url(new Uint8Array(signature));

  return {
    token: `demo.${payloadSegment}.${sigSegment}`,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export async function verifyDemoSessionToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<{ sub: string; uid: DemoAccountId }> {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'demo' || !parts[1] || !parts[2]) {
    throw new Error('Invalid demo token format.');
  }

  const [, payloadSegment, sigSegment] = parts;
  const key = await importHmacKey(secret, ['verify']);
  const sigBytes = fromBase64Url(sigSegment);
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes as BufferSource,
    encoder.encode(payloadSegment),
  );
  if (!valid) {
    throw new Error('Invalid demo token signature.');
  }

  const parsed = JSON.parse(decoder.decode(fromBase64Url(payloadSegment))) as Partial<DemoTokenPayload>;
  if (
    parsed.typ !== 'demo' ||
    parsed.env !== 'staging' ||
    typeof parsed.sub !== 'string' ||
    !parsed.sub ||
    typeof parsed.uid !== 'string' ||
    !isDemoAccountId(parsed.uid) ||
    typeof parsed.exp !== 'number' ||
    parsed.exp <= nowSec
  ) {
    throw new Error('Expired or invalid demo token claims.');
  }

  return { sub: parsed.sub, uid: parsed.uid };
}

/**
 * Sliding-window per-IP rate limiter for staging demo session issuance.
 */
export function checkDemoRateLimit(
  clientKey: string,
  nowMs = Date.now(),
): { allowed: boolean; retryAfterSeconds: number } {
  const cutoff = nowMs - RATE_LIMIT_WINDOW_MS;

  // Bound map size to prevent unbounded growth in long-lived Worker isolates
  if (rateBuckets.size > 1000) {
    for (const [key, timestamps] of rateBuckets) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) rateBuckets.delete(key);
      else rateBuckets.set(key, fresh);
    }
  }

  const recent = (rateBuckets.get(clientKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    const oldest = recent[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - nowMs) / 1000));
    rateBuckets.set(clientKey, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(nowMs);
  rateBuckets.set(clientKey, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetDemoRateLimiterForTest(): void {
  rateBuckets.clear();
}
