import { z } from 'zod';
import {
  BILLING_COMMAND_LANGUAGES,
  BILLING_CONNECTION_PROTOCOLS,
  BILLING_MACHINE_TYPES,
  BILL_STATUSES,
  BILL_TYPES,
  GST_SUPPLY_TYPES,
  MACHINE_STATUSES,
  PAPER_WIDTHS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PRINT_JOB_STATUSES,
  PRINT_JOB_TYPES,
} from '../constants/enums.js';
import { paginationMetaSchema } from './categories.js';
import { decimalStringSchema, isoDateSchema, paginationQuerySchema, uuidSchema } from './common.js';
import {
  locationTypeSchema,
  positiveDecimalStringSchema,
  stockAlertSchema,
  stockDeductionSummarySchema,
} from './inventory.js';
import { materialUnitSchema } from './materials.js';
import { currencyCodeSchema, moneyStringSchema } from './purchase-orders.js';

export const billTypeSchema = z.enum(BILL_TYPES);
export const billStatusSchema = z.enum(BILL_STATUSES);
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export const gstSupplyTypeSchema = z.enum(GST_SUPPLY_TYPES);

export const billingMachineTypeSchema = z.enum(BILLING_MACHINE_TYPES);
export const billingConnectionProtocolSchema = z.enum(BILLING_CONNECTION_PROTOCOLS);
export const billingCommandLanguageSchema = z.enum(BILLING_COMMAND_LANGUAGES);
export const paperWidthSchema = z.enum(PAPER_WIDTHS);
export const machineStatusSchema = z.enum(MACHINE_STATUSES);
export const printJobStatusSchema = z.enum(PRINT_JOB_STATUSES);
export const printJobTypeSchema = z.enum(PRINT_JOB_TYPES);

export const signedMoneyStringSchema = z
  .string()
  .trim()
  .regex(/^-?\d+\.\d{2}$/, 'Must be a valid signed monetary string with exactly 2 decimal places');

export const taxRateSchema = z
  .number()
  .min(0, 'Tax rate cannot be negative')
  .max(100, 'Tax rate cannot exceed 100%');

export const discountPercentSchema = z
  .number()
  .min(0, 'Discount cannot be negative')
  .max(100, 'Discount cannot exceed 100%');

export const billItemInputSchema = z.object({
  materialId: uuidSchema.optional(),
  skuCode: z.string().trim().min(1).max(64).optional(),
  description: z.string().trim().min(1).max(200),
  hsnCode: z.string().trim().max(24).optional(),
  unit: materialUnitSchema.default('piece'),
  quantity: positiveDecimalStringSchema,
  unitPrice: decimalStringSchema,
  discountPercent: discountPercentSchema.default(0),
  taxRate: taxRateSchema.default(18),
  locationType: locationTypeSchema.optional(),
  locationId: uuidSchema.optional(),
});

export type BillItemInput = z.infer<typeof billItemInputSchema>;

export const billItemSchema = z.object({
  id: uuidSchema,
  materialId: uuidSchema.optional(),
  skuCode: z.string().optional(),
  description: z.string(),
  hsnCode: z.string().optional(),
  unit: materialUnitSchema,
  quantity: positiveDecimalStringSchema,
  unitPrice: decimalStringSchema,
  discountPercent: discountPercentSchema,
  discountAmount: moneyStringSchema,
  taxableAmount: moneyStringSchema,
  taxRate: taxRateSchema,
  cgstAmount: moneyStringSchema,
  sgstAmount: moneyStringSchema,
  igstAmount: moneyStringSchema,
  taxAmount: moneyStringSchema,
  lineTotal: moneyStringSchema,
  movementId: uuidSchema.optional(),
  locationType: locationTypeSchema.optional(),
  locationId: uuidSchema.optional(),
});

export type BillItemDto = z.infer<typeof billItemSchema>;

export const billPaymentInputSchema = z.object({
  method: paymentMethodSchema,
  amount: moneyStringSchema,
  referenceNumber: z.string().trim().max(100).optional(),
  paidAt: z.string().optional(),
  note: z.string().trim().max(240).optional(),
});

export type BillPaymentInput = z.infer<typeof billPaymentInputSchema>;

export const billPaymentSchema = z.object({
  id: uuidSchema,
  method: paymentMethodSchema,
  amount: moneyStringSchema,
  referenceNumber: z.string().optional(),
  paidAt: z.string(),
  note: z.string().optional(),
  recordedBy: z.string().optional(),
});

export type BillPaymentDto = z.infer<typeof billPaymentSchema>;

