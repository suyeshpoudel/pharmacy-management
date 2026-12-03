import test from 'node:test';
import assert from 'node:assert/strict';
import { readPendingSale, savePendingSale, clearPendingSale } from '../src/features/sales/recovery.ts';

function memoryStorage() {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
}
const sale = {
  version: 1, userId: 42, createdAt: '2026-12-01T10:00:00Z', estimate: 7.5,
  payload: { branch: 1, customer_name: 'Customer', discount_amount: '0.00', items: [{ medicine: 8, quantity: 2 }], idempotency_key: 'original-key' },
};

test('recovers the original key and payload after a reload and isolates users', () => {
  const storage = memoryStorage();
  savePendingSale(storage, sale);
  const restored = readPendingSale(storage, 42);
  assert.deepEqual(restored, sale);
  assert.equal(readPendingSale(storage, 43), null);
  clearPendingSale(storage, 42);
  assert.equal(readPendingSale(storage, 42), null);
});

test('fails closed for damaged recovery data or unavailable storage', () => {
  const storage = memoryStorage();
  storage.setItem('pharmacy.pending-sale.v1.42', '{bad json');
  assert.throws(() => readPendingSale(storage, 42));
  assert.throws(() => savePendingSale({ setItem() { throw new Error('storage unavailable'); } }, sale));
});
