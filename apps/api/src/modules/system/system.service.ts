import type { DataStore, DataStoreStatus } from '../../store/index.js';

export function getStoreStatus(store: DataStore): DataStoreStatus {
  return store.getStatus();
}
