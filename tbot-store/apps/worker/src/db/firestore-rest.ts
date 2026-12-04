/**
 * Lightweight Firestore REST API client for Cloudflare Workers.
 * Uses Web Crypto RS256 JWT assertion with service-account credentials
 * and caches the short-lived OAuth2 access token in memory.
 */

export interface ServiceAccountConfig {
  projectId: string;
  clientEmail: string;
  privateKeyPem: string;
  emulatorHost?: string;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

function base64UrlEncode(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function getFirestoreAccessToken(cfg: ServiceAccountConfig): Promise<string> {
  if (cfg.emulatorHost) return 'owner'; // Firestore Emulator accepts "owner" bearer token
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt > now + 60) {
    return cachedToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: cfg.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signingInput = `${header}.${claim}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(cfg.privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const jwt = `${signingInput}.${base64UrlEncode(new Uint8Array(signature))}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    throw new Error(`OAUTH_TOKEN_ERROR_${res.status}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, expiresAt: now + (data.expires_in || 3500) };
  return data.access_token;
}

export class FirestoreRestClient {
  constructor(private cfg: ServiceAccountConfig) {}

  private baseUrl(): string {
    if (this.cfg.emulatorHost) {
      return `http://${this.cfg.emulatorHost}/v1/projects/${this.cfg.projectId}/databases/(default)/documents`;
    }
    return `https://firestore.googleapis.com/v1/projects/${this.cfg.projectId}/databases/(default)/documents`;
  }

  private async request(path: string, init: RequestInit = {}): Promise<Response> {
    const token = await getFirestoreAccessToken(this.cfg);
    return fetch(`${this.baseUrl()}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers || {}),
      },
    });
  }

  async getJsonDocument(collection: string, documentId: string): Promise<unknown | null> {
    const path = `/${encodeURIComponent(collection)}/${encodeURIComponent(documentId)}`;
    const res = await this.request(path);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`FIRESTORE_GET_${res.status}`);
    const data = (await res.json()) as { fields?: { payload?: { stringValue?: string } } };
    const raw = data.fields?.payload?.stringValue;
    return raw ? JSON.parse(raw) : null;
  }

  async setJsonDocument(collection: string, documentId: string, value: unknown): Promise<void> {
    const path = `/${encodeURIComponent(collection)}/${encodeURIComponent(documentId)}`;
    const res = await this.request(path, {
      method: 'PATCH',
      body: JSON.stringify({
        fields: {
          payload: { stringValue: JSON.stringify(value) },
        },
      }),
    });
    if (!res.ok) throw new Error(`FIRESTORE_SET_${res.status}`);
  }

  async beginTransaction(): Promise<string> {
    const res = await this.request(':beginTransaction', {
      method: 'POST',
      body: JSON.stringify({ options: { readWrite: {} } }),
    });
    if (!res.ok) throw new Error(`FIRESTORE_BEGIN_TX_${res.status}`);
    const data = (await res.json()) as { transaction: string };
    return data.transaction;
  }

  async commitTransaction(transaction: string, writes: unknown[]): Promise<void> {
    const res = await this.request(':commit', {
      method: 'POST',
      body: JSON.stringify({ transaction, writes }),
    });
    if (!res.ok) throw new Error(`FIRESTORE_COMMIT_TX_${res.status}`);
  }

  async rollbackTransaction(transaction: string): Promise<void> {
    await this.request(':rollback', {
      method: 'POST',
      body: JSON.stringify({ transaction }),
    });
  }
}
