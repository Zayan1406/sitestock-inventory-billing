import { randomUUID } from 'node:crypto';
import type { KeyedMutex } from '../lib/keyed-mutex.js';
import type {
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseOrderReadRepository,
  PurchaseOrderWriter,
} from './types.js';

function formatPoNumber(sequence: number): string {
  return `PO-${String(sequence).padStart(6, '0')}`;
}

/**
 * Internal backing store for Purchase Orders.
 * Exposes read-only queries publicly and lifecycle-scoped writes via PurchaseOrderWriter.
 */
export class PurchaseOrderBackingStore {
  private readonly records = new Map<string, PurchaseOrder>();
  private poSequence = 0;
  readonly locks: KeyedMutex;

  constructor(locks: KeyedMutex) {
    this.locks = locks;
  }

  readonly reader: PurchaseOrderReadRepository = {
    list: () => Array.from(this.records.values(), (po) => structuredClone(po)),
    findAll: (predicate) => {
      const matches: PurchaseOrder[] = [];
      for (const po of this.records.values()) {
        if (predicate(po)) {
          matches.push(structuredClone(po));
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

  readonly writer: PurchaseOrderWriter = {
    createDraft: (input) => {
      const now = new Date().toISOString();
      const id = randomUUID();
      this.poSequence += 1;
      const poNumber = formatPoNumber(this.poSequence);

      const record: PurchaseOrder = {
        ...structuredClone(input),
        id,
        poNumber,
        status: 'DRAFT',
        createdAt: now,
        updatedAt: now,
      };

      this.records.set(id, record);
      return structuredClone(record);
    },

    updateDraft: (id, input) => {
      const existing = this.records.get(id);
      if (!existing) {
        return null;
      }

      const updated: PurchaseOrder = {
        ...structuredClone(input),
        id: existing.id,
        poNumber: existing.poNumber,
        status: existing.status,
        createdAt: existing.createdAt,
        updatedAt: new Date().toISOString(),
      };

      this.records.set(id, updated);
      return structuredClone(updated);
    },

    markOrdered: (id) => {
      const existing = this.records.get(id);
      if (!existing) {
        return null;
      }

      const updated: PurchaseOrder = {
        ...existing,
        status: 'ORDERED',
        updatedAt: new Date().toISOString(),
      };

      this.records.set(id, updated);
      return structuredClone(updated);
    },

    cancel: (id) => {
      const existing = this.records.get(id);
      if (!existing) {
        return null;
      }

      const updated: PurchaseOrder = {
        ...existing,
        status: 'CANCELLED',
        updatedAt: new Date().toISOString(),
      };

      this.records.set(id, updated);
      return structuredClone(updated);
    },

    runExclusive: (purchaseOrderId, fn) => this.locks.runExclusive(purchaseOrderId, fn),
  };

  /**
   * Internal synchronous commit helper invoked strictly by the atomic GRN coordinator
   * while holding both the PO lock and all destination stock balance locks.
   */
  applyReceiptState(
    id: string,
    items: PurchaseOrderItem[],
    status: 'PARTIALLY_RECEIVED' | 'RECEIVED',
    updatedAt: string,
  ): PurchaseOrder {
    const existing = this.records.get(id);
    if (!existing) {
      throw new Error(`PurchaseOrder not found during atomic GRN commit: ${id}`);
    }

    const updated: PurchaseOrder = {
      ...existing,
      items: structuredClone(items),
      status,
      updatedAt,
    };

    this.records.set(id, updated);
    return structuredClone(updated);
  }
}