export const billSchema = z.object({
  id: uuidSchema,
  billNumber: z.string(),
  billType: billTypeSchema,
  status: billStatusSchema,
  paymentStatus: paymentStatusSchema,
  billDate: isoDateSchema,
  dueDate: isoDateSchema.optional(),
  currencyCode: currencyCodeSchema,
  supplyType: gstSupplyTypeSchema,

  partyName: z.string(),
  partyPhone: z.string().optional(),
  partyEmail: z.string().optional(),
  partyGstin: z.string().optional(),
  partyAddress: z.string().optional(),

  locationType: locationTypeSchema.optional(),
  locationId: uuidSchema.optional(),
  siteId: uuidSchema.optional(),
  supplierId: uuidSchema.optional(),
  purchaseOrderId: uuidSchema.optional(),

  sourceMachineId: uuidSchema.optional(),
  externalMachineRef: z.string().optional(),

  deductStock: z.boolean(),
  stockDeducted: z.boolean(),

  items: z.array(billItemSchema).min(1),
  payments: z.array(billPaymentSchema),

  subtotal: moneyStringSchema,
  discountTotal: moneyStringSchema,
  taxableTotal: moneyStringSchema,
  cgstTotal: moneyStringSchema,
  sgstTotal: moneyStringSchema,
  igstTotal: moneyStringSchema,
  taxTotal: moneyStringSchema,
  roundOff: signedMoneyStringSchema,
  grandTotal: moneyStringSchema,
  paidAmount: moneyStringSchema,
  balanceDue: moneyStringSchema,

  notes: z.string().optional(),
  voidReason: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  actorId: z.string().optional(),
  approvedBy: z.string().optional(),
  approvedAt: z.string().optional(),
  stockDeductions: z.array(stockDeductionSummarySchema).optional(),
  stockAlerts: z.array(stockAlertSchema).optional(),
});

export type BillDto = z.infer<typeof billSchema>;

export const createBillSchema = z
  .object({
    billType: billTypeSchema.default('POS_SALE'),
    billDate: isoDateSchema,
    dueDate: isoDateSchema.optional(),
    currencyCode: currencyCodeSchema.default('INR'),
    supplyType: gstSupplyTypeSchema.default('INTRA_STATE'),

    partyName: z.string().trim().min(1, 'Customer / party name is required').max(160),
    partyPhone: z.string().trim().max(32).optional(),
    partyEmail: z.string().trim().email().max(160).optional().or(z.literal('')),
    partyGstin: z.string().trim().max(24).optional(),
    partyAddress: z.string().trim().max(300).optional(),

    locationType: locationTypeSchema.optional(),
    locationId: uuidSchema.optional(),
    siteId: uuidSchema.optional(),
    supplierId: uuidSchema.optional(),
    purchaseOrderId: uuidSchema.optional(),

    sourceMachineId: uuidSchema.optional(),
    externalMachineRef: z.string().trim().max(100).optional(),

    deductStock: z.boolean().default(true),
    issueImmediately: z.boolean().default(true),
    autoRoundOff: z.boolean().default(true),

    items: z.array(billItemInputSchema).min(1, 'Add at least one bill line item').max(100),
    initialPayment: billPaymentInputSchema.optional(),
    notes: z.string().trim().max(500).optional(),
    idempotencyKey: z.string().trim().min(1).max(128).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.deductStock && data.billType !== 'SUPPLIER_BILL') {
      const missingMaterial = data.items.some((item) => !item.materialId && !item.skuCode);
      if (missingMaterial) {
        ctx.addIssue({
          code: 'custom',
          path: ['items'],
          message:
            'Every line item must be linked to a catalog material or SKU code when stock deduction is enabled.',
        });
      }
    }
    if (data.dueDate && data.dueDate < data.billDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['dueDate'],
        message: 'Due date cannot be earlier than bill date.',
      });
    }
  });

export type CreateBillRequest = z.infer<typeof createBillSchema>;

export const recordBillPaymentSchema = billPaymentInputSchema;
export type RecordBillPaymentRequest = z.infer<typeof recordBillPaymentSchema>;

export const voidBillSchema = z.object({
  reason: z.string().trim().min(3, 'Enter a reason for voiding this bill').max(300),
});

export type VoidBillRequest = z.infer<typeof voidBillSchema>;

export const BILL_SORT_FIELDS = ['billDate', 'billNumber', 'grandTotal', 'createdAt'] as const;

export const listBillsQuerySchema = paginationQuerySchema.extend({
  sort: z.enum(BILL_SORT_FIELDS).default('createdAt'),
  billType: billTypeSchema.optional(),
  status: billStatusSchema.optional(),
  paymentStatus: paymentStatusSchema.optional(),
  fromDate: isoDateSchema.optional(),
  toDate: isoDateSchema.optional(),
  locationType: locationTypeSchema.optional(),
  locationId: uuidSchema.optional(),
});

export type ListBillsQuery = z.infer<typeof listBillsQuerySchema>;

