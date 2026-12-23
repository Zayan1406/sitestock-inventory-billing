import type {
  MaterialReturn,
  MaterialReturnReadRepository,
  MaterialReturnWriter,
} from './types.js';
import type { StockLedgerBackingStore } from './in-memory-stock.js';

function formatReturnNumber(sequence: number): string {
  return `RET-${String(sequence).padStart(6, '0')}`;
}

/**
 * Internal backing store for immutable Material Return records.
 * Public reads are strictly read-only; writes coordinate atomically with StockLedgerBackingStore.
 */
export class MaterialReturnBackingStore {
  private readonly records = new Map<string, MaterialReturn>();
  private sequence = 0;

  readonly reader: MaterialReturnReadRepository = {
    list: () => Array.from(this.records.values(), (r) => structuredClone(r)),
    findAll: (predicate) => {
      const matches: MaterialReturn[] = [];
      for (const record of this.records.values()) {
        if (predicate(record)) {
          matches.push(structuredClone(record));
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

  createWriter(stockLedger: StockLedgerBackingStore): MaterialReturnWriter {
    return {
      applyReturn: (command) =>
        stockLedger.applyReturnAtomic(command, {
          nextReturnNumber: () => formatReturnNumber(this.sequence + 1),
          saveReturn: (materialReturn) => {
            this.sequence += 1;
            this.records.set(materialReturn.id, structuredClone(materialReturn));
          },
        }),
    };
  }
}
