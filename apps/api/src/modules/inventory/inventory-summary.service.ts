import type { MeasurementUnit } from '@inventory/shared';
import { NotFoundError } from '../../lib/errors.js';
import { addQuantities, compareQuantities } from '../../lib/quantity.js';
import type { DataStore, StockBalance } from '../../store/index.js';

export interface MaterialStockSummary {
  readonly materialId: string;
  readonly materialCode: string;
  readonly materialName: string;
  readonly unit: MeasurementUnit;
  /** Sum strictly within this single material's base unit (never across different units). */
  readonly totalQty: string;
  readonly balances: readonly StockBalance[];
}

export interface LowStockCandidate {
  readonly materialId: string;
  readonly materialCode: string;
  readonly materialName: string;
  readonly unit: MeasurementUnit;
  readonly totalQty: string;
  readonly reorderLevel: string;
}

/**
 * Dashboard-ready service: calculates total stock for a single material across all locations
 * strictly in that material's configured base measurement unit.
 */
export function getMaterialStockSummary(
  store: DataStore,
  materialId: string,
): MaterialStockSummary {
  const material = store.materials.getById(materialId);
  if (!material) {
    throw new NotFoundError('Material', materialId);
  }

  const balances = store.stockBalances.listByMaterial(materialId);
  const totalQty = balances.reduce((sum, b) => addQuantities(sum, b.onHandQty), '0.0000');

  return {
    materialId: material.id,
    materialCode: material.materialCode,
    materialName: material.name,
    unit: material.unit,
    totalQty,
    balances,
  };
}

export function getWarehouseStock(store: DataStore, warehouseId: string): StockBalance[] {
  if (!store.warehouses.exists(warehouseId)) {
    throw new NotFoundError('Warehouse', warehouseId);
  }
  return store.stockBalances.listByLocation('WAREHOUSE', warehouseId);
}

export function getSiteStock(store: DataStore, siteId: string): StockBalance[] {
  if (!store.sites.exists(siteId)) {
    throw new NotFoundError('Site', siteId);
  }
  return store.stockBalances.listByLocation('SITE', siteId);
}

export function getTrackedBalanceCount(store: DataStore): number {
  return store.stockBalances.count();
}

/**
 * Identifies active materials whose combined base-unit balance is at or below reorderLevel.
 * Never aggregates quantities across different materials or units.
 */
export function getLowStockCandidates(store: DataStore): LowStockCandidate[] {
  const candidates: LowStockCandidate[] = [];

  for (const material of store.materials.findAll(
    (m) => m.isActive && m.reorderLevel !== undefined,
  )) {
    const reorderLevel = material.reorderLevel!;
    const totalQty = store.stockBalances
      .listByMaterial(material.id)
      .reduce((sum, b) => addQuantities(sum, b.onHandQty), '0.0000');

    if (compareQuantities(totalQty, reorderLevel) <= 0) {
      candidates.push({
        materialId: material.id,
        materialCode: material.materialCode,
        materialName: material.name,
        unit: material.unit,
        totalQty,
        reorderLevel,
      });
    }
  }

  return candidates;
}
