import type { AdminRole } from '@tbot/shared';

export interface VerifiedTelegramUser {
  telegramId: string;
  firstName: string;
  lastName?: string;
  username?: string;
  photoUrl?: string;
  authDate: number;
}

export interface SessionPayload {
  sub: string; // telegramId
  firstName: string;
  username?: string;
  role?: AdminRole;
  iat: number;
  exp: number;
}

const encoder = new TextEncoder();

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function toBase64Url(bytes: Uint8Array): string {
  let str = '';
  for (const b of bytes) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function hmacSha256(keyBytes: Uint8Array, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes as unknown as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data) as unknown as ArrayBuffer);
  return new Uint8Array(sig);
}

/** Verifies any Mini App payload signed like initData (initData itself, shared contacts). */
async function verifySignedParams(
  raw: string,
  botToken: string,
  maxAgeSeconds: number,
  nowEpochSeconds: number,
): Promise<{ params: URLSearchParams; authDate: number }> {
  if (!botToken || botToken.includes('REPLACE_WITH')) {
    throw new Error('TELEGRAM_BOT_TOKEN_NOT_CONFIGURED');
  }

  const params = new URLSearchParams(raw);
  const seenKeys = new Set<string>();
  const entries: Array<[string, string]> = [];
  let hashHex = '';

  for (const [key, value] of params.entries()) {
    if (seenKeys.has(key)) {
      throw new Error('DUPLICATE_INIT_DATA_FIELD');
    }
    seenKeys.add(key);
    if (key === 'hash') {
      hashHex = value;
    } else {
      entries.push([key, value]);
    }
  }

  if (!hashHex) {
    throw new Error('MISSING_HASH');
  }

  const providedHash = hexToBytes(hashHex);
  if (!providedHash || providedHash.length !== 32) {
    throw new Error('INVALID_HASH_FORMAT');
  }

  entries.sort(([a], [b]) => a.localeCompare(b));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = await hmacSha256(encoder.encode('WebAppData'), botToken);
  const computedHash = await hmacSha256(secretKey, dataCheckString);

  if (!constantTimeEqual(computedHash, providedHash)) {
    throw new Error('INVALID_SIGNATURE');
  }

  const authDateStr = params.get('auth_date');
  const authDate = authDateStr ? Number(authDateStr) : NaN;
  if (!Number.isInteger(authDate) || authDate <= 0) {
    throw new Error('INVALID_AUTH_DATE');
  }
  if (nowEpochSeconds - authDate > maxAgeSeconds || authDate - nowEpochSeconds > 300) {
    throw new Error('EXPIRED_INIT_DATA');
  }
  return { params, authDate };
}

/** Phone number from a contact shared through WebApp.requestContact, if it is the user's own. */
export async function verifySharedContact(rawContact: string, botToken: string, telegramId: string): Promise<string | null> {
  const { params } = await verifySignedParams(rawContact, botToken, 3600, Math.floor(Date.now() / 1000));
  const contact = JSON.parse(params.get('contact') ?? 'null') as { user_id?: number; phone_number?: string } | null;
  if (!contact?.phone_number || String(contact.user_id) !== telegramId) return null;
  return contact.phone_number;
}

/**
 * Verifies Telegram WebApp initData per https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
 */
export async function verifyTelegramInitData(
  rawInitData: string,
  botToken: string,
  maxAgeSeconds = 86400,
  nowEpochSeconds = Math.floor(Date.now() / 1000)
): Promise<VerifiedTelegramUser> {
  const { params, authDate } = await verifySignedParams(rawInitData, botToken, maxAgeSeconds, nowEpochSeconds);

  const userJson = params.get('user');
  if (!userJson) {
    throw new Error('MISSING_USER');
  }

  let parsedUser: Record<string, unknown>;
  try {
    parsedUser = JSON.parse(userJson) as Record<string, unknown>;
  } catch {
    throw new Error('INVALID_USER_JSON');
  }

  if (typeof parsedUser.id !== 'number' && typeof parsedUser.id !== 'string') {
    throw new Error('INVALID_USER_ID');
  }
  const telegramId = String(parsedUser.id);
  if (!/^\d+$/.test(telegramId)) {
    throw new Error('INVALID_USER_ID');
  }

  const firstName = typeof parsedUser.first_name === 'string' && parsedUser.first_name.trim()
    ? parsedUser.first_name.trim()
    : 'User';

  return {
    telegramId,
    firstName,
    lastName: typeof parsedUser.last_name === 'string' ? parsedUser.last_name : undefined,
    username: typeof parsedUser.username === 'string' ? parsedUser.username : undefined,
    photoUrl: typeof parsedUser.photo_url === 'string' ? parsedUser.photo_url : undefined,
    authDate,
  };
}

export async function mintSessionToken(
  payload: Omit<SessionPayload, 'iat' | 'exp'>,
  sessionSecret: string,
  ttlSeconds = 3600 * 12
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SessionPayload = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const sig = await hmacSha256(encoder.encode(sessionSecret), body);
  return `${body}.${toBase64Url(sig)}`;
}

export async function verifySessionToken(
  token: string,
  sessionSecret: string
): Promise<SessionPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sigStr] = parts;
  if (!body || !sigStr) return null;

  const providedSig = fromBase64Url(sigStr);
  if (!providedSig) return null;

  const expectedSig = await hmacSha256(encoder.encode(sessionSecret), body);
  if (!constantTimeEqual(providedSig, expectedSig)) return null;

  const bodyBytes = fromBase64Url(body);
  if (!bodyBytes) return null;

  try {
    const parsed = JSON.parse(new TextDecoder().decode(bodyBytes)) as SessionPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.sub || typeof parsed.exp !== 'number' || parsed.exp < now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
