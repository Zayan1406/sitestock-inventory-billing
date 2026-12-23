import { InMemoryCollection } from './in-memory-collection.js';
import { StockLedgerBackingStore } from './in-memory-stock.js';
import { PurchaseOrderBackingStore } from './in-memory-purchase-orders.js';
import { GoodsReceiptBackingStore } from './in-memory-goods-receipts.js';
import { MaterialConsumptionBackingStore } from './in-memory-consumptions.js';
import { MaterialReturnBackingStore } from './in-memory-returns.js';
import { MaterialWastageBackingStore } from './in-memory-wastages.js';
import { InMemorySessionStore } from './in-memory-sessions.js';
import { KeyedMutex } from '../lib/keyed-mutex.js';
import { seedDemoData } from './seed-demo.js';
import type {
  Bill,
  BillingMachine,
  DataStore,
  DataStoreStatus,
  Material,
  MaterialCategory,
  PrintJob,
  Site,
  Supplier,
  User,
  Warehouse,
} from './types.js';

export const IN_MEMORY_NOTICE =
  'Demo in-memory store: data is shared across users in this server process and is lost on restart.';

/**
 * Factory for creating an isolated in-memory DataStore instance.
 * Intended for unit tests and for the single process-wide backend demo store.
 */
export function createDataStore(): DataStore {
  const materialCategories = new InMemoryCollection<MaterialCategory>('MaterialCategory');
  const materials = new InMemoryCollection<Material>('Material');
  const suppliers = new InMemoryCollection<Supplier>('Supplier');
  const warehouses = new InMemoryCollection<Warehouse>('Warehouse');
  const sites = new InMemoryCollection<Site>('Site');
  const purchaseOrderLocks = new KeyedMutex();
  const stockLedger = new StockLedgerBackingStore();
  const purchaseOrderStore = new PurchaseOrderBackingStore(purchaseOrderLocks);
  const goodsReceiptStore = new GoodsReceiptBackingStore();
  const goodsReceiptWriter = goodsReceiptStore.createWriter(stockLedger, purchaseOrderStore);
  const materialConsumptionStore = new MaterialConsumptionBackingStore();
  const materialConsumptionWriter = materialConsumptionStore.createWriter(stockLedger);
  const materialReturnStore = new MaterialReturnBackingStore();
  const materialReturnWriter = materialReturnStore.createWriter(stockLedger);
  const materialWastageStore = new MaterialWastageBackingStore();
  const materialWastageWriter = materialWastageStore.createWriter(stockLedger);
  const bills = new InMemoryCollection<Bill>('Bill');
  const billingMachines = new InMemoryCollection<BillingMachine>('BillingMachine');
  const printJobs = new InMemoryCollection<PrintJob>('PrintJob');
  const users = new InMemoryCollection<User>('User');
  const sessions = new InMemorySessionStore();

  let demoDataLoaded = false;
  let initializedAt: string | null = null;

  return {
    materialCategories,
    materials,
    suppliers,
    warehouses,
    sites,
    stockBalances: stockLedger.balanceReader,
    stockMovements: stockLedger.movementReader,
    stockTransfers: stockLedger.transferReader,
    stockTransactions: stockLedger.transactionWriter,
    purchaseOrders: purchaseOrderStore.reader,
    purchaseOrderWriter: purchaseOrderStore.writer,
    goodsReceipts: goodsReceiptStore.reader,
    goodsReceiptWriter,
    materialConsumptions: materialConsumptionStore.reader,
    materialConsumptionWriter,
    materialReturns: materialReturnStore.reader,
    materialReturnWriter,
    materialWastages: materialWastageStore.reader,
    materialWastageWriter,
    bills,
    billingMachines,
    printJobs,
    users,
    sessions,

    loadDemoDataOnce(): boolean {
      if (demoDataLoaded) {
        return false;
      }

      seedDemoData({
        materialCategories,
        materials,
        suppliers,
        warehouses,
        sites,
        stockLedger,
        bills,
        billingMachines,
        printJobs,
      });

      demoDataLoaded = true;
      initializedAt = new Date().toISOString();
      return true;
    },

    getStatus(): DataStoreStatus {
      return {
        storageMode: 'in-memory',
        persistent: false,
        demoDataLoaded,
        initializedAt,
        notice: IN_MEMORY_NOTICE,
        collections: {
          materialCategories: materialCategories.count(),
          materials: materials.count(),
          suppliers: suppliers.count(),
          warehouses: warehouses.count(),
          sites: sites.count(),
          stockBalances: stockLedger.balanceReader.count(),
          stockMovements: stockLedger.movementReader.count(),
          stockTransfers: stockLedger.transferReader.count(),
          purchaseOrders: purchaseOrderStore.reader.count(),
          goodsReceipts: goodsReceiptStore.reader.count(),
          materialConsumptions: materialConsumptionStore.reader.count(),
          materialReturns: materialReturnStore.reader.count(),
          materialWastages: materialWastageStore.reader.count(),
          bills: bills.count(),
          billingMachines: billingMachines.count(),
          printJobs: printJobs.count(),
        },
      };
    },
  };
}

// Single shared backend store instance for the running Node.js server process.
const sharedDataStore: DataStore = createDataStore();

export function getDataStore(): DataStore {
  return sharedDataStore;
}

export function initializeDemoStore(): DataStore {
  sharedDataStore.loadDemoDataOnce();
  return sharedDataStore;
}

export type * from './types.js';
