import { randomUUID } from 'node:crypto';
import net from 'node:net';
import type {
  BillingSummaryDto,
  CreateBillRequest,
  CreateBillingMachineRequest,
  DispatchPrintJobRequest,
  GstSupplyType,
  ImportBillsRequest,
  ImportBillsResponse,
  ListBillsQuery,
  PaginatedBillsResponse,
  PaymentStatus,
  PrintJobStatus,
  RecordBillPaymentRequest,
  RenderedReceiptResponse,
  StockAlertDto,
  StockDeductionSummaryDto,
  UpdateBillingMachineRequest,
} from '@inventory/shared';
import { AppError, ConflictError, NotFoundError } from '../../lib/errors.js';
import { calculateLineTotal, formatMoney, parseMoney } from '../../lib/money.js';
import { formatDecimalQuantity, parseDecimalQuantity } from '../../lib/quantity.js';
import { computeStockAlerts } from '../inventory/stock-alerts.service.js';
import { paginate } from '../../lib/pagination.js';
import type {
  Bill,
  BillItem,
  BillPayment,
  BillingMachine,
  DataStore,
  PrintJob,
} from '../../store/types.js';
import { formatReceiptForMachine } from './receipt-formatter.js';

function formatSignedMoney(scaled: bigint): string {
  if (scaled < 0n) {
    return `-${formatMoney(-scaled)}`;
  }
  return formatMoney(scaled);
}

