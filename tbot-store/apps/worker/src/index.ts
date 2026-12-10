import { createApp, runScheduledTasks, type WorkerEnv } from './app.js';
import { MemoryStoreRepository } from './db/memory-repo.js';
import { FirestoreRestClient } from './db/firestore-rest.js';
import { firestoreConfigFromEnv } from './db/repository.js';

interface DeploymentEnv extends WorkerEnv {
  STORE: DurableObjectNamespace;
  ASSETS: Fetcher;
}

const CHUNK_BYTES = 1024 * 1024;
const CRON_PATH = '/internal/scheduled';

class DurableStoreRepository extends MemoryStoreRepository {
  private readonly sql: SqlStorage;

  constructor(private readonly storage: DurableObjectStorage, allowDemoPayments: boolean) {
    super(true, allowDemoPayments);
    this.sql = storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS store_snapshot (part INTEGER PRIMARY KEY, data BLOB NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS receipts (key TEXT, part INTEGER, mime TEXT, data BLOB, PRIMARY KEY (key, part))');
    const rows = this.sql.exec<{ data: ArrayBuffer }>('SELECT data FROM store_snapshot ORDER BY part');
    const decoder = new TextDecoder();
    let snapshot = '';
    for (const row of rows) snapshot += decoder.decode(row.data, { stream: true });
    snapshot += decoder.decode();
    if (snapshot) this.importSnapshot(JSON.parse(snapshot));
    this.ensureSamples();
    if (!allowDemoPayments && this.settings.paymentCards.every((card) => !card.enabled || card.holderName === 'DEMO MERCHANT')) {
      this.settings.paymentCardsEnabled = false;
    }
  }

  serialize() {
    return JSON.stringify(this.exportSnapshot());
  }

  restore(snapshot: string) {
    this.importSnapshot(JSON.parse(snapshot));
  }

  persist(snapshot: string) {
    const data = new TextEncoder().encode(snapshot);
    this.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM store_snapshot');
      for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
        this.sql.exec('INSERT INTO store_snapshot VALUES (?, ?)', offset, data.slice(offset, offset + CHUNK_BYTES).buffer);
      }
    });
  }

  override async saveReceiptBytes(key: string, data: Uint8Array, mime: string) {
    this.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM receipts WHERE key = ?', key);
      for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
        this.sql.exec('INSERT INTO receipts VALUES (?, ?, ?, ?)', key, offset, mime, data.slice(offset, offset + CHUNK_BYTES).buffer);
      }
    });
  }

  override async getReceiptBytes(key: string) {
    const rows = this.sql.exec<{ part: number; mime: string; data: ArrayBuffer }>(
      'SELECT part, mime, data FROM receipts WHERE key = ? ORDER BY part', key,
    ).toArray();
    const last = rows.at(-1);
    if (!last) return null;
    const data = new Uint8Array(last.part + last.data.byteLength);
    for (const row of rows) data.set(new Uint8Array(row.data), row.part);
    return { data, mime: last.mime };
  }
}

export class StoreObject {
  private readonly repo: DurableStoreRepository;
  private readonly app: ReturnType<typeof createApp>;
  private queue: Promise<unknown> = Promise.resolve();
  private snapshot: string;
  private readonly firestore?: FirestoreRestClient;
  private initialized = false;

  constructor(private readonly state: DurableObjectState, private readonly env: DeploymentEnv) {
    this.repo = new DurableStoreRepository(state.storage, env.DEV_MOCK_AUTH === 'true');
    const config = firestoreConfigFromEnv(env);
    if (config) this.firestore = new FirestoreRestClient(config);
    this.snapshot = this.repo.serialize();
    this.app = createApp(this.repo, () => env);
  }

  async alarm() {
    const response = await this.fetch(new Request('https://store.internal' + CRON_PATH, { method: 'POST' }));
    if (!response.ok) throw new Error(`Store notification alarm failed: ${response.status}`);
  }

  fetch(request: Request) {
    const result = this.queue.then(async () => {
      if (!this.initialized) {
        if (this.firestore) {
          const firestoreSnapshot = await this.firestore.getJsonDocument('store', 'state');
          if (firestoreSnapshot) {
            this.snapshot = JSON.stringify(firestoreSnapshot);
            this.repo.restore(this.snapshot);
          } else {
            await this.firestore.setJsonDocument('store', 'state', JSON.parse(this.snapshot));
          }
        }
        this.initialized = true;
      }
      const before = this.snapshot;
      try {
        const response = new URL(request.url).pathname === CRON_PATH
          ? Response.json(await runScheduledTasks(this.repo, this.env))
          : await this.app.fetch(request);
        if (response.status >= 500) {
          this.repo.restore(before);
          return response;
        }
        if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
          const after = this.repo.serialize();
          if (after !== before) {
            if (this.firestore) {
              await this.firestore.setJsonDocument('store', 'state', JSON.parse(after));
            } else {
              this.repo.persist(after);
            }
            this.snapshot = after;
          }
        }
        // Deliver queued Telegram messages (new order, receipt, status change) right away.
        if (request.method === 'POST' && response.ok
          && /^\/api\/(orders(\/[^/]+\/receipt)?|admin\/orders\/[^/]+\/action|telegram\/webhook)$/.test(new URL(request.url).pathname)
          && (await this.repo.listPendingNotifications()).length) {
          await this.state.storage.setAlarm(Date.now()).catch(() => undefined);
        }
        return response;
      } catch (error) {
        this.repo.restore(before);
        throw error;
      }
    });
    this.queue = result.catch(() => undefined);
    return result;
  }
}

export default {
  fetch(request: Request, env: DeploymentEnv) {
    if (!new URL(request.url).pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }
    const firebaseConfigured = env.FIREBASE_PROJECT_ID || env.FIREBASE_CLIENT_EMAIL || env.FIREBASE_PRIVATE_KEY;
    if (!env.SESSION_SECRET || !env.TELEGRAM_WEBHOOK_SECRET || (firebaseConfigured && !firestoreConfigFromEnv(env))) {
      return new Response('Service configuration incomplete', { status: 503 });
    }
    return env.STORE.get(env.STORE.idFromName('main')).fetch(request);
  },
  scheduled(_event: ScheduledEvent, env: DeploymentEnv, ctx: ExecutionContext) {
    ctx.waitUntil(env.STORE.get(env.STORE.idFromName('main'))
      .fetch('https://store.internal' + CRON_PATH, { method: 'POST' })
      .then((response) => {
        if (!response.ok) throw new Error(`Scheduled store task failed: ${response.status}`);
      }));
  },
};
