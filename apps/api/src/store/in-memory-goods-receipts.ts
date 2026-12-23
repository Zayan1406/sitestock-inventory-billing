import type { GoodsReceipt, GoodsReceiptReadRepository, GoodsReceiptWriter } from './types.js';
import type { PurchaseOrderBackingStore } from './in-memory-purchase-orders.js';
import type { StockLedgerBackingStore } from './in-memory-stock.js';

function formatGrnNumber(sequence: number): string {
  return `GRN-${String(sequence).padStart(6, '0')}`;
}

/**
 * Internal backing store for immutable Goods Receipt Notes (GRNs).
 * Public reads are strictly read-only; writes coordinate atomically with
 * StockLedgerBackingStore and PurchaseOrderBackingStore.
 */
export class GoodsReceiptBackingStore {
  private readonly records = new Map<string, GoodsReceipt>();
  private grnSequence = 0;

  readonly reader: GoodsReceiptReadRepository = {
    list: () => Array.from(this.records.values(), (grn) => structuredClone(grn)),
    findAll: (predicate) => {
      const matches: GoodsReceipt[] = [];
      for (const grn of this.records.values()) {
        if (predicate(grn)) {
          matches.push(structuredClone(grn));
        }
      }
      return matches;
    },
    getById: (id) => {
      const found = this.records.get(id);
      return found ? structuredClone(found) : null;
    },
    count: () => this.records.size,
  };

  createWriter(
    stockLedger: StockLedgerBackingStore,
    purchaseOrderStore: PurchaseOrderBackingStore,
  ): GoodsReceiptWriter {
    return {
      applyGoodsReceipt: (command) =>
        stockLedger.applyGoodsReceiptAtomic(command, purchaseOrderStore, {
          nextGrnNumber: () => formatGrnNumber(this.grnSequence + 1),
          saveReceipt: (receipt) => {
            this.grnSequence += 1;
            this.records.set(receipt.id, structuredClone(receipt));
          },
        }),
    };
  }
}