function nextBillNumber(store: DataStore): string {
  let maxNum = 0;
  for (const bill of store.bills.list()) {
    const match = /^INV-(\d+)$/.exec(bill.billNumber);
    if (match && match[1]) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `INV-${String(maxNum + 1).padStart(6, '0')}`;
}

function computePaymentStatus(paidScaled: bigint, grandTotalScaled: bigint): PaymentStatus {
  if (paidScaled <= 0n) return 'UNPAID';
  if (paidScaled >= grandTotalScaled) return 'PAID';
  return 'PARTIALLY_PAID';
}

function computeTaxForLine(
  taxableScaled: bigint,
  taxRate: number,
  supplyType: GstSupplyType,
): { cgst: bigint; sgst: bigint; igst: bigint; tax: bigint } {
  if (supplyType === 'EXEMPT' || taxRate <= 0) {
    return { cgst: 0n, sgst: 0n, igst: 0n, tax: 0n };
  }
  const taxBps = BigInt(Math.round(taxRate * 100));
  const tax = (taxableScaled * taxBps + 5000n) / 10000n;
  if (supplyType === 'INTER_STATE') {
    return { cgst: 0n, sgst: 0n, igst: tax, tax };
  }
  const cgst = tax / 2n;
  const sgst = tax - cgst;
  return { cgst, sgst, igst: 0n, tax };
}

function calculateBillLinesAndTotals(
  input: Pick<CreateBillRequest, 'items' | 'supplyType' | 'autoRoundOff'>,
  store: DataStore,
) {
  let subtotalScaled = 0n;
  let discountTotalScaled = 0n;
  let taxableTotalScaled = 0n;
  let cgstTotalScaled = 0n;
  let sgstTotalScaled = 0n;
  let igstTotalScaled = 0n;
  let taxTotalScaled = 0n;

  const items: BillItem[] = input.items.map((item) => {
    const material = item.materialId
      ? store.materials.getById(item.materialId)
      : item.skuCode
        ? store.materials.findOne(
            (m) => m.materialCode.toLowerCase() === item.skuCode!.trim().toLowerCase(),
          )
        : null;
    if (item.materialId && !material) {
      throw new NotFoundError('Material', item.materialId);
    }

    const grossStr = calculateLineTotal(item.quantity, item.unitPrice);
    const grossScaled = parseMoney(grossStr);
    const discountBps = BigInt(Math.round(item.discountPercent * 100));
    const discountScaled = (grossScaled * discountBps + 5000n) / 10000n;
    const taxableScaled = grossScaled - discountScaled;

    const { cgst, sgst, igst, tax } = computeTaxForLine(
      taxableScaled,
      item.taxRate,
      input.supplyType,
    );
    const lineTotalScaled = taxableScaled + tax;

    subtotalScaled += grossScaled;
    discountTotalScaled += discountScaled;
    taxableTotalScaled += taxableScaled;
    cgstTotalScaled += cgst;
    sgstTotalScaled += sgst;
    igstTotalScaled += igst;
    taxTotalScaled += tax;

    return {
      id: randomUUID(),
      materialId: material?.id ?? item.materialId,
      skuCode: item.skuCode ?? material?.materialCode,
      description: item.description || material?.name || 'Item',
      hsnCode: item.hsnCode,
      unit: material ? material.unit : item.unit,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discountPercent: item.discountPercent,
      discountAmount: formatMoney(discountScaled),
      taxableAmount: formatMoney(taxableScaled),
      taxRate: item.taxRate,
      cgstAmount: formatMoney(cgst),
      sgstAmount: formatMoney(sgst),
      igstAmount: formatMoney(igst),
      taxAmount: formatMoney(tax),
      lineTotal: formatMoney(lineTotalScaled),
      locationType: item.locationType,
      locationId: item.locationId,
    };
  });

  const exactGrandScaled = taxableTotalScaled + taxTotalScaled;
  let roundOffScaled = 0n;
  let grandTotalScaled = exactGrandScaled;

  if (input.autoRoundOff) {
    const remainder = exactGrandScaled % 100n;
    if (remainder >= 50n) {
      roundOffScaled = 100n - remainder;
    } else if (remainder > 0n) {
      roundOffScaled = -remainder;
    }
    grandTotalScaled = exactGrandScaled + roundOffScaled;
  }

  return {
    items,
    subtotal: formatMoney(subtotalScaled),
    discountTotal: formatMoney(discountTotalScaled),
    taxableTotal: formatMoney(taxableTotalScaled),
    cgstTotal: formatMoney(cgstTotalScaled),
    sgstTotal: formatMoney(sgstTotalScaled),
    igstTotal: formatMoney(igstTotalScaled),
    taxTotal: formatMoney(taxTotalScaled),
    roundOff: formatSignedMoney(roundOffScaled),
    grandTotal: formatMoney(grandTotalScaled),
    grandTotalScaled,
  };
}

function resolveStockLocationName(
  store: DataStore,
  locationType: 'WAREHOUSE' | 'SITE',
  locationId: string,
): string {
  if (locationType === 'WAREHOUSE') {
    return store.warehouses.getById(locationId)?.name ?? 'Warehouse';
  }
  return store.sites.getById(locationId)?.name ?? 'Site';
}

function pickSourceLocationForItem(
  store: DataStore,
  materialId: string,
  requiredQtyScaled: bigint,
  preferredType?: 'WAREHOUSE' | 'SITE',
  preferredId?: string,
): { locationType: 'WAREHOUSE' | 'SITE'; locationId: string } {
  if (preferredType && preferredId) {
    const preferredBal = store.stockBalances.getByLocationAndMaterial(
      preferredType,
      preferredId,
      materialId,
    );
    if (preferredBal && parseDecimalQuantity(preferredBal.onHandQty) >= requiredQtyScaled) {
      return { locationType: preferredType, locationId: preferredId };
    }
  }
  // Automatically pick the warehouse or site holding enough stock for this material
  const candidates = store.stockBalances
    .listByMaterial(materialId)
    .filter((b) => parseDecimalQuantity(b.onHandQty) >= requiredQtyScaled)
    .sort((a, b) => {
      if (a.locationType !== b.locationType) {
        return a.locationType === 'WAREHOUSE' ? -1 : 1;
      }
      const diff = parseDecimalQuantity(b.onHandQty) - parseDecimalQuantity(a.onHandQty);
      return diff > 0n ? -1 : diff < 0n ? 1 : 0;
    });
  if (candidates[0]) {
    return {
      locationType: candidates[0].locationType,
      locationId: candidates[0].locationId,
    };
  }
  if (preferredType && preferredId) {
    return { locationType: preferredType, locationId: preferredId };
  }
  const mat = store.materials.getById(materialId);
  throw new AppError(
    409,
    'INSUFFICIENT_STOCK',
    `Insufficient stock across all warehouses and sites for ${mat?.name ?? materialId}.`,
  );
}

async function deductStockForBill(
  store: DataStore,
  billNumber: string,
  fallbackLocationType: 'WAREHOUSE' | 'SITE' | undefined,
  fallbackLocationId: string | undefined,
  items: BillItem[],
  actorId?: string,
): Promise<{
  items: BillItem[];
  stockDeductions: StockDeductionSummaryDto[];
  stockAlerts: StockAlertDto[];
}> {
  const updatedItems: BillItem[] = [];
  const stockDeductions: StockDeductionSummaryDto[] = [];
  const affectedMaterialIds: string[] = [];

  for (const item of items) {
    if (!item.materialId) {
      updatedItems.push(item);
      continue;
    }
    const qtyScaled = parseDecimalQuantity(item.quantity);
    const chosen = pickSourceLocationForItem(
      store,
      item.materialId,
      qtyScaled,
      item.locationType ?? fallbackLocationType,
      item.locationId ?? fallbackLocationId,
    );
    const beforeBal = store.stockBalances.getByLocationAndMaterial(
      chosen.locationType,
      chosen.locationId,
      item.materialId,
    );
    const previousQty = beforeBal?.onHandQty ?? '0.0000';

    const result = await store.stockTransactions.applyTransaction({
      materialId: item.materialId,
      locationType: chosen.locationType,
      locationId: chosen.locationId,
      unit: item.unit,
      movementType: 'STOCK_OUT',
      direction: 'OUT',
      quantity: item.quantity,
      referenceType: 'BILL',
      referenceNumber: billNumber,
      reason: `Sold / billed on ${billNumber}`,
      note: `Billing deduction for ${item.description}`,
      idempotencyKey: `bill-out-${billNumber}-${item.id}`,
      actorId,
    });

    affectedMaterialIds.push(item.materialId);
    updatedItems.push({
      ...item,
      movementId: result.movement.id,
      locationType: chosen.locationType,
      locationId: chosen.locationId,
    });

    const material = store.materials.getById(item.materialId);
    const remainingQty = result.balance.onHandQty;
    const matAlerts = computeStockAlerts(store, [item.materialId]);
    const alertForMat = matAlerts.alerts[0];
    const percentRemaining = alertForMat
      ? alertForMat.percentRemaining
      : (() => {
          const prevScaled = parseDecimalQuantity(previousQty);
          const remScaled = parseDecimalQuantity(remainingQty);
          return prevScaled > 0n
            ? Math.min(100, Number((remScaled * 1000n) / prevScaled) / 10)
            : 100;
        })();

    stockDeductions.push({
      materialId: item.materialId,
      materialCode: material?.materialCode ?? item.skuCode ?? 'ITEM',
      materialName: material?.name ?? item.description,
      unit: item.unit,
      deductedQty: formatDecimalQuantity(qtyScaled),
      previousQty,
      remainingQty,
      locationType: chosen.locationType,
      locationId: chosen.locationId,
      locationName: resolveStockLocationName(store, chosen.locationType, chosen.locationId),
      percentRemaining,
    });
  }

  const stockAlerts =
    affectedMaterialIds.length > 0
      ? computeStockAlerts(store, Array.from(new Set(affectedMaterialIds))).alerts
      : [];

  return { items: updatedItems, stockDeductions, stockAlerts };
}

export type BillWithStockMeta = Bill & {
  stockDeductions?: StockDeductionSummaryDto[];
  stockAlerts?: StockAlertDto[];
};

export async function createBill(
  store: DataStore,
  input: CreateBillRequest,
  actorId?: string,
): Promise<BillWithStockMeta> {
  if (input.idempotencyKey) {
    const existing = store.bills.findOne((b) => b.idempotencyKey === input.idempotencyKey);
    if (existing) return existing;
  }

  if (input.locationType && input.locationId) {
    const exists =
      input.locationType === 'WAREHOUSE'
        ? store.warehouses.exists(input.locationId)
        : store.sites.exists(input.locationId);
    if (!exists) {
      throw new NotFoundError(input.locationType, input.locationId);
    }
  }

  if (input.supplierId && !store.suppliers.exists(input.supplierId)) {
    throw new NotFoundError('Supplier', input.supplierId);
  }
  if (input.sourceMachineId && !store.billingMachines.exists(input.sourceMachineId)) {
    throw new NotFoundError('BillingMachine', input.sourceMachineId);
  }

  const calc = calculateBillLinesAndTotals(input, store);
  const billNumber = nextBillNumber(store);
  const shouldIssue = input.issueImmediately;

  let finalItems = calc.items;
  let stockDeducted = false;
  let stockDeductions: StockDeductionSummaryDto[] | undefined;
  let stockAlerts: StockAlertDto[] | undefined;

  if (shouldIssue && input.deductStock && input.billType !== 'SUPPLIER_BILL') {
    const deducted = await deductStockForBill(
      store,
      billNumber,
      input.locationType,
      input.locationId,
      calc.items,
      actorId,
    );
    finalItems = deducted.items;
    stockDeductions = deducted.stockDeductions;
    stockAlerts = deducted.stockAlerts;
    stockDeducted = deducted.stockDeductions.length > 0;
  }

  const payments: BillPayment[] = [];
  let paidScaled = 0n;
  if (input.initialPayment) {
    const paymentScaled = parseMoney(input.initialPayment.amount);
    if (paymentScaled > 0n) {
      paidScaled = paymentScaled;
      payments.push({
        id: randomUUID(),
        method: input.initialPayment.method,
        amount: formatMoney(paymentScaled),
        referenceNumber: input.initialPayment.referenceNumber || undefined,
        paidAt: input.initialPayment.paidAt ?? new Date().toISOString(),
        note: input.initialPayment.note || undefined,
        recordedBy: actorId,
      });
    }
  }

  const balanceDueScaled =
    calc.grandTotalScaled > paidScaled ? calc.grandTotalScaled - paidScaled : 0n;
  const paymentStatus = computePaymentStatus(paidScaled, calc.grandTotalScaled);
  const status = !shouldIssue ? 'DRAFT' : paymentStatus === 'PAID' ? 'PAID' : 'ISSUED';

  const createdRecord = store.bills.create({
    billNumber,
    billType: input.billType,
    status,
    paymentStatus,
    billDate: input.billDate,
    dueDate: input.dueDate || undefined,
    currencyCode: input.currencyCode,
    supplyType: input.supplyType,
    partyName: input.partyName,
    partyPhone: input.partyPhone || undefined,
    partyEmail: input.partyEmail || undefined,
    partyGstin: input.partyGstin || undefined,
    partyAddress: input.partyAddress || undefined,
    locationType: input.locationType,
    locationId: input.locationId,
    siteId: input.siteId,
    supplierId: input.supplierId,
    purchaseOrderId: input.purchaseOrderId,
    sourceMachineId: input.sourceMachineId,
    externalMachineRef: input.externalMachineRef || undefined,
    deductStock: input.deductStock && input.billType !== 'SUPPLIER_BILL',
    stockDeducted,
    items: finalItems,
    payments,
    subtotal: calc.subtotal,
    discountTotal: calc.discountTotal,
    taxableTotal: calc.taxableTotal,
    cgstTotal: calc.cgstTotal,
    sgstTotal: calc.sgstTotal,
    igstTotal: calc.igstTotal,
    taxTotal: calc.taxTotal,
    roundOff: calc.roundOff,
    grandTotal: calc.grandTotal,
    paidAmount: formatMoney(paidScaled),
    balanceDue: formatMoney(balanceDueScaled),
    notes: input.notes || undefined,
    actorId,
    approvedBy: shouldIssue ? actorId : undefined,
    approvedAt: shouldIssue ? new Date().toISOString() : undefined,
    idempotencyKey: input.idempotencyKey,
  });
  return {
    ...createdRecord,
    ...(stockDeductions ? { stockDeductions } : {}),
    ...(stockAlerts ? { stockAlerts } : {}),
  };
}

export function listBills(store: DataStore, query: ListBillsQuery): PaginatedBillsResponse {
  const q = query.q?.trim().toLowerCase();
  const filtered = store.bills.findAll((bill) => {
    if (query.billType && bill.billType !== query.billType) return false;
    if (query.status && bill.status !== query.status) return false;
    if (query.paymentStatus && bill.paymentStatus !== query.paymentStatus) return false;
    if (query.fromDate && bill.billDate < query.fromDate) return false;
    if (query.toDate && bill.billDate > query.toDate) return false;
    if (query.locationType && bill.locationType !== query.locationType) return false;
    if (query.locationId && bill.locationId !== query.locationId) return false;
    if (q) {
      const hay = [
        bill.billNumber,
        bill.partyName,
        bill.partyPhone ?? '',
        bill.partyGstin ?? '',
        bill.externalMachineRef ?? '',
        ...bill.items.map((i) => `${i.description} ${i.skuCode ?? ''}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = query.order === 'asc' ? 1 : -1;
  const sorted = [...filtered].sort((a, b) => {
    if (query.sort === 'grandTotal') {
      const av = parseMoney(a.grandTotal);
      const bv = parseMoney(b.grandTotal);
      return (av < bv ? -1 : av > bv ? 1 : 0) * dir;
    }
    const av =
      query.sort === 'billDate'
        ? a.billDate
        : query.sort === 'billNumber'
          ? a.billNumber
          : a.createdAt;
    const bv =
      query.sort === 'billDate'
        ? b.billDate
        : query.sort === 'billNumber'
          ? b.billNumber
          : b.createdAt;
    return av.localeCompare(bv) * dir;
  });
  return paginate(sorted, query.page, query.limit);
}

export function getBillById(store: DataStore, id: string): Bill {
  const bill = store.bills.getById(id);
  if (!bill) throw new NotFoundError('Bill', id);
  return bill;
}

export async function issueBill(
  store: DataStore,
  id: string,
  actorId?: string,
): Promise<BillWithStockMeta> {
  const bill = getBillById(store, id);
  if (bill.status === 'VOID') {
    throw new ConflictError('BILL_VOID', 'Voided bills cannot be issued.');
  }
  if (bill.status !== 'DRAFT') {
    return bill;
  }

  let items = bill.items;
  let stockDeducted = bill.stockDeducted;
  let stockDeductions: StockDeductionSummaryDto[] | undefined;
  let stockAlerts: StockAlertDto[] | undefined;
  if (bill.deductStock && !bill.stockDeducted && bill.billType !== 'SUPPLIER_BILL') {
    const deducted = await deductStockForBill(
      store,
      bill.billNumber,
      bill.locationType,
      bill.locationId,
      bill.items,
      actorId,
    );
    items = deducted.items;
    stockDeductions = deducted.stockDeductions;
    stockAlerts = deducted.stockAlerts;
    stockDeducted = deducted.stockDeductions.length > 0;
  }

  const nextStatus = bill.paymentStatus === 'PAID' ? 'PAID' : 'ISSUED';
  const updated = store.bills.update(id, {
    status: nextStatus,
    items,
    stockDeducted,
    approvedBy: actorId,
    approvedAt: new Date().toISOString(),
  });
  if (!updated) throw new NotFoundError('Bill', id);
  return {
    ...updated,
    ...(stockDeductions ? { stockDeductions } : {}),
    ...(stockAlerts ? { stockAlerts } : {}),
  };
}

export async function recordBillPayment(
  store: DataStore,
  id: string,
  input: RecordBillPaymentRequest,
  actorId?: string,
): Promise<BillWithStockMeta> {
  const bill = getBillById(store, id);
  if (bill.status === 'VOID') {
    throw new ConflictError('BILL_VOID', 'Cannot record a payment on a voided bill.');
  }

  const paymentScaled = parseMoney(input.amount);
  if (paymentScaled <= 0n) {
    throw new AppError(400, 'BAD_REQUEST', 'Payment amount must be greater than zero.');
  }

  const newPayment: BillPayment = {
    id: randomUUID(),
    method: input.method,
    amount: formatMoney(paymentScaled),
    referenceNumber: input.referenceNumber || undefined,
    paidAt: input.paidAt ?? new Date().toISOString(),
    note: input.note || undefined,
    recordedBy: actorId,
  };

  const grandTotalScaled = parseMoney(bill.grandTotal);
  const newPaidScaled = parseMoney(bill.paidAmount) + paymentScaled;
  const newBalanceScaled = grandTotalScaled > newPaidScaled ? grandTotalScaled - newPaidScaled : 0n;
  const paymentStatus = computePaymentStatus(newPaidScaled, grandTotalScaled);

  let items = bill.items;
  let stockDeducted = bill.stockDeducted;
  let stockDeductions: StockDeductionSummaryDto[] | undefined;
  let stockAlerts: StockAlertDto[] | undefined;
  if (bill.deductStock && !bill.stockDeducted && bill.billType !== 'SUPPLIER_BILL') {
    const deducted = await deductStockForBill(
      store,
      bill.billNumber,
      bill.locationType,
      bill.locationId,
      bill.items,
      actorId,
    );
    items = deducted.items;
    stockDeductions = deducted.stockDeductions;
    stockAlerts = deducted.stockAlerts;
    stockDeducted = deducted.stockDeductions.length > 0;
  }

  const status =
    paymentStatus === 'PAID' ? 'PAID' : bill.status === 'DRAFT' ? 'ISSUED' : bill.status;
  const updated = store.bills.update(id, {
    items,
    stockDeducted,
    payments: [...bill.payments, newPayment],
    paidAmount: formatMoney(newPaidScaled),
    balanceDue: formatMoney(newBalanceScaled),
    paymentStatus,
    status,
  });
  if (!updated) throw new NotFoundError('Bill', id);
  return {
    ...updated,
    ...(stockDeductions ? { stockDeductions } : {}),
    ...(stockAlerts ? { stockAlerts } : {}),
  };
}

export async function voidBill(
  store: DataStore,
  id: string,
  reason: string,
  actorId?: string,
): Promise<Bill> {
  const bill = getBillById(store, id);
  if (bill.status === 'VOID') {
    return bill;
  }

  if (bill.stockDeducted) {
    for (const item of bill.items) {
      if (!item.materialId) continue;
      const revLocType = item.locationType ?? bill.locationType;
      const revLocId = item.locationId ?? bill.locationId;
      if (!revLocType || !revLocId) continue;
      await store.stockTransactions.applyTransaction({
        materialId: item.materialId,
        locationType: revLocType,
        locationId: revLocId,
        unit: item.unit,
        movementType: 'REVERSAL',
        direction: 'IN',
        quantity: item.quantity,
        referenceType: 'BILL_VOID',
        referenceNumber: bill.billNumber,
        reason: `Void reversal for ${bill.billNumber}: ${reason}`,
        note: `Automatic stock restoration on bill void`,
        idempotencyKey: `bill-void-${bill.billNumber}-${item.id}`,
        actorId,
      });
    }
  }

  const updated = store.bills.update(id, {
    status: 'VOID',
    voidReason: reason,
    stockDeducted: false,
    paymentStatus: parseMoney(bill.paidAmount) > 0n ? 'REFUNDED' : bill.paymentStatus,
  });
  if (!updated) throw new NotFoundError('Bill', id);
  return updated;
}

export function getBillingSummary(store: DataStore): BillingSummaryDto {
  const allBills = store.bills.list();
  let draftBills = 0;
  let issuedBills = 0;
  let paidBills = 0;
  let voidBills = 0;

  let salesScaled = 0n;
  let collectedScaled = 0n;
  let outstandingScaled = 0n;
  let taxScaled = 0n;
  let payablesScaled = 0n;

  for (const bill of allBills) {
    if (bill.status === 'DRAFT') draftBills += 1;
    else if (bill.status === 'ISSUED') issuedBills += 1;
    else if (bill.status === 'PAID') paidBills += 1;
    else if (bill.status === 'VOID') voidBills += 1;

    if (bill.status === 'VOID') continue;

    if (bill.billType === 'SUPPLIER_BILL') {
      payablesScaled += parseMoney(bill.balanceDue);
    } else {
      salesScaled += parseMoney(bill.grandTotal);
      collectedScaled += parseMoney(bill.paidAmount);
      outstandingScaled += parseMoney(bill.balanceDue);
      taxScaled += parseMoney(bill.taxTotal);
    }
  }

  const machines = store.billingMachines.list();
  const connectedMachines = machines.filter(
    (m) => m.isActive && (m.status === 'ONLINE' || m.status === 'READY'),
  ).length;

  return {
    totalBills: allBills.length,
    draftBills,
    issuedBills,
    paidBills,
    voidBills,
    totalSalesAmount: formatMoney(salesScaled),
    totalCollectedAmount: formatMoney(collectedScaled),
    totalOutstandingAmount: formatMoney(outstandingScaled),
    totalTaxAmount: formatMoney(taxScaled),
    supplierPayablesAmount: formatMoney(payablesScaled),
    connectedMachines,
    totalMachines: machines.length,
    recentPrintJobs: store.printJobs.count(),
    currencyCode: 'INR',
  };
}

// Universal Billing Machine Management

export function listBillingMachines(store: DataStore): BillingMachine[] {
  return store.billingMachines.list().sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function clearDefaultFlag(store: DataStore, exceptId?: string): void {
  for (const machine of store.billingMachines.list()) {
    if (machine.isDefault && machine.id !== exceptId) {
      store.billingMachines.update(machine.id, { isDefault: false });
    }
  }
}

export function createBillingMachine(
  store: DataStore,
  input: CreateBillingMachineRequest,
): BillingMachine {
  if (input.isDefault) {
    clearDefaultFlag(store);
  }
  const initialStatus =
    input.protocol === 'BROWSER_PRINT' ||
    input.protocol === 'HID_SCANNER' ||
    input.protocol === 'FILE_EXCHANGE'
      ? 'READY'
      : 'UNKNOWN';

  return store.billingMachines.create({
    name: input.name,
    manufacturer: input.manufacturer,
    model: input.model,
    machineType: input.machineType,
    protocol: input.protocol,
    commandLanguage: input.commandLanguage,
    locationLabel: input.locationLabel || undefined,
    isDefault: input.isDefault,
    isActive: input.isActive,
    status: initialStatus,
    lastSeenAt: initialStatus === 'READY' ? new Date().toISOString() : undefined,
    connectionConfig: input.connectionConfig,
    templateConfig: input.templateConfig,
    notes: input.notes || undefined,
  });
}

export function updateBillingMachine(
  store: DataStore,
  id: string,
  input: UpdateBillingMachineRequest,
): BillingMachine {
  const existing = store.billingMachines.getById(id);
  if (!existing) throw new NotFoundError('BillingMachine', id);

  if (input.isDefault) {
    clearDefaultFlag(store, id);
  }

  const patch: Record<string, unknown> = {
    connectionConfig: input.connectionConfig
      ? { ...existing.connectionConfig, ...input.connectionConfig }
      : existing.connectionConfig,
    templateConfig: input.templateConfig
      ? { ...existing.templateConfig, ...input.templateConfig }
      : existing.templateConfig,
  };
  if (input.name !== undefined) patch.name = input.name;
  if (input.manufacturer !== undefined) patch.manufacturer = input.manufacturer;
  if (input.model !== undefined) patch.model = input.model;
  if (input.machineType !== undefined) patch.machineType = input.machineType;
  if (input.protocol !== undefined) patch.protocol = input.protocol;
  if (input.commandLanguage !== undefined) patch.commandLanguage = input.commandLanguage;
  if (input.locationLabel !== undefined) patch.locationLabel = input.locationLabel;
  if (input.isDefault !== undefined) patch.isDefault = input.isDefault;
  if (input.isActive !== undefined) patch.isActive = input.isActive;
  if (input.notes !== undefined) patch.notes = input.notes;

  const updated = store.billingMachines.update(
    id,
    patch as Partial<Omit<BillingMachine, 'id' | 'createdAt' | 'updatedAt'>>,
  );
  if (!updated) throw new NotFoundError('BillingMachine', id);
  return updated;
}

export function deleteBillingMachine(store: DataStore, id: string): boolean {
  if (!store.billingMachines.exists(id)) {
    throw new NotFoundError('BillingMachine', id);
  }
  return store.billingMachines.delete(id);
}

export function listPrintJobs(store: DataStore, limit = 50): PrintJob[] {
  return store.printJobs
    .list()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

function sendRawTcp(host: string, port: number, payload: Buffer, timeoutMs = 3500): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let settled = false;

    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    socket.setTimeout(timeoutMs);
    socket.once('timeout', () => finish(new Error(`Timed out connecting to ${host}:${port}`)));
    socket.once('error', (err) => finish(err));
    socket.connect(port, host, () => {
      socket.write(payload, (writeErr) => {
        if (writeErr) {
          finish(writeErr);
          return;
        }
        socket.end(() => finish());
      });
    });
  });
}

function assertSafeWebhookUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, 'BAD_REQUEST', 'Invalid webhook URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(400, 'BAD_REQUEST', 'Webhook URL must use http:// or https://.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (hostname === '169.254.169.254' || hostname === 'metadata.google.internal') {
    throw new AppError(400, 'BAD_REQUEST', 'Blocked metadata endpoint in webhook URL.');
  }
  return parsed;
}

export async function dispatchToBillingMachine(
  store: DataStore,
  machineId: string,
  bill: Bill | null,
  request: Pick<DispatchPrintJobRequest, 'jobType' | 'mode' | 'clientStatus' | 'clientMessage'>,
  actorId?: string,
): Promise<RenderedReceiptResponse> {
  const machine = store.billingMachines.getById(machineId);
  if (!machine) throw new NotFoundError('BillingMachine', machineId);

  const formatted = formatReceiptForMachine(machine, bill, request.jobType);
  const previewShort = formatted.textPreview.replace(/\s+/g, ' ').trim().slice(0, 180);

  let status: PrintJobStatus;
  let message: string;

  if (request.mode === 'PREVIEW') {
    return {
      machineId: machine.id,
      machineName: machine.name,
      billId: bill?.id,
      billNumber: bill?.billNumber,
      protocol: machine.protocol,
      commandLanguage: machine.commandLanguage,
      filename: formatted.filename,
      mimeType: formatted.mimeType,
      textPreview: formatted.textPreview,
      rawBase64: formatted.rawBytes.toString('base64'),
      byteLength: formatted.rawBytes.byteLength,
      jsonPayload: formatted.jsonPayload,
    };
  }

  if (request.mode === 'CLIENT_DISPATCHED') {
    status = request.clientStatus ?? 'SENT';
    message = request.clientMessage ?? `Dispatched via ${machine.protocol} in browser.`;
    store.billingMachines.update(machine.id, {
      status: status === 'FAILED' ? 'ERROR' : 'ONLINE',
      lastSeenAt: new Date().toISOString(),
      lastError: status === 'FAILED' ? message : undefined,
    });
  } else if (request.mode === 'DOWNLOAD' || machine.protocol === 'FILE_EXCHANGE') {
    status = 'DOWNLOADED';
    message = `Generated ${formatted.filename} (${formatted.rawBytes.byteLength} bytes) for machine import.`;
  } else if (machine.protocol === 'ESC_POS_NETWORK') {
    const host = machine.connectionConfig.host?.trim();
    const port = machine.connectionConfig.port ?? 9100;
    const timeoutMs = machine.connectionConfig.timeoutMs ?? 3500;
    if (!host) {
      status = 'FAILED';
      message = 'Printer host/IP is missing. Configure host & port in machine settings.';
    } else {
      try {
        await sendRawTcp(host, port, formatted.rawBytes, timeoutMs);
        status = 'SENT';
        message = `Sent ${formatted.rawBytes.byteLength} bytes to ${host}:${port} (${machine.commandLanguage}).`;
        store.billingMachines.update(machine.id, {
          status: 'ONLINE',
          lastSeenAt: new Date().toISOString(),
          lastError: undefined,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Network socket failed';
        status = 'SIMULATED';
        message = `Could not reach ${host}:${port} from server (${errMsg}). Raw ${formatted.filename} is ready to download or send locally.`;
        store.billingMachines.update(machine.id, {
          status: 'OFFLINE',
          lastError: errMsg,
        });
      }
    }
  } else if (machine.protocol === 'HTTP_WEBHOOK') {
    const rawUrl = machine.connectionConfig.webhookUrl?.trim();
    if (!rawUrl) {
      status = 'FAILED';
      message = 'Webhook endpoint URL is not configured.';
    } else {
      const targetUrl = assertSafeWebhookUrl(rawUrl);
      const method = machine.connectionConfig.httpMethod ?? 'POST';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (machine.connectionConfig.authHeaderName && machine.connectionConfig.authTokenMasked) {
        headers[machine.connectionConfig.authHeaderName] = machine.connectionConfig.authTokenMasked;
      }
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        machine.connectionConfig.timeoutMs ?? 4000,
      );
      try {
        const response = await fetch(targetUrl, {
          method,
          headers,
          body: JSON.stringify(
            formatted.jsonPayload ?? {
              event: request.jobType,
              machineId: machine.id,
              billNumber: bill?.billNumber,
              rawBase64: formatted.rawBytes.toString('base64'),
              textReceipt: formatted.textPreview,
            },
          ),
          signal: controller.signal,
        });
        if (response.ok) {
          status = 'SENT';
          message = `Webhook accepted by ${targetUrl.host} (HTTP ${response.status}).`;
          store.billingMachines.update(machine.id, {
            status: 'ONLINE',
            lastSeenAt: new Date().toISOString(),
            lastError: undefined,
          });
        } else {
          status = 'FAILED';
          message = `Webhook returned HTTP ${response.status} from ${targetUrl.host}.`;
          store.billingMachines.update(machine.id, { status: 'ERROR', lastError: message });
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Webhook request failed';
        status = 'SIMULATED';
        message = `Bridge endpoint ${targetUrl.host} unreachable (${errMsg}). Payload generated for download or manual send.`;
        store.billingMachines.update(machine.id, { status: 'OFFLINE', lastError: errMsg });
      } finally {
        clearTimeout(timer);
      }
    }
  } else if (machine.protocol === 'BROWSER_PRINT') {
    status = 'SENT';
    message = `Prepared ${machine.templateConfig.paperWidth} browser print receipt.`;
  } else {
    status = 'QUEUED';
    message = `Prepared ${formatted.rawBytes.byteLength} bytes for ${machine.protocol} browser connection.`;
  }

  const job: PrintJob = store.printJobs.create({
    machineId: machine.id,
    machineName: machine.name,
    billId: bill?.id,
    billNumber: bill?.billNumber,
    jobType: request.jobType,
    protocol: machine.protocol,
    commandLanguage: machine.commandLanguage,
    status,
    payloadBytes: formatted.rawBytes.byteLength,
    payloadPreview: previewShort,
    message,
    actorId,
  });

  return {
    machineId: machine.id,
    machineName: machine.name,
    billId: bill?.id,
    billNumber: bill?.billNumber,
    protocol: machine.protocol,
    commandLanguage: machine.commandLanguage,
    filename: formatted.filename,
    mimeType: formatted.mimeType,
    textPreview: formatted.textPreview,
    rawBase64: formatted.rawBytes.toString('base64'),
    byteLength: formatted.rawBytes.byteLength,
    jsonPayload: formatted.jsonPayload,
    job,
  };
}

function parseSimpleCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export async function importBillsFromMachineExport(
  store: DataStore,
  input: ImportBillsRequest,
  actorId?: string,
): Promise<ImportBillsResponse> {
  const bills: Bill[] = [];
  const errors: string[] = [];
  let skippedCount = 0;

  if (input.format === 'JSON') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input.content);
    } catch {
      throw new AppError(400, 'BAD_REQUEST', 'Invalid JSON content.');
    }
    const rows = Array.isArray(parsed) ? parsed : [parsed];
    for (let idx = 0; idx < rows.length; idx += 1) {
      const row = rows[idx] as Record<string, unknown>;
      try {
        const partyName = String(
          row.partyName ?? row.customerName ?? row.customer ?? 'Walk-in Customer',
        );
        const billDate = String(row.billDate ?? row.date ?? new Date().toISOString().slice(0, 10));
        const rawItems = Array.isArray(row.items) ? row.items : [];
        const items = rawItems.map((it) => {
          const itemObj = it as Record<string, unknown>;
          const sku = itemObj.skuCode ? String(itemObj.skuCode) : undefined;
          const matchedMat = sku
            ? store.materials.findOne((m) => m.materialCode.toLowerCase() === sku.toLowerCase())
            : null;
          return {
            materialId: matchedMat?.id,
            skuCode: sku ?? matchedMat?.materialCode,
            description: String(
              itemObj.description ?? itemObj.name ?? matchedMat?.name ?? 'Imported Item',
            ),
            unit: matchedMat?.unit ?? 'piece',
            quantity: String(itemObj.quantity ?? itemObj.qty ?? '1'),
            unitPrice: String(itemObj.unitPrice ?? itemObj.price ?? itemObj.rate ?? '0'),
            discountPercent: Number(itemObj.discountPercent ?? 0),
            taxRate: Number(itemObj.taxRate ?? itemObj.gstRate ?? 18),
          };
        });
        if (items.length === 0) {
          skippedCount += 1;
          errors.push(`Row ${idx + 1}: missing items array.`);
          continue;
        }
        const created = await createBill(
          store,
          {
            billType: 'POS_SALE',
            billDate,
            currencyCode: 'INR',
            supplyType: 'INTRA_STATE',
            partyName,
            partyPhone: row.partyPhone ? String(row.partyPhone) : undefined,
            locationType: input.defaultLocationType,
            locationId: input.defaultLocationId,
            sourceMachineId: input.sourceMachineId,
            externalMachineRef: row.ref
              ? String(row.ref)
              : row.billNumber
                ? String(row.billNumber)
                : undefined,
            deductStock: input.deductStock && items.every((i) => Boolean(i.materialId)),
            issueImmediately: true,
            autoRoundOff: true,
            items,
          },
          actorId,
        );
        bills.push(created);
      } catch (err) {
        skippedCount += 1;
        errors.push(`Row ${idx + 1}: ${err instanceof Error ? err.message : 'Failed to import'}`);
      }
    }
  } else {
    // CSV format: billDate,partyName,ref,skuCode,description,quantity,unitPrice,taxRate,paymentMethod
    const lines = input.content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        'CSV must include a header row and at least one data row.',
      );
    }
    const headers = parseSimpleCsvLine(lines[0] ?? '').map((h) => h.toLowerCase());
    const idxOf = (names: string[]) => headers.findIndex((h) => names.includes(h));
    const dateIdx = idxOf(['billdate', 'date']);
    const partyIdx = idxOf(['partyname', 'customer', 'customername', 'party']);
    const refIdx = idxOf(['ref', 'billnumber', 'externalref', 'invoiceno']);
    const skuIdx = idxOf(['skucode', 'sku', 'materialcode', 'barcode']);
    const descIdx = idxOf(['description', 'item', 'name', 'product']);
    const qtyIdx = idxOf(['quantity', 'qty']);
    const priceIdx = idxOf(['unitprice', 'price', 'rate']);
    const taxIdx = idxOf(['taxrate', 'gst', 'gstrate']);
    const payIdx = idxOf(['paymentmethod', 'payment', 'mode']);

    for (let i = 1; i < lines.length; i += 1) {
      const cols = parseSimpleCsvLine(lines[i] ?? '');
      try {
        const sku = skuIdx >= 0 ? cols[skuIdx] : undefined;
        const matchedMat = sku
          ? store.materials.findOne((m) => m.materialCode.toLowerCase() === sku.toLowerCase())
          : null;
        const qty = (qtyIdx >= 0 ? cols[qtyIdx] : '1') || '1';
        const price = (priceIdx >= 0 ? cols[priceIdx] : '0') || '0';
        const taxRate = Number((taxIdx >= 0 ? cols[taxIdx] : '18') || '18');
        const methodRaw = (payIdx >= 0 ? cols[payIdx]?.toUpperCase() : '') || '';
        const validMethod = ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER', 'CREDIT', 'CHEQUE'].includes(
          methodRaw,
        )
          ? (methodRaw as 'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER' | 'CREDIT' | 'CHEQUE')
          : undefined;

        const gross = calculateLineTotal(qty, price);
        const grossScaled = parseMoney(gross);
        const tax = computeTaxForLine(grossScaled, taxRate, 'INTRA_STATE').tax;
        const totalEst = formatMoney(grossScaled + tax);

        const created = await createBill(
          store,
          {
            billType: 'POS_SALE',
            billDate: (dateIdx >= 0 && cols[dateIdx]) || new Date().toISOString().slice(0, 10),
            currencyCode: 'INR',
            supplyType: 'INTRA_STATE',
            partyName: (partyIdx >= 0 && cols[partyIdx]) || 'Walk-in Customer',
            externalMachineRef: refIdx >= 0 && cols[refIdx] ? cols[refIdx] : `CSV-${i}`,
            sourceMachineId: input.sourceMachineId,
            locationType: input.defaultLocationType,
            locationId: input.defaultLocationId,
            deductStock: input.deductStock && Boolean(matchedMat),
            issueImmediately: true,
            autoRoundOff: false,
            items: [
              {
                materialId: matchedMat?.id,
                skuCode: sku || matchedMat?.materialCode,
                description:
                  (descIdx >= 0 && cols[descIdx]) ||
                  matchedMat?.name ||
                  sku ||
                  `Imported Item ${i}`,
                unit: matchedMat?.unit ?? 'piece',
                quantity: qty,
                unitPrice: price,
                discountPercent: 0,
                taxRate: Number.isFinite(taxRate) ? taxRate : 18,
              },
            ],
            initialPayment:
              validMethod && validMethod !== 'CREDIT'
                ? { method: validMethod, amount: totalEst }
                : undefined,
          },
          actorId,
        );
        bills.push(created);
      } catch (err) {
        skippedCount += 1;
        errors.push(`Line ${i + 1}: ${err instanceof Error ? err.message : 'Invalid row'}`);
      }
    }
  }

  return {
    importedCount: bills.length,
    skippedCount,
    bills,
    errors,
  };
}

export function exportBillsCsv(store: DataStore): string {
  const escape = (val: string | number | undefined) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = [
    'Bill Number',
    'Date',
    'Type',
    'Status',
    'Payment Status',
    'Party Name',
    'Party GSTIN',
    'Supply Type',
    'Subtotal',
    'Discount',
    'Taxable',
    'CGST',
    'SGST',
    'IGST',
    'Grand Total',
    'Paid',
    'Balance Due',
    'External Machine Ref',
  ].join(',');

  const rows = store.bills
    .list()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((b) =>
      [
        b.billNumber,
        b.billDate,
        b.billType,
        b.status,
        b.paymentStatus,
        b.partyName,
        b.partyGstin ?? '',
        b.supplyType,
        b.subtotal,
        b.discountTotal,
        b.taxableTotal,
        b.cgstTotal,
        b.sgstTotal,
        b.igstTotal,
        b.grandTotal,
        b.paidAmount,
        b.balanceDue,
        b.externalMachineRef ?? '',
      ]
        .map(escape)
        .join(','),
    );

  return [header, ...rows].join('\r\n');
}
