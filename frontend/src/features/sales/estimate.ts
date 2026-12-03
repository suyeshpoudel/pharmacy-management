import type { MedicineBatch } from '../../types';

export interface EstimatedStock {
  quantity: number;
  batches: Array<{ quantity: number; priceCents: number }>;
}

// The server allocates the earliest-expiring batch first, breaking ties by ID.
export function groupSaleStock(batches: MedicineBatch[]): Map<number, EstimatedStock> {
  const stock = new Map<number, EstimatedStock>();
  const sorted = [...batches].sort((a, b) => a.expiry_date.localeCompare(b.expiry_date) || a.id - b.id);
  for (const batch of sorted) {
    if (batch.quantity <= 0) continue;
    const entry = stock.get(batch.medicine) ?? { quantity: 0, batches: [] };
    entry.quantity += batch.quantity;
    entry.batches.push({ quantity: batch.quantity, priceCents: Math.round(Number(batch.effective_price) * 100) });
    stock.set(batch.medicine, entry);
  }
  return stock;
}

export function estimateLine(stock: EstimatedStock | undefined, quantity: number): { cents: number; complete: boolean; mixedPrices: boolean } {
  let remaining = quantity;
  let cents = 0;
  const prices = new Set<number>();
  for (const batch of stock?.batches ?? []) {
    if (remaining <= 0) break;
    const taken = Math.min(batch.quantity, remaining);
    cents += taken * batch.priceCents;
    remaining -= taken;
    prices.add(batch.priceCents);
  }
  return { cents, complete: remaining === 0, mixedPrices: prices.size > 1 };
}
