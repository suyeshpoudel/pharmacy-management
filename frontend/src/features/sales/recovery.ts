import type { CreateSalePayload } from '../../types';

export interface PendingSale {
  version: 1;
  userId: number;
  payload: CreateSalePayload & { idempotency_key: string };
  estimate: number;
  createdAt: string;
}

const storageKey = (userId: number) => `pharmacy.pending-sale.v1.${userId}`;

// Keep the original payload and key together until the outcome is known.
// sessionStorage survives reloads in the same tab but is cleared when it closes.
export function readPendingSale(storage: Storage, userId: number): PendingSale | null {
  const raw = storage.getItem(storageKey(userId));
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object') throw new Error('Saved sale recovery data is invalid.');
  const value = parsed as PendingSale;
  if (value.version !== 1 || value.userId !== userId || !value.payload ||
      typeof value.payload.idempotency_key !== 'string' || !value.payload.idempotency_key ||
      !Number.isSafeInteger(value.payload.branch) || value.payload.branch <= 0 ||
      !Array.isArray(value.payload.items) || !value.payload.items.length ||
      !value.payload.items.every((item) => item && Number.isSafeInteger(item.medicine) && item.medicine > 0 && Number.isSafeInteger(item.quantity) && item.quantity > 0) ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      !Number.isFinite(value.estimate) || value.estimate < 0) {
    throw new Error('Saved sale recovery data is invalid.');
  }
  return value;
}

export function savePendingSale(storage: Storage, sale: PendingSale): void {
  storage.setItem(storageKey(sale.userId), JSON.stringify(sale));
}

export function clearPendingSale(storage: Storage, userId: number): void {
  storage.removeItem(storageKey(userId));
}
