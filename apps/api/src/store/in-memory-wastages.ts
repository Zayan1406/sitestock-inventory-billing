import type {
  MaterialWastage,
  MaterialWastageReadRepository,
  MaterialWastageWriter,
} from './types.js';
import type { StockLedgerBackingStore } from './in-memory-stock.js';

function formatWastageNumber(sequence: number): string {
  return `WAS-${String(sequence).padStart(6, '0')}`;
}

/**
 * Internal backing store for immutable Material Wastage records.
 * Public reads are strictly read-only; writes coordinate atomically with StockLedgerBackingStore.
 */
export class MaterialWastageBackingStore {
  private readonly records = new Map<string, MaterialWastage>();
  private sequence = 0;

  readonly reader: MaterialWastageReadRepository = {
    list: () => Array.from(this.records.values(), (w) => structuredClone(w)),
    findAll: (predicate) => {
      const matches: MaterialWastage[] = [];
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

  createWriter(stockLedger: StockLedgerBackingStore): MaterialWastageWriter {
    return {
      applyWastage: (command) =>
        stockLedger.applyWastageAtomic(command, {
          nextWastageNumber: () => formatWastageNumber(this.sequence + 1),
          saveWastage: (wastage) => {
            this.sequence += 1;
            this.records.set(wastage.id, structuredClone(wastage));
          },
        }),
    };
  }
}