export const paginatedBillsResponseSchema = z.object({
  data: z.array(billSchema),
  meta: paginationMetaSchema,
});

export type PaginatedBillsResponse = z.infer<typeof paginatedBillsResponseSchema>;

export const billingSummarySchema = z.object({
  totalBills: z.number().int().nonnegative(),
  draftBills: z.number().int().nonnegative(),
  issuedBills: z.number().int().nonnegative(),
  paidBills: z.number().int().nonnegative(),
  voidBills: z.number().int().nonnegative(),
  totalSalesAmount: moneyStringSchema,
  totalCollectedAmount: moneyStringSchema,
  totalOutstandingAmount: moneyStringSchema,
  totalTaxAmount: moneyStringSchema,
  supplierPayablesAmount: moneyStringSchema,
  connectedMachines: z.number().int().nonnegative(),
  totalMachines: z.number().int().nonnegative(),
  recentPrintJobs: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema,
});

export type BillingSummaryDto = z.infer<typeof billingSummarySchema>;

// Universal Billing Machine Schemas

export const machineConnectionConfigSchema = z.object({
  // ESC/POS raw TCP/IP / LAN printer
  host: z.string().trim().max(120).optional(),
  port: z.number().int().min(1).max(65535).optional(),
  timeoutMs: z.number().int().min(500).max(30000).optional(),
  // Web Serial / COM / RS-232 / USB-Serial ECR / Weighing Scale
  baudRate: z.number().int().min(300).max(921600).optional(),
  dataBits: z.union([z.literal(7), z.literal(8)]).optional(),
  stopBits: z.union([z.literal(1), z.literal(2)]).optional(),
  parity: z.enum(['none', 'even', 'odd']).optional(),
  // WebUSB identifiers
  vendorId: z.string().trim().max(16).optional(),
  productId: z.string().trim().max(16).optional(),
  // Web Bluetooth
  bluetoothServiceUuid: z.string().trim().max(80).optional(),
  bluetoothCharacteristicUuid: z.string().trim().max(80).optional(),
  // HTTP Webhook / Smart POS / Print Agent bridge
  webhookUrl: z.string().trim().max(400).optional(),
  httpMethod: z.enum(['POST', 'PUT']).optional(),
  authHeaderName: z.string().trim().max(64).optional(),
  authTokenMasked: z.string().trim().max(160).optional(),
  // HID Barcode Scanner / Keyboard wedge
  scannerPrefix: z.string().max(16).optional(),
  scannerSuffix: z.enum(['ENTER', 'TAB', 'NONE']).optional(),
  maxKeyIntervalMs: z.number().int().min(10).max(500).optional(),
  // File exchange / legacy POS
  exportFormat: z.enum(['CSV', 'JSON', 'TXT', 'BIN', 'ZPL']).optional(),
  delimiter: z.string().max(4).optional(),
});

export type MachineConnectionConfig = z.infer<typeof machineConnectionConfigSchema>;

export const machineTemplateConfigSchema = z.object({
  businessName: z.string().trim().min(1).max(120).default('SiteStock Building Supplies'),
  businessGstin: z.string().trim().max(24).optional(),
  businessAddress: z.string().trim().max(240).optional(),
  businessPhone: z.string().trim().max(32).optional(),
  upiId: z.string().trim().max(80).optional(),
  headerText: z.string().trim().max(200).optional(),
  footerText: z
    .string()
    .trim()
    .max(200)
    .default('Thank you for your business! Goods once sold will be checked against stock ledger.'),
  paperWidth: paperWidthSchema.default('80MM'),
  charsPerLine: z.number().int().min(20).max(132).default(48),
  copies: z.number().int().min(1).max(5).default(1),
  autoCut: z.boolean().default(true),
  openCashDrawer: z.boolean().default(false),
  beepOnPrint: z.boolean().default(false),
  printQrCode: z.boolean().default(true),
  showTaxBreakdown: z.boolean().default(true),
  showHsnCodes: z.boolean().default(false),
});

export type MachineTemplateConfig = z.infer<typeof machineTemplateConfigSchema>;

