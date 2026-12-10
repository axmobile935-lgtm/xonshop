import { MemoryStoreRepository } from './memory-repo.js';
import { createFirestoreRepository } from './firestore-repo.js';
import type { StoreRepository } from './types.js';
import type { WorkerEnv } from '../app.js';

export function firestoreConfigFromEnv(env: WorkerEnv) {
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) return null;
  return {
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    privateKeyPem: env.FIREBASE_PRIVATE_KEY,
    emulatorHost: env.FIRESTORE_EMULATOR_HOST,
  };
}

export async function createStoreRepository(env: WorkerEnv): Promise<StoreRepository> {
  const config = firestoreConfigFromEnv(env);
  if (!config) return new MemoryStoreRepository(true, env.DEV_MOCK_AUTH === 'true');
  return createFirestoreRepository(config);
}
