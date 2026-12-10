import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MemoryStoreRepository } from './memory-repo.js';

/** Keeps the store in a JSON file and uploads beside it (Railway volume, or any disk). */
export class FileStoreRepository extends MemoryStoreRepository {
  private saved = '';
  private writing: Promise<void> = Promise.resolve();

  private constructor(private readonly dir: string) {
    super(true);
  }

  static async open(dir: string) {
    const repo = new FileStoreRepository(dir);
    await mkdir(join(dir, 'files'), { recursive: true });
    const snapshot = await readFile(repo.statePath, 'utf8').catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error; // never start empty over data we failed to read
    });
    if (snapshot) repo.importSnapshot(JSON.parse(snapshot));
    repo.ensureSamples();
    await repo.flush();
    return repo;
  }

  private get statePath() {
    return join(this.dir, 'store.json');
  }

  /** Writes the store to disk if it changed. Writes run one at a time. */
  flush(): Promise<void> {
    const run = this.writing.then(async () => {
      const data = JSON.stringify(this.exportSnapshot());
      if (data === this.saved) return;
      // Write aside, then swap, so a crash never leaves half a file.
      await writeFile(`${this.statePath}.tmp`, data, { mode: 0o600 });
      await rename(`${this.statePath}.tmp`, this.statePath);
      this.saved = data;
    });
    this.writing = run.catch(() => undefined);
    return run;
  }

  private filePath(key: string) {
    return join(this.dir, 'files', encodeURIComponent(key));
  }

  override async saveReceiptBytes(key: string, data: Uint8Array, mime: string) {
    await writeFile(`${this.filePath(key)}.mime`, mime);
    await writeFile(this.filePath(key), data, { mode: 0o600 });
  }

  override async getReceiptBytes(key: string) {
    try {
      const [data, mime] = await Promise.all([readFile(this.filePath(key)), readFile(`${this.filePath(key)}.mime`, 'utf8')]);
      return { data: new Uint8Array(data), mime };
    } catch {
      return null;
    }
  }
}
