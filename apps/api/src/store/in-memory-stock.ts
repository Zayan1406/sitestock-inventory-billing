import { createHash, randomUUID } from 'node:crypto';
import type { LocationType } from '@inventory/shared';
import {
  addQuantities,
  assertNonNegativeQuantity,
  assertPositiveQuantity,
  calculateWeightedAverageCost,
  parseDecimalQuantity,
  subtractQuantities,
} from '../lib/quantity.js';
import { AppError, ConflictError } from '../lib/errors.js';
import { KeyedMutex } from '../lib/keyed-mutex.js';
import type {
  GoodsReceipt,
  GoodsReceiptItem,
  GoodsReceiptResult,
  GoodsReceiptWriteCommand,
  MaterialConsumption,
  MaterialConsumptionItem,
  MaterialConsumptionResult,
  MaterialConsumptionWriteCommand,
  MaterialReturn,
  MaterialReturnItem,
  MaterialReturnResult,
  MaterialReturnWriteCommand,
  MaterialWastage,
  MaterialWastageItem,
  MaterialWastageResult,
  MaterialWastageWriteCommand,
  PurchaseOrderItem,
  StockBalance,
  StockBalanceReadRepository,
  StockMovement,
  StockMovementReadRepository,
  StockTransactionResult,
  StockTransactionWriteCommand,
  StockTransactionWriter,
  StockTransfer,
  StockTransferReadRepository,
  StockTransferResult,
  StockTransferWriteCommand,
} from './types.js';
import type { PurchaseOrderBackingStore } from './in-memory-purchase-orders.js';

function balanceKey(locationType: LocationType, locationId: string, materialId: string): string {
  return `${locationType}:${locationId}:${materialId}`;
}

