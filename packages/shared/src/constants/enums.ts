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
