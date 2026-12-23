import { describe, expect, it } from 'vitest';
import { MEASUREMENT_UNITS, UNIT_DEFINITIONS } from '@inventory/shared';
import { addQuantities } from '../lib/quantity.js';
import { ConflictError } from '../lib/errors.js';
import { createDataStore, getDataStore } from './index.js';

describe('in-memory data store', () => {
  it('initializes empty and loads realistic demo seed data only once', () => {
    const store = createDataStore();
    expect(store.getStatus().demoDataLoaded).toBe(false);
    expect(store.materials.count()).toBe(0);

    const firstLoad = store.loadDemoDataOnce();
    const firstStatus = store.getStatus();
    expect(firstLoad).toBe(true);
    expect(firstStatus.demoDataLoaded).toBe(true);
    expect(firstStatus.initializedAt).not.toBeNull();
    expect(firstStatus.storageMode).toBe('in-memory');
    expect(firstStatus.persistent).toBe(false);
    expect(firstStatus.collections).toEqual({
      materialCategories: 7,
      materials: 13,
      suppliers: 4,
      warehouses: 2,
      sites: 3,
      stockBalances: 12,
      stockMovements: 12,
      stockTransfers: 0,
      purchaseOrders: 0,
      goodsReceipts: 0,
      materialConsumptions: 0,
      materialReturns: 0,
      materialWastages: 0,
      bills: 3,
      billingMachines: 6,
      printJobs: 1,
    });

    const secondLoad = store.loadDemoDataOnce();
    expect(secondLoad).toBe(false);
    expect(store.getStatus().collections).toEqual(firstStatus.collections);
  });

  it('supports CRUD operations with unique UUID generation and clone isolation', () => {
    const store = createDataStore();
    const category = store.materialCategories.create({
      name: 'Test Category',
      description: 'Initial description',
      isActive: true,
    });
    const secondCategory = store.materialCategories.create({
      name: 'Second Category',
      description: 'Another description',
      isActive: true,
    });

    expect(category.id).toBeTruthy();
    expect(category.id).not.toBe(secondCategory.id);
    expect(store.materialCategories.exists(category.id)).toBe(true);
    expect(store.materialCategories.count()).toBe(2);

    // Duplicate ID is rejected
    expect(() =>
      store.materialCategories.create({
        id: category.id,
        name: 'Duplicate',
        description: 'Should fail',
        isActive: true,
      }),
    ).toThrow(ConflictError);

    // Mutating returned object does not mutate internal store state
    const fetched = store.materialCategories.getById(category.id);
    expect(fetched).not.toBeNull();
    if (fetched) {
      (fetched as { name: string }).name = 'MUTATED EXTERNALLY';
    }
    expect(store.materialCategories.getById(category.id)?.name).toBe('Test Category');

    // Update & delete
    const updated = store.materialCategories.update(category.id, { name: 'Renamed Category' });
    expect(updated?.name).toBe('Renamed Category');
    expect(updated?.id).toBe(category.id);
    expect(store.materialCategories.delete(category.id)).toBe(true);
    expect(store.materialCategories.delete(category.id)).toBe(false);
    expect(store.materialCategories.getById(category.id)).toBeNull();
  });

  it('covers all 9 required construction units and valid category references', () => {
    const store = createDataStore();
    store.loadDemoDataOnce();

    const materials = store.materials.list();
    const unitsUsed = new Set(materials.map((m) => m.unit));
    for (const unit of MEASUREMENT_UNITS) {
      expect(unitsUsed.has(unit)).toBe(true);
      expect(UNIT_DEFINITIONS[unit].allowUniversalWeightVolumeConversion).toBe(false);
    }

    for (const material of materials) {
      expect(store.materialCategories.exists(material.categoryId)).toBe(true);
    }
  });

  it('keeps stock balances and movements separate and read-only on public interface', () => {
    const store = createDataStore();
    store.loadDemoDataOnce();

    expect('create' in store.stockBalances).toBe(false);
    expect('update' in store.stockBalances).toBe(false);
    expect('delete' in store.stockBalances).toBe(false);
    expect('create' in store.stockMovements).toBe(false);
    expect('update' in store.stockMovements).toBe(false);
    expect('delete' in store.stockMovements).toBe(false);

    // Every stock balance matches the sum of its OPENING movements in exact decimal math
    // and references a valid seeded warehouse or construction site
    for (const balance of store.stockBalances.list()) {
      const locationExists =
        balance.locationType === 'WAREHOUSE'
          ? store.warehouses.exists(balance.locationId)
          : store.sites.exists(balance.locationId);
      expect(locationExists).toBe(true);
      expect(store.materials.exists(balance.materialId)).toBe(true);

      const movements = store.stockMovements
        .listByLocation(balance.locationType, balance.locationId)
        .filter((m) => m.materialId === balance.materialId);
      const sum = movements.reduce((acc, m) => addQuantities(acc, m.quantityDelta), '0.0000');
      expect(sum).toBe(balance.onHandQty);
    }
  });

  it('returns the same singleton instance from getDataStore()', () => {
    expect(getDataStore()).toBe(getDataStore());
  });
});