export const billingMachineSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  manufacturer: z.string(),
  model: z.string(),
  machineType: billingMachineTypeSchema,
  protocol: billingConnectionProtocolSchema,
  commandLanguage: billingCommandLanguageSchema,
  locationLabel: z.string().optional(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  status: machineStatusSchema,
  lastSeenAt: z.string().optional(),
  lastError: z.string().optional(),
  connectionConfig: machineConnectionConfigSchema,
  templateConfig: machineTemplateConfigSchema,
  notes: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type BillingMachineDto = z.infer<typeof billingMachineSchema>;

export const createBillingMachineSchema = z.object({
  name: z.string().trim().min(2, 'Machine name is required').max(120),
  manufacturer: z.string().trim().min(1, 'Brand / manufacturer is required').max(80),
  model: z.string().trim().min(1, 'Model name is required').max(80),
  machineType: billingMachineTypeSchema,
  protocol: billingConnectionProtocolSchema,
  commandLanguage: billingCommandLanguageSchema,
  locationLabel: z.string().trim().max(120).optional(),
  isDefault: z.boolean().default(false),
  isActive: z.boolean().default(true),
  connectionConfig: machineConnectionConfigSchema.default({}),
  templateConfig: machineTemplateConfigSchema.default({
    businessName: 'SiteStock Building Supplies',
    footerText:
      'Thank you for your business! Goods once sold will be checked against stock ledger.',
    paperWidth: '80MM',
    charsPerLine: 48,
    copies: 1,
    autoCut: true,
    openCashDrawer: false,
    beepOnPrint: false,
    printQrCode: true,
    showTaxBreakdown: true,
    showHsnCodes: false,
  }),
  notes: z.string().trim().max(400).optional(),
});

export type CreateBillingMachineRequest = z.infer<typeof createBillingMachineSchema>;

export const updateBillingMachineSchema = createBillingMachineSchema.partial();
export type UpdateBillingMachineRequest = z.infer<typeof updateBillingMachineSchema>;

export const listBillingMachinesResponseSchema = z.object({
  data: z.array(billingMachineSchema),
});

export const printJobSchema = z.object({
  id: uuidSchema,
  machineId: uuidSchema,
  machineName: z.string(),
  billId: uuidSchema.optional(),
  billNumber: z.string().optional(),
  jobType: printJobTypeSchema,
  protocol: billingConnectionProtocolSchema,
  commandLanguage: billingCommandLanguageSchema,
  status: printJobStatusSchema,
  payloadBytes: z.number().int().nonnegative(),
  payloadPreview: z.string(),
  message: z.string().optional(),
  createdAt: z.string(),
  actorId: z.string().optional(),
});

export type PrintJobDto = z.infer<typeof printJobSchema>;

export const listPrintJobsResponseSchema = z.object({
  data: z.array(printJobSchema),
});

export const dispatchPrintJobSchema = z.object({
  machineId: uuidSchema,
  jobType: printJobTypeSchema.default('RECEIPT_PRINT'),
  mode: z.enum(['AUTO', 'PREVIEW', 'DOWNLOAD', 'CLIENT_DISPATCHED']).default('AUTO'),
  clientStatus: z.enum(['SENT', 'FAILED', 'DOWNLOADED']).optional(),
  clientMessage: z.string().trim().max(300).optional(),
});

export type DispatchPrintJobRequest = z.infer<typeof dispatchPrintJobSchema>;

export const renderedReceiptResponseSchema = z.object({
  machineId: uuidSchema,
  machineName: z.string(),
  billId: uuidSchema.optional(),
  billNumber: z.string().optional(),
  protocol: billingConnectionProtocolSchema,
  commandLanguage: billingCommandLanguageSchema,
  filename: z.string(),
  mimeType: z.string(),
  textPreview: z.string(),
  rawBase64: z.string(),
  byteLength: z.number().int().nonnegative(),
  jsonPayload: z.record(z.string(), z.unknown()).optional(),
  job: printJobSchema.optional(),
});

export type RenderedReceiptResponse = z.infer<typeof renderedReceiptResponseSchema>;

export const machinePresetSchema = z.object({
  id: z.string(),
  label: z.string(),
  manufacturer: z.string(),
  model: z.string(),
  machineType: billingMachineTypeSchema,
  protocol: billingConnectionProtocolSchema,
  commandLanguage: billingCommandLanguageSchema,
  paperWidth: paperWidthSchema,
  charsPerLine: z.number().int(),
  description: z.string(),
  connectionDefaults: machineConnectionConfigSchema,
});

export type MachinePresetDto = z.infer<typeof machinePresetSchema>;

export const listMachinePresetsResponseSchema = z.object({
  data: z.array(machinePresetSchema),
});

export const importBillsRequestSchema = z.object({
  sourceMachineId: uuidSchema.optional(),
  format: z.enum(['CSV', 'JSON']),
  content: z.string().trim().min(1, 'Paste or upload machine export content').max(200_000),
  defaultLocationType: locationTypeSchema.optional(),
  defaultLocationId: uuidSchema.optional(),
  deductStock: z.boolean().default(false),
});

export type ImportBillsRequest = z.infer<typeof importBillsRequestSchema>;

export const importBillsResponseSchema = z.object({
  importedCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  bills: z.array(billSchema),
  errors: z.array(z.string()),
});

export type ImportBillsResponse = z.infer<typeof importBillsResponseSchema>;
