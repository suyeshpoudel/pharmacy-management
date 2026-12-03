import test from 'node:test';
import assert from 'node:assert/strict';
import { groupSaleStock, estimateLine } from '../src/features/sales/estimate.ts';

const batch = (id, expiry_date, quantity, effective_price) => ({ id, expiry_date, quantity, effective_price, medicine: 1 });

test('estimates using earliest expiry and batch id with exact cents', () => {
  const stock = groupSaleStock([
    batch(9, '2027-03-01', 5, '2.35'),
    batch(4, '2027-01-01', 1, '1.10'),
    batch(3, '2027-01-01', 2, '0.99'),
    batch(1, '2026-12-01', 0, '0.01'),
  ]).get(1);
  assert.deepEqual(estimateLine(stock, 4), { cents: 543, complete: true, mixedPrices: true });
  assert.deepEqual(estimateLine(stock, 2), { cents: 198, complete: true, mixedPrices: false });
});

test('reports incomplete estimates when stock is unavailable', () => {
  const stock = groupSaleStock([batch(1, '2027-01-01', 2, '1.00')]).get(1);
  assert.equal(estimateLine(stock, 3).complete, false);
  assert.equal(estimateLine(undefined, 1).complete, false);
});
