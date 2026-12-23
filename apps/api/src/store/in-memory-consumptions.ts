import type {
  MaterialConsumption,
  MaterialConsumptionReadRepository,
  MaterialConsumptionWriter,
} from './types.js';
import type { StockLedgerBackingStore } from './in-memory-stock.js';

function formatConsumptionNumber(sequence: number): string {
  return `CON-${String(sequence).padStart(6, '0')}`;
}

/**
 * Internal backing store for immutable Material Consumption records.
 * Public reads are strictly read-only; writes coordinate atomically with StockLedgerBackingStore.
 */
export class MaterialConsumptionBackingStore {
  private readonly records = new Map<string, MaterialConsumption>();
  private sequence = 0;

  readonly reader: MaterialConsumptionReadRepository = {
    list: () => Array.from(this.records.values(), (c) => structuredClone(c)),
    findAll: (predicate) => {
      const matches: MaterialConsumption[] = [];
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

  createWriter(stockLedger: StockLedgerBackingStore): MaterialConsumptionWriter {
    return {
      applyConsumption: (command) =>
        stockLedger.applyConsumptionAtomic(command, {
          nextConsumptionNumber: () => formatConsumptionNumber(this.sequence + 1),
          saveConsumption: (consumption) => {
            this.sequence += 1;
            this.records.set(consumption.id, structuredClone(consumption));
          },
        }),
    };
  }
}
