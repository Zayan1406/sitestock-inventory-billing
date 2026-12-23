export const USER_ROLES = [
  'ADMIN',
  'INVENTORY_MANAGER',
  'WAREHOUSE_MANAGER',
  'SITE_SUPERVISOR',
  'VIEWER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const STOCK_MOVEMENT_TYPES = [
  'OPENING',
  'STOCK_IN',
  'STOCK_OUT',
  'GRN_IN',
  'ISSUE_OUT',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'RETURN_IN',
  'RETURN_OUT',
  'ADJUSTMENT_IN',
  'ADJUSTMENT_OUT',
  'REVERSAL',
] as const;

export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_DIRECTIONS = ['IN', 'OUT'] as const;

export type StockDirection = (typeof STOCK_DIRECTIONS)[number];

export const DOCUMENT_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'POSTED',
  'CANCELLED',
] as const;

export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const TRANSFER_STATUSES = ['DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED'] as const;

export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export const SITE_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED'] as const;

export type SiteStatus = (typeof SITE_STATUSES)[number];

export const PURCHASE_ORDER_STATUSES = [
  'DRAFT',
  'ORDERED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CANCELLED',
] as const;

export type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

export const SORT_ORDERS = ['asc', 'desc'] as const;

export type SortOrder = (typeof SORT_ORDERS)[number];

export const RETURN_REASONS = [
  'UNUSED_MATERIAL',
  'EXCESS_MATERIAL',
  'PROJECT_COMPLETED',
  'WRONG_DELIVERY',
  'OTHER',
] as const;

export type ReturnReason = (typeof RETURN_REASONS)[number];

export const WASTAGE_REASONS = [
  'DAMAGED',
  'BROKEN',
  'SPOILED',
  'LOST',
  'HANDLING_ERROR',
  'OTHER',
] as const;

export type WastageReason = (typeof WASTAGE_REASONS)[number];

export const BILL_TYPES = ['POS_SALE', 'SITE_BILL', 'SUPPLIER_BILL'] as const;

export type BillType = (typeof BILL_TYPES)[number];

export const BILL_STATUSES = ['DRAFT', 'ISSUED', 'PAID', 'VOID'] as const;

export type BillStatus = (typeof BILL_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED'] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = [
  'CASH',
  'CARD',
  'UPI',
  'BANK_TRANSFER',
  'CREDIT',
  'CHEQUE',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const GST_SUPPLY_TYPES = ['INTRA_STATE', 'INTER_STATE', 'EXEMPT'] as const;

export type GstSupplyType = (typeof GST_SUPPLY_TYPES)[number];

export const BILLING_MACHINE_TYPES = [
  'THERMAL_PRINTER',
  'POS_TERMINAL',
  'ECR_CASH_REGISTER',
  'DOT_MATRIX_PRINTER',
  'LABEL_PRINTER',
  'BARCODE_SCANNER',
  'WEIGHING_SCALE',
  'DESKTOP_PRINTER',
  'SOFTWARE_BRIDGE',
] as const;

export type BillingMachineType = (typeof BILLING_MACHINE_TYPES)[number];

export const BILLING_CONNECTION_PROTOCOLS = [
  'BROWSER_PRINT',
  'ESC_POS_NETWORK',
  'WEB_SERIAL',
  'WEB_USB',
  'WEB_BLUETOOTH',
  'HTTP_WEBHOOK',
  'HID_SCANNER',
  'FILE_EXCHANGE',
] as const;

export type BillingConnectionProtocol = (typeof BILLING_CONNECTION_PROTOCOLS)[number];

export const BILLING_COMMAND_LANGUAGES = [
  'ESC_POS',
  'STAR_PRNT',
  'ZPL',
  'CPCL',
  'PLAIN_TEXT',
  'JSON_API',
  'HTML_PRINT',
] as const;

export type BillingCommandLanguage = (typeof BILLING_COMMAND_LANGUAGES)[number];

export const PAPER_WIDTHS = ['58MM', '80MM', 'A5', 'A4', 'LABEL_4X6'] as const;

export type PaperWidth = (typeof PAPER_WIDTHS)[number];

export const MACHINE_STATUSES = ['ONLINE', 'OFFLINE', 'READY', 'ERROR', 'UNKNOWN'] as const;

export type MachineStatus = (typeof MACHINE_STATUSES)[number];

export const PRINT_JOB_STATUSES = ['SENT', 'QUEUED', 'SIMULATED', 'DOWNLOADED', 'FAILED'] as const;

export type PrintJobStatus = (typeof PRINT_JOB_STATUSES)[number];

export const PRINT_JOB_TYPES = [
  'RECEIPT_PRINT',
  'TEST_PRINT',
  'DRAWER_KICK',
  'WEBHOOK_SYNC',
  'EXPORT_FILE',
] as const;

export type PrintJobType = (typeof PRINT_JOB_TYPES)[number];
