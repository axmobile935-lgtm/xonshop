import type {
  AddressItem,
  Order,
  Product,
  ProductVariant,
  UserProfile,
  WishItem,
} from '@tbot/shared';
import { FirestoreRestClient, type ServiceAccountConfig } from './firestore-rest.js';
import { MemoryStoreRepository } from './memory-repo.js';

/**
 * Durable repository used when Firebase service-account credentials are configured.
 * The store state is kept in one Firestore document so the existing repository
 * behavior remains identical while the deployment is being migrated to Firestore.
 */
export class FirestoreStoreRepository extends MemoryStoreRepository {
  private readonly stateCollection = 'store';
  private readonly stateDocument = 'state';

  constructor(private readonly firestore: FirestoreRestClient) {
    super(true);
  }

  async initialize(): Promise<void> {
    const snapshot = await this.firestore.getJsonDocument(this.stateCollection, this.stateDocument);
    if (snapshot) {
      this.importSnapshot(snapshot);
    } else {
      await this.persist();
    }
  }

  private async persist(): Promise<void> {
    await this.firestore.setJsonDocument(this.stateCollection, this.stateDocument, this.exportSnapshot());
  }

  async upsertProduct(product: Product, variant: ProductVariant) {
    const result = await super.upsertProduct(product, variant);
    await this.persist();
    return result;
  }

  async deleteProductSoft(productId: string, actorId: string) {
    const result = await super.deleteProductSoft(productId, actorId);
    if (result) await this.persist();
    return result;
  }

  async getOrCreateUser(input: Parameters<MemoryStoreRepository['getOrCreateUser']>[0]): Promise<UserProfile> {
    const result = await super.getOrCreateUser(input);
    await this.persist();
    return result;
  }

  override async setAdmin(telegramId: string, role: 'admin' | null) {
    await super.setAdmin(telegramId, role);
    await this.persist();
  }

  async updateUser(telegramId: string, patch: Partial<UserProfile>) {
    const result = await super.updateUser(telegramId, patch);
    if (result) await this.persist();
    return result;
  }

  async updatePublicSettings(patch: Parameters<MemoryStoreRepository['updatePublicSettings']>[0], actorId: string) {
    const result = await super.updatePublicSettings(patch, actorId);
    await this.persist();
    return result;
  }

  async setCartItem(userId: string, item: Parameters<MemoryStoreRepository['setCartItem']>[1]) {
    const result = await super.setCartItem(userId, item);
    await this.persist();
    return result;
  }

  async clearCart(userId: string) {
    await super.clearCart(userId);
    await this.persist();
  }

  async toggleFavorite(userId: string, productId: string) {
    const result = await super.toggleFavorite(userId, productId);
    await this.persist();
    return result;
  }

  async addWish(userId: string, wish: WishItem) {
    const result = await super.addWish(userId, wish);
    await this.persist();
    return result;
  }

  async upsertAddress(userId: string, address: AddressItem) {
    const result = await super.upsertAddress(userId, address);
    await this.persist();
    return result;
  }

  async deleteAddress(userId: string, addressId: string) {
    const result = await super.deleteAddress(userId, addressId);
    await this.persist();
    return result;
  }

  async createOrderAtomic(input: Parameters<MemoryStoreRepository['createOrderAtomic']>[0]) {
    const result = await super.createOrderAtomic(input);
    await this.persist();
    return result;
  }

  async attachReceipt(orderId: string, receiptKey: string, receiptMime: string, actorId: string) {
    const result = await super.attachReceipt(orderId, receiptKey, receiptMime, actorId);
    await this.persist();
    return result;
  }

  async cancelOrderByUser(orderId: string, userId: string) {
    const result = await super.cancelOrderByUser(orderId, userId);
    await this.persist();
    return result;
  }

  async applyAdminOrderAction(input: Parameters<MemoryStoreRepository['applyAdminOrderAction']>[0]) {
    const result = await super.applyAdminOrderAction(input);
    await this.persist();
    return result;
  }

  async releaseExpiredReservations(nowIso?: string) {
    const result = await super.releaseExpiredReservations(nowIso);
    if (result > 0) await this.persist();
    return result;
  }

  async markWebhookUpdateProcessed(updateId: number) {
    const result = await super.markWebhookUpdateProcessed(updateId);
    if (result) await this.persist();
    return result;
  }

  async enqueueNotification(item: Parameters<MemoryStoreRepository['enqueueNotification']>[0]) {
    await super.enqueueNotification(item);
    await this.persist();
  }

  async markNotificationResult(id: string, sent: boolean) {
    await super.markNotificationResult(id, sent);
    await this.persist();
  }

  async addAuditLog(log: Parameters<MemoryStoreRepository['addAuditLog']>[0]) {
    await super.addAuditLog(log);
    await this.persist();
  }

  async enterContest(userId: string, username?: string) {
    const result = await super.enterContest(userId, username);
    await this.persist();
    return result;
  }
}

export async function createFirestoreRepository(config: ServiceAccountConfig): Promise<FirestoreStoreRepository> {
  const repo = new FirestoreStoreRepository(new FirestoreRestClient(config));
  await repo.initialize();
  return repo;
}
