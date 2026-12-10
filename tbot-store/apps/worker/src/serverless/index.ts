// Entry point for Telegram Serverless. Bundled by scripts/build-serverless.mjs into
// tgcloud/lib/store.js; the tgcloud/ modules supply storage and the Bot API.
import './polyfills.js';
import { createApp, runScheduledTasks, type BotApiCaller, type WorkerEnv } from '../app.js';
import { MemoryStoreRepository } from '../db/memory-repo.js';
import type { VerifiedTelegramUser } from '../auth/telegram.js';

export interface StateRow {
  data: string | null;
  version: number;
  scheduledAt: number;
}

/** Storage and Bot API supplied by the tgcloud bridge (backed by the `sdk`). */
export interface PlatformDeps {
  env: WorkerEnv;
  botApi: BotApiCaller;
  loadState(): Promise<StateRow>;
  /** Compare-and-swap write; resolves false when another invocation won the race. */
  saveState(data: string, expectedVersion: number, scheduledAt: number): Promise<boolean>;
  getFile(key: string): Promise<{ data: Uint8Array; mime: string } | null>;
  putFile(key: string, data: Uint8Array, mime: string): Promise<void>;
}

/** What the Mini App sends to the `api` endpoint instead of an HTTP request. */
export interface ApiCallInput {
  method?: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
  bodyBase64?: string;
}

export interface ApiCallResult {
  status: number;
  contentType: string;
  headers: Record<string, string>;
  body?: string;
  bodyBase64?: string;
}

export interface InitDataUser {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
}

const SCHEDULE_EVERY_MS = 60_000;
const MAX_ATTEMPTS = 4;

class PlatformRepository extends MemoryStoreRepository {
  constructor(private readonly deps: PlatformDeps) {
    // First run starts with the demo catalog (incl. foreign goods); admins replace it.
    super(true, true);
  }
  load(json: string) { this.importSnapshot(JSON.parse(json)); }
  serialize() { return JSON.stringify(this.exportSnapshot()); }
  override async saveReceiptBytes(key: string, data: Uint8Array, mime: string) { await this.deps.putFile(key, data, mime); }
  override async getReceiptBytes(key: string) { return this.deps.getFile(key); }
}

function bytesToBase64(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function base64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Runs one request against the store with optimistic concurrency: the whole store
 * snapshot is loaded, the request is applied, and the result is written back only
 * if nobody else wrote in between (otherwise the request is retried on fresh state).
 */
async function runAgainstStore(
  deps: PlatformDeps,
  makeRequest: () => Request,
  user: VerifiedTelegramUser | null,
): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const state = await deps.loadState();
    const repo = new PlatformRepository(deps);
    if (state.data) repo.load(state.data);
    const before = state.data ?? '';
    const request = makeRequest();
    const app = createApp(repo, () => deps.env, {
      botApi: deps.botApi,
      trustedUser: (req) => (req === request ? user : null),
    });
    const response = await app.fetch(request);
    if (response.status >= 500) return response;

    let scheduledAt = state.scheduledAt;
    if (Date.now() - scheduledAt > SCHEDULE_EVERY_MS) {
      await runScheduledTasks(repo, deps.env, deps.botApi).catch((error) => console.warn('scheduled tasks failed', error));
      scheduledAt = Date.now();
    }
    const after = repo.serialize();
    if (after === before && scheduledAt === state.scheduledAt) return response;
    if (await deps.saveState(after, state.version, scheduledAt)) return response;
    if (attempt >= MAX_ATTEMPTS) {
      return Response.json({ code: 'BUSY', message: 'Do‘kon band, qayta urinib ko‘ring' }, { status: 503 });
    }
  }
}

function toVerifiedUser(user: InitDataUser | undefined): VerifiedTelegramUser | null {
  if (!user?.id) return null;
  return {
    telegramId: String(user.id),
    firstName: user.first_name || 'Telegram',
    lastName: user.last_name,
    username: user.username,
    photoUrl: user.photo_url,
    authDate: Math.floor(Date.now() / 1000),
  };
}

/** Handles one Mini App API call (the `api` endpoint). */
export async function handleApiCall(input: ApiCallInput, initUser: InitDataUser | undefined, deps: PlatformDeps): Promise<ApiCallResult> {
  if (!input || typeof input.path !== 'string' || !input.path.startsWith('/api/')) {
    return { status: 400, contentType: 'application/json', headers: {}, body: JSON.stringify({ message: 'Bad path' }) };
  }
  if (input.path.startsWith('/api/telegram/webhook')) {
    return { status: 404, contentType: 'application/json', headers: {}, body: JSON.stringify({ message: 'Not found' }) };
  }
  const method = (input.method || 'GET').toUpperCase();
  const headers = { ...(input.headers ?? {}) };
  delete headers.authorization;
  delete headers.Authorization;
  const body = method === 'GET' || method === 'HEAD'
    ? undefined
    : input.bodyBase64 ? base64ToBytes(input.bodyBase64) : input.body;

  const response = await runAgainstStore(
    deps,
    () => new Request(`https://store.internal${input.path}`, { method, headers, body }),
    toVerifiedUser(initUser),
  );

  const contentType = response.headers.get('content-type') ?? 'application/octet-stream';
  const outHeaders: Record<string, string> = {};
  const disposition = response.headers.get('content-disposition');
  if (disposition) outHeaders['content-disposition'] = disposition;
  const bytes = new Uint8Array(await response.arrayBuffer());
  const isText = /json|text|csv|xml/.test(contentType);
  return isText
    ? { status: response.status, contentType, headers: outHeaders, body: new TextDecoder().decode(bytes) }
    : { status: response.status, contentType, headers: outHeaders, bodyBase64: bytesToBase64(bytes) };
}

/** Handles one Telegram update (bot commands from handlers/message). */
export async function handleUpdate(update: Record<string, unknown>, deps: PlatformDeps): Promise<number> {
  const secret = deps.env.TELEGRAM_WEBHOOK_SECRET;
  const response = await runAgainstStore(
    deps,
    () => new Request('https://store.internal/api/telegram/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}) },
      body: JSON.stringify(update),
    }),
    null,
  );
  return response.status;
}

/** Reports which Web APIs this runtime has natively (before shims). */
export { RUNTIME_SHIMS } from './polyfills.js';
