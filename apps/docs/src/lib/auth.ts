import crypto from 'node:crypto';

export const DOCS_BASE_PATH = '/docs';
export const DOCS_SESSION_COOKIE = 'velora_docs_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

// Default salted scrypt digest; override in production via DOCS_PASSWORD or DOCS_PASSWORD_SCRYPT.
const DEFAULT_PASSWORD_SALT = 'f9998a525755bc99c202cc93547e15d3';
const DEFAULT_PASSWORD_HASH = '94b861e214e917491c1613c0c50fb67d87b178b5ca7b085299d2622e0d0f4e63';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 8;

type RateLimitEntry = {
  count: number;
  resetAt: number;
};

const loginAttempts = new Map<string, RateLimitEntry>();

export function normalizeDigits(value: string): string {
  let out = '';
  for (const ch of value.trim()) {
    const pIdx = PERSIAN_DIGITS.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    const aIdx = ARABIC_DIGITS.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    out += ch;
  }
  return out;
}

function getPasswordKeyMaterial(): string {
  if (process.env.DOCS_PASSWORD) {
    return `env:${crypto.createHash('sha256').update(normalizeDigits(process.env.DOCS_PASSWORD)).digest('hex')}`;
  }
  if (process.env.DOCS_PASSWORD_SCRYPT) {
    return `scrypt:${process.env.DOCS_PASSWORD_SCRYPT}`;
  }
  return `default:${DEFAULT_PASSWORD_SALT}:${DEFAULT_PASSWORD_HASH}`;
}

function getSessionSecret(): Buffer {
  const configured = process.env.DOCS_SESSION_SECRET?.trim();
  const material = configured ? `secret:${configured}` : `derived:${getPasswordKeyMaterial()}`;
  return crypto.createHash('sha256').update(`velora-docs-session:${material}`).digest();
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  if (aHex.length !== bHex.length) return false;
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyDocsPassword(rawInput: string): boolean {
  if (typeof rawInput !== 'string') return false;
  const normalized = normalizeDigits(rawInput);
  if (!normalized) return false;

  const envPassword = process.env.DOCS_PASSWORD;
  if (envPassword && envPassword.trim().length > 0) {
    const expected = crypto.createHash('sha256').update(normalizeDigits(envPassword)).digest();
    const actual = crypto.createHash('sha256').update(normalized).digest();
    return crypto.timingSafeEqual(expected, actual);
  }

  const envScrypt = process.env.DOCS_PASSWORD_SCRYPT?.trim();
  if (envScrypt && envScrypt.includes(':')) {
    const [salt, expectedHex] = envScrypt.split(':', 2);
    if (!salt || !expectedHex) return false;
    const derivedHex = crypto.scryptSync(normalized, salt, expectedHex.length / 2).toString('hex');
    return safeEqualHex(derivedHex, expectedHex);
  }

  const derivedHex = crypto.scryptSync(normalized, DEFAULT_PASSWORD_SALT, 32).toString('hex');
  return safeEqualHex(derivedHex, DEFAULT_PASSWORD_HASH);
}

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
}

export function createSessionToken(nowSeconds = Math.floor(Date.now() / 1000)): string {
  const payload = {
    sub: 'docs',
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64);
  return `${payloadB64}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined | null,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = signPayload(payloadB64);
  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: unknown;
      exp?: unknown;
    };
    return (
      decoded.sub === 'docs' &&
      typeof decoded.exp === 'number' &&
      Number.isFinite(decoded.exp) &&
      decoded.exp > nowSeconds
    );
  } catch {
    return false;
  }
}

export function sanitizeNextPath(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  // Avoid redirecting back to login or auth endpoints
  if (
    trimmed === '/login' ||
    trimmed.startsWith('/login?') ||
    trimmed.startsWith('/api/auth/')
  ) {
    return '/';
  }
  return trimmed;
}

export function buildPublicPath(internalPath: string): string {
  const safe = sanitizeNextPath(internalPath);
  if (safe === '/') return DOCS_BASE_PATH;
  return `${DOCS_BASE_PATH}${safe}`;
}

export function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get('x-forwarded-proto');
  if (forwardedProto) {
    return forwardedProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

function pruneExpiredRateLimits(now: number): void {
  if (loginAttempts.size < 500) return;
  for (const [key, entry] of loginAttempts.entries()) {
    if (entry.resetAt <= now) {
      loginAttempts.delete(key);
    }
  }
}

export function isLoginRateLimited(key: string, now = Date.now()): boolean {
  pruneExpiredRateLimits(now);
  const entry = loginAttempts.get(key);
  if (!entry) return false;
  if (entry.resetAt <= now) {
    loginAttempts.delete(key);
    return false;
  }
  return entry.count >= RATE_LIMIT_MAX_ATTEMPTS;
}

export function recordFailedLogin(key: string, now = Date.now()): void {
  pruneExpiredRateLimits(now);
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

export function resetLoginRateLimit(key: string): void {
  loginAttempts.delete(key);
}