function hashTransactionCommand(command: StockTransactionWriteCommand): string {
  const canonicalPayload = JSON.stringify({
    kind: 'TRANSACTION',
    materialId: command.materialId,
    locationType: command.locationType,
    locationId: command.locationId,
    unit: command.unit,
    movementType: command.movementType,
    direction: command.direction,
    quantity: assertPositiveQuantity(command.quantity),
    unitCost: command.unitCost !== undefined ? assertNonNegativeQuantity(command.unitCost) : null,
    referenceType: command.referenceType,
    referenceNumber: command.referenceNumber ?? null,
    reason: command.reason,
    note: command.note,
    actorId: command.actorId ?? null,
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

function hashTransferCommand(command: StockTransferWriteCommand): string {
  const canonicalPayload = JSON.stringify({
    kind: 'TRANSFER',
    materialId: command.materialId,
    unit: command.unit,
    quantity: assertPositiveQuantity(command.quantity),
    sourceLocationType: command.sourceLocationType,
    sourceLocationId: command.sourceLocationId,
    destinationLocationType: command.destinationLocationType,
    destinationLocationId: command.destinationLocationId,
    reason: command.reason,
    notes: command.notes ?? null,
    actorId: command.actorId ?? null,
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

function hashGoodsReceiptCommand(command: GoodsReceiptWriteCommand): string {
  const normalizedItems = [...command.items]
    .map((item) => ({
      purchaseOrderItemId: item.purchaseOrderItemId,
      unit: item.unit ?? null,
      receivedQuantity: assertPositiveQuantity(item.receivedQuantity),
    }))
    .sort((a, b) => a.purchaseOrderItemId.localeCompare(b.purchaseOrderItemId));

  const canonicalPayload = JSON.stringify({
    kind: 'GOODS_RECEIPT',
    purchaseOrderId: command.purchaseOrderId,
    receivedDate: command.receivedDate,
    deliveryNoteNumber: command.deliveryNoteNumber ?? null,
    notes: command.notes ?? null,
    actorId: command.actorId ?? null,
    items: normalizedItems,
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

function hashConsumptionCommand(command: MaterialConsumptionWriteCommand): string {
  const normalizedItems = [...command.items]
    .map((item) => ({
      materialId: item.materialId,
      unit: item.unit ?? null,
      consumedQuantity: assertPositiveQuantity(item.consumedQuantity),
      reason: item.reason ?? null,
    }))
    .sort((a, b) => a.materialId.localeCompare(b.materialId));

  const canonicalPayload = JSON.stringify({
    kind: 'CONSUMPTION',
    siteId: command.siteId,
    consumptionDate: command.consumptionDate,
    workDescription: command.workDescription ?? null,
    referenceNumber: command.referenceNumber ?? null,
    notes: command.notes ?? null,
    actorId: command.actorId ?? null,
    items: normalizedItems,
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

function hashReturnCommand(command: MaterialReturnWriteCommand): string {
  const normalizedItems = [...command.items]
    .map((item) => ({
      materialId: item.materialId,
      unit: item.unit ?? null,
      returnedQuantity: assertPositiveQuantity(item.returnedQuantity),
    }))
    .sort((a, b) => a.materialId.localeCompare(b.materialId));

  const canonicalPayload = JSON.stringify({
    kind: 'RETURN',
    sourceSiteId: command.sourceSiteId,
    destinationWarehouseId: command.destinationWarehouseId,
    returnDate: command.returnDate,
    reason: command.reason,
    notes: command.notes ?? null,
    actorId: command.actorId ?? null,
    items: normalizedItems,
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

function hashWastageCommand(command: MaterialWastageWriteCommand): string {
  const normalizedItems = [...command.items]
    .map((item) => ({
      materialId: item.materialId,
      unit: item.unit ?? null,
      wastedQuantity: assertPositiveQuantity(item.wastedQuantity),
      reason: item.reason ?? null,
    }))
    .sort((a, b) => a.materialId.localeCompare(b.materialId));

  const canonicalPayload = JSON.stringify({
    kind: 'WASTAGE',
    siteId: command.siteId,
    wastageDate: command.wastageDate,
    reason: command.reason,
    description: command.description ?? null,
    notes: command.notes ?? null,
    actorId: command.actorId ?? null,
    items: normalizedItems,
  });
  return createHash('sha256').update(canonicalPayload).digest('hex');
}

function formatTransferNumber(sequence: number): string {
  return `TRF-${String(sequence).padStart(6, '0')}`;
}

type IdempotencyRecord =
  | {
      readonly kind: 'TRANSACTION';
      readonly payloadHash: string;
      readonly result: StockTransactionResult;
    }
  | {
      readonly kind: 'TRANSFER';
      readonly payloadHash: string;
      readonly result: StockTransferResult;
    }
  | {
      readonly kind: 'GOODS_RECEIPT';
      readonly payloadHash: string;
      readonly result: GoodsReceiptResult;
    }
  | {
      readonly kind: 'CONSUMPTION';
      readonly payloadHash: string;
      readonly result: MaterialConsumptionResult;
    }
  | {
      readonly kind: 'RETURN';
      readonly payloadHash: string;
      readonly result: MaterialReturnResult;
    }
  | {
      readonly kind: 'WASTAGE';
      readonly payloadHash: string;
      readonly result: MaterialWastageResult;
    };

export interface ReturnCommitTarget {
  readonly nextReturnNumber: () => string;
  readonly saveReturn: (materialReturn: MaterialReturn) => void;
}

export interface WastageCommitTarget {
  readonly nextWastageNumber: () => string;
  readonly saveWastage: (wastage: MaterialWastage) => void;
}

export interface ConsumptionCommitTarget {
  readonly nextConsumptionNumber: () => string;
  readonly saveConsumption: (consumption: MaterialConsumption) => void;
}

export interface GoodsReceiptCommitTarget {
  readonly nextGrnNumber: () => string;
  readonly saveReceipt: (receipt: GoodsReceipt) => void;
}

/**
 * Internal backing store for stock balances, immutable movement audit history,
 * and immutable completed transfer records.
 * Only read-only views and dedicated transactional writers are exposed publicly.
 *
 * Global lock acquisition hierarchy (strictly deadlock-free):
 *   1. idempotencyLocks (idempotencyKey)
 *   2. purchaseOrderLocks (purchaseOrderId)
 *   3. balanceLocks (deterministically sorted balanceKeys)
 */
export class StockLedgerBackingStore {
  private readonly balances = new Map<string, StockBalance>();
  private readonly balanceKeyById = new Map<string, string>();
  private readonly movements = new Map<string, StockMovement>();
  private readonly transfers = new Map<string, StockTransfer>();
  private readonly idempotencyRecords = new Map<string, IdempotencyRecord>();
  private readonly idempotencyLocks = new KeyedMutex();
  private readonly balanceLocks = new KeyedMutex();
  private transferSequence = 0;

  readonly balanceReader: StockBalanceReadRepository = {
    list: () => Array.from(this.balances.values(), (b) => structuredClone(b)),
    getById: (id) => {
      const key = this.balanceKeyById.get(id);
      if (!key) return null;
      const found = this.balances.get(key);
      return found ? structuredClone(found) : null;
    },
    getByLocationAndMaterial: (locationType, locationId, materialId) => {
      const found = this.balances.get(balanceKey(locationType, locationId, materialId));
      return found ? structuredClone(found) : null;
    },
    listByLocation: (locationType, locationId) =>
      Array.from(this.balances.values())
        .filter((b) => b.locationType === locationType && b.locationId === locationId)
        .map((b) => structuredClone(b)),
    listByMaterial: (materialId) =>
      Array.from(this.balances.values())
        .filter((b) => b.materialId === materialId)
        .map((b) => structuredClone(b)),
    count: () => this.balances.size,
  };

  readonly movementReader: StockMovementReadRepository = {
    list: () => Array.from(this.movements.values(), (m) => structuredClone(m)),
    getById: (id) => {
      const found = this.movements.get(id);
      return found ? structuredClone(found) : null;
    },
    listByLocation: (locationType, locationId) =>
      Array.from(this.movements.values())
        .filter((m) => m.locationType === locationType && m.locationId === locationId)
        .map((m) => structuredClone(m)),
    listByMaterial: (materialId) =>
      Array.from(this.movements.values())
        .filter((m) => m.materialId === materialId)
        .map((m) => structuredClone(m)),
    count: () => this.movements.size,
  };

  readonly transferReader: StockTransferReadRepository = {
    list: () => Array.from(this.transfers.values(), (t) => structuredClone(t)),
    findAll: (predicate) => {
      const matches: StockTransfer[] = [];
      for (const item of this.transfers.values()) {
        if (predicate(item)) {
          matches.push(structuredClone(item));
        }
      }
      return matches;
    },
    getById: (id) => {
      const found = this.transfers.get(id);
      return found ? structuredClone(found) : null;
    },
    count: () => this.transfers.size,
  };

  readonly transactionWriter: StockTransactionWriter = {
    applyTransaction: async (command) => {
      let normalizedQty: string;
      let payloadHash: string;
      try {
        normalizedQty = assertPositiveQuantity(command.quantity);
        payloadHash = hashTransactionCommand(command);
      } catch (error) {
        throw new AppError(
          400,
          'INVALID_QUANTITY',
          error instanceof Error ? error.message : 'Invalid quantity',
        );
      }

      const idempotencyKey = command.idempotencyKey.trim();
      const targetBalanceKey = balanceKey(
        command.locationType,
        command.locationId,
        command.materialId,
      );

      return this.idempotencyLocks.runExclusive(idempotencyKey, async () => {
        const existingRecord = this.idempotencyRecords.get(idempotencyKey);
        if (existingRecord) {
          if (existingRecord.kind !== 'TRANSACTION' || existingRecord.payloadHash !== payloadHash) {
            throw new ConflictError(
              'IDEMPOTENCY_KEY_CONFLICT',
              `Idempotency key "${idempotencyKey}" was already used with a different transaction payload`,
              { idempotencyKey },
            );
          }
          return {
            balance: structuredClone(existingRecord.result.balance),
            movement: structuredClone(existingRecord.result.movement),
            idempotentReplay: true,
          };
        }

        return this.balanceLocks.runExclusiveSorted([targetBalanceKey], () => {
          const currentBalance = this.balances.get(targetBalanceKey);
          const currentQty = currentBalance?.onHandQty ?? '0.0000';
          const currentAvgCost = currentBalance?.avgUnitCost ?? '0.0000';

          const nextQty =
            command.direction === 'IN'
              ? addQuantities(currentQty, normalizedQty)
              : subtractQuantities(currentQty, normalizedQty);

          if (parseDecimalQuantity(nextQty) < 0n) {
            throw new ConflictError(
              'INSUFFICIENT_STOCK',
              `Insufficient stock at ${command.locationType} ${command.locationId}: available ${currentQty} ${command.unit}, requested ${normalizedQty} ${command.unit}`,
              {
                materialId: command.materialId,
                locationType: command.locationType,
                locationId: command.locationId,
                availableQty: currentQty,
                requestedQty: normalizedQty,
                unit: command.unit,
              },
            );
          }

          const normalizedIncomingCost =
            command.unitCost !== undefined
              ? assertNonNegativeQuantity(command.unitCost)
              : undefined;

          let nextAvgCost = currentAvgCost;
          let movementUnitCost = currentAvgCost;

          if (command.direction === 'IN') {
            if (normalizedIncomingCost !== undefined) {
              movementUnitCost = normalizedIncomingCost;
              nextAvgCost = calculateWeightedAverageCost(
                currentQty,
                currentAvgCost,
                normalizedQty,
                normalizedIncomingCost,
              );
            } else {
              movementUnitCost = currentAvgCost;
            }
          }

          const now = new Date().toISOString();
          const nextBalance: StockBalance = {
            id: currentBalance?.id ?? randomUUID(),
            locationType: command.locationType,
            locationId: command.locationId,
            materialId: command.materialId,
            unit: command.unit,
            onHandQty: nextQty,
            avgUnitCost: nextAvgCost,
            version: (currentBalance?.version ?? 0) + 1,
            updatedAt: now,
          };

          const movementId = randomUUID();
          const quantityDelta = command.direction === 'IN' ? normalizedQty : `-${normalizedQty}`;
          const movement: StockMovement = {
            id: movementId,
            locationType: command.locationType,
            locationId: command.locationId,
            materialId: command.materialId,
            movementType: command.movementType,
            direction: command.direction,
            unit: command.unit,
            quantity: normalizedQty,
            quantityDelta,
            unitCost: movementUnitCost,
            referenceType: command.referenceType,
            referenceId: command.referenceId ?? movementId,
            ...(command.referenceNumber !== undefined
              ? { referenceNumber: command.referenceNumber }
              : {}),
            reason: command.reason,
            note: command.note,
            idempotencyKey,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const result: StockTransactionResult = {
            balance: nextBalance,
            movement,
            idempotentReplay: false,
          };

          this.balances.set(targetBalanceKey, structuredClone(nextBalance));
          this.balanceKeyById.set(nextBalance.id, targetBalanceKey);
          this.movements.set(movement.id, structuredClone(movement));
          this.idempotencyRecords.set(idempotencyKey, {
            kind: 'TRANSACTION',
            payloadHash,
            result: structuredClone(result),
          });

          return {
            balance: structuredClone(nextBalance),
            movement: structuredClone(movement),
            idempotentReplay: false,
          };
        });
      });
    },

    applyTransfer: async (command) => {
      if (
        command.sourceLocationType === command.destinationLocationType &&
        command.sourceLocationId === command.destinationLocationId
      ) {
        throw new AppError(
          400,
          'SAME_LOCATION_TRANSFER',
          'Source and destination locations must be different',
        );
      }

      let normalizedQty: string;
      let payloadHash: string;
      try {
        normalizedQty = assertPositiveQuantity(command.quantity);
        payloadHash = hashTransferCommand(command);
      } catch (error) {
        throw new AppError(
          400,
          'INVALID_QUANTITY',
          error instanceof Error ? error.message : 'Invalid quantity',
        );
      }

      const idempotencyKey = command.idempotencyKey.trim();
      const sourceKey = balanceKey(
        command.sourceLocationType,
        command.sourceLocationId,
        command.materialId,
      );
      const destinationKey = balanceKey(
        command.destinationLocationType,
        command.destinationLocationId,
        command.materialId,
      );

      return this.idempotencyLocks.runExclusive(idempotencyKey, async () => {
        const existingRecord = this.idempotencyRecords.get(idempotencyKey);
        if (existingRecord) {
          if (existingRecord.kind !== 'TRANSFER' || existingRecord.payloadHash !== payloadHash) {
            throw new ConflictError(
              'IDEMPOTENCY_KEY_CONFLICT',
              `Idempotency key "${idempotencyKey}" was already used with a different transfer payload`,
              { idempotencyKey },
            );
          }
          return {
            transfer: structuredClone(existingRecord.result.transfer),
            sourceBalance: structuredClone(existingRecord.result.sourceBalance),
            destinationBalance: structuredClone(existingRecord.result.destinationBalance),
            transferOutMovement: structuredClone(existingRecord.result.transferOutMovement),
            transferInMovement: structuredClone(existingRecord.result.transferInMovement),
            idempotentReplay: true,
          };
        }

        return this.balanceLocks.runExclusiveSorted([sourceKey, destinationKey], () => {
          const currentSource = this.balances.get(sourceKey);
          const sourceQty = currentSource?.onHandQty ?? '0.0000';
          const sourceAvgCost = currentSource?.avgUnitCost ?? '0.0000';

          const nextSourceQty = subtractQuantities(sourceQty, normalizedQty);
          if (parseDecimalQuantity(nextSourceQty) < 0n) {
            throw new ConflictError(
              'INSUFFICIENT_STOCK',
              `Insufficient stock at source ${command.sourceLocationType} ${command.sourceLocationId}: available ${sourceQty} ${command.unit}, requested ${normalizedQty} ${command.unit}`,
              {
                materialId: command.materialId,
                locationType: command.sourceLocationType,
                locationId: command.sourceLocationId,
                availableQty: sourceQty,
                requestedQty: normalizedQty,
                unit: command.unit,
              },
            );
          }

          const currentDestination = this.balances.get(destinationKey);
          const destinationQty = currentDestination?.onHandQty ?? '0.0000';
          const destinationAvgCost = currentDestination?.avgUnitCost ?? '0.0000';
          const nextDestinationQty = addQuantities(destinationQty, normalizedQty);
          const nextDestinationAvgCost = calculateWeightedAverageCost(
            destinationQty,
            destinationAvgCost,
            normalizedQty,
            sourceAvgCost,
          );

          const now = new Date().toISOString();
          const transferId = randomUUID();
          const transferNumber = formatTransferNumber(this.transferSequence + 1);
          const transferOutMovementId = randomUUID();
          const transferInMovementId = randomUUID();

          const nextSourceBalance: StockBalance = {
            id: currentSource?.id ?? randomUUID(),
            locationType: command.sourceLocationType,
            locationId: command.sourceLocationId,
            materialId: command.materialId,
            unit: command.unit,
            onHandQty: nextSourceQty,
            avgUnitCost: sourceAvgCost,
            version: (currentSource?.version ?? 0) + 1,
            updatedAt: now,
          };

          const nextDestinationBalance: StockBalance = {
            id: currentDestination?.id ?? randomUUID(),
            locationType: command.destinationLocationType,
            locationId: command.destinationLocationId,
            materialId: command.materialId,
            unit: command.unit,
            onHandQty: nextDestinationQty,
            avgUnitCost: nextDestinationAvgCost,
            version: (currentDestination?.version ?? 0) + 1,
            updatedAt: now,
          };

          const transferOutMovement: StockMovement = {
            id: transferOutMovementId,
            locationType: command.sourceLocationType,
            locationId: command.sourceLocationId,
            materialId: command.materialId,
            movementType: 'TRANSFER_OUT',
            direction: 'OUT',
            unit: command.unit,
            quantity: normalizedQty,
            quantityDelta: `-${normalizedQty}`,
            unitCost: sourceAvgCost,
            referenceType: 'TRANSFER',
            referenceId: transferId,
            referenceNumber: transferNumber,
            reason: command.reason,
            note: command.notes ?? '',
            idempotencyKey: `${idempotencyKey}:OUT`,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const transferInMovement: StockMovement = {
            id: transferInMovementId,
            locationType: command.destinationLocationType,
            locationId: command.destinationLocationId,
            materialId: command.materialId,
            movementType: 'TRANSFER_IN',
            direction: 'IN',
            unit: command.unit,
            quantity: normalizedQty,
            quantityDelta: normalizedQty,
            unitCost: sourceAvgCost,
            referenceType: 'TRANSFER',
            referenceId: transferId,
            referenceNumber: transferNumber,
            reason: command.reason,
            note: command.notes ?? '',
            idempotencyKey: `${idempotencyKey}:IN`,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const transfer: StockTransfer = {
            id: transferId,
            transferNumber,
            materialId: command.materialId,
            quantity: normalizedQty,
            unit: command.unit,
            sourceLocationType: command.sourceLocationType,
            sourceLocationId: command.sourceLocationId,
            ...(command.sourceLocationType === 'WAREHOUSE'
              ? { sourceWarehouseId: command.sourceLocationId }
              : { sourceSiteId: command.sourceLocationId }),
            destinationLocationType: command.destinationLocationType,
            destinationLocationId: command.destinationLocationId,
            ...(command.destinationLocationType === 'WAREHOUSE'
              ? { destinationWarehouseId: command.destinationLocationId }
              : { destinationSiteId: command.destinationLocationId }),
            reason: command.reason,
            ...(command.notes !== undefined ? { notes: command.notes } : {}),
            status: 'COMPLETED',
            idempotencyKey,
            transferOutMovementId,
            transferInMovementId,
            createdAt: now,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
          };

          const result: StockTransferResult = {
            transfer,
            sourceBalance: nextSourceBalance,
            destinationBalance: nextDestinationBalance,
            transferOutMovement,
            transferInMovement,
            idempotentReplay: false,
          };

          this.transferSequence += 1;
          this.balances.set(sourceKey, structuredClone(nextSourceBalance));
          this.balanceKeyById.set(nextSourceBalance.id, sourceKey);
          this.balances.set(destinationKey, structuredClone(nextDestinationBalance));
          this.balanceKeyById.set(nextDestinationBalance.id, destinationKey);
          this.movements.set(transferOutMovement.id, structuredClone(transferOutMovement));
          this.movements.set(transferInMovement.id, structuredClone(transferInMovement));
          this.transfers.set(transfer.id, structuredClone(transfer));
          this.idempotencyRecords.set(idempotencyKey, {
            kind: 'TRANSFER',
            payloadHash,
            result: structuredClone(result),
          });

          return {
            transfer: structuredClone(transfer),
            sourceBalance: structuredClone(nextSourceBalance),
            destinationBalance: structuredClone(nextDestinationBalance),
            transferOutMovement: structuredClone(transferOutMovement),
            transferInMovement: structuredClone(transferInMovement),
            idempotentReplay: false,
          };
        });
      });
    },
  };

  /**
   * Internal atomic coordinator for multi-item Goods Receipt Note (GRN) posting.
   * Acquires locks in strict global order:
   *   idempotencyKey -> purchaseOrderId -> sorted destination balanceKeys
   * Validates everything before performing a single synchronous commit across
   * stock balances, STOCK_IN movements, GRN history, PO item quantities/status,
   * and idempotency records.
   */
  async applyGoodsReceiptAtomic(
    command: GoodsReceiptWriteCommand,
    purchaseOrderStore: PurchaseOrderBackingStore,
    grnTarget: GoodsReceiptCommitTarget,
  ): Promise<GoodsReceiptResult> {
    if (command.items.length === 0) {
      throw new AppError(400, 'EMPTY_GRN_ITEMS', 'At least one goods receipt item is required');
    }

    const seenPoItems = new Set<string>();
    for (const item of command.items) {
      if (seenPoItems.has(item.purchaseOrderItemId)) {
        throw new AppError(
          400,
          'DUPLICATE_GRN_ITEM',
          `Duplicate purchaseOrderItemId "${item.purchaseOrderItemId}" in goods receipt`,
          { purchaseOrderItemId: item.purchaseOrderItemId },
        );
      }
      seenPoItems.add(item.purchaseOrderItemId);
    }

    let payloadHash: string;
    try {
      payloadHash = hashGoodsReceiptCommand(command);
    } catch (error) {
      throw new AppError(
        400,
        'INVALID_QUANTITY',
        error instanceof Error ? error.message : 'Invalid quantity',
      );
    }

    const idempotencyKey = command.idempotencyKey.trim();

    return this.idempotencyLocks.runExclusive(idempotencyKey, async () => {
      const existingRecord = this.idempotencyRecords.get(idempotencyKey);
      if (existingRecord) {
        if (existingRecord.kind !== 'GOODS_RECEIPT' || existingRecord.payloadHash !== payloadHash) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_CONFLICT',
            `Idempotency key "${idempotencyKey}" was already used with a different transaction payload`,
            { idempotencyKey },
          );
        }
        return {
          goodsReceipt: structuredClone(existingRecord.result.goodsReceipt),
          purchaseOrder: structuredClone(existingRecord.result.purchaseOrder),
          balances: structuredClone(existingRecord.result.balances),
          movements: structuredClone(existingRecord.result.movements),
          idempotentReplay: true,
        };
      }

      return purchaseOrderStore.locks.runExclusive(command.purchaseOrderId, async () => {
        const po = purchaseOrderStore.reader.getById(command.purchaseOrderId);
        if (!po) {
          throw new AppError(
            400,
            'INVALID_PURCHASE_ORDER_ID',
            `Referenced purchase order does not exist: ${command.purchaseOrderId}`,
            { purchaseOrderId: command.purchaseOrderId },
          );
        }

        if (po.status !== 'ORDERED' && po.status !== 'PARTIALLY_RECEIVED') {
          throw new ConflictError(
            'INVALID_PO_STATUS_FOR_RECEIPT',
            `Purchase order "${po.poNumber}" with status "${po.status}" cannot receive goods`,
            { purchaseOrderId: po.id, poNumber: po.poNumber, status: po.status },
          );
        }

        // Validate destination location and active materials via service-provided hook.
        command.validateBeforeCommit(po);

        const poItemById = new Map(po.items.map((item) => [item.id, item]));
        const incomingByPoItemId = new Map<string, string>();
        const targetBalanceKeys: string[] = [];

        for (const reqItem of command.items) {
          const poItem = poItemById.get(reqItem.purchaseOrderItemId);
          if (!poItem) {
            throw new AppError(
              400,
              'INVALID_PO_ITEM_ID',
              `Purchase order item "${reqItem.purchaseOrderItemId}" does not belong to PO "${po.poNumber}"`,
              { purchaseOrderId: po.id, purchaseOrderItemId: reqItem.purchaseOrderItemId },
            );
          }

          if (reqItem.unit !== undefined && reqItem.unit !== poItem.unit) {
            throw new AppError(
              400,
              'UNIT_MISMATCH',
              `Unit "${reqItem.unit}" does not match PO item unit "${poItem.unit}"`,
              {
                purchaseOrderItemId: poItem.id,
                providedUnit: reqItem.unit,
                expectedUnit: poItem.unit,
              },
            );
          }

          const receivedQty = assertPositiveQuantity(reqItem.receivedQuantity);
          const remainingQty = subtractQuantities(poItem.orderedQuantity, poItem.receivedQuantity);
          if (parseDecimalQuantity(receivedQty) > parseDecimalQuantity(remainingQty)) {
            throw new ConflictError(
              'OVER_RECEIPT_NOT_ALLOWED',
              `Received quantity ${receivedQty} ${poItem.unit} exceeds remaining quantity ${remainingQty} ${poItem.unit} for material "${poItem.materialCodeSnapshot}"`,
              {
                purchaseOrderId: po.id,
                purchaseOrderItemId: poItem.id,
                orderedQuantity: poItem.orderedQuantity,
                previouslyReceivedQuantity: poItem.receivedQuantity,
                remainingQuantity: remainingQty,
                attemptedReceiptQuantity: receivedQty,
                unit: poItem.unit,
              },
            );
          }

          incomingByPoItemId.set(poItem.id, receivedQty);
          targetBalanceKeys.push(
            balanceKey(po.destinationLocationType, po.destinationLocationId, poItem.materialId),
          );
        }

        return this.balanceLocks.runExclusiveSorted(targetBalanceKeys, () => {
          const now = new Date().toISOString();
          const grnId = randomUUID();
          const grnNumber = grnTarget.nextGrnNumber();

          const nextBalances: Array<{ key: string; balance: StockBalance }> = [];
          const nextMovements: StockMovement[] = [];
          const grnItems: GoodsReceiptItem[] = [];
          const updatedPoItems: PurchaseOrderItem[] = [];

          for (const poItem of po.items) {
            const incomingQty = incomingByPoItemId.get(poItem.id);
            if (!incomingQty) {
              updatedPoItems.push(poItem);
              continue;
            }

            const key = balanceKey(
              po.destinationLocationType,
              po.destinationLocationId,
              poItem.materialId,
            );
            const currentBalance = this.balances.get(key);
            const currentQty = currentBalance?.onHandQty ?? '0.0000';
            const currentAvgCost = currentBalance?.avgUnitCost ?? '0.0000';
            const nextQty = addQuantities(currentQty, incomingQty);
            const nextAvgCost = calculateWeightedAverageCost(
              currentQty,
              currentAvgCost,
              incomingQty,
              poItem.unitCost,
            );

            const nextBalance: StockBalance = {
              id: currentBalance?.id ?? randomUUID(),
              locationType: po.destinationLocationType,
              locationId: po.destinationLocationId,
              materialId: poItem.materialId,
              unit: poItem.unit,
              onHandQty: nextQty,
              avgUnitCost: nextAvgCost,
              version: (currentBalance?.version ?? 0) + 1,
              updatedAt: now,
            };

            const grnItemId = randomUUID();
            const movement: StockMovement = {
              id: randomUUID(),
              locationType: po.destinationLocationType,
              locationId: po.destinationLocationId,
              materialId: poItem.materialId,
              movementType: 'STOCK_IN',
              direction: 'IN',
              unit: poItem.unit,
              quantity: incomingQty,
              quantityDelta: incomingQty,
              unitCost: poItem.unitCost,
              referenceType: 'GOODS_RECEIPT',
              referenceId: grnId,
              referenceNumber: grnNumber,
              reason: `Goods receipt against ${po.poNumber}`,
              note: command.notes ?? '',
              idempotencyKey: `${idempotencyKey}:${grnItemId}`,
              ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
              createdAt: now,
            };

            const grnItem: GoodsReceiptItem = {
              id: grnItemId,
              purchaseOrderItemId: poItem.id,
              materialId: poItem.materialId,
              materialCodeSnapshot: poItem.materialCodeSnapshot,
              materialNameSnapshot: poItem.materialNameSnapshot,
              unit: poItem.unit,
              receivedQuantity: incomingQty,
              unitCostSnapshot: poItem.unitCost,
            };

            const nextReceivedQty = addQuantities(poItem.receivedQuantity, incomingQty);
            const nextRemainingQty = subtractQuantities(poItem.orderedQuantity, nextReceivedQty);

            nextBalances.push({ key, balance: nextBalance });
            nextMovements.push(movement);
            grnItems.push(grnItem);
            updatedPoItems.push({
              ...poItem,
              receivedQuantity: nextReceivedQty,
              remainingQuantity: nextRemainingQty,
            });
          }

          const allReceived = updatedPoItems.every(
            (item) => parseDecimalQuantity(item.remainingQuantity) === 0n,
          );
          const nextPoStatus: 'PARTIALLY_RECEIVED' | 'RECEIVED' = allReceived
            ? 'RECEIVED'
            : 'PARTIALLY_RECEIVED';

          const goodsReceipt: GoodsReceipt = {
            id: grnId,
            grnNumber,
            purchaseOrderId: po.id,
            supplierId: po.supplierId,
            destinationLocationType: po.destinationLocationType,
            destinationLocationId: po.destinationLocationId,
            receivedDate: command.receivedDate,
            ...(command.deliveryNoteNumber !== undefined
              ? { deliveryNoteNumber: command.deliveryNoteNumber }
              : {}),
            ...(command.notes !== undefined ? { notes: command.notes } : {}),
            status: 'COMPLETED',
            idempotencyKey,
            items: grnItems,
            createdAt: now,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
          };

          // === Single synchronous atomic commit (zero awaits) ===
          for (const entry of nextBalances) {
            this.balances.set(entry.key, structuredClone(entry.balance));
            this.balanceKeyById.set(entry.balance.id, entry.key);
          }
          for (const movement of nextMovements) {
            this.movements.set(movement.id, structuredClone(movement));
          }
          grnTarget.saveReceipt(goodsReceipt);
          const updatedPo = purchaseOrderStore.applyReceiptState(
            po.id,
            updatedPoItems,
            nextPoStatus,
            now,
          );

          const result: GoodsReceiptResult = {
            goodsReceipt,
            purchaseOrder: updatedPo,
            balances: nextBalances.map((entry) => entry.balance),
            movements: nextMovements,
            idempotentReplay: false,
          };

          this.idempotencyRecords.set(idempotencyKey, {
            kind: 'GOODS_RECEIPT',
            payloadHash,
            result: structuredClone(result),
          });

          return structuredClone(result);
        });
      });
    });
  }

  /**
   * Internal atomic coordinator for multi-item site Material Consumption posting.
   * Acquires locks in strict global order:
   *   idempotencyKey -> sorted site balanceKeys
   * Validates all items and stock availability before a single synchronous commit across
   * site stock balances, STOCK_OUT movements, immutable consumption record, and idempotency store.
   */
  async applyConsumptionAtomic(
    command: MaterialConsumptionWriteCommand,
    target: ConsumptionCommitTarget,
  ): Promise<MaterialConsumptionResult> {
    if (command.items.length === 0) {
      throw new AppError(
        400,
        'EMPTY_CONSUMPTION_ITEMS',
        'At least one consumption item is required',
      );
    }

    const seenMaterials = new Set<string>();
    for (const item of command.items) {
      if (seenMaterials.has(item.materialId)) {
        throw new AppError(
          400,
          'DUPLICATE_CONSUMPTION_MATERIAL',
          `Duplicate materialId "${item.materialId}" in consumption record`,
          { materialId: item.materialId },
        );
      }
      seenMaterials.add(item.materialId);
    }

    let payloadHash: string;
    try {
      payloadHash = hashConsumptionCommand(command);
    } catch (error) {
      throw new AppError(
        400,
        'INVALID_QUANTITY',
        error instanceof Error ? error.message : 'Invalid quantity',
      );
    }

    const idempotencyKey = command.idempotencyKey.trim();

    return this.idempotencyLocks.runExclusive(idempotencyKey, async () => {
      const existingRecord = this.idempotencyRecords.get(idempotencyKey);
      if (existingRecord) {
        if (existingRecord.kind !== 'CONSUMPTION' || existingRecord.payloadHash !== payloadHash) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_CONFLICT',
            `Idempotency key "${idempotencyKey}" was already used with a different transaction payload`,
            { idempotencyKey },
          );
        }
        return {
          consumption: structuredClone(existingRecord.result.consumption),
          movements: structuredClone(existingRecord.result.movements),
          idempotentReplay: true,
        };
      }

      const resolvedItems = command.validateAndResolve();
      const targetBalanceKeys = resolvedItems.map((item) =>
        balanceKey('SITE', command.siteId, item.materialId),
      );

      return this.balanceLocks.runExclusiveSorted(targetBalanceKeys, () => {
        const nextBalances: Array<{ key: string; balance: StockBalance }> = [];
        const nextMovements: StockMovement[] = [];
        const consumptionItems: MaterialConsumptionItem[] = [];

        const now = new Date().toISOString();
        const consumptionId = randomUUID();
        const consumptionNumber = target.nextConsumptionNumber();

        for (const item of resolvedItems) {
          const key = balanceKey('SITE', command.siteId, item.materialId);
          const currentBalance = this.balances.get(key);
          const currentQty = currentBalance?.onHandQty ?? '0.0000';
          const currentAvgCost = currentBalance?.avgUnitCost ?? '0.0000';

          const nextQty = subtractQuantities(currentQty, item.consumedQuantity);
          if (parseDecimalQuantity(nextQty) < 0n) {
            throw new ConflictError(
              'INSUFFICIENT_STOCK',
              `Insufficient stock at SITE ${command.siteId} for material "${item.materialCodeSnapshot}": available ${currentQty} ${item.unit}, requested ${item.consumedQuantity} ${item.unit}`,
              {
                materialId: item.materialId,
                locationType: 'SITE',
                locationId: command.siteId,
                availableQty: currentQty,
                requestedQty: item.consumedQuantity,
                unit: item.unit,
              },
            );
          }

          const nextBalance: StockBalance = {
            id: currentBalance?.id ?? randomUUID(),
            locationType: 'SITE',
            locationId: command.siteId,
            materialId: item.materialId,
            unit: item.unit,
            onHandQty: nextQty,
            avgUnitCost: currentAvgCost,
            version: (currentBalance?.version ?? 0) + 1,
            updatedAt: now,
          };

          const consumptionItemId = randomUUID();
          const movementId = randomUUID();
          const movement: StockMovement = {
            id: movementId,
            locationType: 'SITE',
            locationId: command.siteId,
            materialId: item.materialId,
            movementType: 'STOCK_OUT',
            direction: 'OUT',
            unit: item.unit,
            quantity: item.consumedQuantity,
            quantityDelta: `-${item.consumedQuantity}`,
            unitCost: currentAvgCost,
            referenceType: 'CONSUMPTION',
            referenceId: consumptionId,
            referenceNumber: consumptionNumber,
            reason: item.reason ?? command.workDescription ?? 'Site material consumption',
            note: command.notes ?? '',
            idempotencyKey: `${idempotencyKey}:${consumptionItemId}`,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const consumptionItem: MaterialConsumptionItem = {
            id: consumptionItemId,
            materialId: item.materialId,
            materialCodeSnapshot: item.materialCodeSnapshot,
            materialNameSnapshot: item.materialNameSnapshot,
            unit: item.unit,
            consumedQuantity: item.consumedQuantity,
            ...(item.reason !== undefined ? { reason: item.reason } : {}),
            movementId,
          };

          nextBalances.push({ key, balance: nextBalance });
          nextMovements.push(movement);
          consumptionItems.push(consumptionItem);
        }

        const consumption: MaterialConsumption = {
          id: consumptionId,
          consumptionNumber,
          siteId: command.siteId,
          consumptionDate: command.consumptionDate,
          ...(command.workDescription !== undefined
            ? { workDescription: command.workDescription }
            : {}),
          ...(command.referenceNumber !== undefined
            ? { referenceNumber: command.referenceNumber }
            : {}),
          ...(command.notes !== undefined ? { notes: command.notes } : {}),
          status: 'COMPLETED',
          idempotencyKey,
          items: consumptionItems,
          createdAt: now,
          ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
        };

        // === Single synchronous atomic commit (zero awaits) ===
        for (const entry of nextBalances) {
          this.balances.set(entry.key, structuredClone(entry.balance));
          this.balanceKeyById.set(entry.balance.id, entry.key);
        }
        for (const movement of nextMovements) {
          this.movements.set(movement.id, structuredClone(movement));
        }
        target.saveConsumption(consumption);

        const result: MaterialConsumptionResult = {
          consumption,
          movements: nextMovements,
          idempotentReplay: false,
        };

        this.idempotencyRecords.set(idempotencyKey, {
          kind: 'CONSUMPTION',
          payloadHash,
          result: structuredClone(result),
        });

        return structuredClone(result);
      });
    });
  }

  /**
   * Internal atomic coordinator for multi-item site -> warehouse Material Return posting.
   * Acquires locks in strict global order:
   *   idempotencyKey -> deterministically sorted (site + warehouse) balanceKeys
   */
  async applyReturnAtomic(
    command: MaterialReturnWriteCommand,
    target: ReturnCommitTarget,
  ): Promise<MaterialReturnResult> {
    if (command.items.length === 0) {
      throw new AppError(400, 'EMPTY_RETURN_ITEMS', 'At least one return item is required');
    }

    const seenMaterials = new Set<string>();
    for (const item of command.items) {
      if (seenMaterials.has(item.materialId)) {
        throw new AppError(
          400,
          'DUPLICATE_RETURN_MATERIAL',
          `Duplicate materialId "${item.materialId}" in return record`,
          { materialId: item.materialId },
        );
      }
      seenMaterials.add(item.materialId);
    }

    let payloadHash: string;
    try {
      payloadHash = hashReturnCommand(command);
    } catch (error) {
      throw new AppError(
        400,
        'INVALID_QUANTITY',
        error instanceof Error ? error.message : 'Invalid quantity',
      );
    }

    const idempotencyKey = command.idempotencyKey.trim();

    return this.idempotencyLocks.runExclusive(idempotencyKey, async () => {
      const existingRecord = this.idempotencyRecords.get(idempotencyKey);
      if (existingRecord) {
        if (existingRecord.kind !== 'RETURN' || existingRecord.payloadHash !== payloadHash) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_CONFLICT',
            `Idempotency key "${idempotencyKey}" was already used with a different transaction payload`,
            { idempotencyKey },
          );
        }
        return {
          materialReturn: structuredClone(existingRecord.result.materialReturn),
          movements: structuredClone(existingRecord.result.movements),
          idempotentReplay: true,
        };
      }

      const resolvedItems = command.validateAndResolve();
      const lockKeys: string[] = [];
      for (const item of resolvedItems) {
        lockKeys.push(balanceKey('SITE', command.sourceSiteId, item.materialId));
        lockKeys.push(balanceKey('WAREHOUSE', command.destinationWarehouseId, item.materialId));
      }

      return this.balanceLocks.runExclusiveSorted(lockKeys, () => {
        const nextBalances: Array<{ key: string; balance: StockBalance }> = [];
        const nextMovements: StockMovement[] = [];
        const returnItems: MaterialReturnItem[] = [];

        const now = new Date().toISOString();
        const returnId = randomUUID();
        const returnNumber = target.nextReturnNumber();

        for (const item of resolvedItems) {
          const sourceKey = balanceKey('SITE', command.sourceSiteId, item.materialId);
          const destKey = balanceKey('WAREHOUSE', command.destinationWarehouseId, item.materialId);

          const currentSource = this.balances.get(sourceKey);
          const sourceQty = currentSource?.onHandQty ?? '0.0000';
          const sourceAvgCost = currentSource?.avgUnitCost ?? '0.0000';
          const nextSourceQty = subtractQuantities(sourceQty, item.returnedQuantity);

          if (parseDecimalQuantity(nextSourceQty) < 0n) {
            throw new ConflictError(
              'INSUFFICIENT_STOCK',
              `Insufficient stock at SITE ${command.sourceSiteId} for material "${item.materialCodeSnapshot}": available ${sourceQty} ${item.unit}, requested ${item.returnedQuantity} ${item.unit}`,
              {
                materialId: item.materialId,
                locationType: 'SITE',
                locationId: command.sourceSiteId,
                availableQty: sourceQty,
                requestedQty: item.returnedQuantity,
                unit: item.unit,
              },
            );
          }

          const currentDest = this.balances.get(destKey);
          const destQty = currentDest?.onHandQty ?? '0.0000';
          const destAvgCost = currentDest?.avgUnitCost ?? '0.0000';
          const nextDestQty = addQuantities(destQty, item.returnedQuantity);
          const nextDestAvgCost = calculateWeightedAverageCost(
            destQty,
            destAvgCost,
            item.returnedQuantity,
            sourceAvgCost,
          );

          const nextSourceBalance: StockBalance = {
            id: currentSource?.id ?? randomUUID(),
            locationType: 'SITE',
            locationId: command.sourceSiteId,
            materialId: item.materialId,
            unit: item.unit,
            onHandQty: nextSourceQty,
            avgUnitCost: sourceAvgCost,
            version: (currentSource?.version ?? 0) + 1,
            updatedAt: now,
          };

          const nextDestBalance: StockBalance = {
            id: currentDest?.id ?? randomUUID(),
            locationType: 'WAREHOUSE',
            locationId: command.destinationWarehouseId,
            materialId: item.materialId,
            unit: item.unit,
            onHandQty: nextDestQty,
            avgUnitCost: nextDestAvgCost,
            version: (currentDest?.version ?? 0) + 1,
            updatedAt: now,
          };

          const returnItemId = randomUUID();
          const outMovementId = randomUUID();
          const inMovementId = randomUUID();

          const outMovement: StockMovement = {
            id: outMovementId,
            locationType: 'SITE',
            locationId: command.sourceSiteId,
            materialId: item.materialId,
            movementType: 'STOCK_OUT',
            direction: 'OUT',
            unit: item.unit,
            quantity: item.returnedQuantity,
            quantityDelta: `-${item.returnedQuantity}`,
            unitCost: sourceAvgCost,
            referenceType: 'RETURN',
            referenceId: returnId,
            referenceNumber: returnNumber,
            reason: command.reason,
            note: command.notes ?? '',
            idempotencyKey: `${idempotencyKey}:${returnItemId}:OUT`,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const inMovement: StockMovement = {
            id: inMovementId,
            locationType: 'WAREHOUSE',
            locationId: command.destinationWarehouseId,
            materialId: item.materialId,
            movementType: 'STOCK_IN',
            direction: 'IN',
            unit: item.unit,
            quantity: item.returnedQuantity,
            quantityDelta: item.returnedQuantity,
            unitCost: sourceAvgCost,
            referenceType: 'RETURN',
            referenceId: returnId,
            referenceNumber: returnNumber,
            reason: command.reason,
            note: command.notes ?? '',
            idempotencyKey: `${idempotencyKey}:${returnItemId}:IN`,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const returnItem: MaterialReturnItem = {
            id: returnItemId,
            materialId: item.materialId,
            materialCodeSnapshot: item.materialCodeSnapshot,
            materialNameSnapshot: item.materialNameSnapshot,
            unit: item.unit,
            returnedQuantity: item.returnedQuantity,
            movementId: outMovementId,
            destinationMovementId: inMovementId,
          };

          nextBalances.push({ key: sourceKey, balance: nextSourceBalance });
          nextBalances.push({ key: destKey, balance: nextDestBalance });
          nextMovements.push(outMovement, inMovement);
          returnItems.push(returnItem);
        }

        const materialReturn: MaterialReturn = {
          id: returnId,
          returnNumber,
          sourceSiteId: command.sourceSiteId,
          destinationWarehouseId: command.destinationWarehouseId,
          returnDate: command.returnDate,
          reason: command.reason,
          ...(command.notes !== undefined ? { notes: command.notes } : {}),
          status: 'COMPLETED',
          idempotencyKey,
          items: returnItems,
          createdAt: now,
          ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
        };

        // === Single synchronous atomic commit (zero awaits) ===
        for (const entry of nextBalances) {
          this.balances.set(entry.key, structuredClone(entry.balance));
          this.balanceKeyById.set(entry.balance.id, entry.key);
        }
        for (const movement of nextMovements) {
          this.movements.set(movement.id, structuredClone(movement));
        }
        target.saveReturn(materialReturn);

        const result: MaterialReturnResult = {
          materialReturn,
          movements: nextMovements,
          idempotentReplay: false,
        };

        this.idempotencyRecords.set(idempotencyKey, {
          kind: 'RETURN',
          payloadHash,
          result: structuredClone(result),
        });

        return structuredClone(result);
      });
    });
  }

  /**
   * Internal atomic coordinator for multi-item site Material Wastage posting.
   * Acquires locks in strict global order:
   *   idempotencyKey -> deterministically sorted site balanceKeys
   */
  async applyWastageAtomic(
    command: MaterialWastageWriteCommand,
    target: WastageCommitTarget,
  ): Promise<MaterialWastageResult> {
    if (command.items.length === 0) {
      throw new AppError(400, 'EMPTY_WASTAGE_ITEMS', 'At least one wastage item is required');
    }

    const seenMaterials = new Set<string>();
    for (const item of command.items) {
      if (seenMaterials.has(item.materialId)) {
        throw new AppError(
          400,
          'DUPLICATE_WASTAGE_MATERIAL',
          `Duplicate materialId "${item.materialId}" in wastage record`,
          { materialId: item.materialId },
        );
      }
      seenMaterials.add(item.materialId);
    }

    let payloadHash: string;
    try {
      payloadHash = hashWastageCommand(command);
    } catch (error) {
      throw new AppError(
        400,
        'INVALID_QUANTITY',
        error instanceof Error ? error.message : 'Invalid quantity',
      );
    }

    const idempotencyKey = command.idempotencyKey.trim();

    return this.idempotencyLocks.runExclusive(idempotencyKey, async () => {
      const existingRecord = this.idempotencyRecords.get(idempotencyKey);
      if (existingRecord) {
        if (existingRecord.kind !== 'WASTAGE' || existingRecord.payloadHash !== payloadHash) {
          throw new ConflictError(
            'IDEMPOTENCY_KEY_CONFLICT',
            `Idempotency key "${idempotencyKey}" was already used with a different transaction payload`,
            { idempotencyKey },
          );
        }
        return {
          wastage: structuredClone(existingRecord.result.wastage),
          movements: structuredClone(existingRecord.result.movements),
          idempotentReplay: true,
        };
      }

      const resolvedItems = command.validateAndResolve();
      const targetBalanceKeys = resolvedItems.map((item) =>
        balanceKey('SITE', command.siteId, item.materialId),
      );

      return this.balanceLocks.runExclusiveSorted(targetBalanceKeys, () => {
        const nextBalances: Array<{ key: string; balance: StockBalance }> = [];
        const nextMovements: StockMovement[] = [];
        const wastageItems: MaterialWastageItem[] = [];

        const now = new Date().toISOString();
        const wastageId = randomUUID();
        const wastageNumber = target.nextWastageNumber();

        for (const item of resolvedItems) {
          const key = balanceKey('SITE', command.siteId, item.materialId);
          const currentBalance = this.balances.get(key);
          const currentQty = currentBalance?.onHandQty ?? '0.0000';
          const currentAvgCost = currentBalance?.avgUnitCost ?? '0.0000';
          const nextQty = subtractQuantities(currentQty, item.wastedQuantity);

          if (parseDecimalQuantity(nextQty) < 0n) {
            throw new ConflictError(
              'INSUFFICIENT_STOCK',
              `Insufficient stock at SITE ${command.siteId} for material "${item.materialCodeSnapshot}": available ${currentQty} ${item.unit}, requested ${item.wastedQuantity} ${item.unit}`,
              {
                materialId: item.materialId,
                locationType: 'SITE',
                locationId: command.siteId,
                availableQty: currentQty,
                requestedQty: item.wastedQuantity,
                unit: item.unit,
              },
            );
          }

          const nextBalance: StockBalance = {
            id: currentBalance?.id ?? randomUUID(),
            locationType: 'SITE',
            locationId: command.siteId,
            materialId: item.materialId,
            unit: item.unit,
            onHandQty: nextQty,
            avgUnitCost: currentAvgCost,
            version: (currentBalance?.version ?? 0) + 1,
            updatedAt: now,
          };

          const wastageItemId = randomUUID();
          const movementId = randomUUID();
          const movement: StockMovement = {
            id: movementId,
            locationType: 'SITE',
            locationId: command.siteId,
            materialId: item.materialId,
            movementType: 'STOCK_OUT',
            direction: 'OUT',
            unit: item.unit,
            quantity: item.wastedQuantity,
            quantityDelta: `-${item.wastedQuantity}`,
            unitCost: currentAvgCost,
            referenceType: 'WASTAGE',
            referenceId: wastageId,
            referenceNumber: wastageNumber,
            reason: item.reason ?? command.description ?? command.reason,
            note: command.notes ?? '',
            idempotencyKey: `${idempotencyKey}:${wastageItemId}`,
            ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
            createdAt: now,
          };

          const wastageItem: MaterialWastageItem = {
            id: wastageItemId,
            materialId: item.materialId,
            materialCodeSnapshot: item.materialCodeSnapshot,
            materialNameSnapshot: item.materialNameSnapshot,
            unit: item.unit,
            wastedQuantity: item.wastedQuantity,
            ...(item.reason !== undefined ? { reason: item.reason } : {}),
            movementId,
          };

          nextBalances.push({ key, balance: nextBalance });
          nextMovements.push(movement);
          wastageItems.push(wastageItem);
        }

        const wastage: MaterialWastage = {
          id: wastageId,
          wastageNumber,
          siteId: command.siteId,
          wastageDate: command.wastageDate,
          reason: command.reason,
          ...(command.description !== undefined ? { description: command.description } : {}),
          ...(command.notes !== undefined ? { notes: command.notes } : {}),
          status: 'COMPLETED',
          idempotencyKey,
          items: wastageItems,
          createdAt: now,
          ...(command.actorId !== undefined ? { actorId: command.actorId } : {}),
        };

        // === Single synchronous atomic commit (zero awaits) ===
        for (const entry of nextBalances) {
          this.balances.set(entry.key, structuredClone(entry.balance));
          this.balanceKeyById.set(entry.balance.id, entry.key);
        }
        for (const movement of nextMovements) {
          this.movements.set(movement.id, structuredClone(movement));
        }
        target.saveWastage(wastage);

        const result: MaterialWastageResult = {
          wastage,
          movements: nextMovements,
          idempotentReplay: false,
        };

        this.idempotencyRecords.set(idempotencyKey, {
          kind: 'WASTAGE',
          payloadHash,
          result: structuredClone(result),
        });

        return structuredClone(result);
      });
    });
  }

  /**
   * Internal seed-only helper to load matched opening balances and OPENING movement records.
   * Not exposed on the public DataStore interface.
   */
  seedOpeningEntry(balance: StockBalance, movement: StockMovement): void {
    const key = balanceKey(balance.locationType, balance.locationId, balance.materialId);
    if (this.balances.has(key)) {
      throw new ConflictError(
        'DUPLICATE_OPENING_BALANCE',
        `Opening balance already exists for ${key}`,
      );
    }
    if (this.movements.has(movement.id)) {
      throw new ConflictError('DUPLICATE_MOVEMENT_ID', `Movement already exists: ${movement.id}`);
    }

    assertNonNegativeQuantity(balance.onHandQty);
    assertNonNegativeQuantity(balance.avgUnitCost);
    assertPositiveQuantity(movement.quantity);
    parseDecimalQuantity(movement.quantityDelta);
    assertNonNegativeQuantity(movement.unitCost);

    this.balances.set(key, structuredClone(balance));
    this.balanceKeyById.set(balance.id, key);
    this.movements.set(movement.id, structuredClone(movement));
  }
}
