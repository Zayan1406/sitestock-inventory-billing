import type {
  LocationType,
  StockAlertDto,
  StockAlertSeverity,
  StockAlertsResponse,
} from '@inventory/shared';
import { addQuantities, formatDecimalQuantity, parseDecimalQuantity } from '../../lib/quantity.js';
import type { DataStore } from '../../store/index.js';

export const CRITICAL_STOCK_THRESHOLD_PERCENT = 10;

const SEVERITY_RANK: Record<StockAlertSeverity, number> = {
  OUT_OF_STOCK: 0,
  CRITICAL_10_PERCENT: 1,
  LOW_STOCK: 2,
};

function resolveLocationMeta(
  store: DataStore,
  locationType: LocationType,
  locationId: string,
): { code: string; name: string } {
  if (locationType === 'WAREHOUSE') {
    const wh = store.warehouses.getById(locationId);
    return { code: wh?.warehouseCode ?? 'WH', name: wh?.name ?? 'Warehouse' };
  }
  const site = store.sites.getById(locationId);
  return { code: site?.siteCode ?? 'SITE', name: site?.name ?? 'Site' };
}

function computePercentRemaining(onHandScaled: bigint, referenceScaled: bigint): number {
  if (onHandScaled <= 0n) return 0;
  if (referenceScaled <= 0n) return 100;
  if (onHandScaled >= referenceScaled) return 100;
  const tenths = (onHandScaled * 1000n + referenceScaled / 2n) / referenceScaled;
  return Math.min(100, Number(tenths) / 10);
}

/**
 * Pure BigInt calculation of inventory stock alerts across all active materials
 * (or a filtered subset of material IDs right after a bill/sale transaction).
 *
 * Triggers:
 * - OUT_OF_STOCK: onHandQty === 0
 * - CRITICAL_10_PERCENT: remaining stock <= 10% of total inbound/opening reference stock
 * - LOW_STOCK: remaining stock <= material.reorderLevel
 */
export function computeStockAlerts(
  store: DataStore,
  materialIds?: readonly string[],
): StockAlertsResponse {
  const idFilter = materialIds ? new Set(materialIds) : null;
  const materials = store.materials.findAll((m) => m.isActive && (!idFilter || idFilter.has(m.id)));
  const alerts: StockAlertDto[] = [];

  for (const material of materials) {
    const balances = store.stockBalances.listByMaterial(material.id);
    const movements = store.stockMovements.listByMaterial(material.id);

    const onHandQty = balances.reduce((sum, b) => addQuantities(sum, b.onHandQty), '0.0000');
    const onHandScaled = parseDecimalQuantity(onHandQty);

    let inboundScaled = 0n;
    for (const mov of movements) {
      if (
        mov.movementType === 'OPENING' ||
        mov.movementType === 'STOCK_IN' ||
        mov.movementType === 'GRN_IN' ||
        mov.movementType === 'ADJUSTMENT_IN'
      ) {
        inboundScaled += parseDecimalQuantity(mov.quantity);
      }
    }

    const reorderScaled = material.reorderLevel ? parseDecimalQuantity(material.reorderLevel) : 0n;
    let referenceScaled = inboundScaled > 0n ? inboundScaled : reorderScaled;
    if (onHandScaled > referenceScaled) {
      referenceScaled = onHandScaled;
    }

    const percentRemaining = computePercentRemaining(onHandScaled, referenceScaled);
    const isOutOfStock = onHandScaled === 0n && (referenceScaled > 0n || reorderScaled > 0n);
    const isCriticalTenPercent =
      onHandScaled > 0n &&
      referenceScaled > 0n &&
      onHandScaled * 100n <= referenceScaled * BigInt(CRITICAL_STOCK_THRESHOLD_PERCENT);
    const isLowStock = onHandScaled > 0n && reorderScaled > 0n && onHandScaled <= reorderScaled;

    if (!isOutOfStock && !isCriticalTenPercent && !isLowStock) {
      continue;
    }

    const severity: StockAlertSeverity = isOutOfStock
      ? 'OUT_OF_STOCK'
      : isCriticalTenPercent
        ? 'CRITICAL_10_PERCENT'
        : 'LOW_STOCK';

    const referenceQty = formatDecimalQuantity(referenceScaled);
    const locations = balances
      .filter((b) => parseDecimalQuantity(b.onHandQty) > 0n)
      .map((b) => {
        const meta = resolveLocationMeta(store, b.locationType, b.locationId);
        return {
          locationType: b.locationType,
          locationId: b.locationId,
          locationCode: meta.code,
          locationName: meta.name,
          onHandQty: b.onHandQty,
        };
      });

    const trimmedOnHand = onHandQty.replace(/\.0000$/, '').replace(/(\.\d*?)0+$/, '$1');
    const trimmedRef = referenceQty.replace(/\.0000$/, '').replace(/(\.\d*?)0+$/, '$1');
    const message =
      severity === 'OUT_OF_STOCK'
        ? `${material.name} (${material.materialCode}) is OUT OF STOCK (0 ${material.unit} left). Restock immediately.`
        : severity === 'CRITICAL_10_PERCENT'
          ? `CRITICAL: Only ${percentRemaining}% (${trimmedOnHand}/${trimmedRef} ${material.unit}) left for ${material.name} — below the 10% threshold!`
          : `Low stock: ${trimmedOnHand} ${material.unit} left for ${material.name} (reorder at ${material.reorderLevel?.replace(/\.0000$/, '')} ${material.unit}).`;

    alerts.push({
      materialId: material.id,
      materialCode: material.materialCode,
      materialName: material.name,
      unit: material.unit,
      onHandQty,
      referenceQty,
      ...(material.reorderLevel ? { reorderLevel: material.reorderLevel } : {}),
      percentRemaining,
      severity,
      message,
      locations,
    });
  }

  alerts.sort((a, b) => {
    const rankDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.percentRemaining - b.percentRemaining;
  });

  const outOfStock = alerts.filter((a) => a.severity === 'OUT_OF_STOCK').length;
  const criticalTenPercent = alerts.filter((a) => a.severity === 'CRITICAL_10_PERCENT').length;
  const lowStock = alerts.filter((a) => a.severity === 'LOW_STOCK').length;

  return {
    thresholdPercent: CRITICAL_STOCK_THRESHOLD_PERCENT,
    counts: {
      total: alerts.length,
      outOfStock,
      criticalTenPercent,
      lowStock,
    },
    alerts,
  };
}
